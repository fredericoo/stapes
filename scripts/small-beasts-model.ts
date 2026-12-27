import type { Vec3 } from "./limb-caster";
import type { Beast, LimbPoint, Pose } from "./quadruped-caster";

const SIDES = [1, -1];

type RatPart = "coat" | "belly" | "skin" | "nose";

/** Its tail sweeps from side to side as it runs, opposite ways on the two strides. */
function ratTail(pose: Pose) {
  const sway = pose.lifts ? Math.sign(pose.swing[0]) : 0.4;
  const points: LimbPoint[] = [
    { at: [-2.6, 0, 1.3], r: 0.5 },
    { at: [-4.2, 0.5 * sway, 0.9], r: 0.4 },
    { at: [-5.8, 1.1 * sway, 0.7], r: 0.35 },
    { at: [-7.2, 0.6 * sway, 1.0], r: 0.3 },
  ];
  return [{ points, part: () => "skin" as const, group: () => "tail" }];
}

/** Low and long, with a rump rounder than its shoulders, large ears and a bare pink tail. */
export const RAT: Beast<RatPart> = {
  id: "rat",
  name: "Rat",
  size: 1,
  topPx: 6,
  trunk: [
    { part: "coat", at: [-1.2, 0, 1.9], radii: [2.0, 1.6, 1.5] },
    { part: "coat", at: [0.9, 0, 1.7], radii: [1.7, 1.25, 1.2] },
    { part: "coat", at: [2.6, 0, 1.8], radii: [1.35, 1.0, 1.0] },
    { part: "belly", at: [3.7, 0, 1.5], radii: [0.8, 0.55, 0.5] },
    { part: "nose", at: [4.4, 0, 1.6], radii: [0.4, 0.4, 0.4] },
    ...SIDES.map((side) => ({
      part: "skin" as const,
      at: [2.0, 0.95 * side, 2.8] as Vec3,
      radii: [0.45, 0.65, 0.7] as Vec3,
    })),
  ],
  legs: [
    [1.4, 0.8],
    [1.4, -0.8],
    [-1.6, 1.0],
    [-1.6, -1.0],
  ],
  hipUp: 1.4,
  thigh: 0.5,
  knee: 0.45,
  foot: 0.45,
  footShare: 0.5,
  fur: "coat",
  footPart: "skin",
  stride: 0.9,
  shade: (part, band) => {
    if (part === "skin" || part === "nose") return [14, 14, 11][band]!;
    if (part === "belly") return [25, 22, 8][band]!;
    return [22, 8, 4][band]!;
  },
  tubes: ratTail,
  marks: SIDES.map((side) => ({
    at: [3.1, 0.75 * side, 2.2] as Vec3,
    index: 0,
    side: [0.6, side, 0.4] as Vec3,
  })),
  stepMs: 75,
};

type RabbitPart = "coat" | "ear" | "muzzle";

/**
 * A hop: how far the body is off the ground, how far its front is tipped up,
 * in degrees, and where the front and hind feet are, along from under their
 * joints and up from the ground. `ears` is how far back the ears are laid.
 */
type Hop = {
  up: number;
  tip: number;
  front: [number, number];
  hind: [number, number];
  ears: number;
};

const HOPS: Hop[] = [
  { up: 0, tip: 0, front: [0.3, 0], hind: [0.9, 0], ears: 0.6 },
  { up: 0.8, tip: 16, front: [0.8, 1.6], hind: [-1.6, 0], ears: 1.4 },
  { up: 2.2, tip: 4, front: [1.8, 2.4], hind: [-2.2, 1.9], ears: 2.2 },
  { up: 0.9, tip: -14, front: [0.9, 0], hind: [0.2, 1.8], ears: 1.2 },
];

const hopOf = (pose: Pose) => HOPS[Math.round((pose.phase ?? 0) * HOPS.length)]!;

/** The body turns about its middle, so tipping it up drops the haunches. */
const MIDDLE_UP = 2.4;

function onRabbit(hop: Hop, [along, across, up]: Vec3): Vec3 {
  const tip = (hop.tip * Math.PI) / 180;
  const rise = up - MIDDLE_UP;
  return [
    along * Math.cos(tip) - rise * Math.sin(tip),
    across,
    MIDDLE_UP + hop.up + along * Math.sin(tip) + rise * Math.cos(tip),
  ];
}

const RABBIT_LEGS: [number, number][] = [
  [1.3, 0.7],
  [1.3, -0.7],
  [-1.5, 1.2],
  [-1.5, -1.2],
];

/** A hind leg ends in a long foot, laid flat when it is on the ground. */
function rabbitLeg(leg: number, pose: Pose): LimbPoint[] {
  const hop = hopOf(pose);
  const [along, across] = RABBIT_LEGS[leg]!;
  const front = leg < 2;
  const [ahead, up] = front ? hop.front : hop.hind;
  const joint = onRabbit(hop, [along, across, front ? 1.9 : 2.0]);
  const foot: Vec3 = [along + ahead, across, up + 0.3];
  if (front) {
    return [
      { at: joint, r: 0.6 },
      { at: foot, r: 0.5, paw: true },
    ];
  }
  return [
    { at: joint, r: 1.2 },
    { at: [foot[0] - 1.1, across, foot[2] + 0.2], r: 0.6 },
    { at: foot, r: 0.5, paw: true },
  ];
}

/** Round haunches, a small chest, and ears as long as its head that lie back as it leaps. */
export const RABBIT: Beast<RabbitPart> = {
  id: "rabbit",
  name: "Rabbit",
  size: 1,
  topPx: 12,
  trunk: (pose) => {
    const on = (at: Vec3) => onRabbit(hopOf(pose), at);
    return [
      { part: "coat", at: on([-1.4, 0, 2.4]), radii: [2.0, 1.75, 1.85] },
      { part: "coat", at: on([0.7, 0, 2.4]), radii: [1.7, 1.35, 1.45] },
      { part: "coat", at: on([-3.4, 0, 2.6]), radii: [0.8, 0.8, 0.8], group: "tail" },
      { part: "coat", at: on([2.3, 0, 4.0]), radii: [1.4, 1.2, 1.2], group: "head" },
      { part: "muzzle", at: on([3.4, 0, 3.6]), radii: [0.65, 0.7, 0.6], group: "head" },
    ];
  },
  tubes: (pose) => {
    const hop = hopOf(pose);
    return SIDES.map((side) => ({
      points: [
        { at: onRabbit(hop, [2.0, 0.6 * side, 4.8]), r: 0.5 },
        { at: onRabbit(hop, [2.0 - hop.ears / 2, 0.85 * side, 6.4 - hop.ears / 5]), r: 0.6 },
        { at: onRabbit(hop, [2.0 - hop.ears, 0.95 * side, 7.8 - hop.ears / 2]), r: 0.35 },
      ],
      part: (segment: number) => (segment === 0 ? "coat" : "ear"),
      group: () => `ear ${side}`,
    }));
  },
  legs: RABBIT_LEGS,
  limb: rabbitLeg,
  hipUp: 2,
  thigh: 1.2,
  knee: 0.6,
  foot: 0.5,
  footShare: 0.5,
  fur: "coat",
  footPart: "coat",
  stride: 0,
  shade: (part, band) => {
    if (part === "ear") return [28, 27, 14][band]!;
    if (part === "muzzle") return [28, 28, 27][band]!;
    return [28, 27, 25][band]!;
  },
  marks: (pose) =>
    SIDES.map((side) => ({
      at: onRabbit(hopOf(pose), [2.9, 0.95 * side, 4.3]),
      index: 10,
      side: [0.6, side, 0.3] as Vec3,
    })),
  poses: HOPS.map((_, i) => ({
    swing: [0, 0, 0, 0],
    dropPx: 0,
    lifts: i > 0,
    phase: i / HOPS.length,
  })),
  walk: [0, 1, 2, 3],
  stepMs: 60,
  lines: 1.5,
};
