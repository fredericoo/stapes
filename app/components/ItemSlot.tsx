import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { stoneLocked, takesEffect, type Equipment } from "../game/equipment";
import { itemCard } from "../game/itemCard";
import { isBodySlot, slotKey, type SlotRef } from "../game/itemMoves";
import { itemUseFor } from "../game/itemUse";
import { overLimitFor } from "../game/statuses";
import { consumeVerb, equipVerb, resolveConsumable } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import { engravedName } from "../lib/engraving";
import { pileTally } from "../lib/piles";
import { masteriesFromXp, type MasteryXp } from "../lib/mastery";
import type { TileDef, TilesetDef } from "../lib/types";
import type { StatusDef } from "../lib/status";
import { DWELL_MS } from "../lib/useDwell";
import { useCoarsePointer } from "../lib/useMediaQuery";
import { Tooltip } from "../ui";
import { ItemCard } from "./ItemCard";
import type { PixelIcon } from "./pixelIcons";
import type { DropTarget, ItemDrag } from "./useItemDrag";
import { TilePreview } from "./TilePreview";

const FRONT = "s" as const;

const NO_STATUS_DEFS: Record<string, StatusDef> = {};

export const ITEM_SLOT_SIZE_PX = 44;

const SPRITE_SHARE = 32 / ITEM_SLOT_SIZE_PX;

const EMPTY_ICON_SHARE = 20 / ITEM_SLOT_SIZE_PX;

const LOCKED_NOTE = "Still cooling; it cannot be moved yet";

const IDLE_NOTE = "Doing nothing there";

const NO_HELD_STATUSES: readonly HeldStatus[] = [];

export type HeldStatus = { readonly defId: string; readonly remainingMs: number };

function pressHintFor(
  instance: ItemInstance | null,
  slot: SlotRef,
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  open: boolean | undefined,
  overLimit: string | null,
): string | null {
  if (!instance) return null;
  const use = itemUseFor(instance, slot, tilesById, equipment);
  if (!use) return null;
  if (use.type === "open") return open ? "Press to close it." : "Press to open it.";
  if (use.type === "consume") {
    const def = tilesById[instance.tileId];
    const consumable = def ? resolveConsumable(def) : null;
    const verb = consumable ? consumeVerb(consumable) : null;
    if (!verb) return null;
    if (overLimit === null) return `Press to ${verb.toLocaleLowerCase()} it.`;
    return `${overLimit[0]!.toLocaleUpperCase()}${overLimit.slice(1)} to ${verb.toLocaleLowerCase()} it.`;
  }
  if (use.to.kind === "contents") return "Press to put it away.";
  const def = tilesById[instance.tileId];
  return def ? `Press to ${equipVerb(def).toLocaleLowerCase()} it.` : null;
}

export type SlotAppearance =
  | "landing"
  | "candidate"
  | "source"
  | "open"
  | "locked"
  | "idle"
  | "filled"
  | "empty";

export function slotAppearance({
  isOver,
  wouldTake,
  isSource,
  isOpen,
  locked,
  idle,
  filled,
}: {
  isOver: boolean;
  wouldTake: boolean;
  isSource: boolean;
  isOpen: boolean;
  locked: boolean;
  idle: boolean;
  filled: boolean;
}): SlotAppearance {
  if (isOver) return "landing";
  if (wouldTake) return "candidate";
  if (isSource) return "source";
  if (isOpen) return "open";
  if (locked) return "locked";
  if (idle) return "idle";
  return filled ? "filled" : "empty";
}

const SLOT_APPEARANCE_CLASSES: Record<SlotAppearance, string> = {
  landing: "border-accent bg-accent/30",
  candidate: "border-accent/60 bg-accent/10",
  source: "opacity-50",
  open: "border-interact bg-interact/20",
  locked: "opacity-60",
  idle: "hover:border-paper/50",
  filled: "hover:border-paper/70",
  empty: "",
};

function slotLabelFor(instance: ItemInstance, tile: TileDef | null): string {
  const name = engravedName(tile?.name ?? instance.tileId, instance.engraved);
  if (instance.engraved) return name;
  return instance.inscription?.trim() || name;
}

export function ItemSlot({
  slot,
  instance,
  equipment,
  tilesById,
  tilesets,
  label,
  emptyHint,
  emptyIcon: EmptyIcon,
  open,
  drag,
  masteryXp = {},
  statusDefs = NO_STATUS_DEFS,
  statuses = NO_HELD_STATUSES,
  sizePx = ITEM_SLOT_SIZE_PX,
  spilledInto = null,
  target,
}: {
  slot: SlotRef;
  instance: ItemInstance | null;
  equipment: Equipment;
  spilledInto?: ItemInstance | null;
  tilesById: Record<string, TileDef>;
  tilesets: TilesetDef[];
  label: string;
  emptyHint?: string;
  emptyIcon?: PixelIcon;
  open?: boolean | undefined;
  drag: ItemDrag;
  masteryXp?: MasteryXp;
  statusDefs?: Record<string, StatusDef>;
  statuses?: readonly HeldStatus[];
  sizePx?: number;
  /** What a drop on this square resolves to; the square itself unless a panel narrows it. */
  target?: DropTarget;
}) {
  const tile = instance ? (tilesById[instance.tileId] ?? null) : null;
  const spilledTile = !instance && spilledInto ? (tilesById[spilledInto.tileId] ?? null) : null;
  const tally = instance ? pileTally(instance) : null;
  const name = instance
    ? [slotLabelFor(instance, tile), tally].filter(Boolean).join(" ")
    : spilledTile
      ? `both hands on the ${spilledTile.name}`
      : "empty";

  const key = slotKey(slot);
  const { register, startDrag, tap } = drag;
  const attach = useCallback(
    (el: HTMLElement | null) => register(key, target ?? slot, el),
    [key, register, target],
  );

  const coarse = useCoarsePointer();
  const [pointedAt, setPointedAt] = useState(false);
  const [dwelling, setDwelling] = useState(false);
  /**
   * The same fact as `dwelling`, readable now. A state updater does not run
   * when it is called — React defers it — so a handler that decided "was I
   * dwelling?" inside `setDwelling` would be deciding after the event it was
   * deciding about.
   */
  const dwellingRef = useRef(false);
  const dwellTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swallowClick = useRef(false);

  const endDwell = useCallback(() => {
    if (dwellTimer.current !== null) {
      clearTimeout(dwellTimer.current);
      dwellTimer.current = null;
    }
    if (!dwellingRef.current) return;
    dwellingRef.current = false;
    swallowClick.current = true;
    setDwelling(false);
  }, []);

  const dragging = drag.held != null;
  useEffect(() => {
    if (dragging) endDwell();
  }, [dragging, endDwell]);

  useEffect(() => endDwell, [endDwell]);
  const masteries = useMemo(() => masteriesFromXp(masteryXp), [masteryXp]);

  const asking = dwelling || (!coarse && pointedAt);
  const inspected = useMemo(() => {
    if (!asking || !tile) return null;
    const card = itemCard(tile, instance, masteryXp, statusDefs);
    return card ? { card, tile } : null;
  }, [asking, tile, instance, masteryXp, statusDefs]);

  const held = drag.held;
  const isSource = held != null && slotKey(held.from) === key;
  const wouldTake = drag.targets.has(key) && !isSource;
  const isOver = drag.over === key;
  const locked = stoneLocked(instance, tilesById);
  const idle =
    instance != null && isBodySlot(slot) && !takesEffect(slot.kind, instance, tilesById, masteries);
  const isOpen = instance ? open : undefined;
  const consumable = tile ? resolveConsumable(tile) : null;
  const overLimit = consumable ? overLimitFor(statuses, consumable.statuses, statusDefs) : null;
  const pressHint = pressHintFor(instance, slot, tilesById, equipment, isOpen, overLimit);
  const showTooltip = inspected != null && asking;

  const square = (
    <button
      type="button"
      ref={attach}
      onPointerDown={(event) => {
        if (instance) startDrag(event, slot, instance);
        if (coarse && instance) {
          dwellTimer.current = setTimeout(() => {
            dwellTimer.current = null;
            dwellingRef.current = true;
            setDwelling(true);
          }, DWELL_MS);
        }
      }}
      onPointerUp={endDwell}
      onPointerCancel={endDwell}
      onClick={() => {
        if (swallowClick.current) {
          swallowClick.current = false;
          return;
        }
        tap(slot, instance);
      }}
      onPointerEnter={() => setPointedAt(true)}
      onPointerLeave={() => {
        setPointedAt(false);
        endDwell();
      }}
      onFocus={() => setPointedAt(true)}
      onBlur={() => setPointedAt(false)}
      className={[
        "hud-well bevel-sunken relative flex shrink-0 items-center justify-center transition-colors",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        SLOT_APPEARANCE_CLASSES[
          slotAppearance({
            isOver,
            wouldTake,
            isSource,
            isOpen: isOpen === true,
            locked: locked || overLimit !== null,
            idle,
            filled: instance != null,
          })
        ],
      ].join(" ")}
      style={{
        width: sizePx,
        height: sizePx,
        /**
         * Without this a finger dragging off a slot scrolls the panel instead
         * of moving the item, and the pointermove events stop arriving
         * entirely.
         */
        touchAction: "none",
      }}
      title={asking ? undefined : instance ? name : emptyHint}
      aria-label={
        inspected
          ? `${label}: ${inspected.card.speech}`
          : [
              `${label}: ${name}`,
              idle && !locked ? IDLE_NOTE : null,
              locked ? LOCKED_NOTE : pressHint,
            ]
              .filter(Boolean)
              .join(". ")
      }
      aria-pressed={isOpen}
    >
      {tile ? (
        <TilePreview
          tile={tile}
          tilesets={tilesets}
          size={Math.round(sizePx * SPRITE_SHARE)}
          direction={FRONT}
          still
          chrome={false}
          background={null}
        />
      ) : spilledTile ? (
        <span aria-hidden className="opacity-30">
          <TilePreview
            tile={spilledTile}
            tilesets={tilesets}
            size={Math.round(sizePx * SPRITE_SHARE)}
            direction={FRONT}
            still
            chrome={false}
            background={null}
          />
        </span>
      ) : EmptyIcon ? (
        <EmptyIcon size={Math.round(sizePx * EMPTY_ICON_SHARE)} className="text-paper/25" />
      ) : null}
      {tally ? (
        <span
          aria-hidden
          className="pointer-events-none absolute right-0 bottom-0 px-0.5 text-2xs leading-none font-bold text-paper [text-shadow:1px_1px_0_var(--color-ink),-1px_1px_0_var(--color-ink),1px_-1px_0_var(--color-ink),-1px_-1px_0_var(--color-ink)]"
        >
          {tally}
        </span>
      ) : null}
    </button>
  );

  return (
    <Tooltip
      content={
        inspected ? (
          <ItemCard card={inspected.card} tile={inspected.tile} tilesets={tilesets} />
        ) : null
      }
      side="top"
      open={showTooltip}
      className="pointer-events-none"
    >
      {square}
    </Tooltip>
  );
}
