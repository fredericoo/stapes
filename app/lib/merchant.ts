import * as v from "valibot";
import { MAX_WORTH } from "./item";
import { ITEM_CATEGORIES, itemCategory, itemPrice, type ItemCategory } from "./price";
import type { TileDef } from "./types";

export type MerchantBuys = { category: ItemCategory } | { tileId: string };

export type StockEntry = { tileId: string; count: number };

export type MerchantDef = {
  buys: MerchantBuys[];
  /** What an item it buys is worth to it, as a share of `itemPrice`. */
  buyRate: number;
  /** False: what the merchant buys is gone, and never joins its stock. */
  buyback?: boolean;
  cash: number;
  stock: StockEntry[];
};

/** A merchant's cash and stock as they stand; kept in memory and never saved. */
export type MerchantState = { cash: number; stock: StockEntry[] };

export type DealItem = { itemId: string; count: number };

/**
 * One trade with a merchant, from the player's side: `mine` is what the
 * player hands over, `theirs` what they take from the merchant's stock.
 */
export type Deal = {
  mine: { items: DealItem[]; cash: number };
  theirs: { items: StockEntry[]; cash: number };
};

export const DEFAULT_BUY_RATE = 0.5;

/**
 * A merchant sells what it has bought, always at `itemPrice`, so paying more
 * than that for an item would let a player sell it and buy it back for a
 * profit, forever.
 */
export const MAX_BUY_RATE = 1;

export const MAX_STOCK_COUNT = 999;

export const MAX_DEAL_LINES = 64;

export const DEFAULT_MERCHANT: MerchantDef = {
  buys: [],
  buyRate: DEFAULT_BUY_RATE,
  cash: 0,
  stock: [],
};

const tileId = v.pipe(v.string(), v.trim(), v.minLength(1));
const stockAmount = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_STOCK_COUNT));

export const stockEntrySchema = v.object({ tileId, count: stockAmount });

const merchantSchema = v.object({
  buys: v.array(
    v.union([v.object({ category: v.picklist(ITEM_CATEGORIES) }), v.object({ tileId })]),
  ),
  buyRate: v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_BUY_RATE)),
  buyback: v.optional(v.boolean()),
  cash: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_WORTH)),
  stock: v.array(stockEntrySchema),
});

const merchantCache = new WeakMap<TileDef, MerchantDef | null>();

export function resolveMerchant(def: TileDef): MerchantDef | null {
  const cached = merchantCache.get(def);
  if (cached !== undefined) return cached;
  const raw = def.interactions?.merchant;
  const parsed = raw == null ? null : v.safeParse(merchantSchema, raw);
  const merchant = parsed?.success ? parsed.output : null;
  merchantCache.set(def, merchant);
  return merchant;
}

export function merchantForSave(merchant: MerchantDef | undefined): MerchantDef | undefined {
  if (!merchant) return undefined;
  const parsed = v.safeParse(merchantSchema, merchant);
  return parsed.success ? parsed.output : undefined;
}

export function openingState(merchant: MerchantDef): MerchantState {
  return { cash: merchant.cash, stock: merchant.stock.map((entry) => ({ ...entry })) };
}

export function buysItem(merchant: MerchantDef, def: TileDef): boolean {
  if (itemPrice(def) === 0) return false;
  const category = itemCategory(def);
  return merchant.buys.some((entry) =>
    "tileId" in entry ? entry.tileId === def.id : entry.category === category,
  );
}

/** Rounded down, so a merchant never pays a fraction of a coin more than its rate. */
export function buysBack(merchant: MerchantDef): boolean {
  return merchant.buyback !== false;
}

export function buyPrice(merchant: MerchantDef, def: TileDef): number {
  return buysItem(merchant, def) ? Math.floor(itemPrice(def) * merchant.buyRate) : 0;
}

export function stockCount(stock: readonly StockEntry[], id: string): number {
  return stock.reduce((sum, entry) => (entry.tileId === id ? sum + entry.count : sum), 0);
}

/** Takes from the last entries first, so what the merchant bought latest goes first. */
export function takeFromStock(
  stock: readonly StockEntry[],
  taken: readonly StockEntry[],
): StockEntry[] | null {
  const next = stock.map((entry) => ({ ...entry }));
  for (const side of taken) {
    let owed = side.count;
    for (let i = next.length - 1; i >= 0 && owed > 0; i--) {
      const entry = next[i]!;
      if (entry.tileId !== side.tileId) continue;
      const used = Math.min(entry.count, owed);
      entry.count -= used;
      owed -= used;
    }
    if (owed > 0) return null;
  }
  return next.filter((entry) => entry.count > 0);
}

/** Bought items go to the bottom of the list, onto the last entry when it is the same tile. */
export function addToStock(
  stock: readonly StockEntry[],
  added: readonly StockEntry[],
): StockEntry[] {
  const next = stock.map((entry) => ({ ...entry }));
  for (const side of added) {
    const last = next.at(-1);
    if (last?.tileId === side.tileId) last.count += side.count;
    else next.push({ ...side });
  }
  return next;
}

export type Appraisal = {
  /** What the player's side is worth to the merchant. */
  mine: number;
  /** What the merchant's side is worth to the merchant. */
  theirs: number;
};

/** The merchant agrees when it receives at least what it gives. */
export function agrees(appraisal: Appraisal): boolean {
  return appraisal.mine >= appraisal.theirs;
}

export function isEmptyDeal(deal: Deal): boolean {
  return (
    deal.mine.items.length === 0 &&
    deal.theirs.items.length === 0 &&
    deal.mine.cash === 0 &&
    deal.theirs.cash === 0
  );
}

export type MerchantIssue = { severity: "error" | "warn"; message: string };

export function merchantIssues(
  merchant: MerchantDef,
  tilesById: Record<string, TileDef>,
): MerchantIssue[] {
  const issues: MerchantIssue[] = [];
  for (const entry of merchant.stock) {
    const def = tilesById[entry.tileId];
    if (!def) {
      issues.push({
        severity: "error",
        message: `stock names "${entry.tileId}", which no tile is`,
      });
    } else if (itemPrice(def) === 0) {
      issues.push({
        severity: "warn",
        message: `stock holds ${entry.tileId}, which has no price, so it is given away free`,
      });
    }
  }
  for (const entry of merchant.buys) {
    if (!("tileId" in entry)) continue;
    const def = tilesById[entry.tileId];
    if (!def) {
      issues.push({ severity: "error", message: `buys "${entry.tileId}", which no tile is` });
    } else if (itemPrice(def) === 0) {
      issues.push({
        severity: "warn",
        message: `buys ${entry.tileId}, which has no price, so it is never bought`,
      });
    }
  }
  return issues;
}
