import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Pose } from "./quadruped-caster";

/** What a ray met: fur, the bare skin of the hands, feet and face, or a horn. */
export type Part = "fur" | "skin" | "horn";

/**
 * A body part in the yeti's own frame: `x` to its right hand, `y` ahead of
 * it, `z` up, in pixels from the middle of the cell it stands in. A part is a
 * rounded cone from `a` to `b`, or a ball when the two are one point. `limb`
 * names the parts whose fur runs together into one shape.
 */
export type Bone = {
  a: Vec3;
  b: Vec3;
  ra: number;
  rb: number;
  part: Part;
  limb: number;
  squash?: Vec3;
};

/** `step` is -1, 0 or 1: the left leg ahead, standing, or the right leg ahead. The arms swing against the legs. */
export function yetiBones(step: number): Bone[] {
  const stride = 1.9 * step;
  const swing = -1.5 * step;
  const bob = step === 0 ? 0 : -0.4;
  const bones: Bone[] = [];
  const add = (limb: number, part: Part, a: Vec3, b: Vec3, ra: number, rb: number, squash?: Vec3) =>
    bones.push({ a, b, ra, rb, part, limb, squash });

  add(0, "fur", [0, -0.6, 5 + bob], [0, -0.6, 5 + bob], 3.8, 3.8);
  add(0, "fur", [0, -0.4, 6.2 + bob], [0, 1.2, 9.6 + bob], 4.6, 5);
  add(0, "fur", [0, -1.2, 11 + bob], [0, -1.2, 11 + bob], 3.4, 3.4);
  add(0, "fur", [-5.6, 0.8, 10 + bob], [5.6, 0.8, 10 + bob], 3.1, 3.1);

  add(1, "fur", [0, 3.5, 11.3 + bob], [0, 3.5, 11.3 + bob], 2.9, 2.9);
  add(1, "fur", [0, 4.9, 10.2 + bob], [0, 4.9, 10.2 + bob], 1.9, 1.9);
  for (const side of [-1, 1]) {
    add(1, "horn", [1.9 * side, 3.2, 13.2 + bob], [3.9 * side, 3.6, 15.6 + bob], 1, 0.35);
  }

  for (const side of [-1, 1]) {
    const reach = swing * side;
    const limb = side > 0 ? 3 : 2;
    const elbow: Vec3 = [9.6 * side, 1 + reach * 0.5, 7 + bob];
    const wrist: Vec3 = [8.6 * side, 4.6 + reach, 3.4];
    add(limb, "fur", [6.2 * side, 0.8, 10 + bob], elbow, 2.7, 2.4);
    add(limb, "fur", elbow, wrist, 2.5, 3.1);
    add(limb, "skin", [8.4 * side, 5.6 + reach, 2.4], [8.4 * side, 5.6 + reach, 2.4], 2.5, 2.5);
  }

  for (const side of [-1, 1]) {
    const pace = stride * side;
    const limb = side > 0 ? 5 : 4;
    add(limb, "fur", [3 * side, -0.4, 5 + bob], [3.8 * side, 0.3 + pace, 2.2], 2.8, 2.4);
    add(limb, "skin", [3.9 * side, 2 + pace, 1], [3.9 * side, 2 + pace, 1], 1, 1, [2.1, 3, 1.2]);
  }
  return bones.map((bone) => ({
    ...bone,
    a: grown(bone.a),
    b: grown(bone.b),
    ra: bone.ra * YETI_SCALE,
    rb: bone.rb * YETI_SCALE,
    squash: bone.squash && grown(bone.squash),
  }));
}

/** The bones are written at the size of a tall man and the yeti is this much bigger, which is about the cyclops's bulk. */
export const YETI_SCALE = 1.1;

function grown(v: Vec3): Vec3 {
  return [v[0] * YETI_SCALE, v[1] * YETI_SCALE, v[2] * YETI_SCALE];
}

/**
 * The face is the part of the head that turns this far towards `ahead`, below
 * `top`, a height in the bones' own size. It is bare skin and nothing else:
 * at this size a dark face reads as one, and eyes drawn on it do not.
 */
export const FACE = { turn: 0.3, top: 13.1 };

const STEPS = [0, 1, -1];
const HEAD = 1;

const bonesOf = (pose: Pose) => yetiBones(pose.swing[0]);
/** A bone counts `x` to the right and `y` ahead; a beast counts along itself first. */
const turned = ([x, y, z]: Vec3): Vec3 => [y, x, z];
const isBall = ({ a, b }: Bone) => a.every((n, i) => n === b[i]);

function ball({ a, ra, part, limb, squash }: Bone): Ellipsoid<Part> {
  return {
    part,
    at: turned(a),
    radii: squash ? turned(squash) : [ra, ra, ra],
    group: `limb ${limb}`,
    marking:
      limb === HEAD
        ? (along, _across, up) =>
            (along - a[1]) / ra > FACE.turn && up < FACE.top * YETI_SCALE ? "skin" : null
        : undefined,
  };
}

/** The bones of the yeti's sprite as a beast, for `bake:bodies`. Its fur is smooth, without the sprite's noise. */
export const YETI: Beast<Part> = {
  id: "yeti",
  name: "Yeti",
  size: 1,
  topPx: 20,
  trunk: (pose) => bonesOf(pose).filter(isBall).map(ball),
  tubes: (pose) =>
    bonesOf(pose)
      .filter((bone) => !isBall(bone))
      .map(({ a, b, ra, rb, part, limb }) => ({
        points: [
          { at: turned(a), r: ra },
          { at: turned(b), r: rb },
        ],
        part: () => part,
        group: () => `limb ${limb}`,
      })),
  legs: [],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  fur: "fur",
  footPart: "skin",
  stride: 0,
  shade: (part, band) => {
    if (part === "skin") return [23, 7, 5][band]!;
    if (part === "horn") return [29, 30, 24][band]!;
    return [28, 27, 25][band]!;
  },
  marks: (pose) => {
    const face = bonesOf(pose).filter(({ limb, part }) => limb === HEAD && part === "fur")[0]!;
    return [1, -1].map((side) => ({
      at: [face.a[1] + face.ra * 0.85, 1.4 * side, face.a[2] + 1],
      index: 29,
      side: [1, 0.3 * side, 0.2],
    }));
  },
  stepMs: 240,
  poses: STEPS.map((step) => ({ swing: [step, 0, 0, 0], dropPx: 0, lifts: false })),
  walk: [1, 0, 2, 0],
  lines: 2,
};
