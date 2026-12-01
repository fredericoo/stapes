import type { Vec3 } from "./limb-caster";

/** A box round everything a sampler can hit, in its own `along`, `across`, `up`. */
export type Box = { min: Vec3; max: Vec3 };

/** Rounding in the sampler's own arithmetic must never put a hit just outside its box. */
const BOX_MARGIN = 1e-6;

export function boxAround(spheres: { at: Vec3; r: Vec3 }[]): Box {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (const { at, r } of spheres) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, at[k]! - r[k]! - BOX_MARGIN);
      max[k] = Math.max(max[k]!, at[k]! + r[k]! + BOX_MARGIN);
    }
  }
  return { min, max };
}

export const round = (r: number): Vec3 => [r, r, r];

export function inBox({ min, max }: Box, along: number, across: number, up: number): boolean {
  return (
    along >= min[0] &&
    along <= max[0] &&
    across >= min[1] &&
    across <= max[1] &&
    up >= min[2] &&
    up <= max[2]
  );
}

/**
 * Two points with no radius whose box is `box` again, so one box can go into
 * a larger one. A box round nothing has none: its infinite corners would make
 * the larger box infinite, and NaN once it is turned to face another way.
 */
export function boxCorners({ min, max }: Box): { at: Vec3; r: Vec3 }[] {
  if (min[0] > max[0]) return [];
  return [
    { at: min, r: round(0) },
    { at: max, r: round(0) },
  ];
}

/**
 * The heights at which the ray meeting `x + z, y + z, z` is inside `box`:
 * each axis of the box admits one range of heights, and the ray is inside
 * where the three overlap. Empty when `low` is above `high`.
 */
export function heightsInBox({ min, max }: Box, x: number, y: number): [number, number] {
  return [Math.max(min[0] - x, min[1] - y, min[2]), Math.min(max[0] - x, max[1] - y, max[2])];
}

export function scaleBox({ min, max }: Box, scale: number): Box {
  return {
    min: [min[0] * scale, min[1] * scale, min[2] * scale],
    max: [max[0] * scale, max[1] * scale, max[2] * scale],
  };
}
