import { join } from "node:path";
import { resolveItem, resolvePriceOverride } from "../../app/lib/item";
import {
  computedPrice,
  ITEM_CATEGORIES,
  itemCategory,
  itemPrice,
  type ItemCategory,
} from "../../app/lib/price";
import { shopTrades, shopWorth } from "../../app/lib/shopArbitrage";
import { normalizeTiles } from "../../app/lib/types";
import { choice, type Command, type Outcome, table, UsageError } from "./cli";

type Row = {
  id: string;
  category: ItemCategory;
  price: number;
  computed: number;
  authored: boolean;
  shop: number | null;
};

export const prices: Command = {
  name: "prices",
  summary: "list every item's price beside what the shops in its dialogs charge for it today",
  usage: "bun run verify prices [--category <name>] [--json]",
  options: { category: { type: "string" } },
  help: [
    ["--category <name>", `only one of: ${ITEM_CATEGORIES.join(", ")}`],
    ["--json", "print one JSON object instead of the table"],
  ],
  async run({ values, positionals }): Promise<Outcome> {
    if (positionals.length > 0) {
      throw new UsageError(`prices takes no arguments, and was given "${positionals.join(" ")}".`);
    }
    const only =
      values.category === undefined
        ? null
        : choice(values.category, "--category", ITEM_CATEGORIES, ITEM_CATEGORIES[0]);
    const file = join(import.meta.dir, "../../data/tiles.json");
    const tiles = normalizeTiles(JSON.parse(await Bun.file(file).text()));
    const today = shopWorth(shopTrades(tiles));

    const rows: Row[] = [];
    for (const def of tiles) {
      const item = resolveItem(def);
      const category = itemCategory(def);
      if (!item || !category || (only && category !== only)) continue;
      const shop = today.get(def.id);
      rows.push({
        id: def.id,
        category,
        price: itemPrice(def),
        computed: computedPrice(item),
        authored: resolvePriceOverride(def) !== null,
        shop: shop !== undefined && Number.isFinite(shop) && shop > 0 ? shop : null,
      });
    }
    rows.sort(
      (a, b) =>
        ITEM_CATEGORIES.indexOf(a.category) - ITEM_CATEGORIES.indexOf(b.category) ||
        a.price - b.price ||
        a.id.localeCompare(b.id),
    );

    const unpriced = rows.filter((row) => row.price === 0).map((row) => row.id);
    const header = ["item", "category", "price", "from", "shops today"];
    const body = rows
      .filter((row) => row.price > 0)
      .map((row) => [
        row.id,
        row.category,
        String(row.price),
        row.authored ? `authored (stats: ${row.computed})` : "stats",
        row.shop === null ? "" : String(row.shop),
      ]);
    const lines = [
      "shops today: the cheapest a dialog sells it for, or, where none sells it, the most one pays",
      "",
      table([header, ...body], [2, 4]),
    ];
    if (unpriced.length > 0) {
      lines.push("", `no price, so no merchant trades them: ${unpriced.join(", ")}`);
    }
    return { exitCode: 0, seed: null, json: { items: rows, unpriced }, text: lines.join("\n") };
  },
};
