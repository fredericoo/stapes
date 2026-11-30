import { TRANSPARENT, alphaOf, colourIndex, type Sheet } from "./spriteSheet";

export type PixelRect = { x: number; y: number; w: number; h: number };

export type Point = { x: number; y: number };

/** Pixels a stroke changed, by position in `pixels`, so undo puts back what was there. */
export type Patch = { at: number[]; before: number[]; after: number[] };

export type Mirror = { x: boolean; y: boolean };

export type Lifted = { w: number; h: number; pixels: Uint16Array };

export function sheetRect(sheet: Sheet): PixelRect {
  return { x: 0, y: 0, w: sheet.width, h: sheet.height };
}

export function contains(rect: PixelRect, point: Point): boolean {
  return (
    point.x >= rect.x && point.y >= rect.y && point.x < rect.x + rect.w && point.y < rect.y + rect.h
  );
}

/** Bresenham's line, both ends included, so a quick stroke leaves no gaps. */
export function linePoints(from: Point, to: Point): Point[] {
  const points: Point[] = [];
  const dx = Math.abs(to.x - from.x);
  const dy = -Math.abs(to.y - from.y);
  const sx = from.x < to.x ? 1 : -1;
  const sy = from.y < to.y ? 1 : -1;
  let error = dx + dy;
  let { x, y } = from;
  for (;;) {
    points.push({ x, y });
    if (x === to.x && y === to.y) return points;
    const doubled = 2 * error;
    if (doubled >= dy) {
      error += dy;
      x += sx;
    }
    if (doubled <= dx) {
      error += dx;
      y += sy;
    }
  }
}

/** Reflects each point across the middle of `within`, the frame being drawn. */
export function mirrored(points: Point[], within: PixelRect, mirror: Mirror): Point[] {
  const out = [...points];
  const flipX = (p: Point) => ({ x: 2 * within.x + within.w - 1 - p.x, y: p.y });
  const flipY = (p: Point) => ({ x: p.x, y: 2 * within.y + within.h - 1 - p.y });
  if (mirror.x) out.push(...points.map(flipX));
  if (mirror.y) out.push(...points.map(flipY));
  if (mirror.x && mirror.y) out.push(...points.map((p) => flipY(flipX(p))));
  return out;
}

export function emptyPatch(): Patch {
  return { at: [], before: [], after: [] };
}

const patchSlots = new WeakMap<Patch, Map<number, number>>();

function slotsOf(patch: Patch): Map<number, number> {
  let slots = patchSlots.get(patch);
  if (!slots) {
    slots = new Map(patch.at.map((at, slot) => [at, slot]));
    patchSlots.set(patch, slots);
  }
  return slots;
}

/** Sets each pixel inside `clip` to `index`, recording it in `patch` once. */
export function paint(
  sheet: Sheet,
  points: Point[],
  index: number,
  clip: PixelRect,
  patch: Patch,
): void {
  const slots = slotsOf(patch);
  for (const point of points) {
    if (!contains(clip, point)) continue;
    const at = point.y * sheet.width + point.x;
    const before = sheet.pixels[at]!;
    if (before === index) continue;
    const slot = slots.get(at);
    if (slot !== undefined) {
      patch.after[slot] = index;
    } else {
      slots.set(at, patch.at.length);
      patch.at.push(at);
      patch.before.push(before);
      patch.after.push(index);
    }
    sheet.pixels[at] = index;
  }
}

function sameColour(sheet: Sheet, a: number, b: number): boolean {
  if (a === b) return true;
  const left = sheet.colours[a]!;
  const right = sheet.colours[b]!;
  return left === right || (alphaOf(left) === 0 && alphaOf(right) === 0);
}

/** Fills the 4-connected region of the colour under `start`, kept inside `clip`. */
export function floodFill(sheet: Sheet, start: Point, index: number, clip: PixelRect): Patch {
  const patch = emptyPatch();
  if (!contains(clip, start)) return patch;
  const target = sheet.pixels[start.y * sheet.width + start.x]!;
  if (sameColour(sheet, target, index)) return patch;
  const stack: Point[] = [start];
  const region: Point[] = [];
  const seen = new Set<number>();
  while (stack.length > 0) {
    const point = stack.pop()!;
    const at = point.y * sheet.width + point.x;
    if (seen.has(at) || !contains(clip, point)) continue;
    seen.add(at);
    if (!sameColour(sheet, sheet.pixels[at]!, target)) continue;
    region.push(point);
    stack.push(
      { x: point.x + 1, y: point.y },
      { x: point.x - 1, y: point.y },
      { x: point.x, y: point.y + 1 },
      { x: point.x, y: point.y - 1 },
    );
  }
  paint(sheet, region, index, clip, patch);
  return patch;
}

export function lift(sheet: Sheet, rect: PixelRect): Lifted {
  const pixels = new Uint16Array(rect.w * rect.h);
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      pixels[y * rect.w + x] = sheet.pixels[(rect.y + y) * sheet.width + rect.x + x]!;
    }
  }
  return { w: rect.w, h: rect.h, pixels };
}

/**
 * Moves the pixels in `rect` by `offset` as one change: the place they left is
 * cleared, then they are laid down where they land. Transparent pixels of the
 * moved block do not cover what is under them.
 */
export function moveBlock(sheet: Sheet, rect: PixelRect, offset: Point, clip: PixelRect): Patch {
  const patch = emptyPatch();
  const block = lift(sheet, rect);
  const clear = colourIndex(sheet, TRANSPARENT);
  const source: Point[] = [];
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) source.push({ x: rect.x + x, y: rect.y + y });
  }
  paint(sheet, source, clear, clip, patch);
  for (let y = 0; y < block.h; y++) {
    for (let x = 0; x < block.w; x++) {
      const index = block.pixels[y * block.w + x]!;
      if (alphaOf(sheet.colours[index]!) === 0) continue;
      const point = { x: rect.x + x + offset.x, y: rect.y + y + offset.y };
      paint(sheet, [point], index, clip, patch);
    }
  }
  return patch;
}

/** Turns the pixels in `rect` around its vertical or horizontal middle. */
export function flipBlock(sheet: Sheet, rect: PixelRect, axis: "x" | "y"): Patch {
  const patch = emptyPatch();
  const block = lift(sheet, rect);
  for (let y = 0; y < rect.h; y++) {
    for (let x = 0; x < rect.w; x++) {
      const fromX = axis === "x" ? rect.w - 1 - x : x;
      const fromY = axis === "y" ? rect.h - 1 - y : y;
      const index = block.pixels[fromY * rect.w + fromX]!;
      paint(sheet, [{ x: rect.x + x, y: rect.y + y }], index, rect, patch);
    }
  }
  return patch;
}

export function undoPatch(sheet: Sheet, patch: Patch): void {
  for (let i = patch.at.length - 1; i >= 0; i--) sheet.pixels[patch.at[i]!] = patch.before[i]!;
}

export function redoPatch(sheet: Sheet, patch: Patch): void {
  patch.at.forEach((at, i) => {
    sheet.pixels[at] = patch.after[i]!;
  });
}

/**
 * Drops palette entries added after the first `keep` that no pixel uses, which
 * an undone stroke leaves behind, so a saved indexed sheet does not grow a
 * palette entry for every colour tried.
 */
export function trimUnusedColours(sheet: Sheet, keep: number): void {
  const used = new Set(sheet.pixels);
  let last = sheet.colours.length - 1;
  while (last >= keep && !used.has(last)) last--;
  sheet.colours.length = Math.max(keep, last + 1);
}
