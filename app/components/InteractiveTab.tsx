import type {
  ActivationTrigger,
  AddStatusInteraction,
  ClimbAbility,
  DecayInteraction,
  DepotInteraction,
  EmitInteraction,
  ExtractInteraction,
  ExtractSlot,
  PlateComparison,
  PressurePlateInteraction,
  PushInteraction,
  ReceiveInteraction,
  RemoveStatusInteraction,
  RewardInteraction,
  SetSpawnInteraction,
  ShedInteraction,
  SignalMode,
  SignalValue,
  SwitchInteraction,
  SwitchOwner,
  TeleportDestinationKind,
  TeleportInteraction,
  TileInteractions,
  CraftInteraction,
  WeatherReaction,
} from "../lib/interactions";
import {
  MAX_BREAK_PERCENT,
  DEFAULT_ADD_STATUS,
  DEFAULT_DECAY,
  DEFAULT_SHED,
  MAX_SHED,
  DEFAULT_DEPOT,
  DEFAULT_RUNE_BELT,
  DEFAULT_EMIT,
  DEFAULT_EXTRACT,
  DEFAULT_EXTRACT_VERB,
  DEFAULT_PRESSURE_PLATE,
  DEFAULT_PUSH,
  DEFAULT_RECEIVE,
  DEFAULT_REMOVE_STATUS,
  DEFAULT_SET_SPAWN,
  DEFAULT_REWARD,
  DEFAULT_SWITCH,
  DEFAULT_TELEPORT,
  DEFAULT_WEATHER_REACTION,
  DEFAULT_CRAFT,
  DEFAULT_CRAFT_VERB,
  MAX_EXTRACT_CHANCE,
  MAX_EXTRACT_SLOTS,
  MIN_EXTRACT_CHANCE,
  hasAnyInteraction,
} from "../lib/interactions";
import { DEFAULT_BATTLER } from "../lib/battler";
import { EXTRACT_SPEEDUP_PER_LEVEL } from "../game/extract";
import { MASTERIES, MASTERY_LABELS } from "../lib/mastery";
import { CraftFields } from "./CraftFields";
import {
  DEFAULT_WEAPON,
  MAX_CONTAINER_SIZE,
  MAX_SOUND_LENGTH,
  resolveContainer,
  resolveItem,
} from "../lib/item";
import { DEFAULT_PROJECTILE_SPEED } from "../lib/projectile";
import type { StatusDef } from "../lib/status";
import { WEATHER_KINDS, type WeatherKind } from "../lib/weather";
import type { TileDef, TileKind, TilesetDef } from "../lib/types";
import { HEIGHT_PER_LEVEL } from "../lib/types";
import {
  Button,
  FieldLabel,
  Input,
  NumberInput,
  SectionTitle,
  Segmented,
  Select,
  SwitchField,
} from "../ui";
import { TileIdMultiSelect } from "./TileIdMultiSelect";
import { SoundStyleField } from "./SoundStyleField";

const COMPARISON_OPTIONS: Array<{ value: PlateComparison; label: string }> = [
  { value: "eq", label: "=" },
  { value: "neq", label: "≠" },
  { value: "gt", label: ">" },
  { value: "gte", label: "≥" },
  { value: "lt", label: "<" },
  { value: "lte", label: "≤" },
];

type SwitchOwnerChoice = "keep" | SwitchOwner;

const SWITCH_OWNER_OPTIONS: Array<{ value: SwitchOwnerChoice; label: string }> = [
  { value: "keep", label: "Keep" },
  { value: "claim", label: "Claim" },
  { value: "release", label: "Release" },
];

const TRIGGER_OPTIONS: Array<{ value: ActivationTrigger; label: string }> = [
  { value: "step", label: "Step on" },
  { value: "interact", label: "Press beside" },
  { value: "interactOver", label: "Press on" },
];

const TRIGGER_INFO =
  "Step on: fires on entering the cell, with no row to press. Press beside: from an adjacent cell, the reach a switch has. Press on: while standing on it, like a ladder.";

const DESTINATION_OPTIONS: Array<{
  value: TeleportDestinationKind;
  label: string;
}> = [
  { value: "relative", label: "Relative" },
  { value: "absolute", label: "Absolute" },
];

const DELTA_AXES = ["x", "y", "z"] as const;

const DEFAULT_TELEPORT_DELTA = { x: 0, y: 0, z: 1 };

const MAX_PLATE_HEIGHT = HEIGHT_PER_LEVEL * 2;

const MS_PER_SECOND = 1000;

const MAX_DECAY_SECONDS = 3600;

const WEATHER_LABELS: Record<WeatherKind, string> = { clear: "Clear", rain: "Rain", fog: "Fog" };

const MAX_DURABILITY = 99;

const MAX_EXTRACT_SECONDS = MAX_DECAY_SECONDS;

const NO_EXTRACT_MASTERY = "none";

const PERCENT = 100;

const EXTRACT_MASTERY_INFO = `Every level of this mastery past the first adds ${EXTRACT_SPEEDUP_PER_LEVEL * PERCENT}% of the authored pace. None: the time never changes and no experience is paid.`;

const MAX_EXTRACT_XP = 999;

const EXTRACT_MASTERY_OPTIONS = [
  { value: NO_EXTRACT_MASTERY, label: "None" },
  ...MASTERIES.map((value) => ({ value, label: MASTERY_LABELS[value] })),
];

const KIND_OPTIONS: Array<{ value: TileKind; label: string }> = [
  { value: "prop", label: "Prop" },
  { value: "battler", label: "Battler" },
  { value: "item", label: "Item" },
  { value: "projectile", label: "Projectile" },
];

function isGiveable(tile: TileDef): boolean {
  return resolveItem(tile) != null && resolveContainer(tile) == null;
}

type Props = {
  draft: TileDef;
  onChange: (next: TileDef) => void;
  tiles: TileDef[];
  tilesets: TilesetDef[];
  statusDefs: Record<string, StatusDef>;
};

function SectionSwitch({
  on,
  onToggle,
  label,
  info,
}: {
  on: boolean;
  onToggle: (on: boolean) => void;
  label: string;
  info: string;
}) {
  return (
    <SwitchField checked={on} onCheckedChange={onToggle} label={label} info={info} size="section" />
  );
}

function ActionLabelField({
  value,
  fallback,
  onChange,
}: {
  value: string | undefined;
  fallback: string;
  onChange: (next: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <FieldLabel
        info={`The verb on the player's row — “Open” on a door, “Cook” at a fire. Blank reads as “${fallback}”.`}
      >
        Action label
      </FieldLabel>
      <Input
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        placeholder={fallback}
        className="w-48"
      />
    </label>
  );
}

export function InteractiveTab({ draft, onChange, tiles, tilesets, statusDefs }: Props) {
  const push = draft.interactions?.push;
  const sw = draft.interactions?.switch;
  const reward = draft.interactions?.reward;
  const depot = draft.interactions?.depot;
  const runeBelt = draft.interactions?.runeBelt;
  const craft = draft.interactions?.craft;
  const extract = draft.interactions?.extract;
  const teleport = draft.interactions?.teleport;
  const addStatus = draft.interactions?.addStatus;
  const removeStatus = draft.interactions?.removeStatus;
  const setSpawn = draft.interactions?.setSpawn;
  const decay = draft.interactions?.decay;
  const shed = draft.interactions?.shed;
  const weather = draft.interactions?.weather;
  const plate = draft.interactions?.pressurePlate;
  const emit = draft.interactions?.emit;
  const receive = draft.interactions?.receive;

  const setInteractions = (next: TileInteractions | undefined) => {
    onChange({ ...draft, interactions: next });
  };

  const setKind = (kind: TileKind) => {
    const merged: TileInteractions = { ...draft.interactions };
    delete merged.battler;
    delete merged.item;
    delete merged.projectile;
    if (kind === "battler") merged.battler = { ...DEFAULT_BATTLER };
    if (kind === "item") merged.item = { ...DEFAULT_WEAPON };
    if (kind === "projectile") {
      merged.projectile = { cellsPerSecond: DEFAULT_PROJECTILE_SPEED };
    }
    onChange({
      ...draft,
      kind,
      interactions: hasAnyInteraction(merged) ? merged : undefined,
    });
  };

  const patchKind = <K extends keyof TileInteractions>(
    key: K,
    value: TileInteractions[K] | null,
  ) => {
    const merged: TileInteractions = { ...draft.interactions };
    if (value == null) delete merged[key];
    else merged[key] = value;
    setInteractions(hasAnyInteraction(merged) ? merged : undefined);
  };

  const setPush = (next: PushInteraction | undefined) => {
    patchKind("push", next ?? null);
  };

  const patchPush = (patch: Partial<PushInteraction>) => {
    if (!push) return;
    setPush({ ...push, ...patch });
  };

  const setSwitch = (next: SwitchInteraction | undefined) => {
    patchKind("switch", next ?? null);
  };

  const patchSwitch = (patch: Partial<SwitchInteraction>) => {
    if (!sw) return;
    setSwitch({ ...sw, ...patch });
  };

  const setReward = (next: RewardInteraction | undefined) => {
    patchKind("reward", next ?? null);
  };

  const patchReward = (patch: Partial<RewardInteraction>) => {
    if (!reward) return;
    setReward({ ...reward, ...patch });
  };

  const setDepot = (next: DepotInteraction | undefined) => {
    patchKind("depot", next ?? null);
  };

  const setRuneBelt = (on: boolean) => {
    patchKind("runeBelt", on ? { ...DEFAULT_RUNE_BELT } : null);
  };

  const setCraft = (next: CraftInteraction | undefined) => {
    patchKind("craft", next ?? null);
  };

  const setExtract = (next: ExtractInteraction | undefined) => {
    patchKind("extract", next ?? null);
  };

  const patchExtract = (patch: Partial<ExtractInteraction>) => {
    if (!extract) return;
    setExtract({ ...extract, ...patch });
  };

  const patchSlot = (index: number, patch: Partial<ExtractSlot>) => {
    if (!extract) return;
    patchExtract({
      slots: extract.slots.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)),
    });
  };

  const addSlot = () => {
    if (!extract || extract.slots.length >= MAX_EXTRACT_SLOTS) return;
    patchExtract({
      slots: [...extract.slots, { tileId: "", chance: MAX_EXTRACT_CHANCE }],
    });
  };

  const removeSlot = (index: number) => {
    if (!extract) return;
    const slots = extract.slots.filter((_, i) => i !== index);
    setExtract(slots.length > 0 ? { ...extract, slots } : undefined);
  };

  const setAddStatus = (next: AddStatusInteraction | undefined) => {
    patchKind("addStatus", next ?? null);
  };

  const patchAddStatus = (patch: Partial<AddStatusInteraction>) => {
    if (!addStatus) return;
    setAddStatus({ ...addStatus, ...patch });
  };

  const setRemoveStatus = (next: RemoveStatusInteraction | undefined) => {
    patchKind("removeStatus", next ?? null);
  };
  const patchRemoveStatus = (patch: Partial<RemoveStatusInteraction>) => {
    if (!removeStatus) return;
    setRemoveStatus({ ...removeStatus, ...patch });
  };

  const setSetSpawn = (next: SetSpawnInteraction | undefined) => {
    patchKind("setSpawn", next ?? null);
  };
  const patchSetSpawn = (patch: Partial<SetSpawnInteraction>) => {
    if (!setSpawn) return;
    setSetSpawn({ ...setSpawn, ...patch });
  };

  const statusOptions = Object.values(statusDefs).map((def) => ({
    value: def.id,
    label: def.name,
  }));

  const setTeleport = (next: TeleportInteraction | undefined) => {
    patchKind("teleport", next ?? null);
  };

  const patchTeleport = (patch: Partial<TeleportInteraction>) => {
    if (!teleport) return;
    setTeleport({ ...teleport, ...patch });
  };

  const setDestinationKind = (kind: TeleportDestinationKind) => {
    if (!teleport || teleport.destination.kind === kind) return;
    patchTeleport({
      destination: kind === "relative" ? { kind, delta: { ...DEFAULT_TELEPORT_DELTA } } : { kind },
    });
  };

  const delta =
    teleport?.destination.kind === "relative" ? teleport.destination.delta : DEFAULT_TELEPORT_DELTA;

  const patchDelta = (axis: (typeof DELTA_AXES)[number], value: number) => {
    if (teleport?.destination.kind !== "relative") return;
    patchTeleport({
      destination: { kind: "relative", delta: { ...delta, [axis]: value } },
    });
  };

  const setDecay = (next: DecayInteraction | undefined) => {
    patchKind("decay", next ?? null);
  };

  const patchDecay = (patch: Partial<DecayInteraction>) => {
    if (!decay) return;
    setDecay({ ...decay, ...patch });
  };

  const setShed = (next: ShedInteraction | undefined) => {
    patchKind("shed", next ?? null);
  };

  const patchShedBound = (end: "fromMs" | "toMs", seconds: number) => {
    if (!shed) return;
    const ms = Math.round(Math.min(MAX_DECAY_SECONDS, Math.max(1, seconds)) * MS_PER_SECOND);
    setShed(
      end === "fromMs"
        ? { ...shed, fromMs: ms, toMs: Math.max(ms, shed.toMs) }
        : { ...shed, toMs: ms, fromMs: Math.min(ms, shed.fromMs) },
    );
  };

  const patchDecayBound = (end: "fromMs" | "toMs", seconds: number) => {
    if (!decay) return;
    const ms = Math.round(Math.min(MAX_DECAY_SECONDS, Math.max(1, seconds)) * MS_PER_SECOND);
    setDecay(
      end === "fromMs"
        ? { ...decay, fromMs: ms, toMs: Math.max(ms, decay.toMs) }
        : { ...decay, toMs: ms, fromMs: Math.min(ms, decay.fromMs) },
    );
  };

  const setWeather = (next: WeatherReaction[]) => {
    patchKind("weather", next.length > 0 ? next : null);
  };

  const unusedWeather = WEATHER_KINDS.filter(
    (kind) => !(weather ?? []).some((reaction) => reaction.in === kind),
  );

  const patchWeather = (index: number, patch: Partial<WeatherReaction>) => {
    setWeather(
      (weather ?? []).map((reaction, i) => (i === index ? { ...reaction, ...patch } : reaction)),
    );
  };

  const patchWeatherBound = (index: number, end: "fromMs" | "toMs", seconds: number) => {
    const reaction = weather?.[index];
    if (!reaction) return;
    const ms = Math.round(Math.min(MAX_DECAY_SECONDS, Math.max(1, seconds)) * MS_PER_SECOND);
    patchWeather(
      index,
      end === "fromMs"
        ? { fromMs: ms, toMs: Math.max(ms, reaction.toMs) }
        : { toMs: ms, fromMs: Math.min(ms, reaction.fromMs) },
    );
  };

  const setPlate = (next: PressurePlateInteraction | undefined) => {
    patchKind("pressurePlate", next ?? null);
  };

  const patchPlate = (patch: Partial<PressurePlateInteraction>) => {
    if (!plate) return;
    setPlate({ ...plate, ...patch });
  };

  const setEmit = (next: EmitInteraction | undefined) => {
    patchKind("emit", next ?? null);
  };

  const setReceive = (next: ReceiveInteraction | undefined) => {
    patchKind("receive", next ?? null);
  };

  const patchReceive = (patch: Partial<ReceiveInteraction>) => {
    if (!receive) return;
    setReceive({ ...receive, ...patch });
  };

  const others = tiles.filter((t) => t.id !== draft.id);
  const giveable = tiles.filter(isGiveable);

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-2 border-2 border-border bg-panel p-3">
        <SectionTitle info="Exclusive. Prop is scenery and machinery. Battler has hit points and opens the Battle tab. Item can be carried and opens the Item tab. Every section below is available whichever is picked.">
          Kind
        </SectionTitle>
        <div>
          <Segmented<TileKind>
            value={draft.kind}
            onChange={setKind}
            options={KIND_OPTIONS}
            size="sm"
            ariaLabel="Tile kind"
          />
        </div>
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(push)}
          onToggle={(on) => setPush(on ? { ...DEFAULT_PUSH } : undefined)}
          label="Push"
          info="Clicking it from an adjacent cell moves it one cell directly away from the player. Never diagonal, never further."
        />

        {push ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="How far up it can be shoved. Given a step up and a step down it takes the step down. Turn on Affected by gravity (Tile tab) to let it fall off ledges.">
                Climb
              </FieldLabel>
              <Segmented<ClimbAbility>
                value={push.climb}
                onChange={(climb) => patchPush({ climb })}
                options={[
                  { value: "none", label: "None" },
                  { value: "half", label: "Half" },
                  { value: "full", label: "Full" },
                ]}
                size="sm"
              />
            </div>

            <TileIdMultiSelect
              tiles={tiles}
              tilesets={tilesets}
              selectedIds={push.moveOnTileIds}
              onChange={(moveOnTileIds) => patchPush({ moveOnTileIds })}
              label="Allowed surfaces"
              info="It can only come to rest on top of one of these."
              emptyHint="Any."
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(sw)}
          onToggle={(on) => setSwitch(on ? { ...DEFAULT_SWITCH } : undefined)}
          label="Switch"
          info="Clicking it replaces it with the target tile. Put a switch on both tiles to toggle (door closed ↔ open). Refused when the target would not fit in the stack. With push as well, switch wins."
        />

        {sw ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={sw.targetTileId ? [sw.targetTileId] : []}
              onChange={(ids) => patchSwitch({ targetTileId: ids[0] ?? "" })}
              label="Target tile"
              emptyHint="None."
              single
            />
            <ActionLabelField
              value={sw.actionName}
              fallback="Switch"
              onChange={(actionName) => patchSwitch({ actionName })}
            />
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="Who the tile belongs to once switched. Keep leaves it as it was. Claim makes whoever switched it the owner: what it does to a stander spares them, and anybody they may not harm. Release makes it nobody's — disarming a trap.">
                Owner
              </FieldLabel>
              <Segmented<SwitchOwnerChoice>
                value={sw.owner ?? "keep"}
                onChange={(choice) =>
                  patchSwitch({ owner: choice === "keep" ? undefined : choice })
                }
                options={SWITCH_OWNER_OPTIONS}
                size="sm"
                ariaLabel="Switch owner"
              />
            </div>
            <SwitchField
              checked={sw.onOpen === true}
              onCheckedChange={(onOpen) => patchSwitch({ onOpen: onOpen || undefined })}
              label="On open"
              info="Opening it as a container throws the switch instead, and the switch is not offered on its own: it reads as Open, like any container. A mimic's crate. Needs a container on the tile."
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(reward)}
          onToggle={(on) => setReward(on ? { ...DEFAULT_REWARD } : undefined)}
          label="Reward"
          info="Gives items once per player: a tag written on the player blocks a second helping, and the tile itself never changes. Offered in purple. Refused when the bag has no room for all of it."
        />
        <p className="text-[11px] leading-snug text-muted">
          Items and tag are set per placement, in the map editor.
        </p>

        {reward ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <ActionLabelField
              value={reward.actionName}
              fallback="Take"
              onChange={(actionName) => patchReward({ actionName })}
            />
            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={reward.claimedTileId ? [reward.claimedTileId] : []}
              onChange={(ids) => patchReward({ claimedTileId: ids[0] || undefined })}
              label="Look once taken"
              emptyHint="Unchanged."
              single
            />
            <p className="text-[11px] leading-snug text-muted">
              Only the player who took it sees this tile. Everyone else, and the rules, still see
              this one.
            </p>
            <div className="flex flex-wrap items-end gap-4">
              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Comic-book noise shown over whoever takes it. Creatures that investigate noises hear it and come to look. Blank is silent.">
                  Sound
                </FieldLabel>
                <Input
                  type="text"
                  className="w-32"
                  maxLength={MAX_SOUND_LENGTH}
                  value={reward.sound ?? ""}
                  placeholder="creak"
                  onChange={(e) => patchReward({ sound: e.target.value || undefined })}
                />
              </label>
              <SoundStyleField
                value={reward.soundStyle}
                onChange={(soundStyle) => patchReward({ soundStyle })}
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(depot)}
          onToggle={(on) => setDepot(on ? { ...DEFAULT_DEPOT } : undefined)}
          label="Depot"
          info="A container whose contents belong to whoever opens it, kept through death and shared by an account's characters. Containers cannot go in."
        />
        <p className="text-[11px] leading-snug text-muted">
          The tag is set per placement, in the map editor. Placements with the same tag open the
          same stash.
        </p>

        {depot ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <label className="flex flex-col gap-1 text-xs">
              <FieldLabel info="How many slots the stash has. Two placements sharing a tag should share a size: a smaller one still shows everything, but takes nothing more until there is room.">
                Size
              </FieldLabel>
              <NumberInput
                min={1}
                max={MAX_CONTAINER_SIZE}
                step={1}
                value={depot.size}
                onChange={(size) => setDepot({ size })}
                className="w-20"
              />
            </label>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(runeBelt)}
          onToggle={setRuneBelt}
          label="Rune belt"
          info="A player standing next to this can put runes on their belt, take them off and swap them around. Anywhere else the belt is fixed."
        />
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(craft)}
          onToggle={(on) => setCraft(on ? DEFAULT_CRAFT : undefined)}
          label="Craft"
          info="One row that opens a crafting window listing every recipe the player can afford right now. A recipe spends its inputs and mints its outputs fresh, rolled by chance or by weight. Repeatable. Outputs land in the pack then the hands, never the floor — without room for the worst outcome the recipe is not listed."
        />

        {craft ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <ActionLabelField
              value={craft.actionName}
              fallback={DEFAULT_CRAFT_VERB}
              onChange={(actionName) => setCraft({ ...craft, actionName })}
            />
            <CraftFields
              craft={craft}
              onChange={setCraft}
              giveable={giveable}
              tilesets={tilesets}
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(extract)}
          onToggle={(on) =>
            setExtract(on ? { ...DEFAULT_EXTRACT, slots: [...DEFAULT_EXTRACT.slots] } : undefined)
          }
          label="Extract"
          info="A use takes time: the player stands there for the whole of it, and a step, a shove or a blow cancels it with nothing handed over. Only when it finishes does it roll every yield slot. Uses are shared — the placement is the same vein for everybody, and a use somebody is part-way through is held out of the count so nobody else can start on it."
        />

        {extract ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <ActionLabelField
              value={extract.actionName}
              fallback={DEFAULT_EXTRACT_VERB}
              onChange={(actionName) => patchExtract({ actionName })}
            />

            <div className="flex flex-wrap items-start gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel info="How many times a fresh placement can be worked before it becomes the depleted tile. Shared across players. Lowering it later shortens every placement in the world.">
                  Uses
                </FieldLabel>
                <NumberInput
                  min={1}
                  max={MAX_DURABILITY}
                  step={1}
                  value={extract.durability}
                  onChange={(durability) => patchExtract({ durability })}
                  className="w-20"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel info="How long one use takes. The player must stand still and unharmed for all of it; anything that moves or hurts them cancels it. 0 hands it over on the tap.">
                  Time (s)
                </FieldLabel>
                <NumberInput
                  min={0}
                  max={MAX_EXTRACT_SECONDS}
                  step={1}
                  value={extract.durationMs / MS_PER_SECOND}
                  onChange={(seconds) =>
                    patchExtract({
                      durationMs: Math.round(seconds * MS_PER_SECOND),
                    })
                  }
                  className="w-20"
                  aria-label="Time to extract in seconds"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel info={EXTRACT_MASTERY_INFO}>Mastery</FieldLabel>
                <Select
                  value={extract.mastery ?? NO_EXTRACT_MASTERY}
                  onValueChange={(value) =>
                    patchExtract({ mastery: MASTERIES.find((mastery) => mastery === value) })
                  }
                  options={EXTRACT_MASTERY_OPTIONS}
                  ariaLabel="Extract mastery"
                />
              </label>

              {extract.mastery ? (
                <label className="flex flex-col gap-1 text-xs">
                  <FieldLabel info="Experience in the mastery paid for each finished use, whatever its time. A use that is broken off pays nothing. 0 pays nothing.">
                    Experience
                  </FieldLabel>
                  <NumberInput
                    min={0}
                    max={MAX_EXTRACT_XP}
                    step={1}
                    value={extract.xp ?? 0}
                    onChange={(xp) => patchExtract({ xp })}
                    className="w-20"
                    aria-label="Experience per extract"
                  />
                </label>
              ) : null}
            </div>

            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={extract.tileId ? [extract.tileId] : []}
              onChange={(ids) => patchExtract({ tileId: ids[0] ?? "" })}
              label="Depleted tile"
              info="To regrow it, give the depleted tile a decay back to this one, or leave this blank and give this tile a respawn."
              emptyHint="None — the placement is removed."
              single
            />

            <div className="flex flex-col gap-2 border-t-2 border-border pt-3">
              <FieldLabel info="Every slot rolls on its own chance, every use. “One to three berries” is three berry slots at descending chances. An empty roll still spends a use.">
                Yield slots
              </FieldLabel>

              {extract.slots.map((slot, index) => (
                <div
                  key={index}
                  className="flex flex-col gap-2 border-2 border-border bg-paper p-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <FieldLabel>Slot {index + 1}</FieldLabel>
                    <Button variant="ghost" size="sm" onClick={() => removeSlot(index)}>
                      Remove
                    </Button>
                  </div>

                  <label className="flex flex-col gap-1 text-xs">
                    <FieldLabel>Chance (%)</FieldLabel>
                    <NumberInput
                      min={MIN_EXTRACT_CHANCE}
                      max={MAX_EXTRACT_CHANCE}
                      step={1}
                      value={slot.chance}
                      onChange={(chance) => patchSlot(index, { chance })}
                      className="w-20"
                    />
                  </label>

                  <TileIdMultiSelect
                    tiles={giveable}
                    tilesets={tilesets}
                    selectedIds={slot.tileId ? [slot.tileId] : []}
                    onChange={(ids) => patchSlot(index, { tileId: ids[0] ?? "" })}
                    label="Item"
                    emptyHint="None — the slot is dropped on save."
                    single
                  />
                </div>
              ))}

              {extract.slots.length < MAX_EXTRACT_SLOTS ? (
                <Button variant="secondary" size="sm" onClick={addSlot}>
                  Add slot
                </Button>
              ) : (
                <span className="text-[11px] leading-snug text-muted">
                  Up to {MAX_EXTRACT_SLOTS} slots — the bag must hold every one at once.
                </span>
              )}
            </div>

            <p className="text-[11px] leading-snug text-muted">
              The effect a finished use plays is set on the Effects tab.
            </p>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(teleport)}
          onToggle={(on) => setTeleport(on ? { ...DEFAULT_TELEPORT } : undefined)}
          label="Teleport"
          info="Moves whoever triggers it. Repeatable, nothing spent. Refused when the traveller would not fit at the far end."
        />

        {teleport ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info={TRIGGER_INFO}>Trigger</FieldLabel>
                <Segmented<ActivationTrigger>
                  value={teleport.trigger}
                  onChange={(trigger) => patchTeleport({ trigger })}
                  options={TRIGGER_OPTIONS}
                  size="sm"
                  ariaLabel="Teleport trigger"
                />
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Relative: an offset authored here, the same for every placement — a ladder. Absolute: a cell set on each placement in the map editor — a portal.">
                  Destination
                </FieldLabel>
                <Segmented<TeleportDestinationKind>
                  value={teleport.destination.kind}
                  onChange={setDestinationKind}
                  options={DESTINATION_OPTIONS}
                  size="sm"
                  ariaLabel="Teleport destination kind"
                />
              </div>
            </div>

            {teleport.destination.kind === "relative" ? (
              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Cells from wherever this tile is placed. A ladder up is z +1.">
                  Offset
                </FieldLabel>
                <div className="flex gap-2">
                  {DELTA_AXES.map((axis) => (
                    <label key={axis} className="flex flex-col gap-1">
                      <span className="uppercase text-muted">{axis}</span>
                      <NumberInput
                        step={1}
                        value={delta[axis]}
                        onChange={(value) => patchDelta(axis, value)}
                        className="w-20"
                      />
                    </label>
                  ))}
                </div>
              </div>
            ) : null}

            {teleport.trigger === "step" ? null : (
              <ActionLabelField
                value={teleport.actionName}
                fallback="Enter"
                onChange={(actionName) => patchTeleport({ actionName })}
              />
            )}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(addStatus)}
          onToggle={(on) => setAddStatus(on ? { ...DEFAULT_ADD_STATUS } : undefined)}
          label="Apply status"
          info="Puts a status on whoever triggers it. Only a battler takes one. Repeatable. The duration is the status's own, from the Statuses page."
        />

        {addStatus ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info={TRIGGER_INFO}>Trigger</FieldLabel>
                <Segmented<ActivationTrigger>
                  value={addStatus.trigger}
                  onChange={(trigger) => patchAddStatus({ trigger })}
                  options={TRIGGER_OPTIONS}
                  size="sm"
                  ariaLabel="Status trigger"
                />
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Until one is picked the tile grants nothing and offers no row.">
                  Status
                </FieldLabel>
                {statusOptions.length === 0 ? (
                  <span className="text-[11px] leading-snug text-muted">
                    None authored — see the Statuses page.
                  </span>
                ) : (
                  <Select
                    ariaLabel="Status"
                    value={addStatus.statusId || null}
                    onValueChange={(id) => id && patchAddStatus({ statusId: id })}
                    options={statusOptions}
                  />
                )}
              </div>
            </div>

            {addStatus.trigger === "step" ? null : (
              <ActionLabelField
                value={addStatus.actionName}
                fallback="Touch"
                onChange={(actionName) => patchAddStatus({ actionName })}
              />
            )}

            <SwitchField
              checked={addStatus.ground === true}
              onCheckedChange={(ground) => patchAddStatus({ ground })}
              label="Also the ground"
              info="Puts the same status on the tiles in this cell that suffer it — a flame burning the grass under it. Once on contact, then every second while this tile stays. Only tiles whose Endure lists this status take it. Works whatever the trigger is."
            />

            {addStatus.trigger === "step" ? (
              <>
                <SwitchField
                  checked={addStatus.hidden === true}
                  onCheckedChange={(hidden) => patchAddStatus({ hidden: hidden || undefined })}
                  label="Hidden"
                  info="Creatures and route-finding walk onto it as if it were harmless, however bad the status is. A trap."
                />
                <TileIdMultiSelect
                  tiles={tiles.filter((t) => t.id !== draft.id)}
                  tilesets={tilesets}
                  selectedIds={addStatus.becomes ? [addStatus.becomes] : []}
                  onChange={(ids) => patchAddStatus({ becomes: ids[0] || undefined })}
                  label="Becomes"
                  emptyHint="Stays as it is."
                  single
                />
                <label className="flex flex-col gap-1 text-xs">
                  <FieldLabel info="Once it has put its status on somebody, the chance out of 100 that it is removed instead of becoming the tile above. With neither set it stays and gives the status again every second.">
                    Break %
                  </FieldLabel>
                  <NumberInput
                    min={0}
                    max={MAX_BREAK_PERCENT}
                    step={1}
                    value={addStatus.breakPercent ?? 0}
                    onChange={(breakPercent) =>
                      patchAddStatus({ breakPercent: breakPercent || undefined })
                    }
                    className="w-20"
                  />
                </label>
              </>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(removeStatus)}
          onToggle={(on) => setRemoveStatus(on ? { ...DEFAULT_REMOVE_STATUS } : undefined)}
          label="Remove status"
          info="Takes a status off whoever triggers it — water putting out a burn. On Step, it is taken on arrival and again every second while they stand here. Only a battler has statuses. Repeatable."
        />

        {removeStatus ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-wrap items-start gap-4">
              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info={TRIGGER_INFO}>Trigger</FieldLabel>
                <Segmented<ActivationTrigger>
                  value={removeStatus.trigger}
                  onChange={(trigger) => patchRemoveStatus({ trigger })}
                  options={TRIGGER_OPTIONS}
                  size="sm"
                  ariaLabel="Remove status trigger"
                />
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info="Until one is picked the tile removes nothing and offers no row.">
                  Status
                </FieldLabel>
                {statusOptions.length === 0 ? (
                  <span className="text-[11px] leading-snug text-muted">
                    None authored — see the Statuses page.
                  </span>
                ) : (
                  <Select
                    ariaLabel="Status to remove"
                    value={removeStatus.statusId || null}
                    onValueChange={(id) => id && patchRemoveStatus({ statusId: id })}
                    options={statusOptions}
                  />
                )}
              </div>
            </div>

            {removeStatus.trigger === "step" ? null : (
              <ActionLabelField
                value={removeStatus.actionName}
                fallback="Touch"
                onChange={(actionName) => patchRemoveStatus({ actionName })}
              />
            )}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(setSpawn)}
          onToggle={(on) => setSetSpawn(on ? { ...DEFAULT_SET_SPAWN } : undefined)}
          label="Set respawn"
          info="Whoever triggers it comes back to this placement's cell after they die, instead of to the world's spawn. Kept per character, across deaths, until they mark another or the placement is gone. Players only. The point they are anchored to glows brighter for them, and its row reads 'You respawn here'."
        />

        {setSpawn ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info={TRIGGER_INFO}>Trigger</FieldLabel>
              <Segmented<ActivationTrigger>
                value={setSpawn.trigger}
                onChange={(trigger) => patchSetSpawn({ trigger })}
                options={TRIGGER_OPTIONS}
                size="sm"
                ariaLabel="Respawn trigger"
              />
            </div>

            {setSpawn.trigger === "step" ? null : (
              <ActionLabelField
                value={setSpawn.actionName}
                fallback="Mark"
                onChange={(actionName) => patchSetSpawn({ actionName })}
              />
            )}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(decay)}
          onToggle={(on) => setDecay(on ? { ...DEFAULT_DECAY } : undefined)}
          label="Decay"
          info="After its lifetime the placement becomes the target tile, or is removed. Chain by giving the target a decay of its own (blood → stain → nothing). Refused when the target would not fit under what is stacked on it; a placement somebody is driving is left alone. Runs in simulated time and keeps the world ticking — keep it short."
        />

        {decay ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="Drawn once per placement, when it appears. Equal ends for an exact lifetime.">
                Lifetime (s)
              </FieldLabel>
              <span className="flex items-center gap-2">
                <NumberInput
                  min={1}
                  max={MAX_DECAY_SECONDS}
                  step={1}
                  value={decay.fromMs / MS_PER_SECOND}
                  onChange={(seconds) => patchDecayBound("fromMs", seconds)}
                  className="w-20"
                  aria-label="Shortest lifetime in seconds"
                />
                <span className="text-muted">to</span>
                <NumberInput
                  min={1}
                  max={MAX_DECAY_SECONDS}
                  step={1}
                  value={decay.toMs / MS_PER_SECOND}
                  onChange={(seconds) => patchDecayBound("toMs", seconds)}
                  className="w-20"
                  aria-label="Longest lifetime in seconds"
                />
              </span>
            </div>

            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={decay.tileId ? [decay.tileId] : []}
              onChange={(ids) => patchDecay({ tileId: ids[0] ?? "" })}
              label="Becomes"
              emptyHint="None — the placement is removed."
              single
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(shed)}
          onToggle={(on) => setShed(on ? { ...DEFAULT_SHED } : undefined)}
          label="Drops"
          info="Every so often, puts the item on a free floor cell beside the placement, falling from it — an apple tree dropping apples. Stops while the limit already lies in the eight cells around, and tries again after the next wait. Runs in simulated time, and only while the world is awake."
        />

        {shed ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={shed.tileId ? [shed.tileId] : []}
              onChange={(ids) => setShed({ ...shed, tileId: ids[0] ?? "" })}
              label="Item"
              emptyHint="Choose the item it drops."
              single
            />
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="Drawn again after every drop. Equal ends for an exact wait.">
                Every (s)
              </FieldLabel>
              <span className="flex items-center gap-2">
                <NumberInput
                  min={1}
                  max={MAX_DECAY_SECONDS}
                  step={1}
                  value={shed.fromMs / MS_PER_SECOND}
                  onChange={(seconds) => patchShedBound("fromMs", seconds)}
                  className="w-20"
                  aria-label="Shortest wait between drops in seconds"
                />
                <span className="text-muted">to</span>
                <NumberInput
                  min={1}
                  max={MAX_DECAY_SECONDS}
                  step={1}
                  value={shed.toMs / MS_PER_SECOND}
                  onChange={(seconds) => patchShedBound("toMs", seconds)}
                  className="w-20"
                  aria-label="Longest wait between drops in seconds"
                />
              </span>
            </div>
            <div className="flex flex-col gap-1 text-xs">
              <FieldLabel info="Counted across the eight cells around, piles by their size.">
                Limit
              </FieldLabel>
              <NumberInput
                min={1}
                max={MAX_SHED}
                step={1}
                value={shed.max}
                onChange={(max) =>
                  setShed({ ...shed, max: Math.min(MAX_SHED, Math.max(1, Math.round(max))) })
                }
                className="w-20"
                aria-label="Most items lying around at once"
              />
            </div>
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(weather)}
          onToggle={(on) => setWeather(on ? [{ ...DEFAULT_WEATHER_REACTION }] : [])}
          label="Weather"
          info="While this weather is on the placement's cell, it becomes the target tile after the wait, or is removed. Rain is on a cell with nothing overhead, inside an area rain reaches; fog is on every cell its area reaches from ground level up; clear is neither, so a tile under a roof is in clear weather while it rains. The wait starts over when the weather on the cell changes. To bring a tile back, give the target a reaction to clear weather."
        />

        {weather ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            {weather.map((reaction, index) => (
              <div
                key={reaction.in}
                className="flex flex-col gap-3 border-2 border-border bg-paper p-2"
              >
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="flex flex-col gap-1 text-xs">
                    <FieldLabel>In</FieldLabel>
                    <Segmented<WeatherKind>
                      value={reaction.in}
                      onChange={(kind) => patchWeather(index, { in: kind })}
                      options={WEATHER_KINDS.filter(
                        (kind) => kind === reaction.in || unusedWeather.includes(kind),
                      ).map((kind) => ({ value: kind, label: WEATHER_LABELS[kind] }))}
                      size="sm"
                      ariaLabel="Weather"
                    />
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setWeather(weather.filter((_, i) => i !== index))}
                  >
                    Remove
                  </Button>
                </div>

                <div className="flex flex-col gap-1 text-xs">
                  <FieldLabel info="Drawn each time this weather comes onto the cell. Equal ends for an exact wait.">
                    After (s)
                  </FieldLabel>
                  <span className="flex items-center gap-2">
                    <NumberInput
                      min={1}
                      max={MAX_DECAY_SECONDS}
                      step={1}
                      value={reaction.fromMs / MS_PER_SECOND}
                      onChange={(seconds) => patchWeatherBound(index, "fromMs", seconds)}
                      className="w-20"
                      aria-label="Shortest wait in seconds"
                    />
                    <span className="text-muted">to</span>
                    <NumberInput
                      min={1}
                      max={MAX_DECAY_SECONDS}
                      step={1}
                      value={reaction.toMs / MS_PER_SECOND}
                      onChange={(seconds) => patchWeatherBound(index, "toMs", seconds)}
                      className="w-20"
                      aria-label="Longest wait in seconds"
                    />
                  </span>
                </div>

                <TileIdMultiSelect
                  tiles={others}
                  tilesets={tilesets}
                  selectedIds={reaction.tileId ? [reaction.tileId] : []}
                  onChange={(ids) => patchWeather(index, { tileId: ids[0] ?? "" })}
                  label="Becomes"
                  emptyHint="None — the placement is removed."
                  single
                />
              </div>
            ))}

            {unusedWeather.length > 0 ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  setWeather([...weather, { ...DEFAULT_WEATHER_REACTION, in: unusedWeather[0]! }])
                }
              >
                Add reaction
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(plate)}
          onToggle={(on) => setPlate(on ? { ...DEFAULT_PRESSURE_PLATE } : undefined)}
          label="Pressure plate"
          info={`Swaps to the target tile whenever the load on its own cell matches. Load is in height units — a stool is 1, a half crate 2, a full level ${HEIGHT_PER_LEVEL}; flat and intangible tiles weigh nothing. Put a plate on both tiles to follow the load (≥ 1 → pressed, ≤ 0 → unpressed); without one on the pressed tile it stays down.`}
        />

        {plate ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel>Swap when load is</FieldLabel>
                <Segmented<PlateComparison>
                  value={plate.type}
                  onChange={(type) => patchPlate({ type })}
                  options={COMPARISON_OPTIONS}
                  size="sm"
                  ariaLabel="Comparison"
                />
              </div>

              <label className="flex flex-col gap-1 text-xs">
                <FieldLabel>Load</FieldLabel>
                <NumberInput
                  min={0}
                  max={MAX_PLATE_HEIGHT}
                  step={1}
                  value={plate.height}
                  onChange={(height) => patchPlate({ height })}
                  className="w-16"
                />
              </label>
            </div>

            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={plate.tileId ? [plate.tileId] : []}
              onChange={(ids) => patchPlate({ tileId: ids[0] ?? "" })}
              label="Target tile"
              emptyHint="None."
              single
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(emit)}
          onToggle={(on) => setEmit(on ? { ...DEFAULT_EMIT } : undefined)}
          label="Emit"
          info="Drives the placement's signal channel while this tile sits there. The tile is the state, so author both halves — lit torch emits on, unlit emits off — and let a switch or plate move between them. The channel is set per placement in the map editor."
        />

        {emit ? (
          <div className="flex flex-col items-start gap-1 border-t-2 border-border pt-3 text-xs">
            <FieldLabel>Signal</FieldLabel>
            <Segmented<SignalValue>
              value={emit.value}
              onChange={(value) => setEmit({ value })}
              options={[
                { value: "on", label: "On" },
                { value: "off", label: "Off" },
              ]}
              size="sm"
              ariaLabel="Signal value"
            />
          </div>
        ) : null}
      </section>

      <section className="flex flex-col gap-3 border-2 border-border bg-panel p-3">
        <SectionSwitch
          on={Boolean(receive)}
          onToggle={(on) => setReceive(on ? { ...DEFAULT_RECEIVE } : undefined)}
          label="Receive"
          info="Swaps to the target tile while its channel reads the chosen value. Pair it like a plate: on → open on the closed door, off → closed on the open one, or it opens once and stays open."
        />

        {receive ? (
          <div className="flex flex-col gap-3 border-t-2 border-border pt-3">
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col items-start gap-1 text-xs">
                <FieldLabel>When signal is</FieldLabel>
                <Segmented<SignalValue>
                  value={receive.when}
                  onChange={(when) => patchReceive({ when })}
                  options={[
                    { value: "on", label: "On" },
                    { value: "off", label: "Off" },
                  ]}
                  size="sm"
                  ariaLabel="Channel reading"
                />
              </div>

              <div className="flex flex-col gap-1 text-xs">
                <FieldLabel info="With several emitters on the placement's channels: any reads on as soon as one is on; all waits for every one. No emitters reads off.">
                  Combine
                </FieldLabel>
                <Segmented<SignalMode>
                  value={receive.mode}
                  onChange={(mode) => patchReceive({ mode })}
                  options={[
                    { value: "any", label: "Any" },
                    { value: "all", label: "All" },
                  ]}
                  size="sm"
                  ariaLabel="Emitter aggregation"
                />
              </div>
            </div>

            <TileIdMultiSelect
              tiles={others}
              tilesets={tilesets}
              selectedIds={receive.tileId ? [receive.tileId] : []}
              onChange={(ids) => patchReceive({ tileId: ids[0] ?? "" })}
              label="Target tile"
              emptyHint="None."
              single
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
