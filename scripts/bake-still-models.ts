import path from "node:path";
import { faceKeysOf } from "../app/lib/tileResolve";
import type { TileDef } from "../app/lib/types";
import type { PropModel } from "./prop-model";
import { MODELS as BUILDINGS } from "./still-models/buildings";
import { MODELS as ITEMS } from "./still-models/items";
import { MODELS as PLANTS } from "./still-models/plants";
import { MODELS as PROPS } from "./still-models/props";
import { MODELS as ROCKS } from "./still-models/rocks";
import { readJson } from "./tileset-output";

const ROOT = path.resolve(import.meta.dirname, "..");
const AREAS: Record<string, Record<string, PropModel>> = {
  props: PROPS,
  items: ITEMS,
  buildings: BUILDINGS,
  plants: PLANTS,
  rocks: ROCKS,
};

const tiles = new Map(
  (await readJson<TileDef[]>(path.join(ROOT, "data", "tiles.json"))).map((tile) => [tile.id, tile]),
);
const seen = new Set<string>();

for (const [area, models] of Object.entries(AREAS)) {
  const ids = Object.keys(models).sort();
  for (const id of ids) {
    const [tileId, face] = id.split("#");
    const tile = tiles.get(tileId!);
    if (!tile) throw new Error(`there is no tile called ${tileId}`);
    if (face !== undefined && faceKeysOf(tile).length === 0) {
      throw new Error(`${tileId} has one face, so ${id} is never drawn`);
    }
    if (seen.has(id)) throw new Error(`${id} is modelled twice`);
    seen.add(id);
  }
  const out = path.join(ROOT, "app", "render", "models", `${area}.json`);
  const lines = ids.map((id) => `${JSON.stringify(id)}:${JSON.stringify(models[id]!.build())}`);
  await Bun.write(out, `{\n${lines.join(",\n")}\n}\n`);
  console.log(`${area}: ${ids.length} models, ${Math.round(Bun.file(out).size / 1024)} KB`);
}
