import { describe, expect, it } from "vitest";
import { nearest, slot, type BrainCondition, type BrainDef } from "../lib/brain";
import { group } from "../lib/conditions";
import { brainOscillations } from "./brainOscillation";

const PREY = slot("prey");

const near = (cells: number): BrainCondition => ({ cond: "in_range", of: PREY, cells });
const far = (cells: number): BrainCondition => ({ cond: "out_of_range", of: PREY, cells });
const hurt: BrainCondition = { cond: "health", atMostPercent: 25 };
const struck: BrainCondition = { cond: "attacked" };

/** A creature that hunts whoever it sees and runs from them once it is hurt. */
function fleeing(
  leave: BrainCondition,
  extra: BrainDef["transitions"] = [],
  flee: BrainDef["states"][string] = { do: [{ action: "step_away_from", of: PREY }] },
): BrainDef {
  return {
    initial: "idle",
    states: {
      idle: { do: [{ action: "hold" }] },
      hunting: { do: [{ action: "attack", of: PREY }, { action: "hold" }] },
      flee,
    },
    transitions: [
      {
        from: ["idle", "hunting"],
        if: group("and", [hurt, near(8)]),
        to: "flee",
      },
      ...extra,
      {
        from: "idle",
        if: { cond: "in_los", of: nearest("player"), cells: 3 },
        bind: { prey: nearest("player") },
        to: "hunting",
      },
      { from: "flee", if: leave, to: "idle" },
    ],
  };
}

const kinds = (brain: BrainDef) =>
  brainOscillations(brain).map((o) => `${o.kind}: ${o.steps.map((s) => s.from).join(" → ")}`);

describe("brainOscillations", () => {
  it.each<[string, BrainDef, string[]]>([
    [
      "a blow that pulls a hurt creature out of its flight",
      fleeing(far(12), [
        { from: "any", if: struck, bind: { prey: { type: "attacker" } }, to: "hunting" },
      ]),
      ["every_turn: hunting → flee"],
    ],
    [
      "a flight that stops at the distance it starts at",
      fleeing(far(8)),
      ["threshold: idle → flee"],
    ],
    ["a flight that runs on past where it starts", fleeing(far(12)), []],
    ["a flight that stops on a timer", fleeing({ cond: "after", ms: 4000 }), []],
    [
      "a flight whose stop is shadowed by a row that keeps it running",
      fleeing(far(8), [{ from: "flee", if: hurt, to: "flee" }]),
      [],
    ],
  ])("%s", (_, brain, expected) => {
    expect(kinds(brain)).toEqual(expected);
  });

  it("reads the hour of a sleep as one clock, so waking and sleeping cannot both hold", () => {
    const day: BrainCondition = { cond: "time_of_day", fromHour: 7, toHour: 19 };
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [{ action: "hold" }] }, sleeping: { do: [{ action: "hold" }] } },
      transitions: [
        { from: "idle", if: day, to: "sleeping" },
        { from: "sleeping", if: group("and", [day], true), to: "idle" },
      ],
    };
    expect(kinds(brain)).toEqual([]);
  });

  it("knows a state ending in hold is never stuck", () => {
    const brain: BrainDef = {
      initial: "homing",
      states: {
        homing: { do: [{ action: "step_toward", of: { type: "home" } }, { action: "hold" }] },
        unsticking: { do: [{ action: "walk_n_steps", steps: 1 }] },
      },
      transitions: [
        { from: "homing", if: { cond: "stuck" }, to: "unsticking" },
        {
          from: "unsticking",
          if: { cond: "out_of_range", of: { type: "home" }, cells: 8 },
          to: "homing",
        },
      ],
    };
    expect(kinds(brain)).toEqual([]);
  });

  describe("a state entered to cast and left on the next turn", () => {
    const casting = (guard: BrainCondition[]): BrainDef => ({
      initial: "hunting",
      states: {
        hunting: { do: [{ action: "hold" }] },
        icing: { do: [{ action: "cast", spell: 2 }, { action: "hold" }] },
      },
      transitions: [
        {
          from: "hunting",
          if: group("and", [hurt, group("and", [{ cond: "status", id: "iced" }], true), ...guard]),
          to: "icing",
        },
        { from: "icing", if: { cond: "after", ms: 0 }, to: "hunting" },
      ],
    });

    it("is entered every turn its spell is cooling", () => {
      expect(kinds(casting([]))).toEqual(["every_turn: hunting → icing"]);
    });

    it("is entered once when it waits for the spell to be ready", () => {
      expect(kinds(casting([{ cond: "spell_ready", spell: 2 }]))).toEqual([]);
    });
  });

  it("names the world that drives the loop", () => {
    const [found] = brainOscillations(fleeing(far(8)));
    expect(found?.witness).toContain(
      "nearest:player 8 cells away then nearest:player 9 cells away",
    );
  });
});
