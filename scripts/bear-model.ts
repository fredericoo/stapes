import type { Vec3 } from "./limb-caster";
import { type Beast, type Mark, type Pose, posesFor } from "./quadruped-caster";

type BearPart = "fur" | "ear" | "muzzle" | "paw" | "nose";

const FUR = [11, 3, 2];
const MUZZLE = [18, 13, 11];
const PAW = [3, 2, 2];

const HEAD_AT: Vec3 = [6.9, 0, 5.9];
const onHead = ([along, across, up]: Vec3): Vec3 => [HEAD_AT[0] + along, across, HEAD_AT[2] + up];

/**
 * The front pair under the shoulders and the hind pair under the rump, which
 * leaves a long belly between them.
 */
const LEGS: [number, number][] = [
  [2.6, 2.2],
  [2.6, -2.2],
  [-4.3, 2.2],
  [-4.3, -2.2],
];
const HIP_UP = 5.6;
const THIGH = 1.9;
const KNEE = 1.4;
const PAW_R = 1.55;
/** Where the lower leg's last joint is, so that the half of it drawn as paw is its last 30%. */
const ANKLE = 0.4;

/**
 * A leg swung back is pushing off, so its paw is just off the ground and the
 * leg folds: a front leg forward at the wrist, a hind leg back at the hock. A
 * planted hind leg keeps a little of that bend.
 */
const PAW_LIFT = 1.0;
const FRONT_FOLD = 1.1;
const HIND_FOLD = 1.3;
const HIND_REST_FOLD = 0.35;

function leg(which: number, pose: Pose, drop: number) {
  const [along, across] = LEGS[which]!;
  const swing = pose.swing[which]!;
  const lifted = pose.lifts && swing < 0;
  const fold = which < 2 ? (lifted ? FRONT_FOLD : 0) : -(lifted ? HIND_FOLD : HIND_REST_FOLD);
  const hip: Vec3 = [along, across, HIP_UP - drop];
  const paw: Vec3 = [along + swing, across, lifted ? PAW_LIFT : 0];
  const knee: Vec3 = [(hip[0] + paw[0]) / 2 + fold, across, (hip[2] + paw[2]) / 2];
  const ankle = knee.map((n, i) => n + (paw[i]! - n) * ANKLE) as Vec3;
  return [
    { at: hip, r: THIGH },
    { at: knee, r: KNEE },
    { at: ankle, r: KNEE + (PAW_R - KNEE) * ANKLE },
    { at: paw, r: PAW_R, paw: true },
  ];
}

const EYES: Mark[] = [1.4, -1.4].map((across) => ({
  at: onHead([1.7, across, 0.9]),
  index: 0,
  side: [1.7, across, 0.9],
}));

const STRIDE = 1.9;
const [, ...strides] = posesFor(STRIDE);

/**
 * Shaped after a walking brown bear: the shoulder hump is the highest point,
 * the back slopes down to a lower rump, the head hangs low and forward of the
 * shoulders, and the legs are thick and about a third of the bear's height.
 */
export const BEAR: Beast<BearPart> = {
  id: "bear",
  name: "Bear",
  size: 1.15,
  topPx: 14,
  trunk: [
    { part: "fur", at: [-4.4, 0, 6.0], radii: [3.8, 3.6, 2.9] },
    { part: "fur", at: [-1.2, 0, 6.4], radii: [3.2, 3.8, 3.0] },
    { part: "fur", at: [1.8, 0, 6.6], radii: [3.4, 3.9, 3.2] },
    { part: "fur", at: [4.8, 0, 5.6], radii: [2.2, 2.5, 2.2] },
    { part: "fur", at: HEAD_AT, radii: [2.6, 2.7, 2.3], group: "head" },
    { part: "ear", at: onHead([-0.7, -2, 2]), radii: [1.1, 1.1, 1.1], group: "head" },
    { part: "ear", at: onHead([-0.7, 2, 2]), radii: [1.1, 1.1, 1.1], group: "head" },
    { part: "muzzle", at: onHead([2.3, 0, -0.6]), radii: [1.4, 1.25, 1.1], group: "head" },
    { part: "nose", at: onHead([3.4, 0, -0.3]), radii: [0.7, 0.7, 0.7], group: "head" },
  ],
  legs: LEGS,
  limb: leg,
  hipUp: HIP_UP,
  thigh: THIGH,
  knee: KNEE,
  foot: PAW_R,
  footShare: 0.3,
  fur: "fur",
  footPart: "paw",
  stride: STRIDE,
  /** It never stands square: one front paw is ahead of the other, and the hind pair the other way. */
  poses: [{ swing: [0.8, -0.4, -0.8, 0.4], dropPx: 0, lifts: false }, ...strides],
  shade: (part, band) => {
    if (part === "nose") return 0;
    if (part === "muzzle") return MUZZLE[band]!;
    if (part === "paw" || part === "ear") return PAW[band]!;
    return FUR[band]!;
  },
  marks: EYES,
  stepMs: 260,
  lines: 2,
  frame: { cells: 6, base: 3 },
};
