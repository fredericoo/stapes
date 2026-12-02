import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  APPROACH_NOTE,
  beltSpell,
  CAST_REFUSAL_NOTES,
  CAST_SQUARES,
  type CastSlot,
  COOLDOWN_STEP_MS,
  type SpellButton,
  spellPress,
} from "../game/casting";
import type { Equipment } from "../game/equipment";
import { castKeyLabel } from "../game/heldDirections";
import { itemCard } from "../game/itemCard";
import { slotKey, type SlotRef } from "../game/itemMoves";
import type { ItemInstance } from "../lib/itemInstance";
import type { RuneSlot } from "../lib/kit";
import type { MasteryXp } from "../lib/mastery";
import type { StatusDef } from "../lib/status";
import type { TileDef, TilesetDef } from "../lib/types";
import { useCoarsePointer } from "../lib/useMediaQuery";
import { Tooltip } from "../ui/Tooltip";
import { ItemCard } from "./ItemCard";
import { KeyHint } from "./KeyHint";
import { useTap } from "./useTap";
import { SpritePreview, TilePreview } from "./TilePreview";
import type { ItemDrag } from "./useItemDrag";

const MS_PER_SECOND = 1000;

const SPRITE_SHARE = 0.6;

const FRONT = "s" as const;

const RING_BOX = 100;

const RING_RADIUS = 44;

const RING_WIDTH = 8;

const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

function arcOffset(share: number): number {
  return RING_LENGTH * (1 - share);
}

export type SpellAppearance = "ready" | "cooling" | "unavailable" | "casting";

export function spellAppearance({
  castability,
  approach,
}: Pick<SpellButton, "castability" | "approach">): SpellAppearance {
  if (castability.ok || approach) return "ready";
  if (castability.reason === "cooling") return "cooling";
  if (castability.reason === "noTarget") return "ready";
  if (castability.reason === "underway") return "casting";
  return "unavailable";
}

export function cooldownShare(remainingMs: number, totalMs: number): number {
  if (totalMs <= 0) return 0;
  return Math.min(1, Math.max(0, remainingMs / totalMs));
}

export function castTimeNote(castTimeMs: number): string {
  if (castTimeMs <= 0) return "";
  const seconds = Math.round(castTimeMs / (MS_PER_SECOND / 10)) / 10;
  return `${seconds}s to cast`;
}

export type RuneBeltLayout = "sidebar" | "touch";

/** The most a socket grows to; in a narrower column every socket shrinks alike so all of them fit. */
const SOCKET_PX: Record<RuneBeltLayout, number> = { sidebar: 44, touch: 48 };

const SOCKET_GAP = "6%";

const DRAG_SLOP_PX = 6;

const FLARE_MS = 900;

const OPEN_NOTE = "Drag runes on or off the belt";

export function RuneBelt({
  equipment,
  spells,
  open,
  drag,
  onCast,
  onStopCast,
  tilesById,
  tilesets,
  masteryXp,
  statusDefs,
  layout = "sidebar",
  className = "",
}: {
  equipment: Equipment;
  spells: SpellButton[];
  /** Standing at a rune forge: the sockets glow and take drags. */
  open: boolean;
  drag: ItemDrag;
  onCast: (slot: CastSlot) => void;
  onStopCast: () => void;
  tilesById: Record<string, TileDef>;
  tilesets: TilesetDef[];
  masteryXp: MasteryXp;
  statusDefs: Record<string, StatusDef>;
  layout?: RuneBeltLayout;
  className?: string;
}) {
  const natural = spells.filter((spell) => spell.slot.from === "natural");
  return (
    <div className={["flex w-full shrink-0 flex-col items-center gap-2 pb-2", className].join(" ")}>
      <div
        role="list"
        aria-label={open ? `Rune belt. ${OPEN_NOTE}` : "Rune belt"}
        data-open={open ? "" : undefined}
        className="rune-belt-row relative flex w-full items-center justify-center"
        style={{ gap: SOCKET_GAP }}
      >
        <div aria-hidden="true" className="rune-belt" />
        {CAST_SQUARES.map((square, index) => (
          <RuneSocket
            key={square}
            square={square}
            index={index}
            instance={equipment[square]}
            spell={beltSpell(spells, index)}
            open={open}
            drag={drag}
            onCast={onCast}
            onStopCast={onStopCast}
            tilesById={tilesById}
            tilesets={tilesets}
            masteryXp={masteryXp}
            statusDefs={statusDefs}
            sizePx={SOCKET_PX[layout]}
          />
        ))}
        {natural.map((spell) => (
          <NaturalSocket
            key={spell.key}
            spell={spell}
            onCast={onCast}
            onStopCast={onStopCast}
            tilesets={tilesets}
            sizePx={SOCKET_PX[layout]}
          />
        ))}
      </div>
      {open ? (
        <p aria-hidden="true" className="text-2xs leading-none text-label">
          {OPEN_NOTE}
        </p>
      ) : null}
    </div>
  );
}

function stateNote(spell: SpellButton, key: string): string {
  const verdict = spell.castability;
  const refusal = verdict.ok
    ? key
      ? `ready, key ${key}`
      : "ready"
    : spell.approach
      ? APPROACH_NOTE
      : CAST_REFUSAL_NOTES[verdict.reason];
  const cast = castTimeNote(spell.castTimeMs);
  return cast ? `${refusal}, ${cast}` : refusal;
}

/**
 * Opens a socket's tooltip the moment a mouse is over it or it has focus,
 * bypassing the provider's hover delay. A touch never opens it, because a
 * tap on a socket casts.
 */
function usePointedAt() {
  const coarse = useCoarsePointer();
  const [pointedAt, setPointedAt] = useState(false);
  const handlers = {
    onPointerEnter: () => setPointedAt(true),
    onPointerLeave: () => setPointedAt(false),
    onFocus: () => setPointedAt(true),
    onBlur: () => setPointedAt(false),
  };
  return { pointedAt: pointedAt && !coarse, handlers };
}

/** True for `FLARE_MS` after `cooldownMs` reaches zero from above it. */
function useReadyFlare(cooldownMs: number): boolean {
  const was = useRef(cooldownMs);
  const [flaring, setFlaring] = useState(false);
  useEffect(() => {
    const cooled = was.current > 0 && cooldownMs === 0;
    was.current = cooldownMs;
    if (!cooled) return;
    setFlaring(true);
    const timer = setTimeout(() => setFlaring(false), FLARE_MS);
    return () => clearTimeout(timer);
  }, [cooldownMs]);
  return flaring;
}

function RuneSocket({
  square,
  index,
  instance,
  spell,
  open,
  drag,
  onCast,
  onStopCast,
  tilesById,
  tilesets,
  masteryXp,
  statusDefs,
  sizePx,
}: {
  square: RuneSlot;
  index: number;
  instance: ItemInstance | null;
  spell: SpellButton | null;
  open: boolean;
  drag: ItemDrag;
  onCast: (slot: CastSlot) => void;
  onStopCast: () => void;
  tilesById: Record<string, TileDef>;
  tilesets: TilesetDef[];
  masteryXp: MasteryXp;
  statusDefs: Record<string, StatusDef>;
  sizePx: number;
}) {
  const slot: SlotRef = { kind: square };
  const key = slotKey(slot);
  const { register, startDrag } = drag;
  const attach = (el: HTMLElement | null) => register(key, slot, el);
  const down = useRef<{ x: number; y: number } | null>(null);

  const press = spell ? spellPress(spell) : null;
  const tap = useTap(() => {
    if (press === "stop") onStopCast();
    else if (press && spell) onCast(spell.slot);
  });
  const flaring = useReadyFlare(spell?.cooldownMs ?? 0);

  const tile = instance ? tilesById[instance.tileId] : undefined;
  const keyLabel = castKeyLabel(index);
  const name = spell?.name ?? tile?.name ?? "";
  const appearance = spell ? spellAppearance(spell) : "empty";
  const held = drag.held;
  const isSource = held != null && slotKey(held.from) === key;
  const landing = drag.over === key;
  const state = spell
    ? stateNote(spell, keyLabel)
    : open
      ? "empty, drag a rune here"
      : "empty, fill it at a rune forge";
  const label = name ? `${name}: ${state}` : `Rune ${index + 1}: ${state}`;
  const { pointedAt, handlers } = usePointedAt();
  const card = useMemo(
    () => (tile ? itemCard(tile, instance, masteryXp, statusDefs) : null),
    [tile, instance, masteryXp, statusDefs],
  );

  return (
    <Tooltip
      content={card && tile ? <ItemCard card={card} tile={tile} tilesets={tilesets} /> : null}
      side="top"
      open={card != null && pointedAt && held == null}
      className="pointer-events-none"
    >
      <button
        ref={attach}
        {...handlers}
        type="button"
        role="listitem"
        aria-label={label}
        aria-disabled={press === null && !open}
        data-state={appearance}
        data-flare={flaring ? "" : undefined}
        data-landing={landing ? "" : undefined}
        data-source={isSource ? "" : undefined}
        onPointerDown={(event) => {
          down.current = { x: event.clientX, y: event.clientY };
          tap.onPointerDown(event);
          if (open && instance) startDrag(event, slot, instance);
        }}
        onPointerUp={tap.onPointerUp}
        onPointerCancel={tap.onPointerCancel}
        onClick={(event) => {
          const from = down.current;
          down.current = null;
          if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_SLOP_PX) {
            return;
          }
          tap.onClick(event);
        }}
        className="rune-socket relative flex aspect-square min-w-0 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ flex: `0 1 ${sizePx}px`, touchAction: "none" }}
      >
        {tile ? (
          <span className="rune-socket__rune">
            <TilePreview
              tile={tile}
              tilesets={tilesets}
              size={Math.round(sizePx * SPRITE_SHARE)}
              direction={FRONT}
              still
              chrome={false}
              background={null}
            />
          </span>
        ) : null}

        {keyLabel ? (
          <KeyHint
            label={keyLabel}
            className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2"
          />
        ) : null}

        {appearance === "casting" ? <CastingMark /> : null}

        {spell && spell.cooldownMs > 0 ? (
          <CooldownRing remainingMs={spell.cooldownMs} totalMs={spell.cooldownTotalMs} />
        ) : null}
      </button>
    </Tooltip>
  );
}

/** A spell the body knows by nature rather than from a rune; it has no belt square and no key. */
function NaturalSocket({
  spell,
  onCast,
  onStopCast,
  tilesets,
  sizePx,
}: {
  spell: SpellButton;
  onCast: (slot: CastSlot) => void;
  onStopCast: () => void;
  tilesets: TilesetDef[];
  sizePx: number;
}) {
  const press = spellPress(spell);
  const tap = useTap(() => {
    if (press === "stop") onStopCast();
    else if (press) onCast(spell.slot);
  });
  const flaring = useReadyFlare(spell.cooldownMs);
  const appearance = spellAppearance(spell);
  const state = stateNote(spell, "");
  const { pointedAt, handlers } = usePointedAt();
  return (
    <Tooltip content={`${spell.name} — ${state}`} open={pointedAt}>
      <button
        {...handlers}
        type="button"
        role="listitem"
        aria-label={`${spell.name}: ${state}`}
        aria-disabled={press === null}
        data-state={appearance}
        data-flare={flaring ? "" : undefined}
        {...tap}
        className="rune-socket relative flex aspect-square min-w-0 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        style={{ flex: `0 1 ${sizePx}px` }}
      >
        {spell.icon ? (
          <span className="rune-socket__rune">
            <SpritePreview
              sprite={spell.icon}
              tilesets={tilesets}
              size={Math.round(sizePx * SPRITE_SHARE)}
            />
          </span>
        ) : null}
        {appearance === "casting" ? <CastingMark /> : null}
        {spell.cooldownMs > 0 ? (
          <CooldownRing remainingMs={spell.cooldownMs} totalMs={spell.cooldownTotalMs} />
        ) : null}
      </button>
    </Tooltip>
  );
}

function CastingMark() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="pointer-events-none absolute left-1/2 top-1/2 h-[36%] w-[36%] -translate-x-1/2 -translate-y-1/2"
    >
      <path
        d="M5 5 L19 19 M19 5 L5 19"
        className="stroke-ink"
        strokeWidth={7}
        strokeLinecap="square"
      />
      <path
        d="M5 5 L19 19 M19 5 L5 19"
        className="stroke-paper"
        strokeWidth={3.5}
        strokeLinecap="square"
      />
    </svg>
  );
}

function CooldownRing({ remainingMs, totalMs }: { remainingMs: number; totalMs: number }) {
  const arcRef = useRef<SVGCircleElement>(null);
  const animationRef = useRef<Animation | null>(null);

  /**
   * Layout rather than passive, so the new animation is in place before the
   * browser paints a frame of the arc sitting at the previous cooldown's
   * figure.
   */
  useLayoutEffect(() => {
    const arc = arcRef.current;
    if (!arc) return;
    const fromOffset = getComputedStyle(arc).strokeDashoffset;
    animationRef.current?.cancel();
    const toOffset = arcOffset(cooldownShare(remainingMs - COOLDOWN_STEP_MS, totalMs));
    animationRef.current = arc.animate(
      [{ strokeDashoffset: fromOffset }, { strokeDashoffset: `${toOffset}` }],
      { duration: COOLDOWN_STEP_MS, easing: "linear", fill: "forwards" },
    );
  }, [remainingMs, totalMs]);

  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${RING_BOX} ${RING_BOX}`}
      className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
    >
      <circle
        cx={RING_BOX / 2}
        cy={RING_BOX / 2}
        r={RING_RADIUS}
        fill="none"
        strokeWidth={RING_WIDTH}
        className="stroke-black/45"
      />
      <circle
        ref={arcRef}
        cx={RING_BOX / 2}
        cy={RING_BOX / 2}
        r={RING_RADIUS}
        fill="none"
        strokeWidth={RING_WIDTH}
        className="stroke-[#d9dce0]"
        strokeDasharray={RING_LENGTH}
        strokeDashoffset={arcOffset(cooldownShare(remainingMs, totalMs))}
      />
    </svg>
  );
}
