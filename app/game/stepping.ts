import type { Coord, Direction, MapFile, TileDef } from "../lib/types";
import { canWalk, type CanWalkOpts, type WalkCheck } from "./movement";

export type StepChoice = {
  facing: Direction;
  step: { direction: Direction; to: Coord } | null;
};

export type StepRequest = {
  directions: readonly Direction[];
  faceOnly?: boolean;
  preferDescend?: boolean;
  flyToLevel?: number;
};

export function chooseStep(
  map: MapFile,
  from: Coord & { stackIndex: number },
  request: StepRequest,
  tileDef: TileDef,
  tilesById: Record<string, TileDef>,
  isReserved?: (to: Coord) => boolean,
  check: (direction: Direction, opts: CanWalkOpts) => WalkCheck = (direction, opts) =>
    canWalk(map, from, direction, tileDef, tilesById, opts),
): StepChoice | null {
  const dirs = request.directions;
  if (dirs.length === 0) return null;

  let facing = dirs[dirs.length - 1]!;

  for (let i = dirs.length - 1; i >= 0; i--) {
    const direction = dirs[i]!;
    facing = direction;

    if (request.faceOnly) return { facing, step: null };

    const walk = check(direction, {
      preferDescend: request.preferDescend,
      flyToLevel: request.flyToLevel,
    });
    if (!walk.ok) continue;
    if (isReserved?.(walk.to)) continue;

    return { facing, step: { direction, to: walk.to } };
  }

  return { facing, step: null };
}
