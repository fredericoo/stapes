import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import { cast, frameOf, posesOf, writePreview } from "./quadruped-caster";
import { paint, writeTileset } from "./tileset-output";
import { TRAINING_DUMMY } from "./training-dummy-model";

const TILESET_ID = "training-dummy";
const { px, cells, base } = frameOf(TRAINING_DUMMY);
const sheet = new PNG({ width: px, height: px });
sheet.data.fill(0);
cast(TRAINING_DUMMY, "e", posesOf(TRAINING_DUMMY)[0]!).forEach((index, n) => {
  if (index >= 0) paint(sheet, n % px, Math.floor(n / px), index);
});

/** Only the art, cast side-on, facing east: the dummy's brain and battler are authored in `tiles.json`. */
const tiles = [
  {
    id: TRAINING_DUMMY.id,
    name: TRAINING_DUMMY.name,
    type: "simple",
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    sprite: {
      frames: [
        {
          sprite: { rect: { x: 0, y: 0, w: cells, h: cells }, base: { x: base, y: base } },
          durationMs: 200,
        },
      ],
    },
  } as TileDef,
];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, []);
} else {
  await writeTileset(TILESET_ID, "Training dummy", sheet, tiles);
}
