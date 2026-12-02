import { describe, expect, it } from "vitest";
import { DEFAULT_CONTAINER, DEFAULT_WEAPON } from "../lib/item";
import { emptyMap, replaceStack } from "../lib/mapData";
import type { MapFile, TileDef } from "../lib/types";
import { normalizeTileDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import type { ObjectRef } from "./affordances";
import { NO_DEPOTS } from "./depot";
import { readOpenedContainer } from "./openedContainer";

function tile(partial: Record<string, unknown>): TileDef {
  return normalizeTileDef({
    name: partial.id,
    height: 0,
    type: "simple",
    kind: "prop",
    attributes: {},
    sprite: { frames: [] },
    ...partial,
  });
}

const tiles = [
  tile({ id: "grass" }),
  tile({ id: "rock", height: 2 }),
  tile({ id: "sword", kind: "item", interactions: { item: DEFAULT_WEAPON } }),
  tile({ id: "bag", kind: "item", interactions: { item: DEFAULT_CONTAINER } }),
  tile({
    id: "chest",
    kind: "item",
    interactions: {
      item: { ...DEFAULT_CONTAINER, size: 2, equippable: false },
    },
  }),
];
const tilesById = tilesByIdFromList(tiles);

const ME = { x: 0, y: 0, z: 0, stackIndex: 0 };
const REF: ObjectRef = { x: 1, y: 0, z: 0, stackIndex: 1 };
const CHEST_ID = "itm_chest";

function board(tileId = "chest", itemId: string | undefined = CHEST_ID): MapFile {
  return replaceStack(emptyMap(), 1, 0, 0, [
    { tileId: "grass" },
    { tileId, itemId, contents: [{ id: "itm_loot", tileId: "sword" }] },
  ]);
}

describe("a box in reach", () => {
  it("is open, and carries what is in it", () => {
    const read = readOpenedContainer(board(), tilesById, ME, NO_DEPOTS, REF, null);

    expect(read.kind).toBe("open");
    if (read.kind !== "open") return;
    expect(read.identity).toBe(CHEST_ID);
    expect(read.container.contents).toHaveLength(1);
    expect(read.container.location).toEqual({ kind: "ground", ref: REF });
  });

  it("carries whose it is, so the window can name the corpse", () => {
    const map = replaceStack(emptyMap(), 1, 0, 0, [
      { tileId: "grass" },
      { tileId: "chest", itemId: CHEST_ID, engraved: "Arthur", contents: [] },
    ]);
    const read = readOpenedContainer(map, tilesById, ME, NO_DEPOTS, REF, null);

    expect(read.kind === "open" && read.container.engraved).toBe("Arthur");
  });

  it("stays open across a read that names the same thing", () => {
    const read = readOpenedContainer(board(), tilesById, ME, NO_DEPOTS, REF, CHEST_ID);
    expect(read.kind).toBe("open");
  });
});

describe("walking away", () => {
  const FAR = { x: 4, y: 0, z: 0, stackIndex: 0 };

  it("closes the panel", () => {
    expect(readOpenedContainer(board(), tilesById, FAR, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });

  it("closes on the floor below as readily as across the room", () => {
    const below = { x: 1, y: 0, z: -2, stackIndex: 0 };
    expect(readOpenedContainer(board(), tilesById, below, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });
});

describe("a box that is not that box any more", () => {
  it("is closed once somebody has taken it", () => {
    const taken = replaceStack(emptyMap(), 1, 0, 0, [{ tileId: "grass" }]);
    expect(readOpenedContainer(taken, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe("closed");
  });

  it("is closed when another container has taken its slot", () => {
    const swapped = board("bag", "itm_somebody_elses");
    expect(readOpenedContainer(swapped, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });

  it("is closed when the same kind of box with another identity is there", () => {
    const twin = board("chest", "itm_other_chest");
    expect(readOpenedContainer(twin, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe("closed");
  });

  it("is closed when the slot holds something with no identity at all", () => {
    const scenery = replaceStack(emptyMap(), 1, 0, 0, [{ tileId: "grass" }, { tileId: "rock" }]);
    expect(readOpenedContainer(scenery, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });

  it("is closed for an empty cell", () => {
    expect(readOpenedContainer(emptyMap(), tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });
});

describe("a box that is covered", () => {
  it("is still open under a body, which is not a lid", () => {
    const trodden = replaceStack(emptyMap(), 1, 0, 0, [
      { tileId: "grass" },
      {
        tileId: "chest",
        itemId: CHEST_ID,
        contents: [{ id: "itm_loot", tileId: "sword" }],
      },
      { tileId: "rock", owner: "somebody" },
    ]);
    expect(readOpenedContainer(trodden, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe("open");
  });

  it("closes under a crate, which is", () => {
    const buried = replaceStack(emptyMap(), 1, 0, 0, [
      { tileId: "grass" },
      { tileId: "chest", itemId: CHEST_ID, contents: [] },
      { tileId: "rock" },
    ]);
    expect(readOpenedContainer(buried, tilesById, ME, NO_DEPOTS, REF, CHEST_ID).kind).toBe(
      "closed",
    );
  });
});
