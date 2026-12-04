import { resolveContainer } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import { type Kit, type KitEntry, MAX_KIT_CHANCE } from "../lib/kit";
import type { TileDef } from "../lib/types";
import { emptyEquipment, type Equipment, EQUIPMENT_SLOTS, handHasRoomFor } from "./equipment";
import { slotAccepts } from "./itemMoves";

type Outcome = { equipment: Equipment; carried: ReadonlySet<string>; p: number };

/**
 * The chance that a body rolled from `kit` carries at least one of each item,
 * worked out exactly the way `equipmentFromKit` rolls it: entries are drawn in
 * order and the first one won claims its slot, so a later entry for the same
 * slot only lands when every one before it missed or did not fit. A bag's
 * contents count only when the bag itself lands, and only as many as it holds.
 */
export function kitOdds(kit: Kit, tilesById: Record<string, TileDef>): Map<string, number> {
  let outcomes: Outcome[] = [{ equipment: emptyEquipment(), carried: new Set(), p: 1 }];
  for (const entry of kit) outcomes = merged(outcomes.flatMap((at) => step(at, entry, tilesById)));

  const odds = new Map<string, number>();
  for (const outcome of outcomes) {
    for (const tileId of outcome.carried) odds.set(tileId, (odds.get(tileId) ?? 0) + outcome.p);
  }
  return odds;
}

function chanceOf(percent: number): number {
  return Math.min(1, Math.max(0, percent / MAX_KIT_CHANCE));
}

function step(at: Outcome, entry: KitEntry, tilesById: Record<string, TileDef>): Outcome[] {
  const win = chanceOf(entry.chance);
  const missed = win < 1 ? [{ ...at, p: at.p * (1 - win) }] : [];
  if (win === 0) return missed;
  const def = tilesById[entry.tileId];
  const instance: ItemInstance = { id: entry.tileId, tileId: entry.tileId };
  const slot = entry.slot;
  const fits =
    def !== undefined &&
    at.equipment[slot] === null &&
    slotAccepts(slot, instance, tilesById) &&
    ((slot !== "weapon" && slot !== "offhand") ||
      handHasRoomFor(at.equipment, tilesById, slot, def));
  if (!fits) return [...missed, { ...at, p: at.p * win }];
  const equipment = { ...at.equipment, [slot]: instance };
  return [
    ...missed,
    ...contentsOf(entry, def, tilesById).map((inside) => ({
      equipment,
      carried: new Set([...at.carried, entry.tileId, ...inside.items]),
      p: at.p * win * inside.p,
    })),
  ];
}

/** Every way a bag's contents can come out, with its chance: each is drawn on its own, and the first ones that fit go in until it is full. */
function contentsOf(
  entry: KitEntry,
  def: TileDef,
  tilesById: Record<string, TileDef>,
): { items: string[]; p: number }[] {
  const size = resolveContainer(def)?.size ?? 0;
  let ways = [{ items: [] as string[], p: 1 }];
  if (size === 0) return ways;
  for (const content of entry.contents ?? []) {
    const win = chanceOf(content.chance);
    const fits =
      tilesById[content.tileId] !== undefined &&
      slotAccepts("contents", { id: content.tileId, tileId: content.tileId }, tilesById);
    ways = ways.flatMap((way) => {
      if (!fits || way.items.length >= size || win === 0) return [way];
      const taken = { items: [...way.items, content.tileId], p: way.p * win };
      return win < 1 ? [{ ...way, p: way.p * (1 - win) }, taken] : [taken];
    });
  }
  return ways;
}

function keyOf(outcome: Outcome): string {
  const slots = EQUIPMENT_SLOTS.map((slot) => outcome.equipment[slot]?.tileId ?? "").join("|");
  return `${slots}#${[...outcome.carried].sort().join(",")}`;
}

/** Outcomes that hold the same items in the same slots are one outcome, which keeps the count small. */
function merged(outcomes: Outcome[]): Outcome[] {
  const byKey = new Map<string, Outcome>();
  for (const outcome of outcomes) {
    const key = keyOf(outcome);
    const held = byKey.get(key);
    if (held) byKey.set(key, { ...held, p: held.p + outcome.p });
    else byKey.set(key, outcome);
  }
  return [...byKey.values()];
}
