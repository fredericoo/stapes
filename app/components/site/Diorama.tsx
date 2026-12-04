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

/** The part of a sprite's rect that has pixels in it, in art pixels from the rect's corner. */
function opaqueBox(
  image: HTMLImageElement,
  sprite: AnchoredSprite,
): { x: number; y: number; w: number; h: number } {
  const w = sprite.rect.w * CELL_PX;
  const h = sprite.rect.h * CELL_PX;
  const scratch = document.createElement("canvas");
  scratch.width = w;
  scratch.height = h;
  const ctx = scratch.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { x: 0, y: 0, w, h };
  ctx.drawImage(image, sprite.rect.x * CELL_PX, sprite.rect.y * CELL_PX, w, h, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  let [minX, minY, maxX, maxY] = [w, h, -1, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] === 0) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return maxX < 0
    ? { x: 0, y: 0, w, h }
    : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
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
    const tilesetsById = new Map(tilesets.map((tileset) => [tileset.id, tileset]));
    const body = anchoredSprite(tile.anchor, first.sprite);
    const bodySheet = tilesetsById.get(body.tilesetId);
    if (!bodySheet) return;

    let live = true;
    let raf = 0;
    void sheet(bodySheet).then((image) => {
      if (!live) return;
      const drawn = opaqueBox(image, body);
      const spanPx = Math.max(cells * CELL_PX, drawn.w + CELL_PX, drawn.h + CELL_PX);
      const scale = Math.max(1, Math.floor((size * dpr) / spanPx));
      const cellPx = CELL_PX * scale;
      /** The body's drawn pixels are centred, and the ground's cells line up with the cell it stands on. */
      const left =
        Math.round((canvas.width - drawn.w * scale) / 2 / scale) * scale - drawn.x * scale;
      const top =
        Math.round((canvas.height - drawn.h * scale) / 2 / scale) * scale - drawn.y * scale;
      const baseLeft = left + body.base.x * cellPx;
      const baseTop = top + body.base.y * cellPx;

      const blit = async (sprite: AnchoredSprite, x: number, y: number) => {
        const tileset = tilesetsById.get(sprite.tilesetId);
        if (!tileset) return;
        const from = await sheet(tileset);
        if (!live) return;
        const { rect, base } = sprite;
        ctx.drawImage(
          from,
          rect.x * CELL_PX,
          rect.y * CELL_PX,
          rect.w * CELL_PX,
          rect.h * CELL_PX,
          x - base.x * cellPx,
          y - base.y * cellPx,
          rect.w * cellPx,
          rect.h * cellPx,
        );
      };

      const draw = async (now: number) => {
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (ground) {
          const sprites: { sprite: AnchoredSprite; x: number; y: number }[] = [];
          const fromX = Math.ceil(baseLeft / cellPx) + 1;
          const fromY = Math.ceil(baseTop / cellPx) + 1;
          const across = Math.ceil(canvas.width / cellPx) + 2;
          const down = Math.ceil(canvas.height / cellPx) + 2;
          for (let row = 0; row < down; row++) {
            for (let col = 0; col < across; col++) {
              const x = col - fromX;
              const y = row - fromY;
              const frame = groundFrames(ground, Math.abs(x * 7 + y * 13) % 5)?.[0];
              if (!frame) continue;
              sprites.push({
                sprite: anchoredSprite(ground.anchor, frame.sprite),
                x: baseLeft + x * cellPx,
                y: baseTop + y * cellPx,
              });
            }
          }
          await Promise.all(sprites.map(({ sprite, x, y }) => blit(sprite, x, y)));
        }
        const frame = animate ? frameAt(creatureFrames, now) : first;
        await blit(anchoredSprite(tile.anchor, frame.sprite), baseLeft, baseTop);
        if (live && animate && creatureFrames.length > 1) raf = requestAnimationFrame(draw);
      };
      void draw(0);
    });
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
