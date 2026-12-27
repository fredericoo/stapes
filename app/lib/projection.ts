import { CELL_SIZE } from "./types";

/**
 * How the world's own pixels, the ones `baseCellWorldOrigin` returns, are laid
 * out on the screen. The isometric view is the oblique one turned an eighth and
 * pressed to half its height. Both look along the same ray, so depth, the roof
 * cut and lines of sight are worked out in world pixels and hold for either.
 */
export type Projection = "oblique" | "isometric";

/** The compose editor keeps the oblique one, where a rectangle of cells is a rectangle on the screen. */
export const GAME_PROJECTION: Projection = "isometric";

type Point = { x: number; y: number };

/** The top left of the view, in screen pixels at a zoom of one; oblique when `projection` is absent. */
export type ViewCamera = Point & { projection?: Projection };

export function worldToScreen(projection: Projection | undefined, x: number, y: number): Point {
  if (projection !== "isometric") return { x, y };
  return { x: x - y, y: (x + y) / 2 };
}

export function screenToWorld(projection: Projection | undefined, x: number, y: number): Point {
  if (projection !== "isometric") return { x, y };
  return { x: y + x / 2, y: y - x / 2 };
}

const HALF_PIXEL_SLACK = 0.001;

/**
 * Bodies and the camera both move by whole art pixels, so a sprite's pixels
 * land on the screen's. A point between two goes the same way however it was
 * worked out, or the player would shake against the camera that follows them.
 */
export function wholePixel(n: number): number {
  return Math.floor(n + 0.5 + HALF_PIXEL_SLACK);
}

/** The world point drawn `px` screen pixels above another. */
export function raisedOnScreen(projection: Projection | undefined, at: Point, px: number): Point {
  const up = screenToWorld(projection, 0, -px);
  return { x: at.x + up.x, y: at.y + up.y };
}

/** Every cell of level 0 that a rectangle of the screen can show, as the smallest rectangle of cells. */
export function cellsOnScreen(
  projection: Projection | undefined,
  rect: Point & { w: number; h: number },
): { x0: number; y0: number; x1: number; y1: number } {
  const corners = [
    screenToWorld(projection, rect.x, rect.y),
    screenToWorld(projection, rect.x + rect.w, rect.y),
    screenToWorld(projection, rect.x, rect.y + rect.h),
    screenToWorld(projection, rect.x + rect.w, rect.y + rect.h),
  ];
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return {
    x0: Math.floor(Math.min(...xs) / CELL_SIZE),
    y0: Math.floor(Math.min(...ys) / CELL_SIZE),
    x1: Math.floor(Math.max(...xs) / CELL_SIZE),
    y1: Math.floor(Math.max(...ys) / CELL_SIZE),
  };
}
