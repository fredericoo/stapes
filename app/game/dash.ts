import { getStack } from "../lib/mapData";
import type { Coord, Direction, MapFile, TileDef } from "../lib/types";
import { fitsAtElevation } from "../lib/validation";
import { PLAYER_TILE_ID } from "./constants";
import { canWalk, canWalkOnto, DIR_DELTA, standingAbs, surfacesInClimbBand } from "./movement";

/**
 * Where a dash of up to `cells` from `from` lands, the furthest first. Every
 * cell it passes over needs room for the body at the height of its feet, so it
 * clears a hole or a flat cell and is stopped by anything taller. The landing
 * is judged as a step from the last cell passed over, at the height of the
 * feet, so it may climb as a step does and otherwise drops wherever it lands.
 * Null when it could not move at all.
 */
export function dashLanding(
  map: MapFile,
  from: Coord & { stackIndex: number },
  direction: Direction,
  cells: number,
  def: TileDef,
  tilesById: Record<string, TileDef>,
  isReserved: (to: Coord) => boolean = () => false,
): Coord | null {
  const fromAbs = standingAbs(map, from.x, from.y, from.z, from.stackIndex, tilesById);
  for (let reach = cells; reach >= 1; reach--) {
    const to = hop(map, from, fromAbs, direction, reach, def, tilesById);
    if (to && !isReserved(to)) return to;
  }
  return null;
}

function hop(
  map: MapFile,
  from: Coord & { stackIndex: number },
  fromAbs: number,
  direction: Direction,
  reach: number,
  def: TileDef,
  tilesById: Record<string, TileDef>,
): Coord | null {
  if (reach === 1) {
    const step = canWalk(map, from, direction, def, tilesById);
    return step.ok ? step.to : null;
  }
  const { dx, dy } = DIR_DELTA[direction];
  const fit = { throughPlayers: def.id === PLAYER_TILE_ID };
  for (let passed = 1; passed < reach; passed++) {
    const x = from.x + dx * passed;
    const y = from.y + dy * passed;
    if (!fitsAtElevation(map, x, y, fromAbs, def, tilesById, fit).ok) return null;
  }
  const lastX = from.x + dx * (reach - 1);
  const lastY = from.y + dy * (reach - 1);
  const last = {
    x: lastX,
    y: lastY,
    z: from.z,
    stackIndex: getStack(map, lastX, lastY, from.z).length,
  };
  const band = surfacesInClimbBand(
    map,
    { x: lastX, y: lastY, abs: fromAbs },
    lastX + dx,
    lastY + dy,
    tilesById,
  );
  const step = canWalkOnto(map, last, fromAbs, band, direction, def, tilesById);
  return step.ok ? step.to : null;
}
