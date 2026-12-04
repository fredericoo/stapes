import { attackIntervalMs, damageBand } from "../../game/combat";
import { kitWeapons, readCreatureRating } from "../../game/creatureRating";
import { catalogueCard, type ItemCard } from "../../game/itemCard";
import { fightingStats, resolveBattler, type NaturalSpell } from "../../lib/battler";
import type { Element } from "../../lib/element";
import { kitOdds } from "../../game/kitOdds";
import { engravedName } from "../../lib/engraving";
import type { Kit } from "../../lib/kit";
import type { StatusDef } from "../../lib/status";
import type { TileDef } from "../../lib/types";

/** A spell drawn on the same card as a stone, from a stand-in item tile built from it. */
export type Spell = { tile: TileDef; card: ItemCard };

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
  spells: Spell[];
  drops: Drop[];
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
      spells: (body.spells ?? []).flatMap((spell, index) =>
        spellOf(tile, spell, index, statusDefs),
      ),
      drops: dropsOf(body.kit ?? [], tilesById, tile.name),
    });
  }
  return creatures.sort((a, b) => a.rating - b.rating || a.name.localeCompare(b.name));
}

/**
 * A natural spell is a stone's item fields with a name and an icon, so it is
 * read by the item card from an item tile that carries them. With no icon of
 * its own, the card shows the creature casting it.
 */
function spellOf(
  caster: TileDef,
  spell: NaturalSpell,
  index: number,
  statusDefs: Record<string, StatusDef>,
): Spell[] {
  const { name, icon, ...stone } = spell;
  if (!name.trim()) return [];
  const tile: TileDef = {
    ...(icon
      ? {
          ...caster,
          anchor: { tilesetId: icon.tilesetId, x: icon.rect.x, y: icon.rect.y },
          sprite: {
            frames: [
              {
                sprite: { rect: { x: 0, y: 0, w: icon.rect.w, h: icon.rect.h }, base: icon.base },
                durationMs: 200,
              },
            ],
          },
          directional: undefined,
        }
      : caster),
    id: `${caster.id}#spell-${index}`,
    name,
    description: undefined,
    kind: "item",
    interactions: { item: stone },
  };
  const card = catalogueCard(tile, statusDefs);
  return card
    ? [{ tile, card: { ...card, kind: null, speech: card.speech.replace(". Rune belt", "") } }]
    : [];
}

/** An engraved drop, such as a skull, is named for the creature it came off. */
function dropsOf(kit: Kit, tilesById: Record<string, TileDef>, from: string): Drop[] {
  return [...kitOdds(kit, tilesById)]
    .filter(([tileId, chance]) => chance > 0 && !tileId.endsWith("-bag") && tilesById[tileId])
    .map(([tileId, chance]) => ({
      tileId,
      name: engravedName(tilesById[tileId]!.name, from),
      chance,
    }))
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
