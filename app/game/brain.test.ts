import { describe, expect, it, vi } from "vitest";
import statusesJson from "../../data/statuses.json";
import {
  ANY_STATE,
  SPEAKER_SELECTOR,
  brainReach,
  nearest,
  resolveBrain,
  slot,
  slotTiles,
  thing,
  type BrainActionDef,
  type BrainCondition,
  type BrainConditionDef,
  type BrainDef,
  type Selector,
} from "../lib/brain";
import { group } from "../lib/conditions";
import { constantFormula } from "../lib/formula";
import { DEFAULT_STATUS_SOURCE, type StatusDef, statusesById } from "../lib/status";
import { emptyMap, getStack, listCoords, replaceStack } from "../lib/mapData";
import { residentAt } from "./testResidents";
import type { Coord, Direction, MapFile, TileDef } from "../lib/types";
import { initialMemory, stepBrain, type BrainContext, type WalkOrderState } from "./brainRuntime";
import { brainContext } from "./testBrainContext";
import { shippedTiles } from "./testShippedTiles";
import { fightingStats, resolveBattler } from "../lib/battler";
import { attackIntervalMs } from "./combat";
import {
  BRAIN_ATTENTION_FLOOR_CELLS,
  BRAIN_ATTENTIVE_MAX,
  BRAIN_DOZE_BUDGET,
  BRAIN_ROUND_TICKS,
  BRAIN_TURNS_PER_TICK_MIN,
  BRAIN_TICK_MS,
  TICK_MS,
  WALK_DURATION_MS,
} from "./constants";
import { Duel } from "./duel";
import { GameSession } from "./GameSession";
import { CHASE_MAX_NODES, failedRouteMemoryMs, PATH_MAX_NODES } from "./pathfinding";
import { Rng } from "./rng";
import { FRAME, tile } from "../lib/testTile";

/** A body adopted before the test began, whose home the board does not say. */
const STRAYED_ID = "strayed";

const IDLE_MS = 400;

function wanderingBrain(): BrainDef {
  return {
    initial: "idle",
    states: {
      idle: { do: [{ action: "hold" }] },
      wander: { do: [{ action: "step_random" }, { action: "hold" }] },
    },
    transitions: [{ from: "idle", if: { cond: "after", ms: IDLE_MS }, to: "wander" }],
  };
}

const tiles: TileDef[] = [
  tile({ id: "grass", height: 0 }),
  tile({ id: "wall", height: 4, walkable: false }),
  tile({
    id: "player",
    height: 4,
    directional: true,
    affectedByGravity: true,
    walkable: false,
    variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
  }),
  tile({
    id: "deer",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: { brain: wanderingBrain() },
  }),
  tile({
    id: "deer-holding",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: {
      brain: {
        ...wanderingBrain(),
        states: {
          idle: { do: [{ action: "hold" }] },
          wander: { do: [{ action: "hold" }, { action: "step_random" }] },
        },
      },
    },
  }),
];

function field(half: number): MapFile {
  let map = emptyMap();
  for (let x = -half; x <= half; x++) {
    for (let y = -half; y <= half; y++) {
      map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
  }
  map = replaceStack(map, -half, -half, 0, [
    { tileId: "grass" },
    { tileId: "player", direction: "e" },
  ]);
  return map;
}

function withDeer(map: MapFile, x: number, y: number, tileId = "deer"): MapFile {
  return replaceStack(map, x, y, 0, [{ tileId: "grass" }, { tileId }]);
}

function advance(session: GameSession, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
    session.tick(TICK_MS);
  }
}

function deerCell(session: GameSession): string {
  const deer = session.actorSnapshots().find((actor) => actor.tileId !== "player");
  return deer ? `${deer.x},${deer.y}` : "gone";
}

describe("authoring a brain", () => {
  it("takes a machine that holds together", () => {
    const def = tile({ id: "ok", height: 2, interactions: { brain: wanderingBrain() } });
    expect(resolveBrain(def)?.initial).toBe("idle");
  });

  it("is absent on a tile that authored none", () => {
    expect(resolveBrain(tile({ id: "rock", height: 2 }))).toBeNull();
  });

  it.each([
    [
      "an action nobody implements",
      { ...wanderingBrain(), states: { idle: { do: [{ action: "sing" }] } } },
    ],
    ["a starting state that does not exist", { ...wanderingBrain(), initial: "dozing" }],
    [
      "a transition to a state that does not exist",
      {
        ...wanderingBrain(),
        transitions: [{ from: "idle", if: { cond: "after", ms: 1 }, to: "sprinting" }],
      },
    ],
    [
      "a transition from a state that does not exist",
      {
        ...wanderingBrain(),
        transitions: [{ from: "dreaming", if: { cond: "after", ms: 1 }, to: "idle" }],
      },
    ],
    [
      "a state called any",
      {
        ...wanderingBrain(),
        states: { idle: { do: [] }, any: { do: [] } },
      },
    ],
    ["nothing resembling a machine", { nonsense: true }],
  ])("refuses %s", (_label, brain) => {
    const def = tile({
      id: `bad-${_label}`,
      height: 2,
      interactions: { brain } as never,
    });
    expect(resolveBrain(def)).toBeNull();
  });
});

describe("deciding", () => {
  const ctx = brainContext;

  it("stays put until its condition holds", () => {
    const brain = wanderingBrain();
    const memory = initialMemory(brain);
    const c = ctx();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("idle");
    expect(c.step).not.toHaveBeenCalled();
  });

  it("acts on the tick it changes its mind, not the one after", () => {
    const brain = wanderingBrain();
    const memory = initialMemory(brain);
    const c = ctx();

    for (let elapsed = 0; elapsed < IDLE_MS; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(memory.state).toBe("wander");
    expect(c.step).toHaveBeenCalledTimes(1);
  });

  it("resets the clock on the way into a state", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, wander: { do: [] }, done: { do: [] } },
      transitions: [
        { from: "idle", if: { cond: "after", ms: IDLE_MS }, to: "wander" },
        { from: "wander", if: { cond: "after", ms: IDLE_MS }, to: "done" },
      ],
    };
    const memory = initialMemory(brain);
    const c = ctx();
    for (let elapsed = 0; elapsed < IDLE_MS; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }
    expect(memory.state).toBe("wander");

    for (let elapsed = BRAIN_TICK_MS; elapsed < IDLE_MS; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }
    expect(memory.state).toBe("wander");

    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    expect(memory.state).toBe("done");
  });

  it("waits a drawn time inside a ranged after, different for different dice", () => {
    const fromMs = BRAIN_TICK_MS * 2;
    const toMs = BRAIN_TICK_MS * 40;
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, done: { do: [] } },
      transitions: [{ from: "idle", if: { cond: "after", ms: fromMs, toMs }, to: "done" }],
    };
    const waits = new Set<number>();
    for (let seed = 1; seed <= 12; seed++) {
      const memory = initialMemory(brain);
      const c = ctx({ rng: new Rng(seed) });
      let elapsed = 0;
      while (memory.state === "idle" && elapsed <= toMs) {
        elapsed += BRAIN_TICK_MS;
        stepBrain(brain, memory, BRAIN_TICK_MS, c);
      }
      expect(memory.state).toBe("done");
      expect(elapsed).toBeGreaterThanOrEqual(fromMs);
      expect(elapsed).toBeLessThanOrEqual(toMs + BRAIN_TICK_MS);
      waits.add(elapsed);
    }
    expect(waits.size).toBeGreaterThan(3);
  });

  it("takes a wildcard transition from whatever state it is in", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, bolt: { do: [] } },
      transitions: [{ from: "any", if: { cond: "after", ms: 0 }, to: "bolt" }],
    };
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.state).toBe("bolt");
  });

  it("leaves from any state on a transition's list, and from no other", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, rest: { do: [] }, busy: { do: [] }, bolt: { do: [] } },
      transitions: [{ from: ["idle", "rest"], if: { cond: "after", ms: 0 }, to: "bolt" }],
    };
    const left = (state: string) => {
      const memory = { ...initialMemory(brain), state };
      stepBrain(brain, memory, BRAIN_TICK_MS, ctx());
      return memory.state;
    };

    expect([left("idle"), left("rest"), left("busy")]).toEqual(["bolt", "bolt", "busy"]);
  });

  it("takes the first matching transition, not the best one", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, first: { do: [] }, second: { do: [] } },
      transitions: [
        { from: "idle", if: { cond: "after", ms: 0 }, to: "first" },
        { from: "idle", if: { cond: "after", ms: 0 }, to: "second" },
      ],
    };
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.state).toBe("first");
  });

  it("tries every direction before giving a step up as blocked", () => {
    const brain = wanderingBrain();
    const memory = initialMemory(brain);
    const c = ctx({ step: vi.fn(() => false) });

    for (let elapsed = 0; elapsed < IDLE_MS; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(c.step).toHaveBeenCalledTimes(4);
  });

  it("leaves out a direction that lands in something, drops allowed or not", () => {
    const brain: BrainDef = {
      initial: "wander",
      states: {
        wander: { do: [{ action: "step_random", allowDrops: true }] },
      },
      transitions: [],
    };
    const memory = initialMemory(brain);
    const c = ctx({
      wouldStepIntoHazard: (direction: Direction) => direction === "n",
      step: vi.fn(() => false),
    });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.step).toHaveBeenCalledTimes(3);
    expect(c.step).not.toHaveBeenCalledWith("n");
  });

  it("reads a creature hemmed in by hazards as blocked, not as standing still", () => {
    const hemmed: BrainDef = {
      initial: "wander",
      states: { wander: { do: [{ action: "step_random" }] } },
      transitions: [{ from: "wander", if: { cond: "stuck" }, to: "resigned" }],
    };
    const memory = initialMemory(hemmed);
    const c = ctx({ wouldStepIntoHazard: () => true });

    stepBrain(hemmed, memory, BRAIN_TICK_MS, c);
    stepBrain(hemmed, memory, BRAIN_TICK_MS, c);

    expect(c.step).not.toHaveBeenCalled();
    expect(memory.state).toBe("resigned");
  });

  it("does not start a second step while one is in flight", () => {
    const brain = wanderingBrain();
    const memory = initialMemory(brain);
    const c = ctx({ busy: true });

    for (let elapsed = 0; elapsed <= IDLE_MS * 2; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(c.step).not.toHaveBeenCalled();
  });
});

describe("a wandering deer", () => {
  it("holds still through its idle, then moves", () => {
    const session = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: ["alice"] });
    const start = deerCell(session);

    advance(session, IDLE_MS - BRAIN_TICK_MS);
    expect(deerCell(session)).toBe(start);

    advance(session, IDLE_MS * 4);
    expect(deerCell(session)).not.toBe(start);
  });

  it("walks the same path twice from the same seed", () => {
    const path = (seed: number) => {
      const session = new GameSession(withDeer(field(4), 0, 0), tiles, {
        actorIds: ["alice"],
        seed: seed,
      });
      const seen: string[] = [];
      for (let i = 0; i < 40; i++) {
        advance(session, BRAIN_TICK_MS);
        seen.push(deerCell(session));
      }
      return seen;
    };

    expect(path(7)).toEqual(path(7));
    expect(path(7)).not.toEqual(path(99));
  });

  it("runs the first action that does not fail, and no further", () => {
    const session = new GameSession(withDeer(field(4), 0, 0, "deer-holding"), tiles, {
      actorIds: ["alice"],
    });

    advance(session, IDLE_MS * 6);

    expect(deerCell(session)).toBe("0,0");
  });

  it("falls through to a later action when the first one fails", () => {
    let map = field(4);
    for (const [x, y] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      map = replaceStack(map, x!, y!, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    }
    const session = new GameSession(withDeer(map, 0, 0), tiles, { actorIds: ["alice"] });

    expect(() => advance(session, IDLE_MS * 6)).not.toThrow();
    expect(deerCell(session)).toBe("0,0");
  });
});

const NOTICE_CELLS = 3;

function followBrain(): BrainDef {
  return {
    initial: "idle",
    states: {
      idle: { do: [{ action: "hold" }] },
      follow: {
        do: [{ action: "step_toward", of: slot("friend") }, { action: "hold" }],
      },
    },
    transitions: [
      {
        from: "idle",
        if: { cond: "in_range", of: nearest("player"), cells: NOTICE_CELLS },
        bind: { friend: nearest("player") },
        to: "follow",
      },
      {
        from: "follow",
        if: { cond: "out_of_range", of: slot("friend"), cells: NOTICE_CELLS },
        to: "idle",
      },
    ],
  };
}

const noticing: TileDef[] = [
  ...tiles,
  tile({
    id: "cat",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: { brain: followBrain() },
  }),
  tile({
    id: "shy",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: {
      brain: {
        ...followBrain(),
        states: {
          idle: { do: [{ action: "hold" }] },
          follow: {
            do: [{ action: "step_away_from", of: slot("friend") }, { action: "hold" }],
          },
        },
      },
    },
  }),
];

function withPlayerAt(map: MapFile, x: number, y: number): MapFile {
  return replaceStack(map, x, y, 0, [
    { tileId: "grass" },
    { tileId: "player", direction: "e", owner: "alice" },
  ]);
}

function gap(session: GameSession): number {
  const actors = session.actorSnapshots();
  const creature = actors.find((a) => a.tileId === "cat" || a.tileId === "shy")!;
  const player = actors.find((a) => a.tileId === "player")!;
  return Math.abs(creature.x - player.x) + Math.abs(creature.y - player.y);
}

describe("noticing you", () => {
  function facing(creature: string, apart: number): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, creature);
    map = withPlayerAt(map, apart, 0);
    return new GameSession(map, noticing, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
  }

  it("closes on somebody who comes near", () => {
    const session = facing("cat", NOTICE_CELLS);
    expect(gap(session)).toBe(NOTICE_CELLS);

    advance(session, BRAIN_TICK_MS * 4);

    expect(gap(session)).toBeLessThan(NOTICE_CELLS);
  });

  it("ignores somebody standing further off than it looks", () => {
    const session = facing("cat", NOTICE_CELLS + 1);

    advance(session, BRAIN_TICK_MS * 6);

    expect(gap(session)).toBe(NOTICE_CELLS + 1);
  });

  it("runs from them instead, given the mirrored action", () => {
    const session = facing("shy", NOTICE_CELLS);

    advance(session, BRAIN_TICK_MS * 4);

    expect(gap(session)).toBeGreaterThan(NOTICE_CELLS);
  });

  it("settles on one mind about somebody standing exactly at its limit", () => {
    const session = facing("cat", NOTICE_CELLS);
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      advance(session, BRAIN_TICK_MS);
      seen.add(gap(session));
    }

    expect(seen.size).toBeLessThanOrEqual(NOTICE_CELLS);
  });

  it("notices somebody who joins after it has already looked", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "cat");
    map = withPlayerAt(map, 9, 0);
    const session = new GameSession(map, noticing, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
    advance(session, BRAIN_TICK_MS * 2);
    expect(deerCell(session)).toBe("0,0");

    session.spawn("bob", { at: { x: NOTICE_CELLS, y: 0, z: 0 } });
    advance(session, BRAIN_TICK_MS * 4);

    expect(deerCell(session)).not.toBe("0,0");
  });

  it("keeps chasing the one that set it off, not whoever is nearest now", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "cat");
    map = withPlayerAt(map, NOTICE_CELLS, 0);
    const session = new GameSession(map, noticing, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });

    advance(session, BRAIN_TICK_MS);
    session.spawn("bob", { at: { x: 0, y: 1, z: 0 } });
    advance(session, BRAIN_TICK_MS * 3);

    const cat = session.actorSnapshots().find((a) => a.tileId === "cat")!;
    const alice = session.actorSnapshots().find((a) => a.id === "alice")!;
    expect(Math.abs(cat.x - alice.x) + Math.abs(cat.y - alice.y)).toBeLessThan(NOTICE_CELLS);
  });

  it("settles when the one it was watching leaves the world", () => {
    const session = facing("cat", NOTICE_CELLS);
    advance(session, BRAIN_TICK_MS * 2);

    session.despawn("alice");

    expect(() => advance(session, BRAIN_TICK_MS * 4)).not.toThrow();
    expect(session.isAtRest()).toBe(true);
  });
});

describe("chasing round an obstacle", () => {
  const HUNT_CELLS = 8;
  const GIVE_UP_CELLS = 20;

  function huntBrain(): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        hunt: { do: [{ action: "step_toward", of: slot("prey") }] },
        giving_up: { onEnter: [{ effect: "noise", text: "tsk" }], do: [] },
      },
      transitions: [
        {
          from: "idle",
          if: { cond: "in_range", of: nearest("player"), cells: HUNT_CELLS },
          bind: { prey: nearest("player") },
          to: "hunt",
        },
        { from: "hunt", if: { cond: "stuck" }, to: "giving_up" },
        {
          from: "hunt",
          if: { cond: "out_of_range", of: slot("prey"), cells: GIVE_UP_CELLS },
          to: "idle",
        },
      ],
    };
  }

  function stalkBrain(search?: number): BrainDef {
    const hunt = huntBrain();
    return {
      ...hunt,
      states: {
        ...hunt.states,
        hunt: { do: [{ action: "step_toward", of: slot("prey"), search }, { action: "hold" }] },
      },
      transitions: hunt.transitions.filter((transition) => transition.to !== "giving_up"),
    };
  }

  function waryBrain(search?: number): BrainDef {
    const stalk = stalkBrain(search);
    return {
      ...stalk,
      states: {
        ...stalk.states,
        wary: { onEnter: [{ effect: "noise", text: "hm" }], do: [{ action: "hold" }] },
      },
      transitions: [
        { from: "hunt", if: { cond: "unreachable", of: slot("prey"), search }, to: "wary" },
        ...stalk.transitions,
      ],
    };
  }

  const hunters: TileDef[] = [
    ...tiles,
    tile({
      id: "wary-hunter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: waryBrain() },
    }),
    tile({
      id: "short-sighted-hunter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: waryBrain(PATH_MAX_NODES) },
    }),
    tile({
      id: "hunter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: huntBrain() },
    }),
    tile({
      id: "stalker",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: stalkBrain() },
    }),
    tile({ id: "plank", height: 1 }),
    tile({
      id: "swimming-hunter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      swims: true,
      interactions: { brain: huntBrain() },
    }),
    tile({
      id: "river-hunter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      swims: true,
      movesOn: ["water"],
      interactions: { brain: huntBrain() },
    }),
    tile({ id: "water", height: 0, walkSpeedPercent: -50, wade: true }),
  ];

  function penned(wall: readonly (readonly [number, number])[]): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "hunter");
    map = withPlayerAt(map, 3, 0);
    for (const [x, y] of wall) {
      map = replaceStack(map, x, y, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    }
    return new GameSession(map, hunters, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
  }

  const WEST: Coord = { x: -4, y: 0, z: 0 };
  const SOUTH_EAST: Coord = { x: 2, y: 2, z: 0 };

  function hunterBetween(arrivals: readonly Coord[]): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "hunter");
    const session = new GameSession(map, hunters, {
      actorIds: [],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
    arrivals.forEach((at, index) => session.spawn(`player-${index}`, { at }));
    return session;
  }

  function hunterCell(session: GameSession): Coord {
    const hunter = session.actorSnapshots().find((a) => a.tileId === "hunter")!;
    return { x: hunter.x, y: hunter.y, z: hunter.z };
  }

  it("ends on a diagonal cell when bodies hold the four cells beside its prey", () => {
    const PREY = { x: 3, y: 0 };
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "stalker");
    map = withPlayerAt(map, PREY.x, PREY.y);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      map = withDeer(map, PREY.x + dx, PREY.y + dy, "deer-holding");
    }
    const session = new GameSession(map, hunters, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });

    advance(session, BRAIN_TICK_MS * 12);

    const stalker = session.actorSnapshots().find((a) => a.tileId === "stalker")!;
    expect([Math.abs(stalker.x - PREY.x), Math.abs(stalker.y - PREY.y)]).toEqual([1, 1]);
  });

  it("goes after whoever arrived first when two are as near as each other", () => {
    const westFirst = hunterBetween([WEST, SOUTH_EAST]);
    const southEastFirst = hunterBetween([SOUTH_EAST, WEST]);

    advance(westFirst, BRAIN_TICK_MS * 3);
    advance(southEastFirst, BRAIN_TICK_MS * 3);

    expect(hunterCell(westFirst).x).toBeLessThan(0);
    const other = hunterCell(southEastFirst);
    expect(other.x + other.y).toBeGreaterThan(0);
  });

  function between(session: GameSession): number {
    const actors = session.actorSnapshots();
    const hunter = actors.find((a) => a.tileId !== "player")!;
    const player = actors.find((a) => a.tileId === "player")!;
    return Math.abs(hunter.x - player.x) + Math.abs(hunter.y - player.y);
  }

  it("walks round the box it used to stand behind", () => {
    const session = penned([
      [1, -1],
      [1, 0],
      [1, 1],
    ]);
    expect(between(session)).toBe(3);

    advance(session, BRAIN_TICK_MS * 10);

    expect(between(session)).toBe(1);
  });

  it("gives up on somebody it has no way of reaching", () => {
    const session = penned([
      [2, -1],
      [2, 0],
      [2, 1],
      [3, -1],
      [3, 1],
      [4, 0],
    ]);

    const heard: string[] = [];
    for (let elapsed = 0; elapsed < BRAIN_TICK_MS * 6; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }

    expect(heard).toContain("tsk");
    expect(between(session)).toBe(3);
  });

  function acrossRiver(hunterId: string): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    for (let y = -9; y <= 9; y++) map = replaceStack(map, 1, y, 0, [{ tileId: "water" }]);
    map = withDeer(map, 0, 0, hunterId);
    map = withPlayerAt(map, 3, 0);
    return new GameSession(map, hunters, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
  }

  it("gives up on somebody across water it cannot swim", () => {
    const session = acrossRiver("hunter");

    const heard: string[] = [];
    for (let elapsed = 0; elapsed < BRAIN_TICK_MS * 6; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }

    expect(heard).toContain("tsk");
    expect(between(session)).toBe(3);
  });

  it("wades across to them when it swims", () => {
    const session = acrossRiver("swimming-hunter");

    advance(session, BRAIN_TICK_MS * 10);

    expect(between(session)).toBe(1);
  });

  function inRiver(hunterId: string): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    for (let y = -9; y <= 9; y++) map = replaceStack(map, 1, y, 0, [{ tileId: "water" }]);
    map = replaceStack(map, 1, 0, 0, [{ tileId: "water" }, { tileId: hunterId }]);
    map = withPlayerAt(map, 4, 0);
    return new GameSession(map, hunters, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
  }

  it("stays in the water it moves on however near the bank somebody stands", () => {
    const session = inRiver("river-hunter");

    advance(session, BRAIN_TICK_MS * 10);

    expect(between(session)).toBe(3);
  });

  it("climbs out after them when it swims and keeps to nothing", () => {
    const session = inRiver("swimming-hunter");

    advance(session, BRAIN_TICK_MS * 10);

    expect(between(session)).toBe(1);
  });

  it("sets off at once when somebody it could not reach stands where it can", () => {
    const session = acrossRiver("stalker");
    advance(session, BRAIN_TICK_MS * 3);
    expect(between(session)).toBe(3);

    session.runCommand("/goto 0 3 0", "alice");
    advance(session, BRAIN_TICK_MS * 2);

    expect(between(session)).toBeLessThan(3);
  });

  function noisesOver(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("tells somebody across water it cannot swim from somebody it can walk to", () => {
    expect(noisesOver(acrossRiver("wary-hunter"), BRAIN_TICK_MS * 6)).toContain("hm");

    const ford = acrossRiver("wary-hunter");
    ford.runCommand("/tile plank 1 0 0", "alice");
    expect(noisesOver(ford, BRAIN_TICK_MS * 6)).not.toContain("hm");
  });

  function behindLongWall(hunterId: string): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    for (let y = -9; y <= 8; y++) {
      map = replaceStack(map, 1, y, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    }
    map = withDeer(map, 0, 0, hunterId);
    map = withPlayerAt(map, 3, 0);
    return new GameSession(map, hunters, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
  }

  it("chases the long way round a wall that a search of the default size turns back at", () => {
    expect(noisesOver(behindLongWall("short-sighted-hunter"), BRAIN_TICK_MS * 6)).toContain("hm");

    const session = behindLongWall("wary-hunter");
    expect(noisesOver(session, BRAIN_TICK_MS * 6)).not.toContain("hm");
    advance(session, BRAIN_TICK_MS * 40);
    expect(between(session)).toBe(1);
  });

  it("crosses a way that opened after it found none", () => {
    const session = acrossRiver("stalker");
    advance(session, BRAIN_TICK_MS * 3);
    expect(between(session)).toBe(3);

    session.runCommand("/tile plank 1 0 0", "alice");
    advance(session, failedRouteMemoryMs(CHASE_MAX_NODES) + BRAIN_TICK_MS * 6);

    expect(between(session)).toBe(1);
  });
});

describe("picking out a tile to follow", () => {
  function flockBrain(of: string): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        follow: {
          do: [{ action: "step_toward", of: slot("pack") }, { action: "hold" }],
        },
      },
      transitions: [
        {
          from: "idle",
          if: { cond: "in_los", of: nearest(of), cells: NOTICE_CELLS },
          bind: { pack: nearest(of) },
          to: "follow",
        },
      ],
    };
  }

  const flocking: TileDef[] = [
    ...tiles,
    tile({
      id: "rat",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: flockBrain("rat") },
    }),
    tile({
      id: "mouse",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: flockBrain("mouse") },
    }),
    tile({
      id: "ratcatcher",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: flockBrain("rat") },
    }),
    tile({
      id: "stalker",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: flockBrain("player") },
    }),
  ];

  function warren(...bodies: [string, number, number][]): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    for (const [tileId, x, y] of bodies) map = withDeer(map, x, y, tileId);
    return new GameSession(map, flocking, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
  }

  function cellOf(session: GameSession, tileId: string, nth = 0) {
    const found = session.actorSnapshots().filter((actor) => actor.tileId === tileId);
    return found[nth]!;
  }

  function kindOf(session: GameSession, tileId: string) {
    return session.actorSnapshots().filter((actor) => actor.tileId === tileId);
  }

  it("closes on another of the same tile", () => {
    const session = warren(["rat", 0, 0], ["rat", NOTICE_CELLS, 0]);

    advance(session, BRAIN_TICK_MS * 4);

    const [a, b] = kindOf(session, "rat");
    expect(Math.abs(a!.x - b!.x) + Math.abs(a!.y - b!.y)).toBeLessThan(NOTICE_CELLS);
  });

  it("walks past an animal that is not the tile it named", () => {
    const session = warren(["mouse", 0, 0], ["rat", 2, 0]);
    const before = cellOf(session, "mouse");

    advance(session, BRAIN_TICK_MS * 6);

    const after = cellOf(session, "mouse");
    expect(`${after.x},${after.y}`).toBe(`${before.x},${before.y}`);
  });

  it("follows a tile it is not itself", () => {
    const session = warren(["ratcatcher", 0, 0], ["rat", NOTICE_CELLS, 0]);
    const rat = cellOf(session, "rat");

    advance(session, BRAIN_TICK_MS * 4);

    const chaser = cellOf(session, "ratcatcher");
    expect(Math.abs(chaser.x - rat.x) + Math.abs(chaser.y - rat.y)).toBeLessThan(NOTICE_CELLS);
  });

  it("goes to a person in sight", () => {
    const session = warren(["stalker", 0, 0]);
    session.spawn("bob", { at: { x: NOTICE_CELLS, y: 0, z: 0 } });

    advance(session, BRAIN_TICK_MS * 4);

    expect(cellOf(session, "stalker").x).toBeGreaterThan(0);
  });

  it("does not notice a hidden person", () => {
    const session = warren(["stalker", 0, 0]);
    session.spawn("bob", { at: { x: NOTICE_CELLS, y: 0, z: 0 }, hidden: true });

    advance(session, BRAIN_TICK_MS * 6);

    expect(cellOf(session, "stalker").x).toBe(0);
  });

  it("gives up on a person who hides partway through the chase", () => {
    const session = warren(["stalker", 0, 0]);
    session.spawn("bob", { at: { x: NOTICE_CELLS, y: 0, z: 0 } });
    advance(session, BRAIN_TICK_MS);

    session.setHidden(true, "bob");
    advance(session, BRAIN_TICK_MS);
    const whereItStopped = cellOf(session, "stalker").x;
    advance(session, BRAIN_TICK_MS * 6);

    expect(cellOf(session, "stalker").x).toBe(whereItStopped);
  });

  it("is nobody at all when it is the last of its kind", () => {
    const session = warren(["rat", 0, 0]);
    const before = cellOf(session, "rat");

    advance(session, BRAIN_TICK_MS * 6);

    const after = cellOf(session, "rat");
    expect(`${after.x},${after.y}`).toBe(`${before.x},${before.y}`);
  });

  it("takes the nearest of several, and leaves the rest alone", () => {
    const session = warren(["rat", 0, 0], ["rat", 2, 0], ["rat", 9, 0]);

    advance(session, BRAIN_TICK_MS * 4);

    const xs = kindOf(session, "rat")
      .map((rat) => rat.x)
      .sort((a, b) => a - b);
    expect(xs[1]! - xs[0]!).toBe(1);
    expect(xs[2]).toBe(9);
  });
});

describe("giving up", () => {
  const cornerable: TileDef[] = [
    ...tiles,
    tile({
      id: "trapped",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          initial: "wander",
          states: {
            wander: { do: [{ action: "step_random" }] },
            resigned: { do: [{ action: "hold" }] },
          },
          transitions: [{ from: "wander", if: { cond: "stuck" }, to: "resigned" }],
        },
      },
    }),
  ];

  function penned(): GameSession {
    let map = field(4);
    for (const [x, y] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      map = replaceStack(map, x!, y!, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    }
    return new GameSession(withDeer(map, 0, 0, "trapped"), cornerable, { actorIds: ["alice"] });
  }

  it("reaches a state of its own rather than retrying forever", () => {
    const brain: BrainDef = {
      initial: "wander",
      states: {
        wander: { do: [{ action: "step_random" }] },
        resigned: { do: [{ action: "hold" }] },
      },
      transitions: [{ from: "wander", if: { cond: "stuck" }, to: "resigned" }],
    };
    const memory = initialMemory(brain);
    const blocked = brainContext({ step: vi.fn(() => false) });

    stepBrain(brain, memory, BRAIN_TICK_MS, blocked);
    expect(memory.state).toBe("wander");

    stepBrain(brain, memory, BRAIN_TICK_MS, blocked);
    expect(memory.state).toBe("resigned");
  });

  it("leaves a penned creature standing quietly where it was", () => {
    const session = penned();

    expect(() => advance(session, BRAIN_TICK_MS * 4)).not.toThrow();
    expect(deerCell(session)).toBe("0,0");
  });
});

describe("watching its footing", () => {
  const ledgeDwellers: TileDef[] = [
    ...tiles,
    tile({
      id: "careful",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          initial: "wander",
          states: { wander: { do: [{ action: "step_random" }] } },
          transitions: [],
        },
      },
    }),
    tile({
      id: "reckless",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          initial: "wander",
          states: {
            wander: { do: [{ action: "step_random", allowDrops: true }] },
          },
          transitions: [],
        },
      },
    }),
    ...(
      [
        ["stalker", false],
        ["pouncer", true],
      ] as const
    ).map(([id, allowDrops]) =>
      tile({
        id,
        height: 2,
        actor: true,
        affectedByGravity: true,
        walkable: false,
        interactions: {
          brain: {
            initial: "hunt",
            states: {
              hunt: {
                do: [
                  { action: "step_toward", of: nearest("player"), allowDrops },
                  { action: "hold" },
                ],
              },
            },
            transitions: [],
          },
        },
      }),
    ),
  ];

  const fliers: TileDef[] = [
    ...ledgeDwellers,
    tile({
      id: "swooper",
      height: 2,
      actor: true,
      affectedByGravity: false,
      walkable: false,
      interactions: {
        brain: {
          initial: "hunt",
          states: {
            hunt: { do: [{ action: "step_toward", of: nearest("player") }, { action: "hold" }] },
          },
          transitions: [],
        },
      },
    }),
    tile({
      id: "drifter",
      height: 2,
      actor: true,
      affectedByGravity: false,
      walkable: false,
      interactions: {
        brain: {
          initial: "wander",
          states: { wander: { do: [{ action: "step_random" }] } },
          transitions: [],
        },
      },
    }),
  ];

  function flying(creature: string, at: Coord, playerLevel = 0): GameSession {
    let map = field(4);
    map = replaceStack(map, -4, -4, 0, [{ tileId: "grass" }]);
    map = replaceStack(map, at.x, at.y, at.z, [
      ...(at.z === 0 ? [{ tileId: "grass" }] : []),
      { tileId: creature },
    ]);
    map = replaceStack(map, 3, 0, playerLevel, [
      { tileId: "grass" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    return new GameSession(map, fliers, {
      actorIds: ["alice"],
      spawnAt: { x: -4, y: -4, z: 0, stackIndex: 1 },
    });
  }

  function plinth(creature: string): GameSession {
    let map = field(4);
    map = replaceStack(map, 0, 0, 1, [{ tileId: "grass" }, { tileId: creature }]);
    return new GameSession(map, ledgeDwellers, { actorIds: ["alice"] });
  }

  function overlooked(creature: string): GameSession {
    let map = field(4);
    map = replaceStack(map, -4, -4, 0, [{ tileId: "grass" }]);
    map = replaceStack(map, 0, 0, 1, [{ tileId: "grass" }, { tileId: creature }]);
    map = withPlayerAt(map, 3, 0);
    return new GameSession(map, ledgeDwellers, {
      actorIds: ["alice"],
      spawnAt: { x: -4, y: -4, z: 0, stackIndex: 1 },
    });
  }

  function levelOf(session: GameSession, tileId: string): number {
    return session.actorSnapshots().find((a) => a.tileId === tileId)!.z;
  }

  it("keeps a creature off a ledge it was not told it could take", () => {
    const session = plinth("careful");

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "careful")).toBe(1);
  });

  it("lets one that was told it could, and lands it safely", () => {
    const session = plinth("reckless");

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "reckless")).toBe(0);
    const landed = session.actorSnapshots().find((a) => a.tileId === "reckless")!;
    expect(landed.fall).toBeNull();
  });

  it("routes off the plinth after somebody it was told it could drop for", () => {
    const session = overlooked("pouncer");

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "pouncer")).toBe(0);
  });

  it("keeps a routing one up there when it was not", () => {
    const session = overlooked("stalker");

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "stalker")).toBe(1);
  });

  it("brings a flier down out of the air to whoever is below it", () => {
    const session = flying("swooper", { x: 0, y: 0, z: 2 });

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "swooper")).toBe(0);
  });

  it("takes a flier up to somebody on a floor above it", () => {
    const session = flying("swooper", { x: 0, y: 0, z: 0 }, 2);

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "swooper")).toBe(2);
  });

  it("sinks a flier nothing is steering back to the ground", () => {
    const session = flying("drifter", { x: 0, y: 0, z: 2 });

    advance(session, BRAIN_TICK_MS * 8);

    expect(levelOf(session, "drifter")).toBe(0);
  });
});

describe("watching where it puts its feet", () => {
  const hazardTiles: TileDef[] = [
    ...tiles,
    tile({
      id: "flame",
      height: 2,
      intangible: true,
      interactions: { addStatus: { trigger: "step", statusId: "burned" } },
    }),
    tile({
      id: "shrine",
      height: 2,
      intangible: true,
      interactions: { addStatus: { trigger: "step", statusId: "blessed" } },
    }),
    tile({
      id: "pad",
      height: 2,
      intangible: true,
      interactions: {
        teleport: {
          trigger: "step",
          destination: { kind: "relative", delta: { x: 0, y: 0, z: 0 } },
        },
      },
    }),
  ];

  const statuses: Record<string, StatusDef> = {
    burned: {
      ...DEFAULT_STATUS_SOURCE,
      everyMs: constantFormula(0),
      id: "burned",
      name: "burned",
      tone: "bad",
    },
    blessed: {
      ...DEFAULT_STATUS_SOURCE,
      everyMs: constantFormula(0),
      id: "blessed",
      name: "blessed",
      tone: "good",
    },
  };

  const CORRIDOR_END = 2;

  const WATCHER_Y = 5;

  function corridor(tileId: string): GameSession {
    let map = emptyMap();
    map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: "deer" }]);
    map = replaceStack(map, CORRIDOR_END, 0, 0, [{ tileId: "grass" }, { tileId }]);
    for (let x = 1; x < CORRIDOR_END; x++) {
      map = replaceStack(map, x, 0, 0, [{ tileId: "grass" }]);
    }
    map = withPlayerAt(map, 0, WATCHER_Y);
    return new GameSession(map, hazardTiles, {
      actorIds: ["alice"],
      statuses,
    });
  }

  function wanderedThrough(session: GameSession, ms: number): Set<string> {
    const seen = new Set<string>([deerCell(session)]);
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      seen.add(deerCell(session));
    }
    return seen;
  }

  const WANDER_MS = BRAIN_TICK_MS * 40;

  it("never wanders onto a flame", () => {
    const visited = wanderedThrough(corridor("flame"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(false);
    expect(visited.has("1,0")).toBe(true);
  });

  it("never wanders onto a teleport", () => {
    const visited = wanderedThrough(corridor("pad"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(false);
    expect(visited.has("1,0")).toBe(true);
  });

  it("wanders over a shrine like any other ground", () => {
    const visited = wanderedThrough(corridor("shrine"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(true);
  });

  function wadingCorridor(deerId: string): GameSession {
    let map = emptyMap();
    map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: deerId }]);
    for (let x = 1; x < CORRIDOR_END; x++) {
      map = replaceStack(map, x, 0, 0, [{ tileId: "grass" }]);
    }
    map = replaceStack(map, CORRIDOR_END, 0, 0, [{ tileId: "water" }]);
    map = withPlayerAt(map, 0, WATCHER_Y);
    return new GameSession(
      map,
      [
        ...hazardTiles,
        tile({ id: "water", height: 0, walkSpeedPercent: -50, wade: true }),
        { ...hazardTiles.find((def) => def.id === "deer")!, id: "otter", swims: true },
      ],
      { actorIds: ["alice"], statuses },
    );
  }

  it("never wanders into water when it cannot swim", () => {
    const visited = wanderedThrough(wadingCorridor("deer"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(false);
    expect(visited.has("1,0")).toBe(true);
  });

  it("wanders into water when it swims", () => {
    const visited = wanderedThrough(wadingCorridor("otter"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(true);
  });

  function poolCorridor(swimmerId: string): GameSession {
    let map = emptyMap();
    map = replaceStack(map, 0, 0, 0, [{ tileId: "water" }, { tileId: swimmerId }]);
    for (let x = 1; x < CORRIDOR_END; x++) {
      map = replaceStack(map, x, 0, 0, [{ tileId: "water" }]);
    }
    map = replaceStack(map, CORRIDOR_END, 0, 0, [{ tileId: "grass" }]);
    map = withPlayerAt(map, 0, WATCHER_Y);
    const deer = hazardTiles.find((def) => def.id === "deer")!;
    return new GameSession(
      map,
      [
        ...hazardTiles,
        tile({ id: "water", height: 0, walkSpeedPercent: -50, wade: true }),
        { ...deer, id: "otter", swims: true },
        { ...deer, id: "eel", swims: true, movesOn: ["water"] },
      ],
      { actorIds: ["alice"], statuses },
    );
  }

  it("never wanders off the tiles it moves on", () => {
    const visited = wanderedThrough(poolCorridor("eel"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(false);
    expect(visited.has("1,0")).toBe(true);
  });

  it("wanders out of the water when it keeps to nothing", () => {
    const visited = wanderedThrough(poolCorridor("otter"), WANDER_MS);

    expect(visited.has(`${CORRIDOR_END},0`)).toBe(true);
  });

  const HOLDING: BrainDef = {
    initial: "holding",
    states: { holding: { do: [{ action: "hold" }] } },
    transitions: [],
  };

  const ESCAPING: BrainDef = {
    initial: "holding",
    states: {
      holding: { do: [{ action: "hold" }] },
      escaping: { do: [{ action: "step_random" }, { action: "hold" }] },
    },
    transitions: [
      { from: "any", if: { cond: "in_harm" }, to: "escaping" },
      { from: "escaping", if: group("and", [{ cond: "in_harm" }], true), to: "holding" },
    ],
  };

  const HURTABLE = {
    baseHp: 8,
    masteries: { toughness: 8 },
    naturalWeapon: {
      type: "weapon",
      damage: 0,
      def: 0,
      accuracy: 50,
      variance: 50,
      spd: 20,
      mastery: "fist",
    },
  };

  function stander(id: string, brain: BrainDef, battler: Record<string, unknown>): TileDef {
    return tile({
      id,
      height: 2,
      kind: "battler",
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain, battler },
    });
  }

  const FLAME_RING: Coord[] = [
    { x: 0, y: -1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
  ];
  const WAY_OUT: Coord = { x: -1, y: 0, z: 0 };
  const STEP_OUT_MS = BRAIN_TICK_MS * 4;

  function standingOn(standerId: string, underfoot = "flame"): GameSession {
    let map = replaceStack(emptyMap(), 0, 0, 0, [
      { tileId: "grass" },
      { tileId: underfoot },
      { tileId: standerId },
    ]);
    for (const cell of FLAME_RING) {
      map = replaceStack(map, cell.x, cell.y, 0, [{ tileId: "grass" }, { tileId: "flame" }]);
    }
    map = replaceStack(map, WAY_OUT.x, WAY_OUT.y, 0, [{ tileId: "grass" }]);
    map = withPlayerAt(map, 0, WATCHER_Y);
    return new GameSession(
      map,
      [
        ...hazardTiles,
        stander("escaper", ESCAPING, HURTABLE),
        stander("salamander", ESCAPING, { ...HURTABLE, immuneTo: ["burned"] }),
        stander("post", HOLDING, HURTABLE),
      ],
      { actorIds: ["alice"], statuses },
    );
  }

  it("steps out of a flame when its brain asks whether it is standing in harm", () => {
    const session = standingOn("escaper");

    advance(session, STEP_OUT_MS);

    expect(deerCell(session)).toBe(`${WAY_OUT.x},${WAY_OUT.y}`);
  });

  it("is not standing in harm on a shrine, whose status is a good one", () => {
    const session = standingOn("escaper", "shrine");

    advance(session, STEP_OUT_MS);

    expect(deerCell(session)).toBe("0,0");
  });

  it("is not standing in harm in a flame it is immune to", () => {
    const session = standingOn("salamander");

    advance(session, STEP_OUT_MS);

    expect(deerCell(session)).toBe("0,0");
  });

  it("stays in a flame when its brain never asks", () => {
    const session = standingOn("post");

    advance(session, STEP_OUT_MS);

    expect(deerCell(session)).toBe("0,0");
  });
});

describe("actions that take time", () => {
  const ctx = brainContext;

  const GRAZE_MS = BRAIN_TICK_MS * 3;
  const STROLL_STEPS = 4;

  it("holds its line until the clock runs out, then hands it over", () => {
    const brain: BrainDef = {
      initial: "graze",
      states: {
        graze: {
          do: [{ action: "wait", ms: GRAZE_MS }, { action: "step_random" }],
        },
      },
      transitions: [],
    };
    const memory = initialMemory(brain);
    const c = ctx();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    expect(c.step).not.toHaveBeenCalled();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.step).toHaveBeenCalledTimes(1);
  });

  it("takes the steps it was asked for and no more", () => {
    const brain: BrainDef = {
      initial: "stroll",
      states: {
        stroll: {
          do: [{ action: "walk_n_steps", steps: STROLL_STEPS }, { action: "hold" }],
        },
      },
      transitions: [],
    };
    const memory = initialMemory(brain);
    const c = ctx();

    for (let tick = 0; tick < STROLL_STEPS * 3; tick++) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(c.step).toHaveBeenCalledTimes(STROLL_STEPS);
  });

  it("forgets a half-finished count on the way into another state", () => {
    const brain: BrainDef = {
      initial: "stroll",
      states: {
        stroll: { do: [{ action: "walk_n_steps", steps: STROLL_STEPS }, { action: "hold" }] },
        alert: { do: [{ action: "hold" }] },
      },
      transitions: [
        { from: "stroll", if: { cond: "after", ms: BRAIN_TICK_MS * 2 }, to: "alert" },
        { from: "alert", if: { cond: "after", ms: 0 }, to: "stroll" },
      ],
    };
    const memory = initialMemory(brain);
    let steps = 0;
    const c = ctx({ step: () => ++steps > 0 });

    for (let tick = 0; tick < STROLL_STEPS * 4; tick++) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(steps).toBeGreaterThan(STROLL_STEPS);
  });

  it("restarts a count that a higher line took over from", () => {
    const brain: BrainDef = {
      initial: "stroll",
      states: {
        stroll: {
          do: [
            { action: "step_toward", of: slot("friend") },
            { action: "walk_n_steps", steps: STROLL_STEPS },
          ],
        },
      },
      transitions: [],
    };
    const memory = initialMemory(brain);
    memory.blackboard.friend = { kind: "body", id: "alice" };

    let arrived = false;
    const c = ctx({ positionOf: () => (arrived ? { x: 4, y: 0, z: 0 } : null) });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    arrived = true;
    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    arrived = false;
    for (let tick = 0; tick < STROLL_STEPS * 3; tick++) {
      stepBrain(brain, memory, BRAIN_TICK_MS, c);
    }

    expect(c.step).toHaveBeenCalledTimes(2 + 1 + STROLL_STEPS);
  });

  it("lets a transition cut a long action short", () => {
    const brain: BrainDef = {
      initial: "graze",
      states: {
        graze: { do: [{ action: "wait", ms: BRAIN_TICK_MS * 100 }] },
        bolt: { do: [{ action: "hold" }] },
      },
      transitions: [{ from: "graze", if: { cond: "after", ms: BRAIN_TICK_MS }, to: "bolt" }],
    };
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.state).toBe("bolt");
  });

  const timed: TileDef[] = [
    ...tiles,
    tile({
      id: "grazer",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          initial: "graze",
          states: {
            graze: {
              do: [
                { action: "wait", ms: GRAZE_MS },
                { action: "walk_n_steps", steps: STROLL_STEPS },
                { action: "hold" },
              ],
            },
          },
          transitions: [],
        },
      },
    }),
  ];

  function grazing(): GameSession {
    return new GameSession(withDeer(field(9), 0, 0, "grazer"), timed, { actorIds: ["alice"] });
  }

  it("grazes where it stands, strolls a bounded way, then settles", () => {
    const session = grazing();

    advance(session, GRAZE_MS - BRAIN_TICK_MS);
    expect(deerCell(session)).toBe("0,0");

    advance(session, BRAIN_TICK_MS * 20);
    const settled = deerCell(session);
    expect(settled).not.toBe("0,0");

    advance(session, BRAIN_TICK_MS * 20);
    expect(deerCell(session)).toBe(settled);
  });

  it("keeps its counting out of the saved world", () => {
    const session = grazing();
    advance(session, GRAZE_MS + BRAIN_TICK_MS * 4);

    const resumed = new GameSession(session.getMap(), timed, {
      actorIds: ["alice"],
      spawnAt: session.getSpawnPoint(),
      seed: session.getSeed(),
    });
    const where = deerCell(resumed);

    advance(resumed, GRAZE_MS - BRAIN_TICK_MS);
    expect(deerCell(resumed)).toBe(where);
  });
});

describe("walking at its own pace", () => {
  const paced: TileDef[] = [
    ...tiles,
    tile({
      id: "plodder",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      walkDurationMs: WALK_DURATION_MS * 2,
      interactions: {
        brain: {
          initial: "wander",
          states: { wander: { do: [{ action: "step_random" }] } },
          transitions: [],
        },
      },
    }),
    tile({
      id: "hurried-plodder",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      walkDurationMs: WALK_DURATION_MS * 2,
      interactions: {
        brain: {
          initial: "hurry",
          states: {
            hurry: { walkDurationMs: WALK_DURATION_MS / 2, do: [{ action: "step_random" }] },
          },
          transitions: [],
        },
      },
    }),
    tile({
      id: "sprinter",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      walkDurationMs: WALK_DURATION_MS / 2,
      interactions: {
        brain: {
          initial: "wander",
          states: { wander: { do: [{ action: "step_random" }] } },
          transitions: [],
        },
      },
    }),
  ];

  function cellsCovered(creature: string): number {
    const session = new GameSession(withDeer(field(9), 0, 0, creature), paced, {
      actorIds: ["alice"],
      seed: 11,
    });
    let moves = 0;
    let last = deerCell(session);
    for (let i = 0; i < 40; i++) {
      advance(session, TICK_MS);
      const now = deerCell(session);
      if (now !== last) moves += 1;
      last = now;
    }
    return moves;
  }

  it("takes a slow creature longer to cross a cell", () => {
    expect(cellsCovered("plodder")).toBeLessThan(cellsCovered("sprinter"));
  });

  it("times a step by the walker's own tile, not a shared constant", () => {
    const session = new GameSession(withDeer(field(9), 0, 0, "plodder"), paced, {
      actorIds: ["alice"],
    });
    advance(session, BRAIN_TICK_MS);

    const walk = session.actorSnapshots().find((a) => a.tileId === "plodder")!.walk;
    expect(walk?.durationMs).toBe(WALK_DURATION_MS * 2);
  });

  it("times a step by the brain state's pace over the body's own", () => {
    const session = new GameSession(withDeer(field(9), 0, 0, "hurried-plodder"), paced, {
      actorIds: ["alice"],
    });
    advance(session, BRAIN_TICK_MS);

    const walk = session.actorSnapshots().find((a) => a.tileId === "hurried-plodder")!.walk;
    expect(walk?.durationMs).toBe(WALK_DURATION_MS / 2);
  });

  it("leaves a body that authored no pace walking like a player", () => {
    const session = new GameSession(withDeer(field(9), 0, 0, "deer"), paced, {
      actorIds: ["alice"],
    });
    advance(session, IDLE_MS + BRAIN_TICK_MS);

    const walk = session.actorSnapshots().find((a) => a.tileId === "deer")!.walk;
    expect(walk?.durationMs).toBe(WALK_DURATION_MS);
  });
});

describe("a deer that yelps", () => {
  function alarmedBrain(emitTo?: string): BrainDef {
    return {
      initial: "calm",
      states: {
        calm: { do: [{ action: "hold" }] },
        alarm: {
          onEnter: [{ effect: "say", text: "!" }],
          ...(emitTo ? { emit: { channel: emitTo, value: "on" as const } } : {}),
          do: [{ action: "hold" }],
        },
      },
      transitions: [
        {
          from: "calm",
          if: { cond: "in_range", of: nearest("player"), cells: 3 },
          bind: { who: nearest("player") },
          to: "alarm",
        },
        {
          from: "alarm",
          if: { cond: "out_of_range", of: slot("who"), cells: 3 },
          to: "calm",
        },
      ],
    };
  }

  const yelpers: TileDef[] = [
    ...tiles,
    tile({
      id: "yelper",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: alarmedBrain() },
    }),
    tile({
      id: "alarm-deer",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: alarmedBrain("gate") },
    }),
    tile({
      id: "gate",
      height: 4,
      walkable: false,
      interactions: { receive: { tileId: "gate-open", when: "on", mode: "any" } },
    }),
    tile({
      id: "gate-open",
      height: 0,
      interactions: { receive: { tileId: "gate", when: "off", mode: "any" } },
    }),
  ];

  function startled(creature: string): MapFile {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, creature);
    return withPlayerAt(map, 3, 0);
  }

  function session(creature: string): GameSession {
    return new GameSession(startled(creature), yelpers, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
  }

  it("says its word on entry, pinned to the cell it stood in", () => {
    const s = session("yelper");
    advance(s, BRAIN_TICK_MS);

    const said = s.drainSpeech();
    expect(said).toHaveLength(1);
    expect(said[0]!.text).toBe("!");
    expect(said[0]!.actorId).not.toBe("alice");
    expect({ x: said[0]!.x, y: said[0]!.y }).toEqual({ x: 0, y: 0 });
    expect(said[0]!.tileId).toBe("yelper");
  });

  it("says it once per entry, not once per tick it stays alarmed", () => {
    const s = session("yelper");
    advance(s, BRAIN_TICK_MS);
    expect(s.drainSpeech()).toHaveLength(1);

    advance(s, BRAIN_TICK_MS * 4);
    expect(s.drainSpeech()).toHaveLength(0);
  });

  it("treats a self-matching transition as staying, not re-entering", () => {
    const brain: BrainDef = {
      initial: "ringing",
      states: {
        ringing: { onEnter: [{ effect: "say", text: "!" }], do: [{ action: "hold" }] },
      },
      transitions: [{ from: "any", if: { cond: "after", ms: 0 }, to: "ringing" }],
    };
    const memory = initialMemory(brain);
    const say = vi.fn();
    const c = {
      busy: false,
      rng: new Rng(1),
      self: { x: 0, y: 0, z: 0 },
      home: null,
      spot: () => null,
      nearestOnTile: () => null,
      nearestThing: () => null,
      thingStillThere: () => false,
      positionOf: () => null,
      wouldDrop: () => false,
      wouldStepIntoHazard: () => false,
      walkTo: (): WalkOrderState => "blocked",
      fleeFrom: (): WalkOrderState => "blocked",
      step: () => true,
      say,
      noise: vi.fn(),
      canSee: () => true,
      sight: { up: 0, down: 0 },
      heard: () => [],
      heardNoise: () => [],
      talking: () => false,
      inHarm: () => false,
      weather: () => "clear" as const,
      underSky: () => true,
      nearestShelter: () => null,
      hurtBy: () => [],
      struck: () => [],
      alerts: () => [],
      tileOf: () => null,
      nearestWanted: () => null,
      isWantedPlayer: () => false,
      nearestFoe: () => null,
      report: () => false,
      attack: () => false,
      cast: (): "cast" | "casting" | "no" => "no",
      spellReady: () => false,
      extract: () => false,
      switchThing: vi.fn(() => false),
      consume: () => false,
      consumeOn: () => false,
      carrying: () => false,
      hasStatus: () => false,
      standOff: () => null,
      health: () => 1,
      minutesOfDay: 12 * 60,
      nameOf: (id: string) => id,
      ratingOf: () => null,
      ownRating: () => null,
      reaches: () => true,
      fade: vi.fn(),
    };

    for (let tick = 0; tick < 5; tick++) stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(say).toHaveBeenCalledTimes(1);
  });

  it("holds a channel open while alarmed, and lets it close on settling", () => {
    let map = startled("alarm-deer");
    map = replaceStack(map, 5, 0, 0, [{ tileId: "grass" }, { tileId: "gate", channel: "gate" }]);
    const s = new GameSession(map, yelpers, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });

    const gateAt = () => getStack(s.getMap(), 5, 0, 0).some((p) => p.tileId === "gate-open");

    expect(gateAt()).toBe(false);
    advance(s, BRAIN_TICK_MS * 2);
    expect(gateAt()).toBe(true);

    s.spawn("bob", { at: { x: 9, y: 9, z: 0 } });
    s.despawn("alice");
    advance(s, BRAIN_TICK_MS * 2);
    expect(gateAt()).toBe(false);
  });

  it("does not let an entry effect stand in for a failing action", () => {
    const brain: BrainDef = {
      initial: "penned",
      states: {
        penned: {
          onEnter: [{ effect: "say", text: "help" }],
          do: [{ action: "step_random" }],
        },
        resigned: { do: [{ action: "hold" }] },
      },
      transitions: [{ from: "penned", if: { cond: "stuck" }, to: "resigned" }],
    };
    const memory = initialMemory(brain);
    const c = brainContext({ step: vi.fn(() => false) });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.say).toHaveBeenCalledTimes(1);
    expect(memory.state).toBe("resigned");
  });

  it("puts nothing said into the saved world", () => {
    const s = session("yelper");
    advance(s, BRAIN_TICK_MS * 3);

    expect(JSON.stringify(s.getMap())).not.toContain("!");
  });
});

describe("a creature that wakes at night", () => {
  const owls: TileDef[] = [
    ...tiles,
    tile({
      id: "owl",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          initial: "asleep",
          states: {
            asleep: { do: [{ action: "hold" }] },
            awake: { onEnter: [{ effect: "say", text: "hoo" }], do: [{ action: "hold" }] },
          },
          transitions: [
            {
              from: "asleep",
              if: { cond: "time_of_day", fromHour: 19, toHour: 5 },
              to: "awake",
            },
          ],
        },
      },
    }),
  ];

  function owlAt(clock: () => number): GameSession {
    return new GameSession(withDeer(field(4), 0, 0, "owl"), owls, { actorIds: ["alice"], clock });
  }

  function saidOver(session: GameSession, ms: number): string[] {
    const said: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      said.push(...session.drainSpeech().map((line) => line.text));
    }
    return said;
  }

  it("stays asleep by day and wakes once the clock reaches the night", () => {
    let minutes = 12 * 60;
    const session = owlAt(() => minutes);

    expect(saidOver(session, BRAIN_TICK_MS * 2)).toEqual([]);

    minutes = 20 * 60;
    expect(saidOver(session, BRAIN_TICK_MS * 2)).toEqual(["hoo"]);
  });
});

describe("a creature that fades at dawn", () => {
  const SKULL = "fade-skull";
  const wisps: TileDef[] = [
    ...tiles,
    tile({ id: SKULL, height: 1 }),
    tile({
      id: "wisp",
      height: 2,
      kind: "battler",
      actor: true,
      walkable: false,
      interactions: {
        battler: {
          baseHp: 8,
          masteries: {},
          naturalWeapon: {
            type: "weapon",
            damage: 1,
            def: 0,
            accuracy: 50,
            variance: 0,
            spd: 50,
            mastery: "fist",
          },
          remains: SKULL,
        },
        brain: {
          initial: "drifting",
          states: {
            drifting: { do: [{ action: "hold" }] },
            fading: { do: [{ action: "fade" }] },
          },
          transitions: [
            {
              from: "any",
              if: { cond: "time_of_day", fromHour: 7, toHour: 21 },
              to: "fading",
            },
          ],
        },
      },
    }),
  ];

  function tileIdsOnBoard(session: GameSession): string[] {
    return [...listCoords(session.getMap(), 0)].flatMap(({ stack }) => stack.map((p) => p.tileId));
  }

  it("leaves the board with no remains once the morning comes, and says so once", () => {
    let minutes = 3 * 60;
    const session = new GameSession(withDeer(field(2), 0, 0, "wisp"), wisps, {
      actorIds: ["alice"],
      clock: () => minutes,
    });
    advance(session, BRAIN_TICK_MS * 2);
    expect(tileIdsOnBoard(session)).toContain("wisp");
    expect(session.drainFades()).toEqual([]);

    const wisp = residentAt(session, 0, 0, 0);
    minutes = 7 * 60;
    advance(session, BRAIN_TICK_MS * 2);

    expect(new Set(tileIdsOnBoard(session))).toEqual(new Set(["grass", "player"]));
    expect(session.actorIds()).not.toContain(wisp);
    expect(session.drainFades()).toEqual([wisp]);
    expect(session.drainDeaths()).toEqual([]);
  });
});

describe("resuming a world", () => {
  it("starts a resumed creature over from its initial state", () => {
    const first = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: ["alice"] });
    advance(first, IDLE_MS * 2);
    const wandered = deerCell(first);
    expect(wandered).not.toBe("0,0");

    const resumed = new GameSession(first.getMap(), tiles, {
      actorIds: ["alice"],
      spawnAt: first.getSpawnPoint(),
      seed: first.getSeed(),
    });

    expect(deerCell(resumed)).toBe(wandered);
    advance(resumed, IDLE_MS - BRAIN_TICK_MS);
    expect(deerCell(resumed)).toBe(wandered);
  });

  it("carries the dice on, rather than replaying the same wander", () => {
    const first = new GameSession(withDeer(field(4), 0, 0), tiles, {
      actorIds: ["alice"],
      seed: 5,
    });
    advance(first, IDLE_MS * 3);

    expect(first.getSeed()).not.toBe(5);
  });
});

describe("staying awake to think", () => {
  it("is not at rest while a watched creature is counting down", () => {
    const session = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: ["alice"] });

    advance(session, BRAIN_TICK_MS);

    expect(deerCell(session)).toBe("0,0");
    expect(session.isAtRest()).toBe(false);
  });

  it("rests once the only creature left has no brain to run", () => {
    const inert = tiles.map((t) => (t.id === "deer" ? tile({ ...t, interactions: {} }) : t));
    const session = new GameSession(withDeer(field(4), 0, 0), inert, { actorIds: ["alice"] });

    advance(session, BRAIN_TICK_MS * 4);

    expect(session.isAtRest()).toBe(true);
  });
});

describe("a world nobody is watching", () => {
  it("does not think while nobody is connected", () => {
    const session = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: [] });

    advance(session, IDLE_MS * 10);

    expect(deerCell(session)).toBe("0,0");
    expect(session.isAtRest()).toBe(true);
  });

  it("picks up thinking when somebody arrives", () => {
    const session = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: [] });
    advance(session, IDLE_MS * 10);

    session.spawn("alice");
    advance(session, IDLE_MS * 4);

    expect(deerCell(session)).not.toBe("0,0");
  });

  it("lets a step already under way finish after the last player leaves", () => {
    const session = new GameSession(withDeer(field(4), 0, 0), tiles, { actorIds: ["alice"] });
    advance(session, IDLE_MS);

    const midStride = session.actorSnapshots().find((actor) => actor.tileId === "deer");
    expect(midStride?.walk).not.toBeNull();

    session.despawn("alice");
    advance(session, IDLE_MS * 4);

    const after = session.actorSnapshots().find((actor) => actor.tileId === "deer");
    expect(after?.walk).toBeNull();
    expect(deerCell(session)).not.toBe("0,0");
    expect(session.isAtRest()).toBe(true);
  });
});

describe("hearing", () => {
  function listeningBrain(los: boolean): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        answering: {
          onEnter: [{ effect: "say", text: "meow" }],
          do: [{ action: "step_toward", of: slot("caller") }, { action: "hold" }],
        },
        following: {
          do: [{ action: "step_toward", of: slot("caller") }, { action: "hold" }],
        },
      },
      transitions: [
        {
          from: ANY_STATE,
          if: { cond: "heard", text: "ps", cells: 5, los },
          bind: { caller: SPEAKER_SELECTOR },
          to: "answering",
        },
        { from: "answering", if: { cond: "after", ms: BRAIN_TICK_MS }, to: "following" },
      ],
    };
  }

  const listeners: TileDef[] = [
    ...tiles,
    tile({
      id: "listener",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: listeningBrain(false) },
    }),
    tile({
      id: "watcher",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: listeningBrain(true) },
    }),
  ];

  function room(creature: string, apart: number): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, creature);
    map = withPlayerAt(map, apart, 0);
    return new GameSession(map, listeners, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
  }

  function saidDuring(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const bubble of session.drainSpeech()) heard.push(bubble.text);
    }
    return heard;
  }

  it("answers somebody who calls it", () => {
    const session = room("listener", 3);
    session.hear("alice", "psps");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["meow"]);
  });

  it("matches the word anywhere in the line, whatever the case", () => {
    const session = room("listener", 3);
    session.hear("alice", "come here PSPS!");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["meow"]);
  });

  it("ignores a line that does not contain the word", () => {
    const session = room("listener", 3);
    session.hear("alice", "hello there");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("ignores somebody calling from further off than it can hear", () => {
    const session = room("listener", 6);
    session.hear("alice", "psps");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("answers once per thing said, not once per tick after it", () => {
    const session = room("listener", 3);
    session.hear("alice", "psps");

    expect(saidDuring(session, BRAIN_TICK_MS * 10)).toEqual(["meow"]);
  });

  it("answers again when called again", () => {
    const session = room("listener", 3);
    session.hear("alice", "psps");
    advance(session, BRAIN_TICK_MS * 2);
    session.hear("alice", "psps");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["meow"]);
  });

  it("comes towards whoever called it", () => {
    const session = room("listener", 4);
    session.hear("alice", "psps");
    advance(session, BRAIN_TICK_MS * 4);

    const creature = session.actorSnapshots().find((actor) => actor.tileId === "listener")!;
    expect(creature.x).toBeGreaterThan(0);
  });

  it("hears through a wall, but only answers a caller it can see", () => {
    for (const [creature, answered] of [
      ["listener", ["meow"]],
      ["watcher", []],
    ] as const) {
      let map = field(9);
      map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
      map = withDeer(map, 0, 0, creature);
      map = replaceStack(map, 2, 0, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
      map = withPlayerAt(map, 4, 0);
      const session = new GameSession(map, listeners, {
        actorIds: ["alice"],
        spawnAt: {
          x: -9,
          y: -9,
          z: 0,
          stackIndex: 1,
        },
      });

      session.hear("alice", "psps");
      expect(saidDuring(session, BRAIN_TICK_MS * 2), creature).toEqual(answered);
    }
  });

  it("turns to the one who called, over the one standing closer", () => {
    const session = room("listener", 5);
    session.spawn("bob", { at: { x: 0, y: 2, z: 0 } });
    advance(session, BRAIN_TICK_MS);

    session.hear("alice", "psps");
    advance(session, BRAIN_TICK_MS * 4);

    const creature = session.actorSnapshots().find((actor) => actor.tileId === "listener")!;
    expect(creature.x).toBeGreaterThan(0);
    expect(creature.y).toBe(0);
  });

  it("changes its mind when somebody else calls it", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "listener");
    map = withPlayerAt(map, 3, 0);
    const session = new GameSession(map, listeners, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
    session.spawn("bob", { at: { x: 0, y: 3, z: 0 } });

    session.hear("alice", "psps");
    advance(session, BRAIN_TICK_MS * 2);
    const towardsAlice = session.actorSnapshots().find((actor) => actor.tileId === "listener")!;
    expect(towardsAlice.x).toBeGreaterThan(0);

    session.hear("bob", "psps");
    expect(saidDuring(session, BRAIN_TICK_MS * 4)).toEqual(["meow"]);
    const towardsBob = session.actorSnapshots().find((actor) => actor.tileId === "listener")!;
    expect(towardsBob.y).toBeGreaterThan(0);
  });

  it("is heard by every creature in earshot at once", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "listener");
    map = withDeer(map, 0, 1, "listener");
    map = withPlayerAt(map, 3, 0);
    const session = new GameSession(map, listeners, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });

    session.hear("alice", "psps");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["meow", "meow"]);
  });

  it("keeps the world awake until the word has been heard", () => {
    const session = room("listener", 3);
    advance(session, BRAIN_TICK_MS * 8);

    session.hear("alice", "psps");
    expect(session.isAtRest()).toBe(false);
  });

  it("drops what was said with nobody left to hear it", () => {
    const session = room("listener", 3);
    session.despawn("alice");
    session.hear("alice", "psps");
    advance(session, TICK_MS);

    expect(session.isAtRest()).toBe(true);
  });
});

describe("hearing a sound", () => {
  const EARSHOT = 6;

  function yappingBrain() {
    return {
      initial: "barking",
      states: {
        barking: {
          onEnter: [{ effect: "noise", text: "woof" }],
          do: [{ action: "hold" }],
        },
      },
      transitions: [],
    } satisfies BrainDef;
  }

  function nosyBrain(text?: string): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        looking: {
          onEnter: [{ effect: "say", text: "?" }],
          do: [{ action: "step_toward", of: slot("source") }, { action: "hold" }],
        },
      },
      transitions: [
        {
          from: "idle",
          if: { cond: "heard_noise", cells: EARSHOT, ...(text ? { text } : {}) },
          bind: { source: SPEAKER_SELECTOR },
          to: "looking",
        },
      ],
    };
  }

  function yappingWhileNosy(): BrainDef {
    const brain = nosyBrain();
    return {
      ...brain,
      states: {
        ...brain.states,
        idle: {
          onEnter: [{ effect: "noise", text: "woof" }],
          do: [{ action: "hold" }],
        },
      },
    };
  }

  const creatures: TileDef[] = [
    ...tiles,
    tile({
      id: "yapper",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: yappingBrain() },
    }),
    tile({
      id: "nosy",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: nosyBrain() },
    }),
    tile({
      id: "meower",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: {
          ...yappingBrain(),
          states: {
            barking: {
              onEnter: [{ effect: "noise", text: "meow" }],
              do: [{ action: "hold" }],
            },
          },
        },
      },
    }),
    tile({
      id: "picky",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: nosyBrain("meow") },
    }),
    tile({
      id: "yapping-nosy",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: yappingWhileNosy() },
    }),
  ];

  function room(listener: string, maker: string | null, apart = 3): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, listener);
    if (maker) map = withDeer(map, apart, 0, maker);
    map = withPlayerAt(map, -9, 9);
    return new GameSession(map, creatures, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
  }

  function saidDuring(session: GameSession, ms: number): string[] {
    const said: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const bubble of session.drainSpeech()) said.push(bubble.text);
    }
    return said;
  }

  function bodyAt(session: GameSession, tileId: string) {
    return session.actorSnapshots().find((actor) => actor.tileId === tileId)!;
  }

  const AUDIBLE_MS = BRAIN_TICK_MS * 3;

  it("notices a sound with no word in it at all", () => {
    const session = room("nosy", "yapper");

    expect(saidDuring(session, AUDIBLE_MS)).toEqual(["?"]);
  });

  it("goes to look at whatever made it", () => {
    const session = room("nosy", "yapper", 5);
    advance(session, BRAIN_TICK_MS * 6);

    expect(bodyAt(session, "nosy").x).toBeGreaterThan(0);
  });

  it("hears it through a wall", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "nosy");
    map = replaceStack(map, 2, 0, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    map = withDeer(map, 4, 0, "yapper");
    map = withPlayerAt(map, -9, 9);
    const session = new GameSession(map, creatures, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });

    expect(saidDuring(session, AUDIBLE_MS)).toEqual(["?"]);
  });

  it("ignores one made further off than it can hear", () => {
    const session = room("nosy", "yapper", EARSHOT + 1);

    expect(saidDuring(session, AUDIBLE_MS)).toEqual([]);
  });

  it("never hears itself", () => {
    const session = room("yapping-nosy", null);

    expect(saidDuring(session, BRAIN_TICK_MS * 8)).toEqual([]);
  });

  it("matches a word in the sound when it is given one", () => {
    expect(saidDuring(room("picky", "meower"), AUDIBLE_MS)).toEqual(["?"]);
    expect(saidDuring(room("picky", "yapper"), AUDIBLE_MS)).toEqual([]);
  });

  it("is heard by every creature in earshot at once", () => {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "nosy");
    map = withDeer(map, 0, 1, "nosy");
    map = withDeer(map, 3, 0, "yapper");
    map = withPlayerAt(map, -9, 9);
    const session = new GameSession(map, creatures, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });

    expect(saidDuring(session, AUDIBLE_MS)).toEqual(["?", "?"]);
  });
});

describe("composing conditions", () => {
  const ctx = (overrides: Partial<BrainContext> = {}) =>
    brainContext({
      positionOf: () => ({ x: 0, y: 0, z: 0 }),
      walkTo: (): WalkOrderState => "arrived",
      ...overrides,
    });

  function watching(condition: BrainCondition): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        alert: { do: [{ action: "hold" }] },
      },
      transitions: [{ from: "idle", if: condition, to: "alert" }],
    };
  }

  function stateAfterOneTick(
    condition: BrainCondition,
    overrides: Partial<Parameters<typeof stepBrain>[3]> = {},
  ): string {
    const brain = watching(condition);
    const memory = initialMemory(brain);
    stepBrain(brain, memory, BRAIN_TICK_MS, ctx(overrides));
    return memory.state;
  }

  const NEVER_MS = BRAIN_TICK_MS * 100;

  it("wants every rule of an and", () => {
    const both = group<BrainConditionDef>("and", [
      { cond: "after", ms: 0 },
      { cond: "in_range", of: nearest("player"), cells: 3 },
    ]);
    expect(
      stateAfterOneTick(both, {
        positionOf: () => ({ x: 1, y: 0, z: 0 }),
        nearestOnTile: () => "alice",
      }),
    ).toBe("alert");
    expect(stateAfterOneTick(both, { nearestOnTile: () => null })).toBe("idle");
  });

  it("wants any one rule of an or", () => {
    const either = group<BrainConditionDef>("or", [
      { cond: "after", ms: NEVER_MS },
      { cond: "stuck" },
    ]);
    expect(stateAfterOneTick(either)).toBe("idle");
    expect(
      stateAfterOneTick(
        group<BrainConditionDef>("or", [
          { cond: "after", ms: NEVER_MS },
          { cond: "after", ms: 0 },
        ]),
      ),
    ).toBe("alert");
  });

  it("inverts a group with not", () => {
    const notYet = group<BrainConditionDef>("and", [{ cond: "after", ms: NEVER_MS }], true);
    expect(stateAfterOneTick(notYet)).toBe("alert");
  });

  it("nests as deep as it is authored", () => {
    const tree = group<BrainConditionDef>("and", [
      { cond: "after", ms: 0 },
      group<BrainConditionDef>("or", [
        { cond: "stuck" },
        group<BrainConditionDef>("and", [{ cond: "after", ms: NEVER_MS }], true),
      ]),
    ]);
    expect(stateAfterOneTick(tree)).toBe("alert");
  });

  it("names nobody for a branch that asked whether something did not happen", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        alert: { do: [{ action: "hold" }] },
      },
      transitions: [
        {
          from: "idle",
          if: group<BrainConditionDef>("or", [
            group<BrainConditionDef>("and", [{ cond: "heard", text: "bye", cells: 5 }], true),
            { cond: "after", ms: 0 },
          ]),
          bind: { caller: SPEAKER_SELECTOR },
          to: "alert",
        },
      ],
    };
    const memory = initialMemory(brain);

    stepBrain(
      brain,
      memory,
      BRAIN_TICK_MS,
      ctx({ heard: () => [{ speakerId: "bob", text: "bye" }] }),
    );

    expect(memory.state).toBe("alert");
    expect(memory.blackboard.caller).toBeUndefined();
  });

  it("refuses a group with nothing in it, and the brain with it", () => {
    const brain = {
      initial: "idle",
      states: { idle: { do: [] } },
      transitions: [{ from: "idle", if: { combinator: "and", rules: [] }, to: "idle" }],
    };
    expect(
      resolveBrain(tile({ id: "empty-group", height: 2, interactions: { brain } as never })),
    ).toBeNull();
  });
});

describe("holding a conversation", () => {
  const EARSHOT = 4;
  const GREETING_MS = BRAIN_TICK_MS;
  const CHAT_TIMEOUT_MS = BRAIN_TICK_MS * 8;

  const PARTNER = slot("partner");

  function shopkeeperBrain(): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        greeting: {
          onEnter: [{ effect: "say", text: "Hello, {partner}." }],
          do: [{ action: "hold" }],
        },
        talking: { do: [{ action: "hold" }] },
        busy: {
          onEnter: [{ effect: "say", text: "I'm busy with {partner} now." }],
          do: [{ action: "hold" }],
        },
        farewell: {
          onEnter: [{ effect: "say", text: "See you later." }],
          do: [{ action: "hold" }],
        },
      },
      transitions: [
        {
          from: "idle",
          if: { cond: "heard", text: "hi", cells: EARSHOT, los: true },
          bind: { partner: SPEAKER_SELECTOR },
          to: "greeting",
        },
        { from: "greeting", if: { cond: "after", ms: GREETING_MS }, to: "talking" },
        {
          from: "talking",
          if: {
            cond: "heard",
            text: "bye",
            cells: EARSHOT,
            los: true,
            from: { match: "is", of: PARTNER },
          },
          to: "farewell",
        },
        {
          from: "talking",
          if: {
            cond: "heard",
            text: "hi",
            cells: EARSHOT,
            los: true,
            from: { match: "not", of: PARTNER },
          },
          to: "busy",
        },
        { from: "busy", if: { cond: "after", ms: BRAIN_TICK_MS }, to: "talking" },
        {
          from: "talking",
          if: group<BrainConditionDef>("or", [
            { cond: "out_of_los", of: PARTNER, cells: EARSHOT },
            { cond: "after", ms: CHAT_TIMEOUT_MS },
          ]),
          to: "idle",
        },
        { from: "farewell", if: { cond: "after", ms: BRAIN_TICK_MS }, to: "idle" },
      ],
    };
  }

  const shopkeepers: TileDef[] = [
    ...tiles,
    tile({
      id: "shopkeeper",
      height: 2,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: shopkeeperBrain() },
    }),
  ];

  function shop(): GameSession {
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "shopkeeper");
    map = withPlayerAt(map, 2, 0);
    const session = new GameSession(map, shopkeepers, {
      actorIds: ["alice"],
      names: { alice: ALICE, bob: BOB },
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });
    session.spawn("bob", { name: BOB, at: { x: 0, y: 2, z: 0 } });
    return session;
  }

  function saidDuring(session: GameSession, ms: number): string[] {
    const said: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const bubble of session.drainSpeech()) said.push(bubble.text);
    }
    return said;
  }

  const ALICE = "Alice";
  const BOB = "Bob";

  it("greets whoever says hi, by name", () => {
    const session = shop();
    session.hear("alice", "hi there");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([`Hello, ${ALICE}.`]);
  });

  it("stays out of it for a word it is not listening for", () => {
    const session = shop();
    session.hear("alice", "good morning");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("does not hear a greeting shouted from beyond its earshot", () => {
    const session = shop();
    session.despawn("alice");
    session.spawn("alice", { at: { x: EARSHOT + 2, y: 0, z: 0 } });
    session.hear("alice", "hi");

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("turns away a second greeting, naming who it is busy with", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);

    session.hear("bob", "hi");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([`I'm busy with ${ALICE} now.`]);
  });

  it("keeps the partner it had after turning somebody away", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);
    session.hear("bob", "hi");
    advance(session, BRAIN_TICK_MS * 3);

    session.hear("alice", "bye");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["See you later."]);
  });

  it("does not tell the person it is talking to that it is busy", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);

    session.hear("alice", "hi again");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("is not dismissed by a stranger saying goodbye", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);

    session.hear("bob", "bye");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([]);
  });

  it("says goodbye when its partner does, and takes the next person after", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);

    session.hear("alice", "bye");
    expect(saidDuring(session, BRAIN_TICK_MS * 3)).toEqual(["See you later."]);

    session.hear("bob", "hi");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([`Hello, ${BOB}.`]);
  });

  it("gives up on somebody who stopped talking", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + CHAT_TIMEOUT_MS + BRAIN_TICK_MS * 2);

    session.hear("bob", "hi");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([`Hello, ${BOB}.`]);
  });

  it("gives up on somebody who walked off", () => {
    const session = shop();
    session.hear("alice", "hi");
    advance(session, GREETING_MS + BRAIN_TICK_MS * 2);

    session.despawn("alice");
    session.spawn("alice", { name: ALICE, at: { x: EARSHOT + 3, y: 0, z: 0 } });
    advance(session, BRAIN_TICK_MS * 2);

    session.hear("bob", "hi");
    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual([`Hello, ${BOB}.`]);
  });

  it("says someone when the slot it names is empty", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        muttering: {
          onEnter: [{ effect: "say", text: "Where has {partner} got to?" }],
          do: [{ action: "hold" }],
        },
      },
      transitions: [{ from: "idle", if: { cond: "after", ms: 0 }, to: "muttering" }],
    };
    const forgetful: TileDef[] = [
      ...tiles,
      tile({
        id: "forgetful",
        height: 2,
        actor: true,
        affectedByGravity: true,
        walkable: false,
        interactions: { brain },
      }),
    ];
    let map = field(9);
    map = replaceStack(map, -9, -9, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, "forgetful");
    map = withPlayerAt(map, 2, 0);
    const session = new GameSession(map, forgetful, {
      actorIds: ["alice"],
      spawnAt: { x: -9, y: -9, z: 0, stackIndex: 1 },
    });

    expect(saidDuring(session, BRAIN_TICK_MS * 2)).toEqual(["Where has someone got to?"]);
  });
});

describe("the cat we ship", () => {
  const authored = shippedTiles();

  function yard(apart: number): GameSession {
    let map = emptyMap();
    for (let x = -9; x <= 9; x++) {
      for (let y = -9; y <= 9; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: "cat" }]);
    map = replaceStack(map, apart, 0, 0, [
      { tileId: "grass" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    return new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: {
        x: -9,
        y: -9,
        z: 0,
        stackIndex: 1,
      },
    });
  }

  function catAt(session: GameSession) {
    return session.actorSnapshots().find((actor) => actor.tileId === "cat")!;
  }

  function noisesDuring(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("meows when called, and comes over", () => {
    const session = yard(4);
    session.hear("alice", "psps");

    expect(noisesDuring(session, BRAIN_TICK_MS * 2)).toEqual(["meow"]);
    advance(session, BRAIN_TICK_MS * 6);
    expect(catAt(session).x).toBeGreaterThan(0);
  });

  it("ignores somebody calling from outside its five cells", () => {
    const session = yard(7);
    session.hear("alice", "psps");

    expect(noisesDuring(session, BRAIN_TICK_MS * 4)).toEqual([]);
  });

  it("takes itself for a walk while nobody is talking to it", () => {
    const session = yard(9);
    const before = `${catAt(session).x},${catAt(session).y}`;

    advance(session, 6000);

    expect(`${catAt(session).x},${catAt(session).y}`).not.toBe(before);
  });
});

describe("the wolf we ship", () => {
  const authored = shippedTiles();

  const EARSHOT_CELLS = 20;

  function moor(apart: number, wallAtX?: number): GameSession {
    let map = emptyMap();
    for (let x = -4; x <= 30; x++) {
      for (let y = -6; y <= 6; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    if (wallAtX !== undefined) {
      for (let y = -6; y <= 4; y++) {
        map = replaceStack(map, wallAtX, y, 0, [{ tileId: "dirt" }, { tileId: "stone-wall" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: "wolf" }]);
    map = replaceStack(map, apart, 0, 0, [{ tileId: "dirt" }, { tileId: "cat" }]);
    map = replaceStack(map, apart, 2, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    return new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 30, y: 6, z: 0, stackIndex: 1 },
      seed: 20260822,
    });
  }

  function gapToCat(session: GameSession): number {
    const actors = session.actorSnapshots();
    const wolf = actors.find((a) => a.tileId === "wolf")!;
    const cat = actors.find((a) => a.tileId === "cat")!;
    return Math.abs(wolf.x - cat.x) + Math.abs(wolf.y - cat.y);
  }

  function wolfAt(session: GameSession): { x: number; y: number } {
    const wolf = session.actorSnapshots().find((a) => a.tileId === "wolf")!;
    return { x: wolf.x, y: wolf.y };
  }

  it("comes to look at a sound from twelve cells off", () => {
    const session = moor(12);
    session.hear("alice", "psps");

    advance(session, BRAIN_TICK_MS * 12);

    expect(gapToCat(session)).toBeLessThanOrEqual(7);
  });

  it("ignores one from further off than it can hear", () => {
    const called = moor(EARSHOT_CELLS + 1);
    const silent = moor(EARSHOT_CELLS + 1);
    called.hear("alice", "psps");

    advance(called, BRAIN_TICK_MS * 12);
    advance(silent, BRAIN_TICK_MS * 12);

    expect(wolfAt(called)).toEqual(wolfAt(silent));
  });

  it("passes word to a wolf that heard nothing itself", () => {
    let map = emptyMap();
    for (let x = -4; x <= 40; x++) {
      for (let y = -6; y <= 6; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: "wolf" }]);
    map = replaceStack(map, 12, 0, 0, [{ tileId: "dirt" }, { tileId: "wolf" }]);
    map = replaceStack(map, 30, 0, 0, [{ tileId: "dirt" }, { tileId: "cat" }]);
    map = replaceStack(map, 30, 3, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 40, y: 6, z: 0, stackIndex: 1 },
      seed: 20260822,
    });

    session.hear("alice", "psps");
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < BRAIN_TICK_MS * 5; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }

    expect(heard).toEqual(["meow", "sniff", "sniff"]);
  });

  it("hears it through a wall it cannot see over", () => {
    const session = moor(12, 6);
    session.hear("alice", "psps");

    advance(session, BRAIN_TICK_MS * 20);

    const wolf = session.actorSnapshots().find((a) => a.tileId === "wolf")!;
    expect(wolf.x).toBeGreaterThan(6);
    expect(gapToCat(session)).toBeLessThan(12);
  });

  describe("by the clock", () => {
    const NOON = 12 * 60;
    const MIDNIGHT = 0;

    function den(z: number, minutes: number, aliceX = 4): GameSession {
      let map = emptyMap();
      for (let x = -6; x <= 6; x++) {
        for (let y = -6; y <= 6; y++) {
          map = replaceStack(map, x, y, z, [{ tileId: "dirt" }]);
        }
      }
      map = replaceStack(map, 0, 0, z, [{ tileId: "dirt" }, { tileId: "wolf" }]);
      map = replaceStack(map, aliceX, 0, z, [
        { tileId: "dirt" },
        { tileId: "player", direction: "w", owner: "alice" },
      ]);
      return new GameSession(map, authored, {
        actorIds: ["alice"],
        spawnAt: { x: 6, y: 6, z, stackIndex: 1 },
        seed: 20260822,
        clock: () => minutes,
      });
    }

    function noisesOver(session: GameSession, ms: number): string[] {
      const heard: string[] = [];
      for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
        session.tick(TICK_MS);
        for (const noise of session.drainNoise()) heard.push(noise.text);
      }
      return heard;
    }

    function wolfCell(session: GameSession): string {
      const wolf = session.actorSnapshots().find((a) => a.tileId === "wolf")!;
      return `${wolf.x},${wolf.y}`;
    }

    it("stays where it lies by day on the surface, and does not even wander", () => {
      const session = den(0, NOON);

      expect(noisesOver(session, BRAIN_TICK_MS * 20)).toEqual([]);
      expect(wolfCell(session)).toBe("0,0");
    });

    it("hunts somebody it can see at night on the surface", () => {
      expect(noisesOver(den(0, MIDNIGHT), BRAIN_TICK_MS * 2)).toContain("awooo");
    });

    it("hunts underground at any hour", () => {
      expect(noisesOver(den(-1, NOON), BRAIN_TICK_MS * 2)).toContain("awooo");
    });

    it("turns on somebody who hits it by day", () => {
      const session = den(0, NOON, 1);
      expect(noisesOver(session, BRAIN_TICK_MS * 2)).toEqual([]);

      const wolf = session.actorSnapshots().find((a) => a.tileId === "wolf")!;
      session.setTarget(wolf.id, "alice");
      session.setAttackMode(true, "alice");

      expect(noisesOver(session, BRAIN_TICK_MS * 20)).toContain("awooo");
    });
  });
});

describe("keeping to its weapon's range", () => {
  const authored = shippedTiles();
  const imp = authored.find((def) => def.id === "bog-imp")!;

  function keeper(weapon: string): TileDef {
    const battler = imp.interactions!.battler!;
    return {
      ...imp,
      id: "keeper",
      interactions: {
        battler: { ...battler, kit: [{ slot: "weapon" as const, tileId: weapon, chance: 100 }] },
        brain: {
          initial: "keeping",
          states: {
            keeping: {
              do: [
                { action: "attack_range", of: { type: "nearest", data: { tileIds: ["player"] } } },
                { action: "hold" },
              ],
            },
          },
          transitions: [],
        },
      },
    };
  }

  function yard(weapon: string, aliceX: number): GameSession {
    let map = emptyMap();
    for (let x = -12; x <= 12; x++) {
      for (let y = -12; y <= 12; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: "keeper" }]);
    map = replaceStack(map, aliceX, 0, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    return new GameSession(map, [...authored, keeper(weapon)], {
      actorIds: ["alice"],
      spawnAt: { x: 12, y: 12, z: 0, stackIndex: 1 },
      seed: 20260925,
    });
  }

  function apartSqAfter(session: GameSession, ms: number): number {
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) session.tick(TICK_MS);
    const actors = session.actorSnapshots();
    const a = actors.find((actor) => actor.tileId === "keeper")!;
    const b = actors.find((actor) => actor.tileId === "player")!;
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  }

  const BOW_MIN = 2;
  const BOW_REACH = 8;

  it("walks a bow up until the target is in reach, and no closer", () => {
    const apartSq = apartSqAfter(yard("hunting-bow", 12), 4000);
    expect(apartSq).toBeLessThanOrEqual(BOW_REACH ** 2);
    expect(apartSq).toBeGreaterThanOrEqual((BOW_REACH - 1) ** 2);
  });

  it("backs a bow off somebody standing inside its minimum range", () => {
    const apartSq = apartSqAfter(yard("hunting-bow", 1), 4000);
    expect(apartSq).toBeGreaterThanOrEqual(BOW_MIN ** 2);
    expect(apartSq).toBeLessThanOrEqual(BOW_REACH ** 2);
  });

  it("walks a melee weapon up beside the target", () => {
    expect(apartSqAfter(yard("iron-mace", 6), 4000)).toBeLessThanOrEqual(2);
  });
});

describe("the bog imp, the cyclops and the bear we ship", () => {
  const authored = shippedTiles();
  const statuses = statusesById(statusesJson as unknown[]);
  const NOON = 12 * 60;
  const MIDNIGHT = 0;
  const IMP_TWIN_SEED = 20260928;

  function field(
    creature: string,
    minutes: number,
    extras: { flameX?: number; aliceX?: number; twinX?: number; ratX?: number; seed?: number } = {},
    tiles: TileDef[] = authored,
  ): GameSession {
    let map = emptyMap();
    for (let x = -20; x <= 20; x++) {
      for (let y = -20; y <= 20; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: creature }]);
    if (extras.twinX !== undefined) {
      map = replaceStack(map, extras.twinX, 0, 0, [{ tileId: "dirt" }, { tileId: creature }]);
    }
    if (extras.flameX !== undefined) {
      map = replaceStack(map, extras.flameX, 0, 0, [{ tileId: "dirt" }, { tileId: "flame" }]);
    }
    if (extras.ratX !== undefined) {
      map = replaceStack(map, extras.ratX, 0, 0, [{ tileId: "dirt" }, { tileId: "rat" }]);
    }
    if (extras.aliceX !== undefined) {
      map = replaceStack(map, extras.aliceX, 0, 0, [
        { tileId: "dirt" },
        { tileId: "player", direction: "w", owner: "alice" },
      ]);
    }
    return new GameSession(map, tiles, {
      actorIds: ["alice"],
      spawnAt: { x: 20, y: 20, z: 0, stackIndex: 1 },
      seed: extras.seed ?? 20260925,
      clock: () => minutes,
      statuses,
    });
  }

  function body(session: GameSession, tileId: string) {
    return session.actorSnapshots().find((a) => a.tileId === tileId)!;
  }

  function asleep(session: GameSession, tileId: string): boolean {
    const statusList = session.statusesOf(body(session, tileId).id) ?? [];
    return statusList.some((status) => status.defId === "sleep");
  }

  function noisesOver(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("walks the imp to the nearest flame at night and puts it to sleep beside it", () => {
    const session = field("bog-imp", MIDNIGHT, { flameX: 8 });
    noisesOver(session, 6000);

    const imp = body(session, "bog-imp");
    expect(Math.abs(imp.x - 8) + Math.abs(imp.y)).toBeLessThanOrEqual(2);
    expect(asleep(session, "bog-imp")).toBe(true);
  });

  it("lights a campfire when no flame is near and puts the imp to sleep beside it", () => {
    const session = field("bog-imp", MIDNIGHT);
    noisesOver(session, 14000);

    const imp = body(session, "bog-imp");
    let campfire: { x: number; y: number } | null = null;
    for (let x = imp.x - 2; x <= imp.x + 2; x++) {
      for (let y = imp.y - 2; y <= imp.y + 2; y++) {
        if (getStack(session.getMap(), x, y, 0).some((p) => p.tileId === "campfire")) {
          campfire = { x, y };
        }
      }
    }
    expect(campfire).not.toBeNull();
    expect(asleep(session, "bog-imp")).toBe(true);
  });

  it("gathers two imps at dusk around a single campfire", () => {
    const session = field("bog-imp", MIDNIGHT, { twinX: 10, seed: IMP_TWIN_SEED });
    noisesOver(session, 20000);

    const map = session.getMap();
    let campfires = 0;
    for (let x = -20; x <= 20; x++) {
      for (let y = -20; y <= 20; y++) {
        if (getStack(map, x, y, 0).some((p) => p.tileId === "campfire")) campfires++;
      }
    }
    const imps = session.actorSnapshots().filter((a) => a.tileId === "bog-imp");
    expect(campfires).toBe(1);
    expect(imps.every((imp) => session.statusesOf(imp.id)?.some((s) => s.defId === "sleep"))).toBe(
      true,
    );
  });

  it("opens a hunt by day by throwing a stone at somebody it can see", () => {
    const session = field("bog-imp", NOON, { aliceX: 6 });
    let thrown = false;
    for (let elapsed = 0; elapsed < 3000 && !thrown; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      thrown = session.getSnapshot("alice").projectiles.some((f) => f.tileId === "thrown-stone");
    }

    expect(thrown).toBe(true);
    expect(asleep(session, "bog-imp")).toBe(false);
  });

  it("puts the cyclops to sleep at night with somebody standing in front of it", () => {
    const session = field("cyclops", MIDNIGHT, { aliceX: 3 });

    expect(noisesOver(session, BRAIN_TICK_MS * 10)).toEqual([]);
    expect(asleep(session, "cyclops")).toBe(true);
  });

  it("sends the cyclops after somebody it can see by day", () => {
    expect(noisesOver(field("cyclops", NOON, { aliceX: 3 }), BRAIN_TICK_MS * 2)).toContain(
      "BWAAAH",
    );
  });

  /** Long enough for the cyclops to close in, wait out its stomp's wind-in and land one. */
  const STOMP_WATCH_MS = 16_000;
  const FULL_HEALTH = "999";
  const STURDY_BASE_HP = 500;

  function hasStatus(session: GameSession, id: string, statusId: string): boolean {
    return (session.statusesOf(id) ?? []).some((status) => status.defId === statusId);
  }

  /**
   * The shipped cyclops with its fists and its maul taken away, against a
   * player with health to spare: either alone kills a fresh player before the
   * first stomp has left anything on them, and a brain with no player left
   * stops thinking.
   */
  function pullingItsPunches(tiles: TileDef[]): TileDef[] {
    return tiles.map((tile) => {
      if (tile.id === "player") return withBaseHp(tile, STURDY_BASE_HP);
      if (tile.id !== "cyclops") return tile;
      const battler = tile.interactions!.battler!;
      return {
        ...tile,
        interactions: {
          ...tile.interactions,
          battler: {
            ...battler,
            naturalWeapon: { ...battler.naturalWeapon, damage: 0 },
            kit: (battler.kit ?? []).filter((entry) => entry.slot !== "weapon"),
          },
        },
      };
    });
  }

  function withBaseHp(tile: TileDef, baseHp: number): TileDef {
    const battler = tile.interactions!.battler!;
    return { ...tile, interactions: { ...tile.interactions, battler: { ...battler, baseHp } } };
  }

  it("has the cyclops stomp somebody who stays beside it, and leaves them dazed", () => {
    const session = field("cyclops", NOON, { aliceX: 2 }, pullingItsPunches(authored));
    const noises: string[] = [];
    let dazed = false;
    for (let elapsed = 0; elapsed < STOMP_WATCH_MS; elapsed += TICK_MS) {
      session.runCommand(`/health ${FULL_HEALTH}`, "alice");
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) noises.push(noise.text);
      dazed ||= hasStatus(session, "alice", "dazed");
    }

    expect(noises).toContain("hnnngh");
    expect(noises).toContain("BOOM");
    expect(dazed).toBe(true);
  });

  it("enrages the cyclops once it is down to a third of its health", () => {
    const session = field("cyclops", NOON, { aliceX: 3 });
    const cyclops = body(session, "cyclops").id;
    const maxHp = body(session, "cyclops").maxHp!;
    session.runCommand(`/health ${Math.floor(maxHp / 4)} ${cyclops}`, "alice");

    const noises = noisesOver(session, BRAIN_TICK_MS * 4);

    expect(noises).toContain("ROAR");
    expect(hasStatus(session, cyclops, "enraged")).toBe(true);
  });

  it("does not enrage a cyclops that is still mostly whole", () => {
    const session = field("cyclops", NOON, { aliceX: 3 });
    noisesOver(session, BRAIN_TICK_MS * 4);

    expect(hasStatus(session, body(session, "cyclops").id, "enraged")).toBe(false);
  });

  /** Out of the bear's reach, and inside the eight cells it hunts on sight. */
  const KEEPING_HER_DISTANCE_X = 7;

  it("has the bear charge somebody who keeps their distance", () => {
    const session = field("bear", NOON, { aliceX: KEEPING_HER_DISTANCE_X });
    const bear = body(session, "bear").id;

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("*snort*");
    expect(hasStatus(session, bear, "charging")).toBe(true);
  });

  it("does not charge somebody already beside the bear", () => {
    const session = field("bear", NOON, { aliceX: 1 });
    session.runCommand(`/health ${FULL_HEALTH}`, "alice");

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).not.toContain("*snort*");
  });

  it("has the cat pounce at a rat it spots across the room", () => {
    const session = field("cat", NOON, { ratX: 5 });
    const cat = body(session, "cat").id;

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("*mrrow*");
    expect(hasStatus(session, cat, "pouncing")).toBe(true);
  });

  it("enrages the bear once it is down to a third of its health", () => {
    const session = field("bear", NOON, { aliceX: 1 });
    const bear = body(session, "bear").id;
    const maxHp = body(session, "bear").maxHp!;
    session.runCommand(`/health ${FULL_HEALTH}`, "alice");
    session.runCommand(`/health ${Math.floor(maxHp / 3)} ${bear}`, "alice");
    noisesOver(session, BRAIN_TICK_MS * 4);

    expect(hasStatus(session, bear, "enraged")).toBe(true);
  });
});

describe("the boar and the raccoon we ship", () => {
  const authored = shippedTiles();
  const statuses = statusesById(statusesJson as unknown[]);
  const NOON = 12 * 60;

  function field(creature: string, aliceX: number): GameSession {
    let map = emptyMap();
    for (let x = -20; x <= 20; x++) {
      for (let y = -20; y <= 20; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: creature }]);
    map = replaceStack(map, aliceX, 0, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 20, y: 20, z: 0, stackIndex: 1 },
      seed: 20261127,
      clock: () => NOON,
      statuses,
    });
    session.runCommand("/health 999", "alice");
    return session;
  }

  function body(session: GameSession, tileId: string) {
    return session.actorSnapshots().find((a) => a.tileId === tileId)!;
  }

  function noisesOver(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("leaves somebody alone outside the boar's three cells", () => {
    const session = field("boar", 8);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).not.toContain("GRUNT");
  });

  it("has the boar go for somebody who walks within three cells", () => {
    const session = field("boar", 2);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("GRUNT");
  });

  it("has the boar charge somebody it is fighting who backs off", () => {
    const session = field("boar", 2);
    noisesOver(session, BRAIN_TICK_MS * 4);
    const boar = body(session, "boar");
    session.runCommand(`/goto ${boar.x + 6} ${boar.y} 0`, "alice");

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("snort");
    expect(session.statusesOf(boar.id)?.some((s) => s.defId === "charging")).toBe(true);
  });

  it("has the raccoon bolt from a player rated past it", () => {
    const session = field("raccoon", 3);
    for (const mastery of ["sharp", "toughness", "agility"]) {
      session.runCommand(`/mastery ${mastery} 30`, "alice");
    }

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("chrr!");
  });

  it("does not bolt from a player who has just arrived", () => {
    const session = field("raccoon", 3);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).not.toContain("chrr!");
  });
});

describe("the cobra and the anaconda we ship", () => {
  const authored = shippedTiles();
  const statuses = statusesById(statusesJson as unknown[]);
  const NOON = 12 * 60;

  function field(creature: string, aliceX: number): GameSession {
    let map = emptyMap();
    for (let x = -20; x <= 20; x++) {
      for (let y = -20; y <= 20; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: creature }]);
    map = replaceStack(map, aliceX, 0, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 20, y: 20, z: 0, stackIndex: 1 },
      seed: 20261127,
      clock: () => NOON,
      statuses,
    });
    session.runCommand("/health 999", "alice");
    return session;
  }

  function noisesOver(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("has the cobra go for somebody five cells off", () => {
    const session = field("cobra", 5);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("HSSSS");
  });

  it("has the anaconda go for somebody seven cells off", () => {
    const session = field("anaconda", 7);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("HHHSSS");
  });

  it("leaves somebody alone nine cells from the anaconda", () => {
    const session = field("anaconda", 9);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).not.toContain("HHHSSS");
  });

  it("has the anaconda take somebody who steps beside it", () => {
    const session = field("anaconda", 1);

    expect(noisesOver(session, BRAIN_TICK_MS * 4)).toContain("HHHSSS");
  });
});

describe("the wyverns we ship", () => {
  const authored = shippedTiles();
  const statuses = statusesById(statusesJson as unknown[]);
  const NOON = 12 * 60;
  const MIDNIGHT = 0;
  const LAIR = { x: 1, y: 3 };
  const PERCH = { x: 10, y: 3, z: 0 };
  /** The den is the cells from 0 to 6 each way, roofed two levels up as a wyvern is taller than one, with its mouth in the east wall. */
  const DEN_EDGE = 7;

  function den(creature: string, hour: () => number, alice: Coord): GameSession {
    let map = emptyMap();
    for (let x = -4; x <= 30; x++) {
      for (let y = -6; y <= 12; y++) map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
    }
    for (let x = -1; x <= DEN_EDGE; x++) {
      for (let y = -1; y <= DEN_EDGE; y++) {
        const wall = x === -1 || x === DEN_EDGE || y === -1 || y === DEN_EDGE;
        const mouth = x === DEN_EDGE && (y === 3 || y === 4);
        if (wall && !mouth) {
          map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }, { tileId: "hill-wall" }]);
          map = replaceStack(map, x, y, 1, [{ tileId: "hill-wall" }]);
        }
        map = replaceStack(map, x, y, 2, [{ tileId: "hill-wall" }]);
      }
    }
    map = replaceStack(map, LAIR.x, LAIR.y, 0, [
      { tileId: "dirt" },
      { tileId: creature, spots: { perch: PERCH } },
    ]);
    map = replaceStack(map, alice.x, alice.y, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "w", owner: "alice" },
    ]);
    return new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 30, y: 12, z: 0, stackIndex: 1 },
      seed: 20261128,
      clock: hour,
      statuses,
    });
  }

  const FAR_CORNER: Coord = { x: 30, y: 12, z: 0 };
  const FLOCK = [
    [14, -5],
    [16, -4],
    [18, -5],
    [15, -2],
    [17, -1],
    [19, -3],
  ] as const;

  function wyvern(session: GameSession, tileId: string) {
    return session.actorSnapshots().find((a) => a.tileId === tileId)!;
  }

  function noisesOver(session: GameSession, ms: number): string[] {
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    return heard;
  }

  it("leaves its den for the open air by day", () => {
    const session = den("green-wyvern", () => NOON, FAR_CORNER);

    noisesOver(session, 8000);

    expect(session.actorPosition(wyvern(session, "green-wyvern").id)!.x).toBeGreaterThan(DEN_EDGE);
  });

  it("flies back to its lair at night and sleeps there", () => {
    let minutes = NOON;
    const session = den("green-wyvern", () => minutes, FAR_CORNER);
    noisesOver(session, 8000);

    minutes = MIDNIGHT;
    noisesOver(session, 12000);

    const body = wyvern(session, "green-wyvern");
    const at = session.actorPosition(body.id)!;
    expect(Math.abs(at.x - LAIR.x) + Math.abs(at.y - LAIR.y)).toBeLessThanOrEqual(2);
    expect(session.statusesOf(body.id)?.some((status) => status.defId === "sleep")).toBe(true);
  });

  it("goes for somebody it sees by day and breathes fire at them", () => {
    const session = den("green-wyvern", () => NOON, { x: 16, y: 3, z: 0 });

    const heard = noisesOver(session, 12000);

    expect(heard).toContain("SKREE");
    expect(heard).toContain("FWOOSH");
  });

  it("flies to a deer far from its den, eats it, and goes home to sleep while it is fed", () => {
    const session = den("green-wyvern", () => NOON, FAR_CORNER);
    session.runCommand("/tile deer 28 3 0", "alice");

    const heard = noisesOver(session, 60000);

    expect(heard).toContain("crunch");
    const body = wyvern(session, "green-wyvern");
    const at = session.actorPosition(body.id)!;
    expect(Math.abs(at.x - LAIR.x) + Math.abs(at.y - LAIR.y)).toBeLessThanOrEqual(2);
    expect(session.statusesOf(body.id)?.map((status) => status.defId)).toEqual(
      expect.arrayContaining(["fed", "sleep"]),
    );
  });

  it("hunts a flock of sheep until it is nearly full, then goes home to sleep", () => {
    const session = den("green-wyvern", () => NOON, FAR_CORNER);
    for (const [x, y] of FLOCK) session.runCommand(`/tile sheep ${x} ${y} 0`, "alice");
    expect(session.setHidden(true, "alice")).toBe(true);

    const meals = noisesOver(session, 240000).filter((noise) => noise === "crunch").length;

    const body = wyvern(session, "green-wyvern");
    const at = session.actorPosition(body.id)!;
    expect(meals).toBeGreaterThanOrEqual(2);
    expect(Math.abs(at.x - LAIR.x) + Math.abs(at.y - LAIR.y)).toBeLessThanOrEqual(2);
    expect(session.statusesOf(body.id)?.map((status) => status.defId)).toEqual(
      expect.arrayContaining(["fed", "sleep"]),
    );
  });

  it("has the grey wyvern set fire to the ground round it once somebody is close", () => {
    const session = den("grey-wyvern", () => NOON, { x: 16, y: 3, z: 0 });
    session.runCommand("/health 9999", "alice");

    expect(noisesOver(session, 20000)).toContain("FWOOOM");
  });
});

describe("knowing where it belongs", () => {
  const HOME: Selector = { type: "home" };
  const BURROW = { x: 4, y: 0, z: 0 };

  const ctx = (overrides: Partial<BrainContext> = {}) =>
    brainContext({ home: BURROW, ...overrides });

  function leashed(cells: number): BrainDef {
    return {
      initial: "roaming",
      states: {
        roaming: { do: [{ action: "step_random" }] },
        homing: { do: [{ action: "step_toward", of: HOME }, { action: "hold" }] },
      },
      transitions: [
        {
          from: "roaming",
          if: { cond: "out_of_range", of: HOME, cells },
          to: "homing",
        },
        {
          from: "homing",
          if: { cond: "in_range", of: HOME, cells: 0 },
          to: "roaming",
        },
      ],
    };
  }

  it("stays where it is while home is near enough", () => {
    const brain = leashed(4);
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.state).toBe("roaming");
  });

  it("turns for home once it has gone too far", () => {
    const brain = leashed(3);
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.state).toBe("homing");
  });

  it("steps the way home rather than any way at all", () => {
    const brain = leashed(3);
    const memory = initialMemory(brain);
    const c = ctx();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.step).toHaveBeenCalledWith("e");
  });

  it("is always far from a home it does not have", () => {
    const brain = leashed(99);
    const memory = initialMemory(brain);
    const c = ctx({ home: null });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("homing");
    expect(c.step).not.toHaveBeenCalled();
  });

  it("counts a home on another floor as one to walk back to", () => {
    const brain = leashed(4);
    const memory = initialMemory(brain);
    const c = ctx({ home: { ...BURROW, z: 1 } });

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(memory.state).toBe("homing");
    expect(c.step).toHaveBeenCalled();
  });

  it("cannot be swung at, and falls through rather than failing loudly", () => {
    const brain: BrainDef = {
      initial: "striking",
      states: {
        striking: {
          do: [{ action: "attack", of: HOME }, { action: "step_random" }],
        },
      },
      transitions: [],
    };
    const memory = initialMemory(brain);
    const c = ctx();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.attack).not.toHaveBeenCalled();
    expect(c.step).toHaveBeenCalled();
  });

  it("writes nobody down when bound to a slot", () => {
    const brain: BrainDef = {
      initial: "idle",
      states: { idle: { do: [] }, next: { do: [] } },
      transitions: [
        {
          from: "idle",
          if: { cond: "after", ms: 0 },
          bind: { target: HOME },
          to: "next",
        },
      ],
    };
    const memory = initialMemory(brain);
    memory.blackboard.target = { kind: "body", id: "someone-else" };

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());

    expect(memory.blackboard.target).toBeUndefined();
  });
});

describe("walking home", () => {
  const homebody = tile({
    id: "homebody",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: {
      brain: {
        initial: "homing",
        states: { homing: { do: [{ action: "step_toward", of: { type: "home" } }] } },
        transitions: [],
      },
    },
  });

  it("stands on its home cell rather than beside it", () => {
    let map = field(6);
    map = replaceStack(map, 4, 0, 0, [
      { tileId: "grass" },
      { tileId: "homebody", owner: STRAYED_ID },
    ]);
    const session = new GameSession(map, [...tiles, homebody], { actorIds: ["alice"] });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { x: 0, y: 0, z: 0 } }]);

    advance(session, BRAIN_TICK_MS * 12);

    const body = session.actorSnapshots().find((actor) => actor.tileId === "homebody")!;
    expect(`${body.x},${body.y}`).toBe("0,0");
  });

  it("finds its way home round a wall longer than a chase would go round", () => {
    const WALL_X = 10;
    const GAP_Y = 12;
    let map = field(30);
    for (let y = -30; y <= 30; y++) {
      if (y === GAP_Y) continue;
      map = replaceStack(map, WALL_X, y, 0, [{ tileId: "grass" }, { tileId: "wall" }]);
    }
    map = replaceStack(map, 20, 0, 0, [
      { tileId: "grass" },
      { tileId: "homebody", owner: STRAYED_ID },
    ]);
    const session = new GameSession(map, [...tiles, homebody], { actorIds: ["alice"] });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { x: 0, y: 0, z: 0 } }]);

    advance(session, BRAIN_TICK_MS * 400);

    const body = session.actorSnapshots().find((actor) => actor.tileId === "homebody")!;
    expect(`${body.x},${body.y}`).toBe("0,0");
  });
});

describe("the vermin we ship", () => {
  const authored = shippedTiles();

  const SIGHT_CELLS = 7;

  const YARD_SEED = 20260821;

  const HERD_SEED = 20260824;

  const OFF_IN_THE_CORNER = { x: -12, y: -12 };

  function yard(
    creatures: [string, number, number][],
    player: { x: number; y: number } = OFF_IN_THE_CORNER,
    wallAtX?: number,
    seed = YARD_SEED,
  ): GameSession {
    let map = emptyMap();
    for (let x = -12; x <= 12; x++) {
      for (let y = -12; y <= 12; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    for (const [tileId, x, y] of creatures) {
      map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }, { tileId }]);
    }
    if (wallAtX !== undefined) {
      for (let y = -12; y <= 12; y++) {
        map = replaceStack(map, wallAtX, y, 0, [{ tileId: "dirt" }, { tileId: "stone-wall" }]);
      }
    }
    map = replaceStack(map, player.x, player.y, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    return new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 12, y: 12, z: 0, stackIndex: 1 },
      seed,
    });
  }

  function bodies(session: GameSession, tileId: string) {
    return session.actorSnapshots().filter((actor) => actor.tileId === tileId);
  }

  function gapToPlayer(session: GameSession, tileId: string): number {
    const creature = bodies(session, tileId)[0]!;
    const player = session.actorSnapshots().find((a) => a.tileId === "player")!;
    return Math.abs(creature.x - player.x) + Math.abs(creature.y - player.y);
  }

  it.each(["rat", "snake"])("closes on you from seven cells: %s", (id) => {
    const session = yard([[id, 0, 0]], { x: SIGHT_CELLS, y: 0 });

    advance(session, BRAIN_TICK_MS * 6);

    expect(gapToPlayer(session, id)).toBeLessThan(SIGHT_CELLS);
  });

  it.each(["rat", "snake"])("ignores you from eight: %s", (id) => {
    const session = yard([[id, 0, 0]], { x: SIGHT_CELLS + 1, y: 0 });

    advance(session, BRAIN_TICK_MS * 2);

    expect(gapToPlayer(session, id)).toBeGreaterThanOrEqual(SIGHT_CELLS + 1);
  });

  function msToArrive(id: string): number {
    const session = yard([[id, 0, 0]], { x: SIGHT_CELLS, y: 0 });
    for (let elapsed = TICK_MS; elapsed < 5_000; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      if (gapToPlayer(session, id) <= 1) return elapsed;
    }
    return Infinity;
  }

  it("closes at the pace it was authored at, not the brain's", () => {
    const perRound = BRAIN_TICK_MS * 7;
    expect(msToArrive("bat")).toBeGreaterThan(BRAIN_TICK_MS * 3);
    expect(msToArrive("bat")).toBeLessThan(perRound * 0.7);
  });

  it("does not round a slow creature up to a whole round either", () => {
    const snake = msToArrive("snake");
    expect(snake).toBeLessThan(msToArrive("rat") * 2);
    expect(snake).toBeLessThan(BRAIN_TICK_MS * 2 * 6);
  });

  const BLOWS_TIMED = 4;

  function ticksBetweenBlows(tick: () => boolean): number[] {
    const landed: number[] = [];
    for (let n = 0; landed.length < BLOWS_TIMED && n < 10_000 / TICK_MS; n++) {
      if (tick()) landed.push(n);
    }
    return landed.slice(1).map((at, i) => at - landed[i]!);
  }

  it("bites at the pace the Arena measures, not the brain's", () => {
    const rat = resolveBattler(authored.find((tile) => tile.id === "rat")!)!;
    const bite = fightingStats(rat, rat.naturalWeapon);
    const duel = new Duel(
      { swings: [bite] },
      { swings: [{ ...bite, damage: 0, maxHp: Number.MAX_SAFE_INTEGER }] },
      new Rng(YARD_SEED),
    );
    const arena = ticksBetweenBlows(() =>
      duel.tick().some((event) => event.kind === "swing" && event.by === "a"),
    );

    const session = yard([["rat", 0, 0]], { x: 1, y: 0 });
    const ratId = bodies(session, "rat")[0]!.id;
    const world = ticksBetweenBlows(() => {
      session.tick(TICK_MS);
      return session.drainSwings().includes(ratId);
    });

    expect(
      arena[0]! % BRAIN_ROUND_TICKS,
      "the rat's interval has to fall between brain rounds for this to test anything",
    ).not.toBe(0);
    expect(world).toEqual(arena);
  });

  it("leaves a pocket instead of giving up in it", () => {
    let map = emptyMap();
    for (let x = -14; x <= 14; x++) {
      for (let y = -14; y <= 14; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    for (const [x, y] of [
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }, { tileId: "stone-wall" }]);
    }
    map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: "rabbit" }]);
    map = replaceStack(map, -3, 0, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 14, y: 14, z: 0, stackIndex: 1 },
      seed: YARD_SEED,
    });

    advance(session, BRAIN_TICK_MS * 8);

    const rabbit = bodies(session, "rabbit")[0]!;
    expect(rabbit.x).toBeGreaterThan(1);
    expect(Math.abs(rabbit.x - -3) + Math.abs(rabbit.y - 0)).toBeGreaterThan(3);
  });

  it.each(["rat", "snake"])("does not see you through a wall: %s", (id) => {
    const session = yard([[id, 0, 0]], { x: 4, y: 0 }, 2);
    const before = gapToPlayer(session, id);

    advance(session, BRAIN_TICK_MS * 3);

    expect(gapToPlayer(session, id)).toBeGreaterThanOrEqual(before);
  });

  it("hisses when it strikes, once", () => {
    const session = yard([["snake", 0, 0]], { x: SIGHT_CELLS, y: 0 });
    const heard: string[] = [];
    for (let elapsed = 0; elapsed < BRAIN_TICK_MS * 4; elapsed += TICK_MS) {
      session.tick(TICK_MS);
      for (const noise of session.drainNoise()) heard.push(noise.text);
    }
    expect(heard).toEqual(["sss"]);
    expect(session.drainSpeech()).toEqual([]);
  });

  it("is weaker than the snake, and quicker off the mark", () => {
    const rat = authored.find((tile) => tile.id === "rat")!;
    const snake = authored.find((tile) => tile.id === "snake")!;
    const stats = (def: typeof rat) => {
      const battler = resolveBattler(def)!;
      return fightingStats(battler, battler.naturalWeapon);
    };

    expect(stats(rat).maxHp).toBeLessThan(stats(snake).maxHp);
    expect(stats(rat).damage).toBeLessThan(stats(snake).damage);
    expect(attackIntervalMs(stats(rat).spd)).toBeLessThan(attackIntervalMs(stats(snake).spd));
  });

  it("wanders on its own rather than gathering with the rats it sees", () => {
    const session = yard(
      [
        ["rat", 0, 0],
        ["rat", 3, 0],
        ["rat", 6, 0],
        ["rat", 9, 0],
      ],
      OFF_IN_THE_CORNER,
      undefined,
      HERD_SEED,
    );
    const stepsApart = (a: { x: number; y: number }, b: { x: number; y: number }) =>
      Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

    let huddledBeats = 0;
    const beats = 90;
    for (let beat = 0; beat < beats; beat++) {
      advance(session, BRAIN_TICK_MS);
      const rats = bodies(session, "rat");
      const nearestGaps = rats.map((a) =>
        Math.min(...rats.filter((b) => b !== a).map((b) => stepsApart(a, b))),
      );
      if (nearestGaps.every((gap) => gap <= 2)) huddledBeats++;
    }

    expect(huddledBeats / beats).toBeLessThan(0.1);
  });

  it("walks back to the cell it was authored on, not the one it woke in", () => {
    const STRAYED_TO = 11;
    let map = emptyMap();
    for (let x = -12; x <= 12; x++) {
      for (let y = -12; y <= 12; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    map = replaceStack(map, STRAYED_TO, 0, 0, [
      { tileId: "dirt" },
      { tileId: "snake", owner: STRAYED_ID },
    ]);
    map = replaceStack(map, OFF_IN_THE_CORNER.x, OFF_IN_THE_CORNER.y, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 12, y: 12, z: 0, stackIndex: 1 },
      seed: YARD_SEED,
    });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { x: 0, y: 0, z: 0 } }]);

    advance(session, BRAIN_TICK_MS * 8);

    expect(bodies(session, "snake")[0]!.x).toBeLessThan(STRAYED_TO);
  });

  it("walks round a wall to get home", () => {
    const STRAYED_TO = 11;
    const WALL_X = 5;
    const GAP_Y = 4;
    let map = emptyMap();
    for (let x = -12; x <= 12; x++) {
      for (let y = -12; y <= 12; y++) {
        map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
      }
    }
    for (let y = -12; y <= 12; y++) {
      if (y === GAP_Y) continue;
      map = replaceStack(map, WALL_X, y, 0, [{ tileId: "dirt" }, { tileId: "stone-wall" }]);
    }
    map = replaceStack(map, STRAYED_TO, 0, 0, [
      { tileId: "dirt" },
      { tileId: "snake", owner: STRAYED_ID },
    ]);
    map = replaceStack(map, OFF_IN_THE_CORNER.x, OFF_IN_THE_CORNER.y, 0, [
      { tileId: "dirt" },
      { tileId: "player", direction: "e", owner: "alice" },
    ]);
    const session = new GameSession(map, authored, {
      actorIds: ["alice"],
      spawnAt: { x: 12, y: 12, z: 0, stackIndex: 1 },
      seed: YARD_SEED,
    });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { x: 0, y: 0, z: 0 } }]);

    advance(session, BRAIN_TICK_MS * 36);

    expect(bodies(session, "snake")[0]!.x).toBeLessThan(WALL_X);
  });

  it("goes back to wandering once it is home again", () => {
    const session = yard([["snake", 0, 0]]);

    advance(session, BRAIN_TICK_MS * 20);

    const snake = bodies(session, "snake")[0]!;
    expect(Math.abs(snake.x) + Math.abs(snake.y)).toBeLessThanOrEqual(10);
  });

  it("wanders on its own when there is no other rat to join", () => {
    const session = yard([["rat", 0, 0]]);
    const before = `${bodies(session, "rat")[0]!.x},${bodies(session, "rat")[0]!.y}`;

    advance(session, BRAIN_TICK_MS * 8);

    const after = bodies(session, "rat")[0]!;
    expect(`${after.x},${after.y}`).not.toBe(before);
  });
});

const TURN_NOISE = "tick";

function tickerBrain(afterMs = 1): BrainDef {
  return {
    initial: "start",
    states: {
      start: { do: [{ action: "hold" }] },
      a: { onEnter: [{ effect: "noise", text: TURN_NOISE }], do: [{ action: "hold" }] },
      b: { onEnter: [{ effect: "noise", text: TURN_NOISE }], do: [{ action: "hold" }] },
    },
    transitions: [
      { from: "start", if: { cond: "after", ms: afterMs }, to: "a" },
      { from: "a", if: { cond: "after", ms: 1 }, to: "b" },
      { from: "b", if: { cond: "after", ms: 1 }, to: "a" },
    ],
  };
}

const FAR_SIGHT_CELLS = 60;

const SLOW_START_MS = 1000;

const attention: TileDef[] = [
  ...tiles,
  tile({
    id: "ticker",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: { brain: tickerBrain() },
  }),
  tile({
    id: "ticker-looking-up",
    height: 2,
    kind: "battler",
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: {
      brain: tickerBrain(),
      battler: {
        baseHp: 8,
        masteries: { toughness: 8 },
        naturalWeapon: {
          type: "weapon",
          damage: 0,
          def: 0,
          accuracy: 50,
          variance: 50,
          spd: 20,
          mastery: "fist",
        },
        sight: { up: 1, down: 0 },
      },
    },
  }),
  tile({
    id: "ticker-far-sighted",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: {
      brain: {
        ...tickerBrain(),
        transitions: [
          {
            from: "a",
            if: { cond: "out_of_range", of: nearest("player"), cells: FAR_SIGHT_CELLS },
            to: "a",
          },
          ...tickerBrain().transitions,
        ],
      },
    },
  }),
  tile({
    id: "ticker-walker",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    walkDurationMs: 100,
    interactions: {
      brain: {
        initial: "homing",
        states: {
          homing: { do: [{ action: "step_toward", of: { type: "home" } }] },
        },
        transitions: [],
      },
    },
  }),
  tile({
    id: "ticker-quitter",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    walkDurationMs: 100,
    interactions: {
      brain: {
        initial: "homing",
        states: {
          homing: { do: [{ action: "step_toward", of: { type: "home" } }] },
          parked: { do: [{ action: "hold" }] },
        },
        transitions: [
          {
            from: "homing",
            if: { cond: "after", ms: BRAIN_TICK_MS * 2 },
            to: "parked",
          },
        ],
      },
    },
  }),
  tile({
    id: "ticker-slow",
    height: 2,
    actor: true,
    affectedByGravity: true,
    walkable: false,
    interactions: { brain: tickerBrain(SLOW_START_MS) },
  }),
];

const ATTENTION_FIELD = 45;

function withRow(map: MapFile, tileId: string, y: number, x0: number, count: number): MapFile {
  for (let i = 0; i < count; i++) {
    map = withDeer(map, x0 + i, y, tileId);
  }
  return map;
}

function turnsByCell(session: GameSession, into: Map<string, number>) {
  for (const noise of session.drainNoise()) {
    if (noise.text !== TURN_NOISE) continue;
    const key = `${noise.x},${noise.y}`;
    into.set(key, (into.get(key) ?? 0) + 1);
  }
}

function alignToRounds(session: GameSession) {
  advance(session, BRAIN_TICK_MS - TICK_MS);
}

function roundOfTurns(session: GameSession, into: Map<string, number>) {
  for (let elapsed = 0; elapsed < BRAIN_TICK_MS; elapsed += TICK_MS) {
    session.tick(TICK_MS);
    turnsByCell(session, into);
  }
}

function turnsOver(session: GameSession, rounds: number): Map<string, number> {
  alignToRounds(session);
  const turns = new Map<string, number>();
  for (let round = 0; round < rounds; round++) roundOfTurns(session, turns);
  return turns;
}

describe("who gets a turn", () => {
  const ROUNDS = 6;
  const FAR_ROW_Y = 10;
  const FAR_ROW_X0 = -30;

  it("shares the budget between creatures nobody is near", () => {
    const count = BRAIN_DOZE_BUDGET * 3;
    const session = new GameSession(
      withRow(field(ATTENTION_FIELD), "ticker", FAR_ROW_Y, FAR_ROW_X0, count),
      attention,
      { actorIds: ["alice"] },
    );

    const turns = turnsOver(session, ROUNDS);

    expect(turns.size).toBe(count);
    for (const [, taken] of turns) expect(taken).toBe(ROUNDS / 3);
  });

  it("spreads a crowded round over its ticks and takes a small one whole", () => {
    const perTick = (count: number) => {
      const session = new GameSession(
        withRow(field(ATTENTION_FIELD), "ticker", FAR_ROW_Y, FAR_ROW_X0, count),
        attention,
        { actorIds: ["alice"] },
      );
      alignToRounds(session);
      const counts: number[] = [];
      for (let elapsed = 0; elapsed < BRAIN_TICK_MS; elapsed += TICK_MS) {
        const turns = new Map<string, number>();
        session.tick(TICK_MS);
        turnsByCell(session, turns);
        counts.push([...turns.values()].reduce((sum, n) => sum + n, 0));
      }
      return counts;
    };

    const crowded = perTick(BRAIN_DOZE_BUDGET * 3);
    expect(crowded.reduce((sum, n) => sum + n, 0)).toBe(BRAIN_DOZE_BUDGET);
    expect(crowded[0]).toBe(BRAIN_TURNS_PER_TICK_MIN);
    expect(Math.max(...crowded)).toBeLessThanOrEqual(BRAIN_TURNS_PER_TICK_MIN);

    const small = perTick(3);
    expect(small[0]).toBe(3);
    expect(small.slice(1).every((n) => n === 0)).toBe(true);
  });

  it("spends exactly the budget on them each round", () => {
    const session = new GameSession(
      withRow(field(ATTENTION_FIELD), "ticker", FAR_ROW_Y, FAR_ROW_X0, BRAIN_DOZE_BUDGET * 3),
      attention,
      { actorIds: ["alice"] },
    );

    alignToRounds(session);
    for (let round = 0; round < ROUNDS; round++) {
      const turns = new Map<string, number>();
      roundOfTurns(session, turns);
      expect([...turns.values()].reduce((sum, n) => sum + n, 0)).toBe(BRAIN_DOZE_BUDGET);
    }
  });

  it("gives every turn to a creature within a screen of somebody", () => {
    let map = withRow(
      field(ATTENTION_FIELD),
      "ticker",
      FAR_ROW_Y,
      FAR_ROW_X0,
      BRAIN_DOZE_BUDGET * 3,
    );
    const near = { x: -ATTENTION_FIELD + BRAIN_ATTENTION_FLOOR_CELLS, y: -ATTENTION_FIELD };
    map = withDeer(map, near.x, near.y, "ticker");
    const session = new GameSession(map, attention, { actorIds: ["alice"] });

    const turns = turnsOver(session, ROUNDS);

    expect(turns.get(`${near.x},${near.y}`)).toBe(ROUNDS);
  });

  it("reaches as far as the creature's own brain looks", () => {
    const apart = FAR_SIGHT_CELLS - 10;
    let map = withRow(
      field(ATTENTION_FIELD),
      "ticker",
      FAR_ROW_Y,
      FAR_ROW_X0,
      BRAIN_DOZE_BUDGET * 3,
    );
    const farSighted = { x: -ATTENTION_FIELD + apart, y: -ATTENTION_FIELD };
    const shortSighted = { x: -ATTENTION_FIELD + apart, y: -ATTENTION_FIELD + 2 };
    map = withDeer(map, farSighted.x, farSighted.y, "ticker-far-sighted");
    map = withDeer(map, shortSighted.x, shortSighted.y, "ticker");
    const session = new GameSession(map, attention, { actorIds: ["alice"] });

    const turns = turnsOver(session, ROUNDS);

    expect(turns.get(`${farSighted.x},${farSighted.y}`)).toBe(ROUNDS);
    expect(turns.get(`${shortSighted.x},${shortSighted.y}`)).toBeLessThan(ROUNDS);
  });

  describe("with more awake than it can wake", () => {
    const OVER = 60;

    function crowdAround(player: { x: number; y: number }): MapFile {
      const map = replaceStack(field(ATTENTION_FIELD), -ATTENTION_FIELD, -ATTENTION_FIELD, 0, [
        { tileId: "grass" },
      ]);
      return withPlayerAt(map, player.x, player.y);
    }

    it("spends the most it may wake and the doze budget each round, and no more", () => {
      const player = { x: -ATTENTION_FIELD + 2, y: -ATTENTION_FIELD + 2 };
      let map = crowdAround(player);
      const perRow = BRAIN_ATTENTION_FLOOR_CELLS;
      const count = BRAIN_ATTENTIVE_MAX + OVER;
      for (let placed = 0, row = 0; placed < count; row++) {
        const inRow = Math.min(perRow, count - placed);
        map = withRow(map, "ticker", player.y + 2 + row, player.x, inRow);
        placed += inRow;
      }
      const session = new GameSession(map, attention, {
        actorIds: ["alice"],
        spawnAt: { x: -ATTENTION_FIELD, y: -ATTENTION_FIELD, z: 0, stackIndex: 1 },
      });

      alignToRounds(session);
      for (let round = 0; round < ROUNDS; round++) {
        const turns = new Map<string, number>();
        roundOfTurns(session, turns);
        expect([...turns.values()].reduce((sum, n) => sum + n, 0)).toBe(
          BRAIN_ATTENTIVE_MAX + BRAIN_DOZE_BUDGET,
        );
      }
    });

    it("keeps every turn for a creature on somebody's screen, however late it was placed", () => {
      const player = { x: ATTENTION_FIELD - 5, y: ATTENTION_FIELD - 5 };
      let map = crowdAround(player);
      const perRow = 34;
      const count = BRAIN_ATTENTIVE_MAX + OVER;
      for (let placed = 0, row = 0; placed < count; row++) {
        const inRow = Math.min(perRow, count - placed);
        map = withRow(map, "ticker-far-sighted", -15 + row, -19, inRow);
        placed += inRow;
      }
      const onScreen = { x: player.x, y: player.y - 4 };
      map = withDeer(map, onScreen.x, onScreen.y, "ticker");
      const session = new GameSession(map, attention, {
        actorIds: ["alice"],
        spawnAt: { x: -ATTENTION_FIELD, y: -ATTENTION_FIELD, z: 0, stackIndex: 1 },
      });

      const turns = turnsOver(session, ROUNDS);

      expect(turns.get(`${onScreen.x},${onScreen.y}`)).toBe(ROUNDS);
    });
  });

  describe("on another floor", () => {
    const NEAR = { x: -ATTENTION_FIELD + 5, y: -ATTENTION_FIELD };

    function floorsApart(z: number, tileId: string, opening = false): GameSession {
      let map = withRow(
        field(ATTENTION_FIELD),
        "ticker",
        FAR_ROW_Y,
        FAR_ROW_X0,
        BRAIN_DOZE_BUDGET * 3,
      );
      map = replaceStack(map, NEAR.x, NEAR.y, z, [{ tileId: "grass" }, { tileId }]);
      if (opening) map = replaceStack(map, NEAR.x, NEAR.y, 0, []);
      return new GameSession(map, attention, { actorIds: ["alice"] });
    }

    it("dozes under the floor somebody stands on when it cannot see up", () => {
      const turns = turnsOver(floorsApart(-1, "ticker"), ROUNDS);

      expect(turns.get(`${NEAR.x},${NEAR.y}`)).toBeLessThan(ROUNDS);
    });

    it.each([
      ["under somebody it can see up to", -1, "ticker-looking-up", false],
      ["under an opening in their floor", -1, "ticker", true],
      ["on the floor above them", 1, "ticker", false],
    ])("gives every turn to a creature %s", (_, z, tileId, opening) => {
      const turns = turnsOver(floorsApart(z, tileId, opening), ROUNDS);

      expect(turns.get(`${NEAR.x},${NEAR.y}`)).toBe(ROUNDS);
    });
  });

  it("stops when the state that gave the order does", () => {
    const START = { x: -ATTENTION_FIELD + 5, y: -ATTENTION_FIELD };
    const HOME = { x: START.x, y: START.y + 8 };
    let map = field(ATTENTION_FIELD);
    map = replaceStack(map, START.x, START.y, 0, [
      { tileId: "grass" },
      { tileId: "ticker-quitter", owner: STRAYED_ID },
    ]);
    const session = new GameSession(map, attention, { actorIds: ["alice"] });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { ...HOME, z: 0 } }]);

    const cell = () => {
      const quitter = session.actorSnapshots().find((actor) => actor.tileId === "ticker-quitter")!;
      return `${quitter.x},${quitter.y}`;
    };

    const started = cell();
    advance(session, BRAIN_TICK_MS * 3);
    const whenItGaveUp = cell();
    advance(session, BRAIN_TICK_MS * 6);

    expect(whenItGaveUp).not.toBe(started);
    expect(cell()).toBe(whenItGaveUp);
  });

  it("walks a dozing creature at the budget's pace, not its own", () => {
    const HOME = { x: 0, y: FAR_ROW_Y - 20 };
    let map = field(ATTENTION_FIELD);
    map = replaceStack(map, 0, FAR_ROW_Y, 0, [
      { tileId: "grass" },
      { tileId: "ticker-walker", owner: STRAYED_ID },
    ]);
    const session = new GameSession(map, attention, { actorIds: ["alice"] });
    session.setResidentHomes([{ ownerId: STRAYED_ID, cell: { ...HOME, z: 0 } }]);

    const walkerCell = () => {
      const walker = session.actorSnapshots().find((actor) => actor.tileId === "ticker-walker")!;
      return `${walker.x},${walker.y}`;
    };

    let steps = 0;
    let before = walkerCell();
    for (let round = 0; round < ROUNDS; round++) {
      for (let elapsed = 0; elapsed < BRAIN_TICK_MS; elapsed += TICK_MS) {
        session.tick(TICK_MS);
        const now = walkerCell();
        if (now !== before) steps++;
        before = now;
      }
    }

    expect(steps).toBeGreaterThan(0);
    expect(steps).toBeLessThanOrEqual(ROUNDS);
  });

  it("hands a dozing creature the time it slept through", () => {
    const count = BRAIN_DOZE_BUDGET * 2;
    const session = new GameSession(
      withRow(field(ATTENTION_FIELD), "ticker-slow", FAR_ROW_Y, FAR_ROW_X0, count),
      attention,
      { actorIds: ["alice"] },
    );
    const rounds = SLOW_START_MS / BRAIN_TICK_MS + 2;

    const turns = turnsOver(session, rounds);

    expect(turns.size).toBe(count);
  });
});

describe("how far a brain looks", () => {
  it("is the furthest cells any of its conditions asks about", () => {
    expect(brainReach(followBrain())).toBe(NOTICE_CELLS);
  });

  it("is nothing for a brain that never measures", () => {
    expect(brainReach(wanderingBrain())).toBe(0);
  });

  it("looks inside grouped conditions", () => {
    const brain: BrainDef = {
      ...wanderingBrain(),
      transitions: [
        {
          from: "idle",
          if: group<BrainConditionDef>("and", [
            { cond: "after", ms: 1 },
            group("or", [{ cond: "in_range", of: nearest("player"), cells: 40 }]),
          ]),
          to: "wander",
        },
      ],
    };
    expect(brainReach(brain)).toBe(40);
  });
});

describe("browsing a bush", () => {
  const BUSH_CELLS = 6;
  const PULL_MS = BRAIN_TICK_MS * 8;

  function browserBrain(): BrainDef {
    return {
      initial: "graze",
      states: {
        graze: { do: [{ action: "step_random" }, { action: "hold" }] },
        browsing: {
          do: [
            { action: "extract", of: slot("bush") },
            { action: "step_toward", of: slot("bush") },
            { action: "hold" },
          ],
        },
        chewing: {
          do: [{ action: "consume", tileId: "berry" }, { action: "hold" }],
        },
      },
      transitions: [
        {
          from: "browsing",
          if: { cond: "carrying", tileId: "berry" },
          to: "chewing",
        },
        {
          from: "chewing",
          if: group<BrainConditionDef>("and", [{ cond: "carrying", tileId: "berry" }], true),
          to: "graze",
        },
        {
          from: "graze",
          if: { cond: "in_los", of: thing("bush"), cells: BUSH_CELLS },
          bind: { bush: thing("bush") },
          to: "browsing",
        },
        {
          from: "browsing",
          if: { cond: "out_of_los", of: slot("bush"), cells: BUSH_CELLS },
          to: "graze",
        },
      ],
    };
  }

  const browsers: TileDef[] = [
    ...tiles,
    tile({
      id: "berry",
      height: 0,
      kind: "item",
      intangible: true,
      interactions: { item: { type: "consumable", label: "Eat", hp: 1 } },
    }),
    tile({
      id: "pouch",
      height: 0,
      kind: "item",
      intangible: true,
      interactions: { item: { type: "container", size: 4, equippable: true } },
    }),
    tile({ id: "picked-bush", height: 2, walkable: false }),
    tile({
      id: "bush",
      height: 2,
      walkable: false,
      interactions: {
        extract: {
          actionName: "Pick",
          durability: 1,
          tileId: "picked-bush",
          durationMs: PULL_MS,
          slots: [{ tileId: "berry", chance: 100 }],
        },
      },
    }),
    tile({
      id: "browser",
      height: 2,
      kind: "battler",
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: {
        brain: browserBrain(),
        battler: {
          baseHp: 8,
          masteries: { toughness: 8 },
          naturalWeapon: {
            type: "weapon",
            damage: 0,
            def: 0,
            accuracy: 50,
            variance: 50,
            spd: 20,
            mastery: "fist",
          },
          kit: [{ slot: "bag", tileId: "pouch", chance: 100 }],
        },
      },
    }),
  ];

  function hedge(bodyTileId = "browser"): GameSession {
    let map = field(6);
    map = replaceStack(map, -6, -6, 0, [{ tileId: "grass" }]);
    map = withDeer(map, 0, 0, bodyTileId);
    map = replaceStack(map, 3, 0, 0, [{ tileId: "grass" }, { tileId: "bush" }]);
    map = withPlayerAt(map, 0, 6);
    return new GameSession(map, browsers, {
      actorIds: ["alice"],
      spawnAt: { x: -6, y: -6, z: 0, stackIndex: 1 },
    });
  }

  function tilesAt(session: GameSession, x: number, y: number): string[] {
    return getStack(session.getMap(), x, y, 0).map((placed) => placed.tileId);
  }

  it("walks to a bush it can see, picks it, and eats what came out", () => {
    const session = hedge();

    advance(session, BRAIN_TICK_MS * 20);

    expect(tilesAt(session, 3, 0)).toEqual(["grass", "picked-bush"]);
    expect(tilesAt(session, 2, 0)).toEqual(["grass"]);
  });

  it("holds the line it is picking on rather than wandering off mid-pull", () => {
    const session = hedge();

    advance(session, BRAIN_TICK_MS * 4);
    const standing = deerCell(session);
    expect(standing).toBe("2,0");

    advance(session, PULL_MS / 2);

    expect(deerCell(session)).toBe(standing);
  });
});

describe("lighting the lamps", () => {
  const LAMP_CELLS = 8;

  function lamplighterBrain(): BrainDef {
    return {
      initial: "idle",
      states: {
        idle: { do: [{ action: "hold" }] },
        lighting: {
          do: [
            { action: "switch", of: slot("lamp") },
            { action: "step_toward", of: slot("lamp") },
            { action: "hold" },
          ],
        },
      },
      transitions: [
        {
          from: "idle",
          if: { cond: "in_range", of: thing("lamp-off"), cells: LAMP_CELLS },
          bind: { lamp: thing("lamp-off") },
          to: "lighting",
        },
        {
          from: "lighting",
          if: { cond: "out_of_range", of: slot("lamp"), cells: LAMP_CELLS },
          to: "idle",
        },
      ],
    };
  }

  const street: TileDef[] = [
    ...tiles,
    tile({
      id: "lamp-off",
      height: 4,
      walkable: false,
      interactions: { switch: { targetTileId: "lamp-on", actionName: "Light" } },
    }),
    tile({
      id: "lamp-on",
      height: 4,
      walkable: false,
      interactions: { switch: { targetTileId: "lamp-off", actionName: "Put out" } },
    }),
    tile({
      id: "lamplighter",
      height: 4,
      actor: true,
      affectedByGravity: true,
      walkable: false,
      interactions: { brain: lamplighterBrain() },
    }),
  ];

  it("walks to each unlit lamp in turn and lights it", () => {
    let map = field(6);
    map = withDeer(map, 0, 0, "lamplighter");
    map = replaceStack(map, 3, 0, 0, [{ tileId: "grass" }, { tileId: "lamp-off" }]);
    map = replaceStack(map, -3, 2, 0, [{ tileId: "grass" }, { tileId: "lamp-off" }]);
    const session = new GameSession(map, street, {
      actorIds: ["alice"],
      spawnAt: { x: -6, y: -6, z: 0, stackIndex: 1 },
    });

    advance(session, BRAIN_TICK_MS * 40);

    const lampAt = (x: number, y: number) => getStack(session.getMap(), x, y, 0)[1]?.tileId;
    expect([lampAt(3, 0), lampAt(-3, 2)]).toEqual(["lamp-on", "lamp-on"]);
  });
});

describe("naming a thing", () => {
  const BUSH_AT = { x: 2, y: 0, z: 0 };

  const ctx = (overrides: Partial<BrainContext> = {}) =>
    brainContext({
      nearestThing: (tileIds: readonly string[]) =>
        tileIds.includes("bush") ? { at: BUSH_AT, tileId: "bush" } : null,
      thingStillThere: () => true,
      walkTo: (): WalkOrderState => "walking",
      fleeFrom: (): WalkOrderState => "walking",
      extract: vi.fn(() => true),
      ...overrides,
    });

  function bindingBrain(action: BrainActionDef): BrainDef {
    return {
      initial: "idle",
      states: { idle: { do: [] }, working: { do: [action] } },
      transitions: [
        {
          from: "idle",
          if: { cond: "in_range", of: thing("bush"), cells: 4 },
          bind: { bush: thing("bush") },
          to: "working",
        },
      ],
    };
  }

  it("works the thing in the slot", () => {
    const brain = bindingBrain({ action: "extract", of: slot("bush") });
    const memory = initialMemory(brain);
    const c = ctx();

    stepBrain(brain, memory, BRAIN_TICK_MS, c);

    expect(c.extract).toHaveBeenCalledWith(BUSH_AT, "bush");
  });

  it("refuses to work a body, and to swing at a thing", () => {
    const swinging = bindingBrain({ action: "attack", of: slot("bush") });
    const swung = initialMemory(swinging);
    const swingCtx = ctx();
    stepBrain(swinging, swung, BRAIN_TICK_MS, swingCtx);
    expect(swingCtx.attack).not.toHaveBeenCalled();

    const working = bindingBrain({ action: "extract", of: nearest("player") });
    const worked = initialMemory(working);
    const workCtx = ctx({ nearestOnTile: () => "alice" });
    stepBrain(working, worked, BRAIN_TICK_MS, workCtx);
    expect(workCtx.extract).not.toHaveBeenCalled();
  });

  it("loses a thing whose tile has changed under it", () => {
    const brain: BrainDef = {
      ...bindingBrain({ action: "hold" }),
      transitions: [
        ...bindingBrain({ action: "hold" }).transitions,
        {
          from: "working",
          if: { cond: "out_of_range", of: slot("bush"), cells: 8 },
          to: "idle",
        },
      ],
    };
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx());
    expect(memory.state).toBe("working");

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx({ thingStillThere: () => false }));
    expect(memory.state).toBe("idle");
  });
});

describe("what a slot turns out to hold", () => {
  function bindingFrom(...sources: Selector[]): BrainDef {
    return {
      initial: "idle",
      states: { idle: { do: [] } },
      transitions: sources.map((of) => ({
        from: "idle",
        if: { cond: "stuck" } as BrainCondition,
        bind: { quarry: of },
        to: "idle",
      })),
    };
  }

  it("is the tiles every transition binding it agrees on", () => {
    expect(slotTiles(bindingFrom(thing("bush")), "quarry")).toEqual(["bush"]);
    expect(
      slotTiles(bindingFrom(nearest("deer", "rabbit"), nearest("deer", "rabbit")), "quarry"),
    ).toEqual(["deer", "rabbit"]);
  });

  it("ignores the order inside a list", () => {
    expect(
      slotTiles(bindingFrom(nearest("deer", "rabbit"), nearest("rabbit", "deer")), "quarry"),
    ).toHaveLength(2);
    expect(
      slotTiles(bindingFrom(nearest("deer", "rabbit"), nearest("rabbit", "wolf")), "quarry"),
    ).toEqual([]);
  });

  it("is nothing when they disagree, or when one names no tile", () => {
    expect(slotTiles(bindingFrom(thing("bush"), nearest("wolf")), "quarry")).toEqual([]);
    expect(slotTiles(bindingFrom(SPEAKER_SELECTOR), "quarry")).toEqual([]);
  });

  it("is nothing for a name no transition binds", () => {
    expect(slotTiles(bindingFrom(thing("bush")), "nobody")).toEqual([]);
  });
});

describe("asking what a body is under", () => {
  const ctx = (overrides: Partial<BrainContext> = {}) =>
    brainContext({
      thingStillThere: () => true,
      walkTo: (): WalkOrderState => "walking",
      fleeFrom: (): WalkOrderState => "walking",
      consumeOn: vi.fn(() => true),
      hasStatus: vi.fn(() => false),
      health: vi.fn((): number | null => 1),
      ...overrides,
    });

  function watching(condition: BrainCondition): BrainDef {
    return {
      initial: "idle",
      states: { idle: { do: [] }, alert: { do: [] } },
      transitions: [{ from: "idle", if: condition, to: "alert" }],
    };
  }

  function ran(brain: BrainDef, c: Parameters<typeof stepBrain>[3]): string {
    const memory = initialMemory(brain);
    stepBrain(brain, memory, BRAIN_TICK_MS, c);
    return memory.state;
  }

  const SATED_MS = 120_000;

  it("asks the body, passing the id and the floor through", () => {
    const c = ctx();
    ran(watching({ cond: "status", id: "fed", atLeastMs: SATED_MS }), c);
    expect(c.hasStatus).toHaveBeenCalledWith("fed", SATED_MS);
  });

  it("asks only whether it is running when no floor is given", () => {
    const c = ctx();
    ran(watching({ cond: "status", id: "poison" }), c);
    expect(c.hasStatus).toHaveBeenCalledWith("poison", undefined);
  });

  it("reads hunger as the absence of enough fed", () => {
    const hungry = watching(
      group<BrainConditionDef>("and", [{ cond: "status", id: "fed", atLeastMs: SATED_MS }], true),
    );

    expect(ran(hungry, ctx({ hasStatus: () => false }))).toBe("alert");
    expect(ran(hungry, ctx({ hasStatus: () => true }))).toBe("idle");
  });

  it("eats what is lying there when the line names a thing", () => {
    const brain: BrainDef = {
      initial: "eating",
      states: { eating: { do: [{ action: "consume", of: thing("raw-meat") }] } },
      transitions: [],
    };
    const c = ctx({
      nearestThing: () => ({ at: { x: 1, y: 0, z: 0 }, tileId: "raw-meat" }),
    });

    stepBrain(brain, initialMemory(brain), BRAIN_TICK_MS, c);

    expect(c.consumeOn).toHaveBeenCalledWith({ x: 1, y: 0, z: 0 }, "raw-meat");
    expect(c.consume).not.toHaveBeenCalled();
  });

  it("goes to the bag when the line names nothing", () => {
    const brain: BrainDef = {
      initial: "eating",
      states: { eating: { do: [{ action: "consume", tileId: "berry" }] } },
      transitions: [],
    };
    const c = ctx();

    stepBrain(brain, initialMemory(brain), BRAIN_TICK_MS, c);

    expect(c.consume).toHaveBeenCalledWith("berry");
    expect(c.consumeOn).not.toHaveBeenCalled();
  });

  it("refuses to eat somebody", () => {
    const brain: BrainDef = {
      initial: "eating",
      states: {
        eating: { do: [{ action: "consume", of: nearest("player") }] },
      },
      transitions: [],
    };
    const c = ctx({ nearestOnTile: () => "alice" });

    stepBrain(brain, initialMemory(brain), BRAIN_TICK_MS, c);

    expect(c.consumeOn).not.toHaveBeenCalled();
    expect(c.consume).not.toHaveBeenCalled();
  });

  describe("asking how hurt it is", () => {
    const wounded = watching({ cond: "health", atMostPercent: 30 });

    it("holds below the threshold and not above it", () => {
      expect(ran(wounded, ctx({ health: () => 0.2 }))).toBe("alert");
      expect(ran(wounded, ctx({ health: () => 0.5 }))).toBe("idle");
    });

    it("holds at exactly the threshold", () => {
      expect(ran(wounded, ctx({ health: () => 0.3 }))).toBe("alert");
    });

    it("never holds for a body with no hit points", () => {
      expect(
        ran(watching({ cond: "health", atMostPercent: 100 }), ctx({ health: () => null })),
      ).toBe("idle");
    });

    it("reads its `not` as unhurt", () => {
      const fresh = watching(
        group<BrainConditionDef>("and", [{ cond: "health", atMostPercent: 30 }], true),
      );
      expect(ran(fresh, ctx({ health: () => 1 }))).toBe("alert");
      expect(ran(fresh, ctx({ health: () => 0.1 }))).toBe("idle");
    });
  });

  describe("asking the time", () => {
    const night = watching({ cond: "time_of_day", fromHour: 19, toHour: 5 });
    const at = (hour: number, minute = 0) => ctx({ minutesOfDay: hour * 60 + minute });

    it("holds through midnight and not by day", () => {
      expect(ran(night, at(22))).toBe("alert");
      expect(ran(night, at(2))).toBe("alert");
      expect(ran(night, at(12))).toBe("idle");
    });

    it("holds from its first hour and stops at its last", () => {
      expect(ran(night, at(18, 59))).toBe("idle");
      expect(ran(night, at(19))).toBe("alert");
      expect(ran(night, at(4, 59))).toBe("alert");
      expect(ran(night, at(5))).toBe("idle");
    });

    it("reads a window that does not wrap", () => {
      const day = watching({ cond: "time_of_day", fromHour: 6, toHour: 18 });
      expect(ran(day, at(6))).toBe("alert");
      expect(ran(day, at(17, 59))).toBe("alert");
      expect(ran(day, at(18))).toBe("idle");
      expect(ran(day, at(3))).toBe("idle");
    });

    it("never holds when both ends are the same hour", () => {
      const empty = watching({ cond: "time_of_day", fromHour: 7, toHour: 7 });
      expect(ran(empty, at(7))).toBe("idle");
      expect(ran(empty, at(20))).toBe("idle");
    });
  });

  describe("asking how strong somebody is", () => {
    const newcomer = watching({ cond: "rated_below", of: nearest("player"), rating: 15 });
    const facing = (rating: number | null) =>
      ctx({ nearestOnTile: () => "alice", ratingOf: () => rating });

    it("holds for a body rated under the number and not at or over it", () => {
      expect(ran(newcomer, facing(14))).toBe("alert");
      expect(ran(newcomer, facing(15))).toBe("idle");
    });

    it("never holds with nobody to rate", () => {
      expect(ran(newcomer, ctx({ nearestOnTile: () => null }))).toBe("idle");
      expect(ran(newcomer, facing(null))).toBe("idle");
    });

    it("compares against its own rating when asked about somebody weaker", () => {
      const weaker = watching({ cond: "rated_below_self", of: nearest("player") });
      const against = (theirs: number | null, own: number | null) =>
        ctx({ nearestOnTile: () => "alice", ratingOf: () => theirs, ownRating: () => own });
      expect(ran(weaker, against(7, 8))).toBe("alert");
      expect(ran(weaker, against(8, 8))).toBe("idle");
      expect(ran(weaker, against(null, 8))).toBe("idle");
      expect(ran(weaker, against(1, null))).toBe("idle");
    });
  });

  describe("asking how deep it is", () => {
    const underground = watching({ cond: "below_level", level: 0 });
    const onLevel = (z: number) => ctx({ self: { x: 0, y: 0, z } });

    it("holds below the level and not on or above it", () => {
      expect(ran(underground, onLevel(-1))).toBe("alert");
      expect(ran(underground, onLevel(0))).toBe("idle");
      expect(ran(underground, onLevel(2))).toBe("idle");
    });
  });
});

describe("casting a spell of its own", () => {
  const ctx = (overrides: Partial<BrainContext> = {}) =>
    brainContext({
      nearestOnTile: () => "player",
      thingStillThere: () => true,
      positionOf: () => ({ x: 2, y: 0, z: 0 }),
      walkTo: vi.fn((): WalkOrderState => "walking"),
      fleeFrom: (): WalkOrderState => "walking",
      cast: vi.fn((): "cast" | "casting" | "no" => "cast"),
      ...overrides,
    });

  const casting: BrainDef = {
    initial: "hunting",
    states: {
      hunting: {
        do: [
          { action: "cast", spell: 2, of: nearest("player") },
          { action: "step_toward", of: nearest("player") },
        ],
      },
    },
    transitions: [],
  };

  it("names the spell's position and whom it is aimed at", () => {
    const c = ctx();
    stepBrain(casting, initialMemory(casting), BRAIN_TICK_MS, c);
    expect(c.cast).toHaveBeenCalledWith(2, "player");
  });

  it("stops the list where it lands", () => {
    const c = ctx();
    stepBrain(casting, initialMemory(casting), BRAIN_TICK_MS, c);
    expect(c.walkTo).not.toHaveBeenCalled();
  });

  it("falls through to the next line when it is refused", () => {
    const c = ctx({ cast: vi.fn((): "cast" | "casting" | "no" => "no") });
    stepBrain(casting, initialMemory(casting), BRAIN_TICK_MS, c);
    expect(c.walkTo).toHaveBeenCalled();
  });

  it("holds the line while a bar is running", () => {
    const c = ctx({ cast: vi.fn((): "cast" | "casting" | "no" => "casting") });
    stepBrain(casting, initialMemory(casting), BRAIN_TICK_MS, c);
    expect(c.walkTo).not.toHaveBeenCalled();
  });

  it("casts at nobody rather than failing", () => {
    const c = ctx({ nearestOnTile: () => null });
    stepBrain(casting, initialMemory(casting), BRAIN_TICK_MS, c);
    expect(c.cast).toHaveBeenCalledWith(2, null);
  });
});

describe("a blow remembered for a while", () => {
  const HOLD_MS = 2000;
  const brain: BrainDef = {
    initial: "fighting",
    states: { fighting: { do: [{ action: "hold" }] }, leaving: { do: [{ action: "hold" }] } },
    transitions: [
      {
        from: "fighting",
        if: {
          combinator: "and",
          not: true,
          rules: [{ cond: "attacked", withinMs: HOLD_MS }],
        },
        to: "leaving",
      },
    ],
  };

  it("keeps a body in its fight until the blows have stopped for that long", () => {
    let blows: string[] = ["alice"];
    const ctx = brainContext({ hurtBy: () => blows });
    const memory = initialMemory(brain);

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx);
    blows = [];
    for (let elapsed = 0; elapsed < HOLD_MS; elapsed += BRAIN_TICK_MS) {
      stepBrain(brain, memory, BRAIN_TICK_MS, ctx);
    }
    expect(memory.state).toBe("fighting");

    stepBrain(brain, memory, BRAIN_TICK_MS, ctx);
    expect(memory.state).toBe("leaving");
  });

  it("leaves at once when nobody has hit it", () => {
    const memory = initialMemory(brain);
    stepBrain(brain, memory, BRAIN_TICK_MS, brainContext());
    expect(memory.state).toBe("leaving");
  });
});
