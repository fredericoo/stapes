import { expect, it } from "bun:test";
import { openConversation } from "../app/game/dialogRuntime";
import { emptyEquipment } from "../app/game/equipment";
import type { DialogDef } from "../app/lib/dialog";
import { FRAME } from "../app/lib/testTile";
import { normalizeTileDef, type TileDef } from "../app/lib/types";
import { dealFor, nextTalk, offersIn } from "./shops";

const item = (id: string, block: Record<string, unknown>) =>
  normalizeTileDef({
    id,
    name: id,
    height: 0,
    directional: false,
    variants: { default: [FRAME] },
    attributes: {},
    kind: "item",
    interactions: { item: block },
  });

const dialog: DialogDef = { script: [{ kind: "open_trade", traded: [], cancel: [] }] };

const tilesById: Record<string, TileDef> = Object.fromEntries(
  [
    item("cap", { type: "armor", slot: "head", def: 1 }),
    item("tail", { type: "artifact", pile: 25, price: 2 }),
    normalizeTileDef({
      id: "pedlar",
      name: "Pedlar",
      height: 4,
      directional: false,
      variants: { default: [FRAME] },
      attributes: {},
      kind: "prop",
      interactions: {
        dialog,
        merchant: {
          buys: [{ tileId: "tail" }],
          buyRate: 0.5,
          cash: 10,
          stock: [{ tileId: "cap", count: 2 }],
        },
      },
    }),
  ].map((def) => [def.id, def]),
);

it("reads a merchant's stock and what it buys as offers made through its trade window", () => {
  const offers = offersIn(tilesById).map((offer) => ({
    give: offer.give,
    take: offer.take,
    takeCash: offer.takeCash,
    giveCash: offer.giveCash,
    max: offer.max,
  }));
  expect(offers).toContainEqual({
    give: [{ tileId: "cap", count: 1 }],
    take: [],
    takeCash: 10,
    giveCash: 0,
    max: 2,
  });
  expect(offers.find((offer) => offer.take[0]?.tileId === "tail")?.giveCash).toBe(1);
});

it("answers the open window with a deal that pays from the piles it carries", () => {
  const sale = offersIn(tilesById).find((offer) => offer.take[0]?.tileId === "tail")!;
  const equipment = {
    ...emptyEquipment(),
    bag: {
      id: "bag",
      tileId: "bag",
      contents: [
        { id: "t1", tileId: "tail", count: 2 },
        { id: "t2", tileId: "tail", count: 5 },
      ],
    },
  };
  const conversation = openConversation(
    dialog,
    { id: "npc", tileId: "pedlar" },
    {
      name: () => "bot",
      hasTag: () => false,
      channelOn: () => false,
      rating: () => 1,
      carrying: () => 0,
      attempt: () => true,
      deal: () => null,
    },
  );
  expect(nextTalk(dialog, conversation, sale.path, 4, () => dealFor(sale, 4, equipment))).toEqual({
    kind: "deal",
    deal: {
      mine: {
        items: [
          { itemId: "t1", count: 2 },
          { itemId: "t2", count: 2 },
        ],
        cash: 0,
      },
      theirs: { items: [], cash: 4 },
    },
  });
});
