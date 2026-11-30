import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import {
  type Beast,
  FACINGS,
  facingFrames,
  frameOf,
  paintBeast,
  posesOf,
  walkOf,
} from "./quadruped-caster";

/**
 * Beasts whose frames differ in size, stacked down one sheet. Frames of two
 * sizes cannot share a row grid, so each beast is painted on its own sheet
 * and copied in under the last; its tile's anchor names the cell row it
 * starts on, and its frames count from there. `extraCells` leaves rows of
 * whole cells free at the bottom for one-cell art such as an item.
 */
export function stackBeasts(beasts: readonly Beast<string>[], extraCells = 0) {
  const tops: number[] = [];
  let heightPx = 0;
  for (const beast of beasts) {
    tops.push(heightPx / CELL_SIZE);
    heightPx += FACINGS.length * frameOf(beast).px;
  }
  const sheet = new PNG({
    width: Math.max(...beasts.map((beast) => posesOf(beast).length * frameOf(beast).px)),
    height: heightPx + extraCells * CELL_SIZE,
  });
  sheet.data.fill(0);
  beasts.forEach((beast, i) => {
    const { px } = frameOf(beast);
    const own = new PNG({ width: posesOf(beast).length * px, height: FACINGS.length * px });
    own.data.fill(0);
    paintBeast(own, beast, 0);
    PNG.bitblt(own, sheet, 0, 0, own.width, own.height, 0, tops[i]! * CELL_SIZE);
  });
  return { sheet, tops, freeCellRow: heightPx / CELL_SIZE };
}

/**
 * A creature tile drawn from `stackBeasts`: standing still in the first pose,
 * walking through the rest. A beast that `hovers` beats its wings standing
 * still as it does moving, so it stands through its walk too.
 */
export function beastTile<P extends string>(
  tilesetId: string,
  beast: Beast<P>,
  topCell: number,
  fields: Partial<TileDef>,
  hovers = false,
): TileDef {
  const frame = frameOf(beast);
  const still = hovers
    ? facingFrames(0, walkOf(beast), beast.stepMs, frame)
    : facingFrames(0, [0], beast.stepMs * 2, frame);
  return {
    id: beast.id,
    name: beast.name,
    type: "directional",
    anchor: { tilesetId, x: 0, y: topCell },
    sprites: still,
    states: { moving: { sprites: facingFrames(0, walkOf(beast), beast.stepMs, frame) } },
    ...fields,
  } as TileDef;
}
