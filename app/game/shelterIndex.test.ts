import { describe, expect, it } from "vitest";
import { emptyMap, replaceStack } from "../lib/mapData";
import { tile } from "../lib/testTile";
import type { MapFile } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { ShelterIndex } from "./shelterIndex";
import type { Sky } from "./weatherOn";

const HALF = 20;
const REACH_CELLS = 8;
const RAIN: Sky = { weather: "rain", areas: [] };
const BODY = { x: 0, y: 0, abs: 0 };

const tilesById = tilesByIdFromList([tile({ id: "grass", height: 0 })]);

function field(): MapFile {
  let map = emptyMap();
  for (let x = -HALF; x <= HALF; x++) {
    for (let y = -HALF; y <= HALF; y++) {
      map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
    }
  }
  return map;
}

function roofed(map: MapFile, x: number, y: number): MapFile {
  return replaceStack(map, x, y, 1, [{ tileId: "grass" }]);
}

function mayShelter(index: ShelterIndex, map: MapFile, sky: Sky = RAIN): boolean {
  return index.mayShelterWithin(map, sky, BODY, REACH_CELLS, "rain", tilesById);
}

describe("ShelterIndex", () => {
  it("rules out shelter when no roof is within reach", () => {
    expect(mayShelter(new ShelterIndex(), roofed(field(), REACH_CELLS + 1, 0))).toBe(false);
  });

  it("keeps shelter possible for a roof at the edge of reach", () => {
    expect(mayShelter(new ShelterIndex(), roofed(field(), REACH_CELLS, -REACH_CELLS))).toBe(true);
  });

  it("keeps shelter possible where the rain stops, roof or not", () => {
    const sky: Sky = {
      weather: "rain",
      areas: [{ x0: REACH_CELLS, y0: 0, x1: HALF, y1: 0, rain: false, fog: false }],
    };
    expect(mayShelter(new ShelterIndex(), field(), sky)).toBe(true);
  });

  it("sees a roof built after it last looked once that cell is forgotten", () => {
    const index = new ShelterIndex();
    expect(mayShelter(index, field())).toBe(false);

    const map = roofed(field(), 3, 0);
    index.forgetCell({ x: 3, y: 0, z: 1 });
    expect(mayShelter(index, map)).toBe(true);
  });
});
