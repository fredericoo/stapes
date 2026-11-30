import { describe, expect, it } from "vitest";
import { addToStock, resolveMerchant, takeFromStock } from "./merchant";
import { tile } from "./testTile";

describe("resolveMerchant", () => {
  it("refuses a buy rate above 1, which would let a player sell and buy back for a profit", () => {
    const at = (buyRate: number) =>
      resolveMerchant(
        tile({
          id: `m${buyRate}`,
          interactions: { merchant: { buys: [], buyRate, cash: 0, stock: [] } },
        }),
      );
    expect(at(1)).not.toBeNull();
    expect(at(1.5)).toBeNull();
  });
});

describe("stock", () => {
  it("sells what it bought latest first", () => {
    const stock = [
      { tileId: "cap", count: 2 },
      { tileId: "bone", count: 1 },
      { tileId: "cap", count: 1 },
    ];
    expect(takeFromStock(stock, [{ tileId: "cap", count: 2 }])).toEqual([
      { tileId: "cap", count: 1 },
      { tileId: "bone", count: 1 },
    ]);
    expect(takeFromStock(stock, [{ tileId: "cap", count: 4 }])).toBeNull();
  });

  it("puts what it buys at the bottom, onto the last entry when it is the same tile", () => {
    const stock = [
      { tileId: "cap", count: 1 },
      { tileId: "bone", count: 1 },
    ];
    expect(
      addToStock(stock, [
        { tileId: "bone", count: 2 },
        { tileId: "cap", count: 1 },
      ]),
    ).toEqual([
      { tileId: "cap", count: 1 },
      { tileId: "bone", count: 3 },
      { tileId: "cap", count: 1 },
    ]);
  });
});
