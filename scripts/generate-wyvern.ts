import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import {
  type Beast,
  FACINGS,
  cast,
  facingFrames,
  frameOf,
  posesOf,
  walkOf,
  writePreview,
} from "./quadruped-caster";
import { paint, writeTileset } from "./tileset-output";
import { COLOURWAYS, WYVERN, paletteOf } from "./wyvern-model";

const TILESET_ID = "wyvern";
const { px } = frameOf(WYVERN);
const frame = WYVERN.frame;
const poses = posesOf(WYVERN);

const sheet = new PNG({
  width: poses.length * px,
  height: COLOURWAYS.length * FACINGS.length * px,
});
sheet.data.fill(0);

FACINGS.forEach((facing, f) => {
  poses.forEach((pose, column) => {
    const codes = cast(WYVERN, facing, pose);
    COLOURWAYS.forEach(({ colours }, c) => {
      const palette = paletteOf(colours);
      const row = c * FACINGS.length + f;
      codes.forEach((code, n) => {
        if (code < 0) return;
        paint(sheet, column * px + (n % px), row * px + Math.floor(n / px), palette(code));
      });
    });
  });
});

/**
 * The wyvern hovers, so it beats its wings standing still as it does moving.
 * This is only what a new tile starts with: a body that flies and is low
 * enough to stand in a cave. Its brain, battler and respawn are authored in
 * `tiles.json`, and a re-run leaves them and these fields alone.
 */
const wyverns = COLOURWAYS.map(({ id, name }, c) => {
  const firstRow = c * FACINGS.length;
  return {
    id,
    name,
    height: 6,
    type: "directional",
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    lightPassing: true,
    affectedByGravity: false,
    walkable: false,
    sprites: facingFrames(firstRow, walkOf(WYVERN), WYVERN.stepMs, frame),
    states: {
      moving: { sprites: facingFrames(firstRow, walkOf(WYVERN), WYVERN.stepMs, frame) },
    },
  } as TileDef;
});

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, [WYVERN] as Beast<string>[]);
} else {
  await writeTileset(TILESET_ID, "Wyvern", sheet, wyverns);
}
