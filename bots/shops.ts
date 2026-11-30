import type { Conversation, TalkAction } from "../app/game/dialogRuntime";
import { carriedInstances, type Equipment } from "../app/game/equipment";
import {
  buyPrice,
  resolveMerchant,
  stockCount,
  type Deal,
  type DealItem,
} from "../app/lib/merchant";
import { countOf } from "../app/lib/piles";
import { itemPrice } from "../app/lib/price";
import { waitingOn } from "../app/game/dialogRuntime";
import {
  anchorPath,
  resolveDialog,
  walkCommands,
  type CommandPath,
  type DialogCommand,
  type DialogDef,
  type TradeSide,
  MAX_DIALOG_AMOUNT,
} from "../app/lib/dialog";
import type { TileDef } from "../app/lib/types";

/**
 * One trade an NPC offers, found by reading its dialog from the tile
 * catalogue. `path` is where the `request_trade` sits in the script, which is
 * also the counter a conversation stops at while waiting on it.
 */
export type Offer = {
  readonly npc: string;
  readonly npcName: string;
  readonly path: CommandPath;
  readonly take: readonly TradeSide[];
  readonly give: readonly TradeSide[];
  readonly takeCash: number;
  readonly giveCash: number;
  readonly min: number;
  readonly max: number;
  /** Made through the trade window rather than a scripted `request_trade`. */
  readonly merchant?: true;
};

const offersByCatalogue = new WeakMap<Record<string, TileDef>, readonly Offer[]>();

/** Every trade every NPC in the catalogue offers. */
export function offersIn(tilesById: Record<string, TileDef>): readonly Offer[] {
  const cached = offersByCatalogue.get(tilesById);
  if (cached) return cached;
  const offers: Offer[] = [];
  for (const def of Object.values(tilesById)) {
    const dialog = resolveDialog(def);
    if (!dialog) continue;
    for (const { path, command } of walkCommands(dialog)) {
      if (command.kind !== "request_trade") continue;
      offers.push({
        npc: def.id,
        npcName: def.name,
        path,
        take: command.take,
        give: command.give,
        takeCash: command.takeCash ?? 0,
        giveCash: command.giveCash ?? 0,
        min: command.min,
        max: command.max,
      });
    }
    offers.push(...merchantOffers(def, dialog, tilesById));
  }
  offersByCatalogue.set(tilesById, offers);
  return offers;
}

/**
 * A merchant's trade window as offers of one thing each way: each thing in
 * its authored stock for its price, and each thing it buys for what it pays.
 * The stock read is the authored one, so a bot may walk to a merchant that
 * has since sold out, and is refused there.
 */
function merchantOffers(
  def: TileDef,
  dialog: DialogDef,
  tilesById: Record<string, TileDef>,
): Offer[] {
  const merchant = resolveMerchant(def);
  const window = walkCommands(dialog).find(({ command }) => command.kind === "open_trade");
  if (!merchant || !window) return [];
  const base = { npc: def.id, npcName: def.name, path: window.path, merchant: true as const };
  const sells = [...new Set(merchant.stock.map((entry) => entry.tileId))].flatMap((tileId) => {
    const sold = tilesById[tileId];
    if (!sold) return [];
    const max = stockCount(merchant.stock, tileId);
    const give = [{ tileId, count: 1 }];
    return [{ ...base, take: [], give, takeCash: itemPrice(sold), giveCash: 0, min: 1, max }];
  });
  const buys = Object.values(tilesById).flatMap((bought) => {
    const paid = buyPrice(merchant, bought);
    if (paid === 0) return [];
    const take = [{ tileId: bought.id, count: 1 }];
    return [
      { ...base, take, give: [], takeCash: 0, giveCash: paid, min: 1, max: MAX_DIALOG_AMOUNT },
    ];
  });
  return [...sells, ...buys];
}

/** The deal that makes a merchant offer `amount` times, paying with what the bot carries. */
export function dealFor(offer: Offer, amount: number, equipment: Equipment): Deal {
  const items: DealItem[] = [];
  for (const side of offer.take) {
    let owed = side.count * amount;
    for (const held of carriedInstances(equipment)) {
      if (owed === 0) break;
      if (held.tileId !== side.tileId || (held.contents?.length ?? 0) > 0) continue;
      const count = Math.min(owed, countOf(held));
      items.push({ itemId: held.id, count });
      owed -= count;
    }
  }
  return {
    mine: { items, cash: offer.takeCash * amount },
    theirs: {
      items: offer.give.map((side) => ({ tileId: side.tileId, count: side.count * amount })),
      cash: offer.giveCash * amount,
    },
  };
}

/**
 * The next thing to say to an NPC to reach the trade at `target` and make it
 * `amount` times, or `close` when the script cannot lead there from where the
 * conversation is. A different trade is cancelled, and a menu is answered
 * with the option that leads to the target.
 */
export function nextTalk(
  dialog: DialogDef,
  conversation: Conversation,
  target: CommandPath,
  amount: number,
  deal: () => Deal,
): TalkAction {
  const waiting = waitingOn(dialog, conversation);
  if (!waiting) return { kind: "close" };
  if (waiting.kind === "request_trade") {
    return samePath(conversation.pc, target) ? { kind: "trade", amount } : { kind: "cancel" };
  }
  if (waiting.kind === "open_trade") {
    return samePath(conversation.pc, target) ? { kind: "deal", deal: deal() } : { kind: "cancel" };
  }
  const options = waiting.options;
  for (let index = 0; index < options.length; index++) {
    const branch = [...conversation.pc, index];
    if (startsWith(target, branch)) return { kind: "choose", index };
  }
  for (let index = 0; index < options.length; index++) {
    const branch = [...conversation.pc, index];
    if (leadsTo(dialog, options[index]!.then, branch, target)) return { kind: "choose", index };
  }
  return { kind: "close" };
}

/**
 * Whether running `list` (at `listPath`) can arrive at `target` through a
 * `goto`. Only the first jump is followed: a script whose menu is reached by
 * a chain of jumps is answered by `close`, which ends the visit rather than
 * looping on it.
 */
function leadsTo(
  dialog: DialogDef,
  list: readonly DialogCommand[],
  listPath: CommandPath,
  target: CommandPath,
): boolean {
  for (let index = 0; index < list.length; index++) {
    const command = list[index]!;
    if (startsWith(target, [...listPath, index])) return true;
    if (command.kind !== "goto") continue;
    const anchor = anchorPath(dialog, command.name);
    if (!anchor) return false;
    const parent = anchor.slice(0, -1);
    const at = anchor[anchor.length - 1]!;
    return startsWith(target, parent) && (target[parent.length] ?? -1) > at;
  }
  return false;
}

function startsWith(path: CommandPath, prefix: CommandPath): boolean {
  if (prefix.length > path.length) return false;
  return prefix.every((step, i) => path[i] === step);
}

function samePath(a: CommandPath, b: CommandPath): boolean {
  return a.length === b.length && startsWith(a, b);
}
