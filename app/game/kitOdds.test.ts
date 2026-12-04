import { describe, expect, it } from "vitest";
import { DEFAULT_CONTAINER, DEFAULT_WEAPON } from "../lib/item";
import type { Kit } from "../lib/kit";
import { normalizeTileDef, type TileDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { equipmentFromKit } from "./battlerKit";
import { wornInstances } from "./equipment";
import { kitOdds } from "./kitOdds";
import { Rng } from "./rng";

function itemTile(id: string, item: unknown): TileDef {
  return normalizeTileDef({
    id,
    name: id,
    height: 0,
    type: "simple",
    kind: "item",
    attributes: {},
    interactions: { item },
    sprite: {
      frames: [
        {
          sprite: { tilesetId: "basic", rect: { x: 0, y: 0, w: 1, h: 1 }, base: { x: 0, y: 0 } },
          durationMs: 200,
        },
      ],
    },
  });
}

const tiles = tilesByIdFromList([
  itemTile("sword", DEFAULT_WEAPON),
  itemTile("dagger", DEFAULT_WEAPON),
  itemTile("bow", DEFAULT_WEAPON),
  itemTile("greatsword", { ...DEFAULT_WEAPON, twoHanded: true }),
  itemTile("meat", { type: "consumable", hp: 1 }),
  itemTile("pouch", { ...DEFAULT_CONTAINER, size: 1 }),
]);

describe("the odds of what a kit carries", () => {
  it("gives a later entry for a slot only the rolls every earlier one missed", () => {
    const kit: Kit = [
      { slot: "weapon", tileId: "sword", chance: 30 },
      { slot: "weapon", tileId: "dagger", chance: 50 },
      { slot: "weapon", tileId: "bow", chance: 100 },
    ];
    const odds = kitOdds(kit, tiles);
    expect(odds.get("sword")).toBeCloseTo(0.3);
    expect(odds.get("dagger")).toBeCloseTo(0.35);
    expect(odds.get("bow")).toBeCloseTo(0.35);
  });

  it("leaves the off hand empty while a two-handed weapon is held", () => {
    const kit: Kit = [
      { slot: "weapon", tileId: "greatsword", chance: 40 },
      { slot: "offhand", tileId: "dagger", chance: 100 },
    ];
    expect(kitOdds(kit, tiles).get("dagger")).toBeCloseTo(0.6);
  });

  it("counts a bag's contents only when the bag lands, and no more than it holds", () => {
    const kit: Kit = [
      {
        slot: "bag",
        tileId: "pouch",
        chance: 50,
        contents: [
          { tileId: "meat", chance: 50 },
          { tileId: "dagger", chance: 100 },
        ],
      },
    ];
    const odds = kitOdds(kit, tiles);
    expect(odds.get("meat")).toBeCloseTo(0.25);
    expect(odds.get("dagger")).toBeCloseTo(0.25);
  });

  it("agrees with the kits the world rolls", () => {
    const kit: Kit = [
      { slot: "weapon", tileId: "greatsword", chance: 20 },
      { slot: "weapon", tileId: "sword", chance: 60 },
      { slot: "offhand", tileId: "dagger", chance: 70 },
      { slot: "weapon", tileId: "bow", chance: 100 },
      { slot: "bag", tileId: "pouch", chance: 80, contents: [{ tileId: "meat", chance: 50 }] },
    ];
    const rolls = 20_000;
    const rng = new Rng(7);
    const counts = new Map<string, number>();
    for (let i = 0; i < rolls; i++) {
      const carried = new Set<string>();
      for (const instance of wornInstances(equipmentFromKit(kit, tiles, () => rng.next()))) {
        carried.add(instance.tileId);
        for (const inside of instance.contents ?? []) carried.add(inside.tileId);
      }
      for (const id of carried) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const [id, chance] of kitOdds(kit, tiles)) {
      expect((counts.get(id) ?? 0) / rolls).toBeCloseTo(chance, 1);
    }
  });
});
