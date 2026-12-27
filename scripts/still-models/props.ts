import type { PropModel } from "../prop-model";
import { CAMP } from "./camp";
import { FIXTURES } from "./fixtures";
import { FURNITURE } from "./furniture";
import { SHIPWRECK } from "./shipwreck";
import { STONEWORK } from "./stone";
import { STORAGE } from "./storage";

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = {
  ...CAMP,
  ...FIXTURES,
  ...FURNITURE,
  ...SHIPWRECK,
  ...STONEWORK,
  ...STORAGE,
};
