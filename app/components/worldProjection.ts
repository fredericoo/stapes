import type { Projection } from "../lib/projection";

const PARAM = "view";
const STORAGE_KEY = "world-view";

export function projectionFrom(value: string | null): Projection | null {
  return value === "isometric" || value === "oblique" ? value : null;
}

/**
 * Keeps the view named in the address, as `?view=isometric`, for the next
 * pages: signing in and choosing a character both drop the query on the way to
 * the world.
 */
export function rememberProjection(search: string): void {
  const asked = projectionFrom(new URLSearchParams(search).get(PARAM));
  if (!asked) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, asked);
  } catch {
    return;
  }
}

export function storedProjection(): Projection {
  try {
    return projectionFrom(window.localStorage.getItem(STORAGE_KEY)) ?? "oblique";
  } catch {
    return "oblique";
  }
}
