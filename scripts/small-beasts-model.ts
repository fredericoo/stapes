import type { Vec3 } from "./limb-caster";
import type { Beast, LimbPoint, Pose } from "./quadruped-caster";

const SIDES = [1, -1];

type RatPart = "coat" | "belly" | "skin" | "paw";

/** Its tail sweeps from side to side as it runs, opposite ways on the two strides. */
function ratTail(pose: Pose) {
  const sway = pose.lifts ? Math.sign(pose.swing[0]) : 0.4;
  const points: LimbPoint[] = [
    { at: [-3.4, 0, 1.6], r: 0.45 },
    { at: [-5.0, 0.6 * sway, 0.7], r: 0.35 },
    { at: [-6.6, 1.2 * sway, 0.6], r: 0.3 },
    { at: [-8.0, 0.4 * sway, 1.4], r: 0.3 },
  ];
  return [{ points, part: () => "skin" as const, group: () => "tail" }];
}

/** Hunched, with a rump higher than its shoulders, a pointed head, large ears and a bare pink tail. */
export const RAT: Beast<RatPart> = {
  id: "rat",
  name: "Rat",
  size: 1,
  topPx: 6,
  trunk: [
    { part: "coat", at: [-1.6, 0, 2.5], radii: [2.4, 1.8, 1.9] },
    { part: "coat", at: [0.9, 0, 2.2], radii: [1.8, 1.4, 1.4] },
    { part: "coat", at: [3.0, 0, 2.6], radii: [1.6, 1.2, 1.2], group: "head" },
    { part: "belly", at: [4.4, 0, 2.1], radii: [0.9, 0.65, 0.6], group: "head" },
    ...SIDES.map((side) => ({
      part: "skin" as const,
      at: [2.3, 1.15 * side, 3.9] as Vec3,
      radii: [0.45, 0.8, 0.85] as Vec3,
      group: "head",
    })),
  ],
  legs: [
    [1.5, 0.9],
    [1.5, -0.9],
    [-1.8, 1.2],
    [-1.8, -1.2],
  ],
  hipUp: 1.8,
  thigh: 0.5,
  knee: 0.45,
  foot: 0.45,
  footShare: 0.5,
  fur: "coat",
  footPart: "paw",
  stride: 0.9,
  shade: (part, band) => {
    if (part === "paw") return 2;
    if (part === "skin") return [14, 14, 11][band]!;
    if (part === "belly") return [25, 22, 8][band]!;
    return [22, 8, 4][band]!;
  },
  tubes: ratTail,
  marks: [
    ...SIDES.map((side) => ({
      at: [4.0, 0.95 * side, 3.0] as Vec3,
      index: 0,
      side: [0.6, side, 0.4] as Vec3,
    })),
    { at: [5.2, 0, 2.3], index: 14, side: [1, 0, 0.3] },
  ],
  stepMs: 75,
  lines: 2.5,
};

type RabbitPart = "coat" | "ear" | "muzzle" | "tail";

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
  { up: 0, tip: 0, front: [0.4, 0], hind: [1.0, 0], ears: 0.4 },
  { up: 0.6, tip: 12, front: [1.0, 1.2], hind: [-1.4, 0], ears: 1.6 },
  { up: 2.4, tip: 0, front: [1.6, 2.2], hind: [-1.8, 2.2], ears: 2.4 },
  { up: 0.8, tip: -9, front: [0.8, 0], hind: [0.4, 1.2], ears: 1.4 },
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
      { part: "coat", at: on([-1.4, 0, 2.3]), radii: [2.2, 1.8, 1.9] },
      { part: "coat", at: on([0.9, 0, 2.3]), radii: [1.7, 1.4, 1.5] },
      { part: "tail", at: on([-4.0, 0, 3.0]), radii: [0.9, 0.9, 0.9], group: "tail" },
      { part: "coat", at: on([2.4, 0, 4.5]), radii: [1.55, 1.4, 1.35], group: "head" },
      { part: "muzzle", at: on([3.6, 0, 4.0]), radii: [0.7, 0.8, 0.65], group: "head" },
    ];
  },
  tubes: (pose) => {
    const hop = hopOf(pose);
    return SIDES.map((side) => ({
      points: [
        { at: onRabbit(hop, [2.1, 0.7 * side, 5.4]), r: 0.5 },
        { at: onRabbit(hop, [2.1 - hop.ears / 2, 0.95 * side, 7.0 - hop.ears / 5]), r: 0.6 },
        { at: onRabbit(hop, [2.1 - hop.ears, 1.1 * side, 8.4 - hop.ears / 2]), r: 0.4 },
      ],
      part: (segment: number) => (segment === 0 ? "coat" : "ear"),
      group: () => "head",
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
    if (part === "ear") return [28, 27, 25][band]!;
    if (part === "muzzle" || part === "tail") return [28, 28, 27][band]!;
    return [28, 27, 25][band]!;
  },
  marks: (pose) =>
    SIDES.map((side) => ({
      at: onRabbit(hopOf(pose), [3.2, 1.1 * side, 4.8]),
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
