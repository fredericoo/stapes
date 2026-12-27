/** `0` an ellipsoid, `1` a limb, `2` a flat triangle, `3` a single art pixel, `4` a box, `5` a flat-ended cone. */
export type PartShape = 0 | 1 | 2 | 3 | 4 | 5;

/** Palette entries in the light, side on, in shadow, and where a wet surface shines. */
export type Paint = readonly [number, number, number, number];

/** How finely a marked ellipsoid is painted, round it and from its lower end to its upper. */
export const BALL_SEGMENTS = 16;
export const BALL_RINGS = 10;

export type ModelPart = {
  shape: PartShape;
  /**
   * An index into the model's paints. A limb has one for each end, and a
   * marked ellipsoid one for each face, ring by ring from the bottom.
   */
  paint: number | readonly number[];
  /** How far along a limb the second paint starts. */
  split?: number;
  /** A leg, which is cut off at the ground. */
  grounded?: true;
  /** Seen through the ellipsoid it is inside, whose widest radius this is. */
  within?: number;
  /** A pixel with no outline round it. */
  bare?: true;
};

/** Three points of four numbers place a part in a pose. */
export const POINTS_PER_PART = 3;
export const NUMBERS_PER_PART = POINTS_PER_PART * 4;

/**
 * A body made of simple solids, with its bones given as points for each pose.
 * Blending two poses blends their points. Lengths are in art pixels: along the
 * body, across it to its right, and up from the ground.
 *
 * An ellipsoid's points are its centre and its radii. A limb's are its two
 * ends, each with its radius. A triangle's are its corners. A pixel's are where
 * it is and which way it faces, and a pose without it has a 1 after the first.
 * A box's are its centre and two of its half edges, with the third half edge in
 * the last number of each. A cone's are its two ends, each with its radius.
 */
export type BodyModel = {
  paints: readonly Paint[];
  parts: readonly ModelPart[];
  poses: readonly (readonly number[])[];
  /** The poses it plays in a loop, standing and moving. */
  standing: readonly number[];
  moving: readonly number[];
  standingStepMs: number;
  movingStepMs: number;
  /** Outlines a piece where it is this many pixels nearer the viewer than what is behind it. Only the whole body is outlined when absent. */
  innerLinePx?: number;
  /** How squarely a surface has to reflect the light at the viewer to shine. */
  gloss?: number;
};

/** By tile id. */
export type BodyModels = Readonly<Record<string, BodyModel>>;

/**
 * A thing that stays where it was put. It loops through its poses, one every
 * `stepMs`. Its lengths are the world's own: east, south and up from the middle
 * of the floor it covers, which is one cell or its footprint. A cell is 8
 * pixels across and a level is 8 tall, and is stretched to `LEVEL_PX` when drawn. One that can be turned is modelled
 * facing south.
 */
export type StillModel = Pick<BodyModel, "paints" | "parts" | "poses" | "innerLinePx" | "gloss"> & {
  stepMs?: number;
  /** Something small that meets no wall or floor above, which keeps its proportions however tall a level is drawn. */
  loose?: boolean;
};

/**
 * By tile id, or by `id#face` for a tile that draws a different picture by its
 * neighbours, its place or its variant. `faceKeysOf` names the faces.
 */
export type StillModels = Readonly<Record<string, StillModel>>;
