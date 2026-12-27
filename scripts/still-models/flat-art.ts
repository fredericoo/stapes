import { readFileSync } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { STAPES_PALETTE } from "../../app/lib/palette";
import { CELL_SIZE, type TileDef, type TilesetDef } from "../../app/lib/types";
import { type Material, PropModel } from "../prop-model";
import { flat } from "./materials";

const DATA = path.resolve(import.meta.dirname, "..", "..", "data");
const read = <T>(file: string): T => JSON.parse(readFileSync(path.join(DATA, file), "utf8")) as T;

const TILES = new Map(read<TileDef[]>("tiles.json").map((tile) => [tile.id, tile]));
const TILESETS = new Map(read<TilesetDef[]>("tilesets.json").map((set) => [set.id, set]));
const sheets = new Map<string, PNG>();

const RGB = STAPES_PALETTE.map((hex) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)),
);

function nearest(colour: readonly number[]): number {
  const far = (rgb: number[]) => rgb.reduce((sum, n, i) => sum + (n - colour[i]!) ** 2, 0);
  return RGB.reduce((best, rgb, i) => (far(rgb) < far(RGB[best]!) ? i : best), 0);
}

/** The palette entries of a tile's own drawing, row by row, with -1 where it is empty. */
function drawing(tileId: string): number[][] {
  const tile = TILES.get(tileId)!;
  const { file } = TILESETS.get(tile.anchor.tilesetId)!;
  let sheet = sheets.get(file);
  if (!sheet) {
    sheet = PNG.sync.read(readFileSync(path.join(DATA, "tilesets", path.basename(file))));
    sheets.set(file, sheet);
  }
  const { rect } = tile.sprite!.frames[0]!.sprite;
  const left = (tile.anchor.x + rect.x) * CELL_SIZE;
  const top = (tile.anchor.y + rect.y) * CELL_SIZE;
  return Array.from({ length: rect.h * CELL_SIZE }, (_, y) =>
    Array.from({ length: rect.w * CELL_SIZE }, (_, x) => {
      const at = ((top + y) * sheet.width + left + x) * 4;
      return sheet.data[at + 3]! < 128 ? -1 : nearest([...sheet.data.subarray(at, at + 3)]);
    }),
  );
}

/** Stretches of the same value along a row, as `[start, end, value]`. */
function runs(row: readonly number[]): [number, number, number][] {
  const out: [number, number, number][] = [];
  row.forEach((value, x) => {
    const last = out.at(-1);
    if (last && last[2] === value) last[1] = x + 1;
    else out.push([x, x + 1, value]);
  });
  return out.filter(([, , value]) => value >= 0);
}

/**
 * A thing that is flat, such as a carved stone or a hide, cut out of its own
 * drawing seen from above and laid on the ground `thick` pixels thick.
 */
export function cutOut(tileId: string, thick: number, side: Material): PropModel {
  const model = new PropModel();
  const rows = drawing(tileId);
  const [halfX, halfY] = [rows[0]!.length / 2, rows.length / 2];
  rows.forEach((row, y) => {
    for (const [from, to] of runs(row.map((index) => (index < 0 ? -1 : 0)))) {
      model.box([from - halfX, y - halfY, 0], [to - halfX, y + 1 - halfY, thick], side);
    }
    for (const [from, to, index] of runs(row)) {
      model.box(
        [from - halfX, y - halfY, thick],
        [to - halfX, y + 1 - halfY, thick + 0.05],
        flat(index),
        { bare: true },
      );
    }
  });
  return model;
}

/** One art pixel across a face that is turned to the viewer, in the model's own lengths. */
const ACROSS = Math.SQRT1_2;

/**
 * A thing with a mark on it, cut out of its own drawing and stood on edge facing
 * the viewer. Each pixel of the drawing is one on the screen, because a mark
 * lying on the ground is seen at too low a slant to be read.
 */
export function standing(tileId: string, side: Material): PropModel {
  const rows = drawing(tileId).filter((row) => row.some((index) => index >= 0));
  return new PropModel().group({ turn: -45 }, (model) => {
    rows.forEach((row, y) => {
      const middle = row.length / 2;
      const up = rows.length - y;
      for (const [from, to] of runs(row.map((index) => (index < 0 ? -1 : 0)))) {
        model.box([(from - middle) * ACROSS, -1.4, up - 1], [(to - middle) * ACROSS, 0, up], side);
      }
      for (const [from, to, index] of runs(row)) {
        model.box(
          [(from - middle) * ACROSS, 0, up - 1],
          [(to - middle) * ACROSS, 0.05, up],
          flat(index),
          { bare: true },
        );
      }
    });
  });
}
