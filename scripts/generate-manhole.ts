import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "manhole";

/**
 * A square iron grate sunk into the paving, so it lies flat and is drawn top
 * down. It is a pixel in from every side of its cell, which leaves the
 * paving's own edge showing round it. Lit from the south-west, a recess is
 * shaded along its top and left, where the paving's lip shadows it, and lit
 * along its bottom and right, the inner faces that catch the light. The
 * dark between the bars is the shaft under it.
 */
const SHAPE: readonly string[] = [
  "........",
  ".EEEEEE.",
  ".EKBKBW.",
  ".EKBKBW.",
  ".EKBKBW.",
  ".EKBKBW.",
  ".WWWWWW.",
  "........",
];

/**
 * Iron in the traps' greys over the near-black of the shaft. The rim is a
 * step paler than `moss-flagstone`, whose stone is grey 25, so it reads
 * against the paving.
 */
const INK: Record<string, number> = {
  W: 27,
  B: 22,
  E: 1,
  K: 0,
};

const sheet = new PNG({ width: CELL_SIZE, height: CELL_SIZE });
/** pngjs leaves the buffer opaque black; the sheet needs a transparent backdrop. */
sheet.data.fill(0);

SHAPE.forEach((row, y) => {
  [...row].forEach((key, x) => {
    if (key === ".") return;
    const index = INK[key];
    if (index === undefined) throw new Error(`no ink for '${key}'`);
    paint(sheet, x, y, index);
  });
});

const manhole: TileDef = {
  id: "manhole",
  name: "Manhole",
  height: 0,
  type: "simple",
  kind: "prop",
  attributes: {},
  anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
  sprite: {
    frames: [
      {
        sprite: { rect: { x: 0, y: 0, w: 1, h: 1 }, base: { x: 0, y: 0 } },
        durationMs: 200,
      },
    ],
  },
  lightPassing: true,
  intangible: true,
  interactions: {
    teleport: {
      actionName: "Climb down",
      trigger: "interactOver",
      destination: { kind: "relative", delta: { x: 0, y: 0, z: -1 } },
    },
  },
};

await writeTileset(TILESET_ID, "Manhole", sheet, [manhole]);
