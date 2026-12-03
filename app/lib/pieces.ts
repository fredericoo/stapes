import type { TileDef, TilePiece } from "./types";

const NO_PIECES: readonly TilePiece[] = [];

export function piecesOf(def: TileDef | undefined): readonly TilePiece[] {
  return def?.pieces ?? NO_PIECES;
}

export type PieceOf = { base: string; rank: number };

const indexes = new WeakMap<Record<string, TileDef>, Map<string, PieceOf>>();

/**
 * The tile whose `pieces` name `tileId`, and where in them it comes; a base
 * is its own, at rank -1, so it sorts below all its pieces.
 */
export function pieceOf(tileId: string, tilesById: Record<string, TileDef>): PieceOf | null {
  let index = indexes.get(tilesById);
  if (!index) {
    index = new Map();
    for (const def of Object.values(tilesById)) {
      if (!def.pieces?.length) continue;
      index.set(def.id, { base: def.id, rank: -1 });
      def.pieces.forEach((piece, rank) => index!.set(piece.tileId, { base: def.id, rank }));
    }
    indexes.set(tilesById, index);
  }
  return index.get(tileId) ?? null;
}

/** Whether `tileId` stands on a base as one of its `pieces`, rather than on a level of its own. */
export function isPiece(tileId: string, tilesById: Record<string, TileDef>): boolean {
  return (pieceOf(tileId, tilesById)?.rank ?? -1) >= 0;
}
