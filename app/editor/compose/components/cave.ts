import * as v from "valibot";
import { isFlat } from "../brinks";
import type { StackEdit } from "../../../lib/mapData";
import type { Direction, PlacedTile } from "../../../lib/types";
import { HEIGHT_PER_LEVEL } from "../../../lib/types";
import { stackOcclusion } from "../../../lib/lighting";
import { carveCave, type CaveConfig, type CaveShape } from "../../cave";
import { hashCell, isOpen, placed, randomAt, valueNoise, type Bounds } from "../../generator";
import type { Component } from "../build";
import { TILES, field } from "../field";
import { isWet } from "./line";
import { carveCrypt } from "./crypt";
import { STEP, type Cell } from "./ramp";

const DEFAULT_MOUTH = "hill-cave-mouth";
const SHALLOW_WATER = "water";
/** Cells across the patches a crypt's natural cave and its pools come in. */
const ROUGH_SCALE = 9;
const POOL_SCALE = 6;
/** Cells across the patches in which a pool is each of its tiles, so one pool is mostly one of them. */
const POOL_TILE_SCALE = 11;
const ROUGH_SALT = 0x2f0d1;
const POOL_SALT = 0x7a3c5;
const POOL_TILE_SALT = 0x51e9b;
const HILL_WALL = "hill-wall";
const CRYPT = "crypt";
const SHAPES = ["caverns", "veins", "tunnels", CRYPT] as const satisfies ReadonlyArray<
  CaveShape | typeof CRYPT
>;

/** What a cave is made of when its props leave a tile out, by whether it was dug by water or by hand. */
const LOOK = {
  natural: { floor: "dirt", wall: "cave-wall-sloped", rock: null, prop: "stalagmite" },
  crypt: {
    floor: "flagstone-floor",
    wall: "brick-wall",
    rock: "cave-wall-sloped-grey",
    prop: null,
  },
} as const;

export const CaveSchema = v.object({
  shape: v.optional(v.picklist(SHAPES), "caverns"),
  density: v.optional(field.percent(), 30),
  floor: v.optional(field.tile(TILES.ground)),
  wall: v.optional(field.tile(TILES.any)),
  /** What fills the rock a cave closes round below ground, where no wall faces its floor; its wall when left out. */
  rock: v.optional(v.nullable(field.tile(TILES.any))),
  mouth: v.optional(field.tile(TILES.any), DEFAULT_MOUTH),
  mouths: v.optional(field.points(), []),
  /** Lets a mouth open onto shallow water a body wades in, as well as dry ground. */
  flooded: v.optional(v.boolean(), false),
  /** How many cells of tunnel behind a mouth that opens onto water the water runs into. */
  seep: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(8)), 3),
  steps: v.optional(field.tile(TILES.stairs), "stone-stairs"),
  stairs: v.optional(field.points(), []),
  ladders: v.optional(field.points(), []),
  /** Ladders whose top, on the level above, is `manhole` in place of a ladder's top: a grate in a street. */
  manholes: v.optional(field.points(), []),
  manhole: v.optional(field.tile(TILES.any), "manhole"),
  /**
   * How much of a crypt, in patches, is natural cave it was dug through: the
   * caverns are dug there as well as the rooms, on the natural floor and
   * walled in `rock` rather than `wall`.
   */
  rough: v.optional(field.percent(), 0),
  /**
   * How much of the floor, in patches, stands under water. A pool never
   * covers a way in or the last dry way between two floors, so a creature
   * that cannot swim still reaches every part of the cave.
   */
  pools: v.optional(field.percent(), 0),
  /** What each patch of pool is, laid over shallow water as `swamp` is. */
  pool: v.optional(field.tiles(TILES.any, 1), [SHALLOW_WATER]),
  prop: v.optional(v.nullable(field.tile(TILES.standing))),
  propEvery: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), 22),
  /** A crypt's cells of rock between two rooms, the length of its shortest corridor. */
  spacing: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(12)), 2),
  /** How many cells across a crypt's corridors are. */
  corridor: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3)), 2),
  /** The door a crypt puts where a corridor leaves a room, or none. */
  door: v.optional(v.nullable(field.tile(TILES.door)), null),
  /**
   * How many levels high the cave and its mouths are dug, so a body taller
   * than a level fits. Above ground only, and it needs that many levels of
   * hill over the floor and one more for the roof.
   */
  storeys: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(3)), 1),
  /** Leaves each mouth an open hole in the cliff, with no mouth tile in it. */
  bareMouths: v.optional(v.boolean(), false),
});

export type CaveProps = v.InferOutput<typeof CaveSchema>;

const FACES: readonly Direction[] = ["s", "e", "w", "n"];
const OPPOSITE: Record<Direction, Direction> = { n: "s", s: "n", e: "w", w: "e" };
/** Stairs climb north or west first, so the flight is drawn rising away from the camera. */
const CLIMBS: readonly Direction[] = ["n", "w", "e", "s"];
const STAIR_BLOCK = "half-stone";
export const LADDER_UP = "ladder-up";
export const LADDER_TOP = "ladder-top";
const SIDEWAYS: Record<Direction, Cell> = {
  n: { x: 1, y: 0 },
  s: { x: 1, y: 0 },
  e: { x: 0, y: 1 },
  w: { x: 0, y: 1 },
};
/** How much further away a mouth may be for each face the projection shows less of. */
const FACE_COST = 6;
/** Cells of rock kept between a cave and the outside of its hill. */
const SHELL = 2;
/** The fewest cells of floor cut off from the ways in that are joined back rather than filled in. */
const MIN_PIECE = 12;
/** How far behind its mouth a tunnel is cut before it has to meet the cave. */
const TUNNEL = 4;

const N4 = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

const N8 = [...N4, [1, -1], [1, 1], [-1, 1], [-1, -1]] as const;

type Mouth = { at: Cell; facing: Direction };
/** A flight two cells wide whose foot is `at`, climbed heading `climbs` onto the level above. */
type Stairs = { at: Cell; climbs: Direction };

const key = (x: number, y: number) => `${x},${y}`;

const SQUARE = [
  [0, 0],
  [1, 0],
  [0, 1],
  [1, 1],
] as const;

/**
 * Digs one level of cave on the level its frame is on, the way Rune Isle's
 * caves are dug (`scripts/island/underground.ts`). On level 0 and up it digs
 * into the rock of a hill, and only where the hill is rock above the cave as
 * well, since the hilltop's floor lets daylight through anything standing on
 * it (`docs/notes.md`, "`carve:hill-caves` digs only where a hill is rock
 * above the cave as well"). Below level 0 it digs wherever the ground over
 * the cell keeps the sky out, and walls the cave with `wall`. Either way
 * every cave cell has two cells of rock to every side. The `crypt` shape is
 * dug by hand: rooms and corridors, in flagstone and grey rock unless the
 * props say otherwise, and walled with `wall` inside a hill as well.
 *
 * The ways in are points: each of `mouths` goes on the nearest straight
 * stretch of cliff with open ground in front of it, south and east faces
 * first; each of `stairs` is a flight up to flat ground on the level above,
 * which is the surface or a cave laid earlier; each of `ladders` climbs to
 * the same. Caves at any depth are joined by laying them top down, each with
 * stairs or a ladder up to the one before it.
 */
export const cave: Component<CaveProps> = {
  type: "cave",
  label: "Cave",
  starter: {
    frame: { x: 2, y: 2, w: 24, h: 18 },
    props: { mouths: [{ x: 0, y: 0, pinX: "center", pinY: "bottom" }] },
  },
  schema: CaveSchema,
  shapesItself: true,
  ownLevels: true,
  build(ctx, given) {
    const look = LOOK[given.shape === CRYPT ? "crypt" : "natural"];
    const props = {
      ...given,
      floor: given.floor ?? look.floor,
      wall: given.wall ?? look.wall,
      rock: given.rock ?? look.rock ?? given.wall ?? look.wall,
      prop: given.prop === undefined ? look.prop : given.prop,
    };
    const z = ctx.z;
    const underground = z < 0;
    const { minX, maxX, minY, maxY } = ctx.bounds;
    const inFrame = (x: number, y: number) => x >= minX && x <= maxX && y >= minY && y <= maxY;
    const seals = (x: number, y: number, level: number) => {
      const stack = ctx.stackAt(x, y, level);
      if (stack.length === 0) return false;
      const o = stackOcclusion(stack, ctx.tilesById);
      return o.sealsLevel || o.opacity >= 1;
    };
    const rock = new Map<string, boolean>();
    /**
     * In a hill, rock is the fill of a raised column: a wall standing on flat
     * ground, and on whatever cover such as grass the ground had. Underground it is any
     * empty cell that some level of its column, up to the ground, closes
     * off from the sky.
     */
    const isRock = (x: number, y: number) => {
      const k = key(x, y);
      let known = rock.get(k);
      if (known === undefined) {
        const stack = ctx.stackAt(x, y, z);
        if (underground) {
          known = stack.length === 0;
          if (known) {
            known = false;
            for (let level = z + 1; level <= ctx.raisedAt(x, y) && !known; level++) {
              known = seals(x, y, level);
            }
          }
        } else {
          const top = stack.at(-1);
          const def = top && ctx.tilesById[top.tileId];
          known =
            ctx.raisedAt(x, y) > z &&
            stack.slice(0, -1).every((p) => ctx.tilesById[p.tileId]?.height === 0) &&
            !!def &&
            !top.direction &&
            def.walkable === false &&
            def.height === HEIGHT_PER_LEVEL;
        }
        rock.set(k, known);
      }
      return known;
    };
    /** How many levels over the floor the roof is. */
    const roofAt = underground ? 1 : props.storeys;
    const over = Array.from({ length: roofAt - 1 }, (_, k) => z + k + 1);
    const open = new Set<string>();
    const pinned = new Set<string>();
    /** Rock a way in needs left standing, which no tunnel or cave may open. */
    const kept = new Set<string>();
    const isOpenAt = (x: number, y: number) => open.has(key(x, y));
    const diggable = (x: number, y: number) => {
      if (!inFrame(x, y) || !ctx.covered(x, y) || kept.has(key(x, y))) return false;
      if (!underground && ctx.raisedAt(x, y) <= z + roofAt) return false;
      for (let dy = -SHELL; dy <= SHELL; dy++) {
        for (let dx = -SHELL; dx <= SHELL; dx++) {
          if (!isRock(x + dx, y + dy)) return false;
        }
      }
      return true;
    };
    /** Water a body wades through: a tile that wades and nothing in the stack, such as deep water, that cannot be walked. */
    const wadeable = (stack: readonly PlacedTile[]) =>
      stack.some((p) => ctx.tilesById[p.tileId]?.wade) &&
      stack.every((p) => ctx.tilesById[p.tileId]?.walkable !== false);
    const plain = (x: number, y: number) => {
      const stack = ctx.stackAt(x, y, z);
      return (
        ctx.raisedAt(x, y) === z &&
        stack.length > 0 &&
        (!isWet(stack) || (props.flooded && wadeable(stack))) &&
        stack.every((p) => ctx.tilesById[p.tileId]?.height === 0)
      );
    };
    /**
     * Flat, dry floor on the level above the cave that a body can stand on:
     * the top of its column, or the floor of a cave laid there earlier.
     */
    const landing = (x: number, y: number) => {
      const stack = ctx.stackAt(x, y, z + 1);
      return (
        stack.length > 0 &&
        !isWet(stack) &&
        stack.every((p) => {
          const def = ctx.tilesById[p.tileId];
          return def?.height === 0 && def.walkable !== false && !def.intangible && !isWet([p]);
        }) &&
        (ctx.raisedAt(x, y) <= z + 1 || ctx.stackAt(x, y, z + 2).length > 0)
      );
    };

    const cellOf = (k: string): Cell => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      return { x, y };
    };
    const isSolid = (stack: readonly PlacedTile[]) => {
      const def = stack.at(-1) && ctx.tilesById[stack.at(-1)!.tileId];
      return !!def && def.walkable === false && def.height === HEIGHT_PER_LEVEL;
    };

    const mouthNear = (near: Cell): Mouth | null => {
      let best: (Mouth & { rank: number }) | null = null;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          for (const facing of FACES) {
            const out = STEP[facing];
            const side = SIDEWAYS[facing];
            const rank = Math.hypot(x - near.x, y - near.y) + FACES.indexOf(facing) * FACE_COST;
            if (best && rank >= best.rank) continue;
            if (!plain(x + out.x, y + out.y)) continue;
            const behind = [0, 1].every((k) => {
              const ix = x + side.x * k;
              const iy = y + side.y * k;
              if (!isRock(ix, iy)) return false;
              for (let n = 1; n <= TUNNEL; n++) {
                const bx = ix - out.x * n;
                const by = iy - out.y * n;
                if (n <= SHELL ? !isRock(bx, by) : !diggable(bx, by)) return false;
              }
              return true;
            });
            if (!behind) continue;
            const flanked = [-1, 2].every(
              (k) =>
                isRock(x + side.x * k, y + side.y * k) &&
                isRock(x + side.x * k - out.x, y + side.y * k - out.y),
            );
            if (flanked) best = { at: { x, y }, facing, rank };
          }
        }
      }
      return best;
    };

    /**
     * The cells of a flight, `n` cells along the way it climbs from its foot
     * and `k` across: 0 and 1 are the stairs, under the open shaft a body
     * climbs out of, 2 and 3 the floor above it lands on, and -1 and -2 the
     * cave floor in front of it.
     */
    const flight = (s: Stairs, n: number, k: number): Cell => {
      const up = STEP[s.climbs];
      const side = SIDEWAYS[s.climbs];
      return { x: s.at.x + up.x * n + side.x * k, y: s.at.y + up.y * n + side.y * k };
    };
    /**
     * Opening the shaft takes floor away from the level above, which can cut
     * it in two. Every floor cell round the shaft has to reach every other
     * without it, inside the frame and two cells round it.
     */
    const keepsJoined = (site: Stairs) => {
      const shaft = new Set<string>();
      for (const n of [0, 1]) {
        for (const k of [0, 1]) shaft.add(key(flight(site, n, k).x, flight(site, n, k).y));
      }
      const ring: string[] = [];
      for (let n = -1; n <= 2; n++) {
        for (let k = -1; k <= 2; k++) {
          const c = flight(site, n, k);
          if (!shaft.has(key(c.x, c.y)) && landing(c.x, c.y)) ring.push(key(c.x, c.y));
        }
      }
      const within = (x: number, y: number) =>
        x >= minX - 2 && x <= maxX + 2 && y >= minY - 2 && y <= maxY + 2;
      const seen = new Set([ring[0]!]);
      const queue = [cellOf(ring[0]!)];
      for (let head = 0; head < queue.length; head++) {
        for (const [dx, dy] of N4) {
          const x = queue[head]!.x + dx;
          const y = queue[head]!.y + dy;
          const k = key(x, y);
          if (seen.has(k) || shaft.has(k) || !within(x, y) || !landing(x, y)) continue;
          seen.add(k);
          queue.push({ x, y });
        }
      }
      return ring.every((k) => seen.has(k));
    };
    const stairsNear = (near: Cell): Stairs | null => {
      const sites: Array<Stairs & { rank: number }> = [];
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          for (const climbs of CLIMBS) {
            const site = { at: { x, y }, climbs };
            const fits = [0, 1].every((k) => {
              const cell = (n: number) => flight(site, n, k);
              return (
                [-2, -1, 0, 1, 2, 3].every((n) => isRock(cell(n).x, cell(n).y)) &&
                diggable(cell(-2).x, cell(-2).y) &&
                [0, 1, 2, 3].every((n) => landing(cell(n).x, cell(n).y))
              );
            });
            /**
             * Every cell round the open shaft has to be floor or rock. A
             * flight there would have its foot taken away by the shaft, or
             * leave a cell between the two that only the shaft reaches.
             */
            let walled = true;
            for (let n = -1; n <= 2 && walled; n++) {
              for (let k = -1; k <= 2 && walled; k++) {
                if ((n === 0 || n === 1) && (k === 0 || k === 1)) continue;
                const { x: sx, y: sy } = flight(site, n, k);
                walled = landing(sx, sy) || isSolid(ctx.stackAt(sx, sy, z + 1));
              }
            }
            if (fits && walled) {
              const rank = Math.hypot(x - near.x, y - near.y) + CLIMBS.indexOf(climbs);
              sites.push({ ...site, rank });
            }
          }
        }
      }
      return sites.sort((p, q) => p.rank - q.rank).find(keepsJoined) ?? null;
    };
    const ladderNear = (near: Cell): { at: Cell } | null => {
      let best: { at: Cell; rank: number } | null = null;
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const rank = Math.hypot(x - near.x, y - near.y);
          if (best && rank >= best.rank) continue;
          if (diggable(x, y) && landing(x, y)) best = { at: { x, y }, rank };
        }
      }
      return best;
    };

    const found = <T extends { at: Cell }>(
      points: readonly (typeof props.mouths)[number][],
      near: (cell: Cell) => T | null,
    ): T[] => {
      const out: T[] = [];
      for (const point of points) {
        const cell = ctx.point(point);
        const site = cell && near(cell);
        if (site && !out.some((o) => o.at.x === site.at.x && o.at.y === site.at.y)) {
          out.push(site);
        }
      }
      return out;
    };
    const mouths = underground ? [] : found(props.mouths, mouthNear);
    const stairs = found(props.stairs, stairsNear);
    const ladders = found(props.ladders, ladderNear).map((l) => l.at);
    const manholes = found(props.manholes, ladderNear)
      .map((l) => l.at)
      .filter((m) => !ladders.some((l) => l.x === m.x && l.y === m.y));
    const shafts = [...ladders, ...manholes];
    if (mouths.length + stairs.length + shafts.length === 0) {
      return {
        ok: false,
        reason: underground
          ? "There is no way into this cave. Give it stairs or a ladder up to flat ground on the level above, with ground over the cave to keep the daylight out."
          : "There is no way into this cave. Above ground a cave needs at least two levels of hill above its own level, so its roof is rock and not the hilltop, and a mouth on a straight stretch of its cliff with open ground at the foot, or stairs or a ladder up to flat ground on the level above.",
      };
    }

    /**
     * Floor beyond the top step or beside the flight would be a lower floor
     * to step onto in place of the level above, so it stays rock. The flight
     * itself is kept out of the carving too, so a tunnel joining the cave to
     * the foot of the stairs is not cut short by a passage through the steps;
     * it is opened again as a pinned cell.
     */
    for (const s of stairs) {
      for (const [n, k] of [
        [0, 0],
        [0, 1],
        [1, 0],
        [1, 1],
        [2, 0],
        [2, 1],
        [3, 0],
        [3, 1],
        [0, -1],
        [1, -1],
        [0, 2],
        [1, 2],
      ] as const) {
        kept.add(key(flight(s, n, k).x, flight(s, n, k).y));
      }
    }
    const crypt =
      props.shape === CRYPT
        ? carveCrypt(ctx.bounds, {
            seed: ctx.seed,
            density: props.density,
            spacing: props.spacing,
            width: props.corridor,
          })
        : null;
    const carved =
      crypt?.grid ??
      carveCave(ctx.bounds, {
        seed: ctx.seed,
        shape: props.shape as CaveShape,
        density: props.density,
      } as CaveConfig);
    const natural =
      crypt && props.rough > 0
        ? patches(ctx.bounds, ctx.seed ^ ROUGH_SALT, ROUGH_SCALE, props.rough)
        : new Set<string>();
    const wild =
      natural.size > 0
        ? carveCave(ctx.bounds, {
            seed: ctx.seed,
            shape: "caverns",
            density: props.density,
          } as CaveConfig)
        : null;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dug =
          isOpen(carved, x, y) || (!!wild && natural.has(key(x, y)) && isOpen(wild, x, y));
        if (dug && diggable(x, y)) open.add(key(x, y));
      }
    }

    /** Walks from a way in through diggable rock to the nearest cave cell, breadth first, and opens the way two cells wide. */
    const join = (start: Cell) => {
      const from = new Map<string, Cell | null>([[key(start.x, start.y), null]]);
      const queue = [start];
      let end: Cell | null = open.has(key(start.x, start.y)) ? start : null;
      for (let head = 0; head < queue.length && !end; head++) {
        const at = queue[head]!;
        for (const [dx, dy] of N4) {
          const next = { x: at.x + dx, y: at.y + dy };
          const k = key(next.x, next.y);
          if (from.has(k) || !diggable(next.x, next.y)) continue;
          from.set(k, at);
          if (open.has(k)) {
            end = next;
            break;
          }
          queue.push(next);
        }
      }
      for (let at: Cell | null = end; at; at = from.get(key(at.x, at.y)) ?? null) {
        for (const [dx, dy] of SQUARE) {
          if (diggable(at.x + dx, at.y + dy)) open.add(key(at.x + dx, at.y + dy));
        }
      }
    };
    for (const mouth of mouths) {
      const out = STEP[mouth.facing];
      const side = SIDEWAYS[mouth.facing];
      for (let n = 1; n <= TUNNEL; n++) {
        for (const k of [0, 1]) {
          pinned.add(key(mouth.at.x + side.x * k - out.x * n, mouth.at.y + side.y * k - out.y * n));
        }
      }
      join({ x: mouth.at.x - out.x * TUNNEL, y: mouth.at.y - out.y * TUNNEL });
    }
    for (const s of stairs) {
      for (const n of [-2, -1, 0, 1]) {
        for (const k of [0, 1]) pinned.add(key(flight(s, n, k).x, flight(s, n, k).y));
      }
      join(flight(s, -2, 0));
    }
    for (const ladder of shafts) {
      for (const [dx, dy] of [[0, 0], ...N8] as const)
        pinned.add(key(ladder.x + dx, ladder.y + dy));
      join(ladder);
    }
    for (const cell of pinned) open.add(cell);

    /**
     * A floor cell outside every two-by-two square of floor is a passage one
     * cell wide, which a prop or a creature blocks; filling those back can
     * cut a piece off, so the pieces no way in reaches go after it. A crypt's
     * corridors are as wide as it asks, so only its natural cave is narrowed.
     */
    const square = (x: number, y: number) =>
      isOpenAt(x, y) && isOpenAt(x + 1, y) && isOpenAt(x, y + 1) && isOpenAt(x + 1, y + 1);
    for (let changed = !crypt || natural.size > 0; changed;) {
      changed = false;
      for (const k of [...open]) {
        if (pinned.has(k) || (crypt && !natural.has(k))) continue;
        const { x, y } = cellOf(k);
        if (square(x, y) || square(x - 1, y) || square(x, y - 1) || square(x - 1, y - 1)) continue;
        open.delete(k);
        changed = true;
      }
    }
    const spread = (from: Iterable<string>) => {
      const seen = new Set<string>(from);
      const walk = [...seen].map(cellOf);
      for (let head = 0; head < walk.length; head++) {
        for (const [dx, dy] of N4) {
          const k = key(walk[head]!.x + dx, walk[head]!.y + dy);
          if (!open.has(k) || seen.has(k)) continue;
          seen.add(k);
          walk.push(cellOf(k));
        }
      }
      return seen;
    };
    let reached = spread(pinned);
    /**
     * Rock a way in keeps standing can cut a passage the carving made, so
     * each piece of floor the ways in do not reach is joined back to one
     * that they do, biggest first, and a piece too small to be worth a
     * tunnel is filled in.
     */
    const pieces = [...open]
      .filter((k) => !reached.has(k))
      .reduce<string[][]>((out, k) => {
        if (out.some((piece) => piece.includes(k))) return out;
        const piece = [...spread([k])].filter((c) => !reached.has(c));
        return piece.length >= MIN_PIECE ? [...out, piece] : out;
      }, [])
      .sort((p, q) => q.length - p.length);
    for (const piece of pieces) {
      if (reached.has(piece[0]!)) continue;
      const from = new Map<string, string | null>(piece.map((k) => [k, null]));
      const queue = piece.map(cellOf);
      let end: string | null = null;
      for (let head = 0; head < queue.length && end === null; head++) {
        const at = queue[head]!;
        for (const [dx, dy] of N4) {
          const k = key(at.x + dx, at.y + dy);
          if (from.has(k)) continue;
          if (reached.has(k)) {
            end = key(at.x, at.y);
            break;
          }
          if (!diggable(at.x + dx, at.y + dy)) continue;
          from.set(k, key(at.x, at.y));
          queue.push({ x: at.x + dx, y: at.y + dy });
        }
      }
      for (let k = end; k !== null; k = from.get(k) ?? null) {
        const at = cellOf(k);
        for (const [dx, dy] of SQUARE) {
          if (diggable(at.x + dx, at.y + dy)) open.add(key(at.x + dx, at.y + dy));
        }
      }
      if (end !== null) reached = spread(pinned);
    }
    /**
     * Two cells of rock between two floors in a crypt are two walls side by
     * side, which draws as a grid of brick. The one that can be dug is opened,
     * so the floors share one wall; opening it can leave another such pair, so
     * this runs until none is left.
     */
    for (let changed = Boolean(crypt); changed;) {
      changed = false;
      for (const k of [...reached]) {
        const { x, y } = cellOf(k);
        for (const [dx, dy] of N4) {
          const near = key(x + dx, y + dy);
          const far = key(x + 2 * dx, y + 2 * dy);
          if (open.has(near) || open.has(far) || !reached.has(key(x + 3 * dx, y + 3 * dy)))
            continue;
          const dig = diggable(x + dx, y + dy)
            ? near
            : diggable(x + 2 * dx, y + 2 * dy)
              ? far
              : null;
          if (dig === null) continue;
          open.add(dig);
          changed = true;
        }
      }
      if (changed) reached = spread(pinned);
    }

    const tile = (id: string, direction?: Direction) => placed(id, ctx.tilesById, direction);
    /** The default mouth comes in each hill wall's stone: `hill-wall-frost` takes `hill-cave-mouth-frost`. */
    const mouthIn = (wall: string | undefined) => {
      if (props.mouth !== DEFAULT_MOUTH || !wall?.startsWith(HILL_WALL)) return props.mouth;
      const matching = DEFAULT_MOUTH + wall.slice(HILL_WALL.length);
      return ctx.tilesById[matching] ? matching : props.mouth;
    };
    /**
     * In a hill the floor lies on the hill's ground, which its edges show;
     * underground there is nothing under it. It is one ground for the whole
     * cave, the one most of the hill's walls on the cave's level stand on, since
     * a cave under a hill of snow on a hill of grass is dug from the grass
     * hill's rock and two grounds under one floor show a seam where they meet.
     */
    const counts = new Map<string, number>();
    for (let y = ctx.bounds.minY; y <= ctx.bounds.maxY && !underground; y++) {
      for (let x = ctx.bounds.minX; x <= ctx.bounds.maxX; x++) {
        const here = ctx.stackAt(x, y, z)[0];
        if (here && isFlat(here, ctx.tilesById)) {
          counts.set(here.tileId, (counts.get(here.tileId) ?? 0) + 1);
        }
      }
    }
    const commonest = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
    const bedAt = (x: number, y: number): PlacedTile[] =>
      underground
        ? [tile(props.floor)]
        : [tile(commonest ?? ctx.rampAt(x, y)?.ground ?? "grass-2"), tile(props.floor)];
    /**
     * A crypt's natural ground lies over its floor, not beside it: its edge is
     * drawn over whatever is under it, and with nothing under it the edge
     * against the flagstones next door is a black gap. Walls stand on the bed
     * alone, since the floor round a wall at the frame's edge is not whole.
     */
    const floorAt = (x: number, y: number): PlacedTile[] => [
      ...bedAt(x, y),
      ...(natural.has(key(x, y)) ? [tile(LOOK.natural.floor)] : []),
    ];
    /**
     * A wall on the hill's face shows the ground at its foot past its edge, so
     * it keeps the ground it stood on, cover and all, as the cliff beside it
     * does; only walls the cave closes round on every side stand on its floor.
     */
    const groundUnder = (x: number, y: number): PlacedTile[] => {
      const onFace =
        !underground &&
        N8.some(([dx, dy]) => !isRock(x + dx, y + dy) && !reached.has(key(x + dx, y + dy)));
      if (!onFace) return bedAt(x, y);
      return ctx
        .stackAt(x, y, z)
        .slice(0, -1)
        .map((p) => ({ ...p }));
    };
    const edits: StackEdit[] = [];
    const walls = new Set<string>();
    /** The eight cells round a cell in order round it, so open cells that touch are neighbours in the list. */
    const RING = [
      [0, -1],
      [1, -1],
      [1, 0],
      [1, 1],
      [0, 1],
      [-1, 1],
      [-1, 0],
      [-1, -1],
    ] as const;
    /**
     * A stalagmite is drawn leaning over the cells to its north and west, so
     * it stands only where those are floor. It stands against rock, and only
     * where the floor round it is one unbroken run, so it never blocks the
     * one way between two pieces of floor.
     */
    const takesProp = (x: number, y: number) => {
      if (props.prop === null || pinned.has(key(x, y))) return false;
      if (hashCell(x, y, ctx.seed ^ 0x57a1a6) % props.propEvery !== 0) return false;
      if (N8.some(([dx, dy]) => pinned.has(key(x + dx, y + dy)))) return false;
      const floor = RING.map(([dx, dy]) => reached.has(key(x + dx, y + dy)));
      const behind = floor[0] && floor[6] && floor[7];
      let runs = 0;
      for (let i = 0; i < floor.length; i++) if (floor[i] && !floor[(i + 7) % 8]) runs++;
      return !!behind && runs === 1 && floor.filter((f) => !f).length >= 2;
    };
    /**
     * The water outside a mouth that opens onto it runs `seep` cells into the
     * tunnel, counted along the floor from the cell behind the mouth, so it
     * follows the passage rather than filling a square.
     */
    const seeping = new Map<string, string>();
    for (const mouth of mouths) {
      const out = STEP[mouth.facing];
      const water = ctx
        .stackAt(mouth.at.x + out.x, mouth.at.y + out.y, z)
        .find((p) => ctx.tilesById[p.tileId]?.wade)?.tileId;
      const first = key(mouth.at.x - out.x, mouth.at.y - out.y);
      if (!water || props.seep === 0 || !reached.has(first)) continue;
      const far = new Map([[first, 0]]);
      const queue = [first];
      for (let head = 0; head < queue.length; head++) {
        const here = queue[head]!;
        seeping.set(here, water);
        if (far.get(here)! + 1 >= props.seep) continue;
        const { x, y } = cellOf(here);
        for (const [dx, dy] of N4) {
          const next = key(x + dx, y + dy);
          if (!reached.has(next) || far.has(next)) continue;
          far.set(next, far.get(here)! + 1);
          queue.push(next);
        }
      }
    }
    const pooled = poolsIn(reached, pinned, props.pools, props.pool, ctx.seed);
    const propped = new Set<string>();
    for (const k of reached) {
      const { x, y } = cellOf(k);
      const stack = floorAt(x, y);
      const water = pooled.get(k) ?? seeping.get(k);
      if (pooled.has(k) && water !== SHALLOW_WATER) stack.push(tile(SHALLOW_WATER));
      if (water) stack.push(tile(water));
      const beside = N8.some(([dx, dy]) => propped.has(key(x + dx, y + dy)));
      if (!water && !beside && takesProp(x, y)) {
        const facing = randomAt(x, y, ctx.seed) < 0.5 ? undefined : ("e" as const);
        stack.push(
          tile(
            props.prop!,
            ctx.tilesById[props.prop!]?.type === "directional" ? facing : undefined,
          ),
        );
        propped.add(k);
      }
      edits.push({ x, y, z, stack });
      for (const level of over) edits.push({ x, y, z: level, stack: [] });
      for (const [dx, dy] of N8) {
        const wk = key(x + dx, y + dy);
        if (reached.has(wk) || walls.has(wk) || !isRock(x + dx, y + dy)) continue;
        walls.add(wk);
        const wall =
          underground || props.shape === CRYPT
            ? tile(natural.has(wk) ? props.rock : props.wall)
            : ctx.stackAt(x + dx, y + dy, z).at(-1)!;
        edits.push({ x: x + dx, y: y + dy, z, stack: [...groundUnder(x + dx, y + dy), wall] });
      }
    }
    /**
     * Below ground nothing is drawn where nothing is written, so rock the
     * cave closes round, with no floor beside it, would show as a hole down
     * through the level. Every cell no step from outside the frame reaches
     * without crossing floor or wall is walled as well.
     */
    if (underground) {
      const outside = new Set<string>();
      const queue: Cell[] = [];
      for (let x = minX - 1; x <= maxX + 1; x++) queue.push({ x, y: minY - 1 }, { x, y: maxY + 1 });
      for (let y = minY; y <= maxY; y++) queue.push({ x: minX - 1, y }, { x: maxX + 1, y });
      for (const c of queue) outside.add(key(c.x, c.y));
      for (let head = 0; head < queue.length; head++) {
        for (const [dx, dy] of N4) {
          const x = queue[head]!.x + dx;
          const y = queue[head]!.y + dy;
          const k = key(x, y);
          if (!inFrame(x, y) || outside.has(k) || reached.has(k) || walls.has(k)) continue;
          outside.add(k);
          queue.push({ x, y });
        }
      }
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const k = key(x, y);
          if (outside.has(k) || reached.has(k) || walls.has(k) || !isRock(x, y)) continue;
          walls.add(k);
          edits.push({ x, y, z, stack: [...bedAt(x, y), tile(props.rock)] });
        }
      }
    }
    for (const doorway of props.door ? (crypt?.doorways ?? []) : []) {
      const k = key(doorway.x, doorway.y);
      if (!reached.has(k) || pinned.has(k) || propped.has(k) || pooled.has(k)) continue;
      const side = doorway.facing === "e" ? { x: 0, y: 1 } : { x: 1, y: 0 };
      const shut = (x: number, y: number) =>
        walls.has(key(x, y)) ||
        (crypt!.doorways.some((d) => d.x === x && d.y === y) && reached.has(key(x, y)));
      if (
        !shut(doorway.x + side.x, doorway.y + side.y) ||
        !shut(doorway.x - side.x, doorway.y - side.y)
      ) {
        continue;
      }
      edits.push({
        x: doorway.x,
        y: doorway.y,
        z,
        stack: [...floorAt(doorway.x, doorway.y), tile(props.door!, doorway.facing)],
      });
    }
    for (const mouth of mouths) {
      const out = STEP[mouth.facing];
      /**
       * The mouth's sprite is narrower than the cell, so the cell's own ground
       * shows beside it: it is the ground at the cliff's foot, cover and all,
       * rather than the cave's floor, which would stick out of the hill. A
       * mouth in water keeps the water, so the sea runs in under it.
       */
      const outside = ctx
        .stackAt(mouth.at.x + out.x, mouth.at.y + out.y, z)
        .filter(
          (p) =>
            isFlat(p, ctx.tilesById) &&
            !ctx.tilesById[p.tileId]?.intangible &&
            (!isWet([p]) || ctx.tilesById[p.tileId]?.wade),
        );
      const wall = ctx.stackAt(mouth.at.x, mouth.at.y, z).at(-1)?.tileId;
      edits.push({
        x: mouth.at.x,
        y: mouth.at.y,
        z,
        stack: [
          ...outside.map((p) => ({ ...p })),
          ...(props.bareMouths ? [] : [tile(mouthIn(wall), mouth.facing)]),
        ],
      });
      for (const level of over) edits.push({ x: mouth.at.x, y: mouth.at.y, z: level, stack: [] });
    }
    /**
     * A flight faces the opposite way to the way it is climbed, and the two
     * cells over it are left empty: that is where a body climbs out
     * (`docs/notes.md`, "A ramp between two levels needs a hole above it").
     */
    for (const s of stairs) {
      const facing = OPPOSITE[s.climbs];
      for (const k of [0, 1]) {
        const low = flight(s, 0, k);
        const high = flight(s, 1, k);
        edits.push(
          { ...low, z, stack: [...floorAt(low.x, low.y), tile(props.steps, facing)] },
          {
            ...high,
            z,
            stack: [...floorAt(high.x, high.y), tile(STAIR_BLOCK), tile(props.steps, facing)],
          },
          { ...low, z: z + 1, stack: [] },
          { ...high, z: z + 1, stack: [] },
        );
      }
    }
    for (const ladder of shafts) {
      const above = ctx.stackAt(ladder.x, ladder.y, z + 1);
      const top = manholes.includes(ladder) ? props.manhole : LADDER_TOP;
      edits.push(
        { ...ladder, z, stack: [...floorAt(ladder.x, ladder.y), tile(LADDER_UP)] },
        { ...ladder, z: z + 1, stack: [...above, tile(top)] },
      );
    }
    return { ok: true, edits };
  },
};

/**
 * The cells of the frame that are the top `percent` of a smooth noise, so
 * they come in patches about `scale` cells across and take that share of the
 * frame however the noise happens to be spread.
 */
function patches(bounds: Bounds, seed: number, scale: number, percent: number): Set<string> {
  const cells: Array<{ k: string; n: number }> = [];
  for (let y = bounds.minY; y <= bounds.maxY; y++) {
    for (let x = bounds.minX; x <= bounds.maxX; x++) {
      cells.push({ k: key(x, y), n: valueNoise(x, y, seed, scale) });
    }
  }
  cells.sort((a, b) => b.n - a.n);
  return new Set(cells.slice(0, Math.round((cells.length * percent) / 100)).map((c) => c.k));
}

/**
 * Floods up to `percent` of the floor, wettest patch first, one cell at a
 * time. A cell is flooded only while the dry floor round it stays one piece,
 * which keeps the whole dry floor joined: a pool can line a corridor or fill
 * a room's corner, but never cross a corridor from wall to wall.
 */
function poolsIn(
  floor: ReadonlySet<string>,
  dry: ReadonlySet<string>,
  percent: number,
  tiles: readonly string[],
  seed: number,
): Map<string, string> {
  const wet = new Map<string, string>();
  const wanted = Math.round((floor.size * percent) / 100);
  if (wanted === 0) return wet;
  const isDry = (x: number, y: number) => floor.has(key(x, y)) && !wet.has(key(x, y));
  const ranked = [...floor]
    .filter((k) => !dry.has(k))
    .map((k) => {
      const [x, y] = k.split(",").map(Number) as [number, number];
      return { k, x, y, n: valueNoise(x, y, seed ^ POOL_SALT, POOL_SCALE) };
    })
    .sort((a, b) => b.n - a.n);
  for (const { k, x, y } of ranked) {
    if (wet.size >= wanted) break;
    if (!leavesDryJoined(x, y, isDry)) continue;
    const pick = valueNoise(x, y, seed ^ POOL_TILE_SALT, POOL_TILE_SCALE);
    wet.set(k, tiles[Math.min(tiles.length - 1, Math.floor(pick * tiles.length))]!);
  }
  /** Water alone in its cell draws as a sliver of shoreline, not a puddle. */
  for (const k of [...wet.keys()]) {
    const [x, y] = k.split(",").map(Number) as [number, number];
    if (!N4.some(([dx, dy]) => wet.has(key(x + dx, y + dy)))) wet.delete(k);
  }
  return wet;
}

/**
 * Whether the dry cells round a cell that it touches along a side are joined
 * to each other without it, through the eight cells round it. If they are,
 * flooding it cannot cut the dry floor in two.
 */
function leavesDryJoined(x: number, y: number, isDry: (x: number, y: number) => boolean) {
  const ring = N8.filter(([dx, dy]) => isDry(x + dx, y + dy));
  const sides = ring.filter(([dx, dy]) => dx === 0 || dy === 0);
  if (sides.length === 0) return false;
  const seen = new Set([sides[0]!]);
  const queue = [sides[0]!];
  for (let head = 0; head < queue.length; head++) {
    const [ax, ay] = queue[head]!;
    for (const cell of ring) {
      if (seen.has(cell) || Math.abs(cell[0] - ax) + Math.abs(cell[1] - ay) !== 1) continue;
      seen.add(cell);
      queue.push(cell);
    }
  }
  return sides.every((s) => seen.has(s));
}
