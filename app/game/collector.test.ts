import { describe, expect, it } from "vitest";
import tilesJson from "../../data/tiles.json";
import { resolveDialog, walkCommands, type DialogTrade } from "../lib/dialog";
import { normalizeTiles, type TileDef } from "../lib/types";

const COLLECTOR_ID = "abel-strand";

const tiles = normalizeTiles(tilesJson as unknown[]);

/** Every tile a body takes for gold alone. */
function boughtBy(def: TileDef): Set<string> {
  const dialog = resolveDialog(def);
  if (!dialog) return new Set();
  const sales = walkCommands(dialog).flatMap(({ command }) => (isSale(command) ? [command] : []));
  return new Set(sales.map((sale) => sale.take[0]!.tileId));
}

function isSale(command: { kind: string }): command is DialogTrade {
  if (command.kind !== "request_trade") return false;
  const trade = command as DialogTrade;
  return trade.give.length === 0 && (trade.giveCash ?? 0) > 0 && trade.take.length === 1;
}

describe("the collector", () => {
  it("buys everything any other character buys for gold", () => {
    const collector = boughtBy(tiles.find((def) => def.id === COLLECTOR_ID)!);
    const elsewhere = new Set(
      tiles.filter((def) => def.id !== COLLECTOR_ID).flatMap((def) => [...boughtBy(def)]),
    );
    const missing = [...elsewhere].filter((tileId) => !collector.has(tileId));
    expect(missing).toEqual([]);
  });
});
