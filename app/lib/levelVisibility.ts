import { chunkKeyAt, chunkKeyFor, getChunk, getStack } from "./mapData";
import { type CellOcclusion, rayTransmission, stackOcclusion } from "./lighting";
import type { ChunkCells, LevelChunks, MapFile, PlacedTile, TileDef } from "./types";
import { CHUNK_SIZE, HEIGHT_PER_LEVEL, MAX_LEVEL, MIN_LEVEL, coordKey, levelKey } from "./types";
import { stepsOver } from "./geometry";
import { viewLevels } from "./view";

export const VIEW_RADIUS = 2.5;

const TRANSMISSION_EPSILON = 1e-3;

export type ViewAnchor = { x: number; y: number; z: number };

export type ViewAnchorActor = {
  x: number;
  y: number;
  z: number;
  walk: { to: { x: number; y: number; z: number } } | null;
  fall: { landingAbs: number } | null;
};

function cellKey(x: number, y: number, z: number): string {
  return `${z}:${coordKey(x, y)}`;
}

function levelForFeetAbs(feetAbs: number): number {
  let z = Math.floor(feetAbs / HEIGHT_PER_LEVEL);
  if (z < MIN_LEVEL) z = MIN_LEVEL;
  if (z > MAX_LEVEL) z = MAX_LEVEL;
  return z;
}

export function viewAnchorFor(actor: ViewAnchorActor): ViewAnchor {
  if (actor.walk) {
    return { x: actor.walk.to.x, y: actor.walk.to.y, z: actor.walk.to.z };
  }
  if (actor.fall) {
    return {
      x: actor.x,
      y: actor.y,
      z: levelForFeetAbs(actor.fall.landingAbs),
    };
  }
  return { x: actor.x, y: actor.y, z: actor.z };
}

function buildOcclusion(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  view: ViewAnchor,
  span: number,
): Map<string, CellOcclusion> {
  const occlusion = new Map<string, CellOcclusion>();
  if (!map.levels[levelKey(view.z)]) return occlusion;

  for (let y = view.y - span; y <= view.y + span; y++) {
    for (let x = view.x - span; x <= view.x + span; x++) {
      const stack = getStack(map, x, y, view.z);
      if (!stack.length) continue;
      const occ = stackOcclusion(stack, tilesById);
      if (occ.opacity > 0 || occ.sealsLevel) {
        occlusion.set(cellKey(x, y, view.z), occ);
      }
    }
  }
  return occlusion;
}

function standsAlone(stack: readonly PlacedTile[], tilesById: Record<string, TileDef>): boolean {
  if (stack.length === 0) return false;
  for (const p of stack) if (tilesById[p.tileId]?.cutAlone !== true) return false;
  return true;
}

/** Nothing above the drawn levels is drawn, so nothing there needs cutting. */
function contentAbove(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  x: number,
  y: number,
  viewZ: number,
  into: number[],
): number[] {
  into.length = 0;
  const top = viewLevels(viewZ).z1;
  for (let z = viewZ + 1; z <= top; z++) {
    const stack = getStack(map, x, y, z);
    if (stack.length > 0 && !standsAlone(stack, tilesById)) into.push(z);
  }
  return into;
}

function hideRayClear(
  x0: number,
  y0: number,
  z: number,
  x1: number,
  y1: number,
  occlusion: Map<string, CellOcclusion>,
): boolean {
  if (x0 === x1 && y0 === y1) return true;

  const transmission = rayTransmission(x0, y0, z, x1, y1, z, occlusion);
  if (transmission < TRANSMISSION_EPSILON) return false;

  const dest = occlusion.get(cellKey(x1, y1, z));
  if (dest && dest.opacity >= 1 - TRANSMISSION_EPSILON) return false;

  return true;
}

/**
 * Measured, not guessed: sampling every anchor across `data/map.json`, the
 * largest structure the shipped map cuts is 392 cells and every underground
 * anchor refuses. Past the cap the cut degrades to the whole storey rather
 * than a truncated fill, so raising or lowering this only changes how much
 * work is spent discovering that a cave ceiling is not a building.
 */
export const MAX_CUT_CELLS = 1024;

export type RoofCut = {
  readonly floor: number;
  readonly cells: ReadonlyMap<number, ReadonlySet<string>> | null;
};

export function cutHides(cut: RoofCut | undefined, x: number, y: number, z: number): boolean {
  if (!cut || z <= cut.floor) return false;
  if (cut.cells === null) return true;
  return cut.cells.get(z)?.has(coordKey(x, y)) === true;
}

export function cutHidesWholeLevel(cut: RoofCut | undefined, z: number): boolean {
  return cut !== undefined && cut.cells === null && z > cut.floor;
}

/**
 * Where a `cutAlone` cell can be drawn over the viewer: round the nearer of
 * the cells `stepsOver` gives, as the diagonal seed below, but centred
 * half a cell further south-east and reaching a little more than a cell,
 * because a crown spreads past its own cell and rises above it.
 */
const ALONE_REACH = 1.6;
const ALONE_WINDOW: ReadonlyArray<readonly [number, number]> = (() => {
  const out: Array<[number, number]> = [];
  for (let dy = -1; dy <= 2; dy++) {
    for (let dx = -1; dx <= 2; dx++) {
      if ((dx - 0.5) ** 2 + (dy - 0.5) ** 2 <= ALONE_REACH ** 2) out.push([dx, dy]);
    }
  }
  return out;
})();

type Seed = { x: number; y: number; z: number; alone?: true };

function cutSeeds(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  view: ViewAnchor,
  radius: number,
): Seed[] {
  const r2 = radius * radius;
  const span = Math.ceil(radius);
  const occlusion = buildOcclusion(map, tilesById, view, span);
  const seeds: Seed[] = [];
  const levels: number[] = [];

  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      if (dx * dx + dy * dy > r2) continue;

      const x = view.x + dx;
      const y = view.y + dy;
      if (contentAbove(map, tilesById, x, y, view.z, levels).length === 0) continue;
      if (!hideRayClear(view.x, view.y, view.z, x, y, occlusion)) continue;

      for (const z of levels) seeds.push({ x, y, z });
    }
  }
  /**
   * The projection draws cells further south-east on higher levels over the
   * viewer's own cell (`stepsOver`), so that
   * content hides the viewer even when nothing is straight above them and a
   * wall on their own storey stops the probe from seeing under it.
   */
  for (let z = view.z + 1; z <= MAX_LEVEL; z++) {
    const steps = stepsOver(z - view.z);
    for (const dy of steps) {
      for (const dx of steps) {
        const x = view.x + dx;
        const y = view.y + dy;
        const stack = getStack(map, x, y, z);
        if (stack.length > 0 && !standsAlone(stack, tilesById)) seeds.push({ x, y, z });
      }
    }
  }
  const top = viewLevels(view.z).z1;
  for (let z = view.z + 1; z <= top; z++) {
    const step = stepsOver(z - view.z)[0]!;
    for (const [dx, dy] of ALONE_WINDOW) {
      const x = view.x + step + dx;
      const y = view.y + step + dy;
      if (standsAlone(getStack(map, x, y, z), tilesById)) seeds.push({ x, y, z, alone: true });
    }
  }
  return seeds;
}

/**
 * 26-way adjacency, deliberately the most generous there is: merging two
 * structures that only touch at a corner costs one extra roof lifting with
 * yours, while splitting a structure costs a hard diagonal edge through a
 * building. Including the level above and below keeps a two-storey house
 * whose upper floor sits one cell in from its roof from cutting as two
 * things. A `cutAlone` cell is the exception: it is reached only from the
 * cell straight above or below it, and reaches only those, so a tree is cut
 * as its own column and never with the wood or the hill beside it.
 */
function fillStructure(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  floor: number,
  seeds: readonly Seed[],
): Map<number, Set<string>> | null {
  const byLevel = new Map<number, Set<string>>();
  const queue = [...seeds];
  const top = viewLevels(floor).z1;
  let size = 0;

  const claim = (x: number, y: number, z: number): boolean => {
    let level = byLevel.get(z);
    if (!level) {
      level = new Set();
      byLevel.set(z, level);
    }
    const key = coordKey(x, y);
    if (level.has(key)) return false;
    level.add(key);
    size++;
    return true;
  };

  for (const seed of seeds) claim(seed.x, seed.y, seed.z);

  /**
   * This occupancy test is the whole cost of the fill, so it does not go
   * through `getStack`, which builds three keys per probe. Neighbours are
   * adjacent by construction, so nearly all of them share a chunk with the
   * one before, and holding the last level and chunk record makes the common
   * case a single object lookup instead.
   */
  let lastZ = Number.NaN;
  let lastLevel: LevelChunks | undefined;
  let lastChunkKey = "";
  let lastChunk: ChunkCells | undefined;
  const stackOf = (x: number, y: number, z: number): readonly PlacedTile[] | undefined => {
    if (z !== lastZ) {
      lastZ = z;
      lastLevel = map.levels[levelKey(z)];
      lastChunkKey = "";
      lastChunk = undefined;
    }
    if (lastLevel === undefined) return undefined;
    const chunkKey = chunkKeyFor(x, y);
    if (chunkKey !== lastChunkKey) {
      lastChunkKey = chunkKey;
      lastChunk = lastLevel[chunkKey];
    }
    const stack = lastChunk?.[coordKey(x, y)];
    return stack !== undefined && stack.length > 0 ? stack : undefined;
  };

  for (let head = 0; head < queue.length; head++) {
    if (size > MAX_CUT_CELLS) return null;
    const cell = queue[head]!;
    for (let dz = -1; dz <= 1; dz++) {
      const z = cell.z + dz;
      if (z <= floor || z > top) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          if (cell.alone && (dx !== 0 || dy !== 0)) continue;
          const x = cell.x + dx;
          const y = cell.y + dy;
          const stack = stackOf(x, y, z);
          if (!stack) continue;
          const alone = standsAlone(stack, tilesById);
          if (alone !== (cell.alone === true && dx === 0 && dy === 0)) continue;
          if (!claim(x, y, z)) continue;
          queue.push(alone ? { x, y, z, alone } : { x, y, z });
        }
      }
    }
  }

  return byLevel;
}

export function roofCutFor(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  view: ViewAnchor,
  radius = VIEW_RADIUS,
): RoofCut | undefined {
  const seeds = cutSeeds(map, tilesById, view, radius);
  if (seeds.length === 0) return undefined;
  return { floor: view.z, cells: fillStructure(map, tilesById, view.z, seeds) };
}

export function cutProbeChunks(map: MapFile, view: ViewAnchor, radius = VIEW_RADIUS): unknown[] {
  const span = Math.ceil(radius);
  const out: unknown[] = [];
  const { z0, z1 } = viewLevels(view.z);
  /** The `cutAlone` window runs down the diagonal to the top drawn level. */
  const reach = Math.max(span, stepsOver(z1 - view.z)[0]! + 2);
  const cx0 = Math.floor((view.x - span) / CHUNK_SIZE);
  const cx1 = Math.floor((view.x + reach) / CHUNK_SIZE);
  const cy0 = Math.floor((view.y - span) / CHUNK_SIZE);
  const cy1 = Math.floor((view.y + reach) / CHUNK_SIZE);
  for (let z = z0; z <= z1; z++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        out.push(getChunk(map, z, chunkKeyAt(cx, cy)));
      }
    }
  }
  return out;
}

export function sameProbeChunks(a: readonly unknown[] | undefined, b: readonly unknown[]): boolean {
  if (a === undefined || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
