import type { BattlerDef } from "../lib/battler";
import {
  aimedBlow,
  DEFAULT_BASE_HP,
  encumbrance,
  fightingStats,
  stoneHitChance,
} from "../lib/battler";
import {
  armorSlotOf,
  consumeVerb,
  isRanged,
  MELEE_REACH,
  PHYSICAL_BLOWS,
  reachOf,
  resolveItem,
  type ArcaneStoneItem,
  type ArmorItem,
  type ArmorSlot,
  type CharmItem,
  type ConjureEffect,
  type ConsumableItem,
  type ContainerItem,
  type ItemDef,
  type PhysicalBlow,
  type Reach,
  type ShieldItem,
  type SpellArea,
  type StatusGrant,
  type StoneSubject,
  type WeaponItem,
} from "../lib/item";
import type { AreaShape, AreaSubject } from "../lib/area";
import type { Element } from "../lib/element";
import { engravedName } from "../lib/engraving";
import type { ItemInstance } from "../lib/itemInstance";
import { formatDuration } from "../lib/duration";
import { countOf } from "../lib/piles";
import {
  asEarned,
  MASTERIES,
  MASTERY_LABELS,
  masteriesFromXp,
  masteryLevel,
  type Masteries,
  type Mastery,
  type MasteryXp,
  MAGIC_MASTERIES,
  physicalShortfall,
  xpFromMasteries,
} from "../lib/mastery";
import type { StatusDef } from "../lib/status";
import { bandLabel, HEADINGS, termSpoken, type TermKey } from "../lib/terms";
import type { AnchoredSprite } from "../lib/types";
import type { TileDef } from "../lib/types";
import { damageBand, damageBandOf, swingIntervalMs, type DamageBand } from "./combat";

export type ItemCardTone = "plain" | "good" | "bad";

export type ItemCardStat = {
  term: TermKey;
  value: string;
  base?: string;
  tone: ItemCardTone;
  against?: ItemCardResist[];
};

/** `have` is null on a card that is not read by anybody in particular. */
export type ItemCardRequirement = {
  mastery: Mastery;
  required: number;
  have: number | null;
  met: boolean;
};

export type ItemCardEffect = {
  id: string;
  name: string;
  description: string;
  tone: "good" | "bad";
  icon?: AnchoredSprite;
  chance: number | null;
  duration: string;
};

export type ItemCardBonus = {
  mastery: Mastery;
  extra: number;
};

export type ItemCardResist = {
  mastery: PhysicalBlow;
  extra: number;
};

export type ItemCard = {
  name: string;
  count: number | null;
  elements: Element[];
  kind: string | null;
  inscription: string | null;
  description: string | null;
  stats: ItemCardStat[];
  requirements: ItemCardRequirement[];
  bonuses: ItemCardBonus[];
  dormant: string | null;
  effects: ItemCardEffect[];
  effectsTitle: string;
  requirementsTitle: string;
  speech: string;
};

function percent(fraction: number): number {
  return Math.round(fraction * 100);
}

function bodyWith(masteries: BattlerDef["masteries"], weapon: WeaponItem): BattlerDef {
  return {
    baseHp: DEFAULT_BASE_HP,
    masteries,
    naturalWeapon: weapon,
    sight: { up: 0, down: 0 },
    kit: [],
  };
}

function durationOf(grant: StatusGrant, def: StatusDef): string {
  const fromMs = grant.fromMs ?? def.fromMs;
  const toMs = grant.toMs ?? def.toMs;
  return fromMs === toMs
    ? formatDuration(toMs)
    : `${formatDuration(fromMs)}–${formatDuration(toMs)}`;
}

function reachLine(thing: { reach?: Reach; projectile?: string }): string {
  const reach = reachOf(thing);
  const far = reach.min ? `${reach.min}–${reach.cells}` : `${reach.cells}`;
  if (isRanged(thing)) return `${far} cells, fired`;
  if (!reach.min && reach.cells <= MELEE_REACH.cells) return "Melee";
  return `${far} cells`;
}

function effectsFrom(
  grants: readonly (StatusGrant & { chance?: number })[] | undefined,
  statusDefs: Record<string, StatusDef>,
): ItemCardEffect[] {
  if (!grants?.length) return [];
  const effects: ItemCardEffect[] = [];
  for (const grant of grants) {
    const def = statusDefs[grant.id];
    if (!def) continue;
    effects.push({
      id: def.id,
      name: def.name,
      description: def.description,
      tone: def.tone,
      ...(def.icon ? { icon: def.icon } : {}),
      chance: grant.chance ?? null,
      duration: durationOf(grant, def),
    });
  }
  return effects;
}

function requirementsFrom(
  requirements: Masteries | undefined,
  masteries: BattlerDef["masteries"],
): ItemCardRequirement[] {
  const rows: ItemCardRequirement[] = [];
  for (const mastery of MASTERIES) {
    const required = requirements?.[mastery] ?? 0;
    if (required <= 0) continue;
    const have = masteryLevel(masteries, mastery);
    rows.push({ mastery, required, have, met: have >= required });
  }
  const missing = (row: ItemCardRequirement) => Math.max(0, row.required - (row.have ?? 0));
  return rows.sort((a, b) => missing(b) - missing(a));
}

function weaponStats(weapon: WeaponItem, masteries: BattlerDef["masteries"]): ItemCardStat[] {
  const yours = fightingStats(bodyWith(masteries, weapon), weapon);
  const own = fightingStats(bodyWith(asEarned(weapon.requirements ?? {}), weapon), weapon);

  const yourIntervalMs = swingIntervalMs(yours);
  const ownIntervalMs = swingIntervalMs(own);
  const yourHit = percent(yours.hitChance);
  const ownHit = percent(own.hitChance);
  const yourDamage = damageBand(yours);
  const ownDamage = damageBand(own);
  const yourDamageLabel = bandLabel(yourDamage.min, yourDamage.max);
  const ownDamageLabel = bandLabel(ownDamage.min, ownDamage.max);

  const stats: ItemCardStat[] = [
    {
      term: "damage",
      value: yourDamageLabel,
      ...(yourDamageLabel === ownDamageLabel ? {} : { base: ownDamageLabel }),
      tone: bandTone(yourDamage, ownDamage),
    },
    {
      term: "swing",
      value: formatDuration(yourIntervalMs),
      ...(yourIntervalMs === ownIntervalMs ? {} : { base: formatDuration(ownIntervalMs) }),
      tone: toneOf(ownIntervalMs, yourIntervalMs),
    },
    {
      term: "hit",
      value: `${yourHit}%`,
      ...(yourHit === ownHit ? {} : { base: `${ownHit}%` }),
      tone: toneOf(yourHit, ownHit),
    },
    { term: "range", value: reachLine(weapon), tone: "plain" },
  ];

  if (weapon.def > 0) {
    stats.push({
      term: "defence",
      value: `${weapon.def}`,
      tone: "good",
    });
  }
  if (weapon.knockback) {
    stats.push({ term: "knockback", value: cellsLabel(weapon.knockback), tone: "plain" });
  }

  return stats;
}

function bandTone(yours: DamageBand, own: DamageBand): ItemCardTone {
  const ceiling = toneOf(yours.max, own.max);
  return ceiling === "plain" ? toneOf(yours.min, own.min) : ceiling;
}

function toneOf(yours: number, own: number): ItemCardTone {
  if (yours > own) return "good";
  if (yours < own) return "bad";
  return "plain";
}

function armorStats(
  armor: ArmorItem | ShieldItem,
  masteries: BattlerDef["masteries"],
): ItemCardStat[] {
  const against = armor.type === "armor" ? resistsFrom(armor) : [];
  const resist = armor.type === "armor" ? (armor.resist?.arcane ?? 0) : 0;
  return [
    {
      term: "defence",
      value: `${armor.def}`,
      tone: "good",
      ...(against.length > 0 ? { against } : {}),
    },
    ...(resist > 0
      ? [{ term: "resist" as const, value: `+${resist}`, tone: "good" as const }]
      : []),
    ...(armor.knockbackImmune
      ? [{ term: "knockback" as const, value: "Immune", tone: "good" as const }]
      : []),
    ...encumbranceStats(armor.requirements, masteries),
  ];
}

function encumbranceStats(
  requirements: Masteries | undefined,
  masteries: BattlerDef["masteries"],
): ItemCardStat[] {
  const share = encumbrance(physicalShortfall(masteries, requirements));
  if (share <= 0) return [];
  const cost = `${MINUS}${percent(share)}%`;
  return [
    { term: "attackSpeed", value: cost, tone: "bad" },
    { term: "evasion", value: cost, tone: "bad" },
  ];
}

function dormancyOf(item: ItemDef, masteries: BattlerDef["masteries"]): string | null {
  if (item.type === "stone") return stoneShortfallOf(item, masteries);
  if (
    item.type !== "weapon" &&
    item.type !== "armor" &&
    item.type !== "shield" &&
    item.type !== "charm"
  ) {
    return null;
  }
  const short = MAGIC_MASTERIES.filter(
    (mastery) => masteryLevel(masteries, mastery) < (item.requirements?.[mastery] ?? 0),
  );
  if (short.length === 0) return null;
  const needs = short.map((mastery) => `${MASTERY_LABELS[mastery]} ${item.requirements![mastery]}`);
  const until = needs.join(" and ");
  return item.type === "weapon"
    ? `You fight with your bare hands until you reach ${until}.`
    : `Does nothing until you reach ${until}.`;
}

function stoneShortfallOf(
  stone: ArcaneStoneItem,
  masteries: BattlerDef["masteries"],
): string | null {
  const short = MASTERIES.filter(
    (mastery) => masteryLevel(masteries, mastery) < (stone.requirements?.[mastery] ?? 0),
  );
  if (short.length === 0) return null;
  const until = short
    .map((mastery) => `${MASTERY_LABELS[mastery]} ${stone.requirements![mastery]}`)
    .join(" and ");
  return `Casts slower and weaker until you reach ${until}.`;
}

function resistsFrom(armor: ArmorItem): ItemCardResist[] {
  const rows: ItemCardResist[] = [];
  for (const mastery of PHYSICAL_BLOWS) {
    const extra = armor.resist?.[mastery] ?? 0;
    if (extra <= 0) continue;
    rows.push({ mastery, extra });
  }
  return rows.sort((a, b) => b.extra - a.extra);
}

const MINUS = "\u2212";

function consumableStats(consumable: ConsumableItem): ItemCardStat[] {
  if (consumable.hp === 0) return [];
  const healing = consumable.hp > 0;
  return [
    {
      term: "health",
      value: `${healing ? "+" : MINUS}${Math.abs(consumable.hp)}`,
      tone: healing ? "good" : "bad",
    },
  ];
}

function charmStats(charm: CharmItem, masteries: BattlerDef["masteries"]): ItemCardStat[] {
  const stats: ItemCardStat[] = [];
  if (charm.hp) {
    stats.push({
      term: "health",
      value: `+${charm.hp}`,
      tone: "good",
    });
  }
  stats.push({
    term: "cadence",
    value: formatDuration(charm.everyMs),
    tone: "plain",
  });
  return [...stats, ...encumbranceStats(charm.requirements, masteries)];
}

function containerStats(container: ContainerItem, instance: ItemInstance | null): ItemCardStat[] {
  const used = instance?.contents?.length ?? 0;
  return [
    {
      term: "slots",
      value: `${used} / ${container.size}`,
      tone: "plain",
    },
    {
      term: "worn",
      value: container.equippable ? "Back" : "No",
      tone: "plain",
    },
  ];
}

function kindOf(item: ItemDef): string {
  if (item.type === "weapon") {
    const hands = item.twoHanded ? "Both hands" : "One hand";
    return `${hands} — ${MASTERY_LABELS[item.mastery]}`;
  }
  if (item.type === "armor") return ARMOR_SLOT_LABELS[armorSlotOf(item)];
  if (item.type === "shield") return "Either hand";
  if (item.type === "stone") return "Arcane stone";
  if (item.type === "charm") return "Charm";
  if (item.type === "artifact") return "Object";
  if (item.type === "consumable") return consumeVerb(item);
  return "Container";
}

const ARMOR_SLOT_LABELS: Record<ArmorSlot, string> = {
  head: "Head",
  armor: "Armour",
  footwear: "Footwear",
  charm: "Accessory",
};

function effectsTitleFor(item: ItemDef): string {
  if (item.type === "weapon") return HEADINGS.onHit;
  if (item.type === "stone") return HEADINGS.onCast;
  return HEADINGS.grants;
}

function requirementsTitleFor(item: ItemDef): string {
  return item.type === "stone" ? HEADINGS.requires : HEADINGS.toMaster;
}

function bonusesOf(item: ItemDef): ItemCardBonus[] {
  if (item.type === "consumable" || item.type === "container" || item.type === "artifact") {
    return [];
  }
  const bonus = item.masteryBonus;
  if (!bonus) return [];
  return MASTERIES.filter((mastery) => (bonus[mastery] ?? 0) !== 0).map((mastery) => ({
    mastery,
    extra: bonus[mastery]!,
  }));
}

function demandsOf(item: ItemDef): Masteries | undefined {
  if (item.type === "consumable" || item.type === "container" || item.type === "artifact") {
    return undefined;
  }
  return item.requirements;
}

function grantsOn(item: ItemDef): readonly (StatusGrant & { chance?: number })[] | undefined {
  if (item.type === "weapon" || item.type === "consumable") return item.statuses;
  if (item.type === "charm") return item.statuses;
  if (item.type === "stone" && item.effect.kind === "bolt") {
    return [...(item.effect.statuses ?? []), ...(item.effect.area?.statuses ?? [])];
  }
  return undefined;
}

function elementsOf(item: ItemDef): Element[] {
  if (
    item.type === "weapon" ||
    item.type === "armor" ||
    item.type === "shield" ||
    item.type === "stone"
  ) {
    return item.elements ?? [];
  }
  return [];
}

function statsFor(
  item: ItemDef,
  instance: ItemInstance | null,
  masteries: BattlerDef["masteries"],
  statusDefs: Record<string, StatusDef>,
): ItemCardStat[] {
  if (item.type === "weapon") return weaponStats(item, masteries);
  if (item.type === "armor") return armorStats(item, masteries);
  if (item.type === "shield") return armorStats(item, masteries);
  if (item.type === "stone") return stoneStats(item, statusDefs);
  if (item.type === "consumable") return consumableStats(item);
  if (item.type === "charm") return charmStats(item, masteries);
  if (item.type === "container") return containerStats(item, instance);
  return [];
}

function stoneStats(stone: ArcaneStoneItem, statusDefs: Record<string, StatusDef>): ItemCardStat[] {
  const stats: ItemCardStat[] = [];

  if (stone.effect.kind === "bolt") {
    const { damage = 0, on, variance = 0 } = stone.effect;
    if (damage !== 0) {
      const band = damageBandOf(Math.abs(damage), variance);
      const mending = damage < 0;
      stats.push({
        term: mending ? "heal" : "damage",
        value: bandLabel(band.min, band.max),
        tone: mending ? "good" : "plain",
      });
    }
    stats.push({
      term: "subject",
      value: on === "caster" ? "You" : "Your target",
      tone: "plain",
    });
    const area = stone.effect.area;
    if (damage > 0 || (area?.damage ?? 0) > 0) {
      stats.push({
        term: "blow",
        value: stone.physical ? `Defence (${MASTERY_LABELS[stone.physical]})` : "Resist",
        tone: "plain",
      });
    }
    if (aimedBlow(stone)) {
      stats.push({
        term: "hit",
        value: `${percent(stoneHitChance(stone, {}))}%`,
        tone: "plain",
      });
    }
    if (stone.effect.knockback && on === "target") {
      stats.push({ term: "knockback", value: cellsLabel(stone.effect.knockback), tone: "plain" });
    }
    if (area) stats.push(...areaStats(area, on));
    const cureIds = new Set([...(stone.effect.cures ?? []), ...(area?.cures ?? [])]);
    const cures = [...cureIds].map((id) => statusDefs[id]?.name ?? id);
    if (cures.length > 0) {
      stats.push({ term: "cures", value: cures.join(", "), tone: "good" });
    }
  } else {
    stats.push({ term: "conjure", value: conjuredLine(stone.effect), tone: "plain" });
    if (stone.effect.consumesCaster) {
      stats.push({ term: "costs", value: "Your life", tone: "bad" });
    }
  }

  stats.push({
    term: "cooldown",
    value: formatDuration(stone.cooldownMs),
    tone: "plain",
  });
  stats.push({
    term: "range",
    value: reachLine(stone),
    tone: "plain",
  });
  return stats;
}

function conjuredLine(effect: ConjureEffect): string {
  if (effect.area) {
    return `${AREA_SHAPE_LABELS[effect.area.shape]} of ${effect.area.radius} around you`;
  }
  const count = effect.count ?? 1;
  return count > 1 ? `${count} tiles` : "A tile";
}

const AREA_SHAPE_LABELS: Record<AreaShape, string> = {
  circle: "Circle",
  square: "Square",
  cross: "Cross",
  "diagonal-cross": "Diagonal cross",
  ring: "Ring",
};

const AREA_AFFECTS_LABELS: Record<AreaSubject, string> = {
  others: "everyone else",
  self: "you alone",
  both: "everyone",
};

function areaStats(area: SpellArea, on: StoneSubject): ItemCardStat[] {
  const around = on === "caster" ? "you" : "your target";
  const stats: ItemCardStat[] = [
    {
      term: "area",
      value: `${AREA_SHAPE_LABELS[area.shape]} of ${area.radius} around ${around}, on ${AREA_AFFECTS_LABELS[area.affects]}`,
      tone: "plain",
    },
  ];
  const damage = area.damage ?? 0;
  if (damage !== 0) {
    const band = damageBandOf(Math.abs(damage), area.variance ?? 0);
    const mending = damage < 0;
    stats.push({
      term: mending ? "areaHeal" : "areaDamage",
      value: bandLabel(band.min, band.max),
      tone: mending ? "good" : "plain",
    });
  }
  if (area.knockback) {
    stats.push({ term: "areaKnockback", value: cellsLabel(area.knockback), tone: "plain" });
  }
  return stats;
}

function cellsLabel(cells: number): string {
  return `${cells} cell${cells === 1 ? "" : "s"}`;
}

export function itemCard(
  def: TileDef,
  instance: ItemInstance | null,
  masteryXp: MasteryXp,
  statusDefs: Record<string, StatusDef> = {},
): ItemCard | null {
  const item = resolveItem(def);
  if (!item) return null;

  const masteries = masteriesFromXp(masteryXp);

  const count = instance ? countOf(instance) : 1;

  const card: ItemCard = {
    name: engravedName(def.name || def.id, instance?.engraved),
    count: count > 1 ? count : null,
    elements: elementsOf(item),
    kind: kindOf(item),
    inscription: instance?.inscription?.trim() || null,
    description: instance?.description?.trim() || def.description?.trim() || null,
    stats: statsFor(item, instance, masteries, statusDefs),
    requirements: requirementsFrom(demandsOf(item), masteries),
    bonuses: bonusesOf(item),
    dormant: dormancyOf(item, masteries),
    effects: effectsFrom(grantsOn(item), statusDefs),
    effectsTitle: effectsTitleFor(item),
    requirementsTitle: requirementsTitleFor(item),

    speech: "",
  };

  return { ...card, speech: speak(card) };
}

/**
 * The card read by somebody who has exactly met the item's requirements, so
 * every figure is the item's own and nothing is dormant, with no level of the
 * reader's beside a requirement.
 */
export function catalogueCard(
  def: TileDef,
  statusDefs: Record<string, StatusDef> = {},
): ItemCard | null {
  const item = resolveItem(def);
  if (!item) return null;
  const card = itemCard(def, null, xpFromMasteries(asEarned(demandsOf(item) ?? {})), statusDefs);
  if (!card) return null;
  const anonymous: ItemCard = {
    ...card,
    requirements: card.requirements.map((row) => ({ ...row, have: null, met: true })),
  };
  return { ...anonymous, speech: speak(anonymous) };
}

function clause(line: string): string {
  return line.replace(/[.\s]+$/, "");
}

function sentenceCase(label: string): string {
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function speak(card: ItemCard): string {
  const lines: string[] = [card.count === null ? card.name : `${card.name}, ${card.count} of them`];
  if (card.kind) lines.push(card.kind);
  if (card.elements.length > 0) {
    lines.push(`Attuned to ${card.elements.join(" and ")}`);
  }
  if (card.dormant) lines.push(card.dormant);
  if (card.inscription) lines.push(card.inscription);
  if (card.description) lines.push(card.description);
  for (const stat of card.stats) {
    const said = sentenceCase(termSpoken(stat.term));
    lines.push(
      stat.base
        ? `${said}: ${stat.value}, where somebody who has just earned it gets ${stat.base}`
        : `${said}: ${stat.value}`,
    );
    for (const row of stat.against ?? []) {
      lines.push(`${row.extra} more against ${MASTERY_LABELS[row.mastery].toLowerCase()} blows`);
    }
  }
  for (const row of card.bonuses) {
    lines.push(`${HEADINGS.bonuses}: ${MASTERY_LABELS[row.mastery]} +${row.extra}`);
  }
  for (const row of card.requirements) {
    lines.push(
      row.have === null
        ? `${card.requirementsTitle} ${MASTERY_LABELS[row.mastery]} ${row.required}`
        : `${card.requirementsTitle} ${MASTERY_LABELS[row.mastery]} ${row.required}, you have ${row.have}`,
    );
  }
  for (const effect of card.effects) {
    lines.push(
      effect.chance === null
        ? `${card.effectsTitle}: ${effect.name} for ${effect.duration}. ${effect.description}`
        : `${card.effectsTitle}: ${effect.name}, ${effect.chance}% of the time, for ${effect.duration}. ${effect.description}`,
    );
  }
  return lines.map(clause).join(". ");
}
