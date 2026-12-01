import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Pose, Sheet, Tube } from "./quadruped-caster";

type Part = "jelly" | "rim" | "core" | "tip" | "stem" | "leaf";
type Element = "water" | "fire" | "nature";

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

/**
 * The body at each frame: resting, settling a little lower, squashed to push
 * off, stretched tall in the air, and landing wide. `raise` is in whole
 * pixels so the hop does not redraw the body between frames.
 */
const SHAPES = [
  { wide: 4.0, tall: 2.0, lean: 0, raise: 0, float: 0 },
  { wide: 4.2, tall: 1.8, lean: 0, raise: 0, float: -0.2 },
  { wide: 4.5, tall: 1.5, lean: 0.3, raise: 0, float: -0.3 },
  { wide: 3.6, tall: 2.5, lean: 0.5, raise: 2, float: -0.6 },
  { wide: 4.4, tall: 1.7, lean: 0.2, raise: 0, float: 0.2 },
];
const REST = 0;
const SETTLE = 1;
const SQUASH = 2;
const AIR = 3;
const LAND = 4;

/** How high the body's middle sits, as a share of its height: the rest of it is under the ground and cut flat. */
const SITS = 0.72;
/** Below this height, the jelly is thin enough at the edge to show lighter. */
const RIM_UP = 0.7;

function shapeOf(pose: Pose) {
  return SHAPES[Math.round((pose.phase ?? 0) * SHAPES.length) % SHAPES.length]!;
}

/**
 * The jelly, and the ball floating in it, which lags the body: it sinks as
 * the body leaves the ground and bobs up as it lands.
 */
function body(pose: Pose, cored: boolean): Ellipsoid<Part> {
  const { wide, tall, lean, float } = shapeOf(pose);
  return {
    part: "jelly",
    at: [lean, 0, tall * SITS],
    radii: [wide, wide * 0.95, tall],
    marking: (_along, _across, up) => (up < RIM_UP ? "rim" : null),
    core: cored ? { at: [lean * 0.5, 0, tall * SITS + float], r: CORE_R, part: "core" } : undefined,
  };
}

const CORE_R = 1.5;

function crown(pose: Pose): number {
  const { tall } = shapeOf(pose);
  return tall * (1 + SITS);
}

/** A drop drawn up off the crown and curling back, as water does when it is pulled. */
function waterTip(pose: Pose): Ellipsoid<Part>[] {
  const top = crown(pose);
  const { lean } = shapeOf(pose);
  return [
    { part: "jelly", at: [lean - 0.6, 0, top - 0.2], radii: [1.4, 1.4, 1.2] },
    { part: "tip", at: [lean - 1.3, 0, top + 0.9], radii: [0.7, 0.7, 0.9] },
  ];
}

/** Three tongues of flame off the crown, a different one tallest at each frame. */
const FLAME_HEIGHTS = [
  [1.4, 0.8, 1.0],
  [0.9, 1.5, 0.7],
  [1.1, 0.9, 1.6],
  [1.6, 1.2, 0.8],
  [0.8, 1.0, 1.4],
];
function fireTip(pose: Pose): Ellipsoid<Part>[] {
  const top = crown(pose);
  const { lean } = shapeOf(pose);
  const heights = FLAME_HEIGHTS[Math.round((pose.phase ?? 0) * SHAPES.length) % SHAPES.length]!;
  return heights.map((height, i) => ({
    part: "tip",
    at: [lean - 0.4 - 0.3 * i, (i - 1) * 1.1, top - 0.6 + height / 2],
    radii: [0.7, 0.7, height + 0.4],
  }));
}

/** A sprout off the crown: a short stem and two leaves held out either side. */
function sprout(pose: Pose): { stem: Tube<Part>; leaves: Sheet<Part>[] } {
  const top = crown(pose);
  const { lean } = shapeOf(pose);
  const base: Vec3 = [lean - 0.3, 0, top - 0.5];
  const tip: Vec3 = [lean - 0.6, 0, top + 1.3];
  const leaf = (side: number): Sheet<Part> => ({
    points: [
      tip,
      [tip[0] + 0.6, side * 1.4, tip[2] + 0.6],
      [tip[0], side * 2.4, tip[2] + 0.3],
      [tip[0] - 0.6, side * 1.3, tip[2] - 0.1],
    ],
    r: 0.3,
    part: "leaf",
    group: `leaf ${side}`,
  });
  return {
    stem: {
      points: [
        { at: base, r: 0.4 },
        { at: tip, r: 0.3 },
      ],
      part: () => "stem",
      group: () => "stem",
    },
    leaves: [leaf(1), leaf(-1)],
  };
}

/** Each part's colours: lit, mid, dark, and the shine. */
const RAMPS: Record<Element, Record<Part, [number, number, number, number]>> = {
  water: {
    jelly: [24, 31, 32, 28],
    rim: [30, 24, 31, 28],
    core: [30, 24, 24, 28],
    tip: [24, 31, 32, 29],
    stem: [0, 0, 0, 0],
    leaf: [0, 0, 0, 0],
  },
  fire: {
    jelly: [12, 10, 9, 28],
    rim: [17, 12, 10, 28],
    core: [21, 19, 19, 28],
    tip: [19, 17, 12, 21],
    stem: [0, 0, 0, 0],
    leaf: [0, 0, 0, 0],
  },
  nature: {
    jelly: [20, 16, 6, 28],
    rim: [21, 20, 16, 28],
    core: [6, 6, 5, 16],
    tip: [20, 16, 6, 29],
    stem: [11, 3, 2, 11],
    leaf: [21, 21, 20, 21],
  },
};

const STEP_MS = 120;

function slime(element: Element, id: string, name: string, small: boolean): Beast<Part> {
  const size = small ? SMALL : LARGE;
  const ramp = RAMPS[element];
  return {
    id,
    name,
    size,
    topPx: 16,
    trunk: (pose) => [
      body(pose, !small),
      ...(element === "water" ? waterTip(pose) : element === "fire" ? fireTip(pose) : []),
    ],
    tubes: element === "nature" ? (pose) => [sprout(pose).stem] : undefined,
    sheets: element === "nature" ? (pose) => sprout(pose).leaves : undefined,
    ...NO_LEGS,
    fur: "jelly",
    footPart: "jelly",
    shade: (part, band) => ramp[part][band]!,
    gloss: 0.96,
    marks: [],
    stepMs: STEP_MS,
    poses: SHAPES.map((shape, i) => ({
      swing: [0, 0, 0, 0],
      dropPx: -shape.raise,
      lifts: false,
      phase: i / SHAPES.length,
    })),
    walk: [SQUASH, AIR, LAND, REST],
    frame: { cells: 4, base: 2 },
  };
}

/** The frames a slime plays standing still: it settles and swells back, a breath at a time. */
export const SLIME_IDLE = [REST, SETTLE];

const LARGE = 0.85;
const SMALL = 0.55;

export const WATER_SLIME = slime("water", "water-slime", "Water Slime", false);
export const FIRE_SLIME = slime("fire", "fire-slime", "Fire Slime", false);
export const NATURE_SLIME = slime("nature", "nature-slime", "Slime", false);
export const SMALL_WATER_SLIME = slime("water", "small-water-slime", "Small Water Slime", true);
export const SMALL_FIRE_SLIME = slime("fire", "small-fire-slime", "Small Fire Slime", true);
export const SMALL_NATURE_SLIME = slime("nature", "small-nature-slime", "Small Slime", true);

export const SLIMES = [
  WATER_SLIME,
  FIRE_SLIME,
  NATURE_SLIME,
  SMALL_WATER_SLIME,
  SMALL_FIRE_SLIME,
  SMALL_NATURE_SLIME,
] as Beast<string>[];
