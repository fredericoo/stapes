import type { PropModel } from "../prop-model";
import { FURNITURE } from "./furniture";

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = { ...FURNITURE };
