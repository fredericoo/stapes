type ArtView = { camera: { x: number; y: number }; zoom: number };

export type ArtWindow = {
  x: number;
  y: number;
  w: number;
  h: number;
  shown: { x: number; y: number; w: number; h: number };
};

/**
 * The whole art pixels a view covers, so the world can be drawn once per art
 * pixel and enlarged. `shown` is the view inside them, moved to a canvas pixel
 * so every art pixel is enlarged alike. Null when art pixels are not enlarged
 * by a whole number, as in the editor zoomed out.
 */
export function artWindow(view: ArtView, canvasW: number, canvasH: number): ArtWindow | null {
  const { camera, zoom } = view;
  if (!Number.isInteger(zoom) || zoom < 1) return null;
  const left = Math.round(camera.x * zoom) / zoom;
  const top = Math.round(camera.y * zoom) / zoom;
  const x = Math.floor(left);
  const y = Math.floor(top);
  const shown = { x: left - x, y: top - y, w: canvasW / zoom, h: canvasH / zoom };
  return { x, y, w: Math.ceil(shown.w) + 1, h: Math.ceil(shown.h) + 1, shown };
}
