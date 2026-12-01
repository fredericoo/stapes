import type { Beast, Ellipsoid } from "./quadruped-caster";

type SheepPart = "wool" | "curl" | "face" | "ear" | "leg" | "hoof";

const EYE = 19;

/** How far the whole body sits lower than a deer-shaped sheep would, so the legs come out short. */
const BODY_UP = 4.2;
const FLEECE_HALF_LENGTH = 3.9;
const FLEECE_HALF_WIDTH = 2.5;
const FLEECE_HALF_HEIGHT = 2.2;
/** The core sits this far inside the puffs, so they and not it make the outline. */
const CORE_INSET = 0.5;
const PUFF_RADIUS = 1.45;
const PUFF_RINGS = [-0.8, -0.4, 0, 0.4, 0.8];
const PUFFS_PER_RING = 8;
/** Cells of the curl pattern per unit of model; one in three is shaded darker. */
const CURL_SCALE = 1.6;

/**
 * Front right, front left, hind right, hind left: the front pair under the
 * shoulders, far enough back from the neck that a gap shows between them and
 * the head, and the hind pair under the rump.
 */
const LEGS: [number, number][] = [
  [2.0, 1.2],
  [2.0, -1.2],
  [-2.9, 1.2],
  [-2.9, -1.2],
];

/** Fleece hangs down over the top of each leg, so only the shin and hoof show dark. */
const BREECHES_UP = 3.0;
const BREECHES_RADIUS = 0.75;
const BREECHES_SPREAD = 1;

/**
 * A bit hash of the curl cell a point falls in, so the darker curls scatter
 * over the fleece without lining up into stripes.
 */
function curl(along: number, across: number, up: number): SheepPart | null {
  const [a, b, c] = [along, across, up].map((n) => Math.floor(n * CURL_SCALE));
  const hash = ((a! * 73856093) ^ (b! * 19349663) ^ (c! * 83492791)) >>> 0;
  return hash % 3 === 0 ? "curl" : null;
}

/**
 * Small balls of fleece standing out of the body's surface on four rings
 * round its length, which give the outline its lumps. The underside is
 * left smooth, as nothing sees it.
 */
function puffs(): Ellipsoid<SheepPart>[] {
  return PUFF_RINGS.flatMap((ring) =>
    Array.from({ length: PUFFS_PER_RING }, (_, i): Ellipsoid<SheepPart> | null => {
      const angle = (i / PUFFS_PER_RING) * Math.PI * 2 + ring;
      const reach = Math.sqrt(1 - ring * ring);
      const up = Math.sin(angle) * reach;
      if (up < -0.3) return null;
      return {
        part: "wool",
        at: [
          ring * FLEECE_HALF_LENGTH,
          Math.cos(angle) * reach * FLEECE_HALF_WIDTH,
          BODY_UP + up * FLEECE_HALF_HEIGHT,
        ],
        radii: [PUFF_RADIUS, PUFF_RADIUS, PUFF_RADIUS],
        marking: curl,
      };
    }).filter((puff) => puff !== null),
  );
}

/**
 * A sheep: a deep, lumpy fleece far wider than the stubby grey-brown legs
 * under it, a dark face carried low and forward out of the wool with a tuft of
 * fleece on the crown, and ears out to the sides. The fleece is white with
 * darker curls, lit from the south-west like everything else on the map and
 * shaded deep on its east side and underside.
 */
export const SHEEP: Beast<SheepPart> = {
  id: "sheep",
  name: "Sheep",
  size: 0.75,
  topPx: 16,
  trunk: [
    {
      part: "wool",
      at: [0, 0, BODY_UP],
      radii: [
        FLEECE_HALF_LENGTH - CORE_INSET,
        FLEECE_HALF_WIDTH - CORE_INSET,
        FLEECE_HALF_HEIGHT - CORE_INSET,
      ],
      marking: curl,
    },
    ...puffs(),
    ...LEGS.map(([along, across]): Ellipsoid<SheepPart> => ({
      part: "wool",
      at: [along, across * BREECHES_SPREAD, BREECHES_UP],
      radii: [BREECHES_RADIUS, BREECHES_RADIUS, BREECHES_RADIUS],
      marking: curl,
    })),
    { part: "ear", at: [4.6, -1.5, 5.0], radii: [0.45, 0.8, 0.35] },
    { part: "ear", at: [4.6, 1.5, 5.0], radii: [0.45, 0.8, 0.35] },
    { part: "face", at: [5.0, 0, 4.5], radii: [1.3, 1.0, 1.15] },
    { part: "face", at: [6.3, 0, 4.0], radii: [0.8, 0.7, 0.7] },
    { part: "wool", at: [4.4, 0, 5.7], radii: [0.9, 0.9, 0.55], marking: curl },
  ],
  legs: LEGS,
  hipUp: 2.2,
  thigh: 0.85,
  knee: 0.75,
  foot: 0.7,
  footShare: 0.3,
  fur: "leg",
  footPart: "hoof",
  stride: 0.8,
  shade: (part, band) => {
    if (part === "hoof") return 4;
    if (part === "wool") return [28, 25, 22][band]!;
    if (part === "curl") return [25, 22, 8][band]!;
    if (part === "leg") return [22, 8, 4][band]!;
    return [8, 4, 2][band]!;
  },
  marks: [
    { at: [5.7, 0.9, 4.9], index: EYE, side: [0.5, 1, 0.3] },
    { at: [5.7, -0.9, 4.9], index: EYE, side: [0.5, -1, 0.3] },
  ],
  stepMs: 120,
};
