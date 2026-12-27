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

type Leaves = { ground: Material; flecks: readonly number[] };

/** Leaves from the ones that catch the sun to the ones underneath, with the colours of the flecks on each. */
export type Foliage = readonly [Leaves, Leaves, Leaves];

export const GREEN: Foliage = [
  { ground: [16, 15, 6], flecks: [20, 6, 15, 15] },
  { ground: [15, 15, 6], flecks: [16, 16, 6] },
  { ground: [6, 6, 5], flecks: [15, 16, 5] },
];

export const BRIGHT_GREEN: Foliage = [
  { ground: [20, 16, 6], flecks: [16, 16, 15, 6] },
  { ground: [16, 15, 6], flecks: [20, 6, 15, 6] },
  { ground: [15, 6, 5], flecks: [16, 6, 5] },
];

/** The deep woods, in shade even at noon. */
export const DARK_GREEN: Foliage = [
  { ground: [15, 6, 5], flecks: [16, 6, 5, 6] },
  { ground: [6, 6, 5], flecks: [5, 15, 5] },
  { ground: [6, 5, 0], flecks: [0, 6, 6] },
];

type Crown = {
  centre: Vec3;
  radii: Vec3;
  /** How many bundles of leaves lie over the crown, and how large each is. */
  bundles: number;
  bundle: number;
  seed: number;
  flecks?: number;
  /** How squarely leaves must face the sun to be the light ones, from 0 to 1. */
  sunny?: number;
  /** How far down each fleck runs, for leaves that hang. */
  strand?: number;
};

type Ball = { at: Vec3; radii: Vec3 };

const SUN: Vec3 = normalise([-0.6, 0.45, 0.75]);

function covers({ at, radii }: Ball, [x, y, z]: Vec3): boolean {
  return Math.hypot((x - at[0]) / radii[0], (y - at[1]) / radii[1], (z - at[2]) / radii[2]) < 0.97;
}

/** Towards the camera, which looks north-west and down. Nothing that grows is ever turned. */
const VIEWER: Vec3 = normalise([1, 1, 1]);

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Bundles of leaves spread evenly over a dark core, lighter where they face the sun, with single leaves picked out on them. */
export function crown(
  m: PropModel,
  { centre, radii, bundles, bundle, seed, flecks = 9, strand = 1, sunny = 0.45 }: Crown,
  foliage: Foliage,
) {
  const rand = random(seed);
  m.ball(centre, times(radii, 0.8), foliage[2].ground);
  const spin = rand() * Math.PI * 2;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const placed: (Ball & { leaves: Leaves })[] = [];
  for (let i = 0; i < bundles; i++) {
    const z = 1 - (2 * (i + 0.5)) / bundles;
    const ring = Math.sqrt(1 - z * z);
    const angle = i * golden + spin + (rand() - 0.5) * 0.5;
    const way: Vec3 = [Math.cos(angle) * ring, Math.sin(angle) * ring, z];
    const sun = dot(way, SUN);
    const leaves = foliage[sun > sunny ? 0 : sun > -0.35 ? 1 : 2];
    const size = bundle * (0.85 + rand() * 0.3);
    const at = plus(centre, [way[0] * radii[0], way[1] * radii[1], way[2] * radii[2]]);
    const ball: Vec3 = [size, size, size * 0.85];
    m.ball(at, ball, leaves.ground);
    placed.push({ at, radii: ball, leaves });
  }
  const loose = random(seed + 1);
  for (const { at, radii: size, leaves } of placed) {
    for (let i = 0; i < flecks; i++) {
      const up = loose() * 1.7 - 0.7;
      const flat = Math.sqrt(1 - up * up);
      const angle = loose() * Math.PI * 2;
      const way: Vec3 = [Math.cos(angle) * flat, Math.sin(angle) * flat, up];
      if (dot(way, VIEWER) < 0) continue;
      const colour = leaves.flecks[Math.floor(loose() * leaves.flecks.length)]!;
      for (let down = 0; down < strand; down++) {
        const leaf = plus(at, [
          way[0] * size[0] * 1.03,
          way[1] * size[1] * 1.03,
          way[2] * size[2] * 1.03 - down,
        ]);
        if (!placed.some((other) => covers(other, leaf))) m.pixel(leaf, colour, way);
      }
    }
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
