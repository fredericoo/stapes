import type { TileDef } from "../app/lib/types";
import { stackBeasts } from "./beast-sheet";
import { facingFrames, frameOf, walkOf, writePreview } from "./quadruped-caster";
import { SLIME_IDLE, SLIMES } from "./slime-model";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "slimes";
/** A breath standing still is slow beside the hop. */
const IDLE_MS = 420;

const { sheet, tops } = stackBeasts(SLIMES);

/**
 * Only the art: every slime's brain, battler, particles and respawn are
 * authored in `tiles.json`, and a re-run rewrites only the generated fields.
 */
const tiles = SLIMES.map((beast, i) => {
  const frame = frameOf(beast);
  return {
    id: beast.id,
    name: beast.name,
    type: "directional",
    anchor: { tilesetId: TILESET_ID, x: 0, y: tops[i]! },
    sprites: facingFrames(0, SLIME_IDLE, IDLE_MS, frame),
    states: { moving: { sprites: facingFrames(0, walkOf(beast), beast.stepMs, frame) } },
  } as TileDef;
});

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, SLIMES);
} else {
  await writeTileset(TILESET_ID, "Slimes", sheet, tiles);
}
