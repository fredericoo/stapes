import type { Material } from "../prop-model";

/** The wood of the furniture, by how bright it is. */
export const PLANK: Material = [18, 13, 11];
export const WOOD: Material = [13, 11, 3];
export const WOOD_DARK: Material = [11, 3, 2];

export const IRON: Material = [22, 8, 4];
export const STEEL: Material = [27, 25, 22];
export const STONE: Material = [25, 22, 8];
export const WHITE: Material = [28, 27, 25];
export const BONE: Material = [28, 27, 25];
export const GOLD: Material = [19, 17, 13, 28];
export const DARK: Material = [2, 0, 0];

/** The same palette entry however the light falls, for a glow, a pattern or a drawn line. */
export const flat = (index: number): Material => [index, index, index];
export const LINE = flat(0);
