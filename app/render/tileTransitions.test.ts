import { describe, expect, it } from "vitest";
import { LEVEL_PX } from "../lib/geometry";
import {
  parseTileTransitions,
  type HeldTransition,
  type TileTransitionNote,
  type Transition,
} from "../lib/tileTransition";
import { DEFAULT_PARTICLES } from "../lib/particleVfx";
import { HEIGHT_PER_LEVEL, normalizeTileDef } from "../lib/types";
import {
  LIGHT_FADE_STEP_MS,
  MAX_LIVE_TRANSITIONS,
  NO_TRANSITION_UNIFORMS,
  admitTransitions,
  appendTransitionEmitters,
  burstScale,
  goingPlumeId,
  placementIdentity,
  fadingLightScale,
  isFinished,
  liveShown,
  pixelSnappedQuad,
  rebuildsWhenFormed,
  rejoinsBatch,
  resolveTransitionSlot,
  formerSlot,
  transitionAddress,
  transitionForNote,
  transitionPose,
  tossPose,
  TOSS_BOUNCE_LEVELS,
  TOSS_FIRST_LANDING,
  TOSS_MS,
  TOSS_STAGGER_MS,
  livePose,
  quadsTaken,
  TAKE_MS,
  tossTransition,
  transitionUniforms,
  type LiveTransition,
  type TransitionIntake,
} from "./tileTransitions";

const DURATION_MS = 700;

function sideOf(raw: unknown): Transition {
  const parsed = parseTileTransitions({ appear: raw });
  if (!parsed?.appear) throw new Error("fixture does not parse");
  return parsed.appear;
}

const sweep = sideOf({
  durationMs: DURATION_MS,
  dissolve: {
    pattern: "sweep",
    from: { x: -1, y: -1 },
    edgeColor: "#ffffff",
    edgeWidth: 0.2,
  },
});

const shrink = sideOf({ durationMs: DURATION_MS, scale: {} });

function note(id: string, side: TileTransitionNote["side"] = "appear"): TileTransitionNote {
  return { id, side, tileId: "flame", x: 1, y: 2, z: 0, stackIndex: 1 };
}

function heard(id: string, ageMs = 0): HeldTransition {
  return { note: note(id), ageMs };
}

function intake(overrides: Partial<TransitionIntake> = {}): TransitionIntake {
  return {
    clockMs: 10_000,
    live: 0,
    transitionOf: () => sweep,
    inWindow: () => true,
    ...overrides,
  };
}

describe("admitTransitions", () => {
  it("starts one as far in as it waited", () => {
    expect(admitTransitions([heard("a", 50)], intake())).toEqual([
      { note: note("a"), transition: sweep, startMs: 10_000 - 50 },
    ]);
  });

  it("drops one this client has nothing authored for", () => {
    expect(admitTransitions([heard("a")], intake({ transitionOf: () => undefined }))).toEqual([]);
  });

  it("drops one that has already had its whole duration", () => {
    expect(admitTransitions([heard("a", DURATION_MS)], intake())).toEqual([]);
  });

  it("drops one nobody could see", () => {
    expect(admitTransitions([heard("a")], intake({ inWindow: () => false }))).toEqual([]);
  });

  it("stops at the cap, counting what is already playing, oldest first", () => {
    const many = Array.from({ length: MAX_LIVE_TRANSITIONS }, (_, i) => heard(`t${i}`));
    const admitted = admitTransitions(many, intake({ live: 2 }));
    expect(admitted).toHaveLength(MAX_LIVE_TRANSITIONS - 2);
    expect(admitted[0]?.note.id).toBe("t0");
  });
});

describe("progress", () => {
  const live: LiveTransition = { note: note("a"), transition: sweep, startMs: 1000 };

  it("reads how much is showing off the renderer's own clock", () => {
    expect(liveShown(live, 1000)).toBe(0);
    expect(liveShown(live, 1000 + DURATION_MS / 2)).toBe(0.5);
    expect(liveShown(live, 1000 + DURATION_MS)).toBe(1);
  });

  it("is finished once its duration is up", () => {
    expect(isFinished(live, 1000 + DURATION_MS - 1)).toBe(false);
    expect(isFinished(live, 1000 + DURATION_MS)).toBe(true);
  });

  it("keys a placement by its cell and slot", () => {
    expect(transitionAddress(note("a"))).toBe("0:1,2#1");
  });
});

describe("fadingLightScale", () => {
  it("only ever changes on the shared grid, however each fade was timed", () => {
    const early: LiveTransition = {
      note: note("a", "disappear"),
      transition: shrink,
      startMs: 37,
    };
    const late: LiveTransition = {
      note: note("b", "disappear"),
      transition: shrink,
      startMs: 212,
    };

    const changedAt: number[] = [];
    let before = [fadingLightScale(early, 0), fadingLightScale(late, 0)];
    for (let clockMs = 1; clockMs <= 1500; clockMs++) {
      const now = [fadingLightScale(early, clockMs), fadingLightScale(late, clockMs)];
      if (now[0] !== before[0] || now[1] !== before[1]) changedAt.push(clockMs);
      before = now;
    }

    expect(changedAt.length).toBeGreaterThan(0);
    expect(changedAt.every((clockMs) => clockMs % LIGHT_FADE_STEP_MS === 0)).toBe(true);
  });

  it("is full before the fade's first grid line and gone after its last", () => {
    const live: LiveTransition = {
      note: note("a", "disappear"),
      transition: shrink,
      startMs: 100,
    };
    expect(fadingLightScale(live, 120)).toBe(1);
    expect(fadingLightScale(live, 100 + DURATION_MS + LIGHT_FADE_STEP_MS)).toBe(0);
  });
});

describe("transitionUniforms", () => {
  const sprite = { centreX: 100, centreY: 200, w: 16, h: 16 };

  it("starts a sweep a cell from the sprite's middle, and spans to its far corner", () => {
    const u = transitionUniforms({ note: note("a"), transition: sweep, startMs: 0 }, sprite);
    expect(u.uFxEnabled.value).toBe(1);
    expect(u.uFxOriginPx.value.x).toBe(92);
    expect(u.uFxOriginPx.value.y).toBe(192);
    expect(u.uFxSpanPx.value).toBeCloseTo(22.627417, 6);
    expect(u.uFxSweepAppear.value).toBe(1);
  });

  it("sweeps the other way round for a tile that is going", () => {
    const u = transitionUniforms(
      { note: note("a", "disappear"), transition: sweep, startMs: 0 },
      sprite,
    );
    expect(u.uFxSweepAppear.value).toBe(0);
  });

  it("hands the edge colour over in linear light", () => {
    const u = transitionUniforms({ note: note("a"), transition: sweep, startMs: 0 }, sprite);
    expect(u.uFxEdgeColor.value.toArray()).toEqual([1, 1, 1]);
  });

  it("dissolves nothing for a transition that only scales", () => {
    const u = transitionUniforms({ note: note("a"), transition: shrink, startMs: 0 }, sprite);
    expect(u.uFxEnabled.value).toBe(1);
    expect(u.uFxPattern.value).toBe(0);
  });

  it("leaves every other material on the skipped branch", () => {
    expect(NO_TRANSITION_UNIFORMS.uFxEnabled.value).toBe(0);
  });
});

describe("resolveTransitionSlot", () => {
  const placed = (...ids: string[]) => ids.map((tileId) => ({ tileId }));

  it("trusts the slot while the tile it names is still there", () => {
    expect(
      resolveTransitionSlot(placed("grass", "flame"), { tileId: "flame", stackIndex: 1 }),
    ).toBe(1);
  });

  it("takes the cell's only copy when something shifted it", () => {
    expect(
      resolveTransitionSlot(placed("grass", "berry", "flame"), {
        tileId: "flame",
        stackIndex: 1,
      }),
    ).toBe(2);
  });

  it("cannot say which of two copies was meant", () => {
    expect(
      resolveTransitionSlot(placed("grass", "flame", "flame"), {
        tileId: "flame",
        stackIndex: 0,
      }),
    ).toBeUndefined();
  });

  it("finds nothing where the tile is not", () => {
    expect(
      resolveTransitionSlot(placed("grass"), { tileId: "flame", stackIndex: 1 }),
    ).toBeUndefined();
  });
});

describe("formerSlot", () => {
  const placed = (...ids: string[]) => ids.map((tileId) => ({ tileId }));
  const hit = (struckBy?: string): TileTransitionNote => ({
    id: "t1",
    side: "appear",
    tileId: "rat",
    x: 1,
    y: 2,
    z: 0,
    stackIndex: 1,
    ...(struckBy ? { struckBy } : {}),
  });

  it("finds a killed body where the old board still holds it", () => {
    expect(formerSlot(hit("arrow"), placed("grass", "rat"))).toBe(1);
  });

  it("leaves an appear that is not a hit to be dropped as before", () => {
    expect(formerSlot(hit(), placed("grass", "rat"))).toBeUndefined();
  });

  it("has nowhere to play when the old board has no such body either", () => {
    expect(formerSlot(hit("arrow"), placed("grass"))).toBeUndefined();
  });

  it("finds a resource its last pull took away", () => {
    const spent: TileTransitionNote = { ...hit(), tileId: "crystal", pulled: true };

    expect(formerSlot(spent, placed("grass", "crystal"))).toBe(1);
  });
});

describe("transitionForNote", () => {
  const chip = sideOf({ durationMs: 200, scale: {} });
  const crystal = normalizeTileDef({
    id: "crystal",
    name: "Crystal",
    height: 4,
    type: "simple",
    kind: "prop",
    attributes: {},
    sprite: { frames: [] },
    transitions: { appear: sweep },
    interactions: {
      extract: {
        durability: 2,
        tileId: "",
        durationMs: 1_000,
        slots: [{ tileId: "shard", chance: 100 }],
        pulled: chip,
      },
    },
  });
  const arrived: TileTransitionNote = { ...note("t1"), tileId: "crystal" };

  it("plays a pull's effect off the extract, and the tile's own appear otherwise", () => {
    expect(transitionForNote({ ...arrived, pulled: true }, { crystal })).toEqual(chip);
    expect(transitionForNote(arrived, { crystal })).toEqual(sweep);
  });

  it("plays a caster's spell effect off the note, whatever the tile would play on appearing", () => {
    const glow = sideOf({ durationMs: 600, scale: {} });
    expect(transitionForNote({ ...arrived, casterEffect: glow }, { crystal })).toEqual(glow);
  });

  it("tosses a dropped thing, whatever the tile would play on appearing", () => {
    const tossed = { ...arrived, tossedFrom: { x: 0, y: 0, elev: 2, order: 2 } };
    expect(transitionForNote(tossed, { crystal })).toEqual({
      durationMs: TOSS_MS + 2 * TOSS_STAGGER_MS,
    });
  });

  it("plays whichever outcome a craft came to, off the craft block", () => {
    const rise = sideOf({ durationMs: 900, scale: {} });
    const spit = sideOf({ durationMs: 300, scale: {} });
    const forge = normalizeTileDef({
      id: "forge",
      name: "Forge",
      height: 3,
      type: "simple",
      kind: "prop",
      attributes: {},
      sprite: { frames: [] },
      transitions: { appear: sweep },
      interactions: {
        craft: {
          recipes: [
            {
              name: "Ember",
              inputs: [{ tileId: "cinder", count: 2 }],
              output: { kind: "all", items: [{ tileId: "ember", chance: 75 }] },
            },
          ],
          succeeded: rise,
          failed: spit,
        },
      },
    });
    const at: TileTransitionNote = { ...note("t2"), tileId: "forge" };

    expect(transitionForNote({ ...at, crafted: "succeeded" }, { forge })).toEqual(rise);
    expect(transitionForNote({ ...at, crafted: "failed" }, { forge })).toEqual(spit);
    expect(transitionForNote(at, { forge })).toEqual(sweep);
  });
});

describe("burstScale", () => {
  const cyclops = normalizeTileDef({
    id: "cyclops",
    name: "Cyclops",
    height: 4,
    type: "simple",
    kind: "battler",
    attributes: {},
    anchor: { tilesetId: "animals", x: 0, y: 0 },
    sprite: {
      frames: [
        { sprite: { rect: { x: 0, y: 0, w: 4, h: 4 }, base: { x: 3, y: 3 } }, durationMs: 120 },
      ],
    },
  });
  const own: TileTransitionNote = { ...note("t1"), tileId: "cyclops" };

  it("draws a hit to the size of the body it struck, and the tile's own bursts as authored", () => {
    expect(burstScale({ ...own, struckBy: "verdant-light" }, { cyclops })).toBe(2);
    expect(burstScale(own, { cyclops })).toBe(1);
    expect(burstScale({ ...own, pulled: true }, { cyclops })).toBe(1);
  });

  it("draws a caster's spell effect to the size of whoever cast it", () => {
    const glow = { durationMs: 600, scale: {} };
    expect(burstScale({ ...own, casterEffect: glow }, { cyclops })).toBe(2);
  });
});

describe("transitionPose", () => {
  const dropping = sideOf({ durationMs: DURATION_MS, drop: { levels: 2 } });

  it("leaves a sprite whole and in place when it neither scales nor drops", () => {
    expect(transitionPose(sweep, 0)).toEqual({ scale: 1, dropLevels: 0 });
  });

  it("grows a scaling sprite from nothing", () => {
    expect(transitionPose(shrink, 0).scale).toBe(0);
    expect(transitionPose(shrink, 0.5).scale).toBe(0.5);
    expect(transitionPose(shrink, 1).scale).toBe(1);
  });

  it("lands a dropping sprite from its authored height", () => {
    expect(transitionPose(dropping, 0).dropLevels).toBe(2);
    expect(transitionPose(dropping, 0.5).dropLevels).toBe(1);
    expect(transitionPose(dropping, 1).dropLevels).toBe(0);
  });
});

describe("pixelSnappedQuad", () => {
  const quad = { centreX: 100, centreY: 200, pivotX: 104, pivotY: 204, w: 16, h: 16 };

  it("leaves a whole quad exactly where it was", () => {
    expect(pixelSnappedQuad(quad, { scale: 1, dropLevels: 0 }, "isometric")).toEqual({
      scaleX: 1,
      scaleY: 1,
      x: 100,
      y: 200,
      dropLevels: 0,
      travelPx: { x: 0, y: 0 },
    });
  });

  it("keeps every edge on a whole world pixel at any scale", () => {
    for (const scale of [0.1, 0.33, 0.5, 0.77, 0.9]) {
      const at = pixelSnappedQuad(quad, { scale, dropLevels: 0.4 }, "isometric");
      const w = quad.w * at.scaleX;
      const h = quad.h * at.scaleY;
      expect(Number.isInteger(w) && Number.isInteger(h)).toBe(true);
      expect(Number.isInteger(at.x - w / 2)).toBe(true);
      expect(Number.isInteger(at.y - h / 2)).toBe(true);
    }
  });

  it("shrinks towards the middle of the base cell, not the sprite's", () => {
    const tiny = pixelSnappedQuad(quad, { scale: 0.125, dropLevels: 0 }, "isometric");
    expect(Math.abs(tiny.x - quad.pivotX)).toBeLessThanOrEqual(1);
    expect(Math.abs(tiny.y - quad.pivotY)).toBeLessThanOrEqual(1);
  });
});

describe("pixelSnappedQuad's drop", () => {
  const quad = { centreX: 100, centreY: 200, pivotX: 100, pivotY: 200, w: 8, h: 8 };

  it("lifts by whole pixels and reports the storeys actually drawn", () => {
    for (const levels of [0.1, 0.33, 1, 1.7]) {
      const at = pixelSnappedQuad(quad, { scale: 1, dropLevels: levels }, "isometric");
      const liftPx = quad.centreX - at.x;
      expect(Number.isInteger(liftPx)).toBe(true);
      expect(at.dropLevels * LEVEL_PX.isometric).toBeCloseTo(liftPx, 9);
    }
  });
});

describe("tossPose", () => {
  const landing = { x: 5, y: 5 };
  const RELEASE_ELEV = 2;
  const RELEASE_LEVELS = RELEASE_ELEV / HEIGHT_PER_LEVEL;

  it("starts at the release height over the cell it was tossed from", () => {
    expect(tossPose(landing, { x: 3, y: 6, elev: RELEASE_ELEV }, 0)).toEqual({
      scale: 1,
      dropLevels: RELEASE_LEVELS,
      travel: { x: -2, y: 1 },
    });
  });

  it("rests exactly where it landed", () => {
    const rest = tossPose(landing, { x: 3, y: 6, elev: RELEASE_ELEV }, 1);
    expect(rest.dropLevels).toBe(0);
    expect(Math.abs(rest.travel?.x ?? NaN)).toBe(0);
    expect(Math.abs(rest.travel?.y ?? NaN)).toBe(0);
  });

  it("rises above its release height on the way, even straight up and down", () => {
    const hop = tossPose(landing, { ...landing, elev: RELEASE_ELEV }, TOSS_FIRST_LANDING / 2);
    expect(hop.travel).toEqual({ x: 0, y: 0 });
    expect(hop.dropLevels).toBeGreaterThan(RELEASE_LEVELS);
  });

  it("touches the floor short of its cell, then bounces the rest of the way", () => {
    const from = { x: 3, y: 5, elev: RELEASE_ELEV };
    const touch = tossPose(landing, from, TOSS_FIRST_LANDING);
    expect(touch.dropLevels).toBe(0);
    expect(touch.travel!.x).toBeLessThan(0);

    const bounce = tossPose(landing, from, (TOSS_FIRST_LANDING + 1) / 2);
    expect(bounce.dropLevels).toBeCloseTo(TOSS_BOUNCE_LEVELS, 9);
    expect(bounce.travel!.x).toBeGreaterThan(touch.travel!.x);
    expect(bounce.travel!.x).toBeLessThan(0);
  });
});

describe("livePose for a staggered toss", () => {
  function third(): LiveTransition {
    const tossedFrom = { x: 3, y: 5, elev: 2, order: 2 };
    return {
      note: { ...note("t3"), x: 5, y: 5, tossedFrom },
      transition: tossTransition(tossedFrom.order),
      startMs: 0,
    };
  }
  const at = (live: LiveTransition, elapsedMs: number) =>
    livePose(live, elapsedMs / live.transition.durationMs);

  it("keeps a later thing out of sight until its turn", () => {
    expect(at(third(), 2 * TOSS_STAGGER_MS - 1).scale).toBe(0);
  });

  it("then gives it the whole toss, from the start", () => {
    const live = third();
    const from = live.note.tossedFrom!;
    expect(at(live, 2 * TOSS_STAGGER_MS)).toEqual(tossPose(live.note, from, 0));
    expect(at(live, live.transition.durationMs)).toEqual(tossPose(live.note, from, 1));
  });
});

describe("livePose for a thing taken off the floor", () => {
  const TAKER_ELEV = 2;
  const taken: LiveTransition = {
    note: { ...note("t", "disappear"), x: 5, y: 5, takenBy: { x: 3, y: 6, elev: TAKER_ELEV } },
    transition: { durationMs: TAKE_MS },
    startMs: 0,
  };
  const at = (elapsedMs: number) => livePose(taken, liveShown(taken, elapsedMs));

  it("plays for TAKE_MS whatever the tile would play on disappearing", () => {
    expect(transitionForNote(taken.note, {})).toEqual({ durationMs: TAKE_MS });
  });

  it("starts where it lay, whole", () => {
    const start = at(0);
    expect(start).toMatchObject({ scale: 1, dropLevels: 0 });
    expect(Math.abs(start.travel?.x ?? NaN)).toBe(0);
    expect(Math.abs(start.travel?.y ?? NaN)).toBe(0);
  });

  it("ends gone, halfway up the taker in their cell", () => {
    expect(at(TAKE_MS)).toEqual({
      scale: 0,
      dropLevels: TAKER_ELEV / HEIGHT_PER_LEVEL,
      travel: { x: -2, y: 1 },
    });
  });

  it("rises above the straight line on the way", () => {
    const halfway = at(TAKE_MS / 2);
    expect(halfway.dropLevels).toBeGreaterThan(TAKER_ELEV / HEIGHT_PER_LEVEL / 2);
    expect(halfway.scale).toBe(1);
  });
});

describe("quadsTaken", () => {
  const pile = ["a", "b", "c"];

  it("flies the whole pile when nothing is left", () => {
    expect(quadsTaken(pile, 0)).toEqual(pile);
  });

  it("flies only the quads past what is left lying there", () => {
    expect(quadsTaken(pile, 2)).toEqual(["c"]);
  });

  it("flies the last quad when the pile draws fewer quads than it holds", () => {
    expect(quadsTaken(pile, 5)).toEqual(["c"]);
  });
});

describe("pixelSnappedQuad's travel", () => {
  const quad = { centreX: 100, centreY: 200, pivotX: 100, pivotY: 200, w: 8, h: 8 };

  it("moves the quad by whole pixels and reports how far it drew it", () => {
    const at = pixelSnappedQuad(
      quad,
      { scale: 1, dropLevels: 0, travel: { x: -1.3, y: 0.6 } },
      "isometric",
    );
    expect(at.travelPx).toEqual({ x: -10, y: 5 });
    expect(at.x - quad.centreX).toBe(at.travelPx.x);
    expect(at.y - quad.centreY).toBe(at.travelPx.y);
  });
});

describe("appendTransitionEmitters", () => {
  const spec = (id: string) => ({
    id,
    config: DEFAULT_PARTICLES,
    cx: 1.5,
    cy: 2.5,
    footElev: 0,
    z: 0,
    box: { eastPx: 16, southPx: 24, foot: 0, top: 4 },
    stackBias: 0,
    taper: 1,
    scale: 1,
  });
  const at = (side: TileTransitionNote["side"], startMs: number): LiveTransition => ({
    note: note("t1", side),
    transition: shrink,
    startMs,
  });

  it("thins a forming tile's own plume in with it, without touching the chunk's spec", () => {
    for (const [clockMs, shown] of [
      [0, 0],
      [DURATION_MS / 2, 0.5],
      [DURATION_MS, 1],
    ] as const) {
      const own = spec("plume:0:1,2#1");
      const out = [own];
      appendTransitionEmitters(
        out,
        [{ live: at("appear", 0), plumeId: own.id, plume: null, burst: null }],
        clockMs,
      );
      expect(out[0]?.taper).toBe(shown);
      expect(own.taper).toBe(1);
    }
  });

  it("carries a dissolving tile's plume on under an id of its own, winding down", () => {
    for (const [clockMs, shown] of [
      [0, 1],
      [DURATION_MS / 2, 0.5],
      [DURATION_MS, 0],
    ] as const) {
      const out: ReturnType<typeof spec>[] = [spec("plume:0:1,2#1")];
      appendTransitionEmitters(
        out,
        [{ live: at("disappear", 0), plumeId: null, plume: spec("plume:0:1,2#1"), burst: null }],
        clockMs,
      );
      expect(out).toHaveLength(2);
      expect(out[1]?.id).toBe(goingPlumeId("plume:0:1,2#1", "t1"));
      expect(out[1]?.taper).toBe(shown);
      expect(out[0]?.taper).toBe(1);
    }
  });

  it("runs a burst until its transition is finished", () => {
    const burst = spec("transition:t1");
    const running = [{ live: at("appear", 0), plumeId: null, plume: null, burst }];
    const during: ReturnType<typeof spec>[] = [];
    appendTransitionEmitters(during, running, DURATION_MS - 1);
    expect(during).toEqual([burst]);
    const after: ReturnType<typeof spec>[] = [];
    appendTransitionEmitters(after, running, DURATION_MS);
    expect(after).toEqual([]);
  });
});

describe("placementIdentity", () => {
  it("names a placement by its driver, then by its item id", () => {
    expect(placementIdentity({ owner: "bob" })).toBe("owner:bob");
    expect(placementIdentity({ itemId: "itm_1" })).toBe("item:itm_1");
    expect(placementIdentity({ owner: "bob", itemId: "itm_1" })).toBe("owner:bob");
  });

  it("has nothing to say about an anonymous tile, which is found by its cell", () => {
    expect(placementIdentity({})).toBeUndefined();
  });
});

describe("rebuildsWhenFormed", () => {
  it("builds a tossed pile again, so it is drawn spread once it lands", () => {
    expect(rebuildsWhenFormed({ copy: false, moves: true, heldAsOne: true })).toBe(true);
  });

  it("leaves a mover that formed as a single item its own mesh", () => {
    expect(rebuildsWhenFormed({ copy: false, moves: true, heldAsOne: false })).toBe(false);
  });

  it("builds a still tile's chunk whether or not it is a pile", () => {
    expect(rebuildsWhenFormed({ copy: false, moves: false, heldAsOne: false })).toBe(true);
    expect(rebuildsWhenFormed({ copy: false, moves: false, heldAsOne: true })).toBe(true);
  });

  it("has nothing to build for a copy of a tile the map has dropped", () => {
    expect(rebuildsWhenFormed({ copy: true, moves: true, heldAsOne: true })).toBe(false);
  });
});

describe("rejoinsBatch", () => {
  it("hands a still tile back to its chunk when its appear is over", () => {
    expect(rejoinsBatch({ copy: false, moves: false })).toBe(true);
  });

  it("leaves a mover its own mesh, which it keeps for good", () => {
    expect(rejoinsBatch({ copy: false, moves: true })).toBe(false);
  });

  it("has no batch to offer a copy of a tile the map has dropped", () => {
    expect(rejoinsBatch({ copy: true, moves: false })).toBe(false);
    expect(rejoinsBatch({ copy: true, moves: true })).toBe(false);
  });
});

describe("transitionUniforms", () => {
  it("sweeps the part of a quad that is drawn in, not the empty rest of it", () => {
    const live: LiveTransition = { note: note("a"), transition: sweep, startMs: 0 };
    const drawnIn = { centreX: 40, centreY: 52, w: 16, h: 16 };
    const small = transitionUniforms(live, drawnIn);
    const large = transitionUniforms(live, { centreX: 40, centreY: 40, w: 80, h: 80, drawnIn });

    expect(large.uFxOriginPx.value).toEqual(small.uFxOriginPx.value);
    expect(large.uFxSpanPx.value).toBe(small.uFxSpanPx.value);
  });
});
