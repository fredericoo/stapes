import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import {
  type Beast,
  FACINGS,
  frameOf,
  facingFrames,
  paintBeast,
  posesOf,
  walkOf,
  writePreview,
} from "./quadruped-caster";
import { SHEEP } from "./sheep-model";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "sheep";
const { px } = frameOf(SHEEP);

const sheet = new PNG({ width: posesOf(SHEEP).length * px, height: FACINGS.length * px });
sheet.data.fill(0);
paintBeast(sheet, SHEEP, 0);

/** Only the drawing: the sheep's brain, battler and respawn are authored in `tiles.json`. */
const sheep = {
  id: SHEEP.id,
  name: SHEEP.name,
  type: "directional",
  anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
  sprites: facingFrames(0, [0], SHEEP.stepMs * 2),
  states: { moving: { sprites: facingFrames(0, walkOf(SHEEP), SHEEP.stepMs) } },
} as TileDef;

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, [SHEEP] as Beast<string>[]);
} else {
  await writeTileset(TILESET_ID, "Sheep", sheet, [sheep]);
}
