import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "traps";

/**
 * Drawn by hand rather than cast from a model: at 8 px a cast loses every
 * tooth. Shut, the jaws stand up off the base and meet in a row of teeth, so
 * the whole shape leans up and left of its base as anything with height does.
 * Open, the jaws lie flat as a ring around the pan, a top-down drawing with
 * the ring's thickness showing as a south face and a darker east face.
 */
const SHAPES: Record<string, readonly string[]> = {
  trap: [
    "........",
    "..WLWL..",
    ".LWMWMD.",
    ".LMWMWMD",
    "LLLLLLLD",
    ".MMMMMMD",
    "..DDDDDE",
    "...KKKK.",
  ],
  "armed-trap": [
    "..MMM...",
    ".MW.WM..",
    "MW...WM.",
    "M..P..MD",
    "MW...WMD",
    ".MW.WMDE",
    "..DDDDE.",
    "...KKK..",
  ],
};

/** Steel from the greys `cave-wall-grey` is drawn in, and a rust-orange pan that says where to step. */
const INK: Record<string, number> = {
  W: 28,
  L: 27,
  M: 25,
  D: 22,
  E: 4,
  K: 0,
  P: 13,
};

const TILES: Array<{ id: string; name: string; kind: "item" | "prop" }> = [
  { id: "trap", name: "Trap", kind: "item" },
  { id: "armed-trap", name: "Armed Trap", kind: "prop" },
];

const sheet = new PNG({ width: CELL_SIZE * TILES.length, height: CELL_SIZE });
/** pngjs leaves the buffer opaque black; the sheet needs a transparent backdrop. */
sheet.data.fill(0);

TILES.forEach(({ id }, column) => {
  SHAPES[id]!.forEach((row, y) => {
    [...row].forEach((key, x) => {
      if (key === ".") return;
      const index = INK[key];
      if (index === undefined) throw new Error(`no ink for '${key}'`);
      paint(sheet, column * CELL_SIZE + x, y, index);
    });
  });
});

const tiles: TileDef[] = TILES.map(({ id, name, kind }, column) => ({
  id,
  name,
  height: 0,
  type: "simple",
  kind,
  attributes: {},
  anchor: { tilesetId: TILESET_ID, x: column, y: 0 },
  sprite: {
    frames: [
      {
        sprite: { rect: { x: 0, y: 0, w: 1, h: 1 }, base: { x: 0, y: 0 } },
        durationMs: 200,
      },
    ],
  },
  lightPassing: true,
}));

await writeTileset(TILESET_ID, "Traps", sheet, tiles);
