import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Mark, Tube } from "./quadruped-caster";

type CatPart = "coat" | "muzzle" | "ear" | "leg" | "paw" | "stripe" | "nose";

type Ramp = [number, number, number];

/** Palette indices for each part, lit band first. `bib` paints the chest and the lower face in the muzzle's colours. `eye` is dark when absent. */
export type Coat = {
  fur: Ramp;
  stripe: Ramp;
  muzzle: Ramp;
  paw?: number;
  bib?: boolean;
  eye?: number;
};

/** Each coat and every tile drawn in it: the shared cat, the coat's own tile and the named cats that wear it. */
export const COATS: { coat: Coat; tiles: string[] }[] = [
  {
    coat: { fur: [19, 18, 13], stripe: [13, 11, 3], muzzle: [28, 19, 18] },
    tiles: ["cat", "cat-biscuit"],
  },
  {
    coat: { fur: [8, 4, 2], stripe: [2, 0, 0], muzzle: [8, 4, 2], eye: 21 },
    tiles: ["cat-black", "cat-soot"],
  },
  {
    coat: { fur: [27, 25, 22], stripe: [22, 8, 4], muzzle: [28, 27, 25] },
    tiles: ["cat-grey", "cat-captain"],
  },
  {
    coat: { fur: [28, 27, 25], stripe: [27, 25, 22], muzzle: [28, 28, 27] },
    tiles: ["cat-white"],
  },
  {
    coat: { fur: [13, 11, 3], stripe: [3, 2, 0], muzzle: [18, 13, 11] },
    tiles: ["cat-brown"],
  },
  {
    coat: { fur: [28, 19, 18], stripe: [18, 13, 11], muzzle: [28, 28, 19] },
    tiles: ["cat-cream", "cat-ghee"],
  },
  {
    coat: { fur: [8, 4, 2], stripe: [2, 0, 0], muzzle: [28, 28, 27], paw: 28, bib: true, eye: 20 },
    tiles: ["cat-tuxedo", "cat-nettle"],
  },
  {
    coat: { fur: [25, 22, 7], stripe: [7, 4, 4], muzzle: [27, 25, 22] },
    tiles: ["cat-blue"],
  },
];

/** Stripes across the back only, so the flanks keep the coat's own colour. */
function tabby(bib: boolean) {
  return (along: number, _across: number, up: number): CatPart | null => {
    if (bib && up < 3.0 && along > 1.0) return "muzzle";
    return up > 2.8 && Math.floor((along + 10) / 1.1) % 2 === 0 ? "stripe" : null;
  };
}

/**
 * The rump sits higher than the shoulders, as a cat's does when it walks.
 * The head is its own `lines` group so an outline separates it from the
 * shoulders it overlaps when the cat faces south or east. `headBack` moves
 * the head towards the body by whole pixels.
 */
function catTrunk(headBack: number, bib: boolean): Ellipsoid<CatPart>[] {
  const head = (at: Vec3): Vec3 => [at[0] - headBack, at[1], at[2]];
  return [
    { part: "coat", at: [-1.8, 0, 3.1], radii: [1.9, 1.4, 1.3], marking: tabby(false) },
    { part: "coat", at: [0.6, 0, 2.9], radii: [1.8, 1.35, 1.3], marking: tabby(bib) },
    {
      part: "coat",
      at: head([3.2, 0, 3.6]),
      radii: [1.15, 1.3, 1.1],
      group: "head",
      marking: (along, _across, up) =>
        bib && up < 3.6 && along > 3.2 - headBack ? "muzzle" : null,
    },
    { part: "muzzle", at: head([4.2, 0, 3.3]), radii: [0.55, 0.65, 0.5], group: "head" },
    { part: "ear", at: head([3.1, 0.85, 4.9]), radii: [0.4, 0.4, 0.65], group: "head" },
    { part: "ear", at: head([3.1, -0.85, 4.9]), radii: [0.4, 0.4, 0.65], group: "head" },
  ];
}

/**
 * Each tail suits only some facings, because the projection carries height
 * up and to the left. Seen from behind, a tail that rises steeply is carried
 * out to the left of the body, and going west it stands above the rump. Seen
 * going south or east, the same tail is drawn as a diagonal as long as the
 * body, so those facings get the same rise cut shorter.
 */
const RISING_TAIL: [Vec3, number][] = [
  [[-3.4, 0, 3.4], 0.42],
  [[-4.5, 0, 4.9], 0.4],
  [[-5.4, 0, 6.5], 0.38],
  [[-5.6, 0, 7.8], 0.38],
];

const MODEL_TAIL: [Vec3, number][] = [
  [[-3.4, 0, 3.6], 0.45],
  [[-4.6, 0, 4.4], 0.4],
  [[-5.0, 0, 5.8], 0.38],
  [[-4.7, 0, 7.0], 0.38],
];

const SHORT_TAIL: [Vec3, number][] = [
  [[-3.4, 0, 3.4], 0.42],
  [[-4.5, 0, 4.9], 0.48],
  [[-5.2, 0, 6.1], 0.5],
];

function catTail(points: [Vec3, number][]): Tube<CatPart>[] {
  return [
    {
      points: points.map(([at, r]) => ({ at, r })),
      part: () => "stripe",
      group: () => "tail",
    },
  ];
}

const CAT_MARKS: Mark[] = [1, -1].map((s) => ({
  at: [4.1, 0.6 * s, 4.0] as Vec3,
  index: 0,
  side: [1, 0.5 * s, 0.2] as Vec3,
}));

function tabbyCat(
  id: string,
  coat: Coat,
  tail: [Vec3, number][],
  headBack: number,
): Beast<CatPart> {
  return {
    id,
    name: id,
    size: 0.8,
    topPx: 10,
    trunk: catTrunk(headBack, coat.bib ?? false),
    legs: [
      [1.4, 0.8],
      [1.4, -0.8],
      [-2.4, 0.8],
      [-2.4, -0.8],
    ],
    hipUp: 2.2,
    thigh: 0.55,
    knee: 0.45,
    foot: 0.45,
    footShare: 0.3,
    fur: "leg",
    footPart: "paw",
    stride: 1.0,
    lines: 2,
    shade: (part, band) => {
      if (part === "nose") return 14;
      if (part === "paw") return coat.paw ?? coat.fur[1];
      if (part === "stripe") return coat.stripe[band]!;
      if (part === "muzzle") return coat.muzzle[band]!;
      return coat.fur[band]!;
    },
    tubes: () => catTail(tail),
    marks: CAT_MARKS,
    stepMs: 150,
  };
}

/**
 * The cat is cast twice: facing south and east with a short tail, facing
 * north with the rising tail and the head a pixel nearer the body, where a
 * neck shows between them otherwise. Facing west is the north sprite
 * transposed, which the projection allows because it leans along the
 * diagonal; `generate-cats.ts` does the transposing.
 */
export function catCasts(id: string, coat: Coat) {
  return {
    southEast: tabbyCat(id, coat, SHORT_TAIL, 0),
    north: tabbyCat(id, coat, RISING_TAIL, 1),
  };
}

/**
 * The cat as `bake:bodies` draws it. A 3D model has no lean to work round, so
 * one tail suits every heading, and the head is larger and rounder than the
 * sprite's, which is a pixel wide seen from the front.
 */
export function catBeast(id: string, coat: Coat): Beast<CatPart> {
  const bib = coat.bib ?? false;
  const head = { group: "head" };
  const sides = [1, -1];
  return {
    ...tabbyCat(id, coat, RISING_TAIL, 0),
    size: 1,
    trunk: [
      { part: "coat", at: [-1.9, 0, 3.2], radii: [1.9, 1.5, 1.4], marking: tabby(false) },
      { part: "coat", at: [0.5, 0, 3.0], radii: [1.8, 1.4, 1.35], marking: tabby(bib) },
      {
        part: "coat",
        at: [2.7, 0, 4.6],
        radii: [1.5, 1.75, 1.45],
        ...head,
        marking: (_along, _across, up) => (bib && up < 4.4 ? "muzzle" : null),
      },
      { part: "muzzle", at: [4.0, 0, 4.1], radii: [0.6, 0.9, 0.6], ...head },
      ...sides.map((side): Ellipsoid<CatPart> => ({
        part: "ear",
        at: [2.5, 1.15 * side, 6.2],
        radii: [0.45, 0.5, 0.8],
        ...head,
      })),
    ],
    tubes: () => catTail(MODEL_TAIL),
    marks: sides.map((side) => ({
      at: [3.9, 0.95 * side, 4.9] as Vec3,
      index: coat.eye ?? 0,
      side: [1, 0.5 * side, 0.2] as Vec3,
    })),
  };
}
