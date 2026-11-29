import type { Vec3 } from "./limb-caster";
import {
  type Beast,
  type Bone,
  type Ellipsoid,
  type Frame,
  type LimbPoint,
  type Mark,
  type Pose,
  type Sheet,
  type Stroke,
  type Tube,
} from "./quadruped-caster";

const PARTS = ["scale", "belly", "spine", "membrane", "horn", "claw", "nostril"] as const;
type WyvernPart = (typeof PARTS)[number];

/** The hips, right and left, before the body is posed. */
const HIPS: [number, number][] = [
  [-0.6, 2.9],
  [-0.6, -2.9],
];
const HIP_UP = 6.6;

/**
 * A leg hanging under a hovering body, as [along from the hip, below the hip,
 * radius]: the thigh forward and down to the knee, the shin back to the hock
 * and the clawed foot dangling forward of it.
 */
const LEG_HANGING: Bone[] = [
  [0, 0, 2.3],
  [2.0, -2.4, 1.6],
  [0.2, -4.4, 1.1],
  [0.9, -5.8, 1.0],
  [2.0, -6.5, 1.05],
];

const FRAME: Frame = { cells: 7, base: 4 };

const bellyBelow =
  (up: number) =>
  (_along: number, _across: number, at: number): WyvernPart | null =>
    at < up ? "belly" : null;

const HEAD = "head";

/** A row of low plates down the middle of the neck and back. */
const SPINES: Ellipsoid<WyvernPart>[] = (
  [
    [-5.2, 8.8],
    [-3.2, 9.7],
    [-1.0, 10.0],
    [1.2, 10.3],
    [6.0, 10.8],
    [7.8, 11.7],
  ] as [number, number][]
).map(([along, up]) => ({ part: "spine", at: [along, 0, up], radii: [0.7, 0.45, 0.9] }));

/** The pale plates run up the front of the neck: below this line through it. */
const throat = (along: number, _across: number, up: number): WyvernPart | null =>
  up < along * 0.55 + 4.6 ? "belly" : null;

/**
 * The trunk: a barrel carried level over the legs, a deep chest, a neck that
 * reaches forward and up to a short blunt head with a heavy brow, carried low
 * enough that it draws in front of the chest when the wyvern faces the
 * viewer. The underside from the jaw to the tail root is pale plate.
 */
const TRUNK: Ellipsoid<WyvernPart>[] = [
  { part: "scale", at: [-4.0, 0, 6.8], radii: [3.0, 2.9, 2.5], marking: bellyBelow(5.6) },
  { part: "scale", at: [-0.8, 0, 6.9], radii: [3.6, 3.2, 2.9], marking: bellyBelow(5.6) },
  {
    part: "scale",
    at: [2.6, 0, 7.4],
    radii: [3.2, 3.3, 3.2],
    marking: (along, _across, up) => (up < 6.0 || (along > 4.6 && up < 8.0) ? "belly" : null),
  },
  ...SPINES.slice(0, 4),
  { part: "scale", at: [5.4, 0, 8.6], radii: [2.2, 1.9, 2.0], marking: throat },
  { part: "scale", at: [7.2, 0, 9.7], radii: [1.9, 1.5, 1.6], marking: throat },
  { part: "scale", at: [8.7, 0, 10.5], radii: [1.7, 1.4, 1.4], marking: throat },
  ...SPINES.slice(4),
  { part: "belly", at: [11.1, 0, 10.0], radii: [1.6, 1.1, 0.6], group: HEAD },
  { part: "scale", at: [11.4, 0, 10.8], radii: [1.8, 1.4, 1.1], group: HEAD },
  { part: "scale", at: [10.2, 0, 11.3], radii: [1.9, 1.9, 1.7], group: HEAD },
  { part: "nostril", at: [12.9, 0, 11.0], radii: [0.4, 0.7, 0.4], group: HEAD },
];

type Point = [number, number, number];

/**
 * Not palette indices: the cast is made once in codes, one for the outline,
 * one for the eye and one for each part at each of its three shades, and
 * `paletteOf` turns them into a colourway's palette indices.
 */
const OUTLINE_CODE = 0;
const EYE_CODE = 1;
const FIRST_PART_CODE = 2;
const BANDS = 3;
const FOLD_CODE = FIRST_PART_CODE + PARTS.indexOf("spine") * BANDS + 1;

/**
 * The hover: the body, modelled level, is pitched head up about the hips and
 * lifted off the ground. Ellipsoids stay axis-aligned, so only their centres
 * turn; the head moves with its skull and stays level.
 */
const PITCH = (30 * Math.PI) / 180;
const PIVOT: [number, number] = [-1, 7];
const LIFT = 3.5;
const SKULL: Point = [10.2, 0, 11.3];

function hovering([along, across, up]: Point): Point {
  const dx = along - PIVOT[0];
  const dz = up - PIVOT[1];
  return [
    PIVOT[0] + dx * Math.cos(PITCH) - dz * Math.sin(PITCH),
    across,
    PIVOT[1] + dx * Math.sin(PITCH) + dz * Math.cos(PITCH) + LIFT,
  ];
}

/** Where a point of the head is: the skull's own move, with no turn. */
function headAt([along, across, up]: Point): Point {
  const skull = hovering(SKULL);
  return [along + skull[0] - SKULL[0], across, up + skull[2] - SKULL[2]];
}

const QUARTERS = 4;

/** Which quarter of a beat a frame is, from 0 with the wings at the top of the stroke. */
function quarterOf(pose: Pose): number {
  return Math.round((pose.phase ?? 0) * QUARTERS) % QUARTERS;
}

const POSED_TRUNK: Ellipsoid<WyvernPart>[] = TRUNK.map((piece) => {
  const at = piece.group === HEAD ? headAt(piece.at) : hovering(piece.at);
  const { marking } = piece;
  return {
    ...piece,
    at,
    marking: marking
      ? (along, across, up) =>
          marking(along - at[0] + piece.at[0], across, up - at[2] + piece.at[2])
      : undefined,
  };
});

const MARKS: Mark[] = [1, -1].map((side) => ({
  at: headAt([11.0, 1.7 * side, 11.8]),
  index: EYE_CODE,
  side: [0.5, side, 0.4],
}));

/** A horn swept back and out from behind the brow. */
function horn(side: number): Tube<WyvernPart> {
  return {
    points: [
      { at: headAt([9.4, 1.4 * side, 12.4]), r: 0.6 },
      { at: headAt([7.4, 2.3 * side, 14.2]), r: 0.4 },
    ],
    part: () => "horn",
    group: () => HEAD,
  };
}

/**
 * How many pixels the end of the tail is from where the body carries it, at
 * each quarter of a beat: it follows the body's rise and fall a frame late.
 * Whole pixels, as every move here is: a part moved by a fraction of one is
 * cast afresh and changes shape from frame to frame.
 */
const TAIL_LAG_PX = [0, -1, 0, 1];
const TAIL_LAG_FROM = 3;

/** The tail hangs back and down from the haunches to a barb held off the ground. */
function tail(pose: Pose): Tube<WyvernPart> {
  const lag = TAIL_LAG_PX[quarterOf(pose)]!;
  const spine: [number, number, number][] = [
    [-5.1, 8.0, 2.2],
    [-7.8, 6.6, 1.7],
    [-10.3, 5.2, 1.25],
    [-12.6, 4.2, 0.9],
    [-14.6, 3.6, 0.6],
    [-15.6, 3.5, 1.1],
    [-17.0, 3.4, 0.3],
  ];
  return {
    points: spine.map(([along, up, r], i) => ({
      at: [along, 0, up + (i >= TAIL_LAG_FROM ? lag : 0)],
      r,
    })),
    part: (segment) => (segment >= 4 ? "spine" : "scale"),
    group: () => "tail",
  };
}

/** The caster keeps legs on the ground while the body sinks; these hang from it, so they take the drop too. */
function legs(leg: number, _pose: Pose, drop: number): LimbPoint[] {
  const [along, across] = HIPS[leg]!;
  const hip = hovering([along, across, HIP_UP]);
  return LEG_HANGING.map(([forward, below, r], i) => ({
    at: [hip[0] + forward, across, hip[2] + below - drop],
    r,
    paw: i === LEG_HANGING.length - 1,
  }));
}

/**
 * The wings beat in a plane tilted 45 degrees forward: up and back at the top
 * of the stroke, down and forward at the bottom. `STROKE` is the way a raised
 * wing points in that plane and `CHORD` the way from its leading edge to its
 * trailing edge.
 */
const STROKE: Point = [-Math.SQRT1_2, 0, Math.SQRT1_2];
const CHORD: Point = [-Math.SQRT1_2, 0, -Math.SQRT1_2];

/**
 * How far above level the inner wing, shoulder to wrist, and the outer wing,
 * wrist to tip, are held at each quarter of a beat, in degrees. The wing
 * bends at the wrist and the outer half follows the inner late: raised in a
 * V at the top, the arm driving down with the tip still high, cupped under
 * the body at the bottom, and on the way back up the arm rising while the
 * outer half hangs folded beneath it.
 */
const BEAT: [number, number][] = [
  [32, 50],
  [-2, 24],
  [-30, -42],
  [10, -58],
];
const UPPER_ARM = 4;
const FOREARM = 4;
const FINGER = 5.5;
const CHORD_AT_WRIST = 6.5;

/**
 * One wing, the wyvern's only forelimb, in two parts. The inner part is the
 * arm, from the shoulder through the elbow to the wrist, with membrane back
 * to the flank. The outer part is the hand: two fingers fanned from the wrist
 * with membrane between them and back to the inner part's trailing corner.
 * Fold lines run along the second finger and along the joint between the
 * parts.
 */
function wing(
  pose: Pose,
  side: number,
): { bones: Tube<WyvernPart>[]; skins: Sheet<WyvernPart>[]; folds: Stroke[] } {
  const [inner, outer] = BEAT[quarterOf(pose)]!;
  const out = (from: Vec3, degrees: number, span: number, chord = 0): Vec3 => {
    const angle = (degrees * Math.PI) / 180;
    const reach = Math.cos(angle) * span;
    const raise = Math.sin(angle) * span;
    return [
      from[0] + STROKE[0] * raise + CHORD[0] * chord,
      from[1] + side * reach,
      from[2] + STROKE[2] * raise + CHORD[2] * chord,
    ];
  };
  const shoulder = hovering([2.6, 2.4 * side, 9.2]);
  const elbow = out(shoulder, inner, UPPER_ARM);
  const wrist = out(elbow, inner, FOREARM, -1.5);
  const corner = out(wrist, 0, 0, CHORD_AT_WRIST);
  const flank = out(shoulder, 0, 0, 6);
  const tip = out(wrist, outer, FINGER);
  const second = out(wrist, outer, FINGER * 0.75, 4.5);
  const group = `wing ${side}`;
  const skin = (points: Vec3[]): Sheet<WyvernPart> => ({
    points,
    r: 0.45,
    part: "membrane",
    group,
  });
  return {
    bones: [
      {
        points: [shoulder, elbow, wrist, tip].map((at, i) => ({
          at,
          r: [1.4, 1.1, 0.9, 0.5][i]!,
        })),
        part: () => "scale",
        group: () => group,
      },
    ],
    folds: [second, corner].map((to) => ({ from: wrist, to, index: FOLD_CODE })),
    skins: [skin([shoulder, elbow, wrist, corner, flank]), skin([wrist, tip, second, corner])],
  };
}

const SIDES = [1, -1];

/** How much longer the wyvern is drawn facing the viewer; judged by eye against the west and north frames. */
const TOWARDS_VIEWER_STRETCH = 1.2;

/** Palette indices, each ramp lit, mid and dark. */
type Ramp = [number, number, number];
export type WyvernColours = Record<Exclude<WyvernPart, "nostril">, Ramp> & { eye: number };

/**
 * Three colourways of one cast. Green stays off `grass-2`'s own green in its
 * lit and mid scales, grey is the darkest and coldest, and each has wings of
 * another hue than its body so they read apart from it.
 */
export const COLOURWAYS: { id: string; name: string; colours: WyvernColours }[] = [
  {
    id: "green-wyvern",
    name: "Green Wyvern",
    colours: {
      scale: [16, 6, 1],
      belly: [21, 19, 18],
      spine: [1, 1, 0],
      membrane: [19, 19, 18],
      horn: [28, 27, 25],
      claw: [1, 0, 0],
      eye: 10,
    },
  },
  {
    id: "red-wyvern",
    name: "Red Wyvern",
    colours: {
      scale: [10, 9, 3],
      belly: [19, 18, 13],
      spine: [3, 3, 2],
      membrane: [12, 12, 13],
      horn: [28, 27, 25],
      claw: [3, 2, 2],
      eye: 21,
    },
  },
  {
    id: "grey-wyvern",
    name: "Grey Wyvern",
    colours: {
      scale: [25, 22, 4],
      belly: [27, 25, 22],
      spine: [4, 4, 1],
      membrane: [7, 7, 5],
      horn: [28, 27, 25],
      claw: [4, 1, 1],
      eye: 10,
    },
  },
];

export function paletteOf(colours: WyvernColours): (code: number) => number {
  return (code) => {
    if (code === OUTLINE_CODE) return 0;
    if (code === EYE_CODE) return colours.eye;
    const part = PARTS[Math.floor((code - FIRST_PART_CODE) / BANDS)]!;
    return part === "nostril" ? 0 : colours[part][(code - FIRST_PART_CODE) % BANDS]!;
  };
}

/**
 * A beat of the wings in four frames; the wyvern holds still with the same
 * beat it moves with. The body is a pixel lower with the wings up and on the
 * upstroke, and rides up on the downstroke.
 */
const DROP_PX = [1, 0, 0, 1];
const POSES: Pose[] = DROP_PX.map((dropPx, quarter) => ({
  swing: [0, 0, 0, 0],
  dropPx,
  lifts: false,
  phase: quarter / QUARTERS,
}));

/**
 * A wyvern, hovering: the body pitched head up and held off the ground on
 * spread wings that beat in a plane tilted forward, two heavy legs hanging
 * under the barrel, a short horned head carried level, and a tail as long as
 * the body ending in a barb. Its pixels are codes for `paletteOf`, so one
 * cast serves every colourway.
 */
export const WYVERN: Beast<WyvernPart> = {
  id: "wyvern",
  name: "Wyvern",
  size: 1,
  topPx: 27,
  frame: FRAME,
  trunk: POSED_TRUNK,
  legs: HIPS,
  hipUp: HIP_UP,
  thigh: 2,
  knee: 1.3,
  foot: 1,
  footShare: 0.2,
  fur: "scale",
  footPart: "claw",
  stride: 0,
  shade: (part, band) => FIRST_PART_CODE + PARTS.indexOf(part) * BANDS + band,
  marks: MARKS,
  stepMs: 110,
  limb: legs,
  poses: POSES,
  walk: [0, 1, 2, 3],
  stretch: { s: TOWARDS_VIEWER_STRETCH, e: TOWARDS_VIEWER_STRETCH },
  lines: 1,
  tubes: (pose) => [
    tail(pose),
    ...SIDES.flatMap((side) => [horn(side), ...wing(pose, side).bones]),
  ],
  sheets: (pose) => SIDES.flatMap((side) => wing(pose, side).skins),
  strokes: (pose) => SIDES.flatMap((side) => wing(pose, side).folds),
};
