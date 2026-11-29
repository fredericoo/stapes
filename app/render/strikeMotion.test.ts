import { describe, expect, it } from "vitest";
import type { StrikeState } from "../game/strike";
import { CELL_SIZE } from "../lib/types";
import { strikeLean, strikeOffset, STRIKE_REACH_PX } from "./strikeMotion";

function strike(over: Partial<StrikeState> = {}): StrikeState {
  return { kind: "swing", dx: 1, dy: 0, dElev: 0, elapsedMs: 0, ...over };
}

function reach(offset: { ox: number; oy: number }): number {
  return Math.hypot(offset.ox, offset.oy);
}

describe("the shape of a lean", () => {
  it("starts and ends at home", () => {
    expect(strikeLean(0)).toBe(0);
    expect(strikeLean(1)).toBe(0);
  });

  it("reaches full stretch before halfway, then recovers", () => {
    expect(strikeLean(0.35)).toBe(1);
    expect(strikeLean(0.15)).toBeLessThan(strikeLean(0.55));
  });

  it("holds at home past its own end", () => {
    expect(strikeLean(1.4)).toBe(0);
    expect(strikeLean(-0.2)).toBe(0);
  });
});

describe("where the sprite goes", () => {
  it("moves towards the target and comes back", () => {
    const east = strikeOffset(strike(), 0.35);
    expect(east.ox).toBe(STRIKE_REACH_PX);
    expect(east.oy).toBe(0);

    expect(strikeOffset(strike(), 0)).toEqual({ ox: 0, oy: 0 });
    expect(strikeOffset(strike(), 1)).toEqual({ ox: 0, oy: 0 });
  });

  it("leans the other way for a target the other way", () => {
    expect(strikeOffset(strike({ dx: 0, dy: -1 }), 0.35)).toEqual({
      ox: 0,
      oy: -STRIKE_REACH_PX,
    });
  });

  it("travels the same distance at a corner as it does straight on", () => {
    const straight = reach(strikeOffset(strike(), 0.35));
    const corner = reach(strikeOffset(strike({ dx: 1, dy: 1 }), 0.35));

    expect(corner).toBeLessThan(CELL_SIZE);
    expect(Math.abs(corner - straight)).toBeLessThanOrEqual(1);
  });

  it("leans up-left at somebody directly overhead", () => {
    const up = strikeOffset(strike({ dx: 0, dy: 0, dElev: 1 }), 0.35);
    expect(up.ox).toBeLessThan(0);
    expect(up.oy).toBeLessThan(0);
    expect(reach(up)).toBeGreaterThan(0);
  });

  it("leans up at a foe on a box and down at one in a pit", () => {
    const onBox = strikeOffset(strike({ dx: 1, dElev: 1 }), 0.35);
    expect(onBox.ox).toBeGreaterThan(0);
    expect(onBox.oy).toBeLessThan(0);

    const inPit = strikeOffset(strike({ dx: 1, dElev: -1 }), 0.35);
    expect(inPit.ox).toBeGreaterThan(0);
    expect(inPit.oy).toBeGreaterThan(0);

    expect(Math.abs(reach(onBox) - reach(inPit))).toBeLessThanOrEqual(1);
  });

  it("lands on whole pixels", () => {
    for (let t = 0; t <= 1; t += 0.05) {
      const { ox, oy } = strikeOffset(strike({ dx: 1, dy: 1 }), t);
      expect(Number.isInteger(ox)).toBe(true);
      expect(Number.isInteger(oy)).toBe(true);
    }
  });
});

describe("a body knocked back", () => {
  const knocked = strike({ kind: "knockback", dx: 2, dy: 0 });

  it("starts where it was hit and ends in the cell it was sent to", () => {
    expect(strikeOffset(knocked, 0)).toEqual({ ox: -2 * CELL_SIZE, oy: 0 });
    expect(strikeOffset(knocked, 1)).toEqual({ ox: 0, oy: 0 });
  });

  it("only ever closes on that cell", () => {
    let last = strikeOffset(knocked, 0).ox;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const { ox } = strikeOffset(knocked, t);
      expect(ox).toBeGreaterThanOrEqual(last);
      expect(ox).toBeLessThanOrEqual(0);
      last = ox;
    }
  });
});
