import { type Material, PropModel } from "../prop-model";
import { DARK, flat, GOLD, PLANK, STEEL, WOOD, WOOD_DARK } from "./materials";

type Chest = { shell: Material; band: Material; lock: Material };

const HALF_WIDTH = 3.5;
const HALF_DEPTH = 2.6;
const RIM_UP = 2.6;

/** Its lid is a half barrel on hinges along the back. */
function chest({ shell, band, lock }: Chest, open = false): PropModel {
  const model = new PropModel().box(
    [-HALF_WIDTH, -HALF_DEPTH, 0],
    [HALF_WIDTH, HALF_DEPTH, RIM_UP],
    shell,
  );
  for (const x of [-2.6, 2.6]) {
    model.box([x - 0.5, -HALF_DEPTH - 0.1, 0], [x + 0.5, HALF_DEPTH + 0.15, RIM_UP], band, {
      bare: true,
    });
  }
  const lid = (m: PropModel) => {
    m.cone(
      [-HALF_WIDTH, HALF_DEPTH, 0],
      HALF_DEPTH,
      [HALF_WIDTH, HALF_DEPTH, 0],
      HALF_DEPTH,
      shell,
    );
    for (const x of [-2.6, 2.6]) {
      m.cone(
        [x - 0.5, HALF_DEPTH, 0],
        HALF_DEPTH + 0.15,
        [x + 0.5, HALF_DEPTH, 0],
        HALF_DEPTH + 0.15,
        band,
        { bare: true },
      );
    }
  };
  if (!open) {
    return model
      .group({ at: [0, -HALF_DEPTH, RIM_UP - 0.4] }, lid)
      .box([-0.7, HALF_DEPTH, 1.4], [0.7, HALF_DEPTH + 0.5, 3], lock, { bare: true });
  }
  return model
    .box([-2.9, -2, RIM_UP], [2.9, 2, RIM_UP + 0.1], DARK, { bare: true })
    .group({ at: [0, -HALF_DEPTH - 0.6, RIM_UP + 0.2], tip: -65 }, (m) =>
      m.box([-HALF_WIDTH, 0, 0], [HALF_WIDTH, 5, 1.2], shell),
    );
}

const GOLDEN: Chest = { shell: [19, 18, 11], band: [13, 11, 3], lock: flat(10) };

const CRATE_HALF = 3.7;
const CRATE_UP = 4;

/** Boards held by a frame along every edge. */
function crate(frame: Material, boards: Material, open = false): PropModel {
  const h = CRATE_HALF;
  const model = new PropModel().box(
    [-h + 0.4, -h + 0.4, 0],
    [h - 0.4, h - 0.4, CRATE_UP - 0.4],
    boards,
  );
  for (const [x, y] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    model.box([x * h, y * h, 0], [x * (h - 1.2), y * (h - 1.2), CRATE_UP], frame);
  }
  for (const side of [-1, 1]) {
    for (const z of [0, CRATE_UP - 0.8]) {
      model.box([-h, side * h, z], [h, side * (h - 1.2), z + 0.8], frame);
      model.box([side * h, -h, z], [side * (h - 1.2), h, z + 0.8], frame);
    }
  }
  if (open) {
    return model.box(
      [-h + 1.2, -h + 1.2, CRATE_UP - 0.4],
      [h - 1.2, h - 1.2, CRATE_UP - 0.3],
      DARK,
      { bare: true },
    );
  }
  return model.box([-h + 1.2, -0.6, CRATE_UP - 0.4], [h - 1.2, 0.6, CRATE_UP - 0.1], frame, {
    bare: true,
  });
}

const box = crate(PLANK, WOOD);

const sack = new PropModel()
  .ball([0, 0, 1.8], [2.9, 2.6, 2.1], PLANK)
  .ball([0, 0, 3.4], [1.9, 1.8, 1.6], PLANK)
  .cone([0, 0, 4.6], 0.8, [0, 0, 5], 0.8, WOOD_DARK)
  .cone([0, 0, 5], 0.8, [0.3, 0, 6.2], 1.5, PLANK);

export const STORAGE: Record<string, PropModel> = {
  "crate-chest": chest({ shell: PLANK, band: WOOD_DARK, lock: STEEL }),
  "silver-chest": chest({ shell: [27, 25, 7], band: [23, 7, 5], lock: flat(30) }),
  "quest-chest": chest(GOLDEN),
  "relic-chest": chest(GOLDEN),
  "quest-chest-claimed": chest(GOLDEN, true),
  "wooden-box": box,
  /** It passes for a crate until it bites. */
  "mimic-crate": box,
  "quest-crate": crate(GOLD, WOOD),
  "quest-crate-claimed": crate(GOLD, WOOD, true),
  sack,
};
