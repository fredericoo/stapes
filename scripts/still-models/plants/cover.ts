import type { Vec3 } from "../../limb-caster";
import type { Material, PartOptions, PropModel } from "../../prop-model";
import {
  around,
  BARE,
  crown,
  flat,
  type Foliage,
  GREEN,
  model,
  perFace,
  plus,
  random,
} from "./shared";

const TWIG: Material = [13, 11, 3];
const GREY_TWIG: Material = [22, 8, 4];

type BushShape = { reach: number; height: number; seed: number; berries?: boolean };

function bush({ reach, height, seed, berries }: BushShape): PropModel {
  const m = model();
  m.rod(
    [
      [0, 0, 0],
      [0, 0, 1.4],
    ],
    1.2,
    TWIG,
  );
  crown(
    m,
    {
      centre: [0, 0, height * 0.55],
      radii: [reach * 0.72, reach * 0.72, height * 0.38],
      bundles: 15,
      bundle: reach * 0.42,
      seed,
    },
    GREEN,
  );
  if (berries) {
    for (const [angle, z] of [
      [2.4, 0.75],
      [1.5, 0.45],
      [0.75, 0.85],
      [0.1, 0.5],
      [-0.7, 0.8],
    ] as const) {
      m.ball(around(angle, reach * 1.02, height * z), 0.8, [10, 9, 9, 14], BARE);
    }
  }
  return m;
}

const FROND: Material = [20, 16, 6];
const DARK_FROND: Material = [16, 6, 5];

type FrondShape = { count: number; reach: number; peak: number; width: number; seed: number };

/** Fronds that rise from the middle, arch over and droop at the tip, each a flat leaf along a rib. */
function fronds(
  m: PropModel,
  { count, reach, peak, width, seed }: FrondShape,
  options?: PartOptions,
) {
  const rand = random(seed);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.6;
    const far = reach * (0.8 + rand() * 0.3);
    const high = peak * (0.8 + rand() * 0.4);
    const material = i % 2 === 0 ? FROND : DARK_FROND;
    const along = [
      around(angle, 0.2, 0.4),
      around(angle, far * 0.4, high * 0.85 + 0.3),
      around(angle, far * 0.75, high + 0.3),
      around(angle, far, high * 0.5 + 0.3),
    ];
    const half = [0.3, width, width * 0.8, 0.2];
    const edge = (point: number, side: number): Vec3 =>
      plus(along[point]!, around(angle + Math.PI / 2, half[point]! * side));
    for (let p = 0; p < 3; p++) {
      m.sheet([edge(p, -1), edge(p, 1), edge(p + 1, 1), edge(p + 1, -1)], material, options);
    }
  }
}

function fern(face: number, trodden: boolean): PropModel {
  const m = model();
  const shape = { count: 9, width: 0.7, seed: 300 + face * 17 };
  fronds(m, { ...shape, reach: trodden ? 5.6 : 5.2, peak: trodden ? 0.7 : 3.6 }, BARE);
  if (!trodden) fronds(m, { ...shape, count: 5, reach: 2.4, peak: 4.6 }, BARE);
  return m;
}

/** A wide shrub of long leaves that reach out over the next cells. */
function shrub(): PropModel {
  const m = model();
  fronds(m, { count: 7, reach: 6, peak: 3.4, width: 1.3, seed: 41 });
  fronds(m, { count: 6, reach: 3.8, peak: 5.8, width: 1.1, seed: 43 });
  return m;
}

const BRUSH: Foliage = [
  [16, 6, 5],
  [6, 6, 5],
  [6, 5, 0],
];

/** A few bare twigs with small clusters of leaves caught on them. */
function undergrowth(face: number): PropModel {
  const rand = random(500 + face * 23);
  const m = model();
  for (let i = 0; i < 5; i++) {
    const angle = rand() * Math.PI * 2;
    const from: Vec3 = [(rand() - 0.5) * 3, (rand() - 0.5) * 3, 0];
    const to = plus(from, around(angle, 2.6, 1.8 + rand() * 1.4));
    m.rod([from, to], [0.5, 0.4], GREY_TWIG);
    m.ball(to, [1.2 + rand() * 0.4, 1.2, 0.9], BRUSH[i % 2]!);
  }
  for (let i = 0; i < 6; i++) {
    const size = 1.1 + rand() * 0.5;
    m.ball([(rand() - 0.5) * 6, (rand() - 0.5) * 6, 0.7], [size, size, 0.9], BRUSH[i % 3]!);
  }
  return m;
}

/** Cords of root that snake across the cell, half sunk into it. */
function treeRoots(face: number): PropModel {
  const rand = random(700 + face * 29);
  const m = model();
  for (let i = 0; i < 3; i++) {
    const angle = rand() * 0.8 - 0.4 + (i === 1 ? Math.PI / 2 : 0);
    const offset = (rand() - 0.5) * 4;
    const points = Array.from({ length: 4 }, (_, s): Vec3 => {
      const along = around(angle, -4 + (8 * s) / 3);
      const aside = around(angle + Math.PI / 2, offset + (rand() - 0.5) * 2);
      return plus(plus(along, aside), [0, 0, s % 3 === 0 ? -0.4 : 0.35]);
    });
    m.rod(points, [0.7, 1, 0.95, 0.7], GREY_TWIG);
  }
  return m;
}

const STALK: readonly Material[] = [flat(6), [16, 15, 6], [20, 16, 16]];
const CATTAIL: Material = [11, 3, 2];
const SWAY_MS = 700;

type Clump = { seed: number; stalks: number; cattails: boolean };

/** Stalks that sway between two poses. Trodden, they splay out from the middle and lie low. */
function clump({ seed, stalks, cattails }: Clump, trodden: boolean): PropModel {
  return model().animate(2, SWAY_MS, (m, pose) => {
    const rand = random(seed);
    for (let i = 0; i < stalks; i++) {
      const angle = (2 * Math.PI * (i + rand() * 0.5)) / stalks;
      const base = around(angle, 1 + rand() * 1.8 + (trodden ? 1 : 0));
      const splay = trodden ? 0.85 : 0.25;
      const height = (5 + rand() * 4) * (trodden ? 0.45 : 1);
      const sway = pose * 0.7 * (0.6 + rand() * 0.6);
      const points = [0, 0.4, 0.75, 1].map((k) =>
        plus(plus(base, around(angle, splay * k * k * height, k * height)), [
          sway * k * k,
          -sway * k * k,
          0,
        ]),
      );
      STALK.forEach((material, s) =>
        m.rod([points[s]!, points[s + 1]!], [0.65 - s * 0.1, 0.55 - s * 0.1], material, BARE),
      );
      if (cattails && i % 3 === 0) {
        const top = points[3]!;
        m.rod([plus(top, [0, 0, -1.8]), plus(top, [0, 0, 0.3])], 0.85, CATTAIL, BARE);
      }
    }
  });
}

const REEDS: readonly Clump[] = [
  { seed: 11, stalks: 8, cattails: false },
  { seed: 29, stalks: 7, cattails: false },
];
const CATTAILS: readonly Clump[] = [
  { seed: 4, stalks: 6, cattails: true },
  { seed: 57, stalks: 7, cattails: true },
];

const PAD: Material = [16, 6, 6];
const PAD_SHINE: Material = [20, 16, 16];
const SUNK_PAD: Material = [15, 6, 6];

/** A round leaf on the water, with the wedge cut out of it that a lily pad has. */
function pad(
  m: PropModel,
  [x, y]: readonly [number, number],
  radius: number,
  notch: number,
  sunk: boolean,
) {
  const steps = 10;
  const wedge = 0.45;
  const rim = (i: number, reach: number, z: number): Vec3 =>
    plus([x, y, z], around(notch + wedge + ((Math.PI * 2 - wedge * 2) * i) / steps, reach));
  for (let i = 0; i < steps; i++) {
    m.sheet(
      [[x, y, 0.3], rim(i, radius, 0.3), rim(i + 1, radius, 0.3)],
      sunk ? SUNK_PAD : PAD,
      BARE,
    );
    if (sunk) continue;
    m.sheet(
      [[x, y, 0.4], rim(i, radius - 0.8, 0.4), rim(i + 1, radius - 0.8, 0.4)],
      PAD_SHINE,
      BARE,
    );
  }
}

const PETAL: Material = [28, 14, 14];

function swampLily(face: number, trodden: boolean): PropModel {
  const rand = random(face === 0 ? 3 : 19);
  const m = model();
  const at = [(rand() - 0.5) * 2, (rand() - 0.5) * 2] as const;
  pad(m, at, 3, rand() * Math.PI * 2, trodden);
  const heart: Vec3 = [at[0], at[1], 0.8];
  if (trodden) {
    m.ball(heart, [0.9, 0.9, 1], PETAL, BARE);
    return m;
  }
  for (let i = 0; i < 6; i++) {
    m.ball(
      plus(heart, around((i / 6) * Math.PI * 2 + 0.4, 1.1, 0.1)),
      [0.8, 0.8, 0.6],
      PETAL,
      BARE,
    );
  }
  m.ball(plus(heart, [0, 0, 0.8]), 0.6, flat(19), BARE);
  return m;
}

function lilypad(): PropModel {
  const m = model();
  pad(m, [0, 0], 3.4, 0.9, false);
  return m;
}

const PARTED = 2.8;

/** Trodden, the leaves near the middle are pushed out into a ring. */
function duckweed(face: number, trodden: boolean): PropModel {
  const rand = random(face === 0 ? 8 : 23);
  const m = model();
  for (let i = 0; i < 11; i++) {
    let [x, y] = [(rand() - 0.5) * 7, (rand() - 0.5) * 7];
    const radius = 0.6 + rand() * 0.5;
    const off = Math.hypot(x, y);
    if (trodden && off < PARTED) {
      [x, y] = around(Math.atan2(y, x), PARTED);
    }
    m.cone([x, y, 0], radius, [x, y, 0.3], radius, i % 3 === 0 ? PAD_SHINE : PAD, BARE);
  }
  return m;
}

type Bloom = { petals: Material; heart: number };

const RED: Bloom = { petals: [10, 9, 9], heart: 19 };
const YELLOW: Bloom = { petals: [21, 19, 17], heart: 12 };

const LEAF: Material = [16, 6, 6];
const FLOWER_FACES = 8;

/** One to three flowers, each on a short stalk with a leaf at its foot. */
function flowers(face: number, { petals, heart }: Bloom, seed: number): PropModel {
  const rand = random(seed + face * 31);
  const m = model();
  const count = 1 + (face % 3);
  const turn = rand() * Math.PI * 2;
  for (let i = 0; i < count; i++) {
    const [x, y] = around(
      turn + (i / count) * Math.PI * 2,
      count === 1 ? rand() * 1.5 : 1.8 + rand(),
    );
    const top = 1.6 + rand() * 1.2;
    m.ball([x - 0.7, y + 0.5, 0.3], [0.9, 0.6, 0.5], LEAF, BARE);
    m.rod(
      [
        [x, y, 0],
        [x, y, top],
      ],
      0.4,
      LEAF,
      BARE,
    );
    m.ball([x, y, top + 0.4], [1.25, 1.25, 0.8], petals, BARE);
    m.pixel([x, y, top + 1.2], heart);
  }
  return m;
}

/** A tuft of grass: blades that fan out from one root. */
function tuft(): PropModel {
  const m = model();
  const blades = [
    [-2.1, 1.4, 1.9],
    [-1, -0.8, 2.8],
    [0.4, 0.6, 3.3],
    [1.5, -1.2, 2.5],
    [2, 0.8, 1.6],
  ] as const;
  blades.forEach(([x, y, z], i) => {
    m.rod(
      [
        [x * 0.3, y * 0.3, 0],
        [x, y, z],
      ],
      [0.6, 0.35],
      i % 2 === 0 ? [16, 16, 6] : [20, 16, 16],
      BARE,
    );
  });
  return m;
}

const STEM: Material = [27, 25, 22];
const GILLS: Material = [22, 22, 8];
const SPOT = 28;

const RED_CAP: Material = [10, 9, 3, 14];
const BLUE_CAP: Material = [24, 23, 32, 30];

type Mushroom = {
  at: readonly [number, number];
  stem: number;
  cap: number;
  dome: number;
  spots: number;
};

/** One picture each, where the smaller ones stand beside the largest and not behind it. */
const MUSHROOMS: readonly (readonly Mushroom[])[] = [
  [{ at: [0, 0], stem: 3, cap: 3, dome: 2.4, spots: 4 }],
  [
    { at: [-1.2, 1.2], stem: 3, cap: 2.6, dome: 2, spots: 3 },
    { at: [2.4, -1.6], stem: 2, cap: 1.7, dome: 1.4, spots: 1 },
  ],
  [
    { at: [-2.6, 2.4], stem: 1.8, cap: 1.6, dome: 1.3, spots: 1 },
    { at: [0.4, -0.2], stem: 3, cap: 2, dome: 1.7, spots: 2 },
    { at: [3, -2.8], stem: 1.6, cap: 1.4, dome: 1.1, spots: 1 },
  ],
];

const SPOTS: readonly Vec3[] = [
  [-0.35, 0.45, 0.82],
  [0.65, 0.35, 0.67],
  [0.1, -0.5, 0.86],
  [0.2, 0.85, 0.48],
];

const STUB = 0.5;

function mushrooms(face: readonly Mushroom[], cap: Material | null): PropModel {
  const m = model();
  for (const { at, stem, cap: reach, dome, spots } of face) {
    const [x, y] = at;
    if (!cap) {
      m.cone([x, y, 0], reach * 0.4, [x, y, stem * STUB], reach * 0.36, STEM);
      m.cone(
        [x, y, stem * STUB],
        reach * 0.3,
        [x, y, stem * STUB + 0.1],
        reach * 0.3,
        flat(SPOT),
        BARE,
      );
      continue;
    }
    m.cone([x, y, 0], reach * 0.4, [x, y, stem], reach * 0.32, STEM);
    m.cone([x, y, stem - 0.5], reach * 0.7, [x, y, stem], reach, GILLS);
    m.lathe(
      [x, y],
      [0, 0.35, 0.65, 0.87, 1].map((share) => [
        stem + dome * share,
        reach * Math.sqrt(Math.max(0.02, 1 - share ** 2)),
      ]),
      cap,
    );
    for (const [dx, dy, dz] of SPOTS.slice(0, spots)) {
      m.pixel([x + dx * reach, y + dy * reach, stem + dz * dome], SPOT, [dx, dy, dz]);
    }
  }
  return m;
}

const CACTUS: Material = [20, 16, 6];
const RIB: Material = [16, 6, 6];
const BLOOM: Material = [14, 14, 9];

/** An upright arm of a cactus, with dark grooves between its ribs. */
function cactusStem(
  m: PropModel,
  [x, y]: readonly [number, number],
  foot: number,
  top: number,
  radius: number,
) {
  m.rod(
    [
      [x, y, foot],
      [x, y, top],
    ],
    [radius, radius * 0.9],
    CACTUS,
  );
  for (const angle of [2.36, 1.3, 0.3]) {
    const [dx, dy] = around(angle, radius * 0.95);
    m.rod(
      [
        [x + dx, y + dy, foot + 0.3],
        [x + dx * 0.9, y + dy * 0.9, top - 0.2],
      ],
      0.35,
      RIB,
      BARE,
    );
  }
}

function saguaro(): PropModel {
  const m = model();
  cactusStem(m, [0, 0], 0, 12, 2);
  for (const [x, y, from, to] of [
    [2.7, -2.7, 5, 9.6],
    [-2.6, 2.6, 6.4, 10.6],
  ] as const) {
    m.rod(
      [
        [0, 0, from - 0.4],
        [x, y, from],
      ],
      1.2,
      CACTUS,
    );
    cactusStem(m, [x, y], from, to, 1.3);
  }
  return m;
}

function barrelCactus(): PropModel {
  const m = model();
  m.ball([0, 0, 2.4], [2.8, 2.8, 2.6], CACTUS);
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2;
    m.rod(
      [
        around(angle, 2.5, 1),
        around(angle, 2.75, 2.4),
        around(angle, 2, 4.2),
        around(angle, 0.8, 4.95),
      ],
      0.35,
      RIB,
      BARE,
    );
  }
  m.ball([0, 0, 5.3], [1.1, 1.1, 0.8], BLOOM);
  return m;
}

function pricklyPear(): PropModel {
  const m = model();
  m.ball([0, 0, 2.3], [1.7, 1.7, 2.4], CACTUS);
  m.ball([2.2, -1.8, 5.2], [1.4, 1.4, 1.9], CACTUS);
  m.ball([-1.9, 1.9, 5.3], [1.4, 1.4, 1.9], CACTUS);
  m.ball([0.3, 0.1, 6], [1.1, 1.1, 1.5], CACTUS);
  for (const at of [
    [2.8, -2.4, 7.2],
    [-2.5, 2.4, 7.2],
  ] as const) {
    m.ball([...at], 0.8, BLOOM);
  }
  for (const at of [
    [1, 1.4, 2.6],
    [-0.4, 1.7, 1.6],
    [2.6, -0.4, 5],
    [-1.5, 3.3, 5.2],
  ] as const) {
    m.pixel([...at], 6);
  }
  return m;
}

const BOTH = [false, true] as const;
const trodden = (id: string, isTrodden: boolean) => (isTrodden ? `${id}-trodden` : id);

export const COVER: Record<string, PropModel> = {
  bush: bush({ reach: 3.8, height: 5, seed: 3, berries: true }),
  "picked-bush": bush({ reach: 3.8, height: 5, seed: 3 }),
  "small-bush": bush({ reach: 2.7, height: 3.6, seed: 5 }),
  "bush-3": shrub(),
  tuft: tuft(),
  lilypad: lilypad(),
  saguaro: saguaro(),
  "barrel-cactus": barrelCactus(),
  "prickly-pear": pricklyPear(),
  ...perFace("undergrowth", 2, undergrowth),
  ...perFace("tree-roots", 2, treeRoots),
  ...perFace("red-flowers", FLOWER_FACES, (face) => flowers(face, RED, 61)),
  ...perFace("yellow-flowers", FLOWER_FACES, (face) => flowers(face, YELLOW, 87)),
  ...perFace("mushroom-patch", 3, (face) => mushrooms(MUSHROOMS[face]!, RED_CAP)),
  ...perFace("blue-mushroom-patch", 3, (face) => mushrooms(MUSHROOMS[face]!, BLUE_CAP)),
  ...perFace("picked-mushroom-patch", 3, (face) => mushrooms(MUSHROOMS[face]!, null)),
  ...perFace("picked-blue-mushroom-patch", 3, (face) => mushrooms(MUSHROOMS[face]!, null)),
  ...Object.assign(
    {},
    ...BOTH.map((down) => ({
      ...perFace(trodden("fern", down), 2, (face) => fern(face, down)),
      ...perFace(trodden("reeds", down), 2, (face) => clump(REEDS[face]!, down)),
      ...perFace(trodden("cattails", down), 2, (face) => clump(CATTAILS[face]!, down)),
      ...perFace(trodden("swamp-lily", down), 2, (face) => swampLily(face, down)),
      ...perFace(trodden("duckweed", down), 2, (face) => duckweed(face, down)),
    })),
  ),
};
