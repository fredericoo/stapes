import { AUTOTILE_SLICE_MASKS, E, N, S, W } from "../../../app/lib/autotile";
import { type Material, type PartOptions, PropModel } from "../../prop-model";

/** Half a cell, and the height of a level, in art pixels. */
export const HALF = 4;
export const LEVEL = 8;

/** Parts of a building meet their neighbours, so none of them has an outline. */
export const BARE: PartOptions = { bare: true };

export const TIMBER: Material = [18, 13, 11];
export const DARK_TIMBER: Material = [13, 11, 3];
export const PLASTER: Material = [25, 27, 25];

/** Paint on a wall sits this far in front of it. */
const PAINT_LIFT = 0.05;

export const SIDES = [
  { bit: S, left: W, right: E, turn: 0 },
  { bit: W, left: N, right: S, turn: 90 },
  { bit: N, left: E, right: W, turn: 180 },
  { bit: E, left: S, right: N, turn: -90 },
] as const;

/** The camera only ever sees the south and east of a thing that is never turned. */
export const SEEN_SIDES = SIDES.filter(({ bit }) => bit === S || bit === E);

export type Side = (typeof SIDES)[number];

/** Draws on each side as if it were the south one: x runs along it from left to right as seen from outside. */
export function onSides(m: PropModel, sides: readonly Side[], draw: (side: Side) => void) {
  for (const side of sides) m.group({ turn: side.turn }, () => draw(side));
}

/** A rectangle painted on the south side of a wall whose face is `out` from the middle of the cell. */
export function paintSouth(
  m: PropModel,
  [left, bottom]: readonly [number, number],
  [right, top]: readonly [number, number],
  material: Material,
  out = HALF,
) {
  const y = out + PAINT_LIFT;
  m.sheet(
    [
      [left, y, bottom],
      [right, y, bottom],
      [right, y, top],
      [left, y, top],
    ],
    material,
    BARE,
  );
}

/** A whole cell from the floor up. */
export function block(m: PropModel, height: number, material: Material, foot = 0) {
  return m.box([-HALF, -HALF, foot], [HALF, HALF, height], material, BARE);
}

export function perSlice(
  id: string,
  build: (neighbours: number) => PropModel,
): Record<string, PropModel> {
  const models: Record<string, PropModel> = {};
  AUTOTILE_SLICE_MASKS.forEach((mask, slice) => {
    models[`${id}#${slice}`] = build(mask);
  });
  return models;
}

export const model = () => new PropModel();
