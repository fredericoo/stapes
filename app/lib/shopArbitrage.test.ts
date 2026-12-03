import { describe, expect, it } from "vitest";
import tilesJson from "../../data/tiles.json";
import type { DialogCommand, DialogTrade, TradeSide } from "./dialog";
import { findArbitrage, shopTrades, shopWorth } from "./shopArbitrage";
import { normalizeTileDef, normalizeTiles } from "./types";
import { FRAME } from "./testTile";

type Terms = { take?: TradeSide[]; give?: TradeSide[]; takeCash?: number; giveCash?: number };

function shop(id: string, ...terms: Terms[]) {
  const script = terms.map((term): DialogTrade => ({
    kind: "request_trade",
    take: term.take ?? [],
    give: term.give ?? [],
    takeCash: term.takeCash,
    giveCash: term.giveCash,
    min: 1,
    max: 1,
    traded: [],
    cancel: [],
  }));
  return normalizeTileDef({
    id,
    name: id,
    height: 4,
    directional: false,
    variants: { default: [FRAME] },
    attributes: {},
    kind: "prop",
    interactions: { dialog: { script } },
  });
}

const one = (tileId: string, count = 1): TradeSide[] => [{ tileId, count }];

function gift(tag: string): DialogTrade {
  return {
    kind: "request_trade",
    take: [],
    give: one("meat"),
    min: 1,
    max: 1,
    traded: [{ kind: "tag", tag }],
    cancel: [],
  };
}

function rewarding(id: string, script: DialogCommand[]) {
  return { ...shop(id), interactions: { dialog: { script } } };
}

describe("findArbitrage", () => {
  it("flags a shop that pays more for an item than another charges", () => {
    const found = findArbitrage([
      shop("smith", { give: one("helm"), takeCash: 30 }),
      shop("dealer", { take: one("helm"), giveCash: 31 }),
    ]);
    expect(found.map((a) => [a.trade.sellerId, a.profit])).toEqual([["dealer", 1]]);
  });

  it("prices an item bought with skins at what the skins sell for", () => {
    const tiles = [
      shop(
        "tanner",
        { take: one("skin"), giveCash: 2 },
        { give: one("cap"), take: one("skin", 5) },
      ),
      shop("dealer", { take: one("cap"), giveCash: 10 }),
    ];
    expect(shopWorth(shopTrades(tiles)).get("cap")).toBe(10);
    expect(findArbitrage(tiles)).toEqual([]);
  });

  it("follows a profit through a barter", () => {
    const found = findArbitrage([
      shop(
        "tanner",
        { give: one("skin"), takeCash: 1 },
        { give: one("cap"), take: one("skin", 5) },
      ),
      shop("dealer", { take: one("cap"), giveCash: 6 }),
    ]);
    expect(found.map((a) => a.trade.sellerId)).toEqual(["dealer"]);
  });

  it("leaves out a reward the script cannot reach again once it has tagged you", () => {
    const reward = rewarding("hunter", [
      {
        kind: "if",
        when: { cond: "tagged", tag: "fed" },
        then: [{ kind: "exit" }],
        else: [],
      },
      gift("fed"),
    ]);
    expect(findArbitrage([reward, shop("cook", { take: one("meat"), giveCash: 1 })])).toEqual([]);
  });

  it("counts a reward that tags you but is offered again anyway", () => {
    const reward = rewarding("hunter", [gift("fed")]);
    const found = findArbitrage([reward, shop("cook", { take: one("meat"), giveCash: 1 })]);
    expect(found.map((a) => a.trade.sellerId)).toEqual(["cook"]);
  });

  it("flags a loop of barters that ends with more than it began", () => {
    const found = findArbitrage([
      shop("a", { give: one("ore", 2), take: one("ingot") }),
      shop("b", { give: one("ingot"), take: one("ore") }),
    ]);
    expect(found).not.toEqual([]);
  });
});

describe("the shipped shops", () => {
  it("leave no way to make gold by buying from one and selling to another", () => {
    const found = findArbitrage(normalizeTiles(tilesJson as unknown[])).map(
      ({ trade, profit }) => ({
        seller: trade.sellerId,
        take: trade.take,
        give: trade.give,
        profit,
      }),
    );
    expect(found).toEqual([]);
  });
});
