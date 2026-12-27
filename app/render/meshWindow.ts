import { chunkKeyAt } from "../lib/mapData";
import { CHUNK_SIZE, levelKey, parseCoordKey } from "../lib/types";
import type { MapFile } from "../lib/types";
import type { WorldRect } from "../lib/lightingChunks";
import { type LevelRange, MESH_WINDOW_MARGIN } from "../lib/view";

/** The camera's rect on level 0, the levels drawn through it, and how many cells each moves the rect. */
export type MeshWindow = WorldRect & { levels: LevelRange; cellsPerLevel: number };

export { MESH_WINDOW_MARGIN } from "../lib/view";

/**
 * How far past the window a chunk is built in the frame it is first wanted.
 * The tallest art stands this many cells above its own cell, so a chunk this
 * near can already be drawn into the view. The rest of `MESH_WINDOW_MARGIN` is
 * warning, and is built a few chunks a frame.
 */
export const MESH_BUILD_NOW_MARGIN = 3;

export type ChunkAddress = { z: number; chunk: string };

export function chunkAddressKey(z: number, chunk: string): string {
  return `${z}:${chunk}`;
}

function levelRect(window: MeshWindow, z: number, margin = MESH_WINDOW_MARGIN): WorldRect {
  const near = Math.floor(z * window.cellsPerLevel) - margin;
  const far = Math.ceil(z * window.cellsPerLevel) + margin;
  return {
    x0: window.x0 + near,
    y0: window.y0 + near,
    x1: window.x1 + far,
    y1: window.y1 + far,
  };
}

export function cellInMeshWindow(window: MeshWindow, x: number, y: number, z: number): boolean {
  if (z < window.levels.z0 || z > window.levels.z1) return false;
  const rect = levelRect(window, z);
  return x >= rect.x0 && x <= rect.x1 && y >= rect.y0 && y <= rect.y1;
}

export function visibleChunkKeys(
  map: MapFile,
  window: MeshWindow,
  margin = MESH_WINDOW_MARGIN,
): Set<string> {
  const wanted = new Set<string>();
  for (let z = window.levels.z0; z <= window.levels.z1; z++) {
    const level = map.levels[levelKey(z)];
    if (level === undefined) continue;

    const rect = levelRect(window, z, margin);
    const cx0 = Math.floor(rect.x0 / CHUNK_SIZE);
    const cx1 = Math.floor(rect.x1 / CHUNK_SIZE);
    const cy0 = Math.floor(rect.y0 / CHUNK_SIZE);
    const cy1 = Math.floor(rect.y1 / CHUNK_SIZE);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const chunk = chunkKeyAt(cx, cy);
        if (level[chunk] === undefined) continue;
        wanted.add(chunkAddressKey(z, chunk));
      }
    }
  }
  return wanted;
}

export function parseChunkAddress(key: string): ChunkAddress {
  const at = key.indexOf(":");
  return { z: Number(key.slice(0, at)), chunk: key.slice(at + 1) };
}

/** A quarter of the 8.3ms a frame has at 120fps. */
export const CHUNK_BUILD_BUDGET_MS = 2;

/**
 * Builds the queued chunks nearest the window first, until the frame's budget
 * is spent, and always at least one so the queue drains on a slow machine too.
 * Each built chunk is taken off `queue`.
 */
export function buildQueuedNearestFirst(
  queue: Set<string>,
  window: MeshWindow,
  build: (key: string, z: number, chunk: string) => void,
  budgetMs = CHUNK_BUILD_BUDGET_MS,
) {
  const midX = (window.x0 + window.x1) / 2;
  const midY = (window.y0 + window.y1) / 2;
  const order = [...queue].map((key) => {
    const { z, chunk } = parseChunkAddress(key);
    const { x, y } = parseCoordKey(chunk);
    const shift = z * window.cellsPerLevel;
    const dx = (x + 0.5) * CHUNK_SIZE - shift - midX;
    const dy = (y + 0.5) * CHUNK_SIZE - shift - midY;
    return { key, z, chunk, distance: dx * dx + dy * dy };
  });
  order.sort((a, b) => a.distance - b.distance);

  const deadline = performance.now() + budgetMs;
  for (const { key, z, chunk } of order) {
    queue.delete(key);
    build(key, z, chunk);
    if (performance.now() >= deadline) break;
  }
}
