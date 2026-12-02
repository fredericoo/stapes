import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { CELL_SIZE } from "../../lib/types";
import type { PixelRect, Point } from "../../lib/spriteTools";
import type { Mirror } from "../../lib/spriteTools";

export type View = { zoom: number; x: number; y: number };

export type StrokeHandlers = {
  /** Returns false when the tool did nothing with the press, so it is not a stroke. */
  begin(point: Point): boolean;
  move(point: Point): void;
  end(point: Point): void;
  /** A second finger landed: undo what the first one started, since it was a pinch. */
  cancel(): void;
};

type Props = {
  source: HTMLCanvasElement | null;
  sheetSize: { width: number; height: number };
  /** Bumped by the parent whenever `source` was drawn into. */
  revision: number;
  view: View;
  onView(view: View): void;
  focus: PixelRect | null;
  onion: PixelRect | null;
  selection: PixelRect | null;
  ghost: { rect: PixelRect; offset: Point } | null;
  mirror: Mirror;
  handlers: StrokeHandlers;
};

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 64;
const PIXEL_GRID_MIN_ZOOM = 8;
const CELL_GRID_MIN_ZOOM = 2;
const ONION_ALPHA = 0.35;
const OUTSIDE_FOCUS_SHADE = "rgba(20, 16, 24, 0.6)";
const BACKDROP = "#24202a";
const CHECKER_LIGHT = "#cfc9bd";
const CHECKER_DARK = "#b3ad9f";
const CHECKER_PX = 8;
const WHEEL_ZOOM_STEP = 1.15;
const SELECTION_DASH_PX = 4;
const FIT_MARGIN = 0.9;
const GHOST_ALPHA = 0.8;
const CELL_LINE = "rgba(255,255,255,0.35)";
const PIXEL_LINE = "rgba(255,255,255,0.1)";
const MIRROR_LINE = "rgba(77, 155, 230, 0.9)";
const MIRROR_LINE_PX = 2;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Keeps the sheet point under `anchor` (screen px) where it is while zooming. */
export function zoomAbout(view: View, zoom: number, anchor: Point): View {
  const next = clampZoom(zoom);
  const scale = next / view.zoom;
  return {
    zoom: next,
    x: anchor.x - (anchor.x - view.x) * scale,
    y: anchor.y - (anchor.y - view.y) * scale,
  };
}

export function fitView(rect: PixelRect, width: number, height: number): View {
  const zoom = clampZoom(Math.floor(Math.min(width / rect.w, height / rect.h) * FIT_MARGIN) || 1);
  return {
    zoom,
    x: Math.round((width - rect.w * zoom) / 2 - rect.x * zoom),
    y: Math.round((height - rect.h * zoom) / 2 - rect.y * zoom),
  };
}

type Pinch = { distance: number; mid: Point; view: View };

export function SpriteCanvas(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const stroking = useRef(false);
  const pinch = useRef<Pinch | null>(null);
  const panFrom = useRef<{ start: Point; view: View } | null>(null);
  const latest = useRef(props);
  latest.current = props;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let frame = 0;
    const redraw = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => draw(canvas, latest.current));
    };
    redraw();
    const observer = new ResizeObserver(redraw);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    /** React attaches `wheel` passively, so it cannot stop the page scrolling. */
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { view, onView } = latest.current;
      const anchor = localPoint(canvas, event.clientX, event.clientY);
      const factor = event.deltaY < 0 ? WHEEL_ZOOM_STEP : 1 / WHEEL_ZOOM_STEP;
      onView(zoomAbout(view, view.zoom * factor, anchor));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const sheetPoint = (event: ReactPointerEvent): Point => {
    const local = localPoint(event.currentTarget as HTMLElement, event.clientX, event.clientY);
    const { view } = latest.current;
    return {
      x: Math.floor((local.x - view.x) / view.zoom),
      y: Math.floor((local.y - view.y) / view.zoom),
    };
  };

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    if (!a || !b) return;
    pinch.current = {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      view: latest.current.view,
    };
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const local = localPoint(event.currentTarget, event.clientX, event.clientY);
    pointers.current.set(event.pointerId, local);

    const panButton = event.button === 1 || event.button === 2;
    if (panButton) {
      panFrom.current = { start: local, view: latest.current.view };
      return;
    }
    if (pointers.current.size === 2) {
      if (stroking.current) latest.current.handlers.cancel();
      stroking.current = false;
      startPinch();
      return;
    }
    if (pointers.current.size > 2) return;
    stroking.current = latest.current.handlers.begin(sheetPoint(event));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const local = localPoint(event.currentTarget, event.clientX, event.clientY);
    pointers.current.set(event.pointerId, local);

    if (panFrom.current) {
      const { start, view } = panFrom.current;
      latest.current.onView({
        ...view,
        x: view.x + local.x - start.x,
        y: view.y + local.y - start.y,
      });
      return;
    }
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()] as [Point, Point];
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const { distance, view } = pinch.current;
      const zoomed = zoomAbout(
        view,
        (view.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / distance,
        pinch.current.mid,
      );
      latest.current.onView({
        ...zoomed,
        x: zoomed.x + mid.x - pinch.current.mid.x,
        y: zoomed.y + mid.y - pinch.current.mid.y,
      });
      return;
    }
    if (stroking.current) latest.current.handlers.move(sheetPoint(event));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.delete(event.pointerId);
    if (panFrom.current) {
      panFrom.current = null;
      return;
    }
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      return;
    }
    if (stroking.current) latest.current.handlers.end(sheetPoint(event));
    stroking.current = false;
  };

  return (
    <canvas
      ref={canvasRef}
      className="block h-full w-full touch-none select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onContextMenu={(event) => event.preventDefault()}
    />
  );
}

function localPoint(element: HTMLElement, clientX: number, clientY: number): Point {
  const box = element.getBoundingClientRect();
  return { x: clientX - box.left, y: clientY - box.top };
}

function draw(canvas: HTMLCanvasElement, props: Props): void {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = BACKDROP;
  ctx.fillRect(0, 0, width, height);

  const { view, sheetSize, source, focus } = props;
  const sheet = { x: 0, y: 0, w: sheetSize.width, h: sheetSize.height };
  const screen = (rect: PixelRect) => ({
    x: view.x + rect.x * view.zoom,
    y: view.y + rect.y * view.zoom,
    w: rect.w * view.zoom,
    h: rect.h * view.zoom,
  });

  drawChecker(ctx, screen(sheet));
  if (source && focus && props.onion) {
    const to = screen(focus);
    const from = props.onion;
    ctx.globalAlpha = ONION_ALPHA;
    ctx.drawImage(source, from.x, from.y, from.w, from.h, to.x, to.y, to.w, to.h);
    ctx.globalAlpha = 1;
  }
  if (source) {
    const to = screen(sheet);
    ctx.drawImage(source, to.x, to.y, to.w, to.h);
  }
  if (source && props.ghost) {
    const { rect, offset } = props.ghost;
    const to = screen({ ...rect, x: rect.x + offset.x, y: rect.y + offset.y });
    ctx.globalAlpha = GHOST_ALPHA;
    ctx.drawImage(source, rect.x, rect.y, rect.w, rect.h, to.x, to.y, to.w, to.h);
    ctx.globalAlpha = 1;
  }

  drawGrid(ctx, view, focus ?? sheet);
  if (focus) shadeOutside(ctx, screen(focus), width, height);
  drawMirrorAxes(ctx, screen(focus ?? sheet), props.mirror);
  if (props.selection) {
    const shown = props.ghost
      ? {
          ...props.selection,
          x: props.selection.x + props.ghost.offset.x,
          y: props.selection.y + props.ghost.offset.y,
        }
      : props.selection;
    drawSelection(ctx, screen(shown));
  }
}

function drawChecker(ctx: CanvasRenderingContext2D, rect: PixelRect): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.fillStyle = CHECKER_LIGHT;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  ctx.fillStyle = CHECKER_DARK;
  const startX = Math.max(rect.x, 0);
  const startY = Math.max(rect.y, 0);
  const endX = Math.min(rect.x + rect.w, ctx.canvas.clientWidth);
  const endY = Math.min(rect.y + rect.h, ctx.canvas.clientHeight);
  const firstX = rect.x + Math.floor((startX - rect.x) / CHECKER_PX) * CHECKER_PX;
  const firstY = rect.y + Math.floor((startY - rect.y) / CHECKER_PX) * CHECKER_PX;
  for (let y = firstY; y < endY; y += CHECKER_PX) {
    for (let x = firstX; x < endX; x += CHECKER_PX) {
      const odd =
        (Math.round((x - rect.x) / CHECKER_PX) + Math.round((y - rect.y) / CHECKER_PX)) % 2;
      if (odd) ctx.fillRect(x, y, CHECKER_PX, CHECKER_PX);
    }
  }
  ctx.restore();
}

function drawGrid(ctx: CanvasRenderingContext2D, view: View, within: PixelRect): void {
  if (view.zoom < CELL_GRID_MIN_ZOOM) return;
  const left = view.x + within.x * view.zoom;
  const top = view.y + within.y * view.zoom;
  const right = left + within.w * view.zoom;
  const bottom = top + within.h * view.zoom;
  const fine = view.zoom >= PIXEL_GRID_MIN_ZOOM;
  ctx.lineWidth = 1;
  for (let x = within.x; x <= within.x + within.w; x++) {
    const cell = x % CELL_SIZE === 0;
    if (!cell && !fine) continue;
    ctx.strokeStyle = cell ? CELL_LINE : PIXEL_LINE;
    const sx = Math.round(view.x + x * view.zoom) + 0.5;
    ctx.beginPath();
    ctx.moveTo(sx, top);
    ctx.lineTo(sx, bottom);
    ctx.stroke();
  }
  for (let y = within.y; y <= within.y + within.h; y++) {
    const cell = y % CELL_SIZE === 0;
    if (!cell && !fine) continue;
    ctx.strokeStyle = cell ? CELL_LINE : PIXEL_LINE;
    const sy = Math.round(view.y + y * view.zoom) + 0.5;
    ctx.beginPath();
    ctx.moveTo(left, sy);
    ctx.lineTo(right, sy);
    ctx.stroke();
  }
}

function shadeOutside(
  ctx: CanvasRenderingContext2D,
  focus: PixelRect,
  width: number,
  height: number,
) {
  ctx.fillStyle = OUTSIDE_FOCUS_SHADE;
  ctx.fillRect(0, 0, width, focus.y);
  ctx.fillRect(0, focus.y + focus.h, width, height - focus.y - focus.h);
  ctx.fillRect(0, focus.y, focus.x, focus.h);
  ctx.fillRect(focus.x + focus.w, focus.y, width - focus.x - focus.w, focus.h);
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.strokeRect(focus.x - 0.5, focus.y - 0.5, focus.w + 1, focus.h + 1);
}

function drawMirrorAxes(ctx: CanvasRenderingContext2D, within: PixelRect, mirror: Mirror) {
  ctx.strokeStyle = MIRROR_LINE;
  ctx.lineWidth = MIRROR_LINE_PX;
  if (mirror.x) {
    const x = within.x + within.w / 2;
    ctx.beginPath();
    ctx.moveTo(x, within.y);
    ctx.lineTo(x, within.y + within.h);
    ctx.stroke();
  }
  if (mirror.y) {
    const y = within.y + within.h / 2;
    ctx.beginPath();
    ctx.moveTo(within.x, y);
    ctx.lineTo(within.x + within.w, y);
    ctx.stroke();
  }
  ctx.lineWidth = 1;
}

function drawSelection(ctx: CanvasRenderingContext2D, rect: PixelRect) {
  ctx.setLineDash([SELECTION_DASH_PX, SELECTION_DASH_PX]);
  ctx.strokeStyle = "#ffffff";
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  ctx.lineDashOffset = SELECTION_DASH_PX;
  ctx.strokeStyle = "#000000";
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}
