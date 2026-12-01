import * as v from "valibot";

import { type Element, ELEMENTS } from "./element";

export type WeaponMastery = "fist" | "sharp" | "blunt" | "ranged" | "arcane";

export type BodyMastery = "toughness" | "agility";

export type ElementMastery = Element;

export type GatheringMastery = "mining";

export type Mastery = WeaponMastery | BodyMastery | ElementMastery | GatheringMastery;

export const WEAPON_MASTERIES: WeaponMastery[] = ["fist", "sharp", "blunt", "ranged", "arcane"];

export const BODY_MASTERIES: BodyMastery[] = ["toughness", "agility"];

export const GATHERING_MASTERIES: GatheringMastery[] = ["mining"];

export const MASTERIES: Mastery[] = [
  ...WEAPON_MASTERIES,
  ...BODY_MASTERIES,
  ...ELEMENTS,
  ...GATHERING_MASTERIES,
];

export const MAGIC_MASTERIES: Mastery[] = ["arcane", ...ELEMENTS];

export const PHYSICAL_MASTERIES: Mastery[] = MASTERIES.filter(
  (mastery) => !MAGIC_MASTERIES.includes(mastery),
);

export const MASTERY_LABELS: Record<Mastery, string> = {
  fist: "Fist",
  sharp: "Sharp",
  blunt: "Blunt",
  ranged: "Ranged",
  arcane: "Arcane",
  toughness: "Toughness",
  agility: "Agility",
  fire: "Fire",
  water: "Water",
  nature: "Nature",
  mining: "Mining",
};

export const MIN_MASTERY = 0;
export const MAX_MASTERY = 100;

export type Masteries = Partial<Record<Mastery, number>>;

export function masteryLevel(masteries: Masteries, mastery: Mastery): number {
  return masteries[mastery] ?? MIN_MASTERY;
}

export const NO_MASTERY_BONUS: Masteries = {};

export function withMasteryBonus(masteries: Masteries, bonus: Masteries): Masteries {
  if (bonus === NO_MASTERY_BONUS) return masteries;
  let boosted: Masteries | null = null;
  for (const mastery of MASTERIES) {
    const extra = bonus[mastery] ?? 0;
    if (extra === 0) continue;
    boosted ??= { ...masteries };
    boosted[mastery] = Math.min(
      MAX_MASTERY,
      Math.max(MIN_MASTERY, masteryLevel(masteries, mastery) + extra),
    );
  }
  return boosted ?? masteries;
}

export function spellElements(requirements: Masteries | undefined): Element[] {
  if (!requirements) return [];
  return ELEMENTS.filter((element) => (requirements[element] ?? 0) > 0);
}

export const REQUIREMENTS_MET = 1;

export function meetsRequirements(
  masteries: Masteries,
  requirements: Masteries | undefined,
): boolean {
  if (!requirements) return true;
  return MASTERIES.every(
    (mastery) => masteryLevel(masteries, mastery) >= (requirements[mastery] ?? 0),
  );
}

export function meetsMagicRequirements(
  masteries: Masteries,
  requirements: Masteries | undefined,
): boolean {
  if (!requirements) return true;
  return MAGIC_MASTERIES.every(
    (mastery) => masteryLevel(masteries, mastery) >= (requirements[mastery] ?? 0),
  );
}

export function requirementShare(
  masteries: Masteries,
  requirements: Masteries | undefined,
): number {
  if (!requirements) return REQUIREMENTS_MET;

  let asked = 0;
  let brought = 0;
  for (const mastery of MASTERIES) {
    const required = requirements[mastery] ?? 0;
    if (required <= 0) continue;
    asked += required;
    brought += Math.min(required, masteryLevel(masteries, mastery));
  }

  if (asked === 0) return REQUIREMENTS_MET;
  return brought / asked;
}

export function requirementShortfall(
  masteries: Masteries,
  requirements: Masteries | undefined,
): number {
  if (!requirements) return 0;

  let missing = 0;
  for (let i = 0; i < MASTERIES.length; i++) {
    const mastery = MASTERIES[i]!;
    const required = requirements[mastery] ?? 0;
    if (required <= 0) continue;
    missing += Math.max(0, required - masteryLevel(masteries, mastery));
  }
  return missing;
}

export function physicalShortfall(
  masteries: Masteries,
  requirements: Masteries | undefined,
): number {
  if (!requirements) return 0;

  let missing = 0;
  for (let i = 0; i < PHYSICAL_MASTERIES.length; i++) {
    const mastery = PHYSICAL_MASTERIES[i]!;
    const required = requirements[mastery] ?? 0;
    if (required <= 0) continue;
    missing += Math.max(0, required - masteryLevel(masteries, mastery));
  }
  return missing;
}

export function requirementCoverage(
  masteries: Masteries,
  requirements: Masteries | undefined,
): number {
  if (!requirements) return REQUIREMENTS_MET;

  let asked = 0;
  let brought = 0;
  for (const mastery of MASTERIES) {
    const required = requirements[mastery] ?? 0;
    if (required <= 0) continue;
    asked += required;
    brought += masteryLevel(masteries, mastery);
  }

  if (asked === 0) return REQUIREMENTS_MET;
  return brought / asked;
}

export type MasteryXp = Partial<Record<Mastery, number>>;

export const XP_PER_LEVEL_SQUARED = 4;

/**
 * Experience never reads below this, even with none at all. An element at 0
 * could never be earned, because only a stone that asks for a point of the
 * element pays it.
 */
export const MIN_EARNED_MASTERY = 1;

export function xpForLevel(level: number): number {
  if (level <= MIN_EARNED_MASTERY) return 0;
  return XP_PER_LEVEL_SQUARED * level * level;
}

export function levelForXp(xp: number): number {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / XP_PER_LEVEL_SQUARED));
  return Math.min(MAX_MASTERY, Math.max(MIN_EARNED_MASTERY, level));
}

export function progressToNextLevel(xp: number): number {
  const level = levelForXp(xp);
  if (level >= MAX_MASTERY) return 0;
  const from = xpForLevel(level);
  const to = xpForLevel(level + 1);
  return Math.max(0, Math.min(1, (Math.max(0, xp) - from) / (to - from)));
}

export function hasExperience(xp: MasteryXp | undefined): xp is MasteryXp {
  if (!xp) return false;
  for (const mastery of MASTERIES) {
    if ((xp[mastery] ?? 0) > 0) return true;
  }
  return false;
}

export function asEarned(masteries: Masteries): Masteries {
  const earned: Masteries = {};
  for (const mastery of MASTERIES) {
    earned[mastery] = Math.max(MIN_EARNED_MASTERY, masteryLevel(masteries, mastery));
  }
  return earned;
}

export function masteriesFromXp(xp: MasteryXp): Masteries {
  const masteries: Masteries = {};
  for (const mastery of MASTERIES) {
    masteries[mastery] = levelForXp(xp[mastery] ?? 0);
  }
  return masteries;
}

export function xpFromMasteries(masteries: Masteries): MasteryXp {
  const xp: MasteryXp = {};
  for (const mastery of MASTERIES) {
    const level = masteryLevel(masteries, mastery);
    if (level > MIN_EARNED_MASTERY) xp[mastery] = xpForLevel(level);
  }
  return xp;
}

export const RATING_PER_BEST_WEAPON = 0.5;
export const RATING_PER_ARCANE = 0.5;
export const RATING_PER_TOUGHNESS = 0.3;
export const RATING_PER_AGILITY = 0.2;

export const MIN_RATING = 1;

export const RATING_GLYPH = "*";

const HELD_WEAPON_MASTERIES: Mastery[] = WEAPON_MASTERIES.filter((mastery) => mastery !== "arcane");

function bestWeaponLevel(masteries: Masteries): number {
  let best = 0;
  for (const mastery of HELD_WEAPON_MASTERIES) {
    best = Math.max(best, masteryLevel(masteries, mastery));
  }
  return best;
}

/**
 * Arcane is added to the best held weapon instead of competing with it: a
 * stone is cast from the hand the weapon is not in, so a body uses both in one
 * fight.
 */
export function rating(masteries: Masteries): number {
  const raw =
    RATING_PER_BEST_WEAPON * bestWeaponLevel(masteries) +
    RATING_PER_ARCANE * masteryLevel(masteries, "arcane") +
    RATING_PER_TOUGHNESS * masteryLevel(masteries, "toughness") +
    RATING_PER_AGILITY * masteryLevel(masteries, "agility");
  return Math.max(MIN_RATING, Math.round(raw));
}

/**
 * How much of a level in this mastery `rating` counts, or 0 for one it ignores.
 * Every held weapon tied for best gets the weapon share, because raising any of
 * them raises the rating.
 */
export function ratingWeight(masteries: Masteries, mastery: Mastery): number {
  if (mastery === "toughness") return RATING_PER_TOUGHNESS;
  if (mastery === "agility") return RATING_PER_AGILITY;
  if (mastery === "arcane") return RATING_PER_ARCANE;
  if (!HELD_WEAPON_MASTERIES.includes(mastery)) return 0;
  return masteryLevel(masteries, mastery) === bestWeaponLevel(masteries)
    ? RATING_PER_BEST_WEAPON
    : 0;
}

export const NOTHING_BELOW_RATIO = 1 / 4;

export const BENEATH_YOU_EXPONENT = 4;

export const MAX_XP_MULTIPLIER = 2;

/**
 * A creature's star is the level of the player it matches, so a fair fight is
 * already as hard as a fight worth taking and pays the top rate; anything
 * harder pays the same, and anything easier falls off from there.
 */
export function experienceMultiplier(theirRating: number, yourRating: number): number {
  const r = theirRating / Math.max(MIN_RATING, yourRating);
  if (r < NOTHING_BELOW_RATIO) return 0;
  if (r >= 1) return MAX_XP_MULTIPLIER;
  return MAX_XP_MULTIPLIER * r ** BENEATH_YOU_EXPONENT;
}

export function standingIn(masteries: Masteries, mastery: Mastery): number {
  return BODY_MASTERIES.includes(mastery as BodyMastery)
    ? rating(masteries)
    : masteryLevel(masteries, mastery);
}

export function masteryMultiplier(
  theirRating: number,
  masteries: Masteries,
  mastery: Mastery,
): number {
  return experienceMultiplier(theirRating, standingIn(masteries, mastery));
}

const masteryLevelSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(MIN_MASTERY),
  v.maxValue(MAX_MASTERY),
);

const masteryShiftSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(-MAX_MASTERY),
  v.maxValue(MAX_MASTERY),
);

/** A `masteryBonus`: unlike a level or a requirement, an entry may be negative. */
export const masteryBonusSchema = v.object(
  Object.fromEntries(
    MASTERIES.map((mastery) => [mastery, v.optional(masteryShiftSchema)]),
  ) as Record<Mastery, v.OptionalSchema<typeof masteryShiftSchema, undefined>>,
);

export const masteriesSchema = v.object(
  Object.fromEntries(
    MASTERIES.map((mastery) => [mastery, v.optional(masteryLevelSchema)]),
  ) as Record<Mastery, v.OptionalSchema<typeof masteryLevelSchema, undefined>>,
);

const masteryXpSchema = v.pipe(v.number(), v.finite(), v.minValue(0));

export const masteryXpBlockSchema = v.object(
  Object.fromEntries(MASTERIES.map((mastery) => [mastery, v.optional(masteryXpSchema)])) as Record<
    Mastery,
    v.OptionalSchema<typeof masteryXpSchema, undefined>
  >,
);
