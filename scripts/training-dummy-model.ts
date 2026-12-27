import type { Beast, Ellipsoid, Mark } from "./quadruped-caster";

type Part = "wood" | "burlap" | "rope" | "straw";
const SIDES = [1, -1];

const CHEST_UP = 4.6;
const SHOULDER_UP = 5.9;
const HEAD_UP = 8.0;
/** The heights of the two cords tied round the body, and how thick each is. */
const CORDS = [3.5, 5.5];
const CORD = 0.28;
const CHEST_FRONT = 1.75;
const RED = 10;
const WHITE = 28;

/** The target on its chest, in single pixels: painted on the sack it falls between the faces of the model. */
const TARGET: Mark[] = [
  { across: 0, up: 0, index: WHITE },
  { across: 1.2, up: 0, index: RED },
  { across: -1.2, up: 0, index: RED },
  { across: 0, up: 1, index: RED },
  { across: 0, up: -1, index: RED },
].map(({ across, up, index }) => ({
  at: [CHEST_FRONT, across, CHEST_UP + up],
  index,
  side: [1, 0, 0],
}));

const cords = (_along: number, _across: number, up: number): Part | null =>
  CORDS.some((cord) => Math.abs(up - cord) < CORD) ? "rope" : null;

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

const ARMS: Ellipsoid<Part>[] = SIDES.flatMap((side) => [
  {
    part: "burlap",
    at: [0, 2.9 * side, SHOULDER_UP],
    radii: [0.9, 1.8, 0.9],
    group: `arm ${side}`,
  },
  {
    part: "rope",
    at: [0, 4.3 * side, SHOULDER_UP],
    radii: [0.7, 0.3, 0.7],
    group: `arm ${side}`,
  },
  {
    part: "straw",
    at: [0, 4.9 * side, SHOULDER_UP + 0.1],
    radii: [0.6, 0.5, 0.75],
    group: `arm ${side}`,
  },
]);

/**
 * A straw man to practise on: a post on two crossed planks, a burlap sack
 * stuffed and tied round with cord for a body, a target painted on its chest,
 * stuffed arms on a crossbar with straw coming out of the cuffs, and a sack
 * head with a plain face and straw sticking out of the top.
 */
export const TRAINING_DUMMY: Beast<Part> = {
  id: "training-dummy",
  name: "Training Dummy",
  size: 1,
  topPx: 16,
  trunk: [
    { part: "wood", at: [0, 0, 0.3], radii: [3.6, 0.5, 0.4], group: "stand" },
    { part: "wood", at: [0, 0, 0.3], radii: [0.5, 3.6, 0.4], group: "stand" },
    { part: "wood", at: [0, 0, 1.4], radii: [0.5, 0.5, 1.6], group: "post" },
    { part: "burlap", at: [0, 0, CHEST_UP], radii: [1.7, 2.1, 2.0], marking: cords },
    ...ARMS,
    { part: "rope", at: [0, 0, 6.6], radii: [0.6, 0.6, 0.35], group: "head" },
    { part: "burlap", at: [0, 0, HEAD_UP], radii: [1.5, 1.5, 1.4], group: "head" },
    { part: "straw", at: [-0.3, 0, HEAD_UP + 1.3], radii: [0.55, 0.75, 0.45], group: "head" },
  ],
  ...NO_LEGS,
  fur: "burlap",
  footPart: "wood",
  shade: (part, band) => {
    if (part === "wood") return [13, 11, 3][band]!;
    if (part === "rope") return [27, 25, 22][band]!;
    if (part === "straw") return [21, 19, 18][band]!;
    return [19, 18, 13][band]!;
  },
  marks: TARGET,
  stepMs: 200,
  poses: [{ swing: [0, 0, 0, 0], dropPx: 0, lifts: false }],
  walk: [0],
  lines: 1,
  frame: { cells: 4, base: 2 },
};
