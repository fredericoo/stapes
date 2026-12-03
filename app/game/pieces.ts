import { getStack, replaceStack } from "../lib/mapData";
import { pieceOf } from "../lib/pieces";
import type { Coord, MapFile, PlacedTile, TileDef } from "../lib/types";

export type Felled = { cell: Coord; tileId: string; fromIndex: number };

/**
 * Takes away every piece of the same base that stood over a `tileId` which has
 * just gone from `cell`: the higher ones in that cell, then the column above,
 * one level at a time until a level holds none of them.
 */
export function fellOver(
  map: MapFile,
  cell: Coord,
  tileId: string,
  tilesById: Record<string, TileDef>,
): { map: MapFile; changed: Coord[]; felled: Felled[] } {
  const part = pieceOf(tileId, tilesById);
  if (!part) return { map, changed: [], felled: [] };
  const changed: Coord[] = [];
  const felled: Felled[] = [];
  let next = map;
  const fell = (at: Coord, above: number): boolean => {
    const stack = getStack(next, at.x, at.y, at.z);
    const kept: PlacedTile[] = [];
    stack.forEach((placed, fromIndex) => {
      const piece = pieceOf(placed.tileId, tilesById);
      if (piece?.base === part.base && piece.rank > above) {
        felled.push({ cell: at, tileId: placed.tileId, fromIndex });
      } else {
        kept.push(placed);
      }
    });
    if (kept.length === stack.length) return false;
    next = replaceStack(next, at.x, at.y, at.z, kept);
    changed.push(at);
    return true;
  };
  fell(cell, part.rank);
  let z = cell.z + 1;
  while (fell({ x: cell.x, y: cell.y, z }, -1)) z++;
  return { map: next, changed, felled };
}

/** The pieces standing on a `base` at `cell`, one stack per level from the level above, as the map holds them. */
export function piecesOver(
  map: MapFile,
  cell: Coord,
  base: string,
  tilesById: Record<string, TileDef>,
): PlacedTile[][] {
  const levels: PlacedTile[][] = [];
  for (let z = cell.z + 1; ; z++) {
    const pieces = getStack(map, cell.x, cell.y, z).filter((placed) => {
      const piece = pieceOf(placed.tileId, tilesById);
      return piece?.base === base && piece.rank >= 0;
    });
    if (pieces.length === 0) return levels;
    levels.push(pieces.map((placed) => ({ ...placed })));
  }
}
