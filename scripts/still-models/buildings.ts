import type { PropModel } from "../prop-model";
import { LIGHTHOUSE } from "./buildings/lighthouse";
import { MASONRY } from "./buildings/masonry";
import { ROOFS } from "./buildings/roofs";
import { STAIRS } from "./buildings/stairs";
import { WALLS } from "./buildings/walls";

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = {
  ...WALLS,
  ...MASONRY,
  ...ROOFS,
  ...STAIRS,
  ...LIGHTHOUSE,
};
