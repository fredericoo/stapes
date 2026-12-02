import { PNG } from "pngjs";
import type { DecayInteraction } from "../app/lib/interactions";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "corpse";
const FRAME_MS = 200;
const MINUTE_MS = 60_000;

const SPRITE_CELLS = 2;
const SPRITE_PX = SPRITE_CELLS * CELL_SIZE;

/**
 * Palette index for each character of the drawings: the outline, hair, skin,
 * the cloth tunic and trousers of the `player` kit, blood and bone.
 */
const INK: Record<string, number> = {
  O: 0,
  H: 11,
  h: 3,
  S: 19,
  s: 13,
  T: 27,
  t: 25,
  u: 22,
  L: 22,
  l: 8,
  B: 9,
};

/**
 * Drawn by hand at the scale of the `player` sprite, whose head is three
 * pixels by two: a body lying on its side, head to the west, a hand under it
 * and the knees bent. Lying flat, it is drawn as from above.
 */
const CORPSE = [
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "   OOOO         ",
  "  OOHHOOOOOOO   ",
  "  OHSSsTTTLLOO  ",
  "  OOSsOTtuLLlOO ",
  "   OOOOSOOOOllO ",
  "      OOO  OOOO ",
  "                ",
  "                ",
];

/** The same body once it has rotted: skull, ribs, an arm and the legs. */
const SKELETON = [
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "   OOOO         ",
  "  OOTTOOOOOOOO  ",
  "  OTtTOTOTOTTOO ",
  "  OOTOTTTTTTOTO ",
  "   OOOOtOOOOtTO ",
  "      OOO  OOOO ",
  "                ",
  "                ",
];

type Stage = {
  tileId: string;
  name: string;
  drawing: readonly string[];
  decay: DecayInteraction;
};

const STAGES: Stage[] = [
  {
    tileId: "human-corpse",
    name: "%s's corpse",
    drawing: CORPSE,
    decay: { tileId: "human-skeleton", fromMs: 15 * MINUTE_MS, toMs: 20 * MINUTE_MS },
  },
  {
    tileId: "human-skeleton",
    name: "%s's skeleton",
    drawing: SKELETON,
    decay: { tileId: "", fromMs: 15 * MINUTE_MS, toMs: 20 * MINUTE_MS },
  },
];

function stageTile(stage: Stage, column: number): TileDef {
  return {
    id: stage.tileId,
    name: stage.name,
    height: 0,
    type: "simple",
    kind: "item",
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: column * SPRITE_CELLS, y: 0 },
    intangible: true,
    affectedByGravity: true,
    lightPassing: true,
    interactions: {
      item: { type: "container", size: 32, equippable: false },
      decay: stage.decay,
    },
    sprite: {
      frames: [
        {
          sprite: {
            rect: { x: 0, y: 0, w: SPRITE_CELLS, h: SPRITE_CELLS },
            base: { x: SPRITE_CELLS - 1, y: SPRITE_CELLS - 1 },
          },
          durationMs: FRAME_MS,
        },
      ],
    },
  };
}

const sheet = new PNG({ width: STAGES.length * SPRITE_PX, height: SPRITE_PX });
sheet.data.fill(0);
STAGES.forEach((stage, column) => {
  stage.drawing.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const index = INK[ch];
      if (index !== undefined) paint(sheet, column * SPRITE_PX + x, y, index);
    });
  });
});
await writeTileset(TILESET_ID, "Corpse", sheet, STAGES.map(stageTile));
