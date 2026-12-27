import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { flat, IRON, STONE, WOOD, WOOD_DARK } from "./materials";

const CANVAS: Material = [27, 19, 18];
const CANVAS_END: Material = [19, 18, 13];

/** Its ridge runs north to south and its door is at the south end. */
function tentFacingSouth(m: PropModel) {
  const [half, back, front, ridge] = [6.6, -6.8, 6.2, 9.5];
  const end = (y: number): Vec3[] => [
    [-half, y, 0],
    [half, y, 0],
    [0, y, ridge],
  ];
  m.sheet(end(back), CANVAS_END)
    .sheet(end(front), CANVAS_END)
    .sheet(
      [
        [-half, back, 0],
        [-half, front + 0.8, 0],
        [0, front + 0.8, ridge],
        [0, back, ridge],
      ],
      CANVAS,
    )
    .sheet(
      [
        [half, back, 0],
        [half, front + 0.8, 0],
        [0, front + 0.8, ridge],
        [0, back, ridge],
      ],
      CANVAS,
    )
    .sheet(
      [
        [-2.6, front + 0.2, 0],
        [2.6, front + 0.2, 0],
        [0, front + 0.2, ridge - 2],
      ],
      flat(0),
      { bare: true },
    )
    .rod(
      [
        [0, front + 1, ridge],
        [0, back - 0.4, ridge],
      ],
      0.4,
      WOOD_DARK,
    );
}

const bedroll = new PropModel()
  .box([-3, -7, 0], [3, 7, 0.8], [22, 8, 4])
  .cone([-2.4, -5.6, 1.1], 0.9, [2.4, -5.6, 1.1], 0.9, [25, 22, 8])
  .box([-3, -1.4, 0.4], [3, 7, 1.7], [9, 9, 3])
  .box([-3, -3, 0.4], [3, -1.4, 2], [10, 10, 9]);

const HIDE: readonly (readonly [number, number])[] = [
  [-2.2, 6.8],
  [0, 6.2],
  [2.2, 6.8],
  [1.7, 4.8],
  [2.2, 2.6],
  [0, 3.2],
  [-2.2, 2.6],
  [-1.7, 4.8],
];

function tanningRack(): PropModel {
  const model = new PropModel();
  for (const x of [-3.2, 3.2])
    model.rod(
      [
        [x, 0, 0],
        [x, 0, 8],
      ],
      0.6,
      WOOD_DARK,
    );
  for (const z of [1.8, 7.4])
    model.rod(
      [
        [-3.6, 0, z],
        [3.6, 0, z],
      ],
      0.5,
      WOOD,
    );
  HIDE.forEach(([x, z], i) => {
    const [nx, nz] = HIDE[(i + 1) % HIDE.length]!;
    model.sheet(
      [
        [0, 0.3, 4.8],
        [x, 0.3, z],
        [nx, 0.3, nz],
      ],
      [19, 19, 18],
      { bare: true },
    );
  });
  return model;
}

/** Tongues of fire that rise and fall in turn, hotter towards the middle. */
export function burn(
  model: PropModel,
  {
    at: [east, south] = [0, 0],
    up = 0,
    size = 1,
    spread = 1.9,
  }: { at?: [number, number]; up?: number; size?: number; spread?: number } = {},
): PropModel {
  return model.animate(4, 140, (m, pose) => {
    const wave = (i: number) => 1 + 0.28 * Math.sin((Math.PI / 2) * (pose + i * 1.7));
    const tongue = (x: number, y: number, r: number, tall: number, index: number, i: number) => {
      const top = up + tall * size * wave(i);
      const [cx, cy] = [east + x * size, south + y * size];
      const wide = r * 1.15 * size;
      const waist = up + 1.2 * size;
      m.cone([cx, cy, up], r * size, [cx, cy, waist], wide, flat(index), { bare: true });
      m.cone([cx, cy, waist], wide, [cx + 0.4 * Math.sin(pose + i), cy, top], 0, flat(index), {
        bare: true,
      });
    };
    tongue(-spread, 0.2, 1.2, 3.6, 10, 0);
    tongue(spread, -0.2, 1.2, 4, 10, 1);
    tongue(0, -spread, 1.4, 5, 12, 2);
    tongue(0, spread * 0.6, 1.5, 4.6, 12, 3);
    tongue(0.2, 0.2, 1.7, 6.4, 17, 4);
    tongue(0.9, 1.2, 1, 3.8, 19, 5);
    tongue(0.6, 1.9, 0.6, 2.4, 28, 6);
  });
}

const flame = () => burn(new PropModel(), { size: 1.35, spread: 1.6 });

function campfire(): PropModel {
  const model = new PropModel();
  for (let i = 0; i < 8; i++) {
    const angle = (Math.PI * 2 * i) / 8;
    model.ball([3.2 * Math.cos(angle), 3.2 * Math.sin(angle), 0.5], [0.9, 0.9, 0.7], STONE);
  }
  model
    .rod(
      [
        [-2.4, -1.4, 0.6],
        [2.4, 1.4, 0.9],
      ],
      0.7,
      WOOD_DARK,
    )
    .rod(
      [
        [-2, 1.8, 0.6],
        [2, -1.8, 1.1],
      ],
      0.7,
      WOOD_DARK,
    );
  return burn(model, { up: 0.8, size: 0.85, spread: 1.3 });
}

function cauldron(): PropModel {
  const model = new PropModel();
  for (const [x, y] of [
    [-1.8, 1.4],
    [1.8, 1.4],
    [0, -2],
  ] as const) {
    model.rod(
      [
        [x, y, 0],
        [x * 0.8, y * 0.8, 1.4],
      ],
      0.5,
      IRON,
    );
  }
  model
    .lathe(
      [0, 0],
      [
        [0.8, 1.8],
        [1.8, 3],
        [3.4, 3.4],
        [4.6, 2.9],
      ],
      IRON,
    )
    .cone([0, 0, 4.6], 3.4, [0, 0, 5.2], 3.4, [25, 22, 8])
    .cone([0, 0, 5.2], 2.6, [0, 0, 5.3], 2.6, [11, 11, 3], { bare: true });
  const bubbles = [
    [-1, 0.4],
    [1, -0.6],
    [0.2, 1.2],
  ] as const;
  return model.animate(4, 260, (m, pose) =>
    bubbles.forEach(([x, y], i) => {
      const swell = [0.35, 0.6, 0.85, 0.05][(pose + i) % 4]!;
      m.ball([x, y, 5.3], swell, [19, 18, 13], { bare: true });
    }),
  );
}

export const CAMP: Record<string, PropModel> = {
  tent: new PropModel().group({ turn: -90 }, tentFacingSouth),
  "tent-2": new PropModel().group({}, tentFacingSouth),
  bedroll,
  "tanning-rack": tanningRack(),
  flame: flame(),
  "arcane-flame": flame(),
  campfire: campfire(),
  cauldron: cauldron(),
  "armed-trap": trap(true),
};

/** Two toothed jaws round a plate, open when it is set. */
export function trap(set: boolean): PropModel {
  const model = new PropModel();
  const teeth = 10;
  const jaw = (m: PropModel, side: number) => {
    const at = (i: number): Vec3 => {
      const angle = (Math.PI * i) / (teeth / 2);
      return [3 * Math.cos(angle), 3 * side * Math.sin(angle), 0];
    };
    m.rod(
      Array.from({ length: teeth / 2 + 1 }, (_, i) => at(i)),
      0.45,
      [27, 25, 22],
    );
    for (let i = 1; i < teeth / 2; i++) {
      const [x, y] = at(i);
      m.cone([x, y, 0], 0.5, [x * 0.9, y * 0.9, 1.6], 0, flat(28), { bare: true });
    }
  };
  if (set) {
    model
      .group({ at: [0, 0, 0.5] }, (m) => jaw(m, 1))
      .group({ at: [0, 0, 0.5] }, (m) => jaw(m, -1));
    return model.cone([0, 0, 0], 1.2, [0, 0, 0.6], 1.2, [13, 13, 11]);
  }
  return model
    .group({ at: [0, 0.4, 0.6], tip: -70 }, (m) => jaw(m, 1))
    .group({ at: [0, -0.4, 0.6], tip: 70 }, (m) => jaw(m, -1))
    .box([-3.4, -0.9, 0], [3.4, 0.9, 0.8], IRON);
}
