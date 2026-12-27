import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { BONE, DARK, LINE, STONE } from "./materials";

const OBSIDIAN: Material = [7, 5, 0, 27];
const CRYSTAL: Material = [29, 30, 31, 28];
const TOMB: Material = [25, 22, 7];
const BASALT: Material = [22, 4, 0];

type Shard = { at: [number, number]; r: number; tall: number; lean?: [number, number] };

/** Points of stone out of the ground, each widest a little way up. */
function shards(list: readonly Shard[], material: Material, gloss?: number): PropModel {
  const model = new PropModel({ gloss });
  for (const { at, r, tall, lean = [0, 0] } of list) {
    const [x, y] = at;
    const waist: Vec3 = [x + lean[0] * 0.25, y + lean[1] * 0.25, tall * 0.3];
    model
      .cone([x, y, 0], r * 0.85, waist, r, material)
      .cone(waist, r, [x + lean[0], y + lean[1], tall], r * 0.12, material);
  }
  return model;
}

const TOMB_HALF: readonly [number, number] = [3.7, 7.7];

function sarcophagus(open: boolean): PropModel {
  const [w, d] = TOMB_HALF;
  const model = new PropModel().box([-w, -d, 0], [w, d, 0.8], TOMB);
  if (!open) {
    return model
      .box([-w + 0.4, -d + 0.4, 0.8], [w - 0.4, d - 0.4, 3], TOMB)
      .box([-w, -d, 3], [w, d, 4.2], TOMB)
      .box([-0.8, -5, 4.2], [0.8, 5.4, 4.3], [8, 8, 8], { bare: true })
      .box([-2.4, -3, 4.2], [2.4, -1.6, 4.3], [8, 8, 8], { bare: true });
  }
  for (const side of [-1, 1]) {
    model
      .box([side * (w - 0.2), -d + 0.2, 0.8], [side * (w - 1.2), d - 0.2, 4], TOMB)
      .box([-w + 0.2, side * (d - 0.2), 0.8], [w - 0.2, side * (d - 1.2), 4], TOMB);
  }
  model.box([-w + 1, -d + 1, 0.8], [w - 1, d - 1, 1.6], DARK, { bare: true });
  return model.group({ at: [0, 0, 1.7] }, skeleton);
}

/** Somebody long dead, on their back with their head to the north. */
function skeleton(m: PropModel) {
  m.ball([0, -4.8, 0.8], [1.2, 1.3, 1], BONE)
    .pixel([-0.5, -4.4, 1.9], 0)
    .pixel([0.6, -4.8, 1.9], 0)
    .rod(
      [
        [0, -3.4, 0.5],
        [0, 1, 0.5],
      ],
      0.4,
      BONE,
    );
  for (const y of [-2.6, -1.5, -0.4])
    m.rod(
      [
        [-1.5, y + 0.4, 0.4],
        [0, y, 0.9],
        [1.5, y + 0.4, 0.4],
      ],
      0.35,
      BONE,
    );
  m.rod(
    [
      [-1, 1.2, 0.5],
      [1, 1.2, 0.5],
    ],
    0.6,
    BONE,
  );
  for (const side of [-1, 1]) {
    m.rod(
      [
        [side * 0.9, 1.4, 0.5],
        [side * 1.2, 3.6, 0.7],
        [side * 0.9, 5.6, 0.4],
      ],
      0.4,
      BONE,
    );
    m.rod(
      [
        [side * 1.6, -2.8, 0.5],
        [side * 2.2, -0.8, 0.5],
        [side * 1.6, 0.8, 0.5],
      ],
      0.35,
      BONE,
    );
  }
}

/** Lying across the screen, with gaps between the ribs wide enough to show at one pixel each. */
const remains = new PropModel().group({ turn: 45 }, (m) => {
  m.group({ at: [0, -5.4, 0], turn: -90 }, (head) => skull(head, 1.25));
  m.rod(
    [
      [0, -3, 0.6],
      [0, 1.8, 0.6],
    ],
    0.4,
    BONE,
  );
  for (const [y, wide] of [
    [-1.9, 2.6],
    [-0.5, 2.4],
    [0.9, 1.8],
  ] as const) {
    m.rod(
      [
        [-wide, y, 0.2],
        [-wide * 0.6, y, 1.6],
        [0, y, 1.9],
        [wide * 0.6, y, 1.6],
        [wide, y, 0.2],
      ],
      0.3,
      BONE,
    );
  }
  m.ball([0, 2.6, 0.6], [1.7, 0.8, 0.8], BONE);
  for (const side of [-1, 1]) {
    m.rod(
      [
        [side * 1.2, 2.8, 0.5],
        [side * 2, 4.6, 0.9],
        [side * 1.4, 6.6, 0.4],
      ],
      0.4,
      BONE,
    );
  }
});

/** A skull on the ground, looking south. */
export function skull(m: PropModel, size: number, material: Material = BONE) {
  m.ball([0, -0.4 * size, 1.5 * size], [1.6 * size, 1.7 * size, 1.4 * size], material).box(
    [-0.9 * size, 0.4 * size, 0],
    [0.9 * size, 1.5 * size, 0.9 * size],
    material,
  );
  for (const side of [-1, 1]) {
    m.box(
      [side * 0.35 * size, 0.6 * size, 2 * size],
      [side * 1.05 * size, 1.8 * size, 2.7 * size],
      LINE,
      { bare: true },
    );
  }
}

/** A shaft with a knuckle at each end. */
export function longBone(m: PropModel, from: Vec3, to: Vec3, r: number) {
  m.rod([from, to], r, BONE);
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const reach = Math.hypot(dx, dy) || 1;
  const [sx, sy] = [(-dy / reach) * r * 1.3, (dx / reach) * r * 1.3];
  for (const [x, y, z] of [from, to]) {
    m.ball([x + sx, y + sy, z], r * 1.5, BONE).ball([x - sx, y - sy, z], r * 1.5, BONE);
  }
}

const bones: PropModel[] = [
  new PropModel().group({ turn: -25 }, (m) => {
    skull(m, 1);
    for (const side of [-1, 1]) {
      m.rod(
        [
          [side * 1.2, -0.8, 1.8],
          [side * 2.8, -0.8, 2.2],
          [side * 3.4, -0.4, 3.6],
        ],
        [0.6, 0.5, 0.25],
        BONE,
      );
    }
  }),
  new PropModel().group({ turn: 15 }, (m) => {
    m.rod(
      [
        [-3.2, 0, 0.5],
        [3.2, 0, 0.5],
      ],
      0.5,
      BONE,
    );
    for (const x of [-2.4, -0.8, 0.8, 2.4]) {
      m.rod(
        [
          [x, 0, 0.6],
          [x, 1.8, 2],
          [x, 2.6, 0.4],
        ],
        0.4,
        BONE,
      );
      m.rod(
        [
          [x, 0, 0.6],
          [x, -1.6, 1.4],
        ],
        0.4,
        BONE,
      );
    }
  }),
  new PropModel().group({}, (m) => longBone(m, [-2, -1.6, 0.6], [2, 1.6, 0.6], 0.55)),
  new PropModel().group({ turn: 30 }, (m) => skull(m, 1.25)),
];

type Rock = { at: Vec3; radii: Vec3 };

function rocks(list: readonly Rock[], material: Material): PropModel {
  const model = new PropModel();
  for (const { at, radii } of list) model.ball(at, radii, material);
  return model;
}

const rubble: PropModel[] = [
  rocks(
    [
      { at: [-1.2, -1, 1], radii: [2, 1.7, 1.4] },
      { at: [1.7, 0.6, 0.8], radii: [1.5, 1.5, 1.1] },
      { at: [-1.2, 2, 0.6], radii: [1.2, 1, 0.8] },
    ],
    STONE,
  ).box([-2, -1.6, 2], [-0.4, -0.4, 2.5], [16, 15, 6], { bare: true }),
  rocks(
    [
      { at: [0.6, -0.8, 1.1], radii: [2.1, 1.9, 1.5] },
      { at: [-1.7, 1.4, 0.7], radii: [1.3, 1.2, 1] },
    ],
    STONE,
  ).box([0.4, -1.4, 2.3], [1.8, -0.2, 2.7], [16, 15, 6], { bare: true }),
];

export const STONEWORK: Record<string, PropModel> = {
  "sarcophagus-closed": sarcophagus(false),
  "sarcophagus-open": sarcophagus(true),
  "human-skeleton": remains,
  ...Object.fromEntries(bones.map((model, i) => [`bleached-bones#${i}`, model])),
  ...Object.fromEntries(rubble.map((model, i) => [`rubble#${i}`, model])),
  "obsidian-vein-1": shards(
    [
      { at: [0, -0.6], r: 1.9, tall: 9, lean: [-1, -0.6] },
      { at: [2, 0.8], r: 1.4, tall: 6, lean: [1.2, 0.4] },
      { at: [-1.8, 1.4], r: 1.3, tall: 5, lean: [-1.2, 0.8] },
      { at: [0.4, 2.2], r: 1, tall: 3.4, lean: [0.2, 0.9] },
    ],
    OBSIDIAN,
    0.93,
  ),
  "obsidian-vein-2": shards(
    [
      { at: [-0.6, -0.4], r: 1.8, tall: 5.6, lean: [-0.8, -0.4] },
      { at: [1.7, 0.8], r: 1.4, tall: 4, lean: [1, 0.4] },
      { at: [-1, 2], r: 1.1, tall: 2.8, lean: [-0.4, 0.8] },
    ],
    OBSIDIAN,
    0.93,
  ),
  obsidian: new PropModel()
    .box([-3.6, -3.6, 0], [3.6, 3.6, 3], BASALT)
    .box([-3, -3.2, 3], [2.4, 2.6, 4], BASALT),
  "arcane-crystal-1": shards(
    [
      { at: [0, -0.4], r: 2.4, tall: 9, lean: [0, 0] },
      { at: [2.2, 0.8], r: 1.4, tall: 5.6, lean: [1.2, 0.2] },
      { at: [-2, 1.2], r: 1.3, tall: 4.6, lean: [-1, 0.6] },
    ],
    CRYSTAL,
  ),
  "arcane-crystal-2": shards(
    [
      { at: [-1, -0.8], r: 1.9, tall: 11, lean: [-0.6, 0] },
      { at: [1.9, 0.2], r: 1.5, tall: 7.4, lean: [1, 0] },
      { at: [-1.8, 2], r: 1.1, tall: 4, lean: [-0.8, 0.8] },
      { at: [1, 2.2], r: 1, tall: 3.4, lean: [0.4, 0.8] },
    ],
    CRYSTAL,
  ),
  "arcane-crystal-3": shards(
    [
      { at: [-0.4, -0.4], r: 1.6, tall: 6, lean: [-0.4, 0] },
      { at: [1.6, 0.8], r: 1.2, tall: 3.8, lean: [0.8, 0.2] },
      { at: [-1.6, 1.6], r: 1, tall: 2.8, lean: [-0.6, 0.6] },
    ],
    CRYSTAL,
  ),
};
