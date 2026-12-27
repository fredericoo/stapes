import { E, N, S, W } from "../../../app/lib/autotile";
import type { Vec3 } from "../../limb-caster";
import type { Material, PropModel } from "../../prop-model";
import { layStone, LIMEWASH, type Masonry, RUBBLE, stoneBlock } from "./masonry";
import {
  BARE,
  HALF,
  LEVEL,
  model,
  onSides,
  paintSouth,
  perSlice,
  SEEN_SIDES,
  SIDES,
} from "./shared";

const EDGES = N | E | S | W;
const DARK: Material = [0, 0, 0];

/** Half of a block, cut from corner to corner. Facing south it has lost its south-west half. */
function corner(masonry: Masonry): PropModel {
  const m = model();
  m.prism(
    [
      [-HALF, -HALF, 0],
      [HALF, -HALF, 0],
      [HALF, HALF, 0],
    ],
    [0, 0, LEVEL],
    masonry.stone,
    BARE,
  );
  onSides(
    m,
    SIDES.filter(({ bit }) => bit === N || bit === E),
    () => layStone(m, masonry),
  );
  m.group({ turn: 45 }, () =>
    layStone(m, masonry, { span: [-HALF * Math.SQRT2, HALF * Math.SQRT2], out: 0 }),
  );
  return m;
}

function slit(masonry: Masonry): PropModel {
  const m = stoneBlock(masonry);
  onSides(m, SEEN_SIDES, () => {
    paintSouth(m, [-1, 1], [1, 2], [28, 27, 25], HALF + 0.1);
    paintSouth(m, [-0.5, 2], [0.5, 6.5], DARK, HALF + 0.1);
  });
  return m;
}

const DOOR_HALF = 2.5;
/** The underside of the door's arch, as how far from the middle each step of it reaches and how high it is. */
const DOOR_ARCH = [
  [DOOR_HALF, 5],
  [2, 6],
  [1, 6.5],
] as const;

/** A block with a round-headed passage through it from north to south. */
function doorway(masonry: Masonry): PropModel {
  const m = model();
  for (const side of [-1, 1]) {
    m.box([side * DOOR_HALF, -HALF, 0], [side * HALF, HALF, LEVEL], masonry.stone, BARE);
    DOOR_ARCH.forEach(([out, z], i) => {
      const inner = DOOR_ARCH[i + 1]?.[0] ?? 0;
      m.box([side * inner, -HALF, z], [side * out, HALF, LEVEL], masonry.stone, BARE);
    });
  }
  onSides(m, SIDES, ({ bit }) => {
    if (bit === E || bit === W) {
      layStone(m, masonry);
      return;
    }
    for (const side of [-1, 1]) {
      for (const z of [0, 3]) paintSouth(m, [side * 4, z], [side * 2.5, z + 1], masonry.mortar);
      paintSouth(m, [side * 2.5, 5], [side * 3.5, 6], masonry.odd);
      paintSouth(m, [side * 1, 6.5], [side * 2.5, 7.5], masonry.odd);
    }
    paintSouth(m, [-0.5, 6.5], [0.5, 8], masonry.mortar);
  });
  return m;
}

const PIER = 1.2;
const ARM = 1;

/** Draws towards each neighbour as if it were the south one: y runs from the middle of the cell to its edge. */
function onArms(m: PropModel, neighbours: number, draw: () => void) {
  onSides(
    m,
    SIDES.filter(({ bit }) => neighbours & bit),
    draw,
  );
}

const ARCH = [
  [PIER, 4],
  [1.7, 5],
  [2.4, 6],
] as const;

/** A pier with half an arch to each neighbour, whose crown is on the edge the two cells share. */
function arcade(neighbours: number): PropModel {
  const { stone, odd, mortar } = RUBBLE;
  const m = model();
  m.box([-PIER, -PIER, 0], [PIER, PIER, LEVEL], stone, BARE);
  m.box([-1.7, -1.7, 0], [1.7, 1.7, 1], odd, BARE);
  m.box([-1.5, -1.5, 3], [1.5, 1.5, 4], odd, BARE);
  onArms(m, neighbours, () => {
    ARCH.forEach(([from, z], i) => {
      m.box([-ARM, from, z], [ARM, ARCH[i + 1]?.[0] ?? HALF, 7], i === 1 ? odd : stone, BARE);
    });
    m.box([-ARM, PIER, 6.4], [ARM, HALF, 7], mortar, BARE);
    m.box([-PIER, PIER, 7], [PIER, HALF, LEVEL], odd, BARE);
  });
  return m;
}

const PARAPET_TOP = 4;
const CRENEL_TOP = 2.5;
const MERLON = 1.6;

/** A merlon in the middle of the cell, and a lower wall from it to each neighbour. */
function parapet(neighbours: number): PropModel {
  const { stone, odd, mortar } = RUBBLE;
  const m = model();
  m.box([-PIER, -PIER, 0], [PIER, PIER, PARAPET_TOP], odd, BARE);
  onArms(m, neighbours, () => {
    m.box([-ARM, PIER, 0], [ARM, MERLON, PARAPET_TOP], odd, BARE);
    m.box([-ARM, MERLON, 0], [ARM, HALF, CRENEL_TOP], stone, BARE);
    m.box([-ARM - 0.1, PIER, 0], [ARM + 0.1, HALF, 0.8], mortar, BARE);
  });
  return m;
}

const LEDGE_HALF = 1.4;
const LEDGE_TOP = 2;

function ledge(neighbours: number): PropModel {
  const m = model();
  m.box([-LEDGE_HALF, -LEDGE_HALF, 0], [LEDGE_HALF, LEDGE_HALF, LEDGE_TOP], LIMEWASH.stone, BARE);
  onArms(m, neighbours, () => {
    m.box([-LEDGE_HALF, LEDGE_HALF, 0], [LEDGE_HALF, HALF, LEDGE_TOP], LIMEWASH.stone, BARE);
    m.box([-LEDGE_HALF - 0.1, 3.2, 0], [LEDGE_HALF + 0.1, HALF, 1.4], LIMEWASH.mortar, BARE);
  });
  return m;
}

/** A column between a wide foot and a slab. The top never changes, because things are set on it. */
function pedestal(rim: Material): PropModel {
  const m = model();
  m.box([-3, -3, 0], [3, 3, 1.2], [22, 8, 4]);
  m.box([-1.4, -1.4, 1.2], [1.4, 1.4, 4.4], [25, 22, 4]);
  m.box([-1.6, -1.6, 2.4], [1.6, 1.6, 3.4], rim);
  m.box([-2.4, -2.4, 4.4], [2.4, 2.4, 6], [27, 28, 22]);
  return m;
}

const EAVE_RADIUS = 13;
const EAVE_TOP = 1.5;
const CONE_RADIUS = 12;
const APEX = 11;
const COURSES = 5;

/** A cone of slate courses, each a little wider at its foot than the one above, on a stone eave. */
function roof(): PropModel {
  const m = model();
  const slate: Material = [22, 8, 2];
  m.cone([0, 0, 0], EAVE_RADIUS - 0.8, [0, 0, EAVE_TOP], EAVE_RADIUS, [25, 22, 8]);
  const lift = (APEX - EAVE_TOP) / COURSES;
  for (let i = 0; i < COURSES; i++) {
    const foot = EAVE_TOP + i * lift;
    const at = (course: number) => CONE_RADIUS * (1 - course / COURSES);
    m.cone([0, 0, foot], at(i) + 0.3, [0, 0, foot + 0.5], at(i), [8, 4, 2], BARE);
    m.cone([0, 0, foot + 0.5], at(i), [0, 0, foot + lift], at(i + 1) + 0.3, slate, BARE);
  }
  m.cone([0, 0, APEX - 1], 0.7, [0, 0, 13], 0.5, [25, 22, 8]);
  m.ball([0, 0, 13.4], 1.6, [25, 22, 8, 28]);
  return m;
}

/** The stone and its rune at each strength of the beat. */
const HEARTS = {
  rest: { stone: [9, 3, 2, 10], rune: 10, swell: 0 },
  swell: { stone: [10, 9, 3, 14], rune: 14, swell: 0.15 },
  beat: { stone: [14, 10, 9, 28], rune: 28, swell: 0.3 },
} as const satisfies Record<string, { stone: Material; rune: number; swell: number }>;

type Beat = keyof typeof HEARTS;

/** Two beats and a rest, in steps that add up to the length of the tile's light. */
const HEARTBEAT: readonly Beat[] = [
  "beat",
  "swell",
  "beat",
  "swell",
  "swell",
  ...Array<Beat>(7).fill("rest"),
];
const HEARTBEAT_MS = 1340;

const RUNE: readonly (readonly [number, number])[] = [
  [0, 13],
  [0, 12],
  [-1, 11],
  [0, 11],
  [1, 11],
  [0, 10],
  [1, 9.4],
  [0, 9],
];

/**
 * Every pose has the same parts, so the hearts of the other beats
 * are kept, too small to see, inside the plinth.
 */
function wyrd(): PropModel {
  const m = model();
  m.box([-2.1, -2.1, 0], [2.1, 2.1, 3.2], [25, 22, 8]);
  m.box([-2.7, -2.7, 3.2], [2.7, 2.7, 4], [27, 25, 22]);
  return m.animate(HEARTBEAT.length, HEARTBEAT_MS / HEARTBEAT.length, (heart, pose) => {
    for (const [beat, { stone, rune, swell }] of Object.entries(HEARTS)) {
      const shown = beat === HEARTBEAT[pose];
      const size = shown ? 1 : 0.05;
      const middle = shown ? 8.4 : 2;
      const at = (x: number, y: number, z: number): Vec3 => [x * size, y * size, middle + z * size];
      heart.group({ turn: -45 }, () => {
        for (const side of [-1, 1]) {
          heart.ball(at(side * 1.5, 0, 2), (2.3 + swell) * size, stone);
          heart.cone(at(side * 0.9, 0, 1.4), 2.8 * size, at(0, 0, -4.4), 0.6 * size, stone);
        }
        for (const [x, z] of RUNE) heart.pixel(at(x, 3.2, z - 8.4), rune, [0, 1, 0]);
      });
    }
  });
}

const FINISHES = { "lighthouse-wall": RUBBLE, "lighthouse-wall-limewashed": LIMEWASH };

export const LIGHTHOUSE: Record<string, PropModel> = {
  ...Object.fromEntries(
    Object.entries(FINISHES).flatMap(([id, masonry]) => [
      [id, stoneBlock(masonry)],
      [`${id}-corner`, corner(masonry)],
      [`${id}-slit`, slit(masonry)],
      [`${id}-doorway`, doorway(masonry)],
    ]),
  ),
  ...perSlice("lighthouse-arcade", (mask) => arcade(mask & EDGES)),
  ...perSlice("lighthouse-parapet", (mask) => parapet(mask & EDGES)),
  ...perSlice("lighthouse-ledge", (mask) => ledge(mask & EDGES)),
  "lighthouse-pedestal": pedestal([4, 4, 2]),
  "lighthouse-pedestal-pressed": pedestal([30, 30, 24]),
  "lighthouse-roof": roof(),
  wyrd: wyrd(),
};
