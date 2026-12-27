import { describe, expect, it } from "vitest";
import { baseCellWorldOrigin, LEVEL_PX } from "./geometry";
import { cellsOnScreen, raisedOnScreen, screenToWorld, worldToScreen } from "./projection";
import { VIEW_CELLS, VIEW_REACH_CELLS } from "./view";
import { CELL_SIZE } from "./types";

const VIEW_PX = VIEW_CELLS * CELL_SIZE;

function drawnAt(x: number, y: number, z: number) {
  const origin = baseCellWorldOrigin(x, y, z, 0);
  return worldToScreen("isometric", origin.x, origin.y);
}

describe("the isometric projection", () => {
  it("draws a cell as a diamond twice as wide as it is tall", () => {
    expect(drawnAt(1, 0, 0)).toEqual({ x: 8, y: 4 });
    expect(drawnAt(0, 1, 0)).toEqual({ x: -8, y: 4 });
  });

  it("draws a level straight up", () => {
    const { x, y } = drawnAt(0, 0, 1);
    expect(x).toBeCloseTo(0);
    expect(y).toBe(-LEVEL_PX.isometric);
  });

  it("finds the world point it drew", () => {
    const at = worldToScreen("isometric", 37, -12);
    expect(screenToWorld("isometric", at.x, at.y)).toEqual({ x: 37, y: -12 });
  });

  it("raises a point straight up the screen", () => {
    const from = { x: 20, y: 30 };
    const to = raisedOnScreen("isometric", from, 5);
    const before = worldToScreen("isometric", from.x, from.y);
    expect(worldToScreen("isometric", to.x, to.y)).toEqual({ x: before.x, y: before.y - 5 });
  });

  it("shows no cell past the reach the server sends for", () => {
    const seen = cellsOnScreen("isometric", {
      x: -VIEW_PX / 2,
      y: -VIEW_PX / 2,
      w: VIEW_PX,
      h: VIEW_PX,
    });
    const furthest = Math.max(-seen.x0, -seen.y0, seen.x1, seen.y1);
    expect(furthest).toBeLessThanOrEqual(VIEW_REACH_CELLS);
  });
});
