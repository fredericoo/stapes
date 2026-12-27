import { chunkKeyAt, chunkWritesInPlace, getChunk, getStack } from "../../lib/mapData";
import {
  CELL_SIZE,
  CHUNK_SIZE,
  type ChunkCells,
  type Direction,
  HEIGHT_PER_LEVEL,
  type MapFile,
  type PlacedTile,
  type TileDef,
  parseCoordKey,
  resolveIntangible,
} from "../../lib/types";
import { isMobileTile } from "../../lib/interactions";
import { PX_PER_HEIGHT } from "../../lib/geometry";
import {
  groundOf,
  halfBlockRock,
  isCaveMouth,
  isFall,
  NO_GROUND,
  rampOf,
  rockOf,
} from "./materials";

/** Art pixels between two corners of the surface. */
const STEP = 2;
const SIDE = CELL_SIZE / STEP + 1;
/** A corner either side of the cell as well, so its normals agree with the next cell's. */
const PADDED = SIDE + 2;

/** How far rock's edge is spread, in art pixels. With the wobble and the padding it must stay within one cell. */
const SPREAD = 4.8;
const WOBBLE_PX = 1.1;
/** The shares of rock round a point at which the surface leaves the floor and reaches the top. */
const FOOT_SHARE = 0.12;
const TOP_SHARE = 0.86;

const FLAT_SLACK = 0.02;
const MAX_TIERS = 16;

type RampAt = { base: number; up: Direction; ground: number; rock: number };

/** What one cell of one level adds to the shape of the ground. */
export type TerrainCell = {
  rock: number | undefined;
  ramp: RampAt | undefined;
  mouth: "ns" | "ew" | undefined;
  /** The ground drawn on this level's floor here. */
  ground: number | undefined;
  /** Whether there is a floor or rock, either of which lies on something. */
  floor: boolean;
  /** `ROCK`, `FLOOR` and `MOUTH`, for asking about many cells at once. */
  fill: number;
};

const ROCK = 1;
const FLOOR = 2;
const MOUTH = 4;

const EMPTY: TerrainCell = {
  rock: undefined,
  ramp: undefined,
  mouth: undefined,
  ground: undefined,
  floor: false,
  fill: 0,
};

const OPPOSITE: Record<Direction, Direction> = { n: "s", s: "n", e: "w", w: "e" };
const AHEAD: Record<Direction, readonly [number, number]> = {
  n: [0, -1],
  s: [0, 1],
  e: [1, 0],
  w: [-1, 0],
};

function readCell(stack: readonly PlacedTile[], floors: ReadonlySet<string>): TerrainCell {
  let rock: number | undefined;
  let ramp: RampAt | undefined;
  let mouth: TerrainCell["mouth"];
  let ground: number | undefined;
  let floor = false;
  let halves = 0;
  let halfRock = 0;
  for (const placed of stack) {
    const id = placed.tileId;
    rock ??= rockOf(id);
    floor ||= floors.has(id);
    if (halves === 0) ground = groundOf(id) ?? ground;
    if (isCaveMouth(id)) mouth = placed.direction === "e" || placed.direction === "w" ? "ew" : "ns";
    const half = halfBlockRock(id);
    if (half !== undefined) {
      halves++;
      halfRock = half;
    }
    const slope = rampOf(id);
    if (slope !== undefined) {
      ramp = {
        base: (halves * HEIGHT_PER_LEVEL) / 2,
        up: OPPOSITE[(placed.direction ?? "s") as Direction],
        ...slope,
      };
    }
  }
  if (halves >= 2) rock ??= halfRock;
  if (rock === undefined && !ramp && ground === undefined && !floor) return EMPTY;
  floor ||= rock !== undefined;
  const fill = (rock === undefined ? 0 : ROCK) | (floor ? FLOOR : 0) | (mouth ? MOUTH : 0);
  return { rock, ramp, mouth, ground, floor, fill };
}

/** What each cell adds to the shape of the ground. */
export interface Terrain {
  at(x: number, y: number, z: number): TerrainCell;
  fillAt(x: number, y: number, z: number): number;
}

type ChunkFill = { writes: number; cells: Uint8Array };

/** Reads each stack once for as long as it is on a map, and each chunk until it is written to. */
export class TerrainCells {
  private readonly known = new WeakMap<readonly PlacedTile[], TerrainCell>();
  private readonly fills = new WeakMap<ChunkCells, ChunkFill>();
  private readonly floors: ReadonlySet<string>;

  constructor(readonly tilesById: Record<string, TileDef>) {
    this.floors = new Set(
      Object.values(tilesById)
        .filter((def) => def.height === 0 && !isMobileTile(def) && !resolveIntangible(def))
        .map((def) => def.id),
    );
  }

  read(stack: readonly PlacedTile[]): TerrainCell {
    if (stack.length === 0) return EMPTY;
    let cell = this.known.get(stack);
    if (!cell) {
      cell = readCell(stack, this.floors);
      this.known.set(stack, cell);
    }
    return cell;
  }

  in(map: MapFile): Terrain {
    const at = (x: number, y: number, z: number) => this.read(getStack(map, x, y, z));
    return { at, fillAt: (x, y, z) => at(x, y, z).fill };
  }

  /** The cells in and round one chunk, on every level, each of which is asked for many times. */
  round(map: MapFile, chunkX: number, chunkY: number): Terrain {
    const x0 = chunkX * CHUNK_SIZE - MARGIN;
    const y0 = chunkY * CHUNK_SIZE - MARGIN;
    const levels = new Map<number, Uint8Array>();
    let lastZ = Number.NaN;
    let last: Uint8Array = NOTHING_FILLED;
    return {
      at: (x, y, z) => this.read(getStack(map, x, y, z)),
      fillAt: (x, y, z) => {
        if (z !== lastZ) {
          last = levels.get(z) ?? this.fillRound(map, z, chunkX, chunkY);
          levels.set(z, last);
          lastZ = z;
        }
        return last[(y - y0) * SPAN + x - x0]!;
      },
    };
  }

  private fillRound(map: MapFile, z: number, chunkX: number, chunkY: number): Uint8Array {
    const out = new Uint8Array(SPAN * SPAN);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const chunk = getChunk(map, z, chunkKeyAt(chunkX + dx, chunkY + dy));
        if (!chunk) continue;
        const cells = this.fillOf(chunk);
        const left = dx * CHUNK_SIZE + MARGIN;
        const top = dy * CHUNK_SIZE + MARGIN;
        const from = Math.max(0, left);
        const to = Math.min(SPAN, left + CHUNK_SIZE);
        for (let y = Math.max(0, top); y < Math.min(SPAN, top + CHUNK_SIZE); y++) {
          const row = (y - top) * CHUNK_SIZE - left;
          for (let x = from; x < to; x++) out[y * SPAN + x] = cells[row + x]!;
        }
      }
    }
    return out;
  }

  private fillOf(chunk: ChunkCells): Uint8Array {
    const writes = chunkWritesInPlace(chunk);
    const known = this.fills.get(chunk);
    if (known?.writes === writes) return known.cells;
    const cells = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    for (const key in chunk) {
      const { fill } = this.read(chunk[key]!);
      if (fill === 0) continue;
      const { x, y } = parseCoordKey(key);
      cells[(y & (CHUNK_SIZE - 1)) * CHUNK_SIZE + (x & (CHUNK_SIZE - 1))] = fill;
    }
    this.fills.set(chunk, { writes, cells });
    return cells;
  }
}

/** The surface over a cell beside the chunk is shaped by the cells beside that one. */
const MARGIN = 3;
const SPAN = CHUNK_SIZE + 2 * MARGIN;
const NOTHING_FILLED = new Uint8Array(0);

const sameCell = (a: TerrainCell, b: TerrainCell) =>
  a === b ||
  (a.rock === b.rock &&
    a.ground === b.ground &&
    a.floor === b.floor &&
    a.mouth === b.mouth &&
    a.ramp?.up === b.ramp?.up &&
    a.ramp?.base === b.ramp?.base &&
    a.ramp?.ground === b.ramp?.ground);

/**
 * The levels whose surface an edit of one cell can change. A cliff is shaped by
 * every level of it, so that is each level with rock beside the cell, and the
 * one above, whose ground lies on that rock.
 */
export function levelsReshaped(
  prev: Terrain,
  next: Terrain,
  x: number,
  y: number,
  z: number,
  levels: { z0: number; z1: number },
): number[] {
  const [was, is] = [prev.at(x, y, z), next.at(x, y, z)];
  if (sameCell(was, is)) return [];
  const rockBeside = (level: number) =>
    rockAround(prev, x, y, level) !== 0 || rockAround(next, x, y, level) !== 0;
  const out: number[] = [];
  for (let level = levels.z0; level <= levels.z1; level++) {
    const ramp = level === z && (was.ramp ?? is.ramp) !== undefined;
    if (ramp || rockBeside(level) || rockBeside(level - 1)) out.push(level);
  }
  return out;
}

/** Whether a placement is part of the surface, and so has no sprite of its own. */
export function drawnAsTerrain(
  terrain: Terrain,
  x: number,
  y: number,
  z: number,
  tileId: string,
): boolean {
  if (rockOf(tileId) !== undefined || rampOf(tileId) !== undefined) return true;
  if (halfBlockRock(tileId) !== undefined) {
    const cell = terrain.at(x, y, z);
    return cell.rock !== undefined || cell.ramp !== undefined;
  }
  return groundOf(tileId) !== undefined && onBrink(terrain, x, y, z);
}

/** Whether the floor here lies on rock and stops at a drop beside it. */
const onBrink = (terrain: Terrain, x: number, y: number, z: number) =>
  (terrain.fillAt(x, y, z - 1) & ROCK) !== 0 && mixed(heldAround(terrain, x, y, z - 1));

/** Which of a cell and its eight neighbours are filled, a bit each, row by row from the north-west. */
type Around = number;
const ALL: Around = 0b111_111_111;
const HERE: Around = 0b000_010_000;

function around(terrain: Terrain, x: number, y: number, z: number, fill: number): Around {
  let mask = 0;
  let bit = 1;
  for (let cy = y - 1; cy <= y + 1; cy++) {
    for (let cx = x - 1; cx <= x + 1; cx++) {
      if (terrain.fillAt(cx, cy, z) & fill) mask |= bit;
      bit <<= 1;
    }
  }
  return mask;
}

const rockAround = (terrain: Terrain, x: number, y: number, z: number) =>
  around(terrain, x, y, z, ROCK);

/** Rock, or a cell with a floor or rock on the level above, which is the roof of a cave. */
const heldAround = (terrain: Terrain, x: number, y: number, z: number) =>
  around(terrain, x, y, z, ROCK) | around(terrain, x, y, z + 1, FLOOR);

const mixed = (mask: Around) => mask !== 0 && mask !== ALL;

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/** How much of a point's surroundings lie past an edge `d` pixels before it. */
const past = (d: number) => smooth((d + SPREAD) / (2 * SPREAD));

/** After this many cells the bends in the edges repeat, so a cell's shape can be kept for the next like it. */
const WOBBLE_CELLS = 8;

/** Bends every edge a little, the same way on every level, so a tall cliff has one face. */
function wobble(px: number, py: number): readonly [number, number] {
  const turn = (2 * Math.PI) / (WOBBLE_CELLS * CELL_SIZE);
  const wave = (u: number, v: number) => Math.sin((px * u + py * v) * turn);
  return [
    ((wave(3, 2) + wave(1, -4)) * WOBBLE_PX) / 2,
    ((wave(-2, 3) + wave(4, 1)) * WOBBLE_PX) / 2,
  ];
}

function shareOf(mask: Around, lx: number, ly: number): number {
  const [west, east] = [past(-lx), past(lx - CELL_SIZE)];
  const [north, south] = [past(-ly), past(ly - CELL_SIZE)];
  const acrossX = [west, 1 - west - east, east];
  const acrossY = [north, 1 - north - south, south];
  let share = 0;
  for (let i = 0; i < 9; i++) {
    if (mask & (1 << i)) share += acrossX[i % 3]! * acrossY[Math.floor(i / 3)]!;
  }
  return share;
}

/** The share at which the surface reaches the top: rock stands at its full height up to where a cave opens in it. */
const TOP_SHARES = { hill: TOP_SHARE, cave: 0.5 } as const;

const rises = new Map<number, Float32Array>();

/** How far up its level the surface is at each corner of a cell, from 0 to 1. */
function riseIn(mask: Around, side: keyof typeof TOP_SHARES, x: number, y: number): Float32Array {
  const [bx, by] = [x & (WOBBLE_CELLS - 1), y & (WOBBLE_CELLS - 1)];
  const key = (((by * WOBBLE_CELLS + bx) * 2 + (side === "cave" ? 1 : 0)) << 9) | mask;
  let out = rises.get(key);
  if (out) return out;
  out = new Float32Array(PADDED * PADDED);
  for (let i = 0; i < out.length; i++) {
    const lx = ((i % PADDED) - 1) * STEP;
    const ly = (Math.floor(i / PADDED) - 1) * STEP;
    const [wx, wy] = wobble(bx * CELL_SIZE + lx, by * CELL_SIZE + ly);
    const share = shareOf(mask, lx + wx, ly + wy);
    out[i] = smooth((share - FOOT_SHARE) / (TOP_SHARES[side] - FOOT_SHARE));
  }
  rises.set(key, out);
  return out;
}

/** Where the hill is held up, and where that is rock rather than the hollow of a cave. */
type Tier = { held: Around; rock: Around };

const tierAt = (terrain: Terrain, x: number, y: number, z: number): Tier => ({
  held: heldAround(terrain, x, y, z),
  rock: rockAround(terrain, x, y, z),
});

/** Ground cut to a flat plane over a whole cell: a ramp, or the rock at the head of one. */
type Plane = {
  up: Direction;
  /** Over the floor at the low edge and at the high one. */
  from: number;
  to: number;
  ramp: RampAt | null;
};

function planeAt(terrain: Terrain, x: number, y: number, z: number): Plane | null {
  const { ramp, rock } = terrain.at(x, y, z);
  if (ramp) return { up: ramp.up, from: ramp.base, to: ramp.base + HEIGHT_PER_LEVEL / 2, ramp };
  if (rock === undefined) return null;
  for (const up of ["n", "e", "s", "w"] as const) {
    const [dx, dy] = AHEAD[up];
    const below = terrain.at(x - dx, y - dy, z).ramp;
    if (below?.up !== up || below.base + HEIGHT_PER_LEVEL / 2 < HEIGHT_PER_LEVEL) continue;
    return { up, from: HEIGHT_PER_LEVEL, to: HEIGHT_PER_LEVEL, ramp: null };
  }
  return null;
}

/**
 * The middle of the cell a climb starts in. All of it takes the light there,
 * because at its head the darkness inside the rock would spread over it.
 */
function footOf(x: number, y: number, { up, ramp }: Plane): readonly [number, number] {
  const [dx, dy] = AHEAD[up];
  const climbed = ramp ? ramp.base / (HEIGHT_PER_LEVEL / 2) : 0;
  return [x + 0.5 - dx * climbed, y + 0.5 - dy * climbed];
}

/** The plane's height at a point of its cell, in art pixels from the cell's corner. */
function planeHeight({ up, from, to }: Plane, lx: number, ly: number): number {
  const along = { n: CELL_SIZE - ly, s: ly, e: lx, w: CELL_SIZE - lx }[up] / CELL_SIZE;
  return from + along * (to - from);
}

/** Whether a ramp like this one goes on in the next cell to the south or east. */
function hasLaneBeside(terrain: Terrain, x: number, y: number, z: number, plane: Plane) {
  const [dx, dy] = AHEAD[plane.up];
  const beside = planeAt(terrain, x + Math.abs(dy), y + Math.abs(dx), z);
  return beside?.up === plane.up && beside.from === plane.from && beside.to === plane.to;
}

/**
 * The surface's height over the floor of its level at each corner, a corner
 * past every side. Cliffs that share an edge add up to one face instead of a
 * stack of them: the levels above lift the surface, and the ones below take
 * away what they lack.
 */
function heightsAt(terrain: Terrain, x: number, y: number, z: number, own: Tier): Float32Array {
  const out = new Float32Array(PADDED * PADDED);
  const add = ({ held, rock }: Tier, less: number) => {
    const hill = riseIn(held, "hill", x, y);
    const cave = rock === held ? null : riseIn(rock, "cave", x, y);
    for (let i = 0; i < out.length; i++) {
      const rise = cave ? Math.min(hill[i]!, cave[i]!) : hill[i]!;
      out[i]! += (rise - less) * HEIGHT_PER_LEVEL;
    }
  };
  add(own, 0);
  for (let k = 1; k < MAX_TIERS; k++) {
    const upper = tierAt(terrain, x, y, z + k);
    if (upper.rock === 0) break;
    add(upper, 0);
  }
  for (let k = 1; k < MAX_TIERS; k++) {
    const { held, rock } = tierAt(terrain, x, y, z - k);
    if (rock === 0 || held === ALL) break;
    add({ held, rock: held }, 1);
  }
  return out;
}

/** What a piece is painted as, apart from the rock and ground it is made of. */
export const SURFACES = { hill: 0, ramp: 1, rampSide: 2 } as const;

/** What a ramp gives in place of a passage: its north or west edge is marked, or both are. */
export const RAMP_EDGES = { near: -1, both: -2 } as const;

/** How steep a cut is said to be, for its light. */
const UPRIGHT = 4;

export type TerrainSurface = {
  /** World pixels, already raised by the height. */
  positions: Float32Array;
  /** Over the floor of the level the slope is on, then over the world's. */
  heights: Float32Array;
  normals: Float32Array;
  /** The cell the surface belongs to, for the roof cut; between two cells across a piece that covers several. */
  cells: Float32Array;
  /** The rock, the ground on top of it and the ground at its foot, by index; and one of `SURFACES`. */
  materials: Float32Array;
  /** Where a passage goes through: across it from its middle in pixels, and 1 for north to south or 2 for east to west. One of `RAMP_EDGES` on a ramp. */
  passages: Float32Array;
  /** The point of the ground whose light each corner takes, in cells. */
  lights: Float32Array;
  indices: Uint32Array;
};

/** The rock, the ground on it, the ground at its foot, and 1 on a ramp. */
type Materials = readonly [number, number, number, number];

/** Floats written in small groups, without a list that has to be copied into them afterwards. */
class Growing {
  private data = new Float32Array(1024);
  length = 0;

  push(a: number, b: number, c?: number, d?: number) {
    if (this.length + 4 > this.data.length) {
      const grown = new Float32Array(this.data.length * 2);
      grown.set(this.data);
      this.data = grown;
    }
    this.data[this.length++] = a;
    this.data[this.length++] = b;
    if (c !== undefined) this.data[this.length++] = c;
    if (d !== undefined) this.data[this.length++] = d;
  }

  taken(): Float32Array {
    return this.data.slice(0, this.length);
  }
}

class SurfaceBuilder {
  private readonly positions = new Growing();
  private readonly heights = new Growing();
  private readonly normals = new Growing();
  private readonly cells = new Growing();
  private readonly materials = new Growing();
  private readonly passages = new Growing();
  private readonly lights = new Growing();
  private readonly indices: number[] = [];

  constructor(
    private readonly terrain: Terrain,
    private readonly z: number,
  ) {}

  /** The cell whose chunk draws the part of the surface over `x, y`, so exactly one does. */
  private ownerOf(x: number, y: number, mask: Around): readonly [number, number] | null {
    if (mask & HERE) return [x, y];
    if (this.terrain.at(x, y, this.z).ramp) return [x, y];
    if (mask === 0) return null;
    const first = 31 - Math.clz32(mask & -mask);
    return [x + (first % 3) - 1, y + Math.floor(first / 3) - 1];
  }

  private passageAt(x: number, y: number, z: number): 0 | 1 | 2 {
    const mouth = (cx: number, cy: number) =>
      this.terrain.fillAt(cx, cy, z) & MOUTH ? this.terrain.at(cx, cy, z).mouth : undefined;
    const here = mouth(x, y);
    if (here) return here === "ns" ? 1 : 2;
    if (mouth(x, y - 1) === "ns" || mouth(x, y + 1) === "ns") return 1;
    if (mouth(x - 1, y) === "ew" || mouth(x + 1, y) === "ew") return 2;
    return 0;
  }

  /** The nearest ground of a kind the surface can take on, looking at the cell itself first. */
  private groundNear(x: number, y: number, z: number, onRock: boolean): number {
    const fits = (cx: number, cy: number) =>
      ((this.terrain.fillAt(cx, cy, onRock ? z - 1 : z) & ROCK) !== 0) === onRock
        ? this.terrain.at(cx, cy, z).ground
        : undefined;
    const here = fits(x, y);
    if (here !== undefined) return here;
    for (const [dx, dy] of NEAREST_FIRST) {
      const found = fits(x + dx, y + dy);
      if (found !== undefined) return found;
    }
    return NO_GROUND;
  }

  private vertex(
    px: number,
    py: number,
    z: number,
    height: number,
    slope: readonly [number, number],
    owner: readonly [number, number],
    materials: Materials,
    passage: readonly [number, number],
    light: readonly [number, number] = [px / CELL_SIZE, py / CELL_SIZE],
  ): number {
    const lift = (height + z * HEIGHT_PER_LEVEL) * PX_PER_HEIGHT;
    this.positions.push(px - lift, py - lift);
    this.heights.push(height, height + z * HEIGHT_PER_LEVEL);
    this.normals.push(slope[0], slope[1], 1);
    this.cells.push(owner[0], owner[1]);
    this.materials.push(materials[0], materials[1], materials[2], materials[3]);
    this.passages.push(passage[0], passage[1]);
    this.lights.push(light[0], light[1]);
    return this.positions.length / 2 - 1;
  }

  /** The part of a cell's surface between its level's floor and the next, without the sides that face away. */
  private slope(
    x: number,
    y: number,
    z: number,
    heights: Float32Array,
    owner: readonly [number, number],
    materials: Materials,
  ) {
    const passage = this.passageAt(x, y, z);
    const placed: number[] = [];
    const corner = (col: number, row: number) => {
      const i = (row + 1) * PADDED + col + 1;
      const steep = PX_PER_HEIGHT / (2 * STEP);
      const across = (passage === 1 ? col : row) * STEP - CELL_SIZE / 2;
      return (placed[i] ??= this.vertex(
        x * CELL_SIZE + col * STEP,
        y * CELL_SIZE + row * STEP,
        z,
        heights[i]!,
        [
          (heights[i - 1]! - heights[i + 1]!) * steep,
          (heights[i - PADDED]! - heights[i + PADDED]!) * steep,
        ],
        owner,
        materials,
        [across, passage],
      ));
    };
    /** The view looks along one step east, one south and the same down, so ground that falls faster than that is hidden. */
    const hidden = (fall: number) => fall * PX_PER_HEIGHT >= STEP;
    for (let row = 0; row + 1 < SIDE; row++) {
      for (let col = 0; col + 1 < SIDE; col++) {
        const i = (row + 1) * PADDED + col + 1;
        const [a, b] = [heights[i]!, heights[i + 1]!];
        const [c, d] = [heights[i + PADDED]!, heights[i + PADDED + 1]!];
        if (Math.max(a, b, c, d) <= FLAT_SLACK) continue;
        if (Math.min(a, b, c, d) >= HEIGHT_PER_LEVEL) continue;
        if (!hidden(b - a + (c - a))) {
          this.indices.push(corner(col, row), corner(col, row + 1), corner(col + 1, row));
        }
        if (!hidden(d - c + (d - b))) {
          this.indices.push(corner(col, row + 1), corner(col + 1, row + 1), corner(col + 1, row));
        }
      }
    }
  }

  /** A level piece from one point of the ground to another, in art pixels. */
  private flat(
    from: readonly [number, number],
    to: readonly [number, number],
    height: number,
    materials: Materials,
  ) {
    const corner = (px: number, py: number) =>
      this.vertex(
        px,
        py,
        this.z,
        height,
        [0, 0],
        [px / CELL_SIZE - 0.5, py / CELL_SIZE - 0.5],
        materials,
        [0, 0],
      );
    const a = corner(from[0], from[1]);
    const b = corner(to[0], from[1]);
    const c = corner(from[0], to[1]);
    const d = corner(to[0], to[1]);
    this.indices.push(a, c, b, c, d, b);
  }

  /** Where a cell's surface has reached the top of its level, in rows as long as they go. */
  private level(
    x: number,
    y: number,
    heights: Float32Array | null,
    height: number,
    materials: Materials,
  ) {
    const top = HEIGHT_PER_LEVEL - FLAT_SLACK;
    const reached = (col: number, row: number) => {
      if (!heights) return true;
      const i = (row + 1) * PADDED + col + 1;
      return (
        heights[i]! >= top &&
        heights[i + 1]! >= top &&
        heights[i + PADDED]! >= top &&
        heights[i + PADDED + 1]! >= top
      );
    };
    const [px, py] = [x * CELL_SIZE, y * CELL_SIZE];
    for (let row = 0; row + 1 < SIDE; row++) {
      for (let col = 0; col + 1 < SIDE; col++) {
        const from = col;
        while (col + 1 < SIDE && reached(col, row)) col++;
        if (col === from) continue;
        this.flat(
          [px + from * STEP, py + row * STEP],
          [px + col * STEP, py + (row + 1) * STEP],
          height,
          materials,
        );
      }
    }
  }

  /** The fall whose water fills an inner corner, where a fall comes down on both sides of it. */
  private fallsMeeting(x: number, y: number, z: number): number | undefined {
    const fall = (cx: number, cy: number) => {
      const { rock } = this.terrain.at(cx, cy, z);
      return rock !== undefined && isFall(rock) ? rock : undefined;
    };
    if (this.terrain.fillAt(x, y, z) & ROCK) return undefined;
    const acrossX = fall(x - 1, y) ?? fall(x + 1, y);
    const acrossY = fall(x, y - 1) ?? fall(x, y + 1);
    return acrossX === acrossY ? acrossX : undefined;
  }

  /** A flat piece with straight sides, given by its corners round it. */
  private quad(
    owner: readonly [number, number],
    z: number,
    corners: readonly { x: number; y: number; height: number; across?: number }[],
    slope: readonly [number, number],
    materials: Materials,
    edges = 0,
    light?: readonly [number, number],
  ) {
    const [a, b, c, d] = corners.map((at) =>
      this.vertex(
        at.x,
        at.y,
        z,
        at.height,
        slope,
        owner,
        materials,
        [at.across ?? 0, edges],
        light,
      ),
    ) as [number, number, number, number];
    this.indices.push(a, b, c, a, c, d);
  }

  /** A ramp's top, as wide as its cell however the cliff beside it bends. */
  private ramp(x: number, y: number, plane: Plane, { rock, ground }: RampAt) {
    const { z } = this;
    const steep = (plane.to - plane.from) * (PX_PER_HEIGHT / CELL_SIZE);
    const [dx, dy] = AHEAD[plane.up];
    this.quad(
      [x, y],
      z,
      this.rampCorners(x, y, plane),
      [-dx * steep, -dy * steep],
      [rock, ground, ground, SURFACES.ramp],
      this.rampEdges(x, y, z, plane),
      footOf(x, y, plane),
    );
  }

  /** The corners of a plane, with how far across it each is from its middle. */
  private rampCorners(x: number, y: number, plane: Plane) {
    const alongY = plane.up === "n" || plane.up === "s";
    const back = plane.up === "n" || plane.up === "w";
    return [
      [0, 0],
      [CELL_SIZE, 0],
      [CELL_SIZE, CELL_SIZE],
      [0, CELL_SIZE],
    ].map(([across, from]) => {
      const along = back ? CELL_SIZE - from! : from!;
      const [lx, ly] = alongY ? [across!, along] : [along, across!];
      return {
        x: x * CELL_SIZE + lx,
        y: y * CELL_SIZE + ly,
        height: planeHeight(plane, lx, ly),
        across: across! - CELL_SIZE / 2,
      };
    });
  }

  /** Every lane is marked off from the next, so a wide ramp is a row of ramps one person wide. */
  private rampEdges(x: number, y: number, z: number, plane: Plane): number {
    return hasLaneBeside(this.terrain, x, y, z, plane) ? RAMP_EDGES.near : RAMP_EDGES.both;
  }

  /**
   * The upright cuts between a plane and what lies beside it: the ramp's own
   * side where it stands out, and the cliff's where the ramp is cut into it.
   * Only cuts that face south or east are seen.
   */
  private sidesOf(x: number, y: number, plane: Plane, natural: Float32Array) {
    const { z } = this;
    for (const side of ["n", "e", "s", "w"] as const) {
      const [dx, dy] = AHEAD[side];
      const outward = side === "e" || side === "s";
      const beside = planeAt(this.terrain, x + dx, y + dy, z);
      const at = (i: number) => {
        const lx = dx === 0 ? i * STEP : dx > 0 ? CELL_SIZE : 0;
        const ly = dy === 0 ? i * STEP : dy > 0 ? CELL_SIZE : 0;
        const other = beside
          ? planeHeight(beside, lx - dx * CELL_SIZE, ly - dy * CELL_SIZE)
          : natural[(ly / STEP + 1) * PADDED + lx / STEP + 1]!;
        const own = planeHeight(plane, lx, ly);
        const [top, bottom] = outward ? [own, other] : [other, own];
        return { x: x * CELL_SIZE + lx, y: y * CELL_SIZE + ly, top, bottom };
      };
      if (beside && !outward) continue;
      const rock =
        this.terrain.at(x + dx, y + dy, z).rock ??
        this.terrain.at(x, y, z).rock ??
        plane.ramp?.rock;
      const materials: Materials =
        outward && plane.ramp
          ? [plane.ramp.rock, plane.ramp.ground, plane.ramp.ground, SURFACES.rampSide]
          : [rock ?? 0, NO_GROUND, NO_GROUND, SURFACES.hill];
      const slope: [number, number] = [Math.abs(dx) * UPRIGHT, Math.abs(dy) * UPRIGHT];
      for (let i = 0; i + 1 < SIDE; i++) {
        const [a, b] = [at(i), at(i + 1)];
        const [aTop, bTop] = [Math.max(a.top, a.bottom), Math.max(b.top, b.bottom)];
        if (aTop - a.bottom + (bTop - b.bottom) <= FLAT_SLACK) continue;
        this.quad(
          [x, y],
          z,
          [
            { ...a, height: a.bottom },
            { ...b, height: b.bottom },
            { ...b, height: bTop },
            { ...a, height: aTop },
          ],
          slope,
          materials,
          0,
          outward && plane.ramp ? footOf(x, y, plane) : undefined,
        );
      }
    }
  }

  /** The slope between this level's floor and the next, and the bare rock seen when what is above is cut away. */
  private hillside(x: number, y: number, owner: readonly [number, number]) {
    const { z } = this;
    const rock = this.fallsMeeting(x, y, z) ?? this.terrain.at(...owner, z).rock ?? 0;
    const heights = heightsAt(this.terrain, x, y, z, tierAt(this.terrain, x, y, z));
    const plane = planeAt(this.terrain, x, y, z);
    if (plane) {
      this.sidesOf(x, y, plane, heights);
      if (plane.ramp) this.ramp(x, y, plane, plane.ramp);
      else this.level(x, y, null, HEIGHT_PER_LEVEL, [rock, NO_GROUND, NO_GROUND, SURFACES.hill]);
      return;
    }
    const top = this.groundNear(x, y, z + 1, true);
    const foot = this.groundNear(x, y, z, false);
    this.slope(x, y, z, heights, owner, [rock, top, foot, SURFACES.hill]);
    this.level(x, y, heights, HEIGHT_PER_LEVEL, [rock, NO_GROUND, NO_GROUND, 0]);
  }

  /**
   * The ground on top of an edge, as far as the slope leaves it level. The rock
   * under it dips where it opens into a cave, so there the ground brings its
   * own slope to cover the opening.
   */
  private ground(x: number, y: number, ground: number) {
    const z = this.z - 1;
    const plane = planeAt(this.terrain, x, y, z);
    if (plane) {
      this.landing(x, y, plane, ground);
      return;
    }
    const { held, rock } = tierAt(this.terrain, x, y, z);
    const heights = heightsAt(this.terrain, x, y, z, { held, rock: held });
    this.level(x, y, heights, 0, [0, ground, ground, 0]);
    if (rock === held) return;
    this.slope(x, y, z, heights, [x, y], [this.terrain.at(x, y, z).rock!, ground, NO_GROUND, 0]);
  }

  /**
   * The hilltop at the head of a ramp. A ramp that climbs towards the viewer is
   * hidden behind the hill, so the ground it comes out on is worn to show it.
   */
  private landing(x: number, y: number, plane: Plane, ground: number) {
    const [dx, dy] = AHEAD[plane.up];
    const { ramp } = this.terrain.at(x - dx, y - dy, this.z - 1);
    const worn = plane.up === "s" || plane.up === "e" ? ramp : undefined;
    this.quad(
      [x, y],
      this.z,
      this.rampCorners(x, y, { ...plane, from: 0, to: 0 }),
      [0, 0],
      worn
        ? [worn.rock, worn.ground, worn.ground, SURFACES.ramp]
        : [0, ground, ground, SURFACES.hill],
      worn && this.rampEdges(x, y, this.z - 1, plane),
    );
  }

  add(chunkX: number, chunkY: number) {
    const x0 = chunkX * CHUNK_SIZE;
    const y0 = chunkY * CHUNK_SIZE;
    const inChunk = (x: number, y: number) =>
      x >= x0 && y >= y0 && x < x0 + CHUNK_SIZE && y < y0 + CHUNK_SIZE;
    for (let y = y0 - 1; y <= y0 + CHUNK_SIZE; y++) {
      /** Rock with rock all round it is only seen from above, so a run of it is one piece. */
      let run: { from: number; rock: number } | null = null;
      const endRun = (x: number) => {
        if (!run) return;
        this.flat(
          [run.from * CELL_SIZE, y * CELL_SIZE],
          [x * CELL_SIZE, (y + 1) * CELL_SIZE],
          HEIGHT_PER_LEVEL,
          [run.rock, NO_GROUND, NO_GROUND, 0],
        );
        run = null;
      };
      for (let x = x0 - 1; x <= x0 + CHUNK_SIZE; x++) {
        const mask = rockAround(this.terrain, x, y, this.z);
        const buried = mask === ALL && inChunk(x, y) ? this.terrain.at(x, y, this.z).rock! : null;
        if (run && (run as { rock: number }).rock !== buried) endRun(x);
        if (buried !== null) run ??= { from: x, rock: buried };
        else if (mask !== ALL) {
          const owner = this.ownerOf(x, y, mask);
          if (owner && inChunk(...owner)) this.hillside(x, y, owner);
        }
        if (inChunk(x, y) && onBrink(this.terrain, x, y, this.z)) {
          const { ground } = this.terrain.at(x, y, this.z);
          if (ground !== undefined) this.ground(x, y, ground);
        }
      }
      endRun(x0 + CHUNK_SIZE);
    }
  }

  build(): TerrainSurface | null {
    if (this.indices.length === 0) return null;
    return {
      positions: this.positions.taken(),
      heights: this.heights.taken(),
      normals: this.normals.taken(),
      cells: this.cells.taken(),
      materials: this.materials.taken(),
      passages: this.passages.taken(),
      lights: this.lights.taken(),
      indices: new Uint32Array(this.indices),
    };
  }
}

const NEAREST_FIRST: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

/** The shaped ground one chunk of one level draws, or null where it has none. */
export function terrainSurface(
  terrain: Terrain,
  z: number,
  chunkX: number,
  chunkY: number,
): TerrainSurface | null {
  const builder = new SurfaceBuilder(terrain, z);
  builder.add(chunkX, chunkY);
  return builder.build();
}
