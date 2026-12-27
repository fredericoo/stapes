import {
  canFlyFrom,
  findLandingAbs,
  flies,
  groundWalkSpeedPercent,
  sidesOf,
  standingSurfacesBetween,
  standingAbs,
  StepPlanner,
  wadesAt,
} from "./movement";
import { FAILED_ROUTE_MEMORY_MS } from "./constants";
import { walkDistance } from "./distance";
import { cellKey } from "./pressurePlates";
import { getStack, viewWithoutTileAt } from "../lib/mapData";
import { clampWalkSpeedPercent } from "../lib/walkSpeed";
import { resolveAddStatus, resolveTeleportDef } from "../lib/interactions";
import { sparesStander } from "./conjured";
import { isImmune, resolveBattler } from "../lib/battler";
import type { StatusDef } from "../lib/status";
import { fitsAtElevation } from "../lib/validation";
import type { Coord, MapFile, Octant, TileDef } from "../lib/types";
import { DIRECTIONS, OCTANTS } from "../lib/types";

export const PATH_MAX_NODES = 192;

export const PATH_DETOUR_SLACK = 16;

export const HOME_PATH_MAX_NODES = 768;

export const HOME_DETOUR_SLACK = 48;

export const CHASE_MAX_NODES = 768;

/**
 * A brain that searches further is allowed a longer way round in the same
 * proportion as the default search: 16 steps of detour for 192 nodes. A
 * larger budget with the default slack would still turn back at a ramp.
 */
export function detourSlackFor(maxNodes: number): number {
  return (maxNodes * PATH_DETOUR_SLACK) / PATH_MAX_NODES;
}

/**
 * A failed search costs its whole budget, so a larger one is remembered for
 * longer in the same proportion: the cost of asking again stays the same per
 * second whatever the budget.
 */
export function failedRouteMemoryMs(maxNodes: number): number {
  return (FAILED_ROUTE_MEMORY_MS * Math.max(maxNodes, PATH_MAX_NODES)) / PATH_MAX_NODES;
}

export type PathStep = { direction: Octant; to: Coord };

export type PathStart = {
  at: Coord;
  self: Coord & { stackIndex: number };
  who?: string;
};

export type PathRefusal = "unreachable" | "detour" | "budget";

export type PathOutcome = { ok: true; route: PathStep[] } | { ok: false; why: PathRefusal };

/**
 * Arrives on the first cell `accepts` takes. `within` must bound the
 * `walkDistance` from any accepted cell to the goal: the search's estimate subtracts it, and an
 * accepted cell further out may come back by a longer route or be pruned.
 */
export type Reaching = { within: number; accepts: (at: Coord) => boolean };

export type PathOptions = {
  drops?: "never" | "toGoal" | "anywhere";
  maxNodes?: number;
  detourSlack?: number;
  arrive?: "beside" | "on" | Reaching;
  avoidWade?: boolean;
  movesOn?: readonly string[];
};

type Drops = NonNullable<PathOptions["drops"]>;

type Arrival = NonNullable<PathOptions["arrive"]>;

const DEFAULT_ARRIVAL: Arrival = "beside";

const DEFAULT_DROPS: Drops = "never";

const NOBODY_IN_THIS_STACK = -1;

function stepsApart(a: Coord, b: Coord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

function sameCell(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

const NOTHING_ASKED_FOR = () => false;

function arrived(at: Coord, goal: Coord, arrive: Arrival): boolean {
  if (typeof arrive === "object") {
    return walkDistance(at, goal) <= arrive.within && arrive.accepts(at);
  }
  if (at.z !== goal.z) return false;
  const steps = stepsApart(at, goal);
  return arrive === "on" ? steps === 0 : steps <= 1;
}

/**
 * A flier changes level by at most one a step and arrives on the goal's own
 * level, so the levels between them bound its steps as well. A walker's drop
 * crosses any number of levels in one step, so the bound is not asked of it.
 */
function remaining(at: Coord, goal: Coord, arrive: Arrival, flying: boolean): number {
  const walk = walkDistance(at, goal);
  if (typeof arrive === "object") return Math.max(0, walk - arrive.within);
  const across = arrive === "on" ? walk : Math.max(0, walk - 1);
  return flying ? Math.max(across, Math.abs(at.z - goal.z)) : across;
}

export function dropLanding(
  map: MapFile,
  x: number,
  y: number,
  fromAbs: number,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
): Coord | null {
  const landingAbs = findLandingAbs(map, x, y, fromAbs + 1, tilesById);
  if (landingAbs == null) return null;
  const [surface] = standingSurfacesBetween(map, x, y, landingAbs, landingAbs, tilesById);
  if (!surface) return null;
  if (!fitsAtElevation(map, x, y, surface.abs, tileDef, tilesById).ok) return null;
  return { x, y, z: surface.z };
}

function dropRule(
  drops: Drops,
  goal: Coord,
  arrive: Arrival,
): ((landing: Coord) => boolean) | null {
  if (drops === "never") return null;
  if (drops === "anywhere") return () => true;
  return (landing) => arrived(landing, goal, arrive);
}

function firesOnStepAt(
  map: MapFile,
  at: Coord,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  who: string | undefined,
): { statusId: string | null; teleports: boolean } {
  const stack = getStack(map, at.x, at.y, at.z);
  let statusId: string | null = null;
  let found = false;
  let teleports = false;

  for (let i = stack.length - 1; i >= 0; i--) {
    const placed = stack[i]!;
    const def = tilesById[placed.tileId];
    if (!def) continue;
    if (!found) {
      const addStatus = resolveAddStatus(def);
      if (addStatus?.trigger === "step" && !addStatus.hidden) {
        if (!sparesStander(placed, statusDefs[addStatus.statusId], who)) {
          statusId = addStatus.statusId;
          found = true;
        }
      }
    }
    if (!teleports) teleports = resolveTeleportDef(def)?.trigger === "step";
  }

  return { statusId, teleports };
}

export function unsafeToStepOn(
  map: MapFile,
  at: Coord,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  traveller: TileDef,
  who?: string,
): boolean {
  const fires = firesOnStepAt(map, at, tilesById, statusDefs, who);
  if (fires.teleports) return true;
  return (
    fires.statusId !== null &&
    statusDefs[fires.statusId]?.tone === "bad" &&
    !isImmune(resolveBattler(traveller), fires.statusId)
  );
}

export function wadesIn(map: MapFile, cell: Coord, tilesById: Record<string, TileDef>): boolean {
  return wadesAt(map, { ...cell, stackIndex: NOBODY_IN_THIS_STACK }, tilesById);
}

function keepsDry(
  map: MapFile,
  from: Coord,
  avoidWade: boolean | undefined,
  tilesById: Record<string, TileDef>,
): boolean {
  return avoidWade === true && !wadesIn(map, from, tilesById);
}

/** Whether a body that keeps to `movesOn` may stand in `cell`: its stack holds one of those tiles. */
export function movesOnto(
  map: MapFile,
  cell: Coord,
  movesOn: readonly string[] | undefined,
): boolean {
  if (!movesOn?.length) return true;
  return getStack(map, cell.x, cell.y, cell.z).some((placed) => movesOn.includes(placed.tileId));
}

/**
 * The tiles to keep to, or none: like `keepsDry`, a body already off them
 * searches as if it could go anywhere, so one shoved ashore can get back.
 */
export function keepsTo(
  map: MapFile,
  from: Coord,
  movesOn: readonly string[] | undefined,
): readonly string[] | undefined {
  return movesOn?.length && movesOnto(map, from, movesOn) ? movesOn : undefined;
}

function avoidRule(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  traveller: TileDef,
  who: string | undefined,
  avoidWade: boolean,
  movesOn: readonly string[] | undefined,
  asked: (cell: Coord) => boolean,
): (cell: Coord) => boolean {
  return (cell) =>
    !asked(cell) &&
    (unsafeToStepOn(map, cell, tilesById, statusDefs, traveller, who) ||
      (avoidWade && wadesIn(map, cell, tilesById)) ||
      !movesOnto(map, cell, movesOn));
}

export function legCost(map: MapFile, from: Coord, tilesById: Record<string, TileDef>): number {
  const percent = groundWalkSpeedPercent(
    map,
    { ...from, stackIndex: NOBODY_IN_THIS_STACK },
    tilesById,
  );
  return Math.max(1, 1 / (1 + clampWalkSpeedPercent(percent) / 100));
}

/** What a step costs over a straight one: a diagonal covers √2 cells at the same pace. */
export function lengthOf(direction: Octant): number {
  return sidesOf(direction) ? Math.SQRT2 : 1;
}

function neighbours(
  map: MapFile,
  at: Coord,
  planner: StepPlanner,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  mayDropTo: ((landing: Coord) => boolean) | null,
  avoid: (cell: Coord) => boolean,
): PathStep[] {
  if (flies(tileDef)) return flights(map, at, tileDef, tilesById, avoid);

  const out: PathStep[] = [];
  const from = planner.cell(at);

  for (const direction of DIRECTIONS) {
    const { to, grounded } = planner.step(from, direction);
    if (!to) continue;

    if (!grounded) {
      if (!mayDropTo) continue;
      const landing = dropLanding(map, to.x, to.y, from.abs, tileDef, tilesById);
      if (!landing || !mayDropTo(landing)) continue;
      if (avoid(landing)) continue;
      out.push({ direction, to: landing });
      continue;
    }

    if (avoid(to)) continue;
    out.push({ direction, to });
  }

  for (const step of planner.diagonals(from)) {
    if (!avoid(step.to)) out.push(step);
  }

  return out;
}

const FLIGHT_LEVELS = [0, -1, 1];

function flights(
  map: MapFile,
  at: Coord,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  avoid: (cell: Coord) => boolean,
): PathStep[] {
  const out: PathStep[] = [];
  const fromAbs = standingAbs(map, at.x, at.y, at.z, NOBODY_IN_THIS_STACK, tilesById);
  for (const direction of OCTANTS) {
    for (const rise of FLIGHT_LEVELS) {
      const check = canFlyFrom(map, at, fromAbs, direction, tileDef, tilesById, at.z + rise);
      if (check.ok && !avoid(check.to)) out.push({ direction, to: check.to });
    }
  }
  return out;
}

type Node = {
  at: Coord;
  g: number;
  f: number;
  cameFrom: Node | null;
  step: PathStep | null;
};

const COST_SLACK = 1e-9;

class Frontier {
  private heap: Node[] = [];

  get empty(): boolean {
    return this.heap.length === 0;
  }

  /**
   * Sums of √2 taken in different orders differ in the last bits. Compared
   * exactly, two equally good routes would not tie, and the search would
   * spread over all of them instead of following one to the goal.
   */
  private before(a: Node, b: Node): boolean {
    return Math.abs(a.f - b.f) < COST_SLACK ? a.g > b.g : a.f < b.f;
  }

  push(node: Node) {
    this.heap.push(node);
    for (let i = this.heap.length - 1; i > 0;) {
      const parent = (i - 1) >> 1;
      if (!this.before(this.heap[i]!, this.heap[parent]!)) break;
      [this.heap[i], this.heap[parent]] = [this.heap[parent]!, this.heap[i]!];
      i = parent;
    }
  }

  pop(): Node | null {
    const top = this.heap[0];
    if (top === undefined) return null;

    const last = this.heap.pop()!;
    if (this.heap.length === 0) return top;

    this.heap[0] = last;
    for (let i = 0; ;) {
      const left = i * 2 + 1;
      const right = left + 1;
      let best = i;
      const heap = this.heap;
      if (left < heap.length && this.before(heap[left]!, heap[best]!)) best = left;
      if (right < heap.length && this.before(heap[right]!, heap[best]!)) best = right;
      if (best === i) break;
      [this.heap[i], this.heap[best]] = [this.heap[best]!, this.heap[i]!];
      i = best;
    }
    return top;
  }
}

function unwind(node: Node): PathStep[] {
  const steps: PathStep[] = [];
  for (let at: Node | null = node; at?.step; at = at.cameFrom) {
    steps.push(at.step);
  }
  return steps.reverse();
}

function exhausted(pruned: boolean): PathOutcome {
  return { ok: false, why: pruned ? "detour" : "unreachable" };
}

export const REFUGE_MAX_NODES = 96;

export type RefugeOptions = {
  drops?: Drops;
  maxNodes?: number;
  seenFrom?: (cell: Coord) => boolean;
  avoidWade?: boolean;
  movesOn?: readonly string[];
};

type Refuge = {
  node: Node;
  away: number;
  hidden: boolean;
};

/** In whole steps, so that of two cells about as far away the hidden one is chosen. */
function wholeSteps(a: Coord, b: Coord): number {
  return Math.round(walkDistance(a, b));
}

export function findRefuge(
  map: MapFile,
  start: PathStart,
  threat: Coord,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  opts: RefugeOptions = {},
): PathOutcome {
  const board = viewWithoutTileAt(
    map,
    start.self.x,
    start.self.y,
    start.self.z,
    start.self.stackIndex,
  );
  const from = { x: start.at.x, y: start.at.y, z: start.at.z };
  const mayDropTo = (opts.drops ?? DEFAULT_DROPS) === "never" ? null : () => true;
  const avoid = avoidRule(
    board,
    tilesById,
    statusDefs,
    tileDef,
    start.who,
    keepsDry(board, from, opts.avoidWade, tilesById),
    keepsTo(board, from, opts.movesOn),
    NOTHING_ASKED_FOR,
  );

  const planner = new StepPlanner(board, tileDef, tilesById);
  const frontier = new Frontier();
  const best = new Map<string, number>();
  const root: Node = { at: from, g: 0, f: 0, cameFrom: null, step: null };
  frontier.push(root);
  best.set(cellKey(from), 0);

  let refuge: Refuge = {
    node: root,
    away: wholeSteps(from, threat),
    hidden: opts.seenFrom ? !opts.seenFrom(from) : false,
  };

  for (let expanded = 0; expanded < (opts.maxNodes ?? REFUGE_MAX_NODES); expanded++) {
    const node = frontier.pop();
    if (!node) break;
    if (node.g > (best.get(cellKey(node.at)) ?? Infinity)) continue;

    const away = wholeSteps(node.at, threat);
    if (away >= refuge.away) {
      const hidden = opts.seenFrom ? !opts.seenFrom(node.at) : false;
      if (away > refuge.away || (hidden && !refuge.hidden)) {
        refuge = { node, away, hidden };
      }
    }

    const cost = legCost(board, node.at, tilesById);
    for (const step of neighbours(board, node.at, planner, tileDef, tilesById, mayDropTo, avoid)) {
      const key = cellKey(step.to);
      const g = node.g + cost * lengthOf(step.direction);
      if (g >= (best.get(key) ?? Infinity) - COST_SLACK) continue;
      best.set(key, g);
      frontier.push({ at: step.to, g, f: g, cameFrom: node, step });
    }
  }

  return { ok: true, route: unwind(refuge.node) };
}

export type ReachedCell = { at: Coord; cost: number };

export type FloodOptions = { maxCost: number; maxNodes: number };

/**
 * Every cell a walk from `start` can end on for at most `maxCost`, with what
 * the cheapest walk there costs. One search answers "can I get there" for all
 * of them at once, where `findPath` would be asked once per cell. It never
 * drops: a fall is only taken toward a goal, and a flood has none.
 */
export function reachableCells(
  map: MapFile,
  start: PathStart,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  opts: FloodOptions,
): Map<string, ReachedCell> {
  const board = viewWithoutTileAt(
    map,
    start.self.x,
    start.self.y,
    start.self.z,
    start.self.stackIndex,
  );
  const from = { x: start.at.x, y: start.at.y, z: start.at.z };
  const avoid = avoidRule(
    board,
    tilesById,
    statusDefs,
    tileDef,
    start.who,
    false,
    undefined,
    NOTHING_ASKED_FOR,
  );

  const planner = new StepPlanner(board, tileDef, tilesById);
  const frontier = new Frontier();
  const reached = new Map<string, ReachedCell>();
  frontier.push({ at: from, g: 0, f: 0, cameFrom: null, step: null });
  reached.set(cellKey(from), { at: from, cost: 0 });

  for (let expanded = 0; expanded < opts.maxNodes; expanded++) {
    const node = frontier.pop();
    if (!node) break;
    if (node.g > (reached.get(cellKey(node.at))?.cost ?? Infinity)) continue;

    const legs = neighbours(board, node.at, planner, tileDef, tilesById, null, avoid);
    if (legs.length === 0) continue;
    const cost = legCost(board, node.at, tilesById);
    for (const step of legs) {
      const g = node.g + cost * lengthOf(step.direction);
      if (g > opts.maxCost) continue;
      const key = cellKey(step.to);
      if (g >= (reached.get(key)?.cost ?? Infinity) - COST_SLACK) continue;
      reached.set(key, { at: step.to, cost: g });
      frontier.push({ at: step.to, g, f: g, cameFrom: null, step });
    }
  }

  return reached;
}

export function findPath(
  map: MapFile,
  start: PathStart,
  goal: Coord,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  statusDefs: Record<string, StatusDef>,
  opts: PathOptions = {},
): PathOutcome {
  const board = viewWithoutTileAt(
    map,
    start.self.x,
    start.self.y,
    start.self.z,
    start.self.stackIndex,
  );
  const from = { x: start.at.x, y: start.at.y, z: start.at.z };
  const arrive = opts.arrive ?? DEFAULT_ARRIVAL;
  if (arrived(from, goal, arrive)) return { ok: true, route: [] };
  const mayDropTo = dropRule(opts.drops ?? DEFAULT_DROPS, goal, arrive);
  const avoid = avoidRule(
    board,
    tilesById,
    statusDefs,
    tileDef,
    start.who,
    keepsDry(board, from, opts.avoidWade, tilesById),
    keepsTo(board, from, opts.movesOn),
    (cell) => arrive === "on" && sameCell(cell, goal),
  );

  const budget = opts.maxNodes ?? PATH_MAX_NODES;
  const flying = flies(tileDef);
  const longest = remaining(from, goal, arrive, flying) + (opts.detourSlack ?? PATH_DETOUR_SLACK);
  const planner = new StepPlanner(board, tileDef, tilesById);
  const frontier = new Frontier();
  const best = new Map<string, number>();
  let pruned = false;

  frontier.push({
    at: from,
    g: 0,
    f: remaining(from, goal, arrive, flying),
    cameFrom: null,
    step: null,
  });
  best.set(cellKey(from), 0);

  for (let expanded = 0; expanded < budget; expanded++) {
    const node = frontier.pop();
    if (!node) return exhausted(pruned);

    /**
     * Stale: a cheaper way to this cell was queued after it and has already
     * been expanded. Skipping it is what a decrease-key would have done,
     * without a heap that has to find an entry it already gave away.
     */
    if (node.g > (best.get(cellKey(node.at)) ?? Infinity)) continue;

    if (arrived(node.at, goal, arrive)) return { ok: true, route: unwind(node) };

    const legs = neighbours(board, node.at, planner, tileDef, tilesById, mayDropTo, avoid);
    const cost = legs.length > 0 ? legCost(board, node.at, tilesById) : 0;
    for (const step of legs) {
      const key = cellKey(step.to);
      const g = node.g + cost * lengthOf(step.direction);
      if (g >= (best.get(key) ?? Infinity) - COST_SLACK) continue;
      const f = g + remaining(step.to, goal, arrive, flying);
      if (f > longest) {
        pruned = true;
        continue;
      }
      best.set(key, g);
      frontier.push({ at: step.to, g, f, cameFrom: node, step });
    }
  }

  return frontier.empty ? exhausted(pruned) : { ok: false, why: "budget" };
}
