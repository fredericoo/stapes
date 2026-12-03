import { denominations, splitCash } from "../lib/cash";
import type { DialogTrade, TradeSide, TradeTerms } from "../lib/dialog";
import { resolveContainer, resolveWorth } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import { countOf, fuses, stow, withCount } from "../lib/piles";
import {
  addToStock,
  agrees,
  buyPrice,
  buysBack,
  isEmptyDeal,
  takeFromStock,
  type Appraisal,
  type Deal,
  type MerchantDef,
  type MerchantState,
  type StockEntry,
} from "../lib/merchant";
import { itemPrice } from "../lib/price";
import type { TileDef } from "../lib/types";
import {
  carriedInstances,
  EQUIPMENT_SLOTS,
  handAccepts,
  handHasRoomFor,
  type Equipment,
  type Hand,
} from "./equipment";
import { capacityOf } from "./itemMoves";
import { carriesSoulbound } from "./binding";
import { isRuneSlot, RUNE_SLOTS } from "../lib/kit";

type Place = { holder: keyof Equipment } | { holder: "weapon" | "offhand" | "bag"; index: number };

const HAND_HOLDERS: readonly Hand[] = ["weapon", "offhand"];

/** The rune belt changes only at a rune forge, so a trade neither counts nor takes what is on it. */
const WORN_HOLDERS = EQUIPMENT_SLOTS.filter(
  (slot) => slot !== "weapon" && slot !== "offhand" && !isRuneSlot(slot),
);

/** Nothing on the rune belt, and nothing soulbound, which never leaves its carrier. */
function tradeable(tilesById: Record<string, TileDef>, equipment: Equipment): ItemInstance[] {
  const offBelt = { ...equipment };
  for (const slot of RUNE_SLOTS) offBelt[slot] = null;
  return carriedInstances(offBelt).filter((held) => !carriesSoulbound(held, tilesById));
}

export function carriedCount(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  tileId: string,
): number {
  let total = 0;
  for (const instance of tradeable(tilesById, equipment)) {
    if (instance.tileId !== tileId) continue;
    if (isContainer(tilesById, instance.tileId)) continue;
    total += countOf(instance);
  }
  return total;
}

/** The worth of everything carried that has one. */
export function carriedCash(tilesById: Record<string, TileDef>, equipment: Equipment): number {
  let total = 0;
  for (const instance of tradeable(tilesById, equipment)) {
    const def = tilesById[instance.tileId];
    if (!def || isContainer(tilesById, instance.tileId)) continue;
    total += countOf(instance) * resolveWorth(def);
  }
  return total;
}

export function planTrade(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  take: readonly TradeSide[],
  give: readonly TradeSide[],
  mintId: () => string,
): Equipment | null {
  let kit: Equipment | null = equipment;
  for (const side of take) {
    kit = takeUnits(tilesById, kit, side);
    if (!kit) return null;
  }
  return giveSides(tilesById, kit, give, mintId);
}

/** `planTrade` with the cash a trade takes paid first and the cash it gives handed over last. */
export function planDeal(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  terms: TradeTerms,
  mintId: () => string,
): Equipment | null {
  const paid = terms.takeCash ? payCash(tilesById, equipment, terms.takeCash, mintId) : equipment;
  if (!paid) return null;
  const traded = planTrade(tilesById, paid, terms.take, terms.give, mintId);
  if (!traded || !terms.giveCash) return traded;
  return giveSides(tilesById, traded, splitCash(tilesById, terms.giveCash), mintId);
}

export function scaleTerms(terms: TradeTerms, amount: number): TradeTerms {
  const times = (side: TradeSide) => ({ tileId: side.tileId, count: side.count * amount });
  return {
    take: terms.take.map(times),
    give: terms.give.map(times),
    ...(terms.takeCash ? { takeCash: terms.takeCash * amount } : {}),
    ...(terms.giveCash ? { giveCash: terms.giveCash * amount } : {}),
  };
}

function giveSides(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  give: readonly TradeSide[],
  mintId: () => string,
): Equipment | null {
  let kit: Equipment | null = equipment;
  for (const side of give) {
    for (let i = 0; i < side.count; i++) {
      kit = giveUnit(tilesById, kit, { id: mintId(), tileId: side.tileId });
      if (!kit) return null;
    }
  }
  return kit;
}

/**
 * Pays with the largest coins that do not overshoot, then, if that falls
 * short, breaks the smallest coin worth more than what is still owed and
 * gives the difference back. Whatever is left unpaid after the first pass is
 * less than every coin still carried, so one coin always settles it.
 */
function payCash(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  amount: number,
  mintId: () => string,
): Equipment | null {
  let kit = equipment;
  let owed = amount;
  for (const { tileId, worth } of denominations(tilesById)) {
    const units = Math.min(Math.floor(owed / worth), carriedCount(tilesById, kit, tileId));
    if (units === 0) continue;
    const paid = takeUnits(tilesById, kit, { tileId, count: units });
    if (!paid) return null;
    kit = paid;
    owed -= units * worth;
  }
  if (owed === 0) return kit;
  const carried = kit;
  const broken = [...denominations(tilesById)]
    .reverse()
    .find(({ tileId, worth }) => worth > owed && carriedCount(tilesById, carried, tileId) > 0);
  if (!broken) return null;
  const paid = takeUnits(tilesById, kit, { tileId: broken.tileId, count: 1 });
  if (!paid) return null;
  return giveSides(tilesById, paid, splitCash(tilesById, broken.worth - owed), mintId);
}

/**
 * The price caps the scan, then each amount below it is planned in full, since
 * room for what is given is not monotone: paying can empty a square.
 */
export function largestTradeAmount(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  trade: TradeTerms & Pick<DialogTrade, "min" | "max">,
  mintId: () => string,
): number | null {
  let ceiling = trade.max;
  for (const side of trade.take) {
    const affordable = Math.floor(carriedCount(tilesById, equipment, side.tileId) / side.count);
    ceiling = Math.min(ceiling, affordable);
  }
  if (trade.takeCash) {
    ceiling = Math.min(ceiling, Math.floor(carriedCash(tilesById, equipment) / trade.takeCash));
  }
  for (let amount = ceiling; amount >= trade.min; amount--) {
    if (planDeal(tilesById, equipment, scaleTerms(trade, amount), mintId)) return amount;
  }
  return null;
}

export function hasRoomFor(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  side: TradeSide,
  mintId: () => string,
): boolean {
  return planTrade(tilesById, equipment, [], [side], mintId) !== null;
}

function sources(equipment: Equipment): Place[] {
  /**
   * Every square `carriedCount` counts, or a price it reports as met could
   * still fail to be paid — a glowing pile worn in the charm slot is one.
   */
  const places: Place[] = [...HAND_HOLDERS, ...WORN_HOLDERS].map((holder) => ({ holder }));
  for (const holder of ["bag", "weapon", "offhand"] as const) {
    const contents = equipment[holder]?.contents ?? [];
    /**
     * Last to first, so emptying one square as it is taken from never shifts
     * the index of a square still to be read.
     */
    for (let index = contents.length - 1; index >= 0; index--) {
      places.push({ holder, index });
    }
  }
  return places;
}

function takeUnits(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  side: TradeSide,
): Equipment | null {
  if (isContainer(tilesById, side.tileId)) return null;
  let kit = equipment;
  let remaining = side.count;
  for (const place of sources(equipment)) {
    if (remaining === 0) break;
    const held = at(kit, place);
    if (!held || held.tileId !== side.tileId) continue;
    if (carriesSoulbound(held, tilesById)) continue;
    const taken = Math.min(countOf(held), remaining);
    const left = countOf(held) - taken;
    kit = put(kit, place, left === 0 ? null : withCount(held, left));
    remaining -= taken;
  }
  return remaining === 0 ? kit : null;
}

function giveUnit(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  unit: ItemInstance,
): Equipment | null {
  const def = tilesById[unit.tileId];
  if (!def) return null;
  if (resolveContainer(def)) return carryContainer(tilesById, equipment, unit, def);
  for (const holder of ["bag", "weapon", "offhand"] as const) {
    const stowed = stowIn(tilesById, equipment, holder, unit);
    if (stowed) return stowed;
  }
  for (const hand of ["offhand", "weapon"] as const) {
    const held = holdIn(tilesById, equipment, hand, unit, def);
    if (held) return held;
  }
  return null;
}

/**
 * Nothing nests, so a given container goes on the back when the bag slot is
 * free and into an empty hand otherwise — never into another container.
 */
function carryContainer(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  unit: ItemInstance,
  def: TileDef,
): Equipment | null {
  if (!equipment.bag) return { ...equipment, bag: unit };
  for (const hand of ["offhand", "weapon"] as const) {
    if (equipment[hand]) continue;
    const held = holdIn(tilesById, equipment, hand, unit, def);
    if (held) return held;
  }
  return null;
}

function stowIn(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  holder: "bag" | Hand,
  unit: ItemInstance,
): Equipment | null {
  const container = equipment[holder];
  if (!container || !isContainer(tilesById, container.tileId)) return null;
  const contents = stow(
    container.contents ?? [],
    unit,
    capacityOf(container, tilesById),
    tilesById,
  );
  if (!contents) return null;
  return { ...equipment, [holder]: { ...container, contents } };
}

function holdIn(
  tilesById: Record<string, TileDef>,
  equipment: Equipment,
  hand: Hand,
  unit: ItemInstance,
  def: TileDef,
): Equipment | null {
  const held = equipment[hand];
  if (held) {
    if (!fuses(held, unit, tilesById)) return null;
    return { ...equipment, [hand]: withCount(held, countOf(held) + countOf(unit)) };
  }
  if (!handAccepts(def)) return null;
  if (!handHasRoomFor(equipment, tilesById, hand, def)) return null;
  return { ...equipment, [hand]: unit };
}

function at(equipment: Equipment, place: Place): ItemInstance | null {
  if (!("index" in place)) return equipment[place.holder];
  return equipment[place.holder]?.contents?.[place.index] ?? null;
}

function put(equipment: Equipment, place: Place, instance: ItemInstance | null): Equipment {
  if (!("index" in place)) return { ...equipment, [place.holder]: instance };
  const holder = equipment[place.holder]!;
  const contents = holder.contents ?? [];
  const next = instance
    ? contents.map((held, i) => (i === place.index ? instance : held))
    : contents.filter((_, i) => i !== place.index);
  return { ...equipment, [place.holder]: { ...holder, contents: next } };
}

function isContainer(tilesById: Record<string, TileDef>, tileId: string): boolean {
  const def = tilesById[tileId];
  return def != null && resolveContainer(def) != null;
}

export type DealRefusal =
  | "empty"
  | "not-carried"
  | "not-bought"
  | "not-empty"
  | "soulbound"
  | "out-of-stock"
  | "merchant-cash"
  | "your-cash"
  | "nothing-back"
  | "not-worth-it"
  | "no-room";

export type DealOutcome =
  | { ok: true; appraisal: Appraisal; equipment: Equipment; state: MerchantState }
  | { ok: false; appraisal: Appraisal; refusal: DealRefusal };

/**
 * Checks a deal in the order a player would fix it: what is on each side,
 * then whether the merchant agrees to the values, then whether the result
 * fits. The kit is planned the way `planDeal` plans one: everything handed
 * over leaves first, so a square it empties takes what comes back.
 */
export function settleDeal(
  tilesById: Record<string, TileDef>,
  merchant: MerchantDef,
  state: MerchantState,
  equipment: Equipment,
  deal: Deal,
  mintId: () => string,
): DealOutcome {
  const appraisal = appraise(tilesById, merchant, deal, equipment);
  const refuse = (refusal: DealRefusal): DealOutcome => ({ ok: false, appraisal, refusal });
  if (isEmptyDeal(deal)) return refuse("empty");

  let kit: Equipment | null = equipment;
  const sold: StockEntry[] = [];
  for (const line of deal.mine.items) {
    const held = carriedInstances(kit).find((instance) => instance.id === line.itemId);
    if (!held || countOf(held) < line.count) return refuse("not-carried");
    const def = tilesById[held.tileId];
    if (carriesSoulbound(held, tilesById)) return refuse("soulbound");
    if (!def || buyPrice(merchant, def) === 0) return refuse("not-bought");
    if ((held.contents?.length ?? 0) > 0) return refuse("not-empty");
    kit = takeInstance(kit, line.itemId, line.count);
    if (!kit) return refuse("not-carried");
    sold.push({ tileId: held.tileId, count: line.count });
  }
  const left = takeFromStock(state.stock, deal.theirs.items);
  if (!left) return refuse("out-of-stock");
  if (deal.theirs.cash > state.cash) return refuse("merchant-cash");
  if (deal.mine.cash > carriedCash(tilesById, kit)) return refuse("your-cash");
  if (deal.theirs.items.length === 0 && deal.theirs.cash === 0) return refuse("nothing-back");
  if (!agrees(appraisal)) return refuse("not-worth-it");

  if (deal.mine.cash > 0) kit = payCash(tilesById, kit, deal.mine.cash, mintId);
  if (kit) kit = giveSides(tilesById, kit, deal.theirs.items, mintId);
  if (kit && deal.theirs.cash > 0) {
    kit = giveSides(tilesById, kit, splitCash(tilesById, deal.theirs.cash), mintId);
  }
  if (!kit) return refuse("no-room");

  const cash = state.cash + deal.mine.cash - deal.theirs.cash;
  const stock = buysBack(merchant) ? addToStock(left, sold) : left;
  return { ok: true, appraisal, equipment: kit, state: { cash, stock } };
}

/** An item the merchant does not buy, or one not carried, counts nothing. */
export function appraise(
  tilesById: Record<string, TileDef>,
  merchant: MerchantDef,
  deal: Deal,
  carried: Equipment,
): Appraisal {
  const held = carriedInstances(carried);
  let mine = deal.mine.cash;
  for (const line of deal.mine.items) {
    const tileId = held.find((instance) => instance.id === line.itemId)?.tileId;
    const def = tileId ? tilesById[tileId] : undefined;
    if (def) mine += line.count * buyPrice(merchant, def);
  }
  let theirs = deal.theirs.cash;
  for (const line of deal.theirs.items) {
    const def = tilesById[line.tileId];
    if (def) theirs += line.count * itemPrice(def);
  }
  return { mine, theirs };
}

function takeInstance(equipment: Equipment, itemId: string, count: number): Equipment | null {
  for (const place of sources(equipment)) {
    const held = at(equipment, place);
    if (held?.id !== itemId) continue;
    const left = countOf(held) - count;
    if (left < 0) return null;
    return put(equipment, place, left === 0 ? null : withCount(held, left));
  }
  return null;
}
