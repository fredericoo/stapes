import { resolveDialog } from "../lib/dialog";
import {
  absoluteStandingElevation,
  footingOfStack,
  getStack,
  walkableFloorAbove,
} from "../lib/mapData";
import { hasLineOfSight } from "./sight";
import type {
  AddStatusInteraction,
  PlacedReward,
  PlacedTeleport,
  RemoveStatusInteraction,
  SetSpawnInteraction,
  CraftInteraction,
} from "../lib/interactions";
import {
  isInteractive,
  resolveAddStatus,
  resolvePush,
  resolveRemoveStatus,
  resolveReward,
  resolveSetSpawn,
  resolveSwitch,
  resolveTeleport,
  resolveCraft,
  resolveRuneBelt,
} from "../lib/interactions";
import {
  armorSlotOf,
  pileMax,
  resolveConsumable,
  resolveContainer,
  resolveItem,
} from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import { isRuneSlot, RUNE_SLOTS, type EquipSlot } from "../lib/kit";
import { stackWithLanding, stow, stowFits, withCount } from "../lib/piles";
import type {
  Coord,
  Direction,
  MapFile,
  PlacedTile,
  RewardRequirements,
  TileDef,
} from "../lib/types";
import { footprintOf, HEIGHT_PER_LEVEL, MAX_LEVEL, MIN_LEVEL, physicalHeight } from "../lib/types";
import { canReplaceStack, fitsTile } from "../lib/validation";
import { PLAYER_TILE_ID } from "./constants";
import { evictionsFor } from "./doorway";
import { handAccepts, handHasRoomFor, wornAccepts, type Equipment } from "./equipment";
import { pushDestination, pushedColumn, pushedHeight } from "./push";

export type ObjectRef = Coord & { stackIndex: number };

export type Actor = ObjectRef;

export const INTERACT_LEVEL_SLACK = 1;

/**
 * In height units, from the feet of the one reaching to the floor under the
 * thing reached. Anything short of a whole level, so the top of a barrel is in
 * reach and the rim of a hole you have fallen into is not.
 */
export const INTERACT_HEIGHT_SLACK = HEIGHT_PER_LEVEL - 1;

function reachesAcrossFloors(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  to: ObjectRef,
): boolean {
  const rise =
    standingElevationUnder(map, tilesById, to) - standingElevationUnder(map, tilesById, actor);
  if (Math.abs(rise) > INTERACT_HEIGHT_SLACK) return false;
  return hasLineOfSight(map, tilesById, actor, to);
}

export function interactiveDefAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): TileDef | null {
  if (!reachesAcrossFloors(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (coveredBySomething(stack, ref.stackIndex, tilesById)) return null;
  const placed = stack[ref.stackIndex];
  if (!placed) return null;
  const def = tilesById[placed.tileId];
  if (!def || !isInteractive(def)) return null;
  return def;
}

export function pushableDefAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): TileDef | null {
  if (!reachesAcrossFloors(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  const placed = stack[ref.stackIndex];
  if (!placed) return null;
  /**
   * A body standing on top refuses the push: it has its own motion, and
   * sliding the ground out from under it mid-step would commit that walk from
   * a cell it is no longer in.
   */
  for (let above = ref.stackIndex + 1; above < stack.length; above++) {
    if (stack[above]?.owner) return null;
  }
  const def = tilesById[placed.tileId];
  if (!def || !resolvePush(def)) return null;
  return def;
}

export function pushDirectionFrom(actor: Actor, ref: ObjectRef): Direction | null {
  const dx = ref.x - actor.x;
  const dy = ref.y - actor.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  if (dx === 1) return "e";
  if (dx === -1) return "w";
  return dy === 1 ? "s" : "n";
}

function besideOrCorner(actor: Actor, ref: ObjectRef): boolean {
  const dx = Math.abs(ref.x - actor.x);
  const dy = Math.abs(ref.y - actor.y);
  return Math.max(dx, dy) === 1;
}

export function pushTargetFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): Coord | null {
  const def = pushableDefAt(map, tilesById, actor, ref);
  const push = def && resolvePush(def);
  if (!def || !push) return null;

  const direction = pushDirectionFrom(actor, ref);
  if (!direction) return null;

  const check = pushDestination(map, ref, direction, def, push, tilesById);
  if (!check.ok) return null;
  if (!pushFollowsPusher(map, tilesById, actor, ref, check.restsAt)) return null;
  return check.to;
}

/**
 * A shove goes away from the one shoving it, vertically as well as across. A
 * body wholly above the column (feet at or over its top) can only send it down
 * or level, and one wholly below it only up or level; a body beside it, sharing
 * any height with it, can send it either way, which is how the top crate of a
 * stack is knocked off from the ground. Without this, a crate sunk flush into a
 * hole could be shoved back up out of it from the rim.
 */
function pushFollowsPusher(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  restsAt: number,
): boolean {
  const pusherFeet = standingElevationUnder(map, tilesById, actor);
  const pushedFeet = standingElevationUnder(map, tilesById, ref);
  const pushedTop = pushedFeet + pushedHeight(pushedColumn(map, ref), tilesById);
  if (pusherFeet >= pushedTop) return restsAt <= pushedFeet;
  const pusherTop = pusherFeet + bodyHeight(map, tilesById, actor);
  if (pusherTop <= pushedFeet) return restsAt >= pushedFeet;
  return true;
}

function bodyHeight(map: MapFile, tilesById: Record<string, TileDef>, at: ObjectRef): number {
  const placed = getStack(map, at.x, at.y, at.z)[at.stackIndex];
  const def = placed && tilesById[placed.tileId];
  return def ? physicalHeight(def) : 0;
}

export function switchWouldFit(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  ref: ObjectRef,
  targetTileId: string,
  awayFrom?: Coord,
): boolean {
  if (!tilesById[targetTileId]) return false;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (!stack[ref.stackIndex]) return false;
  const next = stack.map((p, i) => (i === ref.stackIndex ? { ...p, tileId: targetTileId } : p));
  return evictionsFor(map, tilesById, ref, next, awayFrom) !== null;
}

export function canSwitchFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  const def = interactiveDefAt(map, tilesById, actor, ref);
  const sw = def && resolveSwitch(def);
  if (!def || !sw) return false;
  if (!besideOrCorner(actor, ref)) return false;
  return switchWouldFit(map, tilesById, ref, sw.targetTileId, actor);
}

export function canPushFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  return pushTargetFrom(map, tilesById, actor, ref) != null;
}

export const REACH_CELLS = 1.5;

const REACH_CELLS_SQUARED = REACH_CELLS * REACH_CELLS;

export function withinReach(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  const dx = ref.x - actor.x;
  const dy = ref.y - actor.y;
  if (dx * dx + dy * dy > REACH_CELLS_SQUARED && !reachesFootprint(map, tilesById, actor, ref)) {
    return false;
  }
  return reachesAcrossFloors(map, tilesById, actor, ref);
}

/**
 * Measures to the footprint cell nearest the actor. The anchor is the
 * footprint's south-east corner, so the rest reaches west and north of `ref`.
 */
function reachesFootprint(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  const placed = getStack(map, ref.x, ref.y, ref.z)[ref.stackIndex];
  if (!placed?.span) return false;
  const { w, d } = footprintOf(tilesById[placed.tileId], placed.direction);
  const nx = Math.min(ref.x, Math.max(ref.x - w + 1, actor.x));
  const ny = Math.min(ref.y, Math.max(ref.y - d + 1, actor.y));
  const dx = nx - actor.x;
  const dy = ny - actor.y;
  return dx * dx + dy * dy <= REACH_CELLS_SQUARED;
}

export const TALK_REACH_CELLS = 3.5;

const TALK_REACH_CELLS_SQUARED = TALK_REACH_CELLS * TALK_REACH_CELLS;

export const TALK_HEIGHT_SLACK = 3;

/**
 * Whether `actor` stands within reach of a tile that lets the rune belt be
 * changed: `REACH_CELLS`, so the eight cells around it and nothing further,
 * on the same floor and in sight.
 */
export function atRuneForge(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
): boolean {
  const zMin = Math.max(MIN_LEVEL, actor.z - INTERACT_LEVEL_SLACK);
  const zMax = Math.min(MAX_LEVEL, actor.z + INTERACT_LEVEL_SLACK);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const x = actor.x + dx;
      const y = actor.y + dy;
      for (let z = zMin; z <= zMax; z++) {
        const stack = getStack(map, x, y, z);
        for (let stackIndex = 0; stackIndex < stack.length; stackIndex++) {
          const def = tilesById[stack[stackIndex]!.tileId];
          if (!def || !resolveRuneBelt(def)) continue;
          if (coveredBySomething(stack, stackIndex, tilesById)) continue;
          if (withinReach(map, tilesById, actor, { x, y, z, stackIndex })) return true;
        }
      }
    }
  }
  return false;
}

export const BELT_CLOSED_NOTICE = "Runes go on and come off the belt only at a rune forge.";

/** Whether a move into or out of the square `kind` may happen here: a belt square changes only at a forge. */
export function beltOpenFor(
  kind: string,
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
): boolean {
  return !isRuneSlot(kind) || atRuneForge(map, tilesById, actor);
}

export function canTalkFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  self: ObjectRef,
  ref: ObjectRef,
): boolean {
  const dx = ref.x - self.x;
  const dy = ref.y - self.y;
  if (dx * dx + dy * dy > TALK_REACH_CELLS_SQUARED) return false;
  const placed = getStack(map, ref.x, ref.y, ref.z)[ref.stackIndex];
  const def = placed && tilesById[placed.tileId];
  if (!def || !resolveDialog(def)) return false;
  const rise =
    standingElevationUnder(map, tilesById, ref) - standingElevationUnder(map, tilesById, self);
  if (Math.abs(rise) > TALK_HEIGHT_SLACK) return false;
  return hasLineOfSight(map, tilesById, self, ref);
}

function standingElevationUnder(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  at: ObjectRef,
): number {
  const stack = getStack(map, at.x, at.y, at.z);
  return absoluteStandingElevation(at.z, stack.slice(0, at.stackIndex), tilesById);
}

/** A body never counts as a lid, so standing on a sword does not bury it. */
function isLid(placed: PlacedTile | undefined, tilesById: Record<string, TileDef>): boolean {
  if (!placed || placed.owner) return false;
  const def = tilesById[placed.tileId];
  return def != null && physicalHeight(def) > 0;
}

export function coveredBySomething(
  stack: readonly PlacedTile[],
  index: number,
  tilesById: Record<string, TileDef>,
): boolean {
  for (let above = index + 1; above < stack.length; above++) {
    if (isLid(stack[above], tilesById)) return true;
  }
  return false;
}

function topmostThingIn(stack: readonly PlacedTile[]): number {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (!stack[i]?.owner) return i;
  }
  return -1;
}

export function reachableItemDefAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): TileDef | null {
  if (!withinReach(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (coveredBySomething(stack, ref.stackIndex, tilesById)) return null;
  const placed = stack[ref.stackIndex];
  if (!placed) return null;
  const def = tilesById[placed.tileId];
  if (!def || !resolveItem(def)) return null;
  return def;
}

export type { EquipSlot };

export function equipSlotsFor(def: TileDef): readonly EquipSlot[] {
  const item = resolveItem(def);
  if (!item) return [];

  if (item.type === "container") return item.equippable ? ["bag"] : [];
  if (item.type === "armor") return [armorSlotOf(item)];
  if (item.type === "artifact") {
    return wornAccepts("charm", def) ? ["charm", "offhand"] : ["offhand"];
  }
  if (item.type === "shield") return ["offhand"];
  if (item.type === "stone") return RUNE_SLOTS;
  if (item.type === "charm") return ["charm"];
  if (item.type === "weapon") return ["weapon"];
  return [];
}

export function equipSlotFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
): EquipSlot | null {
  const def = reachableItemDefAt(map, tilesById, actor, ref);
  if (!def) return null;
  const belt = atRuneForge(map, tilesById, actor);
  for (const slot of equipSlotsFor(def)) {
    if (equipment[slot]) continue;
    if (isRuneSlot(slot) && !belt) continue;
    if (slot === "weapon" || slot === "offhand") {
      if (!handHasRoomFor(equipment, tilesById, slot, def)) continue;
    }
    return slot;
  }
  return null;
}

export function canEquipFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
): boolean {
  return equipSlotFrom(map, tilesById, actor, ref, equipment) != null;
}

export type PickUpDestination = { kind: "contents" } | { kind: "slot"; slot: "weapon" | "offhand" };

export function pickUpDestination(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
): PickUpDestination | null {
  const def = reachableItemDefAt(map, tilesById, actor, ref);
  if (!def) return null;

  const placed = getStack(map, ref.x, ref.y, ref.z)[ref.stackIndex];
  if (!placed) return null;

  if (!resolveContainer(def) && bagTakes(tilesById, equipment, placed)) {
    return { kind: "contents" };
  }

  if (equipSlotsFor(def).some((slot) => !equipment[slot])) return null;

  if (!handAccepts(def)) return null;
  for (const hand of ["offhand", "weapon"] as const) {
    if (equipment[hand]) continue;
    if (handHasRoomFor(equipment, tilesById, hand, def)) {
      return { kind: "slot", slot: hand };
    }
  }
  return null;
}

/** A fixed container, such as a chest, is an item no amount of room lets anybody carry. */
export function carriable(def: TileDef): boolean {
  return !resolveContainer(def) || handAccepts(def);
}

export function canPickUpFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
): boolean {
  return pickUpDestination(map, tilesById, actor, ref, equipment) != null;
}

function bagTakes(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  incoming: PlacedTile,
): boolean {
  const bag = equipment.bag;
  if (!bag) return false;
  const bagDef = tilesById[bag.tileId];
  const size = bagDef ? (resolveContainer(bagDef)?.size ?? 0) : 0;
  return stowFits(bag.contents ?? [], incoming, size, tilesById);
}

export const DROP_CELLS = 5;

const DROP_CELLS_SQUARED = DROP_CELLS * DROP_CELLS;

export type DropDestination = { kind: "stack"; at: Coord } | { kind: "contents"; ref: ObjectRef };

function hasFloor(map: MapFile, cell: Coord, tilesById: Record<string, TileDef>): boolean {
  const footing = footingOfStack(getStack(map, cell.x, cell.y, cell.z), tilesById);
  if (footing) return footing.walkable;
  const below = getStack(map, cell.x, cell.y, cell.z - 1);
  return walkableFloorAbove(cell.z - 1, below, tilesById) != null;
}

/**
 * Where things put down on `cell` come to rest. A stack that has filled its
 * level is the floor of the level above, so whatever no longer fits carries on
 * up onto it, which is what lets a pile of skulls grow past one level.
 */
export function landingFor(
  map: MapFile,
  cell: Coord,
  placements: readonly PlacedTile[],
  tilesById: Record<string, TileDef>,
): Coord | null {
  for (let z = cell.z; z <= MAX_LEVEL; z++) {
    const at = { x: cell.x, y: cell.y, z };
    if (!hasFloor(map, at, tilesById)) return null;
    const stack = getStack(map, at.x, at.y, at.z);
    const landed = placements.reduce(stackWithLanding, stack);
    if (canReplaceStack(map, at.x, at.y, at.z, landed, tilesById).ok) return at;
    if (walkableFloorAbove(z, stack, tilesById) == null) return null;
  }
  return null;
}

export function dropDestinationAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  to: Coord,
  def: TileDef,
): DropDestination | null {
  const dx = to.x - actor.x;
  const dy = to.y - actor.y;
  if (dx * dx + dy * dy > DROP_CELLS_SQUARED) return null;
  if (Math.abs(to.z - actor.z) > INTERACT_LEVEL_SLACK) return null;
  if (!hasLineOfSight(map, tilesById, actor, to)) return null;

  const stack = getStack(map, to.x, to.y, to.z);
  if (stack.length === 0) return null;

  const stackIndex = topmostThingIn(stack);
  const caught = stack[stackIndex];
  const catcher = caught && tilesById[caught.tileId];
  const container = catcher ? resolveContainer(catcher) : null;
  if (
    caught &&
    container &&
    resolveContainer(def) == null &&
    (caught.contents?.length ?? 0) < container.size
  ) {
    return { kind: "contents", ref: { ...to, stackIndex } };
  }

  const at = landingFor(map, to, [{ tileId: def.id }], tilesById);
  return at ? { kind: "stack", at } : null;
}

export function canDropAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  to: Coord,
  def: TileDef,
): boolean {
  return dropDestinationAt(map, tilesById, actor, to, def) != null;
}

export function canConsumeFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  const def = reachableItemDefAt(map, tilesById, actor, ref);
  return def != null && resolveConsumable(def) != null;
}

export function reachableRewardAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): PlacedReward | null {
  if (!withinReach(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (coveredBySomething(stack, ref.stackIndex, tilesById)) return null;
  const placed = stack[ref.stackIndex];
  if (!placed) return null;
  return resolveReward(placed, tilesById[placed.tileId]);
}

export function rewardFits(
  reward: PlacedReward,
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
): boolean {
  const bag = equipment.bag;
  if (!bag) return false;
  return stowReward(bag, reward, tilesById, HYPOTHETICAL_ITEM_ID) !== null;
}

const HYPOTHETICAL_ITEM_ID = () => "itm_hypothetical";

/**
 * The bag's contents with every item of `reward` stowed, or null when any one
 * of them does not fit. A count above an item's pile size lands as several piles,
 * and a pile tops up one the bag already holds before it takes a square.
 */
export function stowReward(
  bag: ItemInstance,
  reward: PlacedReward,
  tilesById: Record<string, TileDef>,
  mintId: () => string,
): ItemInstance[] | null {
  if (!rewardGivable(reward, tilesById)) return null;
  const bagDef = tilesById[bag.tileId];
  const capacity = bagDef ? (resolveContainer(bagDef)?.size ?? 0) : 0;
  let contents: ItemInstance[] | null = [...(bag.contents ?? [])];
  for (const pile of rewardPiles(reward, tilesById)) {
    contents = stow(
      contents,
      withCount({ id: mintId(), tileId: pile.tileId }, pile.count),
      capacity,
      tilesById,
    );
    if (!contents) return null;
  }
  return contents;
}

function rewardPiles(
  reward: PlacedReward,
  tilesById: Record<string, TileDef>,
): { tileId: string; count: number }[] {
  return reward.items.flatMap(({ tileId, count }) => {
    const most = pileMax(tilesById[tileId]!);
    const piles: { tileId: string; count: number }[] = [];
    for (let left = count; left > 0; left -= most) {
      piles.push({ tileId, count: Math.min(left, most) });
    }
    return piles;
  });
}

/** Whether every item `reward` names still exists and is something a bag can hold. */
function rewardGivable(reward: PlacedReward, tilesById: Record<string, TileDef>): boolean {
  return reward.items.every(({ tileId }) => {
    const def = tilesById[tileId];
    if (!def) return false;
    return resolveItem(def) != null && resolveContainer(def) == null;
  });
}

/**
 * A reward within reach that the holder of `tags` has not taken, whether or
 * not they can take it right now: the interaction list shows it blocked.
 */
export function rewardOfferedAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  tags: readonly string[],
): PlacedReward | null {
  const reward = reachableRewardAt(map, tilesById, actor, ref);
  if (!reward || tags.includes(reward.tag)) return null;
  return rewardGivable(reward, tilesById) ? reward : null;
}

export function canRewardFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
  tags: readonly string[],
): boolean {
  const reward = rewardOfferedAt(map, tilesById, actor, ref, tags);
  return reward !== null && rewardFits(reward, tilesById, equipment);
}

/**
 * The criteria of `reward` that a taker rated `rating` falls short of, or null
 * when they meet them all. An unknown rating meets nothing that asks for one.
 */
export function rewardShortfall(
  reward: PlacedReward,
  rating: number | null,
): Required<RewardRequirements> | null {
  const needed = reward.requires.rating;
  if (needed === undefined) return null;
  if (rating !== null && rating >= needed) return null;
  return { rating: needed };
}

export function canClaimRewardFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  equipment: Equipment,
  tags: readonly string[],
  rating: number | null,
): boolean {
  if (!canRewardFrom(map, tilesById, actor, ref, equipment, tags)) return false;
  const reward = reachableRewardAt(map, tilesById, actor, ref);
  return reward !== null && rewardShortfall(reward, rating) === null;
}

export function reachableCraftAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): CraftInteraction | null {
  if (!withinReach(map, tilesById, actor, ref)) return null;
  const stack = getStack(map, ref.x, ref.y, ref.z);
  if (coveredBySomething(stack, ref.stackIndex, tilesById)) return null;
  const placed = stack[ref.stackIndex];
  if (!placed) return null;
  const def = tilesById[placed.tileId];
  return def ? resolveCraft(def) : null;
}

export function reachableTeleportAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): PlacedTeleport | null {
  const def = interactiveDefAt(map, tilesById, actor, ref);
  if (!def) return null;
  const placed = getStack(map, ref.x, ref.y, ref.z)[ref.stackIndex];
  if (!placed) return null;

  const teleport = resolveTeleport(placed, def, ref);
  if (!teleport) return null;

  if (teleport.trigger === "interact") {
    return pushDirectionFrom(actor, ref) ? teleport : null;
  }
  if (teleport.trigger === "interactOver") {
    const over = actor.x === ref.x && actor.y === ref.y && actor.z === ref.z;
    return over ? teleport : null;
  }
  return null;
}

export function teleportFits(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  travellerDef: TileDef,
  to: Coord,
): boolean {
  return fitsTile(map, to.x, to.y, to.z, travellerDef, tilesById, {
    throughPlayers: travellerDef.id === PLAYER_TILE_ID,
  }).ok;
}

export function canTeleportFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
  travellerDef: TileDef,
): boolean {
  const teleport = reachableTeleportAt(map, tilesById, actor, ref);
  if (!teleport) return false;
  return teleportFits(map, tilesById, travellerDef, teleport.to);
}

export function reachableAddStatusAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): AddStatusInteraction | null {
  const def = interactiveDefAt(map, tilesById, actor, ref);
  if (!def) return null;

  const addStatus = resolveAddStatus(def);
  if (!addStatus) return null;

  if (addStatus.trigger === "interact") {
    return pushDirectionFrom(actor, ref) ? addStatus : null;
  }
  if (addStatus.trigger === "interactOver") {
    const over = actor.x === ref.x && actor.y === ref.y && actor.z === ref.z;
    return over ? addStatus : null;
  }
  return null;
}

export function canAddStatusFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  return reachableAddStatusAt(map, tilesById, actor, ref) != null;
}

export function reachableRemoveStatusAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): RemoveStatusInteraction | null {
  const def = interactiveDefAt(map, tilesById, actor, ref);
  if (!def) return null;

  const removeStatus = resolveRemoveStatus(def);
  if (!removeStatus) return null;

  if (removeStatus.trigger === "interact") {
    return pushDirectionFrom(actor, ref) ? removeStatus : null;
  }
  if (removeStatus.trigger === "interactOver") {
    const over = actor.x === ref.x && actor.y === ref.y && actor.z === ref.z;
    return over ? removeStatus : null;
  }
  return null;
}

export function canRemoveStatusFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  return reachableRemoveStatusAt(map, tilesById, actor, ref) != null;
}

export function reachableSetSpawnAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): SetSpawnInteraction | null {
  const def = interactiveDefAt(map, tilesById, actor, ref);
  if (!def) return null;

  const setSpawn = resolveSetSpawn(def);
  if (!setSpawn) return null;

  if (setSpawn.trigger === "interact") {
    return pushDirectionFrom(actor, ref) ? setSpawn : null;
  }
  if (setSpawn.trigger === "interactOver") {
    const over = actor.x === ref.x && actor.y === ref.y && actor.z === ref.z;
    return over ? setSpawn : null;
  }
  return null;
}

export function canSetSpawnFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  return reachableSetSpawnAt(map, tilesById, actor, ref) != null;
}

export function setSpawnTileAt(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  cell: Coord,
): boolean {
  return getStack(map, cell.x, cell.y, cell.z).some((placed) => {
    const def = tilesById[placed.tileId];
    return def != null && resolveSetSpawn(def) != null;
  });
}

export function canOpenFrom(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  actor: Actor,
  ref: ObjectRef,
): boolean {
  const def = reachableItemDefAt(map, tilesById, actor, ref);
  const container = def ? resolveContainer(def) : null;
  if (!container) return false;
  if (!container.sizedToContents) return true;
  return (getStack(map, ref.x, ref.y, ref.z)[ref.stackIndex]?.contents?.length ?? 0) > 0;
}
