import { describe, expect, it } from "vitest";
import { DEFAULT_CONTAINER } from "../lib/item";
import type { ItemInstance } from "../lib/itemInstance";
import type { TileDef } from "../lib/types";
import { emptyEquipment, type Equipment } from "./equipment";
import {
  carriedCash,
  carriedCount,
  hasRoomFor,
  largestTradeAmount,
  planDeal,
  planTrade,
  settleDeal,
} from "./trade";
import { openingState, type Deal, type MerchantDef } from "../lib/merchant";
import { tile as baseTile } from "../lib/testTile";

function tile(partial: Record<string, unknown> & Pick<TileDef, "id">): TileDef {
  return baseTile({ kind: "item", intangible: true, ...partial });
}

const shard = tile({ id: "shard", interactions: { item: { type: "artifact", pile: 99 } } });
const bottle = tile({ id: "bottle", interactions: { item: { type: "artifact", pile: 12 } } });
const potion = tile({
  id: "potion",
  interactions: { item: { type: "consumable", label: "Drink", hp: 0, pile: 4 } },
});
const sword = tile({
  id: "sword",
  interactions: {
    item: {
      type: "weapon",
      damage: 1,
      def: 0,
      accuracy: 100,
      variance: 0,
      spd: 50,
      mastery: "sharp",
    },
  },
});
const bag = tile({ id: "bag", interactions: { item: { ...DEFAULT_CONTAINER, size: 2 } } });

const tilesById: Record<string, TileDef> = Object.fromEntries(
  [shard, bottle, potion, sword, bag].map((def) => [def.id, def]),
);

let minted = 0;
const mint = () => `itm_${++minted}`;

function pile(tileId: string, count?: number): ItemInstance {
  return count && count > 1 ? { id: mint(), tileId, count } : { id: mint(), tileId };
}

function wearing(contents: ItemInstance[], rest: Partial<Equipment> = {}): Equipment {
  return { ...emptyEquipment(), bag: { id: "itm_bag", tileId: "bag", contents }, ...rest };
}

function tally(kit: Equipment) {
  const name = (i: ItemInstance | null) =>
    i ? (i.count ? `${i.tileId}x${i.count}` : i.tileId) : null;
  return {
    weapon: name(kit.weapon),
    offhand: name(kit.offhand),
    bag: kit.bag?.contents?.map(name) ?? null,
    weaponBag: kit.weapon?.contents?.map(name),
    offhandBag: kit.offhand?.contents?.map(name),
  };
}

describe("counting what is carried", () => {
  it("sums piles across the bag, the hands, and a bag in a hand", () => {
    const kit = wearing([pile("shard", 5)], {
      weapon: pile("shard", 3),
      offhand: { id: mint(), tileId: "bag", contents: [pile("shard", 6)] },
    });
    expect(carriedCount(tilesById, kit, "shard")).toBe(14);
  });

  it("never counts a container", () => {
    expect(carriedCount(tilesById, wearing([]), "bag")).toBe(0);
  });
});

describe("paying", () => {
  it("takes from one pile, leaving the rest", () => {
    const kit = planTrade(
      tilesById,
      wearing([pile("shard", 20)]),
      [{ tileId: "shard", count: 14 }],
      [],
      mint,
    );
    expect(tally(kit!).bag).toEqual(["shardx6"]);
  });

  it("peels across several piles, hands first, and empties what it drains", () => {
    const kit = wearing([pile("shard", 5), pile("sword")], {
      weapon: pile("shard", 3),
      offhand: { id: mint(), tileId: "bag", contents: [pile("shard", 6), pile("bottle")] },
    });
    const paid = planTrade(tilesById, kit, [{ tileId: "shard", count: 12 }], [], mint)!;
    expect(tally(paid)).toMatchObject({
      weapon: null,
      bag: ["sword"],
      offhandBag: ["shardx2", "bottle"],
    });
  });

  it("takes from a pile worn in the charm slot, since that is counted as carried", () => {
    const kit = wearing([], { charm: pile("shard", 15) });
    expect(carriedCount(tilesById, kit, "shard")).toBe(15);
    const paid = planTrade(tilesById, kit, [{ tileId: "shard", count: 15 }], [], mint)!;
    expect(paid.charm).toBeNull();
  });

  it("refuses when short, and the kit is untouched", () => {
    const kit = wearing([pile("shard", 13)]);
    expect(planTrade(tilesById, kit, [{ tileId: "shard", count: 14 }], [], mint)).toBeNull();
  });

  it("refuses to take a container, however many are carried", () => {
    const kit = wearing([], { offhand: { id: mint(), tileId: "bag", contents: [] } });
    expect(planTrade(tilesById, kit, [{ tileId: "bag", count: 1 }], [], mint)).toBeNull();
  });
});

describe("being paid", () => {
  it("pours onto a pile already carried, needing no square", () => {
    const kit = wearing([pile("shard", 5), pile("sword")]);
    const paid = planTrade(tilesById, kit, [], [{ tileId: "shard", count: 2 }], mint)!;
    expect(tally(paid).bag).toEqual(["shardx7", "sword"]);
  });

  it("lands where the payment came from", () => {
    const kit = wearing([pile("sword"), pile("shard", 14)]);
    const done = planTrade(
      tilesById,
      kit,
      [{ tileId: "shard", count: 14 }],
      [{ tileId: "potion", count: 1 }],
      mint,
    )!;
    expect(tally(done).bag).toEqual(["sword", "potion"]);
  });

  it("overflows into a bag held in a hand, then the hands", () => {
    const kit = wearing([pile("sword"), pile("sword")], {
      weapon: { id: mint(), tileId: "bag", contents: [pile("sword")] },
    });
    const paid = planTrade(tilesById, kit, [], [{ tileId: "bottle", count: 3 }], mint)!;
    expect(tally(paid)).toMatchObject({
      weaponBag: ["sword", "bottlex3"],
      offhand: null,
    });
    const more = planTrade(tilesById, paid, [], [{ tileId: "bottle", count: 12 }], mint)!;
    expect(tally(more)).toMatchObject({
      weaponBag: ["sword", "bottlex12"],
      offhand: "bottlex3",
    });
  });

  it("refuses when anything would have nowhere to go, and gives nothing", () => {
    const kit = wearing([pile("sword"), pile("sword")], {
      weapon: pile("sword"),
      offhand: pile("sword"),
    });
    expect(planTrade(tilesById, kit, [], [{ tileId: "bottle", count: 1 }], mint)).toBeNull();
    expect(hasRoomFor(tilesById, kit, { tileId: "bottle", count: 1 }, mint)).toBe(false);
  });

  it("gives a container onto an empty back first", () => {
    const paid = planTrade(tilesById, emptyEquipment(), [], [{ tileId: "bag", count: 1 }], mint)!;
    expect(paid.bag?.tileId).toBe("bag");
  });

  it("gives a container into an empty hand when a bag is already worn, never inside it", () => {
    const kit = wearing([], { offhand: pile("sword") });
    const paid = planTrade(tilesById, kit, [], [{ tileId: "bag", count: 1 }], mint)!;
    expect(tally(paid)).toMatchObject({ weapon: "bag", offhand: "sword", bag: [] });
  });

  it("refuses a container when the back and both hands are taken", () => {
    const kit = wearing([], { weapon: pile("sword"), offhand: pile("sword") });
    expect(planTrade(tilesById, kit, [], [{ tileId: "bag", count: 1 }], mint)).toBeNull();
  });

  it("refuses a tile the catalogue does not hold", () => {
    expect(
      planTrade(tilesById, wearing([]), [], [{ tileId: "nothing", count: 1 }], mint),
    ).toBeNull();
  });

  it("answers room for a whole count, not one", () => {
    const kit = wearing([pile("sword")]);
    expect(hasRoomFor(tilesById, kit, { tileId: "potion", count: 4 }, mint)).toBe(true);
    expect(hasRoomFor(tilesById, kit, { tileId: "sword", count: 4 }, mint)).toBe(false);
  });
});

describe("the largest amount a player can trade", () => {
  const swordForShards = {
    take: [{ tileId: "shard", count: 3 }],
    give: [{ tileId: "sword", count: 1 }],
    min: 1,
    max: 10,
  };

  it("stops at what the player can pay for", () => {
    const kit = wearing([pile("shard", 7)]);
    const trade = { ...swordForShards, give: [{ tileId: "shard", count: 1 }] };
    expect(largestTradeAmount(tilesById, kit, trade, mint)).toBe(2);
  });

  it("stops at what the player has room for", () => {
    const kit = wearing([pile("shard", 99)]);
    expect(largestTradeAmount(tilesById, kit, swordForShards, mint)).toBe(3);
  });

  it("stops at the trade's own ceiling", () => {
    const kit = wearing([pile("shard", 99)]);
    const trade = { ...swordForShards, give: [{ tileId: "shard", count: 1 }], max: 4 };
    expect(largestTradeAmount(tilesById, kit, trade, mint)).toBe(4);
  });

  it("answers nothing when even the floor is out of reach", () => {
    const kit = wearing([pile("shard", 2)]);
    expect(largestTradeAmount(tilesById, kit, swordForShards, mint)).toBeNull();
  });
});

describe("paying and being paid in cash", () => {
  const coin = tile({
    id: "coin",
    interactions: { item: { type: "artifact", pile: 100, worth: 1 } },
  });
  const bar = tile({
    id: "bar",
    interactions: { item: { type: "artifact", pile: 100, worth: 100 } },
  });
  const gem = tile({
    id: "gem",
    interactions: { item: { type: "artifact", pile: 10, worth: 1000 } },
  });
  const purse = tile({ id: "bag", interactions: { item: { ...DEFAULT_CONTAINER, size: 4 } } });
  const catalogue: Record<string, TileDef> = Object.fromEntries(
    [coin, bar, gem, purse, sword, shard].map((def) => [def.id, def]),
  );
  const paying = (takeCash: number) => ({ take: [], give: [], takeCash });

  it("counts cash as the worth of every coin carried, and nothing else", () => {
    const kit = wearing([pile("coin", 20), pile("bar", 3), pile("shard", 50)]);
    expect(carriedCash(catalogue, kit)).toBe(320);
  });

  it("pays with the largest coins that do not overshoot", () => {
    const kit = wearing([pile("coin", 50), pile("bar", 3)]);
    const paid = planDeal(catalogue, kit, paying(230), mint)!;
    expect(tally(paid).bag).toEqual(["coinx20", "bar"]);
  });

  it("breaks a larger coin and gives the change back in the fewest coins", () => {
    const kit = wearing([pile("gem")]);
    const paid = planDeal(catalogue, kit, paying(14), mint)!;
    expect(tally(paid).bag).toEqual(["barx9", "coinx86"]);
  });

  it("refuses a price above everything carried is worth", () => {
    const kit = wearing([pile("coin", 99), pile("bar", 2)]);
    expect(planDeal(catalogue, kit, paying(300), mint)).toBeNull();
  });

  it("gives cash in the fewest coins", () => {
    const paid = planDeal(catalogue, wearing([]), { take: [], give: [], giveCash: 2_150 }, mint)!;
    expect(tally(paid).bag).toEqual(["gemx2", "bar", "coinx50"]);
  });

  it("finds the largest amount a cash price allows", () => {
    const kit = wearing([pile("bar"), pile("coin", 20)]);
    const trade = { ...paying(30), min: 1, max: 10 };
    expect(largestTradeAmount(catalogue, kit, trade, mint)).toBe(4);
  });
});

describe("settleDeal", () => {
  const cap = tile({
    id: "cap",
    interactions: { item: { type: "armor", slot: "head", def: 1 } },
  });
  const gold = tile({
    id: "gold",
    interactions: { item: { type: "artifact", pile: 100, worth: 1 } },
  });
  const tail = tile({
    id: "tail",
    interactions: { item: { type: "artifact", pile: 25, price: 2 } },
  });
  const goods = { ...tilesById, cap, gold, tail };
  const merchant: MerchantDef = {
    buys: [{ category: "armour" }, { tileId: "tail" }],
    buyRate: 0.5,
    cash: 20,
    stock: [{ tileId: "cap", count: 1 }],
  };
  const state = openingState(merchant);
  const deal = (mine: Partial<Deal["mine"]>, theirs: Partial<Deal["theirs"]> = {}): Deal => ({
    mine: { items: [], cash: 0, ...mine },
    theirs: { items: [], cash: 0, ...theirs },
  });

  it("buys a cap at half its price, and puts it at the bottom of its stock", () => {
    const sold = pile("cap");
    const outcome = settleDeal(
      goods,
      merchant,
      state,
      wearing([sold]),
      deal({ items: [{ itemId: sold.id, count: 1 }] }, { cash: 5 }),
      mint,
    );
    expect(outcome).toMatchObject({ ok: true, appraisal: { mine: 5, theirs: 5 } });
    if (!outcome.ok) return;
    expect(tally(outcome.equipment).bag).toEqual(["goldx5"]);
    expect(outcome.state).toEqual({ cash: 15, stock: [{ tileId: "cap", count: 2 }] });
  });

  it("keeps nothing it buys when it does not buy back", () => {
    const sold = pile("cap");
    const outcome = settleDeal(
      goods,
      { ...merchant, buyback: false },
      state,
      wearing([sold]),
      deal({ items: [{ itemId: sold.id, count: 1 }] }, { cash: 5 }),
      mint,
    );
    expect(outcome).toMatchObject({ ok: true, state: { stock: [{ tileId: "cap", count: 1 }] } });
  });

  it("refuses to pay more than the merchant takes in", () => {
    const sold = pile("cap");
    const outcome = settleDeal(
      goods,
      merchant,
      state,
      wearing([sold]),
      deal({ items: [{ itemId: sold.id, count: 1 }] }, { cash: 6 }),
      mint,
    );
    expect(outcome).toMatchObject({ ok: false, refusal: "not-worth-it" });
  });

  it("refuses a soulbound item it would otherwise buy", () => {
    const crown = tile({
      id: "crown",
      binding: "soulbound",
      interactions: { item: { type: "armor", slot: "head", def: 1 } },
    });
    const sold = { ...pile("crown"), boundTo: "chr_me" };
    const outcome = settleDeal(
      { ...goods, crown },
      merchant,
      state,
      wearing([sold]),
      deal({ items: [{ itemId: sold.id, count: 1 }] }),
      mint,
    );
    expect(outcome).toMatchObject({ ok: false, refusal: "soulbound" });
  });

  it("refuses to take goods or cash for nothing in return", () => {
    const sold = pile("cap");
    const gift = deal({ items: [{ itemId: sold.id, count: 1 }] });
    expect(settleDeal(goods, merchant, state, wearing([sold]), gift, mint)).toMatchObject({
      ok: false,
      refusal: "nothing-back",
    });
    const tip = deal({ cash: 5 });
    expect(settleDeal(goods, merchant, state, wearing([pile("gold", 5)]), tip, mint)).toMatchObject(
      { ok: false, refusal: "nothing-back" },
    );
  });

  it("refuses an item the merchant does not buy", () => {
    const sold = pile("shard", 3);
    const outcome = settleDeal(
      goods,
      merchant,
      state,
      wearing([sold]),
      deal({ items: [{ itemId: sold.id, count: 3 }] }),
      mint,
    );
    expect(outcome).toMatchObject({ ok: false, refusal: "not-bought" });
  });

  it("refuses more cash than the merchant holds, and more stock than it has", () => {
    const tails = pile("tail", 25);
    const rich = deal({ items: [{ itemId: tails.id, count: 25 }] }, { cash: 21 });
    expect(settleDeal(goods, merchant, state, wearing([tails]), rich, mint)).toMatchObject({
      ok: false,
      refusal: "merchant-cash",
    });
    const greedy = deal({ cash: 50 }, { items: [{ tileId: "cap", count: 2 }] });
    const purse = wearing([pile("gold", 50)]);
    expect(settleDeal(goods, merchant, state, purse, greedy, mint)).toMatchObject({
      ok: false,
      refusal: "out-of-stock",
    });
  });

  it("frees a full bag's square by what is sold before fitting what is bought", () => {
    const sold = pile("tail", 25);
    const full = wearing([sold, pile("shard", 99)]);
    const swap = deal(
      { items: [{ itemId: sold.id, count: 25 }] },
      { items: [{ tileId: "cap", count: 1 }] },
    );
    const outcome = settleDeal(goods, merchant, state, full, swap, mint);
    expect(outcome).toMatchObject({ ok: true, appraisal: { mine: 25, theirs: 10 } });
    if (!outcome.ok) return;
    expect(tally(outcome.equipment).bag).toEqual(["shardx99", "cap"]);
    expect(outcome.state.stock).toEqual([{ tileId: "tail", count: 25 }]);
  });

  it("refuses what will not fit once everything handed over has left", () => {
    const full = wearing([pile("shard", 99), pile("gold", 50)], {
      weapon: pile("sword"),
      offhand: pile("bottle"),
    });
    const buy = deal({ cash: 10 }, { items: [{ tileId: "cap", count: 1 }] });
    expect(settleDeal(goods, merchant, state, full, buy, mint)).toMatchObject({
      ok: false,
      refusal: "no-room",
    });
  });
});
