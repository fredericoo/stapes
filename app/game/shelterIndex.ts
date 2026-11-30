import { chunkIndexOf, chunkKeyAt, chunkKeyFor } from "../lib/mapData";
import { CHUNK_SIZE, type Coord, type MapFile, type TileDef } from "../lib/types";
import type { ShelterFrom } from "../lib/weather";
import { MAX_CLIMB_HEIGHT } from "./constants";
import { listStandingSurfaces } from "./movement";
import { underOpenSky, type Sky } from "./weatherOn";

type CoveredSurface = { x: number; y: number; abs: number };

/**
 * Where a roof is, chunk by chunk, so a body can be told there is no shelter
 * within reach without flooding for it. A chunk's list is read the first time
 * it is asked about and dropped when any cell in it is written.
 */
export class ShelterIndex {
  private readonly covered = new Map<string, readonly CoveredSurface[]>();

  forgetCell(cell: Coord) {
    this.covered.delete(chunkKeyFor(cell.x, cell.y));
  }

  forgetChunks(chunkKeys: ReadonlySet<string>) {
    for (const key of chunkKeys) this.covered.delete(key);
  }

  forgetAll() {
    this.covered.clear();
  }

  /**
   * False only when no cell the shelter flood could reach is out of
   * `shelterFrom`. Every leg of that flood moves one cell across, climbs at
   * most `MAX_CLIMB_HEIGHT` and costs at least one, so within `cells` it stays
   * inside this square and this band of heights.
   */
  mayShelterWithin(
    map: MapFile,
    sky: Sky,
    at: { x: number; y: number; abs: number },
    cells: number,
    shelterFrom: ShelterFrom,
    tilesById: Record<string, TileDef>,
  ): boolean {
    if (shelterFrom === "fog") return true;
    if (shelterFrom === "rain" && rainStopsWithin(sky, at, cells)) return true;

    const reachAbs = cells * MAX_CLIMB_HEIGHT;
    for (let cx = chunkIndexOf(at.x - cells); cx <= chunkIndexOf(at.x + cells); cx++) {
      for (let cy = chunkIndexOf(at.y - cells); cy <= chunkIndexOf(at.y + cells); cy++) {
        const surfaces = this.chunk(map, cx, cy, tilesById);
        if (surfaces.some((s) => withinReach(s, at, cells, reachAbs))) return true;
      }
    }
    return false;
  }

  private chunk(
    map: MapFile,
    cx: number,
    cy: number,
    tilesById: Record<string, TileDef>,
  ): readonly CoveredSurface[] {
    const key = chunkKeyAt(cx, cy);
    const known = this.covered.get(key);
    if (known) return known;
    const found = coveredSurfacesIn(map, cx, cy, tilesById);
    this.covered.set(key, found);
    return found;
  }
}

function coveredSurfacesIn(
  map: MapFile,
  cx: number,
  cy: number,
  tilesById: Record<string, TileDef>,
): CoveredSurface[] {
  const out: CoveredSurface[] = [];
  for (let x = cx * CHUNK_SIZE; x < (cx + 1) * CHUNK_SIZE; x++) {
    for (let y = cy * CHUNK_SIZE; y < (cy + 1) * CHUNK_SIZE; y++) {
      for (const surface of listStandingSurfaces(map, x, y, tilesById)) {
        if (!underOpenSky(map, { x, y, z: surface.z }, tilesById)) {
          out.push({ x, y, abs: surface.abs });
        }
      }
    }
  }
  return out;
}

function withinReach(
  surface: CoveredSurface,
  at: { x: number; y: number; abs: number },
  cells: number,
  reachAbs: number,
): boolean {
  return (
    Math.abs(surface.x - at.x) <= cells &&
    Math.abs(surface.y - at.y) <= cells &&
    Math.abs(surface.abs - at.abs) <= reachAbs
  );
}

/** Whether any weather area the rain does not reach overlaps the square; a later area can cover it again, so this may say yes for nothing. */
function rainStopsWithin(sky: Sky, at: { x: number; y: number }, cells: number): boolean {
  if (sky.weather !== "rain") return true;
  return sky.areas.some(
    (area) =>
      !area.rain &&
      area.x1 >= at.x - cells &&
      area.x0 <= at.x + cells &&
      area.y1 >= at.y - cells &&
      area.y0 <= at.y + cells,
  );
}
