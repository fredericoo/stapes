import * as v from "valibot";
import { resolveDepot, type PlacedDepot } from "../lib/interactions";
import { resolveContainer, resolveItem } from "../lib/item";
import { mintItemId, type ItemInstance } from "../lib/itemInstance";
import { getStack } from "../lib/mapData";
import { countOf, stowFilling, withCount } from "../lib/piles";
import type { MapFile, TileDef } from "../lib/types";
import { coveredBySomething, withinReach, type Actor, type ObjectRef } from "./affordances";
import { BOUND_ELSEWHERE_NOTICE, boundElsewhere, soulboundRefusal } from "./binding";
import { stoneLocked, type Equipment } from "./equipment";
import {
  applyItemMove,
  isBodySlot,
  itemInSlot,
  keepsBinding,
  landInContainer,
  placeInSlot,
  portionOf,
  roomToTopUp,
  slotAccepts,
  splitInList,
  splitSlot,
  takeFromSlot,
  topUpSlot,
  type ItemMoveResult,
  type SlotRef,
} from "./itemMoves";

/** One player's stashes, by depot tag. */
export type Depots = Readonly<Record<string, readonly ItemInstance[]>>;

export const NO_DEPOTS: Depots = {};

const NOTHING_STASHED: readonly ItemInstance[] = [];

type DepotSlotRef = Extract<SlotRef, { kind: "depot" }>;

export function depotAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): PlacedDepot | null {
  if (!withinReach(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (coveredBySomething(stack, ref.stackIndex, tilesById)) return null;
  const placed = stack[ref.stackIndex];
  return placed ? resolveDepot(placed, tilesById[placed.tileId]) : null;
}

export function stashIn(depots: Depots, tag: string): readonly ItemInstance[] {
  return depots[tag] ?? NOTHING_STASHED;
}

export function depotItemAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  depots: Depots,
  slot: DepotSlotRef,
): ItemInstance | null {
  const depot = depotAt(map, tilesById, actor, slot.ref);
  return (depot && stashIn(depots, depot.tag)[slot.index]) ?? null;
}

export type DepotMoveResult = ItemMoveResult & { depots: Depots };

/**
 * `characterId` is the character moving things: the stash is the account's,
 * and an item bound to another of its characters stays in it.
 */
export function applyDepotMove(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  characterId: string,
  from: SlotRef,
  to: SlotRef,
  count?: number,
): DepotMoveResult | null {
  if (from.kind === "depot" && to.kind === "depot") {
    return withinDepot(map, tilesById, actor, equipment, depots, from, to, count);
  }
  if (from.kind === "depot") {
    return withdraw(map, tilesById, actor, equipment, depots, characterId, from, to, count);
  }
  if (to.kind === "depot") {
    return deposit(map, tilesById, actor, equipment, depots, from, to, count);
  }
  const moved = applyItemMove(map, tilesById, actor, equipment, from, to, count);
  return moved && { ...moved, depots };
}

function topUpStash(
  stash: readonly ItemInstance[],
  index: number,
  moving: ItemInstance,
  tilesById: Record<string, TileDef>,
): { stash: ItemInstance[]; poured: number } | null {
  const onto = stash[index];
  const poured = onto ? roomToTopUp(onto, moving, tilesById) : 0;
  if (!onto || poured === 0) return null;
  return {
    stash: stash.map((held, i) => (i === index ? withCount(held, countOf(held) + poured) : held)),
    poured,
  };
}

function lessOf(stash: readonly ItemInstance[], index: number, count: number): ItemInstance[] {
  const held = stash[index]!;
  return countOf(held) <= count
    ? stash.filter((_, i) => i !== index)
    : stash.map((one, i) => (i === index ? withCount(one, countOf(one) - count) : one));
}

/** A depot square onto a pile of its kind in the same depot; anywhere else in a depot is no move. */
function withinDepot(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  from: DepotSlotRef,
  to: DepotSlotRef,
  count?: number,
): DepotMoveResult | null {
  if (from.index === to.index) return null;
  const depot = depotAt(map, tilesById, actor, from.ref);
  if (!depot || depotAt(map, tilesById, actor, to.ref)?.tag !== depot.tag) return null;
  const stash = stashIn(depots, depot.tag);
  const instance = stash[from.index];
  const moving = instance && portionOf(instance, count);
  if (!moving) return null;
  const topped = topUpStash(stash, to.index, moving, tilesById);
  if (!topped) return null;
  const left = lessOf(topped.stash, from.index, topped.poured);
  return { map, equipment, depots: { ...depots, [depot.tag]: left } };
}

export function applyPileSplit(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  slot: SlotRef,
  count: number,
): DepotMoveResult | null {
  if (slot.kind !== "depot") {
    const split = splitSlot(map, tilesById, actor, equipment, slot, count);
    return split && { ...split, depots };
  }
  const depot = depotAt(map, tilesById, actor, slot.ref);
  if (!depot) return null;
  const stash = splitInList(stashIn(depots, depot.tag), slot.index, count, depot.size);
  return stash && { map, equipment, depots: { ...depots, [depot.tag]: stash } };
}

function withdraw(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  characterId: string,
  from: DepotSlotRef,
  to: SlotRef,
  count?: number,
): DepotMoveResult | null {
  const depot = depotAt(map, tilesById, actor, from.ref);
  if (!depot) return null;
  const stash = stashIn(depots, depot.tag);
  const instance = stash[from.index];
  if (!instance) return null;
  if (boundElsewhere(instance, characterId)) return null;
  const moving = portionOf(instance, count);
  if (!moving) return null;

  if (!slotAccepts(to.kind, moving, tilesById)) return null;
  if (!keepsBinding(to, moving, tilesById)) return null;
  const landed = isBodySlot(to)
    ? topUpSlot(map, tilesById, actor, equipment, to, moving)
    : landInContainer(map, tilesById, actor, equipment, to, moving);
  if (landed) {
    const { poured, ...result } = landed;
    return { ...result, depots: { ...depots, [depot.tag]: lessOf(stash, from.index, poured) } };
  }
  const placed = placeInSlot(map, tilesById, actor, equipment, to, moving);
  if (!placed) return null;
  const left = lessOf(stash, from.index, countOf(moving));
  return { ...placed, depots: { ...depots, [depot.tag]: left } };
}

function deposit(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  from: SlotRef,
  to: DepotSlotRef,
  count?: number,
): DepotMoveResult | null {
  const depot = depotAt(map, tilesById, actor, to.ref);
  if (!depot) return null;
  const instance = itemInSlot(map, tilesById, actor, equipment, from);
  if (!instance?.id) return null;
  if (stoneLocked(instance, tilesById)) return null;
  if (!slotAccepts("depot", instance, tilesById)) return null;
  const moving = portionOf(instance, count);
  if (!moving) return null;

  const stowed = stowFilling(stashIn(depots, depot.tag), moving, depot.size, tilesById);
  if (!stowed) return null;
  const emptied = takeFromSlot(map, tilesById, actor, equipment, from, stowed.landed);
  return emptied && { ...emptied, depots: { ...depots, [depot.tag]: stowed.list } };
}

/**
 * The notice for a move refused because of a binding: an item bound to
 * another character taken out of a depot, or a soulbound one put into a
 * container on the ground. Null when the move was refused for anything else.
 */
export function bindingRefusal(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  equipment: Equipment,
  depots: Depots,
  characterId: string,
  from: SlotRef,
  to: SlotRef,
): string | null {
  if (to.kind !== "ground") {
    if (from.kind !== "depot") return null;
    const stashed = depotItemAt(map, tilesById, actor, depots, from);
    return stashed && boundElsewhere(stashed, characterId) ? BOUND_ELSEWHERE_NOTICE : null;
  }
  const moving =
    from.kind === "depot"
      ? depotItemAt(map, tilesById, actor, depots, from)
      : itemInSlot(map, tilesById, actor, equipment, from);
  return soulboundRefusal(moving, tilesById);
}

/** Every stash with the items bound to `characterId` taken out; `depots` itself when there were none. */
export function withoutItemsBoundTo(depots: Depots, characterId: string): Depots {
  let changed = false;
  const out: Record<string, readonly ItemInstance[]> = {};
  for (const [tag, stash] of Object.entries(depots)) {
    const kept = stash.filter((instance) => instance.boundTo !== characterId);
    if (kept.length !== stash.length) changed = true;
    out[tag] = kept;
  }
  return changed ? out : depots;
}

const savedDepotsSchema = v.record(
  v.string(),
  v.array(v.looseObject({ id: v.optional(v.string()), tileId: v.string() })),
);

/**
 * Drops what the catalogue no longer has as a storable item instead of the
 * whole stash. A tag no placement uses any more is kept, so a depot taken out
 * of the map and put back opens to what was left in it.
 */
export function restoredDepots(saved: unknown, tilesById: Record<string, TileDef>): Depots {
  const parsed = v.safeParse(savedDepotsSchema, saved);
  if (!parsed.success) return NO_DEPOTS;
  const out: Record<string, ItemInstance[]> = {};
  for (const [tag, stash] of Object.entries(parsed.output)) {
    const kept = (stash as ItemInstance[]).filter((instance) => {
      const def = tilesById[instance.tileId];
      return def != null && resolveItem(def) != null && !resolveContainer(def);
    });
    if (kept.length > 0) {
      out[tag] = kept.map((one) => (one.id ? one : { ...one, id: mintItemId() }));
    }
  }
  return out;
}

/**
 * Depot contents by owner, and the owner each seated actor opens them as.
 * An owner is an account, so two of its characters online at once share one
 * stash. The ledger outlives a `GameSession`, so replacing the world under
 * the players keeps what they stashed. An actor never seated is its own owner,
 * which is what a single-player session wants.
 */
export class DepotLedger {
  private readonly ownerOfActor = new Map<string, string>();
  private readonly byOwner = new Map<string, Depots>();
  private readonly unsavedOwners = new Set<string>();
  private readonly changedActors = new Set<string>();
  private readonly vacatedOwners = new Set<string>();

  holds(owner: string): boolean {
    return this.byOwner.has(owner);
  }

  seat(actorId: string, owner: string, stored: Depots = NO_DEPOTS) {
    this.ownerOfActor.set(actorId, owner);
    if (!this.byOwner.has(owner)) this.byOwner.set(owner, stored);
  }

  unseat(actorId: string) {
    const owner = this.ownerOfActor.get(actorId);
    if (owner === undefined) return;
    this.ownerOfActor.delete(actorId);
    this.vacatedOwners.add(owner);
    this.releaseVacated();
  }

  of(actorId: string): Depots {
    return this.byOwner.get(this.ownerOf(actorId)) ?? NO_DEPOTS;
  }

  write(actorId: string, depots: Depots) {
    const owner = this.ownerOf(actorId);
    this.byOwner.set(owner, depots);
    this.unsavedOwners.add(owner);
    this.changedActors.add(actorId);
    for (const other of this.actorsOf(owner)) this.changedActors.add(other);
  }

  /** Takes a deleted character's bound items out of the stash its account holds in memory. */
  forgetBoundTo(owner: string, characterId: string) {
    const depots = this.byOwner.get(owner);
    if (!depots) return;
    const kept = withoutItemsBoundTo(depots, characterId);
    if (kept === depots) return;
    this.byOwner.set(owner, kept);
    this.unsavedOwners.add(owner);
    for (const actorId of this.actorsOf(owner)) this.changedActors.add(actorId);
  }

  drainChangedActors(): string[] {
    if (this.changedActors.size === 0) return [];
    const changed = [...this.changedActors];
    this.changedActors.clear();
    return changed;
  }

  /**
   * Only owners whose every seated actor is in `saving`, so a stash is written
   * in the same commit as the kits it was moved to or from. Writing it alone
   * would leave a crash window where an item is in both, or in neither.
   */
  drainUnsaved(saving: ReadonlySet<string>): Array<[owner: string, depots: Depots]> {
    if (this.unsavedOwners.size === 0) return [];
    const out: Array<[string, Depots]> = [];
    for (const owner of this.unsavedOwners) {
      if (!this.actorsOf(owner).every((actorId) => saving.has(actorId))) continue;
      this.unsavedOwners.delete(owner);
      out.push([owner, this.byOwner.get(owner) ?? NO_DEPOTS]);
    }
    this.releaseVacated();
    return out;
  }

  private actorsOf(owner: string): string[] {
    const out: string[] = [];
    for (const [actorId, of] of this.ownerOfActor) if (of === owner) out.push(actorId);
    return out;
  }

  private ownerOf(actorId: string): string {
    return this.ownerOfActor.get(actorId) ?? actorId;
  }

  /**
   * An owner is kept until saved: dropping one with a write still pending
   * would let the next seat load the stash from before it.
   */
  private releaseVacated() {
    for (const owner of this.vacatedOwners) {
      if (this.unsavedOwners.has(owner)) continue;
      this.vacatedOwners.delete(owner);
      if (this.actorsOf(owner).length === 0) this.byOwner.delete(owner);
    }
  }
}
