import {
  type Beast,
  type Bone,
  type Frame,
  type Mark,
  jointedLimb,
  trotPoses,
} from "./quadruped-caster";

type GoatPart = "white" | "black" | "tail" | "ear" | "nose" | "leg" | "hoof";

/** The deer's legs at four fifths of the height: a goat stands low and wide, built for rock. */
const LEG_SCALE = 0.8;

function scaled(bones: Bone[]): Bone[] {
  return bones.map(([along, up, r]) => [along, up * LEG_SCALE, r]);
}

const HIND_PLANTED = scaled([
  [0, 5.6, 1.1],
  [0.9, 4, 0.9],
  [-0.9, 2.4, 0.75],
  [-0.5, 0.5, 0.75],
  [-0.1, 0.3, 0.75],
]);
const HIND_FOLDED = scaled([
  [0, 5.6, 1.1],
  [1.4, 4.1, 0.9],
  [-0.9, 3.2, 0.75],
  [0.1, 1.8, 0.75],
  [0.5, 1.5, 0.75],
]);
const FRONT_PLANTED = scaled([
  [0.2, 5.7, 1.0],
  [-0.2, 4, 0.8],
  [0, 2.1, 0.75],
  [0, 0.5, 0.75],
  [0.3, 0.3, 0.75],
]);
const FRONT_FOLDED = scaled([
  [0.2, 5.7, 1.0],
  [-0.2, 4.1, 0.8],
  [0.9, 2.9, 0.75],
  [-0.1, 2.1, 0.75],
  [-0.6, 2, 0.75],
]);

/** Front right, front left, hind right, hind left: a shorter body than the deer's, so the legs sit closer. */
const LEGS: [number, number][] = [
  [2.0, 1.4],
  [2.0, -1.4],
  [-3.0, 1.4],
  [-3.0, -1.4],
];

const STRIDE = 1.2;
const FRAME: Frame = { cells: 5, base: 3 };

type Point = [number, number, number];

/**
 * Where a horn runs, from the brow to the tip, for the side whose `across` is
 * positive: high up off the top of the head, then back, splaying so the pair
 * makes a V. A horn that curls back down over the shoulders lies over the
 * body in this projection and fills in as a cap; one that stays high keeps
 * clear of the body's outline, as the deer's antlers do.
 */
const HORN: Point[] = [
  [4.5, 0.5, 9.5],
  [4.4, 0.8, 10.9],
  [4.0, 1.25, 12.2],
  [3.3, 1.75, 13.2],
  [2.4, 2.2, 13.7],
  [1.6, 2.5, 13.6],
];
/** The horn's first stretch is drawn twice, a little apart, so it is thick at the root and thin at the tip. */
const THICK_STRETCHES = 1;
const HORN_INDEX = 18;
const RIDGE_INDEX = 13;
const BEARD_INDEX = 4;

/**
 * Marks every third of a pixel from `a` to `b`, so the pixels they land on
 * join into a line one pixel wide, outlined as the deer's antlers are: a
 * curve this thin is lost as a cast tube. Every fourth mark is a ridge.
 */
function line(a: Point, b: Point, side: number, index: number, ridged = false): Mark[] {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 3);
  return Array.from({ length: steps + 1 }, (_, i): Mark => {
    const t = i / steps;
    const at = (n: 0 | 1 | 2) => a[n] + (b[n] - a[n]) * t;
    return {
      at: [at(0), at(1) * side, at(2)],
      index: ridged && i % 4 === 3 ? RIDGE_INDEX : index,
      side: [0, 0, 1],
      free: true,
      edged: true,
    };
  });
}

function horn(side: number): Mark[] {
  return HORN.slice(1).flatMap((to, i) => {
    const from = HORN[i]!;
    const stretch = line(from, to, side, HORN_INDEX, true);
    if (i >= THICK_STRETCHES) return stretch;
    const below = (p: Point): Point => [p[0] - 0.35, p[1], p[2] - 0.45];
    return [...line(below(from), below(to), side, HORN_INDEX), ...stretch];
  });
}

/** A beard hanging from the chin, dark against the white it falls in front of. */
const BEARD: Mark[] = line([6.0, 0, 7.3], [5.7, 0, 5.7], 1, BEARD_INDEX);

/** How much longer the goat is drawn facing the viewer, as the deer is. */
const TOWARDS_VIEWER_STRETCH = 1.4;

/** Where the black front half of the coat meets the white back half, along the body. */
const COLLAR = 0.6;

/** The coat is black from the shoulders forward and white behind them. */
function halves(along: number): GoatPart {
  return along > COLLAR ? "black" : "white";
}

/**
 * A wild goat of the high slopes, built on the deer's frame but nothing like
 * it: a short, deep, barrel body low on stocky legs, a thick neck, the head
 * carried low with a long straight face, ears held out flat, a beard and a
 * short tail cocked up. It is coloured like the Valais blackneck of the Alps,
 * black from the shoulders forward and white behind, which no other creature
 * here is, and its long tan horns rise and sweep back in a V.
 */
export const RIDGE_GOAT: Beast<GoatPart> = {
  id: "ridge-goat",
  name: "Ridge Goat",
  size: 0.8,
  topPx: 12,
  frame: FRAME,
  trunk: [
    { part: "tail", at: [-4.6, 0, 6.8], radii: [0.5, 0.5, 0.85], group: "tail" },
    { part: "white", at: [-2.9, 0, 5.7], radii: [1.9, 1.9, 1.8] },
    { part: "white", at: [-0.6, 0, 5.7], radii: [2.5, 2.1, 2.0], marking: halves },
    { part: "black", at: [1.8, 0, 5.9], radii: [2.0, 2.0, 2.0], marking: halves },
    { part: "black", at: [3.4, 0, 7.2], radii: [1.3, 1.15, 1.6] },
    { part: "ear", at: [4.2, -1.5, 8.9], radii: [0.45, 0.9, 0.3] },
    { part: "ear", at: [4.2, 1.5, 8.9], radii: [0.45, 0.9, 0.3] },
    { part: "black", at: [4.4, 0, 8.6], radii: [1.2, 1.0, 1.1] },
    { part: "black", at: [5.6, 0, 8.0], radii: [1.3, 0.7, 0.7] },
    { part: "nose", at: [6.7, 0, 7.7], radii: [0.4, 0.4, 0.4] },
  ],
  legs: LEGS,
  hipUp: 5.6 * LEG_SCALE,
  thigh: 1.1,
  knee: 0.8,
  foot: 0.75,
  footShare: 0.15,
  fur: "leg",
  footPart: "hoof",
  stride: STRIDE,
  shade: (part, band) => {
    if (part === "nose" || part === "hoof") return 0;
    if (part === "white" || part === "tail") return [28, 27, 25][band]!;
    if (part === "ear") return [8, 4, 1][band]!;
    return [8, 4, 1][band]!;
  },
  marks: [
    { at: [5.1, 0.8, 8.9], index: 19, side: [0.5, 1, 0.4] },
    { at: [5.1, -0.8, 8.9], index: 19, side: [0.5, -1, 0.4] },
    ...horn(1),
    ...horn(-1),
    ...BEARD,
  ],
  stepMs: 80,
  limb: jointedLimb(LEGS, {
    front: { planted: FRONT_PLANTED, folded: FRONT_FOLDED },
    hind: { planted: HIND_PLANTED, folded: HIND_FOLDED },
  }),
  poses: trotPoses(STRIDE, [0.8, -0.8, -0.8, 0.8]),
  walk: [1, 2, 3, 4],
  stretch: { s: TOWARDS_VIEWER_STRETCH, e: TOWARDS_VIEWER_STRETCH },
  lines: 1,
};
