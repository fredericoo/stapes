import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import { BOG_IMP } from "./bog-imp-model";
import {
  type Beast,
  FACINGS,
  facingFrames,
  frameOf,
  paintBeast,
  posesOf,
  walkOf,
  writePreview,
} from "./quadruped-caster";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "bog-imp";
const { px } = frameOf(BOG_IMP);

const sheet = new PNG({ width: posesOf(BOG_IMP).length * px, height: FACINGS.length * px });
sheet.data.fill(0);
paintBeast(sheet, BOG_IMP, 0);

/** Only the drawing: the imp's brain, battler, spells and respawn are authored in `tiles.json`. */
const imp = {
  id: BOG_IMP.id,
  name: BOG_IMP.name,
  type: "directional",
  anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
  sprites: facingFrames(0, [0], BOG_IMP.stepMs * 2, BOG_IMP.frame),
  states: { moving: { sprites: facingFrames(0, walkOf(BOG_IMP), BOG_IMP.stepMs, BOG_IMP.frame) } },
} as TileDef;

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, [BOG_IMP] as Beast<string>[]);
} else {
  await writeTileset(TILESET_ID, "Bog imp", sheet, [imp]);
}
