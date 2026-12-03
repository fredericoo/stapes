import type {
  ArcaneStoneItem,
  ArmorItem,
  ArmorSlot,
  ArtifactItem,
  CharmItem,
  ConsumableItem,
  ContainerItem,
  ItemDef,
  ItemType,
  ShieldItem,
  WeaponItem,
} from "../lib/item";
import { WornPartField } from "./HumanLookFields";
import { heldPartOf, layerForSlot, wornPartOf, type HumanPartId } from "../lib/humanParts";
import {
  ARMOR_SLOTS,
  armorSlotOf,
  CONSUME_FALLBACK_VERB,
  DEFAULT_ARMOR,
  DEFAULT_ARTIFACT,
  DEFAULT_CONSUMABLE,
  DEFAULT_CONTAINER,
  DEFAULT_SHIELD,
  DEFAULT_CHARM,
  DEFAULT_STONE,
  DEFAULT_WEAPON,
  MAX_ARMOR_DEF,
  MAX_CONSUMABLE_HP_SHIFT,
  MAX_SOUND_LENGTH,
  MAX_CONTAINER_SIZE,
  MAX_PILE,
  MAX_PRICE,
  MAX_WORTH,
  MIN_PILE,
  pileOf,
} from "../lib/item";
import { computedPrice } from "../lib/price";
import { hasAnyInteraction, type TileInteractions } from "../lib/interactions";
import { SLOT_LABELS } from "../lib/kit";
import { ENCUMBRANCE_PER_POINT_SHORT, MAX_ENCUMBRANCE } from "../lib/battler";
import {
  type Masteries,
  MASTERIES,
  MASTERY_LABELS,
  MAX_MASTERY,
  MIN_MASTERY,
  WEAPON_MASTERIES,
} from "../lib/mastery";
import type { StatusDef } from "../lib/status";
import type { ItemBinding, TileDef, TilesetDef } from "../lib/types";
import { FieldLabel, Input, SectionTitle, Segmented, Select, SwitchField } from "../ui";
import { StatField } from "./StatField";
import { CharmFields } from "./CharmFields";
import { StatusGrants } from "./StatusGrants";
import { StoneFields } from "./StoneFields";
import { SoundStyleField } from "./SoundStyleField";
import { ElementFields } from "./ElementFields";
import { WeaponFields } from "./WeaponFields";

type Props = {
  draft: TileDef;
  onChange: (next: TileDef) => void;
  statusDefs?: Record<string, StatusDef>;
  tiles: TileDef[];
  tilesets?: TilesetDef[];
};

const ARMOR_SLOT_OPTIONS: Array<{ value: ArmorSlot; label: string }> = ARMOR_SLOTS.map((slot) => ({
  value: slot,
  label: SLOT_LABELS[slot],
}));

const WORN_REQUIREMENTS_INFO = `Zero asks nothing. Short of Arcane or an element, the piece does nothing at all: no defence, resists, element or charm effect. Short of anything else, it still works, but every point short, summed across everything worn, costs ${Math.round(ENCUMBRANCE_PER_POINT_SHORT * 100)}% of attack speed and of evasion, up to ${Math.round(MAX_ENCUMBRANCE * 100)}%.`;

function WornPart({
  armor,
  onChange,
}: {
  armor: ArmorItem;
  onChange: (humanPart: HumanPartId | undefined) => void;
}) {
  const layer = layerForSlot(armorSlotOf(armor));
  if (!layer) return null;
  return (
    <WornPartField
      layer={layer}
      value={wornPartOf(armor)?.id ?? null}
      onChange={(id) => onChange(id ?? undefined)}
    />
  );
}

function HeldPart({
  item,
  onChange,
}: {
  item: ItemDef;
  onChange: (humanPart: HumanPartId | undefined) => void;
}) {
  return (
    <WornPartField
      layer="weaponHand"
      value={heldPartOf(item)}
      onChange={(id) => onChange(id ?? undefined)}
      title="Held as"
      info="How a human holding this is drawn. It is shown here in the weapon hand, and is drawn in whichever hand holds it."
    />
  );
}

function WornRequirements({
  requirements,
  onChange,
}: {
  requirements: Masteries | undefined;
  onChange: (requirements: Masteries) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
      <FieldLabel info={WORN_REQUIREMENTS_INFO}>Requirements</FieldLabel>
      <div className="flex flex-wrap gap-4">
        {MASTERIES.map((mastery) => (
          <StatField
            key={mastery}
            label={MASTERY_LABELS[mastery]}
            value={requirements?.[mastery] ?? 0}
            min={MIN_MASTERY}
            max={MAX_MASTERY}
            onChange={(level) => onChange({ ...requirements, [mastery]: level })}
          />
        ))}
      </div>
    </div>
  );
}

const MASTERY_BONUS_INFO =
  "Added to the wearer's masteries while this is worn or held, once its requirements are met. It raises damage, accuracy, defence, hit points, speed, resist, cast time and gathering speed as those levels would. It does not count towards any requirement, and earns no experience. A negative number takes levels off instead, and does so whether the requirements are met or not.";

function MasteryBonus({
  bonus,
  onChange,
}: {
  bonus: Masteries | undefined;
  onChange: (bonus: Masteries) => void;
}) {
  return (
    <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
      <FieldLabel info={MASTERY_BONUS_INFO}>Mastery bonus</FieldLabel>
      <div className="flex flex-wrap gap-4">
        {MASTERIES.map((mastery) => (
          <StatField
            key={mastery}
            label={MASTERY_LABELS[mastery]}
            value={bonus?.[mastery] ?? 0}
            min={-MAX_MASTERY}
            max={MAX_MASTERY}
            onChange={(level) => onChange({ ...bonus, [mastery]: level })}
          />
        ))}
      </div>
    </div>
  );
}

const TYPE_OPTIONS: Array<{ value: ItemType; label: string }> = [
  { value: "weapon", label: "Weapon" },
  { value: "armor", label: "Armour" },
  { value: "shield", label: "Shield" },
  { value: "consumable", label: "Consumable" },
  { value: "container", label: "Container" },
  { value: "artifact", label: "Artifact" },
  { value: "stone", label: "Arcane stone" },
  { value: "charm", label: "Charm" },
];

type BindingChoice = ItemBinding | "none";

const BINDING_OPTIONS: Array<{ value: BindingChoice; label: string }> = [
  { value: "none", label: "None" },
  { value: "keptOnDeath", label: "Kept on death" },
  { value: "soulbound", label: "Soulbound" },
];

const BINDING_INFO =
  "Kept on death stays in the bag when its carrier dies, instead of going into the corpse. Soulbound is kept on death too, and is bound to the first character who carries it: it cannot be dropped, sold or put in a container on the ground, and in a rune chest only that character can take it out. Deleting the character deletes it.";

const TYPE_INFO: Record<ItemType, string> = {
  weapon:
    "Held. Replaces the wielder's natural weapon entirely — the same block as a creature's on the Battle tab.",
  armor: "Worn. Its defence adds to everything else worn and held.",
  shield:
    "Held, never swung: that hand sits out the attack rotation. Adds to armour and to the other hand. No resists — those are worn.",
  consumable: "Used up from a bag or a hand.",
  container: "Holds other items. Containers never nest.",
  artifact:
    "Carried only: goes in the off hand, has no stats and cannot be used. A torch — its light is on the sprite's frames.",
  stone:
    "Held or worn on the accessory square, and cast on a cooldown. Every square casts the same spell at the same range.",
  charm:
    "Worn on the accessory square, never held and never pressed. Does its thing on its own clock for as long as it is worn.",
};

export function ItemTab({ draft, onChange, statusDefs = {}, tiles, tilesets }: Props) {
  const item: ItemDef = draft.interactions?.item ?? DEFAULT_WEAPON;

  const setItem = (next: ItemDef) => {
    const merged: TileInteractions = { ...draft.interactions, item: next };
    onChange({
      ...draft,
      interactions: hasAnyInteraction(merged) ? merged : undefined,
    });
  };

  const setType = (type: ItemType) => {
    if (type === item.type) return;
    if (type === "weapon") setItem({ ...DEFAULT_WEAPON });
    else if (type === "armor") setItem({ ...DEFAULT_ARMOR });
    else if (type === "shield") setItem({ ...DEFAULT_SHIELD });
    else if (type === "consumable") setItem({ ...DEFAULT_CONSUMABLE });
    else if (type === "artifact") setItem({ ...DEFAULT_ARTIFACT });
    else if (type === "stone") setItem({ ...DEFAULT_STONE, effect: { ...DEFAULT_STONE.effect } });
    else if (type === "charm") setItem({ ...DEFAULT_CHARM });
    else setItem({ ...DEFAULT_CONTAINER });
  };

  const patchWeapon = (fields: Partial<WeaponItem>) => {
    if (item.type !== "weapon") return;
    setItem({ ...item, ...fields });
  };

  const patchArmor = (fields: Partial<ArmorItem>) => {
    if (item.type !== "armor") return;
    setItem({ ...item, ...fields });
  };

  const patchConsumable = (fields: Partial<ConsumableItem>) => {
    if (item.type !== "consumable") return;
    setItem({ ...item, ...fields });
  };

  const patchShield = (fields: Partial<ShieldItem>) => {
    if (item.type !== "shield") return;
    setItem({ ...item, ...fields });
  };

  const patchArtifact = (fields: Partial<ArtifactItem>) => {
    if (item.type !== "artifact") return;
    setItem({ ...item, ...fields });
  };

  const residueTiles = tiles.filter((tile) => tile.kind === "item" && tile.id !== draft.id);

  const patchContainer = (fields: Partial<ContainerItem>) => {
    if (item.type !== "container") return;
    setItem({ ...item, ...fields });
  };

  const patchStone = (fields: Partial<ArcaneStoneItem>) => {
    if (item.type !== "stone") return;
    setItem({ ...item, ...fields });
  };

  const patchCharm = (fields: Partial<CharmItem>) => {
    if (item.type !== "charm") return;
    setItem({ ...item, ...fields });
  };

  const wearable =
    item.type === "weapon" ||
    item.type === "armor" ||
    item.type === "shield" ||
    item.type === "stone" ||
    item.type === "charm";

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionTitle info="Picked up off the board into a bag. On the floor it is a placement like any other. Author it flat and intangible (Tile tab) so it lies on the ground without blocking it.">
          Item
        </SectionTitle>

        <div className="flex flex-col gap-1 border-t-2 border-border pt-3 text-xs">
          <FieldLabel info={TYPE_INFO[item.type]}>Type</FieldLabel>
          <div>
            <Segmented<ItemType>
              value={item.type}
              onChange={setType}
              options={TYPE_OPTIONS}
              size="sm"
              ariaLabel="Item type"
            />
          </div>
        </div>

        <div className="flex flex-col gap-1 text-xs">
          <FieldLabel info={BINDING_INFO}>Binding</FieldLabel>
          <div>
            <Segmented<BindingChoice>
              value={draft.binding ?? "none"}
              onChange={(choice) =>
                onChange({ ...draft, binding: choice === "none" ? undefined : choice })
              }
              options={BINDING_OPTIONS}
              size="sm"
              ariaLabel="Binding"
            />
          </div>
        </div>

        {item.type === "weapon" ? (
          <div className="flex flex-col gap-3">
            <WeaponFields
              weapon={item}
              onChange={patchWeapon}
              masteryInfo="Scales this weapon, and is what the wielder trains by swinging it."
              tiles={tiles}
              statusDefs={statusDefs}
            />

            <SwitchField
              checked={item.twoHanded === true}
              onCheckedChange={(twoHanded) => patchWeapon({ twoHanded })}
              label="Two handed"
              info="Occupies both hands: nothing else can be held, and there is no second swing to alternate with."
            />

            <HeldPart item={item} onChange={(humanPart) => patchWeapon({ humanPart })} />
          </div>
        ) : item.type === "armor" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="One of each is worn, so four pieces stack. A slot refuses a piece authored for another.">
                Slot
              </FieldLabel>
              <div>
                <Segmented<ArmorSlot>
                  value={armorSlotOf(item)}
                  onChange={(slot) => patchArmor({ slot, humanPart: undefined })}
                  options={ARMOR_SLOT_OPTIONS}
                  size="sm"
                  ariaLabel="Slot"
                />
              </div>
            </div>

            <WornPart armor={item} onChange={(humanPart) => patchArmor({ humanPart })} />

            <StatField
              label="Defence"
              info="Subtracted from every blow that lands, whatever struck it."
              value={item.def}
              min={0}
              max={MAX_ARMOR_DEF}
              onChange={(def) => patchArmor({ def })}
              readout={describeDefence(item.def)}
            />

            <SwitchField
              checked={item.knockbackImmune === true}
              onCheckedChange={(on) => patchArmor({ knockbackImmune: on || undefined })}
              label="Immune to knockback"
              info="While this is worn, no weapon or spell moves its wearer. The blow still lands and does everything else it does."
            />

            <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
              <FieldLabel info="Extra defence against blows from weapons of that mastery, on top of Defence.">
                Resists
              </FieldLabel>

              <div className="flex flex-wrap gap-4">
                {WEAPON_MASTERIES.map((mastery) => {
                  const against = item.resist?.[mastery] ?? 0;
                  return (
                    <StatField
                      key={mastery}
                      label={MASTERY_LABELS[mastery]}
                      value={against}
                      min={0}
                      max={MAX_ARMOR_DEF}
                      onChange={(level) =>
                        patchArmor({
                          resist: { ...item.resist, [mastery]: level },
                        })
                      }
                      readout={
                        against > 0
                          ? `${MASTERY_LABELS[mastery]} blows do ${item.def + against} less.`
                          : undefined
                      }
                    />
                  );
                })}
              </div>
            </div>

            <WornRequirements
              requirements={item.requirements}
              onChange={(requirements) => patchArmor({ requirements })}
            />
          </div>
        ) : item.type === "consumable" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-start gap-4">
              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel
                  info={`The verb beside the name wherever the action is offered. Blank reads as “${CONSUME_FALLBACK_VERB}”.`}
                >
                  Action label
                </FieldLabel>
                <Input
                  type="text"
                  className="w-32"
                  value={item.label ?? ""}
                  placeholder={CONSUME_FALLBACK_VERB}
                  onChange={(e) => patchConsumable({ label: e.target.value })}
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Comic-book noise shown over whoever used it. Blank is silent.">
                  Sound
                </FieldLabel>
                <Input
                  type="text"
                  className="w-32"
                  maxLength={MAX_SOUND_LENGTH}
                  value={item.sound ?? ""}
                  placeholder="crunch"
                  onChange={(e) => patchConsumable({ sound: e.target.value })}
                />
              </label>

              <SoundStyleField
                value={item.soundStyle}
                onChange={(soundStyle) => patchConsumable({ soundStyle })}
              />

              <StatField
                label="HP"
                info="Added to the user's hit points. Negative poisons."
                value={item.hp}
                min={-MAX_CONSUMABLE_HP_SHIFT}
                max={MAX_CONSUMABLE_HP_SHIFT}
                onChange={(hp) => patchConsumable({ hp })}
                readout={describeShift(item.hp, "Heals", "Harms")}
              />

              <StatField
                label="Pile"
                info="How many share one square, in a bag or on a tile. One more starts a second pile."
                value={pileOf(item)}
                min={MIN_PILE}
                max={MAX_PILE}
                onChange={(pile) => patchConsumable({ pile })}
                readout={
                  pileOf(item) > MIN_PILE ? `Up to ${pileOf(item)} per square.` : "One per square."
                }
              />
            </div>

            <StatusGrants
              statuses={item.statuses ?? []}
              statusDefs={statusDefs}
              onChange={(statuses) =>
                patchConsumable({ statuses: statuses.length ? statuses : undefined })
              }
              blank={(id) => ({ id })}
              certainAllowed
              info="Started on use, on top of the HP shift. Override the duration to make this a bigger meal than the next thing, or give it a chance to make it a gamble — raw meat feeds you every time and turns your stomach most of the time."
            />

            <label className="flex flex-col gap-1 text-xs">
              <FieldLabel info="Lands where the item was, then in the bag, then in a free hand. With nowhere to put it, the item cannot be used.">
                Leaves behind
              </FieldLabel>
              <Select
                className="w-56"
                ariaLabel="Leaves behind"
                value={item.leaves ?? ""}
                onValueChange={(leaves) => patchConsumable({ leaves: leaves || undefined })}
                options={[
                  { value: "", label: "Nothing" },
                  ...residueTiles.map((tile) => ({
                    value: tile.id,
                    label: tile.name,
                  })),
                ]}
              />
            </label>
          </div>
        ) : item.type === "artifact" ? (
          <StatField
            label="Pile"
            info="How many share one square. 1 means each takes a square of its own — a torch, a key. Raise it for a thing that is only ever counted, like a shard."
            value={item.pile ?? MIN_PILE}
            min={MIN_PILE}
            max={MAX_PILE}
            onChange={(pile) => patchArtifact({ pile })}
            readout={
              (item.pile ?? MIN_PILE) > MIN_PILE
                ? `Up to ${item.pile} per square.`
                : "One per square."
            }
          />
        ) : item.type === "stone" ? (
          <StoneFields
            stone={item}
            onChange={patchStone}
            tiles={tiles}
            tilesets={tilesets}
            statusDefs={statusDefs}
          />
        ) : item.type === "charm" ? (
          <div className="flex flex-col gap-3">
            <CharmFields charm={item} onChange={patchCharm} statusDefs={statusDefs} />
            <WornRequirements
              requirements={item.requirements}
              onChange={(requirements) => patchCharm({ requirements })}
            />
          </div>
        ) : item.type === "shield" ? (
          <div className="flex flex-col gap-3">
            <StatField
              label="Defence"
              info="Subtracted from every blow that lands, whatever struck it."
              value={item.def}
              min={0}
              max={MAX_ARMOR_DEF}
              onChange={(def) => patchShield({ def })}
              readout={describeDefence(item.def)}
            />
            <SwitchField
              checked={item.knockbackImmune === true}
              onCheckedChange={(on) => patchShield({ knockbackImmune: on || undefined })}
              label="Immune to knockback"
              info="While this is held, no weapon or spell moves its bearer. The blow still lands and does everything else it does."
            />
            <HeldPart item={item} onChange={(humanPart) => patchShield({ humanPart })} />
            <WornRequirements
              requirements={item.requirements}
              onChange={(requirements) => patchShield({ requirements })}
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <StatField
              label="Size"
              info="Squares inside it."
              value={item.size}
              min={1}
              max={MAX_CONTAINER_SIZE}
              onChange={(size) => patchContainer({ size })}
            />

            <SwitchField
              checked={item.equippable}
              onCheckedChange={(equippable) => patchContainer({ equippable })}
              label="Equippable"
              info="On: a backpack — goes in the bag slot and its contents are the inventory. Off: a chest or a body, opened where it lies and never carried."
            />
          </div>
        )}

        <div className="border-t-2 border-border pt-3">
          <StatField
            label="Worth"
            info="What one of these pays toward a cash price. 0 means it is not money. A trade that asks for cash takes the largest coins first and gives change."
            value={item.worth ?? 0}
            min={0}
            max={MAX_WORTH}
            onChange={(worth) => setItem({ ...item, worth: worth > 0 ? worth : undefined })}
            readout={item.worth ? `Worth ${item.worth} cash each.` : "Not money."}
          />
          {item.worth ? null : (
            <StatField
              label="Price"
              info="What a merchant sells one for. 0 uses the price computed from the item's stats; spoils have none, so a merchant trades one only once it is set."
              value={item.price ?? 0}
              min={0}
              max={MAX_PRICE}
              onChange={(price) => setItem({ ...item, price: price > 0 ? price : undefined })}
              readout={priceReadout(item.price, computedPrice(item))}
            />
          )}
        </div>

        {wearable ? (
          <div className="border-t-2 border-border pt-3">
            <ElementFields
              label="Wearer's elements"
              info="Added to the wearer's own elements while this is worn or held, for incoming elemental damage — a tunic of flames makes you fire. The receiving side of the wheel, not what a stone asks to cast."
              elements={item.elements}
              onChange={(elements) => setItem({ ...item, elements })}
            />
          </div>
        ) : null}

        {wearable ? (
          <MasteryBonus
            bonus={item.masteryBonus}
            onChange={(masteryBonus) => setItem({ ...item, masteryBonus })}
          />
        ) : null}
      </section>
    </div>
  );
}

function describeDefence(def: number): string {
  if (def === 0) return "Nothing on its own.";
  return `Every blow that lands does ${def} less.`;
}

function describeShift(value: number, up: string, down: string): string {
  if (value === 0) return "No effect.";
  return `${value > 0 ? up : down} by ${Math.abs(value)}.`;
}

function priceReadout(override: number | undefined, computed: number): string {
  if (override) return `${override} cash each; its stats alone price it at ${computed}.`;
  if (computed > 0) return `${computed} cash each, from its stats.`;
  return "No price: no merchant trades it.";
}
