import type { Material, PropModel } from "../../prop-model";
import { BARE, HALF, model } from "./shared";

const STEPS = 4;

/** Facing south it climbs to the south: `climbFrom` lets a body on from the north. */
function stairs(tread: Material, edge: Material): PropModel {
  const m = model();
  const depth = (2 * HALF) / STEPS;
  for (let step = 0; step < STEPS; step++) {
    const back = -HALF + step * depth;
    m.box([-HALF, back, 0], [HALF, back + depth, step + 1], tread, BARE);
    m.box([-HALF, back, step + 0.5], [HALF, back + 0.7, step + 1.02], edge, BARE);
  }
  return m;
}

export const STAIRS: Record<string, PropModel> = {
  "stone-stairs": stairs([25, 22, 8], [27, 27, 22]),
  "wooden-stairs": stairs([18, 11, 3], [19, 18, 13]),
};
