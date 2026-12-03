import { describe, expect, it } from "vitest";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { tile } from "../lib/testTile";
import type { MapFile } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { fellOver, piecesOver } from "./pieces";

const tilesById = tilesByIdFromList([
  tile({ id: "dirt", height: 0 }),
  tile({ id: "rubble", height: 1 }),
  tile({
    id: "post",
    height: 4,
    pieces: [
      { tileId: "post-shaft", min: 0, max: 2 },
      { tileId: "post-cap", min: 1, max: 1 },
    ],
  }),
  tile({ id: "post-shaft", height: 2 }),
  tile({ id: "post-cap", height: 2 }),
]);

function column(levels: string[][]): MapFile {
  return levels.reduce(
    (map, stack, z) =>
      replaceStack(
        map,
        0,
        0,
        z,
        stack.map((tileId) => ({ tileId })),
      ),
    emptyMap(),
  );
}

const ids = (map: MapFile, z: number) => getStack(map, 0, 0, z).map((placed) => placed.tileId);
const ORIGIN = { x: 0, y: 0, z: 0 };

describe("fellOver", () => {
  it("takes every piece above a base that has gone, and leaves the rest of each level", () => {
    const gone = column([["dirt"], ["post-shaft", "post-shaft"], ["post-cap", "rubble"]]);
    const { map, felled } = fellOver(gone, ORIGIN, "post", tilesById);

    expect(ids(map, 1)).toEqual([]);
    expect(ids(map, 2)).toEqual(["rubble"]);
    expect(felled.map((one) => one.tileId)).toEqual(["post-shaft", "post-shaft", "post-cap"]);
  });

  it("leaves the pieces below a piece that has gone", () => {
    const gone = column([["dirt", "post"], ["post-shaft"], ["post-cap"]]);
    const { map } = fellOver(gone, { x: 0, y: 0, z: 2 }, "post-shaft", tilesById);

    expect(ids(map, 1)).toEqual(["post-shaft"]);
    expect(ids(map, 2)).toEqual([]);
  });

  it("takes nothing over a tile that is no base or piece", () => {
    const map = column([["dirt"], ["post-cap"]]);
    expect(fellOver(map, ORIGIN, "rubble", tilesById).changed).toEqual([]);
  });
});

describe("piecesOver", () => {
  it("reads the pieces on a base, one stack per level, and stops at the first level without one", () => {
    const map = column([["dirt", "post"], ["post-shaft", "post-shaft"], ["post-cap"], ["rubble"]]);
    const levels = piecesOver(map, ORIGIN, "post", tilesById);
    expect(levels.map((level) => level.map((placed) => placed.tileId))).toEqual([
      ["post-shaft", "post-shaft"],
      ["post-cap"],
    ]);
  });
});
