import type { StackEdit } from "../../lib/mapData";
import { pieceOf } from "../../lib/pieces";
import { HEIGHT_PER_LEVEL, type PlacedTile, type TileDef, type TilePiece } from "../../lib/types";

const UINT32 = 4294967296;

/**
 * The pieces in `counts` stood one on another from the level above the base,
 * one stack per level. A piece that would overflow its level starts the next,
 * so the last piece is always on a level of its own and the roof-cut can lift
 * it off a player (`TileDef.cutAlone`).
 */
function stackPieces(
  pieces: readonly TilePiece[],
  counts: readonly number[],
  heightOf: (tileId: string) => number,
): PlacedTile[][] {
  const order = pieces.flatMap((piece, i) => Array<string>(counts[i]!).fill(piece.tileId));
  if (order.length === 0) return [];
  const levels: PlacedTile[][] = [[]];
  let used = 0;
  for (const tileId of order) {
    const height = heightOf(tileId);
    if (used > 0 && used + height > HEIGHT_PER_LEVEL) {
      levels.push([]);
      used = 0;
    }
    levels.at(-1)!.push({ tileId });
    used += height;
  }
  return levels;
}

/**
 * The pieces to stand on a base at level `z`, one stack per level from
 * `z + 1` up: each as many times as `hash`, a uniform 32-bit number, picks
 * between its least and most, all cut back together where a level they would
 * reach is not empty, and null where not even the least fits.
 */
export function growPieces(
  pieces: readonly TilePiece[],
  hash: number,
  heightOf: (tileId: string) => number,
  emptyAt: (z: number) => boolean,
  z: number,
): PlacedTile[][] | null {
  const want = pieces.map(
    ({ min, max }) => min + Math.min(max - min, Math.floor((hash / UINT32) * (max - min + 1))),
  );
  const most = Math.max(0, ...pieces.map((piece, i) => want[i]! - piece.min));
  for (let cut = 0; cut <= most; cut++) {
    const counts = pieces.map((piece, i) => Math.max(piece.min, want[i]! - cut));
    const levels = stackPieces(pieces, counts, heightOf);
    if (levels.every((_, i) => emptyAt(z + i + 1))) return levels;
  }
  return null;
}

/**
 * The edits that take a base's pieces off the levels above wherever `edits`
 * took the base away, so a road, a clearing or a hill that removes a tree
 * does not leave the rest of it in the air. `before` reads the map the edits
 * were made against and `after` the map they made.
 */
export function fellAbove(
  edits: readonly StackEdit[],
  before: (x: number, y: number, z: number) => readonly PlacedTile[],
  after: (x: number, y: number, z: number) => readonly PlacedTile[],
  tilesById: Record<string, TileDef>,
): StackEdit[] {
  const out: StackEdit[] = [];
  for (const e of edits) {
    for (const base of before(e.x, e.y, e.z)) {
      const pieces = tilesById[base.tileId]?.pieces;
      if (!pieces?.length || e.stack.some((p) => p.tileId === base.tileId)) continue;
      const mine = (tileId: string) => pieceOf(tileId, tilesById)?.base === base.tileId;
      for (let z = e.z + 1; ; z++) {
        const stack = after(e.x, e.y, z);
        const kept = stack.filter((p) => !mine(p.tileId));
        if (kept.length === stack.length) break;
        out.push({ x: e.x, y: e.y, z, stack: kept });
      }
    }
  }
  return out;
}
