import { isConditionGroup, type ConditionNode } from "./conditions";
import {
  anchorPath,
  commandAt,
  resolveDialog,
  walkCommands,
  type CommandPath,
  type DialogCondition,
  type DialogDef,
  type DialogTrade,
  type TradeSide,
} from "./dialog";
import { buyPrice, resolveMerchant, type MerchantDef } from "./merchant";
import { itemPrice } from "./price";
import type { TileDef } from "./types";

export type ShopTrade = {
  sellerId: string;
  take: readonly TradeSide[];
  give: readonly TradeSide[];
  takeCash: number;
  giveCash: number;
};

export type Arbitrage = {
  trade: ShopTrade;
  /** Gold a player is up by after one unit of this trade, counting items at their worth. */
  profit: number;
};

/**
 * Every scripted trade but a one-off, and one sale and one purchase for each
 * thing a merchant sells or buys.
 */
export function shopTrades(tiles: readonly TileDef[]): ShopTrade[] {
  return tiles.flatMap((def) => {
    const dialog = resolveDialog(def);
    const scripted = dialog
      ? walkCommands(dialog).flatMap(({ path, command }) =>
          command.kind === "request_trade" && !isOneOff(dialog, path, command)
            ? [toShopTrade(def.id, command)]
            : [],
        )
      : [];
    const merchant = resolveMerchant(def);
    return merchant ? [...scripted, ...merchantTrades(def.id, merchant, tiles)] : scripted;
  });
}

function merchantTrades(
  sellerId: string,
  merchant: MerchantDef,
  tiles: readonly TileDef[],
): ShopTrade[] {
  const byId = new Map(tiles.map((def) => [def.id, def]));
  const sells = merchant.stock.flatMap(({ tileId }) => {
    const def = byId.get(tileId);
    if (!def) return [];
    const give = [{ tileId, count: 1 }];
    return [{ sellerId, take: [], give, takeCash: itemPrice(def), giveCash: 0 }];
  });
  const buys = tiles.flatMap((def) => {
    const paid = buyPrice(merchant, def);
    if (paid === 0) return [];
    const take = [{ tileId: def.id, count: 1 }];
    return [{ sellerId, take, give: [], takeCash: 0, giveCash: paid }];
  });
  return [...sells, ...buys];
}

/**
 * A trade that tags the player when it goes through, and that no
 * conversation can reach again once the player has that tag. Any other
 * condition on the way is taken to go either way.
 */
function isOneOff(dialog: DialogDef, at: CommandPath, trade: DialogTrade): boolean {
  const tags = trade.traded.flatMap((command) => (command.kind === "tag" ? [command.tag] : []));
  return tags.some((tag) => !reachableWith(dialog, at, tag));
}

function reachableWith(dialog: DialogDef, target: CommandPath, tag: string): boolean {
  const wanted = target.join(".");
  const seen = new Set<string>();
  const queue: CommandPath[] = [[0]];
  while (queue.length > 0) {
    const pc = queue.pop()!;
    const key = pc.join(".");
    if (key === wanted) return true;
    if (seen.has(key)) continue;
    seen.add(key);
    const command = commandAt(dialog, pc);
    if (!command) {
      if (pc.length >= 3) queue.push(advance(pc.slice(0, -2)));
      continue;
    }
    if (command.kind === "exit") continue;
    if (command.kind === "goto") {
      const anchor = anchorPath(dialog, command.name);
      if (anchor) queue.push(anchor);
      continue;
    }
    if (command.kind === "if") {
      const held = holdsWithTag(command.when, tag);
      if (held !== false) queue.push([...pc, 0, 0]);
      if (held !== true) queue.push([...pc, 1, 0]);
      continue;
    }
    if (command.kind === "choices") {
      command.options.forEach((_, i) => queue.push([...pc, i, 0]));
      continue;
    }
    if (command.kind === "request_trade" || command.kind === "open_trade") {
      queue.push([...pc, 0, 0], [...pc, 1, 0]);
      continue;
    }
    queue.push(advance(pc));
  }
  return false;
}

function advance(pc: CommandPath): number[] {
  return [...pc.slice(0, -1), pc.at(-1)! + 1];
}

/** True or false when the tag alone settles the condition, null when it does not. */
function holdsWithTag(node: ConditionNode<DialogCondition>, tag: string): boolean | null {
  if (!isConditionGroup(node)) {
    return node.cond === "tagged" && node.tag === tag ? true : null;
  }
  const held = node.rules.map((rule) => holdsWithTag(rule, tag));
  const decisive = node.combinator === "and" ? false : true;
  let settled: boolean | null = held.includes(decisive) ? decisive : null;
  if (settled === null && held.every((h) => h === !decisive)) settled = !decisive;
  return settled === null || !node.not ? settled : !settled;
}

function toShopTrade(sellerId: string, trade: DialogTrade): ShopTrade {
  return {
    sellerId,
    take: trade.take,
    give: trade.give,
    takeCash: trade.takeCash ?? 0,
    giveCash: trade.giveCash ?? 0,
  };
}

/**
 * What one of each tile is worth to a player who can only trade with shops:
 * the cheapest a shop will hand it over for, or, for a tile no shop hands
 * over, the most a shop pays for it (0 when nobody does). A tile one shop
 * sells is priced from the worth of what that shop takes, so this settles
 * by repeating until nothing gets cheaper; a loop of trades that makes
 * something cheaper every pass never settles, so its tiles are marked
 * -Infinity, which every trade touching them turns into a reported profit.
 */
export function shopWorth(trades: readonly ShopTrade[]): Map<string, number> {
  const worth = new Map<string, number>();
  for (const trade of trades) {
    if (!isPlainSale(trade)) continue;
    const [side] = trade.take;
    worth.set(side!.tileId, Math.max(worth.get(side!.tileId) ?? 0, trade.giveCash / side!.count));
  }
  const handedOver = new Set(trades.flatMap((trade) => trade.give.map((side) => side.tileId)));
  for (const tileId of handedOver) worth.set(tileId, Infinity);

  const purchases = trades.filter((trade) => trade.give.length === 1);
  for (let pass = 0; pass <= handedOver.size; pass++) {
    if (!cheapenOnce(purchases, worth)) return worth;
  }
  for (const tileId of handedOver) worth.set(tileId, -Infinity);
  return worth;
}

function isPlainSale(trade: ShopTrade): boolean {
  return trade.give.length === 0 && trade.take.length === 1 && trade.giveCash > 0;
}

function cheapenOnce(purchases: readonly ShopTrade[], worth: Map<string, number>): boolean {
  let changed = false;
  for (const trade of purchases) {
    const [side] = trade.give;
    const price = (paidFor(trade, worth) - trade.giveCash) / side!.count;
    if (price >= (worth.get(side!.tileId) ?? 0)) continue;
    worth.set(side!.tileId, price);
    changed = true;
  }
  return changed;
}

function paidFor(trade: ShopTrade, worth: ReadonlyMap<string, number>): number {
  return trade.takeCash + sideWorth(trade.take, worth);
}

function sideWorth(sides: readonly TradeSide[], worth: ReadonlyMap<string, number>): number {
  return sides.reduce((sum, side) => sum + side.count * (worth.get(side.tileId) ?? 0), 0);
}

/**
 * Every trade a player comes out of ahead. When none does, the worth of a
 * player's bag plus their gold never rises by trading, so no run of buying
 * and selling between shops, in any order, ends with more than it began.
 */
export function findArbitrage(tiles: readonly TileDef[]): Arbitrage[] {
  const trades = shopTrades(tiles);
  const worth = shopWorth(trades);
  return trades.flatMap((trade) => {
    const profit = trade.giveCash + sideWorth(trade.give, worth) - paidFor(trade, worth);
    return profit > 0 || Number.isNaN(profit) ? [{ trade, profit }] : [];
  });
}
