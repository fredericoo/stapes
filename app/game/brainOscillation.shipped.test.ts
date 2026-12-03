import { describe, expect, it } from "vitest";
import { resolveBrain } from "../lib/brain";
import known from "./brainOscillation.known.json";
import { brainOscillations, describeOscillation } from "./brainOscillation";
import { shippedTiles } from "./testShippedTiles";

/**
 * Every loop a shipped brain can be driven round, keyed by tile and path. The
 * known file lists the loops that were already shipped when the check was
 * written; a brain may lose one, and must not gain one.
 */
function shippedLoops(): Map<string, string> {
  const loops = new Map<string, string>();
  for (const tile of shippedTiles()) {
    const brain = resolveBrain(tile);
    if (!brain) continue;
    for (const found of brainOscillations(brain)) {
      const path = [...found.steps.map((step) => step.from), found.steps[0]!.from].join(" → ");
      loops.set(`${tile.id}: ${found.kind}: ${path}`, `${tile.id}: ${describeOscillation(found)}`);
    }
  }
  return loops;
}

describe("the brains we ship", () => {
  const loops = shippedLoops();
  const listed = new Set<string>(known);

  it("add no loop a creature can be driven round", () => {
    const added = [...loops].filter(([key]) => !listed.has(key)).map(([, why]) => why);
    expect(added).toEqual([]);
  });

  it("are listed as known only for loops they still have", () => {
    const gone = [...listed].filter((key) => !loops.has(key));
    expect(gone).toEqual([]);
  });
});
