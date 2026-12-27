import type { PropModel } from "../prop-model";
import { CLIMBERS } from "./plants/climbers";
import { COVER } from "./plants/cover";
import { TREES } from "./plants/trees";

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = { ...TREES, ...COVER, ...CLIMBERS };
