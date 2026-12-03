import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import tilesJson from "../../data/tiles.json";
import type { BrainDef } from "../lib/brain";
import type { DialogDef } from "../lib/dialog";
import { DEFAULT_CONTAINER } from "../lib/item";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { statusesById } from "../lib/status";
import type { MapFile, PlacedTile, TileDef } from "../lib/types";
import { normalizeTiles } from "../lib/types";
import type { ObjectRef } from "./affordances";
import { BRAIN_TICK_MS, TICK_MS } from "./constants";
import { REFUSAL_NOTES, TRADE_REFUSED } from "./dialogRuntime";
import { GameSession, LOCAL_ACTOR_ID } from "./GameSession";
import { FRAME, tile } from "../lib/testTile";

const say = (text: string) => ({ kind: "say" as const, text });
const back = { kind: "goto" as const, name: "main" };

const dialog: DialogDef = {
  script: [
    say("Hello, {partner}."),
    { kind: "anchor", name: "main" },
    {
      kind: "choices",
      options: [
        { label: "Recipe", then: [say("Fourteen shards."), back] },
        {
          label: "Buy",
          then: [
            {
              kind: "request_trade",
              take: [{ tileId: "shard", count: 14 }],
              give: [{ tileId: "potion", count: 1 }],
              min: 1,
              max: 3,
              traded: [say("Here you go."), back],
              cancel: [say("Fine."), back],
            },
          ],
        },
        {
          label: "Bless me",
          then: [
            { kind: "add_status", statusId: "luminous" },
            { kind: "tag", tag: "blessed" },
            say("Shine."),
            back,
          ],
        },
        {
          label: "Cure me",
          then: [{ kind: "remove_status", statusId: "luminous" }, say("Dim."), back],
        },
        {
          label: "Bye",
          then: [say("Mind the dark \u2014 take a {item:potion}."), { kind: "exit" }],
        },
      ],
    },
  ],
};

const standsToServe: BrainDef = {
  initial: "idle",
  states: {
    idle: { do: [{ action: "hold" }] },
    serving: { onEnter: [{ effect: "say", text: "At your service." }], do: [{ action: "hold" }] },
  },
  transitions: [
    { from: "idle", if: { cond: "talking" }, to: "serving" },
    {
      from: "serving",
      if: { combinator: "and", not: true, rules: [{ cond: "talking" }] },
      to: "idle",
    },
  ],
};

const gatekeeper: DialogDef = {
  script: [
    { kind: "switch", channel: "gate", to: "toggle" },
    { kind: "say", text: "As you wish." },
  ],
};

const tiles: TileDef[] = [
  tile({ id: "grass" }),
  tile({
    id: "lever-off",
    interactions: { switch: { targetTileId: "lever-on" }, emit: { value: "off" } },
  }),
  tile({
    id: "lever-on",
    interactions: { switch: { targetTileId: "lever-off" }, emit: { value: "on" } },
  }),
  tile({
    id: "gate",
    height: 4,
    walkable: false,
    interactions: { receive: { tileId: "gate-open", when: "on", mode: "any" } },
  }),
  tile({
    id: "gate-open",
    interactions: { receive: { tileId: "gate", when: "off", mode: "all" } },
  }),
  tile({ id: "gatekeeper", height: 4, walkable: false, interactions: { dialog: gatekeeper } }),
  tile({
    id: "porter",
    height: 4,
    walkable: false,
    interactions: {
      dialog: {
        script: [
          {
            kind: "if",
            when: { cond: "switched", channel: "gate" },
            then: [{ kind: "say", text: "The gate stands open." }],
            else: [{ kind: "say", text: "The gate is shut." }],
          },
        ],
      },
    },
  }),
  tile({
    id: "innkeeper",
    height: 4,
    walkable: false,
    interactions: {
      dialog: {
        script: [
          {
            kind: "if",
            when: { cond: "tagged", tag: "stayed" },
            then: [{ kind: "say", text: "Your usual room, then." }],
            else: [
              { kind: "tag", tag: "stayed" },
              { kind: "say", text: "First night? Welcome." },
            ],
          },
        ],
      },
    },
  }),
  tile({
    id: "ferryman",
    height: 4,
    walkable: false,
    interactions: {
      dialog: {
        script: [
          { kind: "say", text: "Across you go." },
          { kind: "teleport", to: { x: -5, y: -5, z: 0 } },
        ],
      },
    },
  }),
  tile({ id: "wall", height: 8, walkable: false }),
  tile({ id: "step", height: 2, walkable: true }),
  tile({ id: "block", height: 4, walkable: true }),
  tile({
    id: "player",
    height: 4,
    kind: "battler",
    directional: true,
    walkable: false,
    variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
    interactions: {
      battler: {
        baseHp: 8,
        masteries: { toughness: 10 },
        naturalWeapon: {
          type: "weapon",
          damage: 5,
          def: 0,
          accuracy: 100,
          variance: 0,
          spd: 100,
          mastery: "fist",
        },
        kit: [{ slot: "bag", tileId: "bag", chance: 100 }],
      },
    },
  }),
  tile({
    id: "bag",
    kind: "item",
    intangible: true,
    interactions: { item: { ...DEFAULT_CONTAINER } },
  }),
  tile({
    id: "shard",
    kind: "item",
    intangible: true,
    interactions: { item: { type: "artifact", pile: 99 } },
  }),
  tile({
    id: "potion",
    kind: "item",
    intangible: true,
    interactions: { item: { type: "consumable", label: "Drink", hp: 0, pile: 4 } },
  }),
  tile({ id: "seller", height: 4, walkable: false, interactions: { dialog } }),
  tile({
    id: "pedlar",
    height: 4,
    walkable: false,
    interactions: {
      dialog: {
        script: [
          { kind: "anchor", name: "main" },
          {
            kind: "choices",
            options: [
              {
                label: "Trade",
                then: [{ kind: "open_trade", traded: [say("Pleasure."), back], cancel: [back] }],
              },
            ],
          },
        ],
      },
      merchant: {
        buys: [{ category: "armour" }],
        buyRate: 0.5,
        cash: 12,
        stock: [{ tileId: "iron-sword", count: 1 }],
      },
    },
  }),
  tile({ id: "mute", height: 4, walkable: false, actor: true }),
  tile({
    id: "server",
    height: 4,
    walkable: false,
    interactions: { dialog, brain: standsToServe },
  }),
  ...normalizeTiles(tilesJson as unknown[]).filter((t) =>
    [
      "noor-halabi",
      "bone",
      "gold",
      "gold-bar",
      "luminous-potion",
      "empty-bottle",
      "brannoc-hale",
      "iron-sword",
      "war-maul",
      "buckler",
      "idris-kaya",
      "amaru-quispe",
      "tove-arnesdatter",
      "cooked-meat",
      "raw-meat",
      "flame",
      "skin",
      "leather-cap",
      "iron-helm",
      "wolf-skin",
      "wolfskin-coat",
      "runa-hask",
      "simple-bow",
    ].includes(t.id),
  ),
];

const catalogue = statusesById(statusesJson);

function fieldWith(body: string, bx = 2, by = 0, half = 6): MapFile {
  let map = emptyMap();
  for (let x = -half; x <= half; x++) {
    for (let y = -half; y <= half; y++) {
      map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
  }
  map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: "player", direction: "e" }]);
  return replaceStack(map, bx, by, 0, [{ tileId: "grass" }, { tileId: body }]);
}

function bodyRef(session: GameSession, tileId: string): ObjectRef {
  const actor = session.actorSnapshots().find((a) => a.tileId === tileId)!;
  return { x: actor.x, y: actor.y, z: actor.z, stackIndex: actor.stackIndex };
}

function talkTo(session: GameSession, tileId: string): boolean {
  return session.talk({ kind: "open", ref: bodyRef(session, tileId) });
}

function press(session: GameSession, index: number) {
  session.talk({ kind: "choose", index });
  return session.getSnapshot().conversation;
}

function trade(session: GameSession, amount: number) {
  session.talk({ kind: "trade", amount });
  return session.getSnapshot().conversation;
}

const lastLine = (session: GameSession) =>
  session.getSnapshot().conversation?.transcript.at(-1)?.text;

function brainTick(session: GameSession): string[] {
  const said: string[] = [];
  for (let elapsed = 0; elapsed < BRAIN_TICK_MS; elapsed += TICK_MS) {
    session.tick(TICK_MS);
    for (const bubble of session.drainSpeech()) said.push(bubble.text);
  }
  return said;
}

function bagOf(session: GameSession) {
  return session
    .getSnapshot()
    .equipment.bag?.contents?.map((i) => (i.count ? `${i.tileId}x${i.count}` : i.tileId));
}

describe("opening a conversation", () => {
  it("opens on the seller at its first choice, and reports it once", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    expect(talkTo(session, "seller")).toBe(true);
    const conversation = session.getSnapshot().conversation;
    expect(conversation).toMatchObject({ tileId: "seller", pc: [2] });
    expect(conversation?.transcript[0]?.text).toMatch(/^Hello, .+\.$/);
    expect(conversation?.transcript[0]?.text).not.toContain("local");
    expect(session.drainConversationChanges()).toEqual(["local"]);
    expect(session.drainConversationChanges()).toEqual([]);
  });

  it("refuses a body with no dialog, and one out of reach", () => {
    expect(talkTo(new GameSession(fieldWith("mute"), tiles), "mute")).toBe(false);
    expect(talkTo(new GameSession(fieldWith("seller", 4, 0), tiles), "seller")).toBe(false);
    expect(talkTo(new GameSession(fieldWith("seller", 3, 1), tiles), "seller")).toBe(true);
  });

  it("refuses through a wall", () => {
    let map = fieldWith("seller");
    map = replaceStack(map, 1, 0, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    expect(talkTo(new GameSession(map, tiles), "seller")).toBe(false);
  });

  it("talks across a step, and not up a whole level", () => {
    let map = fieldWith("seller");
    map = replaceStack(map, 2, 0, 0, [
      { tileId: "grass" },
      { tileId: "step" },
      { tileId: "seller" },
    ]);
    expect(talkTo(new GameSession(map, tiles), "seller")).toBe(true);
    map = replaceStack(map, 2, 0, 0, [
      { tileId: "grass" },
      { tileId: "block" },
      { tileId: "seller" },
    ]);
    expect(talkTo(new GameSession(map, tiles), "seller")).toBe(false);
  });

  it("closes when the player walks out of reach, silently", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    talkTo(session, "seller");
    session.drainConversationChanges();
    session.setInput({ directions: ["w"] });
    for (let elapsed = 0; elapsed < 4 * 400; elapsed += TICK_MS) session.tick(TICK_MS);
    session.setInput({ directions: [] });
    expect(session.getSnapshot().conversation).toBeNull();
    expect(session.drainConversationChanges()).toEqual(["local"]);
  });

  it("closes on Close, once", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    talkTo(session, "seller");
    expect(session.talk({ kind: "close" })).toBe(true);
    expect(session.getSnapshot().conversation).toBeNull();
    expect(session.talk({ kind: "close" })).toBe(false);
  });

  it("is a body at all: a tile with only a dialog is adopted", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    expect(
      session
        .actorSnapshots()
        .map((a) => a.tileId)
        .sort(),
    ).toEqual(["player", "seller"]);
  });
});

describe("pressing", () => {
  it("answers in place of what was said before, and comes back to the menu", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    talkTo(session, "seller");
    const after = press(session, 0);
    expect(after?.transcript.map((e) => e.text)).toEqual(["Fourteen shards."]);
    expect(after?.pc).toEqual([2]);
  });

  it("closes on an exit, and the seller says its parting line aloud", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    talkTo(session, "seller");
    session.drainConversationChanges();
    expect(press(session, 4)).toBeNull();
    expect(session.drainConversationChanges()).toEqual(["local"]);
    const seller = session.actorSnapshots().find((a) => a.tileId === "seller")!;
    expect(session.drainSpeech().map((b) => [b.actorId, b.text])).toEqual([
      [seller.id, `Mind the dark - take a ${tiles.find((t) => t.id === "potion")!.name}.`],
    ]);
  });

  it("ignores a press with no panel open, and one at nothing", () => {
    const session = new GameSession(fieldWith("seller"), tiles);
    expect(session.talk({ kind: "choose", index: 0 })).toBe(false);
    talkTo(session, "seller");
    expect(session.talk({ kind: "choose", index: 7 })).toBe(false);
  });

  it("lets the brain stand to serve while anybody is talking", () => {
    const session = new GameSession(fieldWith("server"), tiles);
    expect(brainTick(session)).toEqual([]);
    talkTo(session, "server");
    expect(brainTick(session)).toEqual(["At your service."]);
    session.talk({ kind: "close" });
    brainTick(session);
    talkTo(session, "server");
    expect(brainTick(session)).toEqual(["At your service."]);
  });
});

describe("trading through the panel", () => {
  function shopWith(south: PlacedTile | null): GameSession {
    let map = fieldWith("seller");
    if (south) map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, south]);
    return new GameSession(map, tiles, { statuses: catalogue });
  }

  it("takes the shards and hands over the potion, announcing the kit once", () => {
    const session = shopWith({ tileId: "shard", count: 14 });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.drainEquipmentChanges();
    talkTo(session, "seller");
    press(session, 1);
    expect(
      trade(session, 1)
        ?.transcript.slice(-2)
        .map((e) => e.text),
    ).toEqual(["Traded x1.", "Here you go."]);
    expect(bagOf(session)).toEqual(["potion"]);
    expect(session.drainEquipmentChanges()).toEqual([session.getSnapshot().self.id]);
  });

  it("refuses when short, notes it, and leaves the kit alone", () => {
    const session = shopWith({ tileId: "shard", count: 13 });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.drainEquipmentChanges();
    talkTo(session, "seller");
    press(session, 1);
    expect(trade(session, 1)?.transcript.at(-1)?.text).toBe(TRADE_REFUSED);
    expect(bagOf(session)).toEqual(["shardx13"]);
    expect(session.drainEquipmentChanges()).toEqual([]);
  });

  it("pays out of a bag held in a hand", () => {
    const session = shopWith({
      tileId: "bag",
      itemId: "itm_purse",
      contents: [{ id: "itm_shards", tileId: "shard", count: 30 }],
    });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    expect(session.getSnapshot().equipment.offhand?.tileId).toBe("bag");
    talkTo(session, "seller");
    press(session, 1);
    expect(lastLine(session)).not.toBe(TRADE_REFUSED);
    trade(session, 2);
    expect(session.getSnapshot().equipment.offhand?.contents).toEqual([
      { id: "itm_shards", tileId: "shard", count: 2 },
    ]);
    expect(bagOf(session)).toEqual(["potionx2"]);
  });

  it("runs the cancel branch on Cancel", () => {
    const session = shopWith(null);
    talkTo(session, "seller");
    press(session, 1);
    session.talk({ kind: "cancel" });
    expect(lastLine(session)).toBe("Fine.");
  });

  it("grants and removes a status, and writes a tag", () => {
    const session = shopWith(null);
    talkTo(session, "seller");
    expect(press(session, 2)?.transcript.at(-1)?.text).toBe("Shine.");
    expect(session.statusesOf("local")?.map((s) => s.defId)).toEqual(["luminous"]);
    expect(session.getSnapshot().tags).toEqual(["blessed"]);
    expect(press(session, 3)?.transcript.at(-1)?.text).toBe("Dim.");
    expect(session.statusesOf("local")).toEqual([]);
  });
});

function carried(session: GameSession, tileId: string) {
  return session.getSnapshot().equipment.bag!.contents!.find((item) => item.tileId === tileId)!;
}

function deal(
  session: GameSession,
  mine: { items?: { tileId: string; count: number }[]; cash?: number },
  theirs: { items?: { tileId: string; count: number }[]; cash?: number },
) {
  session.talk({
    kind: "deal",
    deal: {
      mine: {
        items: (mine.items ?? []).map(({ tileId, count }) => ({
          itemId: carried(session, tileId).id,
          count,
        })),
        cash: mine.cash ?? 0,
      },
      theirs: { items: theirs.items ?? [], cash: theirs.cash ?? 0 },
    },
  });
}

describe("Noor Halabi's apothecary, as authored", () => {
  it("sells two potions, buys three bottles, and refuses when short", () => {
    let map = fieldWith("noor-halabi");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 28 }]);
    map = replaceStack(map, 1, 1, 0, [{ tileId: "grass" }, { tileId: "empty-bottle", count: 3 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.pickUp({ x: 1, y: 1, z: 0, stackIndex: 1 });

    talkTo(session, "noor-halabi");
    expect(lastLine(session)).toContain("I sell potions");
    press(session, 0);
    deal(session, { cash: 28 }, { items: [{ tileId: "luminous-potion", count: 2 }] });
    expect(bagOf(session)).toEqual(["empty-bottlex3", "luminous-potionx2"]);

    press(session, 0);
    deal(session, { items: [{ tileId: "empty-bottle", count: 3 }] }, { cash: 6 });
    expect(lastLine(session)).toContain("Thank you.");
    expect(bagOf(session)).toEqual(["luminous-potionx2", "goldx6"]);

    press(session, 0);
    deal(session, { cash: 6 }, { items: [{ tileId: "luminous-potion", count: 1 }] });
    expect(lastLine(session)).toBe(REFUSAL_NOTES["not-worth-it"]);
    expect(bagOf(session)).toEqual(["luminous-potionx2", "goldx6"]);
  });
});

describe("paying an authored shop in cash", () => {
  it("breaks a gold bar for a potion and gives the change in gold", () => {
    let map = fieldWith("noor-halabi");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "gold-bar", count: 1 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });

    talkTo(session, "noor-halabi");
    press(session, 0);
    deal(session, { cash: 14 }, { items: [{ tileId: "luminous-potion", count: 1 }] });
    expect(bagOf(session)).toEqual(["goldx86", "luminous-potion"]);
  });

  it("buys bones at the smithy for gold", () => {
    let map = fieldWith("brannoc-hale");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "bone", count: 12 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });

    talkTo(session, "brannoc-hale");
    press(session, 0);
    deal(session, { items: [{ tileId: "bone", count: 12 }] }, { cash: 12 });
    expect(bagOf(session)).toEqual(["goldx12"]);
  });
});

describe("Brannoc Hale's smithy, as authored", () => {
  it("sells a sword and a maul, and refuses when short", () => {
    let map = fieldWith("brannoc-hale");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 99 }]);
    map = replaceStack(map, 1, 1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 41 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.pickUp({ x: 1, y: 1, z: 0, stackIndex: 1 });

    talkTo(session, "brannoc-hale");
    expect(lastLine(session)).toContain("Don't touch the hot ones");

    press(session, 0);
    expect(lastLine(session)).toContain("Swords on that wall");
    deal(session, { cash: 30 }, { items: [{ tileId: "iron-sword", count: 1 }] });
    press(session, 0);
    deal(session, { cash: 110 }, { items: [{ tileId: "war-maul", count: 1 }] });
    expect(bagOf(session)).toEqual(["iron-sword", "war-maul"]);

    press(session, 0);
    deal(session, {}, { items: [{ tileId: "buckler", count: 1 }] });
    expect(lastLine(session)).toBe(REFUSAL_NOTES["not-worth-it"]);
    session.talk({ kind: "cancel" });
    expect(lastLine(session)).toBe("Right. What else?");
  });
});

describe("Idris Kaya's leather, as authored", () => {
  it("takes skins at their full price for a helm, keeps none of them, and takes gold for the rest", () => {
    let map = fieldWith("idris-kaya");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "skin", count: 12 }]);
    map = replaceStack(map, 0, -1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 35 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.pickUp({ x: 0, y: -1, z: 0, stackIndex: 1 });
    const skins = session.getSnapshot().equipment.bag!.contents!.find((i) => i.tileId === "skin")!;

    talkTo(session, "idris-kaya");
    expect(press(session, 0)?.merchant?.cash).toBe(0);
    session.talk({
      kind: "deal",
      deal: {
        mine: { items: [{ itemId: skins.id, count: 5 }], cash: 14 },
        theirs: { items: [{ tileId: "iron-helm", count: 1 }], cash: 0 },
      },
    });
    expect(bagOf(session)).toEqual(["skinx7", "goldx21", "iron-helm"]);

    press(session, 0);
    const merchant = session.getSnapshot().conversation?.merchant;
    expect(merchant?.cash).toBe(14);
    expect(merchant?.stock.some((entry) => entry.tileId === "skin")).toBe(false);
  });
});

describe("Amaru Quispe's wolfskin, as authored", () => {
  it("sells the wolfskin coat for wolf skins and gold, and keeps none of the skins", () => {
    let map = fieldWith("amaru-quispe");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "wolf-skin", count: 7 }]);
    map = replaceStack(map, 0, -1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 45 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    session.pickUp({ x: 0, y: -1, z: 0, stackIndex: 1 });

    talkTo(session, "amaru-quispe");
    press(session, 0);
    expect(lastLine(session)).toContain("the wolfskin over there");
    deal(
      session,
      { items: [{ tileId: "wolf-skin", count: 5 }], cash: 45 },
      { items: [{ tileId: "wolfskin-coat", count: 1 }] },
    );
    expect(bagOf(session)).toEqual(["wolf-skinx2", "wolfskin-coat"]);

    press(session, 0);
    const merchant = session.getSnapshot().conversation?.merchant;
    expect(merchant?.stock.some((entry) => entry.tileId === "wolf-skin")).toBe(false);
  });
});

describe("Tove's cooking lesson, as authored", () => {
  const FLAME: ObjectRef = { x: 0, y: 1, z: 0, stackIndex: 1 };

  function beach(): GameSession {
    const map = replaceStack(fieldWith("tove-arnesdatter"), 0, 1, 0, [
      { tileId: "grass" },
      { tileId: "flame" },
    ]);
    return new GameSession(map, tiles, { statuses: catalogue });
  }

  it("gives raw meat and sends you to the fire until you come back with it cooked", () => {
    const session = beach();

    talkTo(session, "tove-arnesdatter");
    trade(session, 1);
    expect(bagOf(session)).toEqual(["raw-meatx2"]);
    expect(session.conversationOf(LOCAL_ACTOR_ID)).toBeNull();

    talkTo(session, "tove-arnesdatter");
    expect(session.conversationOf(LOCAL_ACTOR_ID)).toBeNull();
    expect(bagOf(session)).toEqual(["raw-meatx2"]);

    expect(session.craft(FLAME, 0)).toBe(true);
    talkTo(session, "tove-arnesdatter");
    expect(lastLine(session)).toContain("But you'll wake");
    press(session, 0);
    expect(lastLine(session)).toContain("Rune Isle.");

    session.talk({ kind: "close" });
    talkTo(session, "tove-arnesdatter");
    expect(session.getSnapshot().conversation?.transcript[0]?.text).toContain("Still here?");
  });

  it("lets a player who has no meat left on them go on", () => {
    const session = beach();

    talkTo(session, "tove-arnesdatter");
    trade(session, 1);
    expect(session.drop({ kind: "contents", index: 0 }, { x: 1, y: 1, z: 0 })).toBe(true);
    talkTo(session, "tove-arnesdatter");
    expect(lastLine(session)).toContain("But you'll wake");
  });
});

describe("Runa Hask's old bow, as authored", () => {
  it("sells her one spare bow for ten gold, and not a second time", () => {
    let map = fieldWith("runa-hask");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "gold", count: 25 }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });

    talkTo(session, "runa-hask");
    press(session, 2);
    expect(lastLine(session)).toContain("deer and rabbits");
    trade(session, 1);
    expect(bagOf(session)).toEqual(["goldx15", "simple-bow"]);

    press(session, 2);
    expect(lastLine(session)).toContain("only spare");
    expect(bagOf(session)).toEqual(["goldx15", "simple-bow"]);
  });
});

describe("a gatekeeper who throws a lever", () => {
  function gateWorld(): GameSession {
    let map = fieldWith("gatekeeper");
    map = replaceStack(map, -4, -4, 0, [
      { tileId: "grass" },
      { tileId: "lever-off", channel: "gate" },
    ]);
    map = replaceStack(map, -4, 4, 0, [{ tileId: "grass" }, { tileId: "gate", channel: "gate" }]);
    return new GameSession(map, tiles);
  }
  const top = (session: GameSession, x: number, y: number) =>
    getStack(session.getMap(), x, y, 0).at(-1)?.tileId;

  it("throws the lever on the gate's channel, and the gate opens", () => {
    const session = gateWorld();

    talkTo(session, "gatekeeper");
    session.tick(TICK_MS);

    expect(lastLine(session)).toBe("As you wish.");
    expect(top(session, -4, -4)).toBe("lever-on");
    expect(top(session, -4, 4)).toBe("gate-open");
  });
});

describe("a ferryman who teleports", () => {
  const self = (session: GameSession) =>
    session.actorSnapshots().find((actor) => actor.id === LOCAL_ACTOR_ID)!;

  it("moves the player to the cell the script names, and the conversation ends there", () => {
    const session = new GameSession(fieldWith("ferryman"), tiles);

    talkTo(session, "ferryman");
    session.tick(TICK_MS);

    expect(self(session)).toMatchObject({ x: -5, y: -5, z: 0 });
    expect(session.getSnapshot().conversation).toBeNull();
  });

  it("leaves the player where they are when their body does not fit there", () => {
    const map = replaceStack(fieldWith("ferryman"), -5, -5, 0, [{ tileId: "wall" }]);
    const session = new GameSession(map, tiles);

    talkTo(session, "ferryman");
    session.tick(TICK_MS);

    expect(self(session)).toMatchObject({ x: 0, y: 0, z: 0 });
    expect(lastLine(session)).toBe("Across you go.");
  });
});

describe("an innkeeper who remembers you by a tag", () => {
  it("greets a first visit one way, tags it, and greets the next visit the other way", () => {
    const session = new GameSession(fieldWith("innkeeper"), tiles);

    talkTo(session, "innkeeper");
    expect(lastLine(session)).toBe("First night? Welcome.");
    session.talk({ kind: "close" });

    talkTo(session, "innkeeper");
    expect(lastLine(session)).toBe("Your usual room, then.");
  });
});

describe("a porter who answers by a lever's channel", () => {
  function porterWorld(lever: "lever-on" | "lever-off"): GameSession {
    const map = replaceStack(fieldWith("porter"), -4, -4, 0, [
      { tileId: "grass" },
      { tileId: lever, channel: "gate" },
    ]);
    return new GameSession(map, tiles);
  }

  it("says the gate is open while a lever on its channel is on", () => {
    const session = porterWorld("lever-on");
    talkTo(session, "porter");
    expect(lastLine(session)).toBe("The gate stands open.");
  });

  it("says it is shut while every lever on the channel is off", () => {
    const session = porterWorld("lever-off");
    talkTo(session, "porter");
    expect(lastLine(session)).toBe("The gate is shut.");
  });
});

describe("trading with a merchant", () => {
  function pedlarWithCapAtFeet(): GameSession {
    let map = fieldWith("pedlar");
    map = replaceStack(map, 0, 1, 0, [{ tileId: "grass" }, { tileId: "leather-cap" }]);
    const session = new GameSession(map, tiles, { statuses: catalogue });
    session.pickUp({ x: 0, y: 1, z: 0, stackIndex: 1 });
    return session;
  }

  const capId = (session: GameSession) =>
    session.getSnapshot().equipment.bag!.contents!.find((i) => i.tileId === "leather-cap")!.id;

  it("shows its cash and stock only while the trade window is open", () => {
    const session = pedlarWithCapAtFeet();
    talkTo(session, "pedlar");
    expect(session.getSnapshot().conversation?.merchant).toBeUndefined();
    expect(press(session, 0)?.merchant).toEqual({
      cash: 12,
      stock: [{ tileId: "iron-sword", count: 1 }],
    });
  });

  it("buys a cap for half its price and keeps it in stock for the next visit", () => {
    const session = pedlarWithCapAtFeet();
    talkTo(session, "pedlar");
    press(session, 0);
    session.talk({
      kind: "deal",
      deal: {
        mine: { items: [{ itemId: capId(session), count: 1 }], cash: 0 },
        theirs: { items: [], cash: 5 },
      },
    });
    expect(lastLine(session)).toBe("Pleasure.");
    expect(bagOf(session)).toEqual(["goldx5"]);

    session.talk({ kind: "close" });
    talkTo(session, "pedlar");
    expect(press(session, 0)?.merchant).toEqual({
      cash: 7,
      stock: [
        { tileId: "iron-sword", count: 1 },
        { tileId: "leather-cap", count: 1 },
      ],
    });
  });

  it("notes a deal it will not take and leaves the window open", () => {
    const session = pedlarWithCapAtFeet();
    talkTo(session, "pedlar");
    press(session, 0);
    session.talk({
      kind: "deal",
      deal: {
        mine: { items: [{ itemId: capId(session), count: 1 }], cash: 0 },
        theirs: { items: [], cash: 6 },
      },
    });
    expect(lastLine(session)).toBe(REFUSAL_NOTES["not-worth-it"]);
    expect(bagOf(session)).toEqual(["leather-cap"]);
    expect(session.getSnapshot().conversation?.merchant?.cash).toBe(12);
  });
});
