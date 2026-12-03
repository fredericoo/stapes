import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Mark, Tube } from "./quadruped-caster";

type CatPart = "coat" | "muzzle" | "ear" | "leg" | "paw" | "stripe" | "nose";

type Ramp = [number, number, number];

/** Palette indices for each part, lit band first. `bib` paints the chest and the lower face in the muzzle's colours. */
export type Coat = { fur: Ramp; stripe: Ramp; muzzle: Ramp; paw?: number; bib?: boolean };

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
