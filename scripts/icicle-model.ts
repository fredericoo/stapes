import type { Vec3 } from "./limb-caster";
import type { Beast } from "./quadruped-caster";

/** Each spike's foot on the ground, its radius there, and its tip. */
const SPIKES: { foot: [number, number]; r: number; tip: Vec3 }[] = [
  { foot: [-0.5, -0.3], r: 2.3, tip: [-0.9, -0.5, 9] },
  { foot: [1.2, 1.2], r: 1.8, tip: [2.0, 1.8, 5.6] },
  { foot: [-1.4, 2.0], r: 1.3, tip: [-2.0, 2.8, 3.6] },
  { foot: [1.4, -1.7], r: 1.2, tip: [2.1, -2.5, 3.2] },
];

/** Ice thrown up out of the ground. The spikes are its legs, because legs are cut off at the ground. */
export const ICICLE: Beast<"ice"> = {
  id: "icicle",
  name: "Icicle",
  size: 1,
  topPx: 10,
  trunk: [],
  legs: SPIKES.map(({ foot }) => foot),
  limb: (leg) => {
    const { foot, r, tip } = SPIKES[leg]!;
    return [
      { at: [foot[0], foot[1], 0], r },
      { at: tip, r: 0.2 },
    ];
  },
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  fur: "ice",
  footPart: "ice",
  stride: 0,
  shade: (_part, band) => [29, 30, 24, 28][band]!,
  marks: [],
  stepMs: 200,
  poses: [{ swing: [0, 0, 0, 0], dropPx: 0, lifts: false }],
  walk: [0],
  lines: 1.5,
  gloss: 0.93,
};
