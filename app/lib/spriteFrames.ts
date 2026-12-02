import type { PixelRect } from "./spriteTools";
import {
  CELL_SIZE,
  anchoredSprite,
  isDirectional,
  type Frame,
  type Octant,
  type SpriteState,
  type StateSprites,
  type TileDef,
  type TileSprite,
} from "./types";

export type SpriteFrame = { rect: PixelRect; durationMs: number };

/**
 * One sequence of frames a tile draws from this sheet: a facing, a slice, a
 * scatter face or a variant, idle or moving. `base` is the cell of the frame
 * that stands on the map cell, counted from the frame's top-left in cells.
 */
export type SpriteAnimation = {
  key: string;
  label: string;
  state: SpriteState;
  facing: Octant | null;
  base: { x: number; y: number };
  frames: SpriteFrame[];
};

function framesOf(tile: TileDef, frames: Frame[]): SpriteFrame[] {
  return frames.map((frame) => {
    const { rect } = anchoredSprite(tile.anchor, frame.sprite);
    return {
      rect: {
        x: rect.x * CELL_SIZE,
        y: rect.y * CELL_SIZE,
        w: rect.w * CELL_SIZE,
        h: rect.h * CELL_SIZE,
      },
      durationMs: frame.durationMs,
    };
  });
}

function spritesHeld(holder: StateSprites): [string, TileSprite][] {
  if (holder.sprite) return [["", holder.sprite]];
  if (holder.sprites) return Object.entries(holder.sprites) as [string, TileSprite][];
  if (holder.scatter) return holder.scatter.map((sprite, i) => [`face ${i}`, sprite]);
  if (holder.variants) return Object.entries(holder.variants);
  if (holder.slices) {
    return Object.entries(holder.slices).map(([slice, sprite]) => [
      `slice ${slice}`,
      sprite as TileSprite,
    ]);
  }
  return [];
}

/** Every animation the tile has authored, idle first, in the order the tile lists them. */
export function animationsOf(tile: TileDef): SpriteAnimation[] {
  const states: [SpriteState, StateSprites | undefined][] = [
    ["idle", tile],
    ["moving", tile.states?.moving],
  ];
  const directional = isDirectional(tile);
  return states.flatMap(([state, holder]) => {
    if (!holder) return [];
    return spritesHeld(holder).flatMap(([name, sprite]) => {
      const first = sprite.frames[0];
      if (!first) return [];
      const label = [state === "moving" ? "moving" : "idle", name].filter(Boolean).join(" · ");
      return [
        {
          key: `${state}:${name}`,
          label,
          state,
          facing: directional ? (name as Octant) : null,
          base: first.sprite.base,
          frames: framesOf(tile, sprite.frames),
        },
      ];
    });
  });
}

/** Tiles whose art is cut from this sheet; human parts are drawn from their own sheets. */
export function tilesOnSheet(tiles: readonly TileDef[], tilesetId: string): TileDef[] {
  return tiles.filter((tile) => tile.anchor.tilesetId === tilesetId && !tile.human);
}
