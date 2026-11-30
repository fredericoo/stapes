import {
  armorSlotOf,
  resolveItem,
  resolvePriceOverride,
  resolveWorth,
  type ArmorItem,
  type ConsumableItem,
  type ItemDef,
} from "./item";
import { rating } from "./mastery";
import type { TileDef } from "./types";

export const ITEM_CATEGORIES = [
  "weapon",
  "shield",
  "armour",
  "charm",
  "stone",
  "container",
  "food",
  "potion",
  "spoils",
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  weapon: "Weapons",
  shield: "Shields",
  armour: "Armour",
  charm: "Charms",
  stone: "Stones",
  container: "Bags",
  food: "Food",
  potion: "Potions",
  spoils: "Spoils",
};

export const FED_STATUS = "fed";

export const PRICE_PER_RATING = 5;
export const WEAPON_BASE_PRICE = 5;
export const STONE_BASE_PRICE = 20;
export const PRICE_PER_DEF = 10;
export const PRICE_PER_RESIST = 7;
export const PRICE_PER_ELEMENT = 25;
export const PRICE_PER_MASTERY_BONUS = 5;
export const KNOCKBACK_IMMUNE_PRICE = 10;
export const PRICE_PER_SHIELD_DEF = 30;
export const PRICE_PER_HP_A_MINUTE = 5;
export const PRICE_PER_CHARM_STATUS = 10;
export const PRICE_PER_CONSUMABLE_HP = 0.4;
export const PRICE_PER_FED_MINUTE = 1;
export const PRICE_PER_CONTAINER_SQUARE = 4;

const MS_PER_MINUTE = 60_000;

/**
 * Money has no category: cash is a field on each side of a trade, never an
 * item on it.
 */
export function itemCategory(def: TileDef): ItemCategory | null {
  const item = resolveItem(def);
  if (!item || resolveWorth(def) > 0) return null;
  return categoryOf(item);
}

export function categoryOf(item: ItemDef): ItemCategory {
  switch (item.type) {
    case "weapon":
      return "weapon";
    case "shield":
      return "shield";
    case "armor":
      return armorSlotOf(item) === "charm" ? "charm" : "armour";
    case "charm":
      return "charm";
    case "stone":
      return "stone";
    case "container":
      return "container";
    case "consumable":
      return grantsFed(item) ? "food" : "potion";
    case "artifact":
      return "spoils";
  }
}

function grantsFed(consumable: ConsumableItem): boolean {
  return consumable.statuses?.some((grant) => grant.id === FED_STATUS) ?? false;
}

/** What a merchant sells one of these for. 0 is an item no merchant trades. */
export function itemPrice(def: TileDef): number {
  const item = resolveItem(def);
  if (!item || resolveWorth(def) > 0) return 0;
  return resolvePriceOverride(def) ?? computedPrice(item);
}

/**
 * Weapons and stones are priced by the rating of a body that just meets their
 * requirements, because that is what each family's rungs are balanced
 * against; a bow and an axe at one rung do very different damage. Spoils have
 * no stats to price, so they are 0 unless authored.
 */
export function computedPrice(item: ItemDef): number {
  switch (item.type) {
    case "weapon":
      return WEAPON_BASE_PRICE + PRICE_PER_RATING * rating(item.requirements ?? {});
    case "stone":
      return STONE_BASE_PRICE + PRICE_PER_RATING * rating(item.requirements ?? {});
    case "armor":
      return armourPrice(item);
    case "shield":
      return atLeastOne(PRICE_PER_SHIELD_DEF * item.def);
    case "charm": {
      const hpAMinute = ((item.hp ?? 0) * MS_PER_MINUTE) / item.everyMs;
      const statuses = item.statuses?.length ?? 0;
      return atLeastOne(PRICE_PER_HP_A_MINUTE * hpAMinute + PRICE_PER_CHARM_STATUS * statuses);
    }
    case "container":
      return atLeastOne(PRICE_PER_CONTAINER_SQUARE * item.size);
    case "consumable":
      return atLeastOne(
        PRICE_PER_CONSUMABLE_HP * item.hp + PRICE_PER_FED_MINUTE * meanFedMinutes(item),
      );
    case "artifact":
      return 0;
  }
}

function armourPrice(armor: ArmorItem): number {
  const resist = Object.values(armor.resist ?? {}).reduce((sum, level) => sum + level, 0);
  const bonus = Object.values(armor.masteryBonus ?? {}).reduce((sum, level) => sum + level, 0);
  return atLeastOne(
    PRICE_PER_DEF * armor.def +
      PRICE_PER_RESIST * resist +
      PRICE_PER_ELEMENT * (armor.elements?.length ?? 0) +
      PRICE_PER_MASTERY_BONUS * bonus +
      (armor.knockbackImmune ? KNOCKBACK_IMMUNE_PRICE : 0),
  );
}

/** A grant with no range lasts the status's own length, which is not known here, so it counts 0. */
function meanFedMinutes(consumable: ConsumableItem): number {
  let minutes = 0;
  for (const grant of consumable.statuses ?? []) {
    if (grant.id !== FED_STATUS || grant.fromMs === undefined || grant.toMs === undefined) continue;
    const chance = (grant.chance ?? 100) / 100;
    minutes += (chance * (grant.fromMs + grant.toMs)) / 2 / MS_PER_MINUTE;
  }
  return minutes;
}

function atLeastOne(price: number): number {
  return Math.max(1, Math.round(price));
}
