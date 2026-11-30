import {
  type BattlerDef,
  FLEE_BASE,
  type FightingStats,
  fightingStats,
  hurtsAnybody,
  type NaturalSpell,
  resolveBattler,
  spellPower,
  stoneHitChance,
} from "../lib/battler";
import { type BrainCondition, type BrainDef, resolveBrain } from "../lib/brain";
import { type ConditionNode, isConditionGroup } from "../lib/conditions";
import { resolveItem, type WeaponItem } from "../lib/item";
import { MAX_KIT_CHANCE } from "../lib/kit";
import { type Masteries, MAX_MASTERY, MIN_RATING, rating } from "../lib/mastery";
import type { TileDef } from "../lib/types";
import { dodgeChance, GUARD_WEIGHT, swingIntervalMs } from "./combat";
import { PLAYER_TILE_ID, WALK_DURATION_MS } from "./constants";
import { resolveWalkDurationMs } from "./movement";
import { swordAtLevel } from "./swordLadder";

/** A body that keeps pace with a player cannot be walked away from; one that cannot is a fight the player chooses. */
export const PACE_EXPONENT = 0.25;
export const MIN_PACE_FACTOR = 0.8;
export const MAX_PACE_FACTOR = 1.2;
export const FLYING_FACTOR = 1.1;
export const AGGRESSIVE_FACTOR = 1.15;
export const RANGED_FACTOR = 1.1;

/** One is kept for bodies that cannot hurt anybody, so anything that can reads above them. */
export const MIN_HARMFUL_RATING = 2;

export type RatingFactors = {
  pace: number;
  flying: number;
  aggressive: number;
  ranged: number;
};

export type CreatureRatingReading = {
  rating: number;
  level: number | null;
  factors: RatingFactors;
};

type FightingBrain = {
  fightStates: Set<string>;
  castSpells: Set<number>;
  shoots: boolean;
  aggressive: boolean;
  walkMs: number | null;
};

function readBrain(brain: BrainDef | null, spells: readonly NaturalSpell[]): FightingBrain {
  const read: FightingBrain = {
    fightStates: new Set(),
    castSpells: new Set(),
    shoots: false,
    aggressive: false,
    walkMs: null,
  };
  if (!brain) return read;
  for (const [name, state] of Object.entries(brain.states)) {
    let fights = false;
    for (const action of state.do) {
      if (action.action === "attack") fights = true;
      if (action.action === "attack_range") {
        fights = true;
        read.shoots = true;
      }
      if (action.action === "cast" && action.of && harmOf(spells[action.spell - 1]) > 0) {
        fights = true;
        read.castSpells.add(action.spell);
      }
    }
    if (!fights) continue;
    read.fightStates.add(name);
    if (state.walkDurationMs !== undefined) {
      read.walkMs = Math.min(read.walkMs ?? Infinity, state.walkDurationMs);
    }
  }
  read.aggressive = brain.transitions.some(
    (transition) =>
      read.fightStates.has(transition.to) &&
      !mentionsAttacked(transition.if) &&
      namesPlayer(transition),
  );
  return read;
}

function mentionsAttacked(node: ConditionNode<BrainCondition>): boolean {
  if (isConditionGroup(node)) return node.rules.some(mentionsAttacked);
  return node.cond === "attacked";
}

/** Hunting a rat is not hunting a player, so only a transition whose selectors name the player tile counts. */
function namesPlayer(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(namesPlayer);
  if (typeof value !== "object" || value === null) return false;
  const { tileIds } = value as { tileIds?: unknown };
  if (Array.isArray(tileIds) && tileIds.includes(PLAYER_TILE_ID)) return true;
  return Object.values(value).some(namesPlayer);
}

function harmOf(spell: NaturalSpell | undefined): number {
  if (!spell || spell.effect.kind !== "bolt" || spell.effect.on !== "target") return 0;
  return Math.max(0, spell.effect.damage ?? 0);
}

type SpellRate = { damagePerSecond: number; castingShare: number };

/**
 * Each spell is cast as often as its cooldown allows, and the time spent
 * casting it is time the body is not swinging. Statuses and the target's
 * defence are left out, so a caster reads a little harder than it is.
 */
function spellRate(battler: BattlerDef, castSpells: ReadonlySet<number>): SpellRate {
  let damagePerSecond = 0;
  let castingShare = 0;
  for (const position of castSpells) {
    const spell = battler.spells?.[position - 1];
    const damage = harmOf(spell);
    if (!spell || damage === 0) continue;
    const castMs = spell.castTimeMs ?? 0;
    const periodMs = Math.max(spell.cooldownMs, castMs, 1);
    const blow = spellPower(damage, spell.requirements, battler.masteries, spell.physical);
    damagePerSecond += (blow * stoneHitChance(spell, battler.masteries) * 1000) / periodMs;
    castingShare += castMs / periodMs;
  }
  return { damagePerSecond, castingShare: Math.min(1, castingShare) };
}

/** Dodge is read against an untrained attacker, so it belongs to the body alone. */
const REFERENCE_REFLEX = FLEE_BASE;

/** Defence is read against a blow this size, so a little armour does not double a body's life. */
export const REFERENCE_BLOW = 10;

type HeldWeapon = { weapon: WeaponItem; chance: number };

/**
 * The main-hand weapons a kit can put in the hand, with the chance of each, in
 * the order `equipmentFromKit` draws them. Whatever is left, and anything drawn
 * that is not a weapon, is the natural weapon.
 */
function heldWeapons(battler: BattlerDef, tilesById: Record<string, TileDef>): HeldWeapon[] {
  const held: HeldWeapon[] = [];
  let left = 1;
  for (const entry of battler.kit ?? []) {
    if (entry.slot !== "weapon") continue;
    const taken = (left * entry.chance) / MAX_KIT_CHANCE;
    const def = tilesById[entry.tileId];
    const item = def ? resolveItem(def) : null;
    if (item?.type !== "weapon") continue;
    held.push({ weapon: item, chance: taken });
    left -= taken;
  }
  held.push({ weapon: battler.naturalWeapon, chance: left });
  return held;
}

function damagePerSecond(stats: FightingStats): number {
  return (stats.damage * stats.hitChance * 1000) / swingIntervalMs(stats);
}

/** Hit points stretched by the share of blows dodged and by what the guard takes off a blow. */
function lastingHp(stats: FightingStats): number {
  const dodged = stats.canDodge ? dodgeChance(stats.flee, REFERENCE_REFLEX) : 0;
  const guarded = 1 + (GUARD_WEIGHT * Math.max(0, stats.def)) / REFERENCE_BLOW;
  return (stats.maxHp * guarded) / (1 - dodged);
}

/** The geometric mean of how fast a body deals damage and how much it takes to put down. */
function powerOf(battler: BattlerDef, held: readonly HeldWeapon[], spells: SpellRate): number {
  let melee = 0;
  let lasting = 0;
  for (const { weapon, chance } of held) {
    const stats = fightingStats(battler, weapon);
    melee += chance * damagePerSecond(stats);
    lasting += chance * lastingHp(stats);
  }
  const dealt = melee * (1 - spells.castingShare) + spells.damagePerSecond;
  return Math.sqrt(dealt * lasting);
}

function playerMasteriesAt(level: number, tilesById: Record<string, TileDef>): Masteries {
  const base = resolveBattler(tilesById[PLAYER_TILE_ID]!)!.masteries;
  return { ...base, sharp: level, toughness: level, agility: level };
}

const NO_SPELLS: SpellRate = { damagePerSecond: 0, castingShare: 0 };

/**
 * The same power read off a player at each level, holding that level's sword:
 * the scale a creature's power is read against. No fight is fought.
 */
function playerPowerCurve(tilesById: Record<string, TileDef>): number[] {
  const player = resolveBattler(tilesById[PLAYER_TILE_ID]!)!;
  return Array.from({ length: MAX_MASTERY + 1 }, (_, level) => {
    const body = { ...player, masteries: playerMasteriesAt(level, tilesById) };
    const swordId = swordAtLevel(level);
    const sword = swordId && tilesById[swordId] ? resolveItem(tilesById[swordId]) : null;
    const held =
      sword?.type === "weapon" ? [{ weapon: sword, chance: 1 }] : heldWeapons(player, tilesById);
    return powerOf(body, held, NO_SPELLS);
  });
}

const curves = new WeakMap<Record<string, TileDef>, number[]>();

function curveFor(tilesById: Record<string, TileDef>): number[] {
  let curve = curves.get(tilesById);
  if (!curve) {
    curve = playerPowerCurve(tilesById);
    curves.set(tilesById, curve);
  }
  return curve;
}

/**
 * The player level, with a fraction, whose power matches. Past the last level
 * it carries on in proportion to power, so a body beyond any player still
 * reads how far beyond.
 */
function levelForPower(power: number, curve: readonly number[]): number {
  const top = curve.length - 1;
  if (power >= curve[top]!) return (top * power) / curve[top]!;
  if (power <= curve[0]!) return 0;
  let level = 0;
  while (curve[level + 1]! < power) level++;
  const low = curve[level]!;
  const high = curve[level + 1]!;
  return level + (power - low) / Math.max(high - low, Number.EPSILON);
}

function factorsOf(def: TileDef, brain: FightingBrain, spells: SpellRate): RatingFactors {
  const walkMs = brain.walkMs ?? resolveWalkDurationMs(def);
  const pace = Math.min(
    MAX_PACE_FACTOR,
    Math.max(MIN_PACE_FACTOR, (WALK_DURATION_MS / walkMs) ** PACE_EXPONENT),
  );
  return {
    pace,
    flying: def.affectedByGravity === false ? FLYING_FACTOR : 1,
    aggressive: brain.aggressive ? AGGRESSIVE_FACTOR : 1,
    ranged: brain.shoots || spells.damagePerSecond > 0 ? RANGED_FACTOR : 1,
  };
}

const NO_FACTORS: RatingFactors = { pace: 1, flying: 1, aggressive: 1, ranged: 1 };

/**
 * The star a creature shows: the rating of the player whose damage and
 * staying power match its own, counting the spells its brain casts at its
 * prey, then moved by how hard it is to walk away from. Experience is still
 * weighed against `battlerRating`.
 */
export function readCreatureRating(
  def: TileDef,
  tilesById: Record<string, TileDef>,
): CreatureRatingReading {
  const battler = resolveBattler(def);
  if (!battler) return { rating: MIN_RATING, level: null, factors: NO_FACTORS };
  if (battler.rating !== undefined) {
    return { rating: battler.rating, level: null, factors: NO_FACTORS };
  }
  if (!hurtsAnybody(battler) || !tilesById[PLAYER_TILE_ID]) {
    return { rating: MIN_RATING, level: null, factors: NO_FACTORS };
  }

  const brain = readBrain(resolveBrain(def), battler.spells ?? []);
  const spells = spellRate(battler, brain.castSpells);
  const power = powerOf(battler, heldWeapons(battler, tilesById), spells);
  const level = levelForPower(power, curveFor(tilesById));
  const factors = factorsOf(def, brain, spells);
  const base = rating(playerMasteriesAt(level, tilesById));
  const moved = base * factors.pace * factors.flying * factors.aggressive * factors.ranged;
  return { rating: Math.max(MIN_HARMFUL_RATING, Math.round(moved)), level, factors };
}

const ratingsByDef = new WeakMap<TileDef, number>();

export function creatureRating(def: TileDef, tilesById: Record<string, TileDef>): number {
  const cached = ratingsByDef.get(def);
  if (cached !== undefined) return cached;
  const reading = readCreatureRating(def, tilesById).rating;
  ratingsByDef.set(def, reading);
  return reading;
}
