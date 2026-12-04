import { useEffect, useRef, useState } from "react";
import { atlas, surfaceUrl } from "virtual:atlas";
import type { MapPlace } from "../../editor/compose/components/place";

export type MapMark = { x: number; y: number; kind: "dot" | "cross"; title?: string };

type View = { cx: number; cy: number; scale: number };

const MIN_SCALE = 0.5;
const MAX_SCALE = 16;
const MARK_COLOUR = { dot: "#f6f7f1", cross: "#e5482d" };
const INK = "#0b1716";
const NO_MARKS: readonly MapMark[] = [];
const LABEL_FONT_PX = { town: 20, landmark: 10, region: 20, water: 10 };

type Surface = { image: HTMLImageElement; sea: string };

let surface: Promise<Surface> | null = null;
/** The open sea past the island's edge is filled with the colour of its corner cell, so the map has no seam where the picture ends. */
function loadSurface(): Promise<Surface> {
  surface ??= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const probe = document.createElement("canvas").getContext("2d");
      probe?.drawImage(image, 0, 0);
      const [r, g, b] = probe?.getImageData(0, 0, 1, 1).data ?? [38, 72, 92];
      resolve({ image, sea: `rgb(${r} ${g} ${b})` });
    };
    image.onerror = reject;
    image.src = surfaceUrl;
  });
  return surface;
}

/** The view that shows every mark with a margin, or the whole island when there are none. */
function fitted(marks: readonly MapMark[], width: number, height: number, maxScale: number): View {
  if (marks.length === 0) {
    const scale = Math.min(width / atlas.width, height / atlas.height);
    return { cx: atlas.width / 2, cy: atlas.height / 2, scale };
  }
  const xs = marks.map((mark) => mark.x);
  const ys = marks.map((mark) => mark.y);
  const minX = Math.min(...xs) - 24;
  const maxX = Math.max(...xs) + 24;
  const minY = Math.min(...ys) - 24;
  const maxY = Math.max(...ys) + 24;
  const scale = Math.min(maxScale, width / (maxX - minX), height / (maxY - minY));
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, scale };
}

/** A whole number of screen pixels per cell above 1, so every cell is the same size and the art stays square. */
function snapped(scale: number): number {
  return scale >= 1 ? Math.round(scale) : scale;
}

function drawLabel(ctx: CanvasRenderingContext2D, place: MapPlace, x: number, y: number) {
  const size = LABEL_FONT_PX[place.kind];
  ctx.font = `${size}px "NF Pixels", monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = place.kind === "region" ? place.name.toUpperCase() : place.name;
  const o = size >= 20 ? 2 : 1;
  ctx.fillStyle = INK;
  for (const [dx, dy] of [
    [-o, -o],
    [0, -o],
    [o, -o],
    [-o, 0],
    [o, 0],
    [-o, o],
    [0, o],
    [o, o],
  ] as const) {
    ctx.fillText(text, Math.round(x) + dx, Math.round(y) + dy);
  }
  ctx.fillStyle =
    place.kind === "water" ? "#bfe3f0" : place.kind === "town" ? "#ffe9a8" : "#f6f7f1";
  ctx.fillText(text, Math.round(x), Math.round(y));
}

function drawMark(
  ctx: CanvasRenderingContext2D,
  mark: MapMark,
  x: number,
  y: number,
  size: number,
) {
  const r = Math.max(2, Math.round(size));
  const px = Math.round(x);
  const py = Math.round(y);
  ctx.fillStyle = INK;
  if (mark.kind === "dot") {
    ctx.fillRect(px - r - 1, py - r - 1, r * 2 + 2, r * 2 + 2);
    ctx.fillStyle = MARK_COLOUR.dot;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
    return;
  }
  for (const colour of [INK, MARK_COLOUR.cross]) {
    const w = colour === INK ? 2 : 1;
    ctx.fillStyle = colour;
    for (let i = -r - 1; i <= r + 1; i++) {
      ctx.fillRect(px + i - w / 2, py + i - w / 2, w, w);
      ctx.fillRect(px + i - w / 2, py - i - w / 2, w, w);
    }
  }
}

/**
 * The island's surface as `scripts/build-atlas.ts` drew it from the map tree,
 * with its place names and any marks. A still map fits its marks; an
 * interactive one pans by dragging and zooms by wheel, pinch or its buttons.
 */
export function IslandMap({
  marks = NO_MARKS,
  interactive = false,
  labels = true,
  maxScale = 4,
  className = "",
  label,
}: {
  marks?: readonly MapMark[];
  interactive?: boolean;
  labels?: boolean;
  maxScale?: number;
  className?: string;
  label: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View | null>(null);
  const [image, setImage] = useState<Surface | null>(null);
  const [, redraw] = useState(0);

  useEffect(() => {
    let live = true;
    void loadSurface().then((loaded) => live && setImage(loaded));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    viewRef.current = null;
    redraw((n) => n + 1);
  }, [marks]);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas || !image) return;
    const { image: picture, sea } = image;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const width = wrap.clientWidth;
      const height = wrap.clientHeight;
      const dpr = Math.max(1, Math.round(window.devicePixelRatio || 1));
      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr;
        canvas.height = height * dpr;
      }
      viewRef.current ??= fitted(marks, width, height, maxScale);
      const view = viewRef.current;
      const scale = snapped(view.scale);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, width, height);
      const left = Math.round(width / 2 - view.cx * scale);
      const top = Math.round(height / 2 - view.cy * scale);
      ctx.drawImage(picture, left, top, atlas.width * scale, atlas.height * scale);
      const at = (x: number, y: number) =>
        [left + (x + 0.5) * scale, top + (y + 0.5) * scale] as const;
      if (labels) {
        for (const place of atlas.places) {
          if (place.kind === "landmark" && scale < 1.5) continue;
          const [x, y] = at(place.x, place.y);
          drawLabel(ctx, place, x, y);
        }
      }
      for (const mark of marks) {
        const [x, y] = at(mark.x, mark.y);
        drawMark(ctx, mark, x, y, Math.min(4, Math.max(1.5, scale / 2)));
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(wrap);
    void document.fonts?.ready.then(draw);
    if (!interactive) return () => observer.disconnect();

    const zoomAt = (factor: number, sx: number, sy: number) => {
      const view = viewRef.current!;
      const width = wrap.clientWidth;
      const height = wrap.clientHeight;
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * factor));
      const wx = view.cx + (sx - width / 2) / view.scale;
      const wy = view.cy + (sy - height / 2) / view.scale;
      view.cx = wx - (sx - width / 2) / next;
      view.cy = wy - (sy - height / 2) / next;
      view.scale = next;
      draw();
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = canvas.getBoundingClientRect();
      zoomAt(event.deltaY < 0 ? 1.25 : 0.8, event.clientX - box.left, event.clientY - box.top);
    };
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const onDown = (event: PointerEvent) => {
      canvas.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    };
    const onMove = (event: PointerEvent) => {
      const last = pointers.get(event.pointerId);
      if (!last) return;
      const view = viewRef.current!;
      if (pointers.size === 1) {
        view.cx -= (event.clientX - last.x) / view.scale;
        view.cy -= (event.clientY - last.y) / view.scale;
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        draw();
        return;
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch > 0) {
        const box = canvas.getBoundingClientRect();
        zoomAt(distance / pinch, (a!.x + b!.x) / 2 - box.left, (a!.y + b!.y) / 2 - box.top);
      }
      pinch = distance;
    };
    const onUp = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      pinch = 0;
    };
    const onZoom = (event: Event) => {
      const factor = (event as CustomEvent<number>).detail;
      zoomAt(factor, wrap.clientWidth / 2, wrap.clientHeight / 2);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    wrap.addEventListener("island-zoom", onZoom);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      wrap.removeEventListener("island-zoom", onZoom);
    };
  }, [image, marks, interactive, labels, maxScale]);

  const zoom = (factor: number) => {
    wrapRef.current?.dispatchEvent(new CustomEvent("island-zoom", { detail: factor }));
  };

  return (
    <div ref={wrapRef} className={`s-map ${interactive ? "s-map--live" : ""} ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={label} />
      {interactive ? (
        <div className="s-map-zoom">
          <button type="button" onClick={() => zoom(1.5)} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoom(1 / 1.5)} aria-label="Zoom out">
            −
          </button>
        </div>
      ) : null}
    </div>
  );
}
