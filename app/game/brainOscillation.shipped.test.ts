import { expect, it } from "vitest";
import { resolveBrain } from "../lib/brain";
import { brainOscillations, describeOscillation } from "./brainOscillation";
import { shippedTiles } from "./testShippedTiles";

it("no shipped brain has a loop a creature can be driven round", () => {
  const loops = shippedTiles().flatMap((tile) => {
    const brain = resolveBrain(tile);
    return brain
      ? brainOscillations(brain).map((found) => `${tile.id}: ${describeOscillation(found)}`)
      : [];
  });
  expect(loops).toEqual([]);
});
