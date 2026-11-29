import { resolveBattler } from "./battler";
import { PLAYER_TILE_ID } from "../game/constants";
import type { TileDef } from "./types";

export const VILLAGER_TAG = "villager";

export const HARMLESS_TAG = "harmless";

/** A body whose tile carries one of these is never anybody's foe: one of the town, or game nobody needs to put down. */
export const SPARED_TAGS: readonly string[] = [VILLAGER_TAG, HARMLESS_TAG];

export function isFoeTile(def: TileDef): boolean {
  if (def.id === PLAYER_TILE_ID || resolveBattler(def) === null) return false;
  return !(def.tags ?? []).some((tag) => SPARED_TAGS.includes(tag));
}

export function foeTileIds(tiles: Readonly<Record<string, TileDef>>): string[] {
  return Object.values(tiles)
    .filter(isFoeTile)
    .map((def) => def.id);
}
