import { PNG } from "pngjs";
import type { TileInteractions } from "../app/lib/interactions";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "corpse";
const FRAME_MS = 200;
const MINUTE_MS = 60_000;
const ROT_MS = { fromMs: 15 * MINUTE_MS, toMs: 20 * MINUTE_MS };

const SPRITE_CELLS = 2;
const SPRITE_PX = SPRITE_CELLS * CELL_SIZE;

/** Palette index for each character of the drawings: outline, skin, blood, the pool of blood and bone. */
const INK: Record<string, number> = {
  O: 0,
  h: 3,
  S: 19,
  s: 13,
  B: 9,
  P: 9,
  p: 3,
  T: 27,
  t: 25,
};

/**
 * Drawn by hand at the scale of the `player` sprite, whose head is three
 * pixels by two: a bare, bloodied body lying head to the north-east, an arm
 * under it and the legs together. It wears nothing, because a player's clothes are not the
 * corpse's to show. The outline is one pixel along the bottom and right
 * edges only, a shadow on the ground rather than a ring round the body. The
 * pool of blood spreads from under it to the south-east.
 */
const CORPSE = [
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "          hhO   ",
  "         hSSO   ",
  "        SBsOPp  ",
  "       SsBSSOp  ",
  "      SSBOOOp   ",
  "     SsSOPPp    ",
  "    SsOSOpp     ",
  "   sOOpssO      ",
  "   O   OO       ",
];

/** The same body once it has rotted, in the colours of `skull-player`. */
const SKELETON = [
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "                ",
  "          TTO   ",
  "         TOtO   ",
  "        TtOOTO  ",
  "       TOTTTO   ",
  "      TTOOOO    ",
  "     TtTO       ",
  "    TOOTO       ",
  "   tO  ttO      ",
  "   O   OO       ",
];

type Stage = {
  tileId: string;
  name: string;
  drawing: readonly string[];
  kind: TileDef["kind"];
  interactions: TileInteractions;
};

const STAGES: Stage[] = [
  {
    tileId: "human-corpse",
    name: "%s's corpse",
    drawing: CORPSE,
    kind: "item",
    interactions: {
      item: {
        type: "container",
        size: 32,
        equippable: false,
        sizedToContents: true,
        openVerb: "Search",
      },
      decay: { tileId: "human-skeleton", ...ROT_MS, sealsContents: true },
    },
  },
  {
    tileId: "human-skeleton",
    name: "%s's skeleton",
    drawing: SKELETON,
    kind: "prop",
    interactions: { decay: { tileId: "", ...ROT_MS } },
  },
];

function stageTile(stage: Stage, column: number): TileDef {
  return {
    id: stage.tileId,
    name: stage.name,
    height: 0,
    type: "simple",
    kind: stage.kind,
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: column * SPRITE_CELLS, y: 0 },
    intangible: true,
    affectedByGravity: true,
    lightPassing: true,
    interactions: stage.interactions,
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
