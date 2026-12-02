import { type NoiseStyle, noiseStyleSchema } from "./noiseStyle";
import * as v from "valibot";
import {
  AREA_SHAPES,
  AREA_SUBJECTS,
  type AreaShape,
  type AreaSubject,
  MAX_AREA_RADIUS,
  MIN_AREA_RADIUS,
} from "./area";
import { type Element, ELEMENTS } from "./element";
import {
  type Masteries,
  MASTERIES,
  masteriesSchema,
  masteryBonusSchema,
  WEAPON_MASTERIES,
  type WeaponMastery,
} from "./mastery";
import { type ParticleEmitterDef, particleEmitterSchema } from "./particleVfx";
import {
  burstParticleCount,
  MAX_BURST_PARTICLES,
  MAX_TRANSITION_MS,
  MIN_TRANSITION_MS,
  type Transition,
  transitionSchema,
} from "./tileTransition";
import { DIRECTIONS, HEIGHT_PER_LEVEL, type TileDef } from "./types";

export type Reach = {
  cells: number;
  min?: number;
  height: number;
};

/**
 * `1.5` squares to `2.25`: the diagonal neighbour is `2` and the cell two
 * along is `4`, so this includes exactly the 3x3 box around the wielder with
 * room on both sides of the boundary rather than sitting on it.
 */
export const MELEE_REACH: Reach = { cells: 1.5, height: HEIGHT_PER_LEVEL / 2 };

export type WeaponItem = {
  type: "weapon";
  name?: string;
  damage: number;
  def: number;
  accuracy: number;
  variance: number;
  spd: number;
  reach: Reach;
  twoHanded?: boolean;
  mastery: WeaponMastery;
  projectile?: string;
  requirements?: Masteries;
  masteryBonus?: Masteries;
  statuses?: WeaponStatus[];
  elements?: Element[];
  /** Cells a blow that lands sends its target away from the wielder. */
  knockback?: number;
  /** The human part it is drawn as in a hand; see `heldPartOf`. */
  humanPart?: string;
};

export type ConsumableItem = {
  type: "consumable";
  label?: string;
  hp: number;
  sound?: string;
  soundStyle?: NoiseStyle;
  statuses?: StatusGrant[];
  pile?: number;
  leaves?: string;
};

export type StatusGrant = {
  id: string;
  chance?: number;
  fromMs?: number;
  toMs?: number;
};

export type WeaponStatus = StatusGrant & { chance: number };

export type ContainerItem = {
  type: "container";
  size: number;
  equippable: boolean;
  /**
   * Has exactly as many squares as it holds things, so nothing can be put in
   * and it shrinks as it is emptied; `size` is then only the most it is
   * filled with.
   */
  sizedToContents?: boolean;
  /** What opening it is called on the button, in place of "Open". */
  openVerb?: string;
};

export const ARMOR_SLOTS = ["head", "armor", "footwear", "charm"] as const;

export type ArmorSlot = (typeof ARMOR_SLOTS)[number];

export const DEFAULT_ARMOR_SLOT: ArmorSlot = "armor";

export function armorSlotOf(armor: ArmorItem): ArmorSlot {
  return armor.slot ?? DEFAULT_ARMOR_SLOT;
}

export type ArmorItem = {
  type: "armor";
  slot?: ArmorSlot;
  def: number;
  resist?: WeaponResistances;
  requirements?: Masteries;
  masteryBonus?: Masteries;
  elements?: Element[];
  /** Worn, no blow moves its wearer. */
  knockbackImmune?: boolean;
  /** The human part it is drawn as when worn; see `wornPartOf`. */
  humanPart?: string;
};

export type WeaponResistances = Partial<Record<WeaponMastery, number>>;

export const PHYSICAL_BLOWS = [
  "sharp",
  "blunt",
  "ranged",
  "fist",
] as const satisfies readonly WeaponMastery[];

export type PhysicalBlow = (typeof PHYSICAL_BLOWS)[number];

export type ArtifactItem = {
  type: "artifact";
  pile?: number;
};

export type ShieldItem = {
  type: "shield";
  def: number;
  requirements?: Masteries;
  masteryBonus?: Masteries;
  elements?: Element[];
  /** Held, no blow moves its bearer. */
  knockbackImmune?: boolean;
  humanPart?: string;
};

export type StoneEffect =
  | {
      kind: "bolt";
      damage?: number;
      on: StoneSubject;
      variance?: number;
      projectile?: string;
      statuses?: WeaponStatus[];
      cures?: string[];
      /** Cells a bolt that lands sends its target away from the caster. */
      knockback?: number;
      area?: SpellArea;
      /** How long its statuses, and its area's, run on the tiles where it lands. Absent leaves the ground alone. */
      groundMs?: number;
    }
  | ConjureEffect
  | DashEffect;

/**
 * Moves its caster up to `cells` the way they face, over any hole in between,
 * by the move a knockback makes. @see `dashLanding` in `app/game/dash.ts`
 */
export type DashEffect = {
  kind: "dash";
  cells: number;
};

/**
 * `count` is how many bodies it stands up, each in a cell of its own; a thing is
 * always one. `consumesCaster` kills the caster as it lands, and its cell is
 * the first one a body takes. `area` instead fills every cell of a shape
 * around the caster that will take the tile, and `count` is then ignored.
 */
export type ConjureEffect = {
  kind: "conjure";
  tileId: string;
  count?: number;
  consumesCaster?: boolean;
  area?: ConjureArea;
};

export type ConjureArea = {
  shape: AreaShape;
  radius: number;
};

/** The caster's own cell and the cells a step away. */
export const MAX_CONJURED_BODIES = DIRECTIONS.length + 1;

/**
 * What a bolt does to every body in a shape around where it lands, on top of
 * its own single hit. `burst.particles.ratePerSecond` is for the whole area
 * and is shared between its cells.
 */
export type SpellArea = {
  shape: AreaShape;
  radius: number;
  height: number;
  affects: AreaSubject;
  throughWalls: boolean;
  damage?: number;
  variance?: number;
  statuses?: WeaponStatus[];
  cures?: string[];
  /** Cells each body is sent away from the centre of the area. */
  knockback?: number;
  burst?: AreaBurst;
};

export type AreaBurst = { durationMs: number; particles: ParticleEmitterDef };

export type StoneSubject = "caster" | "target";

export const STONE_SUBJECTS: StoneSubject[] = ["caster", "target"];

export const STONE_EFFECT_KINDS = ["bolt", "conjure", "dash"] as const;

export type StoneEffectKind = (typeof STONE_EFFECT_KINDS)[number];

export type ArcaneStoneItem = {
  type: "stone";
  effect: StoneEffect;
  cooldownMs: number;
  castTimeMs?: number;
  uninterruptible?: boolean;
  /** Absent is a magical spell, weighed against arcane resist rather than defence. */
  physical?: PhysicalBlow;
  /** Read only on a physical bolt aimed at a target; absent is `DEFAULT_STONE_ACCURACY`. */
  accuracy?: number;
  sound?: string;
  soundStyle?: NoiseStyle;
  requirements?: Masteries;
  masteryBonus?: Masteries;
  reach?: Reach;
  elements?: Element[];
  casterEffect?: Transition;
};

export type CharmItem = {
  type: "charm";
  everyMs: number;
  hp?: number;
  statuses?: StatusGrant[];
  requirements?: Masteries;
  masteryBonus?: Masteries;
  elements?: Element[];
};

export type ItemDef = (
  | WeaponItem
  | ConsumableItem
  | ContainerItem
  | ArmorItem
  | ShieldItem
  | ArtifactItem
  | ArcaneStoneItem
  | CharmItem
) & { worth?: number; price?: number };

export type ItemType = ItemDef["type"];

export const MIN_PERCENT_STAT = 0;
export const MAX_PERCENT_STAT = 100;

export const MAX_WEAPON_DAMAGE = 999;

export const MAX_REACH_CELLS = 64;

export const MAX_KNOCKBACK_CELLS = 4;

export const MAX_GROUND_MS = 60 * 1000;
export const MAX_REACH_HEIGHT = 20;

export const DEFAULT_WEAPON_STATUS_CHANCE = 10;

/** A player's corpse holds everything every bag they could carry might hold, which is what sets this. */
export const MAX_CONTAINER_SIZE = 32;

/**
 * Equal to `MAX_WEAPON_DAMAGE` because a blow is weighed against guard on the
 * same scale. Changing one alone changes how much of the heaviest authored blow
 * armour can take.
 */
export const MAX_ARMOR_DEF = MAX_WEAPON_DAMAGE;

export const MAX_CONSUMABLE_HP_SHIFT = 999;

export const CONSUME_FALLBACK_VERB = "Use";

export const MAX_SOUND_LENGTH = 32;

export const MIN_PILE = 1;
export const MAX_PILE = 100;

export const MAX_WORTH = 1_000_000;

export const MAX_PRICE = MAX_WORTH;

export const DEFAULT_PILE = 8;

export function consumeVerb(consumable: ConsumableItem): string {
  return consumable.label?.trim() || CONSUME_FALLBACK_VERB;
}

export function pileOf(consumable: { pile?: number }): number {
  return consumable.pile ?? DEFAULT_PILE;
}

export function pileMax(def: TileDef): number {
  const item = resolveItem(def);
  if (item?.type === "consumable") return pileOf(item);
  if (item?.type === "artifact") return item.pile ?? MIN_PILE;
  return MIN_PILE;
}

/** How many squares a container has while holding `contents`. */
export function containerCapacity(def: TileDef, contents: readonly unknown[] = []): number {
  const container = resolveContainer(def);
  if (!container) return 0;
  return container.sizedToContents ? contents.length : container.size;
}

export function equipVerb(def: TileDef): string {
  const item = resolveItem(def);
  if (!item) return EQUIP_FALLBACK_VERB;
  if (item.type === "container") return "Put on";
  if (item.type === "armor") return "Wear";
  if (item.type === "weapon") return "Wield";
  if (item.type === "stone") return "Belt";
  return "Hold";
}

export const EQUIP_FALLBACK_VERB = "Equip";

export const UNNAMED_WEAPON = "A blow";

export const UNNAMED_SPELL = "A spell";

export const DEFAULT_STONE_ACCURACY = 85;

export const DEFAULT_WEAPON: WeaponItem = {
  type: "weapon",
  damage: 4,
  def: 0,
  accuracy: 85,
  variance: 20,
  spd: 50,
  reach: { ...MELEE_REACH },
  mastery: "sharp",
};

export const DEFAULT_CONSUMABLE: ConsumableItem = {
  type: "consumable",
  label: "Eat",
  hp: 5,
  sound: "crunch",
  pile: DEFAULT_PILE,
};

export const DEFAULT_ARMOR: ArmorItem = {
  type: "armor",
  def: 2,
};

export const DEFAULT_CONTAINER: ContainerItem = {
  type: "container",
  size: 4,
  equippable: true,
};

export const DEFAULT_ARTIFACT: ArtifactItem = { type: "artifact" };

export const DEFAULT_SHIELD: ShieldItem = { type: "shield", def: 2 };

export const MIN_STONE_COOLDOWN_MS = 1_000;
export const MAX_STONE_COOLDOWN_MS = 60 * 60 * 1000;

export const MIN_CAST_TIME_MS = 200;
export const MAX_CAST_TIME_MS = 60 * 1000;

export const MAX_SPELL_DAMAGE = MAX_CONSUMABLE_HP_SHIFT;

export const MIN_CHARM_INTERVAL_MS = 1_000;
export const MAX_CHARM_INTERVAL_MS = 60 * 60 * 1000;

export const MAX_CHARM_HP = 10;

export const DEFAULT_CHARM: CharmItem = { type: "charm", everyMs: 10_000, hp: 1 };

export const DEFAULT_STONE: ArcaneStoneItem = {
  type: "stone",
  effect: { kind: "bolt", damage: -5, on: "caster" },
  cooldownMs: 10_000,
};

const percent = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(MIN_PERCENT_STAT),
  v.maxValue(MAX_PERCENT_STAT),
);

const statusGrantEntries = {
  id: v.pipe(v.string(), v.trim(), v.minLength(1)),
  fromMs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  toMs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0))),
  chance: v.optional(percent),
};

type DurationOverride = { fromMs?: number; toMs?: number };

const overrideIsWhole = (raw: DurationOverride) =>
  (raw.fromMs === undefined) === (raw.toMs === undefined);

const overrideIsOrdered = (raw: DurationOverride) =>
  raw.fromMs === undefined || raw.toMs! >= raw.fromMs;

const BOTH_ENDS_MESSAGE = "give both ends of a duration override, or neither";
const ORDERED_MESSAGE = "duration range is inverted";

const statusGrantSchema = v.pipe(
  v.object(statusGrantEntries),
  v.check((raw) => overrideIsWhole(raw), BOTH_ENDS_MESSAGE),
  v.check((raw) => overrideIsOrdered(raw), ORDERED_MESSAGE),
);

const weaponStatusSchema = v.pipe(
  v.object({ ...statusGrantEntries, chance: percent }),
  v.check((raw) => overrideIsWhole(raw), BOTH_ENDS_MESSAGE),
  v.check((raw) => overrideIsOrdered(raw), ORDERED_MESSAGE),
);

const REACH_ORDERED_MESSAGE = "minimum reach is beyond the maximum";

const reachEntries = v.pipe(
  v.object({
    cells: v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_REACH_CELLS)),
    min: v.optional(v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_REACH_CELLS))),
    height: v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_REACH_HEIGHT)),
  }),
  v.check((raw) => (raw.min ?? 0) <= raw.cells, REACH_ORDERED_MESSAGE),
);

const projectileSchema = v.pipe(v.string(), v.trim(), v.minLength(1));

const knockbackSchema = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(1),
  v.maxValue(MAX_KNOCKBACK_CELLS),
);

const elementsSchema = v.array(v.picklist(ELEMENTS));

export const weaponSchema = v.object({
  type: v.literal("weapon"),
  name: v.optional(v.string()),
  damage: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_WEAPON_DAMAGE)),
  def: v.pipe(v.number(), v.integer(), v.minValue(0)),
  twoHanded: v.optional(v.boolean()),
  accuracy: percent,
  variance: percent,
  spd: percent,
  reach: v.optional(reachEntries, () => ({ ...MELEE_REACH })),
  mastery: v.picklist(WEAPON_MASTERIES),
  projectile: v.optional(projectileSchema),
  requirements: v.optional(masteriesSchema),
  masteryBonus: v.optional(masteryBonusSchema),
  statuses: v.optional(v.array(weaponStatusSchema)),
  elements: v.optional(elementsSchema),
  knockback: v.optional(knockbackSchema),
  humanPart: v.optional(v.string()),
});

const consumableSchema = v.object({
  type: v.literal("consumable"),
  label: v.optional(v.string()),
  sound: v.optional(v.pipe(v.string(), v.maxLength(MAX_SOUND_LENGTH))),
  soundStyle: v.optional(noiseStyleSchema),
  hp: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(-MAX_CONSUMABLE_HP_SHIFT),
    v.maxValue(MAX_CONSUMABLE_HP_SHIFT),
  ),
  statuses: v.optional(v.array(statusGrantSchema)),
  pile: v.optional(v.pipe(v.number(), v.integer(), v.minValue(MIN_PILE), v.maxValue(MAX_PILE))),
  leaves: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const containerSchema = v.object({
  type: v.literal("container"),
  size: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_CONTAINER_SIZE)),
  equippable: v.boolean(),
  sizedToContents: v.optional(v.boolean()),
  openVerb: v.optional(v.pipe(v.string(), v.trim(), v.minLength(1))),
});

const weaponResistancesSchema = v.object(
  Object.fromEntries(
    WEAPON_MASTERIES.map((mastery) => [
      mastery,
      v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_ARMOR_DEF))),
    ]),
  ) as Record<
    WeaponMastery,
    v.OptionalSchema<
      v.SchemaWithPipe<
        [
          v.NumberSchema<undefined>,
          v.IntegerAction<number, undefined>,
          v.MinValueAction<number, number, undefined>,
          v.MaxValueAction<number, number, undefined>,
        ]
      >,
      undefined
    >
  >,
);

const armorSchema = v.object({
  type: v.literal("armor"),
  slot: v.optional(v.picklist(ARMOR_SLOTS)),
  def: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_ARMOR_DEF)),
  resist: v.optional(weaponResistancesSchema),
  requirements: v.optional(masteriesSchema),
  masteryBonus: v.optional(masteryBonusSchema),
  elements: v.optional(elementsSchema),
  knockbackImmune: v.optional(v.boolean()),
  humanPart: v.optional(v.string()),
});

const artifactSchema = v.object({
  type: v.literal("artifact"),
  pile: v.optional(v.pipe(v.number(), v.integer(), v.minValue(MIN_PILE), v.maxValue(MAX_PILE))),
});

const shieldSchema = v.object({
  type: v.literal("shield"),
  def: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_ARMOR_DEF)),
  requirements: v.optional(masteriesSchema),
  masteryBonus: v.optional(masteryBonusSchema),
  elements: v.optional(elementsSchema),
  knockbackImmune: v.optional(v.boolean()),
  humanPart: v.optional(v.string()),
});

const EMPTY_BOLT_MESSAGE =
  "A bolt has to move health, leave a status behind, cure one, knock back or reach an area.";

const EMPTY_AREA_MESSAGE =
  "An area has to move health, leave a status behind, cure one or knock back.";

const spellDamage = v.pipe(
  v.number(),
  v.integer(),
  v.minValue(-MAX_SPELL_DAMAGE),
  v.maxValue(MAX_SPELL_DAMAGE),
  v.check((damage) => damage !== 0, "A bolt of zero moves no health."),
);

const curesSchema = v.array(v.pipe(v.string(), v.trim(), v.minLength(1)));

const areaBurstSchema = v.pipe(
  v.object({
    durationMs: v.pipe(v.number(), v.minValue(MIN_TRANSITION_MS), v.maxValue(MAX_TRANSITION_MS)),
    particles: particleEmitterSchema,
  }),
  v.check(
    (burst) =>
      burstParticleCount(burst.particles.ratePerSecond, burst.durationMs) <= MAX_BURST_PARTICLES,
    "the burst spends more particles than one burst may",
  ),
);

const spellAreaSchema = v.pipe(
  v.object({
    shape: v.picklist(AREA_SHAPES),
    radius: v.pipe(
      v.number(),
      v.integer(),
      v.minValue(MIN_AREA_RADIUS),
      v.maxValue(MAX_AREA_RADIUS),
    ),
    height: v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_REACH_HEIGHT)),
    affects: v.picklist(AREA_SUBJECTS),
    throughWalls: v.boolean(),
    damage: v.optional(spellDamage),
    variance: v.optional(percent),
    statuses: v.optional(v.array(weaponStatusSchema)),
    cures: v.optional(curesSchema),
    knockback: v.optional(knockbackSchema),
    burst: v.optional(areaBurstSchema),
  }),
  v.check(
    (raw) =>
      raw.damage !== undefined ||
      (raw.statuses?.length ?? 0) > 0 ||
      (raw.cures?.length ?? 0) > 0 ||
      raw.knockback !== undefined,
    EMPTY_AREA_MESSAGE,
  ),
);

const conjureAreaSchema = v.object({
  shape: v.picklist(AREA_SHAPES),
  radius: v.pipe(v.number(), v.integer(), v.minValue(MIN_AREA_RADIUS), v.maxValue(MAX_AREA_RADIUS)),
});

const stoneEffectSchema = v.variant("kind", [
  v.pipe(
    v.object({
      kind: v.literal("bolt"),
      damage: v.optional(spellDamage),
      on: v.picklist(STONE_SUBJECTS),
      variance: v.optional(percent),
      projectile: v.optional(projectileSchema),
      statuses: v.optional(v.array(weaponStatusSchema)),
      cures: v.optional(curesSchema),
      knockback: v.optional(knockbackSchema),
      area: v.optional(spellAreaSchema),
      groundMs: v.optional(
        v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_GROUND_MS)),
      ),
    }),
    v.check(
      (raw) =>
        raw.damage !== undefined ||
        (raw.statuses?.length ?? 0) > 0 ||
        (raw.cures?.length ?? 0) > 0 ||
        raw.knockback !== undefined ||
        raw.area !== undefined,
      EMPTY_BOLT_MESSAGE,
    ),
  ),
  v.object({
    kind: v.literal("conjure"),
    tileId: v.pipe(v.string(), v.trim(), v.minLength(1)),
    count: v.optional(
      v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_CONJURED_BODIES)),
    ),
    consumesCaster: v.optional(v.boolean()),
    area: v.optional(conjureAreaSchema),
  }),
  v.object({
    kind: v.literal("dash"),
    cells: knockbackSchema,
  }),
]);

export const stoneSchema = v.object({
  type: v.literal("stone"),
  effect: stoneEffectSchema,
  cooldownMs: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(MIN_STONE_COOLDOWN_MS),
    v.maxValue(MAX_STONE_COOLDOWN_MS),
  ),
  castTimeMs: v.optional(
    v.pipe(v.number(), v.integer(), v.minValue(MIN_CAST_TIME_MS), v.maxValue(MAX_CAST_TIME_MS)),
  ),
  uninterruptible: v.optional(v.boolean()),
  physical: v.optional(v.picklist(PHYSICAL_BLOWS)),
  accuracy: v.optional(percent),
  sound: v.optional(v.pipe(v.string(), v.maxLength(MAX_SOUND_LENGTH))),
  soundStyle: v.optional(noiseStyleSchema),
  requirements: v.optional(masteriesSchema),
  masteryBonus: v.optional(masteryBonusSchema),
  reach: v.optional(reachEntries),
  elements: v.optional(elementsSchema),
  casterEffect: v.optional(transitionSchema),
});

const charmSchema = v.object({
  type: v.literal("charm"),
  everyMs: v.pipe(
    v.number(),
    v.integer(),
    v.minValue(MIN_CHARM_INTERVAL_MS),
    v.maxValue(MAX_CHARM_INTERVAL_MS),
  ),
  hp: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_CHARM_HP))),
  statuses: v.optional(v.array(statusGrantSchema)),
  requirements: v.optional(masteriesSchema),
  masteryBonus: v.optional(masteryBonusSchema),
  elements: v.optional(elementsSchema),
});

const itemSchema = v.variant("type", [
  weaponSchema,
  armorSchema,
  shieldSchema,
  consumableSchema,
  containerSchema,
  artifactSchema,
  stoneSchema,
  charmSchema,
]);

const itemCache = new WeakMap<TileDef, ItemDef | null>();

export function resolveItem(def: TileDef): ItemDef | null {
  const cached = itemCache.get(def);
  if (cached !== undefined) return cached;

  const raw = def.kind === "item" ? def.interactions?.item : undefined;
  const parsed = raw == null ? null : v.safeParse(itemSchema, raw);
  const item = parsed?.success ? (parsed.output as ItemDef) : null;
  itemCache.set(def, item);
  return item;
}

const worthSchema = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_WORTH));

/**
 * Read beside `resolveItem` rather than through it, because every item type
 * may carry a worth and `itemSchema` strips any key its variant does not name.
 */
export function resolveWorth(def: TileDef): number {
  const raw = def.kind === "item" && resolveItem(def) ? def.interactions?.item?.worth : undefined;
  return raw !== undefined && v.is(worthSchema, raw) ? raw : 0;
}

const priceSchema = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_PRICE));

/** Read beside `resolveItem` for the same reason as `resolveWorth`. */
export function resolvePriceOverride(def: TileDef): number | null {
  const raw = def.kind === "item" && resolveItem(def) ? def.interactions?.item?.price : undefined;
  return raw !== undefined && v.is(priceSchema, raw) ? raw : null;
}

export function isItem(def: TileDef): boolean {
  return resolveItem(def) !== null;
}

export function resolveContainer(def: TileDef): ContainerItem | null {
  const item = resolveItem(def);
  return item?.type === "container" ? item : null;
}

export function resolveArmor(def: TileDef): ArmorItem | null {
  const item = resolveItem(def);
  return item?.type === "armor" ? item : null;
}

export function isTwoHanded(def: TileDef): boolean {
  return resolveWeapon(def)?.twoHanded === true;
}

export function resolveShield(def: TileDef): ShieldItem | null {
  const item = resolveItem(def);
  return item?.type === "shield" ? item : null;
}

export function resolveStone(def: TileDef): ArcaneStoneItem | null {
  const item = resolveItem(def);
  return item?.type === "stone" ? item : null;
}

export function resolveCharm(def: TileDef): CharmItem | null {
  const item = resolveItem(def);
  return item?.type === "charm" ? item : null;
}

export function itemElements(def: TileDef): readonly Element[] {
  const item = resolveItem(def);
  if (!item || !("elements" in item) || !item.elements?.length) {
    return NO_ELEMENTS;
  }
  return item.elements;
}

export const NO_ELEMENTS: readonly Element[] = [];

export function itemRequirements(def: TileDef): Masteries | undefined {
  const item = resolveItem(def);
  if (!item || !("requirements" in item)) return undefined;
  return item.requirements;
}

export function itemMasteryBonus(def: TileDef): Masteries | undefined {
  const item = resolveItem(def);
  if (!item || !("masteryBonus" in item)) return undefined;
  return item.masteryBonus;
}

export function isRanged(weapon: { projectile?: string | null }): boolean {
  return weapon.projectile != null;
}

export function resolveWeapon(def: TileDef): WeaponItem | null {
  const item = resolveItem(def);
  return item?.type === "weapon" ? item : null;
}

export function resolveConsumable(def: TileDef): ConsumableItem | null {
  const item = resolveItem(def);
  return item?.type === "consumable" ? item : null;
}

export function reachOf(weapon: { reach?: Reach }): Reach {
  return { ...MELEE_REACH, ...weapon.reach };
}

export function reachForSave(reach: Reach): Reach {
  const { min, ...rest } = reach;
  return min ? { ...rest, min } : rest;
}

export function weaponForSave(weapon: WeaponItem): WeaponItem {
  const statuses = statusGrantsForSave(weapon.statuses);

  const name = weapon.name?.trim();

  return {
    type: "weapon",
    ...(name ? { name } : {}),
    damage: weapon.damage,
    def: weapon.def,
    accuracy: weapon.accuracy,
    variance: weapon.variance,
    spd: weapon.spd,
    reach: reachForSave(reachOf(weapon)),
    mastery: weapon.mastery,
    ...(weapon.projectile?.trim() ? { projectile: weapon.projectile.trim() } : {}),
    ...(weapon.twoHanded ? { twoHanded: true } : {}),
    ...requirementsForSave(weapon.requirements),
    ...masteryBonusForSave(weapon.masteryBonus),
    ...(statuses ? { statuses } : {}),
    ...elementsForSave(weapon.elements),
    ...knockbackForSave(weapon.knockback),
    ...(weapon.humanPart ? { humanPart: weapon.humanPart } : {}),
  };
}

function statusGrantsForSave<Grant extends StatusGrant>(
  statuses: Grant[] | undefined,
): Grant[] | undefined {
  if (!statuses?.length) return undefined;
  const saved: Grant[] = [];
  for (const entry of statuses) {
    const id = entry.id.trim();
    if (!id) continue;
    const fromMs = entry.fromMs;
    const toMs = entry.toMs;
    if (fromMs !== undefined && toMs !== undefined) {
      saved.push({ ...entry, id, fromMs: Math.round(fromMs), toMs: Math.round(toMs) });
    } else {
      const { fromMs: _from, toMs: _to, ...rest } = entry;
      saved.push({ ...rest, id } as Grant);
    }
  }
  return saved.length ? saved : undefined;
}

function armorForSave(armor: ArmorItem): ArmorItem {
  const resist = Object.fromEntries(
    WEAPON_MASTERIES.filter((mastery) => (armor.resist?.[mastery] ?? 0) > 0).map((mastery) => [
      mastery,
      armor.resist?.[mastery],
    ]),
  );
  const slot = armorSlotOf(armor);
  return {
    type: "armor",
    ...(slot === DEFAULT_ARMOR_SLOT ? {} : { slot }),
    def: armor.def,
    ...(Object.keys(resist).length > 0 ? { resist } : {}),
    ...requirementsForSave(armor.requirements),
    ...masteryBonusForSave(armor.masteryBonus),
    ...elementsForSave(armor.elements),
    ...(armor.knockbackImmune ? { knockbackImmune: true } : {}),
    ...(armor.humanPart ? { humanPart: armor.humanPart } : {}),
  };
}

export function itemForSave(item: ItemDef | undefined): ItemDef | undefined {
  if (!item) return undefined;
  const saved = itemFieldsForSave(item);
  const worth = item.worth !== undefined && v.is(worthSchema, item.worth) ? item.worth : 0;
  const price = item.price !== undefined && v.is(priceSchema, item.price) ? item.price : 0;
  return {
    ...saved,
    ...(worth > 0 ? { worth } : {}),
    ...(price > 0 ? { price } : {}),
  };
}

function itemFieldsForSave(item: ItemDef): ItemDef {
  if (item.type === "weapon") return weaponForSave(item);
  if (item.type === "armor") return armorForSave(item);
  if (item.type === "consumable") {
    const label = item.label?.trim();
    const sound = item.sound?.trim();
    const statuses = statusGrantsForSave(item.statuses);
    const leaves = item.leaves?.trim();
    return {
      type: "consumable",
      ...(label ? { label } : {}),
      ...(sound ? { sound } : {}),
      ...(sound && item.soundStyle ? { soundStyle: item.soundStyle } : {}),
      hp: item.hp,
      ...(statuses ? { statuses } : {}),
      ...(leaves ? { leaves } : {}),
      pile: pileOf(item),
    };
  }
  if (item.type === "artifact") {
    const pile = item.pile ?? MIN_PILE;
    return { type: "artifact", ...(pile > MIN_PILE ? { pile } : {}) };
  }
  if (item.type === "shield") {
    return {
      type: "shield",
      def: item.def,
      ...requirementsForSave(item.requirements),
      ...masteryBonusForSave(item.masteryBonus),
      ...elementsForSave(item.elements),
      ...(item.knockbackImmune ? { knockbackImmune: true } : {}),
      ...(item.humanPart ? { humanPart: item.humanPart } : {}),
    };
  }
  if (item.type === "stone") return stoneForSave(item);
  if (item.type === "charm") return charmForSave(item);
  return {
    type: "container",
    size: item.size,
    equippable: item.equippable,
    ...(item.sizedToContents ? { sizedToContents: true } : {}),
    ...(item.openVerb?.trim() ? { openVerb: item.openVerb.trim() } : {}),
  };
}

function charmForSave(charm: CharmItem): CharmItem {
  return {
    type: "charm",
    everyMs: Math.round(charm.everyMs),
    ...(charm.hp ? { hp: Math.round(charm.hp) } : {}),
    ...(charm.statuses?.length ? { statuses: statusGrantsForSave(charm.statuses) } : {}),
    ...requirementsForSave(charm.requirements),
    ...masteryBonusForSave(charm.masteryBonus),
    ...elementsForSave(charm.elements),
  };
}

function requirementsForSave(requirements: Masteries | undefined): { requirements?: Masteries } {
  const kept = positiveMasteries(requirements);
  return kept ? { requirements: kept } : {};
}

function masteryBonusForSave(bonus: Masteries | undefined): { masteryBonus?: Masteries } {
  const kept = Object.fromEntries(
    MASTERIES.filter((mastery) => (bonus?.[mastery] ?? 0) !== 0).map((mastery) => [
      mastery,
      bonus?.[mastery],
    ]),
  );
  return Object.keys(kept).length > 0 ? { masteryBonus: kept } : {};
}

function positiveMasteries(masteries: Masteries | undefined): Masteries | undefined {
  const kept = Object.fromEntries(
    MASTERIES.filter((mastery) => (masteries?.[mastery] ?? 0) > 0).map((mastery) => [
      mastery,
      masteries?.[mastery],
    ]),
  );
  return Object.keys(kept).length > 0 ? kept : undefined;
}

function elementsForSave(elements: Element[] | undefined) {
  if (!elements?.length) return {};
  const kept = ELEMENTS.filter((element) => elements.includes(element));
  return kept.length > 0 ? { elements: kept } : {};
}

export function stoneForSave(stone: ArcaneStoneItem): ArcaneStoneItem {
  const sound = stone.sound?.trim();

  return {
    type: "stone",
    effect: stoneEffectForSave(stone.effect),
    cooldownMs: Math.round(stone.cooldownMs),
    ...(stone.castTimeMs ? { castTimeMs: Math.round(stone.castTimeMs) } : {}),
    ...(stone.uninterruptible ? { uninterruptible: true } : {}),
    ...(stone.physical ? { physical: stone.physical } : {}),
    ...(stone.physical && stone.accuracy !== undefined ? { accuracy: stone.accuracy } : {}),
    ...(sound ? { sound } : {}),
    ...(sound && stone.soundStyle ? { soundStyle: stone.soundStyle } : {}),
    ...requirementsForSave(stone.requirements),
    ...masteryBonusForSave(stone.masteryBonus),
    ...(stone.reach ? { reach: reachForSave(stone.reach) } : {}),
    ...elementsForSave(stone.elements),
    ...(stone.casterEffect ? { casterEffect: stone.casterEffect } : {}),
  };
}

function stoneEffectForSave(effect: StoneEffect): StoneEffect {
  if (effect.kind === "dash") return { kind: "dash", cells: Math.round(effect.cells) };
  if (effect.kind === "conjure") {
    return {
      kind: "conjure",
      tileId: effect.tileId.trim(),
      ...(!effect.area && effect.count && effect.count > 1
        ? { count: Math.round(effect.count) }
        : {}),
      ...(effect.consumesCaster ? { consumesCaster: true } : {}),
      ...(effect.area ? { area: { shape: effect.area.shape, radius: effect.area.radius } } : {}),
    };
  }
  const statuses = statusGrantsForSave(effect.statuses);
  const cures = curesForSave(effect.cures);
  return {
    kind: "bolt",
    on: effect.on,
    ...(effect.damage ? { damage: Math.round(effect.damage) } : {}),
    ...(effect.variance ? { variance: Math.round(effect.variance) } : {}),
    ...(effect.projectile?.trim() ? { projectile: effect.projectile.trim() } : {}),
    ...(statuses ? { statuses } : {}),
    ...(cures ? { cures } : {}),
    ...knockbackForSave(effect.knockback),
    ...(effect.area ? { area: areaForSave(effect.area) } : {}),
    ...groundForSave(effect.groundMs),
  };
}

function groundForSave(groundMs: number | undefined): { groundMs?: number } {
  const ms = Math.min(MAX_GROUND_MS, Math.round(groundMs ?? 0));
  return ms > 0 ? { groundMs: ms } : {};
}

function knockbackForSave(knockback: number | undefined): { knockback?: number } {
  const cells = Math.min(MAX_KNOCKBACK_CELLS, Math.round(knockback ?? 0));
  return cells > 0 ? { knockback: cells } : {};
}

function curesForSave(cures: string[] | undefined): string[] | undefined {
  const kept = [...new Set(cures?.map((id) => id.trim()).filter(Boolean))];
  return kept.length > 0 ? kept : undefined;
}

function areaForSave(area: SpellArea): SpellArea {
  const statuses = statusGrantsForSave(area.statuses);
  const cures = curesForSave(area.cures);
  return {
    shape: area.shape,
    radius: Math.round(area.radius),
    height: area.height,
    affects: area.affects,
    throughWalls: area.throughWalls,
    ...(area.damage ? { damage: Math.round(area.damage) } : {}),
    ...(area.variance ? { variance: Math.round(area.variance) } : {}),
    ...(statuses ? { statuses } : {}),
    ...(cures ? { cures } : {}),
    ...knockbackForSave(area.knockback),
    ...(area.burst ? { burst: area.burst } : {}),
  };
}
