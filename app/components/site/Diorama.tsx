import { useEffect, useRef } from "react";
import { tilesetUrl } from "../../lib/api";
import { blobMaskToSlice } from "../../lib/autotile";
import { getFrames } from "../../lib/tileResolve";
import {
  type AnchoredSprite,
  anchoredSprite,
  type Frame,
  isDirectional,
  type TileDef,
  type TilesetDef,
} from "../../lib/types";

const CELL_PX = 8;
const ALL_NEIGHBOURS = 0xff;

const images = new Map<string, Promise<HTMLImageElement>>();
function sheet(tileset: TilesetDef): Promise<HTMLImageElement> {
  const src = tilesetUrl(tileset);
  let image = images.get(src);
  if (!image) {
    image = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = src;
    });
    images.set(src, image);
  }
  return image;
}

function groundFrames(ground: TileDef, cell: number): Frame[] | undefined {
  if (ground.type === "autotile") {
    const slice = ground.autotileMask === "full" ? ALL_NEIGHBOURS : blobMaskToSlice(ALL_NEIGHBOURS);
    return getFrames(ground, { autotileSlice: slice });
  }
  if (ground.type === "scatter") return getFrames(ground, { scatterIndex: cell });
  return getFrames(ground, {});
}

function frameAt(frames: readonly Frame[], elapsed: number): Frame {
  const total = frames.reduce((sum, frame) => sum + frame.durationMs, 0);
  let t = total > 0 ? elapsed % total : 0;
  for (const frame of frames) {
    if (t < frame.durationMs) return frame;
    t -= frame.durationMs;
  }
  return frames[0]!;
}

/**
 * A creature standing on a patch of the ground it is most often found on. The
 * art is drawn for the map's oblique view, and a body with nothing under it
 * reads as tilted, so it is never shown on a blank square.
 */
export function Diorama({
  tile,
  ground,
  tilesets,
  size,
  cells = 5,
  animate = false,
  className = "",
}: {
  tile: TileDef;
  ground: TileDef | null;
  tilesets: TilesetDef[];
  size: number;
  cells?: number;
  animate?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const creatureFrames = getFrames(tile, isDirectional(tile) ? { direction: "s" } : {}) ?? [];
    const first = creatureFrames[0];
    if (!first) return;
    const body = anchoredSprite(tile.anchor, first.sprite);
    const span = Math.max(cells, body.rect.w + 1, body.rect.h + 1);
    const scale = Math.max(1, Math.floor((size * dpr) / (span * CELL_PX)));
    const offset = Math.floor((size * dpr - span * CELL_PX * scale) / 2);
    const centre = Math.floor(span / 2);
    const baseY = Math.min(span - 1, centre + Math.floor((body.rect.h - 1) / 2));
    const tilesetsById = new Map(tilesets.map((tileset) => [tileset.id, tileset]));

    let live = true;
    let raf = 0;
    const blit = async (sprite: AnchoredSprite, cx: number, cy: number) => {
      const tileset = tilesetsById.get(sprite.tilesetId);
      if (!tileset) return;
      const image = await sheet(tileset);
      if (!live) return;
      const { rect, base } = sprite;
      ctx.drawImage(
        image,
        rect.x * CELL_PX,
        rect.y * CELL_PX,
        rect.w * CELL_PX,
        rect.h * CELL_PX,
        offset + (cx - base.x) * CELL_PX * scale,
        offset + (cy - base.y) * CELL_PX * scale,
        rect.w * CELL_PX * scale,
        rect.h * CELL_PX * scale,
      );
    };

    const draw = async (now: number) => {
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (ground) {
        const sprites: { sprite: AnchoredSprite; x: number; y: number }[] = [];
        const margin = Math.ceil(offset / (CELL_PX * scale));
        for (let y = -margin; y < span + margin; y++) {
          for (let x = -margin; x < span + margin; x++) {
            const frame = groundFrames(ground, Math.abs(x * 7 + y * 13) % 5)?.[0];
            if (frame) sprites.push({ sprite: anchoredSprite(ground.anchor, frame.sprite), x, y });
          }
        }
        await Promise.all(sprites.map(({ sprite, x, y }) => blit(sprite, x, y)));
      }
      const frame = animate ? frameAt(creatureFrames, now) : first;
      await blit(anchoredSprite(tile.anchor, frame.sprite), centre, baseY);
      if (live && animate && creatureFrames.length > 1) raf = requestAnimationFrame(draw);
    };
    void draw(0);
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [tile, ground, tilesets, size, cells, animate]);

  return (
    <canvas
      ref={ref}
      className={`s-diorama ${className}`}
      style={{ width: size, height: size }}
      aria-hidden
    />
  );
}
