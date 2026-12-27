import { GAME_PROJECTION, type Projection, screenToWorld, type ViewCamera } from "./projection";
import { CELL_SIZE, HEIGHT_PER_LEVEL, MIN_LEVEL } from "./types";

/**
 * How far up a level is drawn. The oblique view's sprites are drawn for a level
 * as tall as a cell. The isometric view's models are stretched to whatever this is;
 * the server sends more chunks once `INTEREST_REACH_CELLS` passes 80.
 */
export const LEVEL_PX: Record<Projection, number> = { oblique: CELL_SIZE, isometric: 16 };

export function pxPerHeight(projection: Projection): number {
  return LEVEL_PX[projection] / HEIGHT_PER_LEVEL;
}

/** One unit of height as the game draws it. */
export const PX_PER_HEIGHT = pxPerHeight(GAME_PROJECTION);

/**
 * How far along each axis the cells drawn over one a number of levels below it
 * are: one step if a level is drawn a whole number of cells tall, or the two
 * either side. A cell is covered between them.
 */
export function stepsOver(levels: number): readonly number[] {
  const steps = levels * cellsPerLevel(GAME_PROJECTION);
  const near = Math.floor(steps);
  return near === steps ? [near] : [near, near + 1];
}

/**
 * As {@link stepsOver}, for a body standing on the cell rather than its floor. A
 * body is drawn about a level tall, and so is what stands on those cells, so
 * the ones a step nearer and further cover part of it as well.
 */
export function cellsOverBody(levels: number): ReadonlyArray<readonly [number, number]> {
  const near = stepsOver(levels)[0]!;
  return AROUND_THE_DIAGONAL.map(([dx, dy]) => [near + dx, near + dy]);
}

/** A cell further to the side than these is drawn beside the body, not over it. */
const AROUND_THE_DIAGONAL: ReadonlyArray<readonly [number, number]> = [
  [-1, -1],
  [-1, 0],
  [0, -1],
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
];

/** How many cells south-east the cell drawn at the same spot is, one level up. */
export function cellsPerLevel(projection: Projection): number {
  return LEVEL_PX[projection] / CELL_SIZE;
}

/**
 * The elevation weight in ray depth. `HEIGHT_PER_LEVEL` is the geometric
 * constant; the `+0.5` breaks ties in favor of the higher surface when two
 * fragments would otherwise land at the same depth.
 */
export const RAY_DEPTH_ELEV = HEIGHT_PER_LEVEL + 0.5;

export const WADE_SINK_PX = PX_PER_HEIGHT;

export const WADE_EDGE_PX = 2;

export const CELL_CENTRE = 0.5;

export function absoluteElevation(z: number, elevation: number): number {
  return z * HEIGHT_PER_LEVEL + elevation;
}

export function levelScreenOffset(
  z: number,
  projection: Projection = GAME_PROJECTION,
): { x: number; y: number } {
  return { x: -LEVEL_PX[projection] * z, y: -LEVEL_PX[projection] * z };
}

export function elevationScreenOffset(
  e: number,
  projection: Projection = GAME_PROJECTION,
): { x: number; y: number } {
  const up = -pxPerHeight(projection) * e;
  return { x: up, y: up };
}

export function baseCellWorldOrigin(
  x: number,
  y: number,
  z: number,
  elevation: number,
  projection: Projection = GAME_PROJECTION,
): { x: number; y: number } {
  const level = levelScreenOffset(z, projection);
  const elev = elevationScreenOffset(elevation, projection);
  return {
    x: x * CELL_SIZE + level.x + elev.x,
    y: y * CELL_SIZE + level.y + elev.y,
  };
}

export function spriteWorldOrigin(
  baseOrigin: { x: number; y: number },
  base: { x: number; y: number },
): { x: number; y: number } {
  return {
    x: baseOrigin.x - base.x * CELL_SIZE,
    y: baseOrigin.y - base.y * CELL_SIZE,
  };
}

/** The world pixel under a point of the canvas. */
export function pointedAt(
  camera: ViewCamera,
  screenX: number,
  screenY: number,
  zoom: number,
): { x: number; y: number } {
  return screenToWorld(camera.projection, screenX / zoom + camera.x, screenY / zoom + camera.y);
}

export function screenToCoord(
  screenX: number,
  screenY: number,
  zoom: number,
  camera: ViewCamera,
  currentZ: number,
): { x: number; y: number } {
  const world = pointedAt(camera, screenX, screenY, zoom);
  const level = levelScreenOffset(currentZ, camera.projection ?? "oblique");
  return {
    x: Math.floor((world.x - level.x) / CELL_SIZE),
    y: Math.floor((world.y - level.y) / CELL_SIZE),
  };
}

/**
 * Not used for world tiles, which get per-pixel depth from {@link fragDepth}
 * instead. This survives only for the editor's overlay chrome, drawn with
 * `depthTest: false`, which needs a whole-sprite `renderOrder`.
 */
export function drawOrder(x: number, y: number, absElev: number, stackIndex: number): number {
  return y * 1_000_000_000 + x * 1_000_000 + absElev * 1_000 + stackIndex;
}

/**
 * `eastPx`/`southPx` are world pixels of the unshifted cell grid
 * (`(cell + 1) * CELL_SIZE`), not what {@link baseCellWorldOrigin} returns —
 * that origin already bakes in the elevation screen shift, which these
 * planes must not, since the shader recovers elevation from that shift.
 */
export type DepthBox = {
  eastPx: number;
  southPx: number;
  foot: number;
  top: number;
  /**
   * Cells the box reaches west and north of its base cell, which is the
   * footprint's south-east corner; absent is one. Only the far faces move.
   */
  w?: number;
  d?: number;
};

export function depthBox(
  x: number,
  y: number,
  foot: number,
  top: number,
  footprint?: { w: number; d: number },
): DepthBox {
  const box: DepthBox = {
    eastPx: (x + 1) * CELL_SIZE,
    southPx: (y + 1) * CELL_SIZE,
    foot,
    top,
  };
  if (footprint && (footprint.w > 1 || footprint.d > 1)) {
    box.w = footprint.w;
    box.d = footprint.d;
  }
  return box;
}

/**
 * How near the viewer a fragment is, from the pixel it lands on and the
 * elevation it depicts. Two fragments on one pixel differ only in elevation,
 * and the higher is the nearer, however tall a level is drawn.
 */
export function rayDepth(screenX: number, screenY: number, elev: number): number {
  return (screenX + screenY) / CELL_SIZE + RAY_DEPTH_ELEV * elev;
}

/** The nearest elevation still inside the box: each visible face caps it, hence the min. */
function boxExitElevation(box: DepthBox, screenX: number, screenY: number): number {
  return Math.min(
    (box.eastPx - screenX) / PX_PER_HEIGHT,
    (box.southPx - screenY) / PX_PER_HEIGHT,
    box.top,
  );
}

/**
 * A ray climbs the same height over every cell of screen travel, so a far face
 * sits that much behind the near face for each cell the box is wide or deep.
 */
function boxFarFaceElevation(box: DepthBox, screenX: number, screenY: number): number {
  return Math.max(
    (box.eastPx - screenX) / PX_PER_HEIGHT - ((box.w ?? 1) * CELL_SIZE) / PX_PER_HEIGHT,
    (box.southPx - screenY) / PX_PER_HEIGHT - ((box.d ?? 1) * CELL_SIZE) / PX_PER_HEIGHT,
  );
}

/**
 * A ray that crosses the box exits through a visible face, which is the
 * surface. A ray that misses (art drawn outside the box's footprint) falls
 * back to whichever neighboring plane it would have crossed — the far-face
 * plane above the far faces, the foot plane under the foot — and is marked
 * `overhang` so {@link DEPTH_OVERHANG_BIAS} can win the resulting tie for the
 * art instead of losing it to the neighbor whose real face sits on that
 * plane.
 */
export function boxSurface(
  box: DepthBox,
  screenX: number,
  screenY: number,
): { elevation: number; overhang: boolean } {
  const exit = boxExitElevation(box, screenX, screenY);
  const farFace = boxFarFaceElevation(box, screenX, screenY);
  const elevation = Math.max(exit, farFace, box.foot);
  const missed = elevation > exit;
  const hasVolume = box.top > box.foot;
  return { elevation, overhang: missed && (farFace > exit || hasVolume) };
}

export function boxSurfaceElevation(box: DepthBox, screenX: number, screenY: number): number {
  return boxSurface(box, screenX, screenY).elevation;
}

/**
 * Both limits are measured from a {@link DepthOrigin}, not from the world's
 * origin: cells either side of the camera's centre, and elevation units
 * either side of the viewer's level. Only what is drawn has to fit, which is
 * what lets the world grow in every direction without the depth buffer
 * losing precision.
 */
const DEPTH_COORD_LIMIT = 256;
const DEPTH_ELEV_LIMIT = 48;
export const DEPTH_MAX = 2 * DEPTH_COORD_LIMIT + HEIGHT_PER_LEVEL * DEPTH_ELEV_LIMIT;
export const DEPTH_MIN = -DEPTH_MAX;

/**
 * What a frame's ray depth is measured from: the screen pixels' `x + y`, the
 * elevation and the stack bias that read as zero. Every fragment of a frame is
 * shifted by the same amount, so the order between them is unchanged.
 */
export type DepthOrigin = { pxSum: number; elev: number; stackBias: number };

export function depthOriginAt(centrePxX: number, centrePxY: number, viewerZ: number): DepthOrigin {
  return {
    pxSum: centrePxX + centrePxY,
    elev: viewerZ * HEIGHT_PER_LEVEL,
    stackBias: depthStackBias(viewerZ, 0),
  };
}

/**
 * The nudge applied per stack index to separate coplanar surfaces, such as a
 * character's feet on the floor it stands on. About 24 times the 24-bit
 * depth buffer's smallest step over `[DEPTH_MIN, DEPTH_MAX]` — enough to
 * order ties, far too small to reorder anything that is genuinely apart.
 */
export const DEPTH_STACK_BIAS = 0.002;

/**
 * Multiplier on a box's south/east edges that settles a coplanar tie between
 * two flat tiles (south wins, then east) instead of leaving it to depend on
 * merge order. Sized so one cell step beats a few stack indices while the
 * whole map stays under one elevation unit of {@link RAY_DEPTH_ELEV}.
 */
export const DEPTH_PLANE_BIAS = 0.0005;

export const DEPTH_PLANE_EAST_WEIGHT = 1 / 1024;

const MAX_ART_OVERHANG_CELLS = 4;

/**
 * Wins the tie {@link boxSurface} creates for art that misses its own box:
 * larger than {@link DEPTH_PLANE_BIAS} can accumulate across the widest
 * overhang allowed, and far smaller than one art pixel of ray depth, so it
 * can only ever break a tie, never reorder fragments that are genuinely
 * apart.
 */
export const DEPTH_OVERHANG_BIAS = MAX_ART_OVERHANG_CELLS * CELL_SIZE * DEPTH_PLANE_BIAS;

/**
 * Lifts a box just enough to count as having volume — half a stack index
 * once ray depth has weighted it, which is smaller than
 * {@link DEPTH_STACK_BIAS} can move anything, so it can only win a tie it
 * was already losing on a technicality.
 */
export const DEPTH_LEAST_BODY = DEPTH_STACK_BIAS / RAY_DEPTH_ELEV / 2;

/**
 * Must beat any in-level `stackIndex`, while keeping
 * `(levelSpan * this + maxIndex) * DEPTH_STACK_BIAS` under one elevation unit
 * of ray depth, so a single elevation unit still wins over the largest bias.
 * The span that counts is the drawn one, `2 * VIEW_LEVEL_REACH`, because the
 * bias is measured from the viewer's level by {@link depthOriginAt}.
 */
export const DEPTH_BIAS_PER_LEVEL = 64;

export function depthStackBias(z: number, stackIndex: number): number {
  return (z - MIN_LEVEL) * DEPTH_BIAS_PER_LEVEL + stackIndex;
}

/** A view of level 0 centred on the world's origin. */
export const GROUND_DEPTH_ORIGIN: DepthOrigin = depthOriginAt(0, 0, 0);

export function snapToPixelCenter(v: number): number {
  return Math.floor(v) + 0.5;
}

export function planeDepthBias(box: DepthBox): number {
  return (box.southPx + box.eastPx * DEPTH_PLANE_EAST_WEIGHT) * DEPTH_PLANE_BIAS;
}

export function fragDepth(
  box: DepthBox,
  screenX: number,
  screenY: number,
  stackBias = 0,
  origin: DepthOrigin = GROUND_DEPTH_ORIGIN,
): number {
  const px = snapToPixelCenter(screenX);
  const py = snapToPixelCenter(screenY);
  const surface = boxSurface(box, px, py);
  const d =
    (px + py - origin.pxSum) / CELL_SIZE +
    RAY_DEPTH_ELEV * (surface.elevation - origin.elev) +
    (stackBias - origin.stackBias) * DEPTH_STACK_BIAS +
    planeDepthBias(box) +
    (surface.overhang ? DEPTH_OVERHANG_BIAS : 0);
  const normalized = (DEPTH_MAX - d) / (DEPTH_MAX - DEPTH_MIN);
  return Math.max(0, Math.min(1, normalized));
}
