import type { PropModel } from "../prop-model";
import { CAMP } from "./camp";
import { FIXTURES } from "./fixtures";
import { FURNITURE } from "./furniture";
import { SHIPWRECK } from "./shipwreck";
import { STONEWORK } from "./stone";
import { STORAGE } from "./storage";

const ALL: Record<string, PropModel> = {
  ...CAMP,
  ...FIXTURES,
  ...FURNITURE,
  ...SHIPWRECK,
  ...STONEWORK,
  ...STORAGE,
};

/**
 * How many times as tall as built, for everything measured against a person. The
 * rest is stretched with the level: what others stand on at the tile's own
 * height, such as a table, and what reaches the floor above, such as a ladder.
 */
const UNSTRETCHED: Record<string, number> = {
  anvil: 1.45,
  "arcane-crystal-1": 1.4,
  "arcane-crystal-2": 1.4,
  "arcane-crystal-3": 1.4,
  "arcane-flame": 1.3,
  "armed-trap": 1,
  barrel: 1.25,
  bedroll: 1,
  "bleached-bones#0": 1,
  "bleached-bones#1": 1,
  "bleached-bones#2": 1,
  "bleached-bones#3": 1,
  campfire: 1.2,
  candle: 1.5,
  "candle-off": 1.5,
  cauldron: 1.3,
  "crate-chest": 1.5,
  driftwood: 1.1,
  flame: 1.3,
  "human-skeleton": 1,
  lamppost: 1,
  "lamppost-off": 1,
  lantern: 1,
  "lantern-off": 1,
  "obsidian-vein-1": 1.3,
  "obsidian-vein-2": 1.3,
  portal: 1.5,
  "pressure-plate": 1,
  "pressure-plate-pressed": 1,
  "quest-chest": 1.5,
  "quest-chest-claimed": 1.5,
  "relic-chest": 1.5,
  "respawn-point": 1,
  "rope-coil": 1.1,
  "rubble#0": 1.2,
  "rubble#1": 1.2,
  "rune-forge": 1.6,
  sack: 1.3,
  sign: 1.6,
  "silver-chest": 1.5,
  "tanning-rack": 1.4,
  tent: 1.4,
  "tent-2": 1.4,
  "wreck-hull": 1.3,
  "wreck-mast": 1.2,
  "wreck-planks#0": 1,
  "wreck-planks#1": 1,
  "wreck-planks#2": 1,
  "wreck-ribs": 1.3,
};

for (const [id, times] of Object.entries(UNSTRETCHED)) ALL[id]!.unstretched(times);

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS = ALL;
