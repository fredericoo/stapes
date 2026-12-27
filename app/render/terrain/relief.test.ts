import { describe, expect, it } from "vitest";
import tiles from "../../../data/tiles.json";
import { emptyMap, replaceStack } from "../../lib/mapData";
import { CELL_SIZE, HEIGHT_PER_LEVEL, type MapFile, type TileDef } from "../../lib/types";
import { PX_PER_HEIGHT } from "../../lib/geometry";
import { drawnAsTerrain, levelsReshaped, TerrainCells, terrainSurface } from "./relief";

const tilesById = Object.fromEntries((tiles as TileDef[]).map((def) => [def.id, def]));
const cells = new TerrainCells(tilesById);

type Placed = [x: number, y: number, z: number, ...tileIds: string[]];

function mapOf(placed: readonly Placed[]): MapFile {
  return placed.reduce(
    (map, [x, y, z, ...ids]) =>
      replaceStack(
        map,
        x,
        y,
        z,
        ids.map((tileId) => ({ tileId })),
      ),
    emptyMap(),
  );
}

function rect(x0: number, y0: number, x1: number, y1: number, z: number, ...ids: string[]) {
  const out: Placed[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push([x, y, z, ...ids]);
  return out;
}

/** The pieces over a point of the ground, as the height there over the world's floor. */
function heightsOver(map: MapFile, z: number, px: number, py: number): number[] {
  const out: number[] = [];
  for (const chunkX of [-1, 0, 1]) {
    for (const chunkY of [-1, 0, 1]) {
      const surface = terrainSurface(cells.round(map, chunkX, chunkY), z, chunkX, chunkY);
      if (!surface) continue;
      const { positions, heights, indices } = surface;
      const corner = (i: number) => {
        const height = heights[i * 2 + 1]!;
        const lift = height * PX_PER_HEIGHT;
        return { x: positions[i * 2]! + lift, y: positions[i * 2 + 1]! + lift, height };
      };
      for (let t = 0; t < indices.length; t += 3) {
        const [a, b, c] = [corner(indices[t]!), corner(indices[t + 1]!), corner(indices[t + 2]!)];
        const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
        if (Math.abs(area) < 1e-6) continue;
        const v = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / area;
        const w = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / area;
        if (v < 0 || w < 0 || v + w > 1) continue;
        out.push(a.height + v * (b.height - a.height) + w * (c.height - a.height));
      }
    }
  }
  return out;
}

/** The highest of them on two levels: the ground on a hill and the slope that leads up to it. */
const topOver = (map: MapFile, z: number, px: number, py: number) =>
  Math.max(...heightsOver(map, z, px, py), ...heightsOver(map, z - 1, px, py));

const middle = (cell: number) => (cell + 0.5) * CELL_SIZE + 0.3;

describe("the shape of a hill", () => {
  const hill = mapOf([
    ...rect(-6, -6, 24, 24, 0, "grass-2"),
    ...rect(4, 4, 18, 18, 0, "grass-2", "hill-wall"),
    ...rect(4, 4, 18, 18, 1, "grass-brink"),
  ]);

  it("is level under a body on the edge and flat where one stands at its foot", () => {
    expect(topOver(hill, 1, middle(10), middle(18))).toBeCloseTo(HEIGHT_PER_LEVEL, 1);
    for (const height of heightsOver(hill, 0, middle(10), middle(19) + 1)) {
      expect(height).toBeLessThan(0.1);
    }
  });

  it("is drawn once where a cliff crosses from one chunk into the next", () => {
    for (let px = 13 * CELL_SIZE + 0.3; px < 18 * CELL_SIZE; px += 1) {
      expect(heightsOver(hill, 0, px, 19 * CELL_SIZE - 0.7)).toHaveLength(1);
    }
  });

  it("stands as one face where a cliff is several levels high", () => {
    const wall = (levels: number) =>
      mapOf(Array.from({ length: levels }, (_, z) => rect(0, 0, 8, 8, z, "hill-wall")).flat());
    const edge = 9 * CELL_SIZE - 0.2;
    const [low] = heightsOver(wall(1), 0, middle(4), edge);
    const tall = [0, 1, 2].flatMap((z) => heightsOver(wall(3), z, middle(4), edge));
    expect(low).toBeGreaterThan(0);
    for (const height of tall) expect(height).toBeCloseTo(low! * 3, 4);
  });
});

it("covers the top of a cliff that has a cave right behind it", () => {
  const map = mapOf([
    ...rect(0, 0, 9, 9, 0, "dirt"),
    ...rect(0, 9, 9, 9, 0, "hill-wall"),
    ...rect(5, 8, 9, 8, 0, "hill-wall"),
    ...rect(0, 0, 9, 9, 1, "grass-2"),
  ]);
  const at = cells.in(map);
  for (let px = CELL_SIZE + 0.3; px < 8 * CELL_SIZE; px += 1) {
    const cell = Math.floor(px / CELL_SIZE);
    for (const y of [8, 9]) {
      if (!drawnAsTerrain(at, cell, y, 1, "grass-2")) continue;
      expect(topOver(map, 1, px, y * CELL_SIZE + 0.7)).toBeCloseTo(HEIGHT_PER_LEVEL, 1);
    }
  }
});

it("stands a waterfall against its cliff only where its pieces fill the level", () => {
  const drawn = (...ids: string[]) => {
    const map = mapOf([
      [0, 0, 0, "hill-wall"],
      [0, 1, 0, "sand", "water", ...ids],
    ]);
    return drawnAsTerrain(cells.in(map), 0, 1, 0, ids[0]!);
  };
  expect(drawn("waterfall-base", "waterfall-top")).toBe(true);
  expect(drawn("waterfall-base")).toBe(false);
});

describe("an edit to a hill", () => {
  const tall = [0, 1, 2].flatMap((z) => rect(0, 0, 3, 3, z, "hill-wall"));
  const levels = { z0: -2, z1: 6 };

  it("reshapes every level of the cliff it is in", () => {
    const before = mapOf(tall);
    const after = replaceStack(before, 3, 3, 2, []);
    const changed = levelsReshaped(cells.in(before), cells.in(after), 3, 3, 2, levels);
    expect(changed).toEqual([0, 1, 2, 3]);
  });

  it("is nothing when only a body moved", () => {
    const before = mapOf([...tall, [3, 4, 0, "grass-2"]]);
    const after = replaceStack(before, 3, 4, 0, [{ tileId: "grass-2" }, { tileId: "wolf" }]);
    expect(levelsReshaped(cells.in(before), cells.in(after), 3, 4, 0, levels)).toEqual([]);
  });
});

describe("a ramp", () => {
  const direction = "n" as const;
  const lane = (map: MapFile, x: number) => {
    const low = replaceStack(map, x, 2, 0, [{ tileId: "grass-2" }, { tileId: "ramp", direction }]);
    return replaceStack(low, x, 3, 0, [
      { tileId: "grass-2" },
      { tileId: "half-stone" },
      { tileId: "ramp", direction },
    ]);
  };
  const bare = mapOf([
    ...rect(0, 0, 9, 9, 0, "grass-2"),
    ...rect(0, 3, 9, 9, 0, "grass-2", "hill-wall"),
    ...rect(0, 3, 9, 9, 1, "grass-brink"),
    [4, 3, 0, "grass-2"],
    [4, 3, 1],
  ]);

  it("climbs straight, as wide as its cell, whatever the cliff beside it does", () => {
    const map = lane(bare, 4);
    for (const px of [4 * CELL_SIZE + 0.3, middle(4), 5 * CELL_SIZE - 0.3]) {
      for (let along = 0.5; along < 2 * CELL_SIZE; along += 3) {
        const [height] = heightsOver(map, 0, px, 2 * CELL_SIZE + along);
        expect(height).toBeCloseTo((along / (2 * CELL_SIZE)) * HEIGHT_PER_LEVEL, 4);
      }
      expect(topOver(map, 1, px, 4 * CELL_SIZE + 0.5)).toBeCloseTo(HEIGHT_PER_LEVEL, 4);
    }
  });

  it("is drawn anew when its low half, which touches no rock, is placed", () => {
    const whole = lane(bare, 4);
    const half = replaceStack(whole, 4, 2, 0, [{ tileId: "grass-2" }]);
    const levels = { z0: 0, z1: 0 };
    expect(levelsReshaped(cells.in(half), cells.in(whole), 4, 2, 0, levels)).toEqual([0]);
  });
});
