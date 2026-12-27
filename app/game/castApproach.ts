import { canReach, reachPointAt } from "./combat";
import type { Reaching } from "./pathfinding";
import type { Reach } from "../lib/item";
import { getStack } from "../lib/mapData";
import type { Coord, MapFile, TileDef } from "../lib/types";

/**
 * How much longer than a straight line a walk in eight directions can be. It
 * is longest at 22.5 degrees, halfway between a straight step and a diagonal.
 */
const LONGEST_WALK_PER_CELL = 1 / Math.cos(Math.PI / 8);

type Standing = Coord & { stackIndex: number };

export type CastAim = {
  map: MapFile;
  self: Standing;
  target: Standing | null;
};

/**
 * Accepts a cell a cast at `aim().target` would land from, read through the same
 * `canReach` the cast itself is refused by. `aim` is asked on every call, since a
 * walk asks at every leg and the target moves under it.
 */
export function castReaching(
  tilesById: Record<string, TileDef>,
  reach: Reach,
  aim: () => CastAim,
): Reaching {
  return {
    within: reach.cells * LONGEST_WALK_PER_CELL,
    accepts: (cell) => {
      const { map, self, target } = aim();
      if (!target) return false;
      const from = reachPointAt(map, tilesById, standingIn(map, cell, self));
      return canReach(map, tilesById, from, reachPointAt(map, tilesById, target), reach);
    },
  };
}

/** A cell the walker is not in yet is stood in on top of whatever it holds. */
function standingIn(map: MapFile, cell: Coord, self: Standing): Standing {
  if (cell.x === self.x && cell.y === self.y && cell.z === self.z) return self;
  return { ...cell, stackIndex: getStack(map, cell.x, cell.y, cell.z).length };
}
