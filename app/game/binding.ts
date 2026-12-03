import type { ItemInstance } from "../lib/itemInstance";
import type { TileDef } from "../lib/types";
import { EQUIPMENT_SLOTS, type Equipment } from "./equipment";

export const BOUND_ELSEWHERE_NOTICE =
  "That is bound to another of your characters. Only they can take it out.";

export function soulboundNotice(name: string): string {
  return `The ${name} is bound to you. It can only be carried, or kept in your rune chest.`;
}

export function keptOnDeath(instance: ItemInstance, tilesById: Record<string, TileDef>): boolean {
  return instance.boundTo != null || tilesById[instance.tileId]?.binding != null;
}

function isSoulbound(instance: ItemInstance, tilesById: Record<string, TileDef>): boolean {
  return tilesById[instance.tileId]?.binding === "soulbound";
}

/**
 * Whether `instance` is a soulbound item or a container holding one. Either
 * may only move within its carrier's kit or into their depot, so a bag
 * cannot carry a bound item out of the kit for it.
 */
export function carriesSoulbound(
  instance: ItemInstance,
  tilesById: Record<string, TileDef>,
): boolean {
  if (isSoulbound(instance, tilesById)) return true;
  return instance.contents?.some((held) => isSoulbound(held, tilesById)) ?? false;
}

export function soulboundRefusal(
  instance: ItemInstance | null,
  tilesById: Record<string, TileDef>,
): string | null {
  if (!instance || !carriesSoulbound(instance, tilesById)) return null;
  const bound = isSoulbound(instance, tilesById)
    ? instance
    : instance.contents!.find((held) => isSoulbound(held, tilesById))!;
  const name = bound.inscription?.trim() || tilesById[bound.tileId]?.name || bound.tileId;
  return soulboundNotice(name);
}

export function boundElsewhere(instance: ItemInstance, characterId: string): boolean {
  return instance.boundTo != null && instance.boundTo !== characterId;
}

function bound(
  instance: ItemInstance,
  tilesById: Record<string, TileDef>,
  characterId: string,
): ItemInstance {
  if (instance.boundTo || !isSoulbound(instance, tilesById)) return instance;
  return { ...instance, boundTo: characterId };
}

/**
 * Binds every soulbound item in the kit that is not bound yet to
 * `characterId`. Returns `equipment` itself when nothing needed binding, so
 * a caller can tell by identity whether the kit changed.
 */
export function bindKit(
  equipment: Equipment,
  tilesById: Record<string, TileDef>,
  characterId: string,
): Equipment {
  let next: Equipment | null = null;
  for (const slot of EQUIPMENT_SLOTS) {
    const held = equipment[slot];
    if (!held) continue;
    const contents = held.contents?.map((one) => bound(one, tilesById, characterId));
    const contentsChanged = contents?.some((one, i) => one !== held.contents![i]) ?? false;
    const self = bound(held, tilesById, characterId);
    if (self === held && !contentsChanged) continue;
    next ??= { ...equipment };
    next[slot] = contentsChanged ? { ...self, contents } : self;
  }
  return next ?? equipment;
}
