import {
  type BattlerDef,
  FLEE_BASE,
  type FightingStats,
  fightingStats,
  maxHpFrom,
  type NaturalSpell,
  resolveBattler,
  spellPower,
  stoneHitChance,
} from "../lib/battler";
import { type BrainCondition, type BrainDef, resolveBrain } from "../lib/brain";
import { type ConditionNode, isConditionGroup } from "../lib/conditions";
import { MELEE_REACH, resolveItem, type StatusGrant, type WeaponItem } from "../lib/item";
import { MAX_KIT_CHANCE } from "../lib/kit";
import { type Masteries, MAX_MASTERY, MIN_RATING, rating } from "../lib/mastery";
import type { StatusDef } from "../lib/status";
import type { TileDef } from "../lib/types";
import { dodgeChance, GUARD_WEIGHT, swingIntervalMs } from "./combat";
import { PLAYER_TILE_ID, TICK_MS, WALK_DURATION_MS } from "./constants";
import { resolveWalkDurationMs } from "./movement";
import { advanceStatuses, landingRange, type StatusInstance } from "./statuses";
import { swordAtLevel } from "./swordLadder";

/** A body that keeps pace with a player cannot be walked away from; one that cannot is a fight the player chooses. */
export const PACE_EXPONENT = 0.25;
export const MIN_PACE_FACTOR = 0.8;
export const MAX_PACE_FACTOR = 1.2;
export const FLYING_FACTOR = 1.1;
export const SWIMMING_FACTOR = 1.05;
export const AGGRESSIVE_FACTOR = 1.15;
/** Each cell of reach past arm's length is a share of the approach the player spends being hit. */
export const REACH_SHARE_PER_CELL = 0.05;
export const MAX_REACH_FACTOR = 1.3;
/** A brain that backs off to keep its distance (`attack_range`) with something that reaches is hard to close on. */
export const KITING_FACTOR = 1.15;

/** Lasting hit points added for each status a body cannot be given, up to `MAX_IMMUNITY_SHARE`. */
export const IMMUNITY_SHARE = 0.03;
export const MAX_IMMUNITY_SHARE = 0.15;
export const KNOCKBACK_IMMUNE_SHARE = 0.05;

/**
 * How much of the victim's fighting a status takes away while it runs. One that
 * ends on damage is broken by the next blow, so it is worth a fraction of one
 * that holds.
 */
export const INCAPACITATING_SEVERITY = 1;
export const BROKEN_BY_DAMAGE_SEVERITY = 0.3;
export const HAMPERING_SEVERITY = 0.25;
/** A victim cannot be kept down all of the time: it acts between applications. */
export const MAX_CONTROL_SHARE = 0.5;

/** One is kept for bodies that cannot hurt anybody, so anything that can reads above them. */
export const MIN_HARMFUL_RATING = 2;

/** Dodge is read against an untrained attacker, so it belongs to the body alone. */
const REFERENCE_REFLEX = FLEE_BASE;

/** Defence is read against a blow this size, so a little armour does not double a body's life. */
export const REFERENCE_BLOW = 10;

export type RatingContext = {
  tilesById: Record<string, TileDef>;
  statusDefs: Record<string, StatusDef>;
};

export type RatingFactors = {
  pace: number;
  flying: number;
  swimming: number;
  aggressive: number;
  reach: number;
  kiting: number;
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
      if (action.action === "cast" && action.of && aimsAtTarget(spells[action.spell - 1])) {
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

const brains = new WeakMap<TileDef, FightingBrain>();

function brainOf(def: TileDef, body: BattlerDef): FightingBrain {
  let read = brains.get(def);
  if (!read) {
    read = readBrain(resolveBrain(def), body.spells ?? []);
    brains.set(def, read);
  }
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

function aimsAtTarget(spell: NaturalSpell | undefined): spell is NaturalSpell {
  if (!spell || spell.effect.kind !== "bolt" || spell.effect.on !== "target") return false;
  return (spell.effect.damage ?? 0) > 0 || (spell.effect.statuses?.length ?? 0) > 0;
}

/** A status grant reaching the victim this many times a second, its own chance included. */
type Landing = { grant: StatusGrant; perSecond: number };

type Offence = { damagePerSecond: number; castingShare: number; landings: Landing[] };

/**
 * One rotation swings each hand in turn and waits each blow's own interval, so
 * its rate is the rotation's damage over the rotation's time.
 */
function swingOffence(swings: readonly FightingStats[]): Offence {
  let damage = 0;
  let ms = 0;
  for (const swing of swings) {
    damage += swing.damage * swing.hitChance;
    ms += swingIntervalMs(swing);
  }
  const landings = swings.flatMap((swing) =>
    swing.statuses.map((grant) => ({
      grant,
      perSecond: (swing.hitChance * (grant.chance / 100) * 1000) / Math.max(ms, 1),
    })),
  );
  return { damagePerSecond: ms > 0 ? (damage * 1000) / ms : 0, castingShare: 0, landings };
}

/**
 * Each spell is cast as often as its cooldown allows, and the time spent
 * casting it is time the body is not swinging.
 */
function spellOffence(body: BattlerDef, castSpells: ReadonlySet<number>): Offence {
  let damagePerSecond = 0;
  let castingShare = 0;
  const landings: Landing[] = [];
  for (const position of castSpells) {
    const spell = body.spells?.[position - 1];
    if (!aimsAtTarget(spell) || spell.effect.kind !== "bolt") continue;
    const castMs = spell.castTimeMs ?? 0;
    const periodMs = Math.max(spell.cooldownMs, castMs, 1);
    const hits = stoneHitChance(spell, body.masteries);
    const blow = spellPower(
      spell.effect.damage ?? 0,
      spell.requirements,
      body.masteries,
      spell.physical,
    );
    damagePerSecond += (blow * hits * 1000) / periodMs;
    castingShare += castMs / periodMs;
    for (const grant of spell.effect.statuses ?? []) {
      landings.push({ grant, perSecond: (hits * ((grant.chance ?? 100) / 100) * 1000) / periodMs });
    }
  }
  return { damagePerSecond, castingShare: Math.min(1, castingShare), landings };
}

type StatusWorth = { damage: number; durationMs: number; severity: number };

/**
 * One landing of the status on a player at `victimLevel`, run through
 * `advanceStatuses` until it wears off: the damage it does over its whole
 * duration, and how much of the victim's fighting it takes away meanwhile.
 */
function statusWorth(
  grant: StatusGrant,
  victimLevel: number,
  context: RatingContext,
): StatusWorth | null {
  const def = context.statusDefs[grant.id];
  if (!def) return null;
  const range = landingRange(grant, def, { AGILITY: victimLevel, TOUGHNESS: victimLevel });
  const durationMs = (range.fromMs + range.toMs) / 2;
  if (durationMs <= 0) return null;

  const player = resolveBattler(context.tilesById[PLAYER_TILE_ID]!)!;
  const maxHp = maxHpFrom(player.baseHp, victimLevel);
  let statuses: readonly StatusInstance[] = [
    {
      defId: def.id,
      durationMs,
      remainingMs: durationMs,
      sinceEffectMs: 0,
      ...(def.onset?.hp ? { onsetDue: true as const } : {}),
    },
  ];
  let damage = 0;
  while (statuses.length > 0) {
    const tick = advanceStatuses(
      statuses,
      TICK_MS,
      { hp: maxHp, maxHp, statuses },
      context.statusDefs,
    );
    for (const change of tick.hpChanges) damage += Math.max(0, -change.amount);
    statuses = tick.statuses;
  }

  const scope = {
    DURATION_SEC: durationMs / 1000,
    REMAINING_SEC: durationMs / 1000,
    ELAPSED_SEC: 0,
    MAX_HP: maxHp,
    HP: maxHp,
    statuses: [],
  };
  const hampers =
    def.walkSpeedPercent < 0 ||
    Object.values(def.modifiers ?? {}).some((formula) => formula && formula.evaluate(scope) < 0);
  let severity = 0;
  if (def.incapacitates) {
    severity = def.endsOnDamage ? BROKEN_BY_DAMAGE_SEVERITY : INCAPACITATING_SEVERITY;
  } else if (hampers) {
    severity = HAMPERING_SEVERITY;
  }
  return { damage, durationMs, severity };
}

type StatusEffect = { damagePerSecond: number; controlShare: number };

/**
 * A status that does not stack is only ever on the victim once, so it lands
 * at most once a duration however often it is rolled.
 */
function statusEffect(
  landings: readonly Landing[],
  victimLevel: number,
  context: RatingContext,
): StatusEffect {
  let damagePerSecond = 0;
  let controlShare = 0;
  for (const { grant, perSecond } of landings) {
    const worth = statusWorth(grant, victimLevel, context);
    if (!worth) continue;
    const stacks = context.statusDefs[grant.id]?.stacks ?? false;
    const rate = stacks ? perSecond : Math.min(perSecond, 1000 / worth.durationMs);
    damagePerSecond += rate * worth.damage;
    controlShare += ((rate * worth.durationMs) / 1000) * worth.severity;
  }
  return { damagePerSecond, controlShare: Math.min(MAX_CONTROL_SHARE, controlShare) };
}

/** Hit points stretched by the share of blows dodged and by what the guard takes off a blow. */
function lastingHp(stats: FightingStats): number {
  const dodged = stats.canDodge ? dodgeChance(stats.flee, REFERENCE_REFLEX) : 0;
  const guarded = 1 + (GUARD_WEIGHT * Math.max(0, stats.def)) / REFERENCE_BLOW;
  return (stats.maxHp * guarded) / (1 - dodged);
}

function hardiness(body: BattlerDef): number {
  const immunities = Math.min(MAX_IMMUNITY_SHARE, IMMUNITY_SHARE * (body.immuneTo?.length ?? 0));
  return (1 + immunities) * (1 + (body.knockbackImmune ? KNOCKBACK_IMMUNE_SHARE : 0));
}

type Power = { power: number; dealt: number };

/**
 * The geometric mean of how fast a body deals damage and how much it takes to
 * put down. Time the victim spends asleep or dazed is time it is not hitting
 * back, so control stretches the body's life.
 */
function powerOf(
  body: BattlerDef,
  swings: readonly FightingStats[],
  spells: Offence,
  status: StatusEffect,
): Power {
  const melee = swingOffence(swings).damagePerSecond;
  const dealt = melee * (1 - spells.castingShare) + spells.damagePerSecond + status.damagePerSecond;
  let lasting = 0;
  for (const swing of swings) lasting += lastingHp(swing) / swings.length;
  lasting *= hardiness(body) / (1 - status.controlShare);
  return { power: Math.sqrt(dealt * lasting), dealt };
}

function playerMasteriesAt(level: number, tilesById: Record<string, TileDef>): Masteries {
  const base = resolveBattler(tilesById[PLAYER_TILE_ID]!)!.masteries;
  return { ...base, sharp: level, toughness: level, agility: level };
}

const NO_OFFENCE: Offence = { damagePerSecond: 0, castingShare: 0, landings: [] };
const NO_STATUS: StatusEffect = { damagePerSecond: 0, controlShare: 0 };

/**
 * The main-hand weapons a kit can put in the hand, with the chance of each, in
 * the order `equipmentFromKit` draws them. Whatever is left, and anything drawn
 * that is not a weapon, is the natural weapon.
 */
export function kitWeapons(
  body: BattlerDef,
  tilesById: Record<string, TileDef>,
): { weapon: WeaponItem; chance: number }[] {
  const held: { weapon: WeaponItem; chance: number }[] = [];
  let left = 1;
  for (const entry of body.kit ?? []) {
    if (entry.slot !== "weapon") continue;
    const taken = (left * entry.chance) / MAX_KIT_CHANCE;
    const def = tilesById[entry.tileId];
    const item = def ? resolveItem(def) : null;
    if (item?.type !== "weapon") continue;
    held.push({ weapon: item, chance: taken });
    left -= taken;
  }
  held.push({ weapon: body.naturalWeapon, chance: left });
  return held;
}

/**
 * The same power read off a player at each level, holding that level's sword
 * or its own kit's weapons below the first rung: the scale a creature's power
 * is read against. No fight is fought.
 */
function playerPowerCurve(tilesById: Record<string, TileDef>): number[] {
  const player = resolveBattler(tilesById[PLAYER_TILE_ID]!)!;
  return Array.from({ length: MAX_MASTERY + 1 }, (_, level) => {
    const body = { ...player, masteries: playerMasteriesAt(level, tilesById) };
    const swordId = swordAtLevel(level);
    const sword = swordId && tilesById[swordId] ? resolveItem(tilesById[swordId]) : null;
    const held =
      sword?.type === "weapon" ? [{ weapon: sword, chance: 1 }] : kitWeapons(player, tilesById);
    let power = 0;
    for (const { weapon, chance } of held) {
      power += chance * powerOf(body, [fightingStats(body, weapon)], NO_OFFENCE, NO_STATUS).power;
    }
    return power;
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

function reachOf(
  body: BattlerDef,
  swings: readonly FightingStats[],
  castSpells: ReadonlySet<number>,
) {
  let cells = 0;
  for (const swing of swings) cells = Math.max(cells, swing.reach.cells);
  for (const position of castSpells) {
    const reach = body.spells?.[position - 1]?.reach;
    if (reach) cells = Math.max(cells, reach.cells);
  }
  return Math.max(0, cells - MELEE_REACH.cells);
}

function factorsOf(
  def: TileDef,
  body: BattlerDef,
  brain: FightingBrain,
  swings: readonly FightingStats[],
): RatingFactors {
  const walkMs = brain.walkMs ?? resolveWalkDurationMs(def);
  const pace = Math.min(
    MAX_PACE_FACTOR,
    Math.max(MIN_PACE_FACTOR, (WALK_DURATION_MS / walkMs) ** PACE_EXPONENT),
  );
  const extraCells = reachOf(body, swings, brain.castSpells);
  return {
    pace,
    flying: def.affectedByGravity === false ? FLYING_FACTOR : 1,
    swimming: def.swims ? SWIMMING_FACTOR : 1,
    aggressive: brain.aggressive ? AGGRESSIVE_FACTOR : 1,
    reach: Math.min(MAX_REACH_FACTOR, 1 + REACH_SHARE_PER_CELL * extraCells),
    kiting: brain.shoots && extraCells > 0 ? KITING_FACTOR : 1,
  };
}

const NO_FACTORS: RatingFactors = {
  pace: 1,
  flying: 1,
  swimming: 1,
  aggressive: 1,
  reach: 1,
  kiting: 1,
};

/**
 * The star a body shows when it swings `swings`, which carry what it holds and
 * wears as `effectiveBattler` reads them: the rating of the player whose damage
 * and staying power match its own, counting the spells its brain casts at its
 * prey and the statuses its blows and spells leave, then moved by how hard it
 * is to walk away from. Experience is weighed against it too.
 */
export function rateBody(
  def: TileDef,
  body: BattlerDef,
  swings: readonly FightingStats[],
  context: RatingContext,
): CreatureRatingReading {
  if (body.rating !== undefined) return { rating: body.rating, level: null, factors: NO_FACTORS };
  const playerTile = context.tilesById[PLAYER_TILE_ID];
  if (!playerTile || !resolveBattler(playerTile) || swings.length === 0) {
    return { rating: MIN_RATING, level: null, factors: NO_FACTORS };
  }

  const brain = brainOf(def, body);
  const spells = spellOffence(body, brain.castSpells);
  const curve = curveFor(context.tilesById);
  const landings = [...swingOffence(swings).landings, ...spells.landings];

  const bare = powerOf(body, swings, spells, NO_STATUS);
  const victimLevel = Math.min(MAX_MASTERY, Math.round(levelForPower(bare.power, curve)));
  const status = statusEffect(landings, victimLevel, context);
  const { power, dealt } = powerOf(body, swings, spells, status);
  if (dealt <= 0) return { rating: MIN_RATING, level: null, factors: NO_FACTORS };

  const level = levelForPower(power, curve);
  const factors = factorsOf(def, body, brain, swings);
  const base = rating(playerMasteriesAt(level, context.tilesById));
  const moved = Object.values(factors).reduce((product, factor) => product * factor, base);
  return { rating: Math.max(MIN_HARMFUL_RATING, Math.round(moved)), level, factors };
}

/**
 * The star a creature of this tile shows on average over what its kit can put
 * in its hand, wearing nothing: for reports, where there is no body yet. A
 * body in the world is rated on what it holds by `rateBody`.
 */
export function readCreatureRating(def: TileDef, context: RatingContext): CreatureRatingReading {
  const body = resolveBattler(def);
  if (!body) return { rating: MIN_RATING, level: null, factors: NO_FACTORS };
  let total = 0;
  let level = 0;
  let factors = NO_FACTORS;
  for (const { weapon, chance } of kitWeapons(body, context.tilesById)) {
    const reading = rateBody(def, body, [fightingStats(body, weapon)], context);
    total += chance * reading.rating;
    level += chance * (reading.level ?? 0);
    factors = reading.factors;
  }
  const harmless = total <= MIN_RATING;
  return {
    rating: Math.max(MIN_RATING, Math.round(total)),
    level: harmless ? null : level,
    factors,
  };
}
