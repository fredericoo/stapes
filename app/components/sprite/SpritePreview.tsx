import { useEffect, useRef } from "react";
import type { SpriteAnimation, SpriteFrame } from "../../lib/spriteFrames";
import { CELL_SIZE, type Octant } from "../../lib/types";

export type PreviewMode = "stand" | "walk" | "facings";

export type Ground = { image: CanvasImageSource; rect: { x: number; y: number } } | null;

type Props = {
  source: HTMLCanvasElement | null;
  animation: SpriteAnimation | null;
  /** The same state's animation for each facing, for `facings`. */
  facings: SpriteAnimation[];
  mode: PreviewMode;
  ground: Ground;
  walkMsPerCell: number;
  scale: number;
};

export const PREVIEW_COLUMNS = 8;
export const PREVIEW_ROWS = 4;
const STAND_CELL = { x: 4, y: 2 };
const NO_GROUND = "#3a3542";

const STEP: Partial<Record<Octant, { x: number; y: number }>> = {
  n: { x: 0, y: -1 },
  e: { x: 1, y: 0 },
  s: { x: 0, y: 1 },
  w: { x: -1, y: 0 },
};

function frameAt(frames: SpriteFrame[], timeMs: number): SpriteFrame | undefined {
  const total = frames.reduce((sum, frame) => sum + Math.max(1, frame.durationMs), 0);
  let t = timeMs % total;
  for (const frame of frames) {
    t -= Math.max(1, frame.durationMs);
    if (t < 0) return frame;
  }
  return frames[0];
}

/**
 * Draws the edited frames standing on a patch of ground the way the map does:
 * the frame's `base` cell sits on the map cell, and the rest of the frame
 * reaches up and left of it, which is where the oblique projection puts
 * anything with height.
 */
export function SpritePreview(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    let frame = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) paint(canvas, latest.current, now - startMs);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const width = PREVIEW_COLUMNS * CELL_SIZE * props.scale;
  const height = PREVIEW_ROWS * CELL_SIZE * props.scale;
  return (
    <canvas
      ref={canvasRef}
      width={PREVIEW_COLUMNS * CELL_SIZE}
      height={PREVIEW_ROWS * CELL_SIZE}
      style={{ width, height, imageRendering: "pixelated" }}
      className="block border-2 border-border"
      aria-label="Preview of the frames on the map"
    />
  );
}

function paint(canvas: HTMLCanvasElement, props: Props, timeMs: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  paintGround(ctx, props.ground);
  const { source, animation } = props;
  if (!source || !animation) return;

  if (props.mode === "facings" && props.facings.length > 0) {
    const spacing = Math.max(1, Math.floor(PREVIEW_COLUMNS / props.facings.length));
    props.facings.forEach((facing, i) => {
      const cell = { x: i * spacing + 1, y: STAND_CELL.y };
      stamp(ctx, source, facing, cell, { x: 0, y: 0 }, timeMs);
    });
    return;
  }
  if (props.mode === "walk") {
    const step = STEP[animation.facing ?? "e"] ?? STEP.e!;
    const span = step.x !== 0 ? PREVIEW_COLUMNS : PREVIEW_ROWS;
    const travelled = (timeMs / props.walkMsPerCell) % span;
    const start = {
      x: step.x < 0 ? PREVIEW_COLUMNS - 1 : step.x > 0 ? 0 : STAND_CELL.x,
      y: step.y < 0 ? PREVIEW_ROWS - 1 : step.y > 0 ? 0 : STAND_CELL.y,
    };
    const shift = {
      x: Math.round(step.x * travelled * CELL_SIZE),
      y: Math.round(step.y * travelled * CELL_SIZE),
    };
    stamp(ctx, source, animation, start, shift, timeMs);
    return;
  }
  stamp(ctx, source, animation, STAND_CELL, { x: 0, y: 0 }, timeMs);
}

function paintGround(ctx: CanvasRenderingContext2D, ground: Ground) {
  if (!ground) {
    ctx.fillStyle = NO_GROUND;
    ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    return;
  }
  for (let y = 0; y < PREVIEW_ROWS; y++) {
    for (let x = 0; x < PREVIEW_COLUMNS; x++) {
      ctx.drawImage(
        ground.image,
        ground.rect.x,
        ground.rect.y,
        CELL_SIZE,
        CELL_SIZE,
        x * CELL_SIZE,
        y * CELL_SIZE,
        CELL_SIZE,
        CELL_SIZE,
      );
    }
  }
}

function stamp(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  animation: SpriteAnimation,
  cell: { x: number; y: number },
  shift: { x: number; y: number },
  timeMs: number,
) {
  const frame = frameAt(animation.frames, timeMs);
  if (!frame) return;
  const { rect } = frame;
  const x = (cell.x - animation.base.x) * CELL_SIZE + shift.x;
  const y = (cell.y - animation.base.y) * CELL_SIZE + shift.y;
  ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, x, y, rect.w, rect.h);
}
