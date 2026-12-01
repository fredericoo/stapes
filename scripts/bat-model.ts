import type { Vec3 } from "./limb-caster";
import type { Beast, Mark, Pose, Sheet, Tube } from "./quadruped-caster";

const DEG = Math.PI / 180;
type Side = 1 | -1;
const SIDES: Side[] = [1, -1];
type Part = "fur" | "face" | "ear" | "membrane" | "finger";

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

const QUARTERS = 4;
/** How far above level the wings are held at each quarter of a beat, in degrees: quick, and deep below the body. */
const BEAT = [50, 15, -30, 5];
/** The body rises a pixel on the downstroke. */
const DROP_PX = [1, 1, 0, 0];
const HOVER = 7;
const ARM = 3;
const FINGER = 4;
/** How far back each of the three fingers points from straight out, in degrees. */
const FINGER_SWEEP = [15, 50, 85];

function quarterOf(pose: Pose): number {
  return Math.round((pose.phase ?? 0) * QUARTERS) % QUARTERS;
}

function lerp(a: Vec3, b: Vec3, t: number): Vec3 {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * An arm out to the wrist and three long fingers fanned back from it, with
 * the membrane stretched between them and down to the hip. Between two
 * fingertips the edge is pulled in towards the wrist, which scallops it the
 * way a bat's wing reads at any size.
 */
function wing(pose: Pose, side: Side) {
  const lift = BEAT[quarterOf(pose)]! * DEG;
  const out = (from: Vec3, angle: number, span: number, sweep: number): Vec3 => [
    from[0] - Math.sin(sweep * DEG) * span,
    from[1] + side * Math.cos(angle) * Math.cos(sweep * DEG) * span,
    from[2] + Math.sin(angle) * Math.cos(sweep * DEG) * span,
  ];
  const shoulder: Vec3 = [0.5, 0.9 * side, HOVER + 1.4];
  const hip: Vec3 = [-1.1, 0.6 * side, HOVER + 0.9];
  const wrist = out(shoulder, lift * 0.7, ARM, -10);
  const tips = FINGER_SWEEP.map((sweep) => out(wrist, lift * 1.3, FINGER, sweep));
  const scallops = tips.slice(1).map((tip, i) => lerp(lerp(tips[i]!, tip, 0.5), wrist, 0.5));
  const edge = [tips[0]!, scallops[0]!, tips[1]!, scallops[1]!, tips[2]!];
  const group = `wing ${side}`;
  const membrane: Sheet<Part> = {
    points: [wrist, ...edge, lerp(tips[2]!, hip, 0.5), hip, shoulder],
    r: 0.35,
    part: "membrane",
    group,
  };
  const bones: Tube<Part>[] = [[shoulder, wrist], ...tips.map((tip) => [wrist, tip])].map(
    ([from, to]) => ({
      points: [
        { at: from!, r: 0.4 },
        { at: to!, r: 0.25 },
      ],
      part: () => "finger",
      group: () => group,
    }),
  );
  return { membrane, bones };
}

function marks(): Mark[] {
  return SIDES.map((side) => ({
    at: [2.35, 0.55 * side, HOVER + 2.0] as Vec3,
    index: 10,
    side: [1, 0.4 * side, 0.3] as Vec3,
  }));
}

/**
 * A small cave bat, nearly black: a furry body and a big head with tall
 * ears and red eyes, on wings of thin dark skin stretched over long fingers. It hovers, beating the same four frames standing or moving.
 */
export const BAT: Beast<Part> = {
  id: "bat",
  name: "Bat",
  size: 0.55,
  topPx: 16,
  trunk: [
    { part: "fur", at: [-0.3, 0, HOVER + 1.0], radii: [1.8, 1.3, 1.3] },
    { part: "face", at: [1.5, 0, HOVER + 1.7], radii: [1.15, 1.1, 1.0], group: "head" },
    { part: "face", at: [2.4, 0, HOVER + 1.5], radii: [0.6, 0.5, 0.45], group: "head" },
    ...SIDES.map((side) => ({
      part: "ear" as const,
      at: [1.3, 0.75 * side, HOVER + 2.9] as Vec3,
      radii: [0.45, 0.4, 1.1] as Vec3,
      group: `ear ${side}`,
    })),
  ],
  tubes: (pose) => SIDES.flatMap((side) => wing(pose, side).bones),
  sheets: (pose) => SIDES.map((side) => wing(pose, side).membrane),
  ...NO_LEGS,
  fur: "fur",
  footPart: "fur",
  shade: (part, band) => {
    if (part === "membrane") return [8, 2, 0][band]!;
    if (part === "finger") return [2, 0, 0][band]!;
    if (part === "face") return [4, 2, 0][band]!;
    return [4, 0, 0][band]!;
  },
  marks,
  stepMs: 110,
  poses: DROP_PX.map((dropPx, quarter) => ({
    swing: [0, 0, 0, 0],
    dropPx,
    lifts: false,
    phase: quarter / QUARTERS,
  })),
  walk: [0, 1, 2, 3],
  lines: 1,
  frame: { cells: 4, base: 2 },
};
