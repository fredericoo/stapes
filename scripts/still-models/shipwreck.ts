import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { IRON, PLANK, WOOD, WOOD_DARK } from "./materials";

const DRIFTWOOD: Material = [27, 25, 22];
const SAIL: Material = [28, 27, 25];

/** How far a broken end falls short, the same for the same plank every time. */
function broken(plank: number, salt: number): number {
  const n = Math.sin(plank * 127.1 + salt * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

type Plank = { at: [number, number]; turn: number; length: number; width: number; z?: number };

function planks(list: readonly Plank[]): PropModel {
  const model = new PropModel();
  list.forEach(({ at, turn, length, width, z = 0 }, i) =>
    model.group({ at: [at[0], at[1], z], turn }, (m) => {
      m.box([-length / 2, -width / 2, 0], [length / 2, width / 2, 0.9], i % 2 ? WOOD : PLANK);
      for (const x of [-length / 2 + 1, length / 2 - 1]) m.pixel([x, 0, 1], 3);
    }),
  );
  return model;
}

/**
 * A length of the ship's side: planks along a trough that is open to the south
 * and the sky, taller at the north, held by frames that stick out past them.
 */
function hull(): PropModel {
  const model = new PropModel();
  const radius = 6;
  const at = (angle: number, r = radius): [number, number] => [
    1 - r * Math.sin(angle),
    6.2 - r * Math.cos(angle),
  ];
  const step = 0.27;
  for (let i = -4; i <= 6; i++) {
    const angle = i * step;
    const west = -11.5 + broken(i, 1) * (i > 3 ? 5 : 2);
    const east = 11.5 - broken(i, 2) * (i > 3 ? 6 : 2.5);
    const [y0, z0] = at(angle - step / 2);
    const [y1, z1] = at(angle + step / 2);
    const [ty, tz] = [Math.sin(angle) * 0.9, Math.cos(angle) * 0.9];
    model.prism(
      [
        [west, y0, z0],
        [west, y1, z1],
        [west, y1 + ty, z1 + tz],
        [west, y0 + ty, z0 + tz],
      ],
      [east - west, 0, 0],
      i % 2 ? WOOD : PLANK,
    );
  }
  for (const [n, x] of [-9, -3.6, 1.8, 7.2].entries()) {
    const reach = 1.75 + broken(n, 5) * 0.35;
    const points: Vec3[] = [];
    for (let k = 0; k <= 7; k++) {
      const [y, z] = at(-1.1 + ((reach + 1.1) * k) / 7, radius - 1.1);
      points.push([x, y, z]);
    }
    model.rod(points, 0.75, WOOD_DARK);
  }
  return model;
}

/** The keel, the post its bow ends in, and the ribs that are left, each snapped at its own height. */
function ribs(): PropModel {
  const model = new PropModel().rod(
    [
      [-12, 0, 0.3],
      [-2, 0, 0.5],
      [6, 0, 0.7],
      [9, 0, 1.6],
      [10.4, 0, 4],
      [10.8, 0, 7],
      [10.3, 0, 9.5],
    ],
    [1.2, 1.2, 1.2, 1.1, 1, 0.9, 0.7],
    WOOD,
  );
  for (const [i, x] of [-10, -6, -2, 2, 6].entries()) {
    const half = 6.4 - Math.max(0, x) * 0.45;
    const rise = 7.5 - Math.max(0, x) * 0.3;
    for (const side of [-1, 1]) {
      const reach = 1 + broken(i, side + 5) * 1.1;
      const points: Vec3[] = [];
      for (let k = 0; k <= 5; k++) {
        const angle = (reach * k) / 5;
        points.push([x, side * half * Math.sin(angle), rise * (1 - Math.cos(angle)) + 0.4]);
      }
      model.rod(points, 0.7, WOOD_DARK);
    }
  }
  return model.box([-11, 5, 1.2], [1, 5.8, 2.6], PLANK).box([-9, 5.6, 2.8], [-3.5, 6.4, 4.2], WOOD);
}

/** The mast on its side with the yard beside it, and the torn sail over both. */
function mast(): PropModel {
  const model = new PropModel()
    .cone([-14, 3, 1.6], 1.6, [13, 3, 1.6], 1.4, WOOD)
    .cone([-14.8, 3, 1.6], 0.7, [-14, 3, 1.6], 1.2, [19, 19, 18])
    .cone([-11, -4.5, 0.8], 0.8, [11, -4.5, 0.8], 0.7, PLANK);
  for (const x of [-10, 9.5]) model.cone([x, 3, 1.6], 1.8, [x + 1, 3, 1.6], 1.8, IRON);
  const down = [-6, -4.5, -1, 1.6, 3, 4.6, 6.8];
  const up = [0.3, 2, 2, 3, 3.6, 3, 0.3];
  const west = [-7, -7.5, -6, -6.5, -4, -4.5, -2];
  const east = [6, 7, 6.5, 5, 5.5, 3, 2.5];
  const strips = 6;
  const point = (row: number, i: number): Vec3 => {
    const x = west[row]! + ((east[row]! - west[row]!) * i) / strips;
    return [x, down[row]!, up[row]! + (i % 2 ? 0.5 : -0.2)];
  };
  for (let row = 0; row + 1 < down.length; row++) {
    for (let i = 0; i < strips; i++) {
      if ((row === 1 && i === 4) || (row === 4 && i === 1)) continue;
      model.sheet(
        [point(row, i), point(row, i + 1), point(row + 1, i + 1), point(row + 1, i)],
        SAIL,
      );
    }
  }
  return model;
}

/** Two strands of a lighter and a darker colour take turns round each loop, which makes it look twisted. */
function ropeCoil(): PropModel {
  const model = new PropModel().cone([0, 0, 0], 3.4, [0, 0, 0.8], 3.4, [3, 3, 3], { bare: true });
  const strands: Material[] = [
    [19, 18, 13],
    [13, 11, 3],
  ];
  const point = (i: number, radius: number, z: number): Vec3 => {
    const angle = (Math.PI * i) / 9;
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  };
  for (const [radius, z, shift] of [
    [3.8, 0.6, 0],
    [3.7, 1.8, 1],
  ] as const) {
    for (let i = 0; i < 18; i++) {
      model.rod([point(i, radius, z), point(i + 1, radius, z)], 0.7, strands[(i + shift) % 2]!);
    }
  }
  return model;
}

const driftwood = new PropModel()
  .rod(
    [
      [-4.6, 1.8, 1],
      [-2, 1.1, 1.1],
      [0.8, -0.4, 1],
      [4, -1.4, 0.8],
    ],
    [1.2, 1.2, 1, 0.7],
    DRIFTWOOD,
  )
  .rod(
    [
      [-0.6, 0.2, 1.3],
      [-0.3, -1.6, 2.4],
      [-0.6, -2.6, 3.6],
    ],
    [0.6, 0.5, 0.4],
    DRIFTWOOD,
  )
  .rod(
    [
      [-4.4, 1.8, 1],
      [-5, 3, 0.6],
    ],
    [0.7, 0.4],
    DRIFTWOOD,
  );

export const SHIPWRECK: Record<string, PropModel> = {
  "wreck-planks#0": planks([{ at: [0, 0], turn: -20, length: 8.5, width: 2 }]),
  "wreck-planks#1": planks([
    { at: [-1, 1], turn: 29, length: 7, width: 1.8 },
    { at: [0.5, -0.5], turn: -34, length: 7.5, width: 2, z: 0.9 },
  ]),
  "wreck-planks#2": planks([
    { at: [-1.5, -1], turn: -11, length: 5, width: 1.8 },
    { at: [1.5, 2], turn: 63, length: 4.5, width: 1.6 },
  ]),
  "wreck-hull": hull(),
  "wreck-ribs": ribs(),
  "wreck-mast": mast(),
  "rope-coil": ropeCoil(),
  driftwood,
};
