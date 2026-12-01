import { type Box, boxAround, heightsInBox, round } from "./model-box";
import { firstOnRay, marchHeights, stepsWithin } from "./ray-march";

export type Vec3 = [number, number, number];

/** A tapered capsule: a limb, a pad, a stem, anything round along a line. */
export type Capsule = { from: Vec3; to: Vec3; radiusFrom: number; radiusTo: number };

/** `at` is the point the ray met, in the same pixels as the limb. */
export type Hit<L extends Capsule> = { normal: Vec3; limb: L; at: Vec3 };

/**
 * Where the standing cell sits in the sprite and how high the ray starts. A
 * point is given in pixels of its own cell, `z` up, so `groundPx` is the
 * sprite pixel the cell's north-west corner is drawn at.
 */
export type Projection = { spritePx: number; groundPx: number; topPx: number };

const SUPERSAMPLE = 3;
const MARCH_STEP_PX = 1 / 32;

/** A limb thinner than a pixel still draws when a quarter of the pixel's samples meet it. */
const COVERAGE_SHARE = 1 / 4;

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function scale(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

/** `Math.hypot` guards against overflow these sizes never reach, and costs several times more on the casters' hottest path. */
export function length(a: Vec3): number {
  return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
}

export function normalise(a: Vec3): Vec3 {
  return scale(a, 1 / length(a));
}

type Bounded<L extends Capsule> = { limb: L; box: Box };

/** The nearest point on a limb's axis to `p`, when `p` is inside the tapered capsule round it, or null. */
function insideLimb(limb: Capsule, p: Vec3): Vec3 | null {
  const { from, to } = limb;
  const d0 = to[0] - from[0];
  const d1 = to[1] - from[1];
  const d2 = to[2] - from[2];
  const rel0 = p[0] - from[0];
  const rel1 = p[1] - from[1];
  const rel2 = p[2] - from[2];
  const lengthSq = d0 ** 2 + d1 ** 2 + d2 ** 2;
  const t = Math.max(0, Math.min(1, (rel0 * d0 + rel1 * d1 + rel2 * d2) / lengthSq));
  const axis0 = from[0] + d0 * t;
  const axis1 = from[1] + d1 * t;
  const axis2 = from[2] + d2 * t;
  const radius = limb.radiusFrom + (limb.radiusTo - limb.radiusFrom) * t;
  const off0 = p[0] - axis0;
  const off1 = p[1] - axis1;
  const off2 = p[2] - axis2;
  /** Written as a negated `>=` so a zero-length limb, whose `t` is NaN, misses as it always has. */
  if (!(radius - Math.sqrt(off0 * off0 + off1 * off1 + off2 * off2) >= 0)) return null;
  return [axis0, axis1, axis2];
}

function bounded<L extends Capsule>(limb: L): Bounded<L> {
  const reach = round(Math.max(limb.radiusFrom, limb.radiusTo));
  return {
    limb,
    box: boxAround([
      { at: limb.from, r: reach },
      { at: limb.to, r: reach },
    ]),
  };
}

/**
 * Walks the view ray down from `topPx`. A point at height `z` is drawn `z`
 * pixels up and to the left of where it stands, so the ray through sprite
 * pixel `u, v` meets `u - groundPx + z, v - groundPx + z` at that height.
 * Only the heights where the ray passes a limb's box are walked, and only
 * the limbs whose box it is in at that height are tested.
 */
function castRay<L extends Capsule>(
  limbs: readonly Bounded<L>[],
  projection: Projection,
  heights: Float64Array,
  u: number,
  v: number,
): Hit<L> | null {
  const { groundPx } = projection;
  const x = u - groundPx;
  const y = v - groundPx;
  const spans = limbs.map(({ box }) => heightsInBox(box, x, y));
  const low = Math.min(...spans.map(([from, to]) => (from > to ? Infinity : from)));
  const high = Math.max(...spans.map(([from, to]) => (from > to ? -Infinity : to)));
  const [first, end] = stepsWithin(heights, low, high);
  return firstOnRay(end - first, (step) => {
    const z = heights[first + step]!;
    const p: Vec3 = [x + z, y + z, z];
    for (let i = 0; i < limbs.length; i++) {
      const [from, to] = spans[i]!;
      if (z < from || z > to) continue;
      const { limb } = limbs[i]!;
      const axis = insideLimb(limb, p);
      if (axis)
        return { limb, at: p, normal: normalise([p[0] - axis[0], p[1] - axis[1], p[2] - axis[2]]) };
    }
    return null;
  });
}

function samplePixel<L extends Capsule>(
  limbs: readonly Bounded<L>[],
  projection: Projection,
  heights: Float64Array,
  shade: (hit: Hit<L>) => number,
  u: number,
  v: number,
): number | null {
  const votes = new Map<number, number>();
  let hits = 0;
  for (let j = 0; j < SUPERSAMPLE; j++) {
    for (let i = 0; i < SUPERSAMPLE; i++) {
      const hit = castRay(
        limbs,
        projection,
        heights,
        u + (i + 0.5) / SUPERSAMPLE,
        v + (j + 0.5) / SUPERSAMPLE,
      );
      if (!hit) continue;
      hits++;
      const index = shade(hit);
      votes.set(index, (votes.get(index) ?? 0) + 1);
    }
  }
  if (hits < SUPERSAMPLE * SUPERSAMPLE * COVERAGE_SHARE) return null;
  return [...votes].sort((a, b) => b[1] - a[1])[0]![0];
}

/**
 * Casts every pixel of a square sprite through the game's projection and
 * hands each one a limb covers to `paintAt`, with the palette index `shade`
 * chose for it. An earlier limb in the list wins where two meet at one height.
 */
export function castSprite<L extends Capsule>(
  limbs: readonly L[],
  projection: Projection,
  shade: (hit: Hit<L>) => number,
  paintAt: (u: number, v: number, index: number) => void,
) {
  const boxes = limbs.map(bounded);
  const heights = marchHeights(projection.topPx, MARCH_STEP_PX, (z) => z > 0);
  for (let v = 0; v < projection.spritePx; v++) {
    for (let u = 0; u < projection.spritePx; u++) {
      const index = samplePixel(boxes, projection, heights, shade, u, v);
      if (index !== null) paintAt(u, v, index);
    }
  }
}
