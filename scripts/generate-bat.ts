import type { TileDef } from "../app/lib/types";
import { BAT as BAT_MODEL } from "./bat-model";
import { beastTile, stackBeasts } from "./beast-sheet";
import { type Beast, writePreview } from "./quadruped-caster";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "bat";
const BAT = BAT_MODEL as Beast<string>;
const { sheet, tops } = stackBeasts([BAT]);

/** Only the art: the bat's brain, battler and respawn are authored in `tiles.json`. */
const tiles: TileDef[] = [beastTile(TILESET_ID, BAT, tops[0]!, {}, true)];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, [BAT]);
} else {
  await writeTileset(TILESET_ID, "Bat", sheet, tiles);
}
