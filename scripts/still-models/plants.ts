import type { PropModel } from "../prop-model";
import { CLIMBERS } from "./plants/climbers";
import { COVER } from "./plants/cover";
import { TREES } from "./plants/trees";

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = { ...TREES, ...COVER, ...CLIMBERS };

/** The low plants by tile id, and how many times as tall as they were built each is drawn. */
const UNSTRETCHED: Record<string, number> = {
  "barrel-cactus": 1.3,
  "blue-mushroom-patch": 1.45,
  bush: 1.4,
  "bush-3": 1.2,
  cattails: 1.35,
  "cattails-trodden": 1,
  duckweed: 1,
  "duckweed-trodden": 1,
  "fallen-log": 1.2,
  fern: 1.2,
  "fern-trodden": 1,
  lilypad: 1,
  "mushroom-patch": 1.45,
  "picked-blue-mushroom-patch": 1.45,
  "picked-bush": 1.4,
  "picked-mushroom-patch": 1.45,
  "prickly-pear": 1.3,
  "red-flowers": 1.5,
  reeds: 1.35,
  "reeds-trodden": 1,
  "small-bush": 1.4,
  "swamp-lily": 1,
  "swamp-lily-trodden": 1,
  "tree-stump": 1.3,
  tuft: 1.5,
  undergrowth: 1.4,
  "yellow-flowers": 1.5,
};

for (const [key, model] of Object.entries(MODELS)) {
  const times = UNSTRETCHED[key.split("#")[0]!];
  if (times !== undefined) model.unstretched(times);
}
