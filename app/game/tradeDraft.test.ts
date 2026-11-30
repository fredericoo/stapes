import { describe, expect, it } from "vitest";
import type { MerchantDef } from "../lib/merchant";
import { tile } from "../lib/testTile";
import type { TileDef } from "../lib/types";
import { emptyEquipment, type Equipment } from "./equipment";
import { EMPTY_DEAL, fitDeal, levelling, offerItem, setAsked } from "./tradeDraft";

const item = (id: string, block: Record<string, unknown>) =>
  tile({ id, kind: "item", intangible: true, interactions: { item: block } });

const tilesById: Record<string, TileDef> = Object.fromEntries(
  [
    item("bag", { type: "container", size: 4, equippable: true }),
    item("cap", { type: "armor", slot: "head", def: 1 }),
    item("gold", { type: "artifact", pile: 100, worth: 1 }),
    item("tail", { type: "artifact", pile: 25, price: 2 }),
  ].map((def) => [def.id, def]),
);

const merchant: MerchantDef = {
  buys: [{ category: "armour" }, { tileId: "tail" }],
  buyRate: 0.5,
  cash: 30,
  stock: [{ tileId: "cap", count: 2 }],
};
const state = { cash: 30, stock: [{ tileId: "cap", count: 2 }] };

function carrying(...contents: Equipment["bag"][]): Equipment {
  return {
    ...emptyEquipment(),
    bag: { id: "bag-1", tileId: "bag", contents: contents.filter((i) => i != null) },
  };
}

describe("offerItem", () => {
  it("adds to a pile already offered, up to the whole pile", () => {
    const tails = { id: "t1", tileId: "tail", count: 5 };
    const once = offerItem(EMPTY_DEAL, tails, 3);
    expect(offerItem(once, tails, 3).mine.items).toEqual([{ itemId: "t1", count: 5 }]);
  });
});

describe("fitDeal", () => {
  it("drops a pile no longer carried and asks for no more than is in stock", () => {
    const deal = setAsked(
      offerItem(EMPTY_DEAL, { id: "gone", tileId: "tail", count: 2 }, 2),
      "cap",
      2,
      state.stock,
    );
    const fitted = fitDeal(deal, carrying(), { ...state, stock: [{ tileId: "cap", count: 1 }] }, 0);
    expect(fitted.mine.items).toEqual([]);
    expect(fitted.theirs.items).toEqual([{ tileId: "cap", count: 1 }]);
  });

  it("returns the same draft when nothing has changed", () => {
    const tails = { id: "t1", tileId: "tail", count: 5 };
    const deal = offerItem(EMPTY_DEAL, tails, 5);
    expect(fitDeal(deal, carrying(tails), state, 0)).toBe(deal);
  });
});

describe("levelling", () => {
  it("names the cash that would even a sale and a purchase", () => {
    const cap = { id: "c1", tileId: "cap" };
    const kit = carrying(cap, { id: "g1", tileId: "gold", count: 50 });
    const selling = offerItem(EMPTY_DEAL, cap, 1);
    expect(levelling(tilesById, merchant, state, kit, selling)).toEqual({ theirs: 5, mine: 0 });
    const buying = setAsked(EMPTY_DEAL, "cap", 1, state.stock);
    expect(levelling(tilesById, merchant, state, kit, buying)).toEqual({ theirs: 0, mine: 10 });
  });
});
