import { describe, expect, it } from "vitest";
import {
  type Masteries,
  MAX_MASTERY,
  RATING_PER_ARCANE,
  RATING_PER_BEST_WEAPON,
  RATING_PER_TOUGHNESS,
} from "../lib/mastery";
import tilesJson from "../../data/tiles.json";
import traitsJson from "../../data/traits.json";
import type { Selector } from "../lib/brain";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { FRAME, tile } from "../lib/testTile";
import { normalizeTiles, type MapFile, type TileDef } from "../lib/types";
import {
  brainExpansionIssues,
  catalogueBreaks,
  checkBrain,
  checkTrait,
  expandBrain,
  traitsById,
  type AuthoredBrain,
  type TraitCatalogue,
} from "../lib/traits";
import { initialMemory, stepBrain, type BrainMemory } from "./brainRuntime";
import { BRAIN_TICK_MS, TICK_MS } from "./constants";
import { GameSession } from "./GameSession";
import { brainContext } from "./testBrainContext";

const slot = (name: string): Selector => ({ type: "slot", data: { name } });

const NIGHT = { cond: "time_of_day", fromHour: 19, toHour: 6 } as const;
const MIDNIGHT = 0;
const NOON = 12 * 60;

const CATALOGUE: TraitCatalogue = traitsById([
  {
    id: "fights-back",
    name: "Fights back",
    params: {
      fight: { kind: "state", band: "fight" },
      target: { kind: "slot", holds: "body" },
      calm: { kind: "cells", default: 12 },
    },
    triggers: [
      {
        band: "danger",
        retarget: true,
        if: { cond: "attacked" },
        bind: { target: { type: "attacker" } },
        to: "fight",
      },
    ],
    transitions: [
      {
        from: "fight",
        if: { cond: "out_of_range", of: slot("target"), cells: { arg: "calm" } },
        to: "rest",
      },
    ],
  },
  {
    id: "sleeps",
    name: "Sleeps",
    params: { while: { kind: "condition" } },
    states: { sleeping: { band: "rest", do: [{ action: "hold" }] } },
    triggers: [{ if: { arg: "while" }, to: "sleeping" }],
    transitions: [
      {
        from: "sleeping",
        if: { combinator: "and", not: true, rules: [{ arg: "while" }] },
        to: "rest",
      },
    ],
  },
  {
    id: "returns-home",
    name: "Returns home",
    params: { leash: { kind: "cells" } },
    states: {
      homing: { band: "roam", do: [{ action: "step_toward", of: { type: "home" } }] },
    },
    triggers: [
      {
        band: "errand",
        if: { cond: "out_of_range", of: { type: "home" }, cells: { arg: "leash" } },
        to: "homing",
      },
    ],
    transitions: [
      { from: "homing", if: { cond: "in_range", of: { type: "home" }, cells: 1 }, to: "rest" },
    ],
  },
  {
    id: "investigates-noises",
    name: "Investigates noises",
    params: { within: { kind: "cells" }, cry: { kind: "text", optional: true } },
    slots: { source: "body" },
    states: {
      investigating: {
        band: "errand",
        onEnter: [{ effect: "noise", text: { arg: "cry" } }],
        do: [{ action: "step_toward", of: slot("source") }],
      },
    },
    triggers: [
      {
        if: { cond: "heard_noise", cells: { arg: "within" } },
        bind: { source: { type: "speaker" } },
        to: "investigating",
      },
    ],
    transitions: [{ from: "investigating", if: { cond: "after", ms: 5000 }, to: "rest" }],
  },
  {
    id: "eats",
    name: "Eats",
    params: { food: { kind: "things" }, urge: { kind: "band", default: "need" } },
    slots: { meal: "thing" },
    states: { feeding: { band: "need", do: [{ action: "consume", of: slot("meal") }] } },
    triggers: [
      {
        band: { arg: "urge" },
        retarget: true,
        if: { cond: "in_los", of: { type: "thing", data: { tileIds: { arg: "food" } } }, cells: 9 },
        bind: { meal: { type: "thing", data: { tileIds: { arg: "food" } } } },
        to: "feeding",
      },
    ],
  },
  {
    id: "stalks",
    name: "Stalks",
    params: { prey: { kind: "bodies" } },
    slots: { quarry: "body" },
    states: { stalking: { band: "errand", do: [{ action: "step_toward", of: slot("quarry") }] } },
    triggers: [
      {
        if: {
          cond: "in_los",
          of: { type: "nearest", data: { tileIds: { arg: "prey" } } },
          cells: 9,
        },
        bind: { quarry: { type: "nearest", data: { tileIds: { arg: "prey" } } } },
        to: "stalking",
      },
    ],
  },
  {
    id: "dives",
    name: "Dives",
    params: { prey: { kind: "bodies" } },
    slots: { quarry: "body" },
    states: {
      diving: { band: "fight", do: [{ action: "hold" }] },
      veering: { band: "need", do: [{ action: "hold" }] },
    },
    triggers: [
      {
        retarget: true,
        if: {
          cond: "in_los",
          of: { type: "nearest", data: { tileIds: { arg: "prey" } } },
          cells: 8,
        },
        bind: { quarry: { type: "nearest", data: { tileIds: { arg: "prey" } } } },
        to: "diving",
      },
    ],
    transitions: [{ from: "diving", if: { cond: "after", ms: 0 }, to: "veering" }],
  },
  {
    id: "flee",
    name: "Flee",
    params: { from: { kind: "slot", holds: "body" } },
    states: { fleeing: { band: "danger", do: [{ action: "step_away_from", of: slot("from") }] } },
    transitions: [
      { from: "fleeing", if: { cond: "out_of_range", of: slot("from"), cells: 8 }, to: "rest" },
    ],
    returns: "fleeing",
  },
  {
    id: "predator",
    name: "Predator",
    params: {
      fight: { kind: "state", band: "fight" },
      target: { kind: "slot", holds: "body" },
      leash: { kind: "cells" },
    },
    traits: [
      { trait: "fights-back", with: { fight: "fight", target: "target" } },
      { trait: "returns-home", with: { leash: { arg: "leash" } } },
    ],
  },
]);

function wolf(traits: AuthoredBrain["traits"]): AuthoredBrain {
  return {
    initial: "prowling",
    states: {
      prowling: { do: [{ action: "hold" }] },
      hunting: { do: [{ action: "attack", of: slot("prey") }, { action: "hold" }] },
    },
    transitions: [],
    traits,
  };
}

function expanded(authored: AuthoredBrain) {
  const { brain, issues } = expandBrain(authored, CATALOGUE, "wolf");
  expect(issues.filter((issue) => issue.severity === "error")).toEqual([]);
  return brain!;
}

function stateOf(state: string): (name: string) => boolean {
  return (name) => name === state || name.endsWith(`/${state}`);
}

function startIn(brain: ReturnType<typeof expanded>, state: string): BrainMemory {
  const name = Object.keys(brain.states).find(stateOf(state));
  expect(name, `a state called ${state}`).toBeDefined();
  return { ...initialMemory(brain), state: name!, started: true };
}

function isIn(memory: BrainMemory, state: string): boolean {
  return stateOf(state)(memory.state);
}

const PREDATOR_AND_SLEEPER = wolf([
  { trait: "predator", with: { fight: "hunting", target: "prey", leash: 10 } },
  { trait: "sleeps", with: { while: NIGHT } },
]);

describe("a brain built from traits", () => {
  it("turns on whoever hits it, even asleep", () => {
    const brain = expanded(PREDATOR_AND_SLEEPER);
    const memory = startIn(brain, "sleeping");
    const c = brainContext({ minutesOfDay: MIDNIGHT, hurtBy: () => ["alice"] });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("hunting");
    expect(c.attack).toHaveBeenCalledWith("alice");
  });

  it("does not fall asleep in the middle of a fight", () => {
    const brain = expanded(PREDATOR_AND_SLEEPER);
    const memory = startIn(brain, "hunting");
    memory.blackboard.prey = { kind: "body", id: "alice" };
    const c = brainContext({ minutesOfDay: MIDNIGHT, positionOf: () => ({ x: 1, y: 0, z: 0 }) });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("hunting");
  });

  it("goes to sleep on its way home, from the same bundle as the fight it will not leave", () => {
    const brain = expanded(PREDATOR_AND_SLEEPER);
    const memory = startIn(brain, "homing");
    const c = brainContext({ minutesOfDay: MIDNIGHT, home: { x: 20, y: 0, z: 0 } });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(isIn(memory, "sleeping")).toBe(true);
  });

  it("goes back to the state it started in once the fight is over", () => {
    const brain = expanded(PREDATOR_AND_SLEEPER);
    const memory = startIn(brain, "hunting");
    memory.blackboard.prey = { kind: "body", id: "alice" };
    const c = brainContext({ minutesOfDay: NOON, positionOf: () => ({ x: 30, y: 0, z: 0 }) });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("prowling");
  });

  it("turns on a second attacker in the middle of a fight with the first", () => {
    const brain = expanded(PREDATOR_AND_SLEEPER);
    const memory = startIn(brain, "hunting");
    memory.blackboard.prey = { kind: "body", id: "alice" };
    const c = brainContext({
      hurtBy: () => ["bob"],
      positionOf: () => ({ x: 1, y: 0, z: 0 }),
    });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.attack).toHaveBeenCalledWith("bob");
  });

  it("keeps re-pointing a state it is in ahead of that state's own way out", () => {
    const brain = expanded(wolf([{ trait: "dives", with: { prey: ["player"] } }]));
    const inView = brainContext({
      nearestOnTile: () => "alice",
      positionOf: () => ({ x: 3, y: 0, z: 0 }),
    });
    const diving = startIn(brain, "diving");
    const lostSight = startIn(brain, "diving");

    stepBrain(brain, diving, BRAIN_TICK_MS, inView);
    stepBrain(brain, lostSight, BRAIN_TICK_MS, brainContext());

    expect(isIn(diving, "diving")).toBe(true);
    expect(isIn(lostSight, "veering")).toBe(true);
  });

  describe("errands and the walk home", () => {
    const troll = wolf([
      { trait: "returns-home", with: { leash: 8 } },
      { trait: "investigates-noises", with: { within: 20 } },
    ]);
    const farFromHome = { home: { x: 30, y: 0, z: 0 } };
    const noise = () => [{ sourceId: "alice", text: "clang" }];

    it("leaves the walk home to go and look at a sound", () => {
      const brain = expanded(troll);
      const memory = startIn(brain, "homing");
      const c = brainContext({
        ...farFromHome,
        heardNoise: noise,
        positionOf: () => ({ x: 3, y: 0, z: 0 }),
      });

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(isIn(memory, "investigating")).toBe(true);
    });

    it("does not give up on a sound to go home", () => {
      const brain = expanded(troll);
      const memory = startIn(brain, "investigating");
      const c = brainContext(farFromHome);

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(isIn(memory, "investigating")).toBe(true);
    });

    it("goes home first when both call at once from its idle state", () => {
      const brain = expanded(troll);
      const memory = startIn(brain, "prowling");
      const c = brainContext({
        ...farFromHome,
        heardNoise: noise,
        positionOf: () => ({ x: 3, y: 0, z: 0 }),
      });

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(isIn(memory, "homing")).toBe(true);
    });
  });

  describe("an urge stronger than its state", () => {
    const hungry = wolf([
      { trait: "fights-back", with: { fight: "hunting", target: "prey" } },
      { trait: "eats", with: { food: ["raw-meat"], urge: "danger" } },
    ]);
    const meat = { at: { x: 3, y: 0, z: 0 }, tileId: "raw-meat" };

    it("drops a fight for food it can see", () => {
      const brain = expanded(hungry);
      const memory = startIn(brain, "hunting");
      memory.blackboard.prey = { kind: "body", id: "alice" };
      const c = brainContext({
        nearestThing: () => meat,
        thingStillThere: () => true,
        positionOf: () => ({ x: 1, y: 0, z: 0 }),
      });

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(isIn(memory, "feeding")).toBe(true);
    });

    it("still turns on a fresh blow while it eats", () => {
      const brain = expanded(hungry);
      const memory = startIn(brain, "feeding");
      const c = brainContext({
        nearestThing: () => meat,
        thingStillThere: () => true,
        hurtBy: () => ["alice"],
      });

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(memory.state).toBe("hunting");
    });

    it("keeps to its fight when the urge is only a need", () => {
      const brain = expanded(
        wolf([
          { trait: "fights-back", with: { fight: "hunting", target: "prey" } },
          { trait: "eats", with: { food: ["raw-meat"] } },
        ]),
      );
      const memory = startIn(brain, "hunting");
      memory.blackboard.prey = { kind: "body", id: "alice" };
      const c = brainContext({
        nearestThing: () => meat,
        thingStillThere: () => true,
        positionOf: () => ({ x: 1, y: 0, z: 0 }),
      });

      stepBrain(brain, memory, BRAIN_TICK_MS, c);

      expect(memory.state).toBe("hunting");
    });
  });

  it("runs from whoever hits it when handed a routine to run with", () => {
    const brain = expanded(
      wolf([
        {
          trait: "fights-back",
          with: { fight: { trait: "flee", with: { from: "prey" } }, target: "prey" },
        },
      ]),
    );
    const memory = initialMemory(brain);
    const threat = { x: -1, y: 0, z: 0 };
    const fled: unknown[] = [];
    const c = brainContext({
      hurtBy: () => ["alice"],
      positionOf: () => threat,
      fleeFrom: (from) => {
        fled.push(from);
        return "walking";
      },
    });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(isIn(memory, "fleeing")).toBe(true);
    expect(fled).toEqual([threat]);
  });

  it("calls the same trait twice without the two sharing a state or a slot", () => {
    const brain = expanded(
      wolf([
        { trait: "stalks", with: { prey: ["deer"] } },
        { trait: "stalks", with: { prey: ["rabbit"] } },
      ]),
    );
    const memory = initialMemory(brain);
    const walkedTo: unknown[] = [];
    const c = brainContext({
      nearestOnTile: (tileIds) => (tileIds.includes("rabbit") ? "thumper" : null),
      positionOf: () => ({ x: 4, y: 0, z: 0 }),
      walkTo: (goal) => {
        walkedTo.push(goal);
        return "walking";
      },
    });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(Object.keys(brain.states).filter(stateOf("stalking"))).toHaveLength(2);
    expect(isIn(memory, "stalking")).toBe(true);
    expect(walkedTo).toEqual([{ of: "body", id: "thumper" }]);
  });

  it("reads a let in the brain's own rows, not only in its calls", () => {
    const brain = expanded({
      initial: "prowling",
      states: { prowling: { do: [{ action: "hold" }] }, resting: { do: [{ action: "hold" }] } },
      transitions: [{ from: "prowling", if: { arg: "night" }, to: "resting" }],
      let: { night: { kind: "condition", value: NIGHT } },
    });
    const atMidnight = initialMemory(brain);
    const atNoon = initialMemory(brain);

    stepBrain(brain, atMidnight, BRAIN_TICK_MS, brainContext({ minutesOfDay: MIDNIGHT }));
    stepBrain(brain, atNoon, BRAIN_TICK_MS, brainContext({ minutesOfDay: NOON }));

    expect(atMidnight.state).toBe("resting");
    expect(atNoon.state).toBe("prowling");
  });

  it("leaves out a line whose optional argument was not given", () => {
    const quiet = expanded(wolf([{ trait: "investigates-noises", with: { within: 20 } }]));
    const loud = expanded(
      wolf([{ trait: "investigates-noises", with: { within: 20, cry: "sniff" } }]),
    );
    const noisesFrom = (brain: typeof quiet) => {
      const heard: string[] = [];
      const c = brainContext({
        heardNoise: () => [{ sourceId: "alice", text: "clang" }],
        positionOf: () => ({ x: 3, y: 0, z: 0 }),
        noise: (text) => heard.push(text),
      });
      stepBrain(brain, initialMemory(brain), BRAIN_TICK_MS, c);
      return heard;
    };

    expect(noisesFrom(quiet)).toEqual([]);
    expect(noisesFrom(loud)).toEqual(["sniff"]);
  });

  it("walks a trait's own state at the pace its caller hands it, or the body's own", () => {
    const catalogue = traitsById([
      {
        id: "bolts",
        name: "Bolts",
        params: { pace: { kind: "ms", optional: true } },
        states: {
          bolting: { band: "danger", walkDurationMs: { arg: "pace" }, do: [{ action: "hold" }] },
        },
        triggers: [{ band: "danger", if: { cond: "attacked" }, to: "bolting" }],
      },
    ]);
    const boltingPace = (call: AuthoredBrain["traits"]) => {
      const { brain, issues } = expandBrain(wolf(call), catalogue);
      expect(issues.filter((issue) => issue.severity === "error")).toEqual([]);
      return brain!.states["bolts/bolting"]!.walkDurationMs;
    };
    const SPRINT_MS = 90;

    expect(boltingPace([{ trait: "bolts" }])).toBeUndefined();
    expect(boltingPace([{ trait: "bolts", with: { pace: SPRINT_MS } }])).toBe(SPRINT_MS);
  });

  it("leaves out every row into an optional state that was not handed one", () => {
    const catalogue = traitsById([
      {
        id: "answers",
        name: "Answers",
        params: { talk: { kind: "state", optional: true } },
        states: { startled: { band: "need", do: [{ action: "hold" }] } },
        triggers: [
          { if: { cond: "attacked" }, to: "startled" },
          { band: "roam", if: { cond: "talking" }, to: "talk" },
        ],
        transitions: [
          { from: "startled", if: { cond: "after", ms: 1000 }, to: "rest" },
          { from: "startled", if: { cond: "talking" }, to: "talk" },
        ],
      },
    ]);
    const answering = (call: AuthoredBrain["traits"]) => {
      const { brain, issues } = expandBrain(wolf(call), catalogue);
      expect(issues.filter((issue) => issue.severity === "error")).toEqual([]);
      const talking = brain!.transitions.filter(
        (row) => "cond" in row.if && row.if.cond === "talking",
      );
      return talking.map((row) => row.to);
    };

    expect(answering([{ trait: "answers" }])).toEqual([]);
    expect(answering([{ trait: "answers", with: { talk: "hunting" } }])).toEqual([
      "hunting",
      "hunting",
    ]);
  });

  it("waits a fixed time when the far end of a ranged wait is left out", () => {
    const catalogue = traitsById([
      {
        id: "dawdles",
        name: "Dawdles",
        params: { upTo: { kind: "ms", optional: true } },
        states: { dawdling: { band: "roam", do: [{ action: "hold" }] } },
        triggers: [{ if: { cond: "stuck" }, to: "dawdling" }],
        transitions: [
          { from: "dawdling", if: { cond: "after", ms: 1000, toMs: { arg: "upTo" } }, to: "rest" },
        ],
      },
    ]);
    const waitIn = (call: AuthoredBrain["traits"]) =>
      expandBrain(wolf(call), catalogue).brain?.transitions.find((row) => row.to === "prowling")
        ?.if;

    expect(waitIn([{ trait: "dawdles" }])).toEqual({ cond: "after", ms: 1000 });
    expect(waitIn([{ trait: "dawdles", with: { upTo: 4000 } }])).toEqual({
      cond: "after",
      ms: 1000,
      toMs: 4000,
    });
  });
});

describe("a world given the trait catalogue", () => {
  const yelper = tile({
    id: "yelper",
    height: 2,
    actor: true,
    walkable: false,
    interactions: {
      brain: {
        initial: "idle",
        states: { idle: { do: [{ action: "hold" }] } },
        transitions: [],
        traits: [{ trait: "yelps" }],
      },
    },
  });
  const yelps = traitsById([
    {
      id: "yelps",
      name: "Yelps",
      states: {
        yelping: {
          band: "errand",
          onEnter: [{ effect: "noise", text: "yip" }],
          do: [{ action: "hold" }],
        },
      },
      triggers: [{ if: { cond: "after", ms: 0 }, to: "yelping" }],
    },
  ]);

  function noisesIn(session: GameSession): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < BRAIN_TICK_MS * 2; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  function world(catalogue?: TraitCatalogue): GameSession {
    let map = emptyMap();
    for (let x = -3; x <= 3; x++) {
      for (let y = -3; y <= 3; y++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: "yelper" }]);
    map = replaceStack(map, 2, 0, 0, [
      { tileId: "grass" },
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    const tiles = [
      tile({ id: "grass", height: 0 }),
      tile({
        id: "player",
        height: 4,
        directional: true,
        walkable: false,
        variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
      }),
      yelper,
    ];
    return new GameSession(map, tiles, {
      actorIds: ["alice"],
      spawnAt: { x: 3, y: 3, z: 0, stackIndex: 1 },
      ...(catalogue ? { traits: catalogue } : {}),
    });
  }

  it("runs a creature whose brain is built from traits", () => {
    expect(noisesIn(world(yelps))).toEqual(["yip"]);
  });

  it("leaves a creature inert when a trait it calls is missing", () => {
    expect(noisesIn(world())).toEqual([]);
  });
});

describe("changing the catalogue", () => {
  function creature(brain: AuthoredBrain) {
    return tile({ id: "wolf", height: 2, actor: true, interactions: { brain } });
  }
  const predator = creature(
    wolf([{ trait: "predator", with: { fight: "hunting", target: "prey", leash: 10 } }]),
  );
  const { "returns-home": _homing, ...withoutHoming } = CATALOGUE;
  const firstWords = (issues: { message: string }[]) =>
    issues.map((issue) => issue.message.split(" ")[0]);

  it("names every brain and trait that would stop working", () => {
    expect(firstWords(catalogueBreaks([predator], CATALOGUE, withoutHoming))).toEqual([
      "wolf",
      "predator",
    ]);
  });

  it("leaves out a brain that was broken already", () => {
    const broken = creature(
      wolf([
        { trait: "howls" },
        { trait: "predator", with: { fight: "hunting", target: "prey", leash: 10 } },
      ]),
    );

    expect(firstWords(catalogueBreaks([broken], CATALOGUE, withoutHoming))).toEqual(["predator"]);
  });

  it("passes an edit every caller survives", () => {
    const renamed = {
      ...CATALOGUE,
      "returns-home": { ...CATALOGUE["returns-home"]!, name: "Home" },
    };

    expect(catalogueBreaks([predator], CATALOGUE, renamed)).toEqual([]);
  });
});

describe("checking traits", () => {
  function traitWith(overrides: Record<string, unknown>) {
    return traitsById([{ id: "under-test", name: "Under test", ...overrides }]);
  }

  it("refuses an argument used where a different kind of value goes", () => {
    const catalogue = traitWith({
      params: { patience: { kind: "ms" } },
      triggers: [
        { if: { cond: "in_range", of: { type: "home" }, cells: { arg: "patience" } }, to: "rest" },
      ],
    });

    expect(checkTrait(catalogue["under-test"]!, catalogue)).toContainEqual({
      severity: "error",
      message:
        "under-test › trigger 1 › if › cells: wants a distance in cells, and patience is a time in ms",
    });
  });

  it("refuses a trait that ends up calling itself", () => {
    const catalogue = traitsById([
      { id: "a", name: "A", traits: [{ trait: "b" }] },
      { id: "b", name: "B", traits: [{ trait: "a" }] },
    ]);

    expect(checkTrait(catalogue.a!, catalogue)).toContainEqual({
      severity: "error",
      message: "a: calls itself through a › b › a",
    });
  });

  it("refuses an attack on a slot that holds a thing", () => {
    const catalogue = traitWith({
      slots: { meal: "thing" },
      states: { biting: { do: [{ action: "attack", of: slot("meal") }] } },
    });

    expect(checkTrait(catalogue["under-test"]!, catalogue)).toContainEqual({
      severity: "error",
      message: "under-test › state biting › do › 1 › of: wants a body, and this names a thing",
    });
  });

  it("refuses a switch on a slot that holds a body", () => {
    const catalogue = traitWith({
      slots: { lamp: "body" },
      states: { lighting: { do: [{ action: "switch", of: slot("lamp") }] } },
    });

    expect(checkTrait(catalogue["under-test"]!, catalogue)).toContainEqual({
      severity: "error",
      message: "under-test › state lighting › do › 1 › of: wants a thing, and this names a body",
    });
  });

  it("names the call and the parameter a brain left out", () => {
    const issues = checkBrain(
      wolf([{ trait: "predator", with: { fight: "hunting" } }]),
      CATALOGUE,
      {},
      "wolf",
    );

    expect(issues).toEqual([
      { severity: "error", message: "wolf › call 1 › predator leash: needs a distance in cells" },
    ]);
  });

  it("refuses a body list naming a tile nothing can be", () => {
    const issues = checkBrain(
      wolf([{ trait: "stalks", with: { prey: ["deer", "bush"] } }]),
      CATALOGUE,
      { bodies: new Set(["player", "deer"]) },
      "wolf",
    );

    expect(issues).toEqual([
      { severity: "error", message: "wolf › call 1 › stalks prey: bush cannot be a body" },
    ]);
  });
});

describe("the catalogue we ship", () => {
  const shipped = traitsById(traitsJson as unknown[]);

  it("has no trait that fails its own check", () => {
    const issues = Object.values(shipped).flatMap((def) => checkTrait(def, shipped));
    expect(issues).toEqual([]);
  });

  it("expands every brain that calls it", () => {
    expect(brainExpansionIssues(normalizeTiles(tilesJson as unknown[]), shipped)).toEqual([]);
  });

  it("backs every evader away from a shooter it cannot reach, whatever its own rows say", () => {
    const evaders = normalizeTiles(tilesJson as unknown[]).filter((def) =>
      JSON.stringify(def.interactions?.brain ?? null).includes('"evades-the-unreachable"'),
    );
    const shooter = { x: 3, y: 0, z: 1 };
    const fled: string[] = [];
    for (const def of evaders) {
      const { brain } = expandBrain(def.interactions!.brain as AuthoredBrain, shipped, def.id);
      const memory = initialMemory(brain!);
      const c = brainContext({
        hurtBy: () => ["alice"],
        positionOf: () => shooter,
        reaches: () => false,
      });
      stepBrain(brain!, memory, BRAIN_TICK_MS, c);
      if (isIn(memory, "evading")) fled.push(def.id);
    }

    expect(evaders.length).toBeGreaterThan(0);
    expect(fled).toEqual(evaders.map((def) => def.id));
  });
});

describe("the rat we ship", () => {
  const shipped = traitsById(traitsJson as unknown[]);
  const real = normalizeTiles(tilesJson as unknown[]);
  const realTile = (id: string): TileDef => real.find((def) => def.id === id)!;
  const RAT_AT = { x: 0, y: 0 };
  const FOOD_AT = { x: 3, y: 0 };
  const PLAYER_AT = { x: 3, y: 0 };
  const RAT_RATING = 8;

  function player(sharp: number): TileDef {
    return tile({
      id: "player",
      height: 4,
      kind: "battler",
      directional: true,
      walkable: false,
      variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
      interactions: {
        battler: {
          baseHp: 100,
          masteries: { sharp },
          naturalWeapon: {
            type: "weapon",
            damage: 0,
            def: 0,
            accuracy: 0,
            variance: 0,
            spd: 100,
            mastery: "sharp",
          },
        },
      },
    });
  }

  function field(...extras: [{ x: number; y: number }, string, string?][]): MapFile {
    let map = emptyMap();
    for (let x = -6; x <= 6; x++) {
      for (let y = -6; y <= 6; y++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
    map = replaceStack(map, RAT_AT.x, RAT_AT.y, 0, [{ tileId: "grass" }, { tileId: "rat" }]);
    for (const [at, tileId, owner] of extras) {
      map = replaceStack(map, at.x, at.y, 0, [
        { tileId: "grass" },
        { tileId, direction: "w", ...(owner ? { owner } : {}) },
      ]);
    }
    return map;
  }

  function session(map: MapFile, playerSharp: number): GameSession {
    const tiles = [
      tile({ id: "grass", height: 0 }),
      realTile("rat"),
      realTile("bread"),
      realTile("ale"),
      player(playerSharp),
    ];
    return new GameSession(map, tiles, {
      actorIds: ["alice"],
      spawnAt: { x: 6, y: 6, z: 0, stackIndex: 1 },
      traits: shipped,
    });
  }

  function run(game: GameSession, ms: number) {
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) game.tick(TICK_MS);
  }

  const foodLeft = (game: GameSession, tileId: string) =>
    getStack(game.getMap(), FOOD_AT.x, FOOD_AT.y, 0).some((placed) => placed.tileId === tileId);

  const hpOfAlice = (game: GameSession) =>
    game.actorSnapshots().find((actor) => actor.tileId === "player")?.hp ?? null;

  it("eats food it finds on the floor without being hungry", () => {
    const game = session(field([FOOD_AT, "bread"]), 0);
    run(game, BRAIN_TICK_MS * 30);
    expect(foodLeft(game, "bread")).toBe(false);
  });

  it("leaves ale where it lies", () => {
    const game = session(field([FOOD_AT, "ale"]), 0);
    run(game, BRAIN_TICK_MS * 30);
    expect(foodLeft(game, "ale")).toBe(true);
  });

  it("goes for a player rated below it", () => {
    const game = session(field([PLAYER_AT, "player", "alice"]), 0);
    const before = hpOfAlice(game);
    run(game, BRAIN_TICK_MS * 30);
    expect(hpOfAlice(game)).toBeLessThan(before!);
  });

  it("runs from a player rated the same as it", () => {
    const game = session(field([PLAYER_AT, "player", "alice"]), RAT_RATING * 2);
    run(game, BRAIN_TICK_MS * 30);
    const [rat, alice] = ["rat", "player"].map((tileId) =>
      game.actorSnapshots().find((actor) => actor.tileId === tileId)!,
    );
    expect(Math.abs(rat!.x - alice!.x) + Math.abs(rat!.y - alice!.y)).toBeGreaterThan(
      Math.abs(PLAYER_AT.x - RAT_AT.x),
    );
  });

  it("leaves a player rated above it alone", () => {
    const game = session(field([PLAYER_AT, "player", "alice"]), RAT_RATING * 4);
    const before = hpOfAlice(game);
    run(game, BRAIN_TICK_MS * 30);
    expect(hpOfAlice(game)).toBe(before);
  });
});

describe("the troll and the wisp we ship", () => {
  const shipped = traitsById(traitsJson as unknown[]);
  const NIGHT_MINUTES = 23 * 60;
  const CREATURE_AT = { x: 0, y: 0 };

  function player(reachCells: number): TileDef {
    return tile({
      id: "player",
      height: 3,
      kind: "battler",
      directional: true,
      walkable: false,
      variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
      interactions: {
        battler: {
          baseHp: 1000,
          masteries: { sharp: 50 },
          naturalWeapon: {
            type: "weapon",
            damage: 1,
            def: 0,
            accuracy: 100,
            variance: 0,
            spd: 50,
            reach: { cells: reachCells, height: 2 },
            mastery: "sharp",
          },
        },
      },
    });
  }

  function world(creature: string, playerAt: { x: number; y: number }, reachCells: number) {
    const tiles = normalizeTiles(tilesJson as unknown[]).map((def) =>
      def.id === "player" ? player(reachCells) : def,
    );
    let map = emptyMap();
    for (let x = -20; x <= 40; x++) {
      for (let y = -4; y <= 4; y++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
    map = replaceStack(map, CREATURE_AT.x, CREATURE_AT.y, 0, [
      { tileId: "grass" },
      { tileId: creature },
    ]);
    return { map, tiles, playerAt };
  }

  function start({ map, tiles, playerAt }: ReturnType<typeof world>): GameSession {
    const withPlayer = replaceStack(map, playerAt.x, playerAt.y, 0, [
      ...getStack(map, playerAt.x, playerAt.y, 0),
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    return new GameSession(withPlayer, tiles, {
      actorIds: ["alice"],
      traits: shipped,
      clock: () => NIGHT_MINUTES,
    });
  }

  const find = (game: GameSession, tileId: string) =>
    game.actorSnapshots().find((actor) => actor.tileId === tileId)!;

  const apart = (game: GameSession, tileId: string) =>
    Math.abs(find(game, tileId).x - find(game, "player").x) +
    Math.abs(find(game, tileId).y - find(game, "player").y);

  it("backs a troll away from somebody hitting it from water it cannot enter", () => {
    const PLAYER_AT = { x: 3, y: 0 };
    const land = world("cave-troll", PLAYER_AT, 4.5);
    let map = land.map;
    for (let x = 1; x <= 8; x++) {
      for (let y = -4; y <= 4; y++) map = replaceStack(map, x, y, 0, [{ tileId: "water" }]);
    }
    const game = start({ ...land, map });
    game.setTarget(find(game, "cave-troll").id, "alice");
    game.setAttackMode(true, "alice");

    let furthest = 0;
    for (let elapsed = 0; elapsed < 6000; elapsed += TICK_MS) {
      game.tick(TICK_MS);
      furthest = Math.max(furthest, apart(game, "cave-troll"));
    }
    expect(furthest).toBeGreaterThan(PLAYER_AT.x + 3);
  });

  it("sends a wisp home once a chase has taken it past its leash", () => {
    const LEASH = 14;
    const RUN_TO = 36;
    const game = start(world("ember-wisp", { x: 5, y: 0 }, 1.5));

    for (let elapsed = 0; find(game, "player").x < RUN_TO; elapsed += TICK_MS) {
      if (elapsed > 60_000) throw new Error("the player never got there");
      game.requestStep("alice", "e");
      game.tick(TICK_MS);
    }
    for (let elapsed = 0; elapsed < 10_000; elapsed += TICK_MS) game.tick(TICK_MS);

    expect(find(game, "ember-wisp").x).toBeLessThanOrEqual(LEASH);
  });
});

describe("guards-the-town", () => {
  const shipped = traitsById(traitsJson as unknown[]);
  const GUARD_RATING = 50;
  const TAKES_ON_OVER = 20;
  const GUARD_AT = { x: 0, y: 0 };
  const OTHER_AT = { x: 3, y: 0 };
  const LONG_ENOUGH_MS = BRAIN_TICK_MS * 40;

  const fist = {
    type: "weapon",
    damage: 5,
    def: 0,
    accuracy: 100,
    variance: 0,
    spd: 50,
    mastery: "sharp",
  };

  function body(
    id: string,
    rating: number,
    extra: Record<string, unknown> = {},
    weapon: Record<string, unknown> = fist,
  ): TileDef {
    return tile({
      id,
      height: 3,
      kind: "battler",
      directional: true,
      walkable: false,
      actor: true,
      variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
      ...extra,
      interactions: {
        ...(extra.interactions as object | undefined),
        battler:
          id === "player"
            ? { baseHp: 500, masteries: ratedAt(rating), naturalWeapon: weapon }
            : { baseHp: 500, masteries: { sharp: 10 }, naturalWeapon: weapon, rating },
      },
    });
  }

  /**
   * A player's rating is read off its masteries, never authored. Sharp stays at
   * the fixture's 10 so the fist hits as hard at every rating; Arcane and then
   * Toughness make up the rest.
   */
  function ratedAt(rating: number): Masteries {
    const sharp = Math.min(10, rating / RATING_PER_BEST_WEAPON);
    let rest = rating - sharp * RATING_PER_BEST_WEAPON;
    const arcane = Math.min(MAX_MASTERY, rest / RATING_PER_ARCANE);
    rest -= arcane * RATING_PER_ARCANE;
    return { sharp, arcane, toughness: Math.ceil(rest / RATING_PER_TOUGHNESS) };
  }

  const guard = body("guard", GUARD_RATING, {
    tags: ["villager"],
    interactions: {
      brain: {
        initial: "watching",
        states: {
          watching: { do: [{ action: "hold" }] },
          fighting: {
            band: "fight",
            do: [
              { action: "attack", of: slot("threat") },
              { action: "step_toward", of: slot("threat") },
              { action: "hold" },
            ],
          },
        },
        transitions: [],
        traits: [{ trait: "guards-the-town", with: { fight: "fighting", target: "threat" } }],
      },
    },
  });

  const townsperson = body("guard", GUARD_RATING, {
    tags: ["villager"],
    interactions: {
      brain: {
        initial: "watching",
        states: { watching: { do: [{ action: "hold" }] } },
        transitions: [],
        traits: [
          { trait: "townsfolk-fight", with: { leash: 8, heal: 1, snack: 2, town: ["guard"] } },
        ],
      },
    },
  });

  function start(other: TileDef, owner?: string, resident: TileDef = guard): GameSession {
    let map = emptyMap();
    for (let x = -16; x <= 16; x++) {
      for (let y = -16; y <= 16; y++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
    map = replaceStack(map, GUARD_AT.x, GUARD_AT.y, 0, [{ tileId: "grass" }, { tileId: "guard" }]);
    map = replaceStack(map, OTHER_AT.x, OTHER_AT.y, 0, [
      { tileId: "grass" },
      { tileId: other.id, direction: "w", ...(owner ? { owner } : {}) },
    ]);
    const tiles = [tile({ id: "grass", height: 0 }), resident, other];
    if (other.id !== "player") tiles.push(body("player", 1));
    return new GameSession(map, tiles, {
      actorIds: ["alice"],
      spawnAt: { x: 16, y: 16, z: 0, stackIndex: 1 },
      traits: shipped,
    });
  }

  const find = (game: GameSession, tileId: string) =>
    game.actorSnapshots().find((actor) => actor.tileId === tileId)!;

  const apart = (game: GameSession, tileId: string) =>
    Math.abs(find(game, "guard").x - find(game, tileId).x) +
    Math.abs(find(game, "guard").y - find(game, tileId).y);

  function run(game: GameSession, ms: number) {
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) game.tick(TICK_MS);
  }

  it("goes for a foe rated up to its own rating plus the margin", () => {
    const game = start(body("ogre", GUARD_RATING + TAKES_ON_OVER));
    const before = find(game, "ogre").hp!;
    run(game, LONG_ENOUGH_MS);
    expect(find(game, "ogre").hp).toBeLessThan(before);
  });

  it("runs from a foe rated past the margin instead of fighting it", () => {
    const game = start(body("ogre", GUARD_RATING + TAKES_ON_OVER + 1));
    const before = find(game, "ogre").hp!;
    run(game, LONG_ENOUGH_MS);
    expect(find(game, "ogre").hp).toBe(before);
    expect(apart(game, "ogre")).toBeGreaterThan(OTHER_AT.x - GUARD_AT.x);
  });

  it.each(["villager", "harmless"])("leaves a body tagged %s alone", (tag) => {
    const game = start(body("cat", 1, { tags: [tag] }));
    const before = find(game, "cat").hp!;
    run(game, LONG_ENOUGH_MS);
    expect(find(game, "cat").hp).toBe(before);
  });

  it("does not take a player for a foe", () => {
    const game = start(body("player", 1), "alice");
    const before = find(game, "player").hp!;
    run(game, LONG_ENOUGH_MS);
    expect(find(game, "player").hp).toBe(before);
  });

  function hitBy(rating: number, resident: TileDef) {
    const reaching = { ...fist, reach: { cells: OTHER_AT.x + 1.5, height: 2 } };
    const game = start(body("player", rating, {}, reaching), "alice", resident);
    const guardBefore = find(game, "guard").hp!;
    const playerBefore = find(game, "player").hp!;
    game.setTarget(find(game, "guard").id, "alice");
    game.setAttackMode(true, "alice");
    run(game, LONG_ENOUGH_MS);
    game.setAttackMode(false, "alice");
    expect(find(game, "guard").hp).toBeLessThan(guardBefore);
    return { game, playerBefore };
  }

  it("runs from a player rated past the margin who hits it", () => {
    const { game } = hitBy(GUARD_RATING + TAKES_ON_OVER + 1, guard);
    run(game, LONG_ENOUGH_MS);
    expect(apart(game, "player")).toBeGreaterThan(OTHER_AT.x - GUARD_AT.x);
  });

  it("stands its ground against a wanted player rated past the margin", () => {
    const VICTIM_AT = { x: 0, y: 2 };
    const peacekeeper = body("guard", GUARD_RATING, {
      tags: ["villager"],
      interactions: {
        brain: {
          initial: "watching",
          states: {
            watching: { do: [{ action: "hold" }] },
            hunting: {
              do: [
                { action: "attack", of: slot("threat") },
                { action: "step_toward", of: slot("threat") },
                { action: "hold" },
              ],
            },
          },
          transitions: [],
          traits: [
            {
              trait: "keeps-the-peace",
              with: { hunt: "hunting", target: "threat", back: "watching", town: ["victim"] },
            },
            { trait: "guards-the-town", with: { fight: "hunting", target: "threat" } },
          ],
        },
      },
    });
    const victim = body("victim", 1, { tags: ["villager"] });
    const reaching = { ...fist, reach: { cells: OTHER_AT.x + 3, height: 2 } };
    const player = body("player", GUARD_RATING + TAKES_ON_OVER + 1, {}, reaching);
    let map = emptyMap();
    for (let x = -16; x <= 16; x++) {
      for (let y = -16; y <= 16; y++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
    const place = (at: { x: number; y: number }, tileId: string, owner?: string) => {
      map = replaceStack(map, at.x, at.y, 0, [
        { tileId: "grass" },
        { tileId, direction: "w", ...(owner ? { owner } : {}) },
      ]);
    };
    place(GUARD_AT, "guard");
    place(VICTIM_AT, "victim");
    place(OTHER_AT, "player", "alice");
    const game = new GameSession(
      map,
      [tile({ id: "grass", height: 0 }), peacekeeper, victim, player],
      {
        actorIds: ["alice"],
        spawnAt: { x: 16, y: 16, z: 0, stackIndex: 1 },
        traits: shipped,
      },
    );

    game.setTarget(find(game, "victim").id, "alice");
    game.setAttackMode(true, "alice");
    run(game, LONG_ENOUGH_MS);
    expect(find(game, "victim").hp).toBeLessThan(find(game, "victim").maxHp!);
    game.setTarget(find(game, "guard").id, "alice");
    const guardBefore = find(game, "guard").hp!;
    let furthest = 0;
    for (let elapsed = 0; elapsed < LONG_ENOUGH_MS; elapsed += TICK_MS) {
      game.tick(TICK_MS);
      furthest = Math.max(furthest, apart(game, "player"));
    }
    expect(find(game, "guard").hp).toBeLessThan(guardBefore);
    expect(furthest).toBeLessThanOrEqual(OTHER_AT.x - GUARD_AT.x);
  });

  describe("townsfolk-fight", () => {
    it("fights back against an attacker rated up to its own rating plus the margin", () => {
      const { game, playerBefore } = hitBy(GUARD_RATING + TAKES_ON_OVER, townsperson);
      expect(find(game, "player").hp).toBeLessThan(playerBefore);
    });

    it("runs from an attacker rated past the margin without striking back", () => {
      const { game, playerBefore } = hitBy(GUARD_RATING + TAKES_ON_OVER + 1, townsperson);
      run(game, LONG_ENOUGH_MS);
      expect(find(game, "player").hp).toBe(playerBefore);
      expect(apart(game, "player")).toBeGreaterThan(OTHER_AT.x - GUARD_AT.x);
    });
  });
});
