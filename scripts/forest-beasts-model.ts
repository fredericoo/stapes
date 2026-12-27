import { type Beast } from "./quadruped-caster";
import { wolfBeast } from "./wolf-model";

type BoarPart = "coat" | "ridge" | "snout" | "disc" | "leg" | "hoof" | "ear";

/**
 * A wild boar: a wedge, deepest at the shoulders under a dark bristled ridge,
 * narrowing through a low-slung head to a long snout with a flat disc at the
 * end. The rump is lower and smaller than the shoulders, and the legs are
 * short and thin under all that weight.
 */
export const BOAR: Beast<BoarPart> = {
  id: "boar",
  name: "Boar",
  size: 1,
  topPx: 11,
  trunk: [
    { part: "coat", at: [-3.4, 0, 4.4], radii: [2.6, 2.4, 1.9] },
    { part: "coat", at: [-1, 0, 5.0], radii: [3.0, 2.7, 2.3] },
    {
      part: "coat",
      at: [1.8, 0, 5.6],
      radii: [2.6, 2.7, 2.9],
      marking: (_along, across, up) => (up > 7.2 && Math.abs(across) < 1.2 ? "ridge" : null),
    },
    { part: "coat", at: [4.4, 0, 4.3], radii: [1.9, 1.9, 2.0] },
    { part: "ear", at: [3.7, -1.3, 6.4], radii: [0.6, 0.6, 0.8] },
    { part: "ear", at: [3.7, 1.3, 6.4], radii: [0.6, 0.6, 0.8] },
    { part: "snout", at: [6.3, 0, 3.5], radii: [1.5, 1.05, 1.05] },
    { part: "disc", at: [7.6, 0, 3.5], radii: [0.45, 0.95, 0.9] },
  ],
  legs: [
    [2.2, 1.5],
    [2.2, -1.5],
    [-3.4, 1.5],
    [-3.4, -1.5],
  ],
  hipUp: 4.2,
  thigh: 1.15,
  knee: 0.8,
  foot: 0.8,
  footShare: 0.25,
  fur: "leg",
  footPart: "hoof",
  stride: 1.3,
  shade: (part, band) => {
    if (part === "disc") return 14;
    if (part === "hoof") return 0;
    if (part === "ridge") return [0, 0, 0][band]!;
    if (part === "snout") return [22, 8, 4][band]!;
    if (part === "ear" || part === "leg") return [2, 0, 0][band]!;
    return [22, 8, 2][band]!;
  },
  marks: [
    { at: [4.8, 1.2, 5.1], index: 0, side: [0.5, 1, 0.3] },
    { at: [4.8, -1.2, 5.1], index: 0, side: [0.5, -1, 0.3] },
    { at: [6.6, 1.2, 3.9], index: 28, side: [0.2, 1, 0.3] },
    { at: [6.6, -1.2, 3.9], index: 28, side: [0.2, -1, 0.3] },
  ],
  stepMs: 110,
};

type RaccoonPart =
  | "coat"
  | "tail"
  | "belly"
  | "face"
  | "mask"
  | "muzzle"
  | "nose"
  | "ear"
  | "leg"
  | "paw"
  | "ring";

/** The ringed tail: a dark band every this many pixels along it. */
const RING_PX = 1.2;

function ringed(along: number): RaccoonPart | null {
  return Math.floor(-along / RING_PX) % 2 === 0 ? "ring" : null;
}

/**
 * A raccoon: a hunched grey body higher at the rump than the shoulders, a
 * broad head with a pale muzzle and the black mask across the eyes, and a
 * bushy tail as long as the body in dark rings. Lower than the boar, about a
 * cat's size.
 */
export const RACCOON: Beast<RaccoonPart> = {
  id: "raccoon",
  name: "Raccoon",
  size: 1.2,
  topPx: 9,
  trunk: [
    { part: "tail", at: [-7.0, 0, 4.4], radii: [1.0, 1.0, 1.0], marking: ringed },
    { part: "tail", at: [-5.6, 0, 4.0], radii: [1.3, 1.2, 1.2], marking: ringed },
    { part: "tail", at: [-4.0, 0, 3.5], radii: [1.4, 1.3, 1.3], marking: ringed },
    { part: "coat", at: [-1.5, 0, 3.1], radii: [2.1, 1.9, 1.8] },
    {
      part: "coat",
      at: [0.9, 0, 2.8],
      radii: [1.9, 1.8, 1.7],
      marking: (_along, _across, up) => (up < 1.6 ? "belly" : null),
    },
    {
      part: "face",
      at: [2.9, 0, 3.0],
      radii: [1.4, 1.6, 1.4],
      marking: (along, _across, up) => (along > 3.0 && up > 2.7 && up < 3.6 ? "mask" : null),
    },
    { part: "ear", at: [2.5, -1.1, 4.3], radii: [0.5, 0.5, 0.6] },
    { part: "ear", at: [2.5, 1.1, 4.3], radii: [0.5, 0.5, 0.6] },
    { part: "muzzle", at: [4.2, 0, 2.6], radii: [0.9, 0.75, 0.7] },
    { part: "nose", at: [5.0, 0, 2.7], radii: [0.4, 0.4, 0.4] },
  ],
  legs: [
    [1.2, 1.1],
    [1.2, -1.1],
    [-2.3, 1.1],
    [-2.3, -1.1],
  ],
  hipUp: 2.4,
  thigh: 0.85,
  knee: 0.6,
  foot: 0.6,
  footShare: 0.35,
  fur: "leg",
  footPart: "paw",
  stride: 0.9,
  shade: (part, band) => {
    if (part === "nose" || part === "mask" || part === "paw") return 0;
    if (part === "ring") return [1, 0, 0][band]!;
    if (part === "tail") return [27, 25, 22][band]!;
    if (part === "muzzle" || part === "face") return [28, 27, 25][band]!;
    if (part === "ear") return [22, 4, 1][band]!;
    if (part === "belly") return [22, 8, 4][band]!;
    if (part === "leg") return [4, 1, 0][band]!;
    return [22, 8, 4][band]!;
  },
  marks: [],
  stepMs: 90,
};

/** Grey, with a darker saddle and amber eyes; `generate:snow-beasts` casts the same wolf in snow colours. */
export const WOLF = wolfBeast("wolf", "Wolf", {
  coat: [25, 22, 8],
  saddle: [22, 8, 4],
  pale: [28, 27, 25],
  leg: [22, 8, 4],
  eye: 19,
});
