import type { Vec3 } from "../../limb-caster";
import { type Material, type PartOptions, PropModel } from "../../prop-model";

export const BARE: PartOptions = { bare: true };

export const model = () => new PropModel();

/** One colour on every side. */
export const flat = (index: number): Material => [index, index, index];

/** Mulberry32: the same seed grows the same plant on every bake. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const plus = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const times = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];

export function normalise(v: Vec3): Vec3 {
  return times(v, 1 / Math.hypot(...v));
}

/** Where a point on a circle round the middle of the cell is. */
export const around = (angle: number, reach: number, z = 0): Vec3 => [
  Math.cos(angle) * reach,
  Math.sin(angle) * reach,
  z,
];

/** Leaves from the ones that catch the sun to the ones underneath. */
export type Foliage = readonly [Material, Material, Material];

export const GREEN: Foliage = [
  [20, 16, 6],
  [16, 15, 6],
  [15, 6, 5],
];

/** The deep woods, in shade even at noon. */
export const DARK_GREEN: Foliage = [
  [15, 6, 5],
  [6, 6, 5],
  [6, 5, 0],
];

type Crown = {
  centre: Vec3;
  radii: Vec3;
  /** How many bundles of leaves lie over the crown, and how large each is. */
  bundles: number;
  bundle: number;
  seed: number;
};

const SUN: Vec3 = normalise([-0.6, 0.45, 0.75]);

/** A dark core under bundles of leaves spread evenly over it, lighter where they face the sun. */
export function crown(
  m: PropModel,
  { centre, radii, bundles, bundle, seed }: Crown,
  [lit, middle, under]: Foliage,
) {
  const rand = random(seed);
  m.ball(centre, times(radii, 0.8), under);
  const spin = rand() * Math.PI * 2;
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < bundles; i++) {
    const z = 1 - (2 * (i + 0.5)) / bundles;
    const ring = Math.sqrt(1 - z * z);
    const angle = i * golden + spin + (rand() - 0.5) * 0.5;
    const way: Vec3 = [Math.cos(angle) * ring, Math.sin(angle) * ring, z];
    const sun = way[0] * SUN[0] + way[1] * SUN[1] + way[2] * SUN[2];
    const leaves = sun > 0.45 ? lit : sun > -0.35 ? middle : under;
    const size = bundle * (0.85 + rand() * 0.3);
    m.ball(
      plus(centre, [way[0] * radii[0], way[1] * radii[1], way[2] * radii[2]]),
      [size, size, size * 0.85],
      leaves,
    );
  }
}

/** One model for each picture a scattered tile can draw. */
export function perFace(
  id: string,
  count: number,
  build: (face: number) => PropModel,
): Record<string, PropModel> {
  return Object.fromEntries(Array.from({ length: count }, (_, i) => [`${id}#${i}`, build(i)]));
}
