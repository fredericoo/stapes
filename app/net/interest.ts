import { chunkKeyAt, chunkKeyFor, getChunk, listChunkKeys, presentLevels } from "../lib/mapData";
import { LIGHT_APRON, LIGHT_CHUNK_SIZE, LIGHT_WINDOW_MARGIN } from "../lib/lightingChunks";
import { MAX_LIGHT_LEVEL } from "../lib/types";
import { CHUNK_SIZE, levelKey } from "../lib/types";
import { MAP_FILE_VERSION } from "../lib/types";
import type { FlatMapFile, MapFile, PlacedTile } from "../lib/types";
import { cellsPerLevel } from "../lib/geometry";
import { GAME_PROJECTION } from "../lib/projection";
import {
  MESH_WINDOW_MARGIN,
  VIEW_CELLS,
  VIEW_LEVEL_REACH,
  VIEW_LEVEL_REACH_CELLS,
  VIEW_REACH_CELLS,
} from "../lib/view";

/**
 * The client's light window is the union of the drawn levels' rects, and
 * those levels are measured from the viewer, so the projection's shift adds
 * `VIEW_LEVEL_REACH_CELLS` a side here however deep the world goes.
 * The window's last cell is itself in the light chunk it brings in.
 */
export const INTEREST_REACH_CELLS =
  VIEW_REACH_CELLS +
  VIEW_LEVEL_REACH_CELLS +
  LIGHT_WINDOW_MARGIN +
  (LIGHT_CHUNK_SIZE - 1) +
  LIGHT_APRON;

export const INTEREST_REACH_CHUNKS = Math.ceil(INTEREST_REACH_CELLS / CHUNK_SIZE);

export const BODY_REACH_ON_LEVEL = Math.ceil(VIEW_CELLS / 2) + MESH_WINDOW_MARGIN + MAX_LIGHT_LEVEL;

export const BODY_REACH_CELLS = BODY_REACH_ON_LEVEL + VIEW_LEVEL_REACH_CELLS;

export function withinBodyReach(
  at: { x: number; y: number; z: number },
  x: number,
  y: number,
  z: number,
): boolean {
  return withinBodyReachOf(at.x, at.y, at.z, x, y, z);
}

export function withinBodyReachOf(
  atX: number,
  atY: number,
  atZ: number,
  x: number,
  y: number,
  z: number,
): boolean {
  const levels = Math.abs(z - atZ);
  if (levels > VIEW_LEVEL_REACH) return false;
  const reach = BODY_REACH_ON_LEVEL + Math.ceil(levels * cellsPerLevel(GAME_PROJECTION));
  return Math.abs(x - atX) <= reach && Math.abs(y - atY) <= reach;
}

const BODY_GRID_CELLS = CHUNK_SIZE;

/** One number per bucket: offset by 0x8000 so a negative coordinate cannot collide with a positive one. */
function bodyGridKey(bx: number, by: number): number {
  return (bx + 0x8000) * 0x10000 + (by + 0x8000);
}

export class BodyGrid {
  private readonly buckets = new Map<number, number[]>();

  constructor(private readonly bodies: ReadonlyArray<{ x: number; y: number; z: number }>) {
    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i]!;
      const key = bodyGridKey(
        Math.floor(body.x / BODY_GRID_CELLS),
        Math.floor(body.y / BODY_GRID_CELLS),
      );
      const bucket = this.buckets.get(key);
      if (bucket) bucket.push(i);
      else this.buckets.set(key, [i]);
    }
  }

  near(at: { x: number; y: number; z: number }): number[] {
    const out: number[] = [];
    const minX = Math.floor((at.x - BODY_REACH_CELLS) / BODY_GRID_CELLS);
    const maxX = Math.floor((at.x + BODY_REACH_CELLS) / BODY_GRID_CELLS);
    const minY = Math.floor((at.y - BODY_REACH_CELLS) / BODY_GRID_CELLS);
    const maxY = Math.floor((at.y + BODY_REACH_CELLS) / BODY_GRID_CELLS);
    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        const bucket = this.buckets.get(bodyGridKey(bx, by));
        if (!bucket) continue;
        for (const i of bucket) {
          const body = this.bodies[i]!;
          if (withinBodyReach(at, body.x, body.y, body.z)) out.push(i);
        }
      }
    }
    return out;
  }
}

export function interestChunks(x: number, y: number): Set<string> {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cy = Math.floor(y / CHUNK_SIZE);
  const out = new Set<string>();
  for (let dx = -INTEREST_REACH_CHUNKS; dx <= INTEREST_REACH_CHUNKS; dx++) {
    for (let dy = -INTEREST_REACH_CHUNKS; dy <= INTEREST_REACH_CHUNKS; dy++) {
      out.add(chunkKeyAt(cx + dx, cy + dy));
    }
  }
  return out;
}

/**
 * The server can be a step or two ahead of the position a client last heard,
 * so a client keeps one chunk past the reach; anything further is outside
 * what the server counts as sent, and coming back into reach re-sends it whole.
 */
export const KEPT_PAST_REACH_CHUNKS = 1;

export function chunksOutOfReach(map: MapFile, x: number, y: number): Set<string> {
  const cx = Math.floor(x / CHUNK_SIZE);
  const cy = Math.floor(y / CHUNK_SIZE);
  const keep = INTEREST_REACH_CHUNKS + KEPT_PAST_REACH_CHUNKS;
  const out = new Set<string>();
  for (const z of presentLevels(map)) {
    for (const key of listChunkKeys(map, z)) {
      const comma = key.indexOf(",");
      const far =
        Math.abs(Number(key.slice(0, comma)) - cx) > keep ||
        Math.abs(Number(key.slice(comma + 1)) - cy) > keep;
      if (far) out.add(key);
    }
  }
  return out;
}

export function covers(chunks: ReadonlySet<string>, x: number, y: number): boolean {
  return chunks.has(chunkKeyFor(x, y));
}

export function sameChunks(a: ReadonlySet<string> | undefined, b: ReadonlySet<string>): boolean {
  if (a === undefined || a.size !== b.size) return false;
  for (const key of b) if (!a.has(key)) return false;
  return true;
}

export function chunksEntered(
  before: ReadonlySet<string> | undefined,
  now: ReadonlySet<string>,
  at: { x: number; y: number },
): string[] {
  const out: string[] = [];
  for (const key of now) {
    if (before?.has(key)) continue;
    out.push(key);
  }
  if (out.length < 2) return out;
  const cx = Math.floor(at.x / CHUNK_SIZE);
  const cy = Math.floor(at.y / CHUNK_SIZE);
  const distance = (key: string) => {
    const comma = key.indexOf(",");
    const kx = Number(key.slice(0, comma));
    const ky = Number(key.slice(comma + 1));
    return Math.max(Math.abs(kx - cx), Math.abs(ky - cy));
  };
  return out.sort((a, b) => distance(a) - distance(b));
}

export function visibleStack(stack: PlacedTile[], held: ReadonlySet<string>): PlacedTile[] {
  let out: PlacedTile[] | null = null;
  for (let i = 0; i < stack.length; i++) {
    const placed = stack[i]!;
    if (!placed.owner || held.has(placed.owner)) {
      out?.push(placed);
      continue;
    }
    out ??= stack.slice(0, i);
  }
  return out ?? stack;
}

export function cellsOfChunks(
  map: MapFile,
  chunks: Iterable<string>,
  held: ReadonlySet<string>,
): Array<{ x: number; y: number; z: number; stack: PlacedTile[] }> {
  const out: Array<{ x: number; y: number; z: number; stack: PlacedTile[] }> = [];
  for (const chunk of chunks) {
    for (const z of presentLevels(map)) {
      const cells = getChunk(map, z, chunk);
      if (!cells) continue;
      for (const key in cells) {
        const comma = key.indexOf(",");
        out.push({
          x: Number(key.slice(0, comma)),
          y: Number(key.slice(comma + 1)),
          z,
          stack: visibleStack(cells[key]!, held),
        });
      }
    }
  }
  return out;
}

export function mapOfInterest(
  map: MapFile,
  chunks: ReadonlySet<string>,
  held: ReadonlySet<string>,
): FlatMapFile {
  const levels: FlatMapFile["levels"] = {};
  for (const z of presentLevels(map)) {
    const present = listChunkKeys(map, z);
    const walk = present.length < chunks.size ? present : [...chunks];
    for (const chunk of walk) {
      if (!chunks.has(chunk)) continue;
      const cells = getChunk(map, z, chunk);
      if (!cells) continue;
      for (const key in cells) {
        (levels[levelKey(z)] ??= {})[key] = visibleStack(cells[key]!, held);
      }
    }
  }
  return { version: MAP_FILE_VERSION, levels };
}
