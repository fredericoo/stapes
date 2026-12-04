import { attackIntervalMs, damageBand } from "../../game/combat";
import { kitWeapons, readCreatureRating } from "../../game/creatureRating";
import { fightingStats, resolveBattler } from "../../lib/battler";
import type { Element } from "../../lib/element";
import { kitOdds } from "../../game/kitOdds";
import type { Kit } from "../../lib/kit";
import type { StatusDef } from "../../lib/status";
import type { TileDef } from "../../lib/types";

export type Drop = { tileId: string; name: string; chance: number };

export type Creature = {
  tile: TileDef;
  id: string;
  name: string;
  lore: string;
  elements: Element[];
  rating: number;
  hp: number;
  hit: [number, number];
  swingMs: number;
  spells: string[];
  drops: Drop[];
  harmless: boolean;
};

/** A battler is in the bestiary when somebody has written its entry. */
export function bestiaryOf(
  tiles: readonly TileDef[],
  statusDefs: Record<string, StatusDef>,
): Creature[] {
  const tilesById = Object.fromEntries(tiles.map((tile) => [tile.id, tile]));
  const creatures: Creature[] = [];
  for (const tile of tiles) {
    if (tile.kind !== "battler" || !tile.lore) continue;
    const body = resolveBattler(tile);
    if (!body) continue;
    const weapon = kitWeapons(body, tilesById)[0]?.weapon ?? body.naturalWeapon;
    const stats = fightingStats(body, weapon);
    const band = damageBand(stats);
    creatures.push({
      tile,
      id: tile.id,
      name: tile.name,
      lore: tile.lore,
      elements: body.elements ?? [],
      rating: readCreatureRating(tile, { tilesById, statusDefs }).rating,
      hp: stats.maxHp,
      hit: [band.min, band.max],
      swingMs: attackIntervalMs(stats.spd, stats.haste),
      spells: (body.spells ?? []).map((spell) => spell.name).filter(Boolean),
      drops: dropsOf(body.kit ?? [], tilesById),
      harmless: tile.tags?.includes("harmless") ?? false,
    });
  }
  return creatures.sort((a, b) => a.rating - b.rating || a.name.localeCompare(b.name));
}

function dropsOf(kit: Kit, tilesById: Record<string, TileDef>): Drop[] {
  return [...kitOdds(kit, tilesById)]
    .filter(([tileId, chance]) => chance > 0 && !tileId.endsWith("-bag") && tilesById[tileId])
    .map(([tileId, chance]) => ({ tileId, name: tilesById[tileId]!.name, chance }))
    .sort((a, b) => b.chance - a.chance);
}

export type Saying = { speaker: string; text: string };

function textsIn(value: unknown, into: string[]) {
  if (typeof value === "string") return;
  if (Array.isArray(value)) {
    for (const item of value) textsIn(item, into);
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if ((key === "text" || key === "line") && typeof item === "string") into.push(item);
      else textsIn(item, into);
    }
  }
}

function wordsFor(name: string): RegExp {
  const word = name.toLowerCase().split(" ").at(-1)!;
  const plural = word.endsWith("f") ? `${word.slice(0, -1)}ves` : `${word}s`;
  return new RegExp(`\\b(${word}|${plural})\\b`, "i");
}

/**
 * What the cast says about a creature, read out of their dialog: every line
 * naming it, singular or plural. A creature with a two-word name is matched by
 * its last word, so a line about trolls is heard on every troll's page.
 */
export function sayingsAbout(creature: Creature, tiles: readonly TileDef[], limit = 3): Saying[] {
  const pattern = wordsFor(creature.name);
  const found: Saying[] = [];
  for (const tile of tiles) {
    if (tile.kind !== "battler" || !tile.human || tile.lore) continue;
    const texts: string[] = [];
    textsIn(tile.interactions?.dialog, texts);
    for (const text of texts) {
      if (text.length < 30 || !pattern.test(text)) continue;
      found.push({ speaker: tile.name, text: readable(text, tiles) });
      break;
    }
  }
  return found.slice(0, limit);
}

/** Dialog names an item as `{item:wolf-skin}`, which the game draws as the item; here it is its name. */
function readable(text: string, tiles: readonly TileDef[]): string {
  return text.replace(/\{item:([^}]+)\}/g, (_, id: string) =>
    (tiles.find((tile) => tile.id === id)?.name ?? id).toLowerCase(),
  );
}

export function percent(chance: number): string {
  if (chance >= 0.995) return "Always";
  if (chance < 0.01) return "Rare";
  return `${Math.round(chance * 100)}%`;
}

export function firstSentence(text: string): string {
  const end = text.search(/[.!?](\s|$)/);
  return end < 0 ? text : text.slice(0, end + 1);
}

export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1).replace(/\.0$/, "")}s`;
}
