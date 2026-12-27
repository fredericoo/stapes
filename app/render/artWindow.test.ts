import { describe, expect, it } from "vitest";
import { artWindow } from "./artWindow";

describe("artWindow", () => {
  it("covers every art pixel a view shows when the view starts part way through one", () => {
    const window = artWindow({ camera: { x: -10.25, y: 3.5 }, zoom: 4 }, 402, 200)!;

    expect(window.x + window.shown.x).toBe(-10.25);
    expect(window.y + window.shown.y).toBe(3.5);
    expect(window.shown.x + window.shown.w).toBeLessThanOrEqual(window.w);
    expect(window.shown.y + window.shown.h).toBeLessThanOrEqual(window.h);
    expect([window.x, window.y, window.w, window.h].every(Number.isInteger)).toBe(true);
  });

  it("moves the view to a whole canvas pixel", () => {
    const { x, shown } = artWindow({ camera: { x: 5.3, y: 0 }, zoom: 4 }, 400, 200)!;

    expect(x + shown.x).toBe(5.25);
  });

  it.each([0.5, 1.5])("refuses zoom %s, which would enlarge art pixels unevenly", (zoom) => {
    expect(artWindow({ camera: { x: 0, y: 0 }, zoom }, 400, 200)).toBeNull();
  });
});
