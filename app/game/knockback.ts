import type { Coord, Direction, MapFile, TileDef } from "../lib/types";
import { canWalk } from "./movement";

/**
 * The ways a body at `target` is sent by a blow from `origin`, first choice
 * first. A blow sends a body in one of four directions, so an exact diagonal
 * has two equally good answers: east or west is tried first, and north or south takes its
 * place only when that way is closed.
 */
export function knockbackDirections(
  origin: { x: number; y: number },
  target: { x: number; y: number },
): Direction[] {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const across: Direction = dx > 0 ? "e" : "w";
  const along: Direction = dy > 0 ? "s" : "n";
  if (dx === 0 && dy === 0) return [];
  if (Math.abs(dx) > Math.abs(dy)) return [across];
  if (Math.abs(dy) > Math.abs(dx)) return [along];
  return [across, along];
}

export function knockbackStep(
  map: MapFile,
  from: Coord & { stackIndex: number },
  away: readonly Direction[],
  def: TileDef,
  tilesById: Record<string, TileDef>,
  isReserved: (to: Coord) => boolean,
): Coord | null {
  for (const direction of away) {
    const check = canWalk(map, from, direction, def, tilesById);
    if (check.ok && !isReserved(check.to)) return check.to;
  }
  return null;
}
