import { describe, expect, it } from "vitest";
import tiles from "../../../data/tiles.json";
import type { Octant } from "../../lib/types";
import bodies from "./bodies.json";
import { turnedTowards } from "./bodyPoses";
import { type BodyModels, NUMBERS_PER_PART } from "./format";

const MODELS = Object.entries(bodies as unknown as BodyModels);

describe("the baked bodies", () => {
  it.each(MODELS)("%s belongs to a tile and places every part in every pose", (id, model) => {
    expect(tiles.some((tile) => tile.id === id)).toBe(true);
    for (const pose of model.poses) {
      expect(pose).toHaveLength(model.parts.length * NUMBERS_PER_PART);
    }
    for (const loop of [model.standing, model.moving]) {
      expect(loop.length).toBeGreaterThan(0);
      expect(loop.every((pose) => pose in model.poses)).toBe(true);
    }
  });
});

describe("turnedTowards", () => {
  const headingsPassed = (from: Octant, to: Octant) => {
    const passed: Octant[] = [];
    for (let at = from; at !== to && passed.length < 8;) {
      at = turnedTowards(at, to);
      passed.push(at);
    }
    return passed;
  };

  it.each<[Octant, Octant, Octant[]]>([
    ["n", "e", ["ne", "e"]],
    ["n", "w", ["nw", "w"]],
    ["nw", "ne", ["n", "ne"]],
    ["s", "s", []],
  ])("turns from %s to %s the short way", (from, to, passed) => {
    expect(headingsPassed(from, to)).toEqual(passed);
  });
});
