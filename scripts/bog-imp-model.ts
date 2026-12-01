import { type Bone, jointedLimbs } from "./jointed-limbs";
import type { Beast, Ellipsoid, Mark, Pose, Tube } from "./quadruped-caster";

type ImpPart = "skin" | "belly" | "rag" | "ear" | "snout" | "tail" | "hand";

/** Legs a quarter of its height, bowed, on flat feet. */
const LEG_PLANTED: Bone[] = [
  [0, 1.8, 1.0],
  [0.3, 1.1, 0.9],
  [0, 0.7, 0.8],
  [0.7, 0.7, 0.8],
];
const LEG_FOLDED: Bone[] = [
  [0, 1.8, 1.0],
  [0.7, 1.5, 0.9],
  [0.3, 1.2, 0.8],
  [0.8, 1.2, 0.8],
];

/** Arms that hang to the knee. */
const ARM_PLANTED: Bone[] = [
  [0, 3.4, 0.8],
  [-0.2, 2.6, 0.7],
  [0.3, 1.9, 0.7],
  [0.4, 1.6, 0.9],
];
const ARM_FOLDED: Bone[] = [
  [0, 3.4, 0.8],
  [-0.4, 2.7, 0.7],
  [0.5, 2.2, 0.7],
  [0.7, 1.9, 0.9],
];

/** Right leg, left leg, right arm, left arm. */
const LIMBS: [number, number][] = [
  [0, 1.0],
  [0, -1.0],
  [0.1, 1.9],
  [0.1, -1.9],
];
const LEGS = 2;

/** A scuttle: short steps, arms swinging wide against the legs. */
const STRIDE = 0.9;
const ARM_SWING = 1.0;
const LANDING_LIFT = 0.3;
const PASSING = 0.3;
const POSES: Pose[] = [
  { swing: [0.2, -0.2, -0.2, 0.2], dropPx: 0, lifts: false },
  {
    swing: [STRIDE, -STRIDE, -ARM_SWING, ARM_SWING],
    lift: [0, LANDING_LIFT, 0, 0],
    dropPx: 1,
    lifts: true,
  },
  { swing: [-PASSING, PASSING, 0, 0], lift: [0, 1, 0.5, 0], dropPx: 0, lifts: true },
  {
    swing: [-STRIDE, STRIDE, ARM_SWING, -ARM_SWING],
    lift: [LANDING_LIFT, 0, 0, 0],
    dropPx: 1,
    lifts: true,
  },
  { swing: [PASSING, -PASSING, 0, 0], lift: [1, 0, 0, 0.5], dropPx: 0, lifts: true },
];

const HEAD = "head";
const TAIL = "tail";

/**
 * The head is over half the imp and starts 3px up. A wading body is cut away
 * below and to the right of a line through its feet, which takes the legs and
 * the belly: the head, ears and horns stay above it in every facing.
 */
const TRUNK: Ellipsoid<ImpPart>[] = [
  { part: "rag", at: [0, 0, 2.0], radii: [1.2, 1.5, 0.8] },
  { part: "belly", at: [0.1, 0, 2.9], radii: [1.4, 1.6, 1.2] },
  { part: "ear", at: [0, 2.8, 5.4], radii: [0.6, 1.2, 0.9], group: HEAD },
  { part: "ear", at: [0, -2.8, 5.4], radii: [0.6, 1.2, 0.9], group: HEAD },
  { part: "ear", at: [0, 3.7, 6.0], radii: [0.5, 0.8, 0.6], group: HEAD },
  { part: "ear", at: [0, -3.7, 6.0], radii: [0.5, 0.8, 0.6], group: HEAD },
  { part: "skin", at: [0.5, 0, 5.0], radii: [2.0, 2.3, 1.9], group: HEAD },
  { part: "snout", at: [2.0, 0, 4.5], radii: [0.8, 1.0, 0.6], group: HEAD },
];

/** Two eyes, and the two horns it is hunted for, which stand clear of the crown. */
const MARKS: Mark[] = [
  { at: [2.3, 1.0, 5.4], index: 10, side: [1, 0.4, 0.2] },
  { at: [2.3, -1.0, 5.4], index: 10, side: [1, -0.4, 0.2] },
  ...[1.2, -1.2].flatMap((across): Mark[] => [
    { at: [0.6, across, 7.2], index: 27, side: [0, 0, 1], free: true, edged: true },
    { at: [0.6, across, 8.2], index: 28, side: [0, 0, 1], free: true, edged: true },
  ]),
];

const SHADE: Record<ImpPart, [number, number, number]> = {
  skin: [20, 16, 6],
  belly: [21, 20, 16],
  rag: [8, 4, 2],
  ear: [14, 8, 4],
  snout: [21, 20, 16],
  tail: [16, 6, 6],
  hand: [16, 6, 6],
};

/** A thin tail held up behind it, which sinks with the body on a landing. */
function tail({ dropPx }: Pose): Tube<ImpPart>[] {
  return [
    {
      points: [
        { at: [-1.1, 0, 2.3 - dropPx], r: 0.6 },
        { at: [-2.1, 0, 2.0], r: 0.5 },
        { at: [-2.7, 0, 3.0], r: 0.5 },
      ],
      part: () => "tail",
      group: () => TAIL,
    },
  ];
}

/**
 * A swamp goblin shorter than a player: a head as wide as its
 * shoulders with ears out to the sides and two pale horns, a pot belly over a
 * rag, bowed legs and arms to its knees. Its skin is the lime of duckweed with
 * a yellow belly and muzzle, lighter than the grass, the swamp and the water
 * it is seen on.
 */
export const BOG_IMP: Beast<ImpPart> = {
  id: "bog-imp",
  name: "Bog Imp",
  size: 1,
  topPx: 9,
  trunk: TRUNK,
  legs: LIMBS,
  hipUp: 1.8,
  thigh: 1.0,
  knee: 0.9,
  foot: 0.8,
  footShare: 0.2,
  fur: "skin",
  footPart: "hand",
  stride: STRIDE,
  shade: (part, band) => SHADE[part][band]!,
  marks: MARKS,
  stepMs: 105,
  limb: jointedLimbs(
    LIMBS,
    LEGS,
    { planted: LEG_PLANTED, folded: LEG_FOLDED },
    { planted: ARM_PLANTED, folded: ARM_FOLDED },
  ),
  poses: POSES,
  walk: [1, 2, 3, 4],
  lines: 2,
  tubes: tail,
  frame: { cells: 2, base: 1 },
};
