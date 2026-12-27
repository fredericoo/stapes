import { MAP_FILE_VERSION } from "./types";
import { describe, expect, it } from "vitest";
import { chunkifyMap } from "./mapData";
import type { FlatMapFile } from "./types";
import tilesFile from "../../data/tiles.json";
import {
  MAX_CUT_CELLS,
  type RoofCut,
  VIEW_RADIUS,
  cutHides,
  cutHidesWholeLevel,
  roofCutFor,
  viewAnchorFor,
} from "./levelVisibility";
import type { MapFile, TileDef } from "./types";
import { coordKey, levelKey, normalizeTileDef } from "./types";
import { tilesByIdFromList } from "./validation";

function tile(partial: Partial<TileDef> & Pick<TileDef, "id">): TileDef {
  return normalizeTileDef({
    name: partial.id,
    height: 0,
    directional: false,
    variants: {
      default: [
        {
          sprite: {
            tilesetId: "t",
            rect: { x: 0, y: 0, w: 1, h: 1 },
            base: { x: 0, y: 0 },
          },
          durationMs: 200,
        },
      ],
    },
    attributes: {},
    ...partial,
  });
}

function mapAt(
  cells: Array<{
    x: number;
    y: number;
    z?: number;
    tiles: string[];
  }>,
): MapFile {
  const levels: FlatMapFile["levels"] = {};
  for (const c of cells) {
    const z = c.z ?? 0;
    const lk = levelKey(z);
    if (!levels[lk]) levels[lk] = {};
    levels[lk]![coordKey(c.x, c.y)] = c.tiles.map((tileId) => ({ tileId }));
  }
  return chunkifyMap({ version: MAP_FILE_VERSION, levels });
}

const floor = tile({ id: "floor", height: 0 });
const half = tile({ id: "half", height: 2 });
const wall = tile({ id: "wall", height: 4 });
const window = tile({ id: "window", height: 4, lightPassing: true });
const roof = tile({ id: "roof", height: 0 });
const trunk = tile({ id: "trunk", height: 4, lightPassing: true, cutAlone: true });
const crown = tile({ id: "crown", height: 4, lightPassing: true, cutAlone: true });

const tilesById: Record<string, TileDef> = {
  floor,
  half,
  wall,
  window,
  roof,
  trunk,
  crown,
};

describe("viewAnchorFor", () => {
  it("uses the committed cell when idle", () => {
    expect(
      viewAnchorFor({
        x: 1,
        y: 2,
        z: 0,
        walk: null,
        fall: null,
      }),
    ).toEqual({ x: 1, y: 2, z: 0 });
  });

  it("uses walk destination while walking", () => {
    expect(
      viewAnchorFor({
        x: 0,
        y: 0,
        z: 0,
        walk: { to: { x: 1, y: 0, z: 1 } },
        fall: null,
      }),
    ).toEqual({ x: 1, y: 0, z: 1 });
  });

  it("uses landing level while falling", () => {
    expect(
      viewAnchorFor({
        x: 3,
        y: 4,
        z: 2,
        walk: null,
        fall: { landingAbs: 4 },
      }),
    ).toEqual({ x: 3, y: 4, z: 1 });
  });
});

function cuts(
  map: MapFile,
  tiles: Record<string, TileDef>,
  view: { x: number; y: number; z: number },
  radius?: number,
): boolean {
  return roofCutFor(map, tiles, view, radius) !== undefined;
}

function cutCells(cut: RoofCut | undefined): string[] {
  if (!cut || cut.cells === null) return [];
  const out: string[] = [];
  for (const [z, cells] of cut.cells) {
    for (const key of cells) out.push(`${z}:${key}`);
  }
  return out.sort();
}

describe("the roof-cut probe", () => {
  const view = { x: 0, y: 0, z: 0 };

  it("hides when a roof is over the view cell", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(true);
  });

  it("does not hide when there is nothing above in range", () => {
    const map = mapAt([{ x: 0, y: 0, z: 0, tiles: ["floor"] }]);
    expect(cuts(map, tilesById, view)).toBe(false);
  });

  it("does not hide when content is only below the view level", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: -1, tiles: ["floor"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(false);
  });

  it("does not hide a roof behind a solid wall", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["wall"] },
      { x: 2, y: 0, z: 0, tiles: ["floor"] },
      { x: 2, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(false);
  });

  it("does not hide when standing against a solid wall with content above", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["wall"] },
      { x: 1, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(false);
  });

  it("hides through a light-passing window into a covered cell", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["window"] },
      { x: 1, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(true);
  });

  it("hides when a roof is visible past open floor", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["floor"] },
      { x: 2, y: 0, z: 0, tiles: ["floor"] },
      { x: 2, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(true);
  });

  it("includes a roof just inside the Euclidean radius", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 2, y: 1, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view, VIEW_RADIUS)).toBe(true);
  });

  it("excludes a roof just outside the Euclidean radius", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: -2, y: -2, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view, VIEW_RADIUS)).toBe(false);
  });

  it("treats stacked halves as a full LOS block like light", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["half", "half"] },
      { x: 2, y: 0, z: 0, tiles: ["floor"] },
      { x: 2, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, view)).toBe(false);
  });
});

describe("the roof-cut probe with the shipped tiles", () => {
  const mapTiles = tilesByIdFromList(
    (tilesFile as Array<Parameters<typeof normalizeTileDef>[0]>).map((t) => normalizeTileDef(t)),
  );
  const origin = { x: 0, y: 0, z: 0 };

  it("hides on the path two cells from a roofed doorway", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["grass-2", "cobblestone"] },
      { x: 1, y: 0, tiles: ["grass-2", "cobblestone"] },
      { x: 2, y: 0, tiles: ["wooden-floor"] },
      { x: 2, y: 0, z: 1, tiles: ["roof-1"] },
    ]);
    expect(cuts(map, mapTiles, origin)).toBe(true);
  });

  it("does not hide one cell further back, outside the radius", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["grass-2", "cobblestone"] },
      { x: 1, y: 0, tiles: ["grass-2", "cobblestone"] },
      { x: 2, y: 0, tiles: ["grass-2", "cobblestone"] },
      { x: 3, y: 0, tiles: ["wooden-floor"] },
      { x: 3, y: 0, z: 1, tiles: ["roof-1"] },
    ]);
    expect(cuts(map, mapTiles, origin)).toBe(false);
  });

  it("does not hide standing against a roofed building's solid wall", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["grass-2", "dirt"] },
      { x: 1, y: 0, tiles: ["grass-2", "dirt", "wooden-floor", "sw2"] },
      { x: 1, y: 0, z: 1, tiles: ["roof-1"] },
    ]);
    expect(cuts(map, mapTiles, origin)).toBe(false);
  });

  it("hides next to a window into a building with a storey above", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["grass-2", "dirt"] },
      { x: 1, y: 0, tiles: ["grass-2", "dirt", "wooden-floor", "window-1"] },
      { x: 1, y: 0, z: 1, tiles: ["wooden-floor", "sw2"] },
    ]);
    expect(cuts(map, mapTiles, origin)).toBe(true);
  });

  it("does not hide against that same building away from the window", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["grass-2", "dirt"] },
      { x: 1, y: 0, tiles: ["grass-2", "dirt", "wooden-floor", "sw2"] },
      { x: 1, y: 0, z: 1, tiles: ["wooden-floor", "sw2"] },
    ]);
    expect(cuts(map, mapTiles, origin)).toBe(false);
  });
});

describe("occluders out at the probe radius", () => {
  it("a solid wall at the far probe cell blocks seeing content above it", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 1, y: 0, tiles: ["floor"] },
      { x: 2, y: 0, tiles: ["floor", "wall"] },
      { x: 2, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, { x: 0, y: 0, z: 0 })).toBe(false);
  });

  it("still hides when that far cell is see-through", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 1, y: 0, tiles: ["floor"] },
      { x: 2, y: 0, tiles: ["floor", "window"] },
      { x: 2, y: 0, z: 1, tiles: ["roof"] },
    ]);
    expect(cuts(map, tilesById, { x: 0, y: 0, z: 0 })).toBe(true);
  });
});

describe("content drawn over the viewer", () => {
  it("cuts a wall one storey up and two cells south-east, behind a wall on the viewer's storey", () => {
    const map = mapAt([
      { x: 0, y: 0, z: -1, tiles: ["floor"] },
      { x: 1, y: 0, z: -1, tiles: ["floor", "wall"] },
      { x: 1, y: 1, z: -1, tiles: ["floor", "wall"] },
      { x: 0, y: 1, z: -1, tiles: ["floor", "wall"] },
      { x: 2, y: 2, z: 0, tiles: ["floor", "wall"] },
    ]);
    const cut = roofCutFor(map, tilesById, { x: 0, y: 0, z: -1 });
    expect(cutHides(cut, 2, 2, 0)).toBe(true);
  });

  it("cuts content two storeys up on the same diagonal", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["wall"] },
      { x: 0, y: 1, z: 0, tiles: ["wall"] },
      { x: 1, y: 1, z: 0, tiles: ["wall"] },
      { x: 4, y: 4, z: 2, tiles: ["wall"] },
    ]);
    const cut = roofCutFor(map, tilesById, { x: 0, y: 0, z: 0 });
    expect(cutHides(cut, 4, 4, 2)).toBe(true);
  });

  it("cuts a gable a step past the diagonal, which stands over the viewer's body", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: 1, y: 0, z: 0, tiles: ["wall"] },
      { x: 0, y: 1, z: 0, tiles: ["wall"] },
      { x: 1, y: 1, z: 0, tiles: ["wall"] },
      { x: 2, y: 3, z: 1, tiles: ["wall"] },
    ]);
    const cut = roofCutFor(map, tilesById, { x: 0, y: 0, z: 0 });
    expect(cutHides(cut, 2, 3, 1)).toBe(true);
  });

  it("does not cut content up the north-west diagonal, which is drawn behind the viewer", () => {
    const map = mapAt([
      { x: 0, y: 0, z: 0, tiles: ["floor"] },
      { x: -1, y: 0, z: 0, tiles: ["wall"] },
      { x: 0, y: -1, z: 0, tiles: ["wall"] },
      { x: -1, y: -1, z: 0, tiles: ["wall"] },
      { x: -1, y: -1, z: 1, tiles: ["wall"] },
    ]);
    expect(roofCutFor(map, tilesById, { x: 0, y: 0, z: 0 })).toBeUndefined();
  });
});

describe("roofCutFor picks out one structure", () => {
  const inside = { x: 0, y: 0, z: 0 };

  const twoHouses = mapAt([
    { x: 0, y: 0, tiles: ["floor"] },
    { x: 0, y: 0, z: 1, tiles: ["roof"] },
    { x: 3, y: 0, tiles: ["floor"] },
    { x: 3, y: 0, z: 1, tiles: ["roof"] },
  ]);

  it("cuts the roof over the viewer", () => {
    const cut = roofCutFor(twoHouses, tilesById, inside);
    expect(cutHides(cut, 0, 0, 1)).toBe(true);
  });

  it("leaves the other house's roof alone", () => {
    const cut = roofCutFor(twoHouses, tilesById, inside);
    expect(cutHides(cut, 3, 0, 1)).toBe(false);
  });

  it("cuts nothing at or below the viewer's own level", () => {
    const cut = roofCutFor(twoHouses, tilesById, inside);
    expect(cutHides(cut, 0, 0, 0)).toBe(false);
    expect(cutHides(cut, 0, 0, -1)).toBe(false);
  });

  it("takes the whole roof, including the part out of probe range", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      ...[0, 1, 2, 3, 4, 5].map((x) => ({ x, y: 0, z: 1, tiles: ["roof"] })),
    ]);
    const cut = roofCutFor(map, tilesById, inside);
    expect(cutCells(cut)).toEqual(["1:0,0", "1:1,0", "1:2,0", "1:3,0", "1:4,0", "1:5,0"]);
  });

  it("stops at a gap in the roof", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      ...[0, 1, 2, 4, 5].map((x) => ({ x, y: 0, z: 1, tiles: ["roof"] })),
    ]);
    const cut = roofCutFor(map, tilesById, inside);
    expect(cutHides(cut, 2, 0, 1)).toBe(true);
    expect(cutHides(cut, 4, 0, 1)).toBe(false);
  });

  it("climbs to the storey above the storey it cut", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: 1, tiles: ["floor", "wall"] },
      { x: 0, y: 0, z: 2, tiles: ["roof"] },
    ]);
    const cut = roofCutFor(map, tilesById, inside);
    expect(cutHides(cut, 0, 0, 1)).toBe(true);
    expect(cutHides(cut, 0, 0, 2)).toBe(true);
  });

  it("cuts only what is above the viewer's own storey", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: 1, tiles: ["floor", "wall"] },
      { x: 0, y: 0, z: 2, tiles: ["roof"] },
    ]);
    const cut = roofCutFor(map, tilesById, { x: 0, y: 0, z: 1 });
    expect(cutCells(cut)).toEqual(["2:0,0"]);
  });

  it("merges roofs that touch only at a corner", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: 1, tiles: ["roof"] },
      { x: 1, y: 1, z: 1, tiles: ["roof"] },
    ]);
    const cut = roofCutFor(map, tilesById, inside);
    expect(cutHides(cut, 1, 1, 1)).toBe(true);
  });

  it("does not reach a roof two cells clear of the one it cut", () => {
    const map = mapAt([
      { x: 0, y: 0, tiles: ["floor"] },
      { x: 0, y: 0, z: 1, tiles: ["roof"] },
      { x: -2, y: -2, z: 1, tiles: ["roof"] },
    ]);
    const cut = roofCutFor(map, tilesById, inside);
    expect(cutHides(cut, -2, -2, 1)).toBe(false);
  });
});

describe("roofCutFor falls back to the whole storey", () => {
  it("cuts every level above once the fill runs past its budget", () => {
    const side = 80;
    expect(side * side).toBeGreaterThan(MAX_CUT_CELLS);
    const cells: Array<{ x: number; y: number; z?: number; tiles: string[] }> = [
      { x: 0, y: 0, tiles: ["floor"] },
    ];
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        cells.push({ x, y, z: 1, tiles: ["floor"] });
      }
    }
    const cut = roofCutFor(mapAt(cells), tilesById, { x: 0, y: 0, z: 0 });

    expect(cut?.cells).toBeNull();
    expect(cutHides(cut, 79, 79, 1)).toBe(true);
    expect(cutHides(cut, 500, 500, 4)).toBe(true);
    expect(cutHides(cut, 0, 0, 0)).toBe(false);
  });

  it("reports the whole-storey cut so a caller can skip drawing the level", () => {
    const cut: RoofCut = { floor: 0, cells: null };
    expect(cutHidesWholeLevel(cut, 1)).toBe(true);
    expect(cutHidesWholeLevel(cut, 0)).toBe(false);
    expect(cutHidesWholeLevel({ floor: 0, cells: new Map() }, 1)).toBe(false);
    expect(cutHidesWholeLevel(undefined, 1)).toBe(false);
  });
});

describe("roofCutFor and a tree standing over several levels", () => {
  const tree = (x: number, y: number) => [
    { x, y, tiles: ["floor", "wall"] },
    { x, y, z: 1, tiles: ["trunk"] },
    { x, y, z: 2, tiles: ["trunk"] },
    { x, y, z: 3, tiles: ["crown"] },
  ];
  const ground = (x0: number, x1: number) =>
    Array.from({ length: (x1 - x0 + 1) ** 2 }, (_, i) => ({
      x: x0 + (i % (x1 - x0 + 1)),
      y: x0 + Math.floor(i / (x1 - x0 + 1)),
      tiles: ["floor"],
    }));
  const short = (x: number, y: number) => [
    { x, y, tiles: ["floor", "wall"] },
    { x, y, z: 1, tiles: ["crown"] },
  ];
  const forest = mapAt([...ground(-4, 14), ...tree(6, 6), ...short(7, 5), ...short(5, 7)]);
  const lifted = (cut: RoofCut | undefined, x: number, y: number) =>
    [1, 2, 3].filter((z) => cutHides(cut, x, y, z));

  it("lifts the trunks and crown of a tree whose crown is drawn over the viewer", () => {
    const cut = roofCutFor(forest, tilesById, { x: 3, y: 3, z: 0 });
    expect(lifted(cut, 6, 6)).toEqual([1, 2, 3]);
    expect(cutHides(cut, 6, 6, 0)).toBe(false);
  });

  it("lifts it from a cell beside the diagonal, where the crown still spreads", () => {
    const cut = roofCutFor(forest, tilesById, { x: 2, y: 4, z: 0 });
    expect(lifted(cut, 6, 6)).toEqual([1, 2, 3]);
  });

  it("lifts nothing for a viewer in front of the tree", () => {
    expect(roofCutFor(forest, tilesById, { x: 9, y: 9, z: 0 })).toBeUndefined();
  });

  it("leaves the trees touching it standing", () => {
    const cut = roofCutFor(forest, tilesById, { x: 2, y: 2, z: 0 });
    expect(lifted(cut, 6, 6)).toEqual([1, 2, 3]);
    expect(lifted(cut, 7, 5)).toEqual([]);
    expect(lifted(cut, 5, 7)).toEqual([]);
  });

  it("is not lifted with a roof that touches it", () => {
    const roofed = mapAt([
      ...ground(-4, 14),
      ...tree(6, 6),
      { x: 4, y: 8, z: 1, tiles: ["roof"] },
      { x: 5, y: 7, z: 1, tiles: ["roof"] },
    ]);
    const cut = roofCutFor(roofed, tilesById, { x: 4, y: 8, z: 0 });
    expect(cutHides(cut, 5, 7, 1)).toBe(true);
    expect(lifted(cut, 6, 6)).toEqual([]);
  });
});
