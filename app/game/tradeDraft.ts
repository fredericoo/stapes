import {
  buyPrice,
  stockCount,
  type Deal,
  type MerchantDef,
  type MerchantState,
} from "../lib/merchant";
import type { ItemInstance } from "../lib/itemInstance";
import { countOf } from "../lib/piles";
import { itemPrice } from "../lib/price";
import type { TileDef } from "../lib/types";
import { carriedInstances, type Equipment } from "./equipment";
import { appraise, carriedCash } from "./trade";

export const EMPTY_DEAL: Deal = { mine: { items: [], cash: 0 }, theirs: { items: [], cash: 0 } };

/** Puts `count` more of a carried pile on the player's side, up to the whole pile. */
export function offerItem(deal: Deal, instance: ItemInstance, count: number): Deal {
  const whole = countOf(instance);
  const line = deal.mine.items.find((item) => item.itemId === instance.id);
  const next = Math.min(whole, (line?.count ?? 0) + count);
  return setOffered(deal, instance.id, next);
}

/** 0 takes the line off. */
export function setOffered(deal: Deal, itemId: string, count: number): Deal {
  const rest = deal.mine.items.filter((item) => item.itemId !== itemId);
  const items = count > 0 ? placeLine(deal.mine.items, rest, { itemId, count }) : rest;
  return { ...deal, mine: { ...deal.mine, items } };
}

export function askFor(deal: Deal, tileId: string, count: number, stock: MerchantState["stock"]) {
  const line = deal.theirs.items.find((item) => item.tileId === tileId);
  return setAsked(deal, tileId, (line?.count ?? 0) + count, stock);
}

/** Capped at what the merchant has; 0 takes the line off. */
export function setAsked(
  deal: Deal,
  tileId: string,
  count: number,
  stock: MerchantState["stock"],
): Deal {
  const capped = Math.min(count, stockCount(stock, tileId));
  const rest = deal.theirs.items.filter((item) => item.tileId !== tileId);
  const items = capped > 0 ? placeLine(deal.theirs.items, rest, { tileId, count: capped }) : rest;
  return { ...deal, theirs: { ...deal.theirs, items } };
}

/** A line keeps its place when its count changes, and a new one goes last. */
function placeLine<T extends { count: number }>(
  before: readonly T[],
  rest: readonly T[],
  line: T,
): T[] {
  const index = before.findIndex((item) => sameLine(item, line));
  if (index < 0) return [...rest, line];
  return [...rest.slice(0, index), line, ...rest.slice(index)];
}

function sameLine(a: object, b: object): boolean {
  if ("itemId" in a && "itemId" in b) return a.itemId === b.itemId;
  if ("tileId" in a && "tileId" in b) return a.tileId === b.tileId;
  return false;
}

/**
 * Fits a draft to what is true now: a pile sold, spent or moved away since it
 * was offered leaves the player's side, and what the merchant no longer has
 * leaves theirs. Run on every render, so the draft never asks for the
 * impossible after another player's deal or the player's own.
 */
export function fitDeal(
  deal: Deal,
  equipment: Equipment,
  state: MerchantState,
  cash: number,
): Deal {
  const carried = new Map(carriedInstances(equipment).map((item) => [item.id, item]));
  const mine = deal.mine.items.flatMap((line) => {
    const held = carried.get(line.itemId);
    const count = held ? Math.min(line.count, countOf(held)) : 0;
    return count > 0 ? [{ ...line, count }] : [];
  });
  const theirs = deal.theirs.items.flatMap((line) => {
    const count = Math.min(line.count, stockCount(state.stock, line.tileId));
    return count > 0 ? [{ ...line, count }] : [];
  });
  const fitted: Deal = {
    mine: { items: mine, cash: Math.min(deal.mine.cash, cash) },
    theirs: { items: theirs, cash: Math.min(deal.theirs.cash, state.cash) },
  };
  return sameDeal(fitted, deal) ? deal : fitted;
}

function sameDeal(a: Deal, b: Deal): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The cash on one side that would bring the deal level: what the merchant can
 * add to its side and still agree, or what the player must add to theirs for
 * it to.
 */
export function levelling(
  tilesById: Record<string, TileDef>,
  merchant: MerchantDef,
  state: MerchantState,
  equipment: Equipment,
  deal: Deal,
): { theirs: number; mine: number } {
  const { mine, theirs } = appraise(tilesById, merchant, deal, equipment);
  const goods = { mine: mine - deal.mine.cash, theirs: theirs - deal.theirs.cash };
  return {
    theirs: clamp(goods.mine + deal.mine.cash - goods.theirs, 0, state.cash),
    mine: clamp(goods.theirs + deal.theirs.cash - goods.mine, 0, carriedCash(tilesById, equipment)),
  };
}

function clamp(value: number, least: number, most: number): number {
  return Math.max(least, Math.min(most, value));
}

/** What a merchant pays for one of these, or null for one it does not take. */
export function offeredPrice(merchant: MerchantDef, def: TileDef | undefined): number | null {
  if (!def) return null;
  const price = buyPrice(merchant, def);
  return price > 0 ? price : null;
}

export function askedPrice(def: TileDef | undefined): number {
  return def ? itemPrice(def) : 0;
}
