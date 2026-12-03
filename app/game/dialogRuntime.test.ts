import { describe, expect, it } from "vitest";
import type { DialogDef } from "../lib/dialog";
import { MIN_RATING } from "../lib/mastery";
import {
  acceptTrade,
  cancelTrade,
  chooseOption,
  MAX_STEPS_PER_PRESS,
  openConversation,
  TRADE_REFUSED,
  waitingOn,
  type Conversation,
  type DialogEffectDef,
  type PartnerView,
} from "./dialogRuntime";

const say = (text: string) => ({ kind: "say" as const, text });
const back = { kind: "goto" as const, name: "main" };

const shop: DialogDef = {
  script: [
    say("Hello, {partner}!"),
    { kind: "anchor", name: "main" },
    {
      kind: "choices",
      options: [
        {
          label: "Buy",
          then: [
            say("Fourteen shards each."),
            {
              kind: "request_trade",
              take: [{ tileId: "shard", count: 14 }],
              give: [{ tileId: "potion", count: 1 }],
              min: 1,
              max: 4,
              default: 2,
              traded: [say("Thanks."), back],
              cancel: [say("Stop wasting my time."), back],
            },
          ],
        },
        { label: "How", then: [say("Crystals."), say("Light."), back] },
        {
          label: "Bless me",
          then: [
            { kind: "add_status", statusId: "luminous" },
            { kind: "tag", tag: "blessed" },
            say("Shine."),
          ],
        },
        { label: "Bye", then: [say("Mind the dark.")] },
      ],
    },
  ],
};

const npc = { id: "npc:1", tileId: "seller" };

function partner(
  attempt: (effects: readonly DialogEffectDef[]) => boolean = () => true,
  tags: readonly string[] = [],
  channels: readonly string[] = [],
  rating = MIN_RATING,
  carried: Readonly<Record<string, number>> = {},
) {
  const attempts: DialogEffectDef[][] = [];
  const view: PartnerView & { attempts: DialogEffectDef[][] } = {
    name: () => "ann",
    hasTag: (tag) => tags.includes(tag),
    channelOn: (channel) => channels.includes(channel),
    rating: () => rating,
    carrying: (tileId) => carried[tileId] ?? 0,
    attempt: (effects) => (attempts.push([...effects]), attempt(effects)),
    deal: () => null,
    attempts,
  };
  return view;
}

const lines = (c: Conversation) => c.transcript.map((e) => `${e.who}: ${e.text}`);

describe("opening", () => {
  it("runs to the first choice, saying everything before it", () => {
    const view = partner();
    const opened = openConversation(shop, npc, view);
    expect(lines(opened)).toEqual(["npc: Hello, ann!"]);
    expect(opened.pc).toEqual([2]);
    expect(waitingOn(shop, opened)?.kind).toBe("choices");
  });

  it("names a partner who has gone as someone", () => {
    const view = partner();
    view.name = () => null;
    expect(lines(openConversation(shop, npc, view))).toEqual(["npc: Hello, someone!"]);
  });

  it("ends at once for a script with nothing to wait on", () => {
    const view = partner();
    const opened = openConversation({ script: [say("Hi."), say("Bye.")] }, npc, view);
    expect(lines(opened)).toEqual(["npc: Hi.", "npc: Bye."]);
    expect(waitingOn({ script: [say("Hi."), say("Bye.")] }, opened)).toBeNull();
  });
});

describe("choosing", () => {
  it("clears what was said before the press, runs the branch, and comes back to the menu by goto", () => {
    const view = partner();
    const how = chooseOption(shop, openConversation(shop, npc, view), 1, view)!;
    expect(lines(how)).toEqual(["npc: Crystals.", "npc: Light."]);
    expect(how.pc).toEqual([2]);
    expect(waitingOn(shop, how)?.kind).toBe("choices");
  });

  it("runs effects on the way, skipping ones that cannot be, and ends when a branch runs out", () => {
    const view = partner((effects) => effects[0]?.effect !== "add_status");
    const blessed = chooseOption(shop, openConversation(shop, npc, view), 2, view)!;
    expect(view.attempts).toEqual([
      [{ effect: "add_status", statusId: "luminous" }],
      [{ effect: "tag", tag: "blessed" }],
    ]);
    expect(lines(blessed).at(-1)).toBe("npc: Shine.");
    expect(waitingOn(shop, blessed)).toBeNull();
  });

  it("stops after a dangling branch, its lines still up", () => {
    const view = partner();
    const bye = chooseOption(shop, openConversation(shop, npc, view), 3, view)!;
    expect(lines(bye).at(-1)).toBe("npc: Mind the dark.");
    expect(waitingOn(shop, bye)).toBeNull();
    expect(chooseOption(shop, bye, 0, view)).toBeNull();
  });

  it("refuses a position nothing is at, and a press while not waiting on choices", () => {
    const view = partner();
    const opened = openConversation(shop, npc, view);
    expect(chooseOption(shop, opened, 9, view)).toBeNull();
    const buying = chooseOption(shop, opened, 0, view)!;
    expect(waitingOn(shop, buying)?.kind).toBe("request_trade");
    expect(chooseOption(shop, buying, 0, view)).toBeNull();
  });
});

describe("trading", () => {
  function atCounter(view: PartnerView) {
    return chooseOption(shop, openConversation(shop, npc, view), 0, view)!;
  }

  it("waits on the trade with its line said, and refuses a cancel or trade elsewhere", () => {
    const view = partner();
    const offer = atCounter(view);
    expect(lines(offer).at(-1)).toBe("npc: Fourteen shards each.");
    expect(offer.pc).toEqual([2, 0, 1]);
    expect(acceptTrade(shop, openConversation(shop, npc, view), 1, view)).toBeNull();
    expect(cancelTrade(shop, openConversation(shop, npc, view), view)).toBeNull();
  });

  it("runs the trade for so many units, notes it, and continues the traded branch", () => {
    const view = partner();
    const done = acceptTrade(shop, atCounter(view), 3, view)!;
    expect(view.attempts).toEqual([
      [
        {
          effect: "trade",
          take: [{ tileId: "shard", count: 42 }],
          give: [{ tileId: "potion", count: 3 }],
        },
      ],
    ]);
    expect(lines(done)).toEqual(["note: Traded x3.", "npc: Thanks."]);
    expect(waitingOn(shop, done)?.kind).toBe("choices");
  });

  it("clamps the amount to the trade's range", () => {
    const view = partner();
    acceptTrade(shop, atCounter(view), 40, view);
    expect(view.attempts[0]![0]).toMatchObject({ take: [{ tileId: "shard", count: 56 }] });
  });

  it("notes a refusal once under the offer and keeps waiting, nothing run", () => {
    const view = partner(() => false);
    const refused = acceptTrade(shop, atCounter(view), 1, view)!;
    const again = acceptTrade(shop, refused, 1, view)!;
    expect(lines(again)).toEqual(["npc: Fourteen shards each.", `note: ${TRADE_REFUSED}`]);
    expect(waitingOn(shop, again)?.kind).toBe("request_trade");
  });

  it("runs the cancel branch on cancel", () => {
    const view = partner();
    const cancelled = cancelTrade(shop, atCounter(view), view)!;
    expect(lines(cancelled)).toEqual(["npc: Stop wasting my time."]);
    expect(view.attempts).toEqual([]);
    expect(waitingOn(shop, cancelled)?.kind).toBe("choices");
  });
});

describe("exit", () => {
  const leaving: DialogDef = {
    script: [
      say("Hello."),
      {
        kind: "choices",
        options: [
          {
            label: "Bye",
            then: [
              { kind: "tag", tag: "left" },
              say("Mind the dark, {partner}."),
              { kind: "exit" },
              say("Unheard."),
            ],
          },
        ],
      },
      say("Unreached."),
    ],
  };

  it("ends the conversation there, holding only the lines said on the way out", () => {
    const view = partner();
    const left = chooseOption(leaving, openConversation(leaving, npc, view), 0, view)!;
    expect(left.exited).toBe(true);
    expect(lines(left)).toEqual(["npc: Mind the dark, ann."]);
    expect(view.attempts).toEqual([[{ effect: "tag", tag: "left" }]]);
  });

  it("leaves a conversation that is still waiting unmarked", () => {
    expect(openConversation(leaving, npc, partner()).exited).toBeUndefined();
  });
});

describe("goto", () => {
  it("lands after the anchor, wherever it is, and stops a loop that never waits", () => {
    const nested: DialogDef = {
      script: [
        {
          kind: "choices",
          options: [{ label: "In", then: [{ kind: "anchor", name: "deep" }, say("Deep.")] }],
        },
        say("Top."),
        { kind: "goto", name: "deep" },
      ],
    };
    const view = partner();
    const gone = chooseOption(nested, openConversation(nested, npc, view), 0, view)!;
    expect(lines(gone).slice(0, 3)).toEqual(["npc: Deep.", "npc: Top.", "npc: Deep."]);
    expect(gone.transcript.length).toBeLessThanOrEqual(MAX_STEPS_PER_PRESS);
    expect(waitingOn(nested, gone)).toBeNull();
  });

  it("carries on past a goto naming no anchor", () => {
    const lost: DialogDef = { script: [{ kind: "goto", name: "nowhere" }, say("Still here.")] };
    expect(lines(openConversation(lost, npc, partner()))).toEqual(["npc: Still here."]);
  });
});

describe("an if", () => {
  const gate: DialogDef = {
    script: [
      {
        kind: "if",
        when: { cond: "tagged", tag: "warden" },
        then: [say("Warden."), { kind: "switch", channel: "gate", to: "on" }],
        else: [say("Move along.")],
      },
      say("Good day."),
    ],
  };

  it("runs the first list when the condition holds, and carries on after the block", () => {
    const view = partner(undefined, ["warden"]);
    expect(lines(openConversation(gate, npc, view))).toEqual(["npc: Warden.", "npc: Good day."]);
    expect(view.attempts).toEqual([[{ effect: "switch", channel: "gate", to: "on" }]]);
  });

  it("runs the other list when it does not", () => {
    const view = partner();
    expect(lines(openConversation(gate, npc, view))).toEqual([
      "npc: Move along.",
      "npc: Good day.",
    ]);
    expect(view.attempts).toEqual([]);
  });

  it("asks whether a channel is switched on", () => {
    const porter: DialogDef = {
      script: [
        {
          kind: "if",
          when: { cond: "switched", channel: "gate" },
          then: [say("The gate stands open.")],
          else: [say("The gate is shut.")],
        },
      ],
    };
    const open = partner(undefined, [], ["gate"]);
    expect(lines(openConversation(porter, npc, open))).toEqual(["npc: The gate stands open."]);
    expect(lines(openConversation(porter, npc, partner()))).toEqual(["npc: The gate is shut."]);
  });

  it("asks whether the player is rated below a number", () => {
    const warden: DialogDef = {
      script: [
        {
          kind: "if",
          when: { cond: "rated_below", rating: 15 },
          then: [say("Not yet.")],
          else: [say("Go on.")],
        },
      ],
    };
    const at = (rating: number) => partner(undefined, [], [], rating);
    expect(lines(openConversation(warden, npc, at(14)))).toEqual(["npc: Not yet."]);
    expect(lines(openConversation(warden, npc, at(15)))).toEqual(["npc: Go on."]);
  });

  it("asks whether the player carries at least so many of a tile", () => {
    const cook: DialogDef = {
      script: [
        {
          kind: "if",
          when: { cond: "carrying", tileId: "cooked-meat", count: 2 },
          then: [say("Both done.")],
          else: [say("Keep at it.")],
        },
      ],
    };
    const holding = (count: number) =>
      partner(undefined, [], [], MIN_RATING, { "cooked-meat": count });
    expect(lines(openConversation(cook, npc, holding(1)))).toEqual(["npc: Keep at it."]);
    expect(lines(openConversation(cook, npc, holding(2)))).toEqual(["npc: Both done."]);
  });

  it("reads a negated group the other way round", () => {
    const stranger: DialogDef = {
      script: [
        {
          kind: "if",
          when: { combinator: "and", not: true, rules: [{ cond: "tagged", tag: "met" }] },
          then: [say("A new face.")],
          else: [say("Back again.")],
        },
      ],
    };
    expect(lines(openConversation(stranger, npc, partner(undefined, ["met"])))).toEqual([
      "npc: Back again.",
    ]);
  });
});
