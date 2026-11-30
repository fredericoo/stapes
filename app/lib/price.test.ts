import { describe, expect, it } from "vitest";
import { DEFAULT_ARMOR, DEFAULT_WEAPON, type ItemDef } from "./item";
import { itemCategory, itemPrice } from "./price";
import { tile } from "./testTile";

function itemTile(id: string, item: ItemDef) {
  return tile({ id, kind: "item", interactions: { item } });
}

describe("itemPrice", () => {
  it("prices a weapon by the rating of a body that meets its requirements", () => {
    const novice = itemTile("novice", { ...DEFAULT_WEAPON, requirements: { sharp: 5 } });
    const master = itemTile("master", { ...DEFAULT_WEAPON, requirements: { sharp: 33 } });
    expect(itemPrice(master)).toBeGreaterThan(itemPrice(novice));
  });

  it("prices armour by what it stops", () => {
    const cloth = itemTile("cloth", { ...DEFAULT_ARMOR, def: 1 });
    const mail = itemTile("mail", { ...DEFAULT_ARMOR, def: 1, resist: { sharp: 4 } });
    expect(itemPrice(mail)).toBeGreaterThan(itemPrice(cloth));
  });

  it("gives spoils no price until one is authored", () => {
    expect(itemPrice(itemTile("tail", { type: "artifact", pile: 25 }))).toBe(0);
    expect(itemPrice(itemTile("tusk", { type: "artifact", pile: 25, price: 6 }))).toBe(6);
  });

  it("lets an authored price win over the computed one", () => {
    const def = itemTile("sword", { ...DEFAULT_WEAPON, requirements: { sharp: 33 }, price: 3 });
    expect(itemPrice(def)).toBe(3);
  });

  it("gives money no price and no category", () => {
    const gold = itemTile("gold", { type: "artifact", pile: 100, worth: 1, price: 9 });
    expect(itemPrice(gold)).toBe(0);
    expect(itemCategory(gold)).toBeNull();
  });
});

describe("itemCategory", () => {
  it("reads food from a consumable that grants fed", () => {
    const fed = [{ id: "fed", fromMs: 30_000, toMs: 60_000 }];
    const bread = itemTile("bread", { type: "consumable", hp: 0, statuses: fed });
    const potion = itemTile("potion", { type: "consumable", hp: 25 });
    expect(itemCategory(bread)).toBe("food");
    expect(itemCategory(potion)).toBe("potion");
  });

  it("files armour worn in the charm slot with the charms", () => {
    const ring = itemTile("ring", { ...DEFAULT_ARMOR, slot: "charm", def: 1 });
    const cap = itemTile("cap", { ...DEFAULT_ARMOR, slot: "head", def: 1 });
    expect(itemCategory(ring)).toBe("charm");
    expect(itemCategory(cap)).toBe("armour");
  });
});
