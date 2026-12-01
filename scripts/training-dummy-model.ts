import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Mark } from "./quadruped-caster";

type Part = "wood" | "burlap" | "rope" | "straw" | "paint";
const SIDES = [1, -1];

const CHEST_UP = 4.6;
const SHOULDER_UP = 5.9;
const HEAD_UP = 8.0;
/** The heights of the two cords tied round the body, and how thick each is. */
const CORDS = [3.5, 5.5];
const CORD = 0.28;
/** The target painted on the chest: a ring and a spot, centred a little above the middle. */
const TARGET_UP = 4.7;
const RING: [number, number] = [0.7, 1.1];
const SPOT = 0.3;

function body(along: number, across: number, up: number): Part | null {
  if (CORDS.some((cord) => Math.abs(up - cord) < CORD)) return "rope";
  if (along < 0.8) return null;
  const off = Math.hypot(across, up - TARGET_UP);
  return off < SPOT || (off > RING[0] && off < RING[1]) ? "paint" : null;
}

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

/** A red X painted on the sack's face, five pixels. */
const FACE: Mark[] = [
  [0, 0],
  [-1, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
].map(([across, up]) => ({
  at: [1.5, across!, HEAD_UP + up!] as Vec3,
  index: 10,
  side: [1, 0, 0] as Vec3,
}));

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
 * head with a red X for a face and straw sticking out of the top.
 */
export const TRAINING_DUMMY: Beast<Part> = {
  id: "training-dummy",
  name: "Training Dummy",
  size: 1,
  topPx: 16,
  trunk: [
    { part: "wood", at: [0, 0, 0.3], radii: [2.6, 0.55, 0.4], group: "stand" },
    { part: "wood", at: [0, 0, 0.3], radii: [0.55, 2.6, 0.4], group: "stand" },
    { part: "wood", at: [0, 0, 1.4], radii: [0.5, 0.5, 1.6], group: "post" },
    { part: "burlap", at: [0, 0, CHEST_UP], radii: [1.7, 2.1, 2.0], marking: body },
    ...ARMS,
    { part: "rope", at: [0, 0, 6.6], radii: [0.6, 0.6, 0.35], group: "head" },
    { part: "burlap", at: [0, 0, HEAD_UP], radii: [1.5, 1.5, 1.4], group: "head" },
    { part: "straw", at: [-0.3, 0, HEAD_UP + 1.3], radii: [0.55, 0.75, 0.45], group: "head" },
  ],
  ...NO_LEGS,
  fur: "burlap",
  footPart: "wood",
  shade: (part, band) => {
    if (part === "wood") return [11, 3, 2][band]!;
    if (part === "rope") return [19, 18, 13][band]!;
    if (part === "straw") return [21, 19, 17][band]!;
    if (part === "paint") return [10, 9, 3][band]!;
    return [18, 13, 11][band]!;
  },
  marks: FACE,
  stepMs: 200,
  poses: [{ swing: [0, 0, 0, 0], dropPx: 0, lifts: false }],
  walk: [0],
  lines: 1,
  frame: { cells: 4, base: 2 },
};
