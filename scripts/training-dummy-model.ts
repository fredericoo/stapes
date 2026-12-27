import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Mark, Tube } from "./quadruped-caster";

type Part = "wood" | "straw" | "sack" | "rope" | "red" | "white";

const BODY_UP = 7.3;
const BAR_UP = 9.2;
const HEAD_UP = 14;
const FACE = 2.1;

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

const pole = (from: Vec3, to: Vec3, r: number, group: string): Tube<Part> => ({
  points: [
    { at: from, r },
    { at: to, r },
  ],
  part: () => "wood",
  group: () => group,
});

/** Flat discs, each a little in front of the wider one behind it. */
const TARGET: Ellipsoid<Part>[] = (
  [
    ["red", 2.1, 2.1],
    ["white", 1.1, 2.6],
  ] as const
).map(([part, r, along]) => ({
  part,
  at: [along, 0, BODY_UP],
  radii: [0.4, r, r],
  group: "target",
}));

const EYES: Mark[] = [
  [1.0, 1.0],
  [-1.0, 1.0],
].map(([across, up]) => ({
  at: [FACE, across!, HEAD_UP + up!],
  index: 0,
  side: [1, 0, 0],
}));

/**
 * A straw man to practise on, as tall as a person: a post on a round
 * base, a bale of straw round it with a target on the front, a crossbar for
 * arms, and a pale sack for a head, tied at the neck. The arms are bare wood
 * and well below the head: straw on their ends reads as a beak beside it.
 */
export const TRAINING_DUMMY: Beast<Part> = {
  id: "training-dummy",
  name: "Training Dummy",
  size: 1,
  topPx: 20,
  trunk: [
    { part: "straw", at: [0, 0, BODY_UP], radii: [2.1, 2.5, 3.0] },
    ...TARGET,
    { part: "wood", at: [0, 0, 0.5], radii: [3.1, 3.1, 0.9], group: "stand" },
    { part: "rope", at: [0, 0, 11.4], radii: [1.3, 1.3, 0.7], group: "neck" },
    { part: "sack", at: [0, 0, HEAD_UP], radii: [2.2, 2.2, 2.2], group: "head" },
  ],
  tubes: () => [
    pole([0, -5, BAR_UP], [0, 5, BAR_UP], 0.8, "bar"),
    pole([0, 0, 0.5], [0, 0, 6], 0.9, "post"),
  ],
  ...NO_LEGS,
  fur: "straw",
  footPart: "wood",
  shade: (part, band) => {
    if (part === "wood") return [13, 11, 3][band]!;
    if (part === "rope") return [11, 3, 3][band]!;
    if (part === "sack") return [28, 27, 25][band]!;
    if (part === "red") return [10, 10, 9][band]!;
    if (part === "white") return [28, 28, 27][band]!;
    return [19, 19, 18][band]!;
  },
  marks: EYES,
  stepMs: 200,
  poses: [{ swing: [0, 0, 0, 0], dropPx: 0, lifts: false }],
  walk: [0],
  lines: 2.5,
  frame: { cells: 5, base: 3 },
};
