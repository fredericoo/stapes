import { carriedInstances, type Equipment } from "../app/game/equipment";
import { affordsRecipe } from "../app/game/craft";
import type { Depots } from "../app/game/depot";
import { capacityOf } from "../app/game/itemMoves";
import { carriedCash, carriedCount, planDeal, scaleTerms } from "../app/game/trade";
import type { BattlerDef } from "../app/lib/battler";
import { resolveCraft, type CraftRecipe } from "../app/lib/interactions";
import { resolveWorth } from "../app/lib/item";
import { openingState, resolveMerchant, stockCount, type MerchantState } from "../app/lib/merchant";
import { countOf, stow } from "../app/lib/piles";
import type { StatusDef } from "../app/lib/status";
import { resolveLight } from "../app/lib/tileResolve";
import type { TileDef } from "../app/lib/types";
import { forgeInputs, isLit } from "./arcane";
import { healing } from "./combat";
import { bestUpgrade, type Style, type Taste } from "./gear";
import { offersIn, type Offer } from "./shops";

/** Healing food a bot keeps rather than sells, and buys back up to when it runs low. */
export const FOOD_RESERVE = 4;

/**
 * An upgrade must add at least this much (damage a second, or defence) to be
 * worth a trip to the shop; anything less is a rounding difference between
 * two rungs.
 */
export const MIN_GAIN = 0.25;

/**
 * What one of a wanted thing no NPC buys or sells counts for, in the
 * currency, such as a skin or an unforged stone: little, but not nothing.
 */
export const UNPRICED_WORTH = 1;

export type Deal = { readonly offer: Offer; readonly amount: number; readonly why: string };

/**
 * One move at a depot: a thing out of the bag into the stash, or a thing out
 * of the stash tagged `tag` into the bag. `from` is its place in the bag's
 * contents or in the stash, as either is now.
 */
export type BankMove =
  | { readonly kind: "deposit"; readonly tileId: string; readonly from: number }
  | {
      readonly kind: "withdraw";
      readonly tileId: string;
      readonly from: number;
      readonly tag: string;
    };

/**
 * What a bot knows about the economy: every trade every NPC offers, read
 * from the tile catalogue, and what those trades make each thing worth to
 * this bot as it is now.
 */
export class Economy {
  readonly offers: readonly Offer[];
  readonly taste: Taste;
  /** Tiles with a recipe that turns something into food that heals, such as a fire. */
  readonly cookers: ReadonlySet<string>;
  private readonly forging: ReadonlySet<string>;

  constructor(
    readonly tilesById: Record<string, TileDef>,
    readonly statusDefs: Record<string, StatusDef>,
    style: Style,
  ) {
    this.offers = offersIn(tilesById);
    this.taste = { style, statusDefs };
    this.forging = forgeInputs(tilesById);
    this.cookers = new Set(
      Object.values(tilesById)
        .filter((def) => resolveCraft(def)?.recipes.some((recipe) => this.cooks(recipe)))
        .map((def) => def.id),
    );
  }

  /** The recipe at `crafter` that cooks something the bot carries into food, or null. */
  cookingRecipe(crafter: TileDef, equipment: Equipment): number | null {
    const recipes = resolveCraft(crafter)?.recipes ?? [];
    const index = recipes.findIndex(
      (recipe) => this.cooks(recipe) && affordsRecipe(this.tilesById, equipment, recipe),
    );
    return index === -1 ? null : index;
  }

  private cooks(recipe: CraftRecipe): boolean {
    return recipe.output.items.every((item) => {
      const def = this.tilesById[item.tileId];
      return def !== undefined && healing(def, this.statusDefs) > 0;
    });
  }

  /** Every gear offer that would make the bot better, best first. */
  upgrades(equipment: Equipment, body: BattlerDef): Array<{ offer: Offer; gain: number }> {
    const out: Array<{ offer: Offer; gain: number }> = [];
    for (const offer of this.offers) {
      const bought = soleGive(offer);
      const def = bought && this.tilesById[bought];
      const upgrade = def && bestUpgrade(def, equipment, this.tilesById, body, this.taste);
      if (upgrade && upgrade.gain >= MIN_GAIN) out.push({ offer, gain: upgrade.gain });
    }
    return out.sort((a, b) => b.gain - a.gain);
  }

  /**
   * The trades worth going to make now, most wanted first: every upgrade the
   * bot can pay for, then food when the bag holds less than half of
   * `FOOD_RESERVE`. The upgrade comes first because a bot that has just died
   * has no food and all its money in a depot: with food first it would take
   * the price of a weapon out of the stash and spend it on pies.
   */
  purchases(equipment: Equipment, body: BattlerDef): Deal[] {
    const out: Deal[] = [];
    for (const { offer } of this.upgrades(equipment, body)) {
      if (this.affordable(offer, equipment, 1) > 0) out.push({ offer, amount: 1, why: "upgrade" });
    }
    const food = this.foodCount(equipment);
    if (food < FOOD_RESERVE / 2) {
      for (const offer of this.foodOffers()) {
        const amount = this.affordable(offer, equipment, FOOD_RESERVE - food);
        if (amount > 0) out.push({ offer, amount, why: "food" });
      }
    }
    return out;
  }

  /**
   * The upgrade worth most for what it costs, which is what the bot saves
   * for when it can afford none.
   */
  savingFor(equipment: Equipment, body: BattlerDef): Offer | null {
    let best: Offer | null = null;
    let bestRatio = 0;
    for (const { offer, gain } of this.upgrades(equipment, body)) {
      const ratio = gain / Math.max(1, this.price(offer));
      if (ratio > bestRatio) {
        best = offer;
        bestRatio = ratio;
      }
    }
    return best;
  }

  /** Everything the bot carries and does not need that an NPC pays money for. */
  sales(equipment: Equipment, body: BattlerDef): Deal[] {
    const saving = this.savingFor(equipment, body);
    const out: Deal[] = [];
    for (const offer of this.offers) {
      if (!this.paysMoney(offer) || offer.take.length !== 1) continue;
      const side = offer.take[0]!;
      if (saving?.take.some((s) => s.tileId === side.tileId)) continue;
      const surplus = carriedCount(this.tilesById, equipment, side.tileId) - this.keep(side.tileId);
      const amount = this.affordable(offer, equipment, Math.floor(surplus / side.count));
      if (amount < Math.max(1, offer.min)) continue;
      out.push({ offer, amount, why: "sale" });
    }
    return out;
  }

  /**
   * What the bot would do at a depot as it is now, in order. With an upgrade
   * it can already pay for it does nothing, because the next thing to do is
   * buy it. Otherwise it takes out what completes the price of the best
   * upgrade it could then pay for, and with none of those it puts in the
   * money and upgrade inputs it carries. Death takes the bag and leaves the
   * depot. `sold` says whether the bot knows where an offer's NPC is: what
   * is taken out for a seller nobody has found would be put straight back.
   */
  bankMoves(
    equipment: Equipment,
    body: BattlerDef,
    depots: Depots,
    sold: (offer: Offer) => boolean,
  ): BankMove[] {
    const upgrades = this.upgrades(equipment, body);
    const reachable = upgrades.filter(({ offer }) => sold(offer));
    if (reachable.some(({ offer }) => this.affordable(offer, equipment, 1) > 0)) return [];
    for (const { offer } of reachable) {
      const withdrawal = this.withdrawalFor(offer, equipment, depots);
      if (withdrawal) return withdrawal;
    }
    const saved = new Set(upgrades.flatMap(({ offer }) => offer.take.map((side) => side.tileId)));
    const moves: BankMove[] = [];
    (equipment.bag?.contents ?? []).forEach(({ tileId }, from) => {
      if (this.isMoney(tileId) || saved.has(tileId)) moves.push({ kind: "deposit", tileId, from });
    });
    return moves;
  }

  /**
   * The piles to take out of one stash so that the bot can pay for `offer`,
   * or null when no stash completes the price or the bag has no room for
   * them. Whole piles move, so what is left over goes back in afterwards.
   */
  private withdrawalFor(offer: Offer, equipment: Equipment, depots: Depots): BankMove[] | null {
    const bag = equipment.bag;
    if (!bag) return null;
    const capacity = capacityOf(bag, this.tilesById);
    for (const [tag, stash] of Object.entries(depots)) {
      let contents = bag.contents ?? [];
      const moves: BankMove[] = [];
      const needs = [
        ...offer.take.map((side) => ({
          short: side.count - carriedCount(this.tilesById, equipment, side.tileId),
          each: (tileId: string) => (tileId === side.tileId ? 1 : 0),
        })),
        {
          short: offer.takeCash - carriedCash(this.tilesById, equipment),
          each: (tileId: string) => this.moneyWorth(tileId),
        },
      ];
      for (const need of needs) {
        let short = need.short;
        stash.forEach((instance, from) => {
          const each = need.each(instance.tileId);
          if (short <= 0 || each === 0) return;
          const stowed = stow(contents, instance, capacity, this.tilesById);
          if (!stowed) return;
          contents = stowed;
          short -= countOf(instance) * each;
          moves.push({ kind: "withdraw", tileId: instance.tileId, from, tag });
        });
      }
      if (moves.length === 0) continue;
      if (this.affordable(offer, { ...equipment, bag: { ...bag, contents } }, 1) > 0) return moves;
    }
    return null;
  }

  /** What `moves` put into the depot would be worth, in the currency. */
  depositWorth(equipment: Equipment, moves: readonly BankMove[]): number {
    const contents = equipment.bag?.contents ?? [];
    let worth = 0;
    for (const move of moves) {
      const instance = move.kind === "deposit" ? contents[move.from] : undefined;
      if (instance) worth += this.unitWorth(instance.tileId) * countOf(instance);
    }
    return worth;
  }

  /**
   * What is worth picking up off the floor, as a test on a tile id: money,
   * anything the bot is saving for, anything an NPC buys, anything it could
   * forge with, food while it has little, a light while it has none, and gear
   * better than what it wears that it does not already carry one of.
   * Built once for a decision, since it is asked of every thing in view.
   */
  wanted(equipment: Equipment, body: BattlerDef): (tileId: string) => boolean {
    const saving = new Set(this.savingFor(equipment, body)?.take.map((side) => side.tileId));
    const hungry = this.foodCount(equipment) < FOOD_RESERVE * 2;
    const dark = !isLit(equipment, this.tilesById, this.statusDefs, body.masteries);
    const carried = new Set(carriedInstances(equipment).map((instance) => instance.tileId));
    return (tileId) => {
      const def = this.tilesById[tileId];
      if (!def) return false;
      if (this.isMoney(tileId) || saving.has(tileId) || this.bought(tileId)) return true;
      if (this.forges(tileId)) return true;
      if (hungry && healing(def, this.statusDefs) > 0) return true;
      if (dark && resolveLight(def, {}) !== undefined) return true;
      if (carried.has(tileId)) return false;
      return (bestUpgrade(def, equipment, this.tilesById, body, this.taste)?.gain ?? 0) > 0;
    };
  }

  /**
   * What the bag a bot wears would be worth to get back after dying with it,
   * in the currency. Its contents are judged as the bot will be after
   * rebirth, wearing what it wore and an empty bag, so food counts while it
   * has none and spare gear counts only where it beats what is worn. A bag
   * the bot is reborn without, such as one bought, adds its price.
   */
  kitWorth(equipment: Equipment, body: BattlerDef): number {
    const bag = equipment.bag;
    if (!bag) return 0;
    const wanted = this.wanted({ ...equipment, bag: { ...bag, contents: [] } }, body);
    let worth = this.shopPrice(bag.tileId) ?? 0;
    for (const instance of bag.contents ?? []) {
      if (wanted(instance.tileId)) worth += this.unitWorth(instance.tileId) * countOf(instance);
    }
    return worth;
  }

  /** What an NPC pays for one, or charges for one, whichever is more, and at least `UNPRICED_WORTH`. */
  private unitWorth(tileId: string): number {
    if (this.isMoney(tileId)) return this.moneyWorth(tileId);
    return Math.max(UNPRICED_WORTH, this.salePrice(tileId), this.shopPrice(tileId) ?? 0);
  }

  /** The most money any NPC pays for one of these, or 0. */
  private salePrice(tileId: string): number {
    let best = 0;
    for (const offer of this.offers) {
      const side = offer.take.length === 1 ? offer.take[0]! : null;
      if (side?.tileId !== tileId || !this.paysMoney(offer)) continue;
      best = Math.max(best, offer.giveCash / side.count);
    }
    return best;
  }

  /** The cheapest any NPC sells one of these for, or null when none does. */
  private shopPrice(tileId: string): number | null {
    const prices = this.offers
      .filter((offer) => soleGive(offer) === tileId)
      .map((offer) => this.price(offer));
    return prices.length > 0 ? Math.min(...prices) : null;
  }

  /** What one of these turns into in cash: its worth when it is money, else what an NPC pays for it. */
  cashValue(tileId: string): number {
    return this.isMoney(tileId) ? this.moneyWorth(tileId) : this.salePrice(tileId);
  }

  /** Whether this tile is money: a tile with a worth. */
  isMoney(tileId: string): boolean {
    return this.moneyWorth(tileId) > 0;
  }

  /** What one of these is worth in cash, or 0 when it is not money. */
  moneyWorth(tileId: string): number {
    const def = this.tilesById[tileId];
    return def ? resolveWorth(def) : 0;
  }

  /** Whether this is a stone, or goes into making one. A bot keeps all of them. */
  forges(tileId: string): boolean {
    return this.forging.has(tileId);
  }

  /** Whether some NPC pays money for this. */
  bought(tileId: string): boolean {
    return this.offers.some(
      (offer) => this.paysMoney(offer) && offer.take.some((side) => side.tileId === tileId),
    );
  }

  /** What an offer costs: its cash, and one for every unit of anything else it takes. */
  price(offer: Offer): number {
    return offer.takeCash + offer.take.reduce((sum, side) => sum + side.count, 0);
  }

  /** How many times, up to `wanted`, the bot could make this trade with what it carries. */
  affordable(offer: Offer, equipment: Equipment, wanted: number): number {
    const most = Math.min(wanted, offer.max, this.merchantCan(offer));
    for (let amount = most; amount >= Math.max(1, offer.min); amount--) {
      const terms = scaleTerms(offer, amount);
      if (planDeal(this.tilesById, equipment, terms, mintNothing) !== null) return amount;
    }
    return 0;
  }

  /** What a bot last saw of each merchant's cash and stock, by the merchant's tile id. */
  private readonly merchants = new Map<string, MerchantState>();

  /** Records what an open trade window shows, so later plans ask for no more than is there. */
  noteMerchant(npcTileId: string, state: MerchantState) {
    this.merchants.set(npcTileId, state);
  }

  /**
   * How many times a merchant can make an offer: as many as its stock holds
   * of what it sells, or as its cash pays for what it buys. Until the bot has
   * seen the window it trusts the authored stock and cash.
   */
  private merchantCan(offer: Offer): number {
    if (!offer.merchant) return Infinity;
    const npc = this.tilesById[offer.npc];
    const authored = npc && resolveMerchant(npc);
    const state = this.merchants.get(offer.npc) ?? (authored ? openingState(authored) : null);
    if (!state) return 0;
    const sold = offer.give[0];
    if (sold) return Math.floor(stockCount(state.stock, sold.tileId) / sold.count);
    return offer.giveCash > 0 ? Math.floor(state.cash / offer.giveCash) : Infinity;
  }

  foodCount(equipment: Equipment): number {
    let count = 0;
    for (const instance of carriedInstances(equipment)) {
      const def = this.tilesById[instance.tileId];
      if (def && healing(def, this.statusDefs) > 0) count += countOf(instance);
    }
    return count;
  }

  /** Offers that sell food that heals, cheapest for the health first. */
  private foodOffers(): Offer[] {
    return this.offers
      .filter((offer) => {
        const tileId = soleGive(offer);
        const def = tileId ? this.tilesById[tileId] : undefined;
        return def !== undefined && healing(def, this.statusDefs) > 0;
      })
      .sort((a, b) => this.price(a) / this.healed(a) - this.price(b) / this.healed(b));
  }

  private healed(offer: Offer): number {
    const def = this.tilesById[soleGive(offer) ?? ""];
    return Math.max(1, def ? healing(def, this.statusDefs) : 0);
  }

  private paysMoney(offer: Offer): boolean {
    return offer.giveCash > 0 && offer.give.length === 0;
  }

  private keep(tileId: string): number {
    const def = this.tilesById[tileId];
    return def && healing(def, this.statusDefs) > 0 ? FOOD_RESERVE : 0;
  }
}

function soleGive(offer: Offer): string | null {
  return offer.give.length === 1 && offer.give[0]!.count === 1 ? offer.give[0]!.tileId : null;
}

export function mintNothing(): string {
  return "planned";
}
