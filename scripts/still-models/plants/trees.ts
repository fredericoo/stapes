import type { Vec3 } from "../../limb-caster";
import type { Material, PropModel } from "../../prop-model";
import {
  around,
  BARE,
  BRIGHT_GREEN,
  crown,
  DARK_GREEN,
  GREEN,
  model,
  normalise,
  perFace,
  plus,
  random,
  times,
} from "./shared";

const BARK: Material = [13, 11, 3];
const GREY_BARK: Material = [22, 8, 4];
const ROOT: Material = [22, 8, 4];
const FURROW: Material = [8, 4, 0];
const CUT_WOOD: Material = [25, 25, 22];
const RING: Material = [22, 22, 8];

function tree(): PropModel {
  const m = model();
  m.rod(
    [
      [0, 0, 0],
      [0, 0, 5],
    ],
    [1.5, 1.1],
    BARK,
  );
  crown(
    m,
    { centre: [0, 0, 5.6], radii: [3.3, 3.3, 1.8], bundles: 16, bundle: 1.7, seed: 11 },
    GREEN,
  );
  crown(
    m,
    { centre: [0, 0, 9.4], radii: [2.2, 2.2, 1.8], bundles: 11, bundle: 1.5, seed: 12 },
    GREEN,
  );
  crown(
    m,
    { centre: [0, 0, 12.4], radii: [0.7, 0.7, 0.7], bundles: 4, bundle: 1.1, seed: 13 },
    GREEN,
  );
  return m;
}

/** Short and spreading: a low trunk that forks under one wide crown. */
function appleTree(): PropModel {
  const m = model();
  m.rod(
    [
      [0, 0, 0],
      [0, 0, 3],
    ],
    [1.9, 1.4],
    BARK,
  );
  for (const [x, y] of [
    [-2.4, 1.4],
    [1.4, -2.4],
    [2, 1.8],
  ] as const) {
    m.rod(
      [
        [0, 0, 2.6],
        [x, y, 5.4],
      ],
      [1, 0.6],
      BARK,
    );
  }
  crown(
    m,
    {
      centre: [0, 0, 7.4],
      radii: [4.2, 4.2, 2.6],
      bundles: 24,
      bundle: 2.1,
      seed: 29,
      strand: 2,
      sunny: 0.7,
    },
    BRIGHT_GREEN,
  );
  for (const at of [
    [-1.6, 5.6, 6.4],
    [3.4, 4.4, 7.6],
    [5.6, -0.8, 6.6],
  ] as const) {
    m.ball([...at], 0.9, [10, 9, 3, 14], BARE);
  }
  return m;
}

const NEEDLES: Material = [6, 6, 5];
const SNOW: Material = [28, 27, 25];
const TONGUES = 7;

type Tier = { from: number; to: number; radius: number };

const PINES: readonly { tiers: readonly Tier[]; lean: number }[] = [
  {
    lean: 0,
    tiers: [
      { from: 2, to: 6.4, radius: 4.2 },
      { from: 5, to: 9.4, radius: 3.2 },
      { from: 8, to: 12.4, radius: 2.2 },
    ],
  },
  {
    lean: 0,
    tiers: [
      { from: 2, to: 6.2, radius: 3.8 },
      { from: 5, to: 9.8, radius: 2.7 },
    ],
  },
  {
    lean: 0.1,
    tiers: [
      { from: 2, to: 5.8, radius: 3.7 },
      { from: 4.8, to: 8.4, radius: 2.9 },
      { from: 7.4, to: 11, radius: 2 },
    ],
  },
];

/** Skirts of needles, each with a cap of snow that runs down over the needles in tongues. */
function snowyPine(face: number): PropModel {
  const { tiers, lean } = PINES[face]!;
  const m = model();
  m.cone([0, 0, 0], 1.1, [0, 0, 3], 1, BARK);
  const at = (z: number): Vec3 => [z * lean, -z * lean * 0.8, z];
  for (const { from, to, radius } of tiers) {
    m.cone(at(from), radius, at(to), 0.4, NEEDLES);
    m.ball(at(from + 0.3), [radius * 0.9, radius * 0.9, 0.7], NEEDLES);
    const slope = (share: number, out: number, angle: number): Vec3 =>
      plus(at(from + (to - from) * share), around(angle, radius * (1 - share) + out));
    const snowline = 0.52;
    m.cone(
      at(from + (to - from) * snowline),
      radius * (1 - snowline) + 0.4,
      at(to + 0.5),
      0.5,
      SNOW,
      BARE,
    );
    for (let i = 0; i < TONGUES; i++) {
      const angle = ((i + 0.3) / TONGUES) * Math.PI * 2;
      const end = i % 2 === 0 ? 0.12 : 0.34;
      m.rod([slope(snowline, 0, angle), slope(end, 0, angle)], [0.75, 0.45], SNOW, BARE);
    }
  }
  return m;
}

/** A trunk that bends, then forks into limbs that each fork again, shorter and thinner. */
type Species = {
  seed: number;
  height: number;
  radius: number;
  lean: readonly [number, number];
  kinks: number;
  wander: number;
  forks: number;
  depth: number;
  moss: boolean;
};

const DEAD_TREES: readonly Species[] = [
  {
    seed: 7,
    height: 6,
    radius: 1.8,
    lean: [0, 0],
    kinks: 3,
    wander: 0.35,
    forks: 2,
    depth: 3,
    moss: false,
  },
  {
    seed: 31,
    height: 6,
    radius: 2,
    lean: [0.35, 0.2],
    kinks: 4,
    wander: 0.6,
    forks: 2,
    depth: 3,
    moss: false,
  },
  {
    seed: 12,
    height: 7,
    radius: 1.9,
    lean: [-0.15, 0.1],
    kinks: 3,
    wander: 0.3,
    forks: 2,
    depth: 3,
    moss: true,
  },
  {
    seed: 5,
    height: 5,
    radius: 2,
    lean: [0.1, -0.1],
    kinks: 2,
    wander: 0.3,
    forks: 1,
    depth: 1,
    moss: false,
  },
];

const DEAD_BARK: Material = [22, 8, 2];
const HANGING_MOSS: Material = [27, 25, 25];
const THINNEST = 0.5;

type Growth = { at: Vec3; heading: Vec3; length: number; radius: number; generation: number };

function deadTree(face: number): PropModel {
  const species = DEAD_TREES[face]!;
  const rand = random(species.seed);
  const mossRand = random(species.seed + 1);
  const m = model();
  const queue: Growth[] = [
    {
      at: [0, 0, 0],
      heading: normalise([...species.lean, 1]),
      length: species.height,
      radius: species.radius,
      generation: 0,
    },
  ];
  for (let limb = queue.shift(); limb; limb = queue.shift()) {
    const { generation, radius, length } = limb;
    const pieces = generation === 0 ? species.kinks : 2;
    const points = [limb.at];
    let heading = limb.heading;
    for (let i = 0; i < pieces; i++) {
      const end = plus(points[i]!, times(heading, length / pieces));
      points.push(end);
      heading = normalise(
        plus(heading, [(rand() - 0.5) * species.wander, (rand() - 0.5) * species.wander, 0]),
      );
      if (species.moss && generation > 0 && mossRand() < 0.35) {
        const drop = Math.max(0.5, end[2] - 1 - mossRand() * 2.5);
        m.rod([end, [end[0], end[1], drop]], 0.4, HANGING_MOSS, BARE);
      }
    }
    m.rod(
      points,
      points.map((_, i) => radius * (1 - (0.45 * i) / pieces)),
      DEAD_BARK,
    );
    if (generation >= species.depth) continue;
    const count = generation === 0 ? species.forks + 1 : species.forks;
    for (let i = 0; i < count; i++) {
      const spin = (2 * Math.PI * (i + rand() * 0.6)) / count + generation;
      const tilt = 1.4 + rand() * 0.8;
      queue.push({
        at: points.at(-1)!,
        heading: normalise(plus(limb.heading, around(spin, tilt, 0.2 + rand() * 0.4))),
        length: length * (0.6 + rand() * 0.25),
        radius: Math.max(radius * 0.6, THINNEST),
        generation: generation + 1,
      });
    }
  }
  return m;
}

/**
 * The old tree is a stack of tiles, so the roof cut can lift what stands over a
 * player. Its pieces meet flat, at this radius, and have no outline there.
 */
const OLD_TRUNK = 3.4;
const LEVEL = 8;
const HALF_LEVEL = 4;

/** Furrows run up the bark, and meet from one piece of the trunk to the next. */
function furrows(m: PropModel, foot: number, top: number, footRadius: number) {
  for (let i = 0; i < 9; i++) {
    const angle = (i / 9) * Math.PI * 2 + 0.2;
    m.rod(
      [around(angle, footRadius - 0.15, foot), around(angle, OLD_TRUNK - 0.15, top)],
      0.45,
      FURROW,
      BARE,
    );
  }
}

/** The cut end of a trunk, which shows when the tiles above it are lifted. */
function rings(m: PropModel, z: number, radius: number) {
  m.cone([0, 0, z - 0.2], radius - 0.6, [0, 0, z + 0.05], radius - 0.6, CUT_WOOD, BARE);
  m.cone([0, 0, z], radius * 0.5, [0, 0, z + 0.1], radius * 0.5, RING, BARE);
}

function roots(m: PropModel, count: number, reach: number, thick: number, seed: number) {
  const rand = random(seed);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.5;
    const far = reach + rand() * 1.2;
    m.rod(
      [
        around(angle, reach * 0.3, thick * 1.2),
        around(angle + (rand() - 0.5) * 0.6, far * 0.65, 0.9),
        around(angle, far, -0.3),
      ],
      [thick, thick * 0.7, thick * 0.35],
      ROOT,
    );
  }
}

function oldTree(): PropModel {
  const m = model();
  roots(m, 6, 5.4, 1.8, 77);
  m.cone([0, 0, 0], 4.2, [0, 0, 3], OLD_TRUNK, GREY_BARK, BARE);
  m.cone([0, 0, 3], OLD_TRUNK, [0, 0, LEVEL], OLD_TRUNK, GREY_BARK, BARE);
  furrows(m, 2, LEVEL, OLD_TRUNK + 0.2);
  rings(m, LEVEL, OLD_TRUNK);
  return m;
}

function oldTrunk(): PropModel {
  const m = model();
  m.cone([0, 0, 0], OLD_TRUNK, [0, 0, HALF_LEVEL], OLD_TRUNK, GREY_BARK, BARE);
  furrows(m, 0, HALF_LEVEL, OLD_TRUNK);
  rings(m, HALF_LEVEL, OLD_TRUNK);
  return m;
}

type Lobe = readonly [x: number, y: number, z: number, radius: number];

const OLD_CROWNS: readonly { seed: number; limbs: number; lobes: readonly Lobe[] }[] = [
  {
    seed: 4021,
    limbs: 3,
    lobes: [
      [-6.5, 3, 5, 3.8],
      [3.5, -6, 6, 3.8],
      [4.5, 4.5, 4.5, 3.6],
      [-1.5, -1.5, 9.5, 4.8],
      [-5.5, -4, 7.5, 3.6],
      [6.5, -0.5, 7, 3.2],
      [-2, 5.5, 7, 3.4],
    ],
  },
  {
    seed: 5133,
    limbs: 2,
    lobes: [
      [-3.4, 2.4, 5, 3.6],
      [2.8, -2.8, 5.5, 3.6],
      [0, 0, 9, 4.4],
      [-1, -1, 13, 3.4],
      [2.8, 2.4, 8, 3.2],
      [-3, -3, 9.5, 3],
    ],
  },
  {
    seed: 6247,
    limbs: 3,
    lobes: [
      [-7, -1, 4.5, 3.4],
      [-4, -5.5, 6.5, 3.8],
      [2, -6.5, 5, 3.2],
      [-3, -2, 9.5, 4.4],
      [2, 2, 6, 3.4],
      [-6.5, 3.5, 6.5, 3],
    ],
  },
  {
    seed: 7351,
    limbs: 4,
    lobes: [
      [-5.5, 0.5, 4.4, 3.3],
      [0.5, -5.5, 4.8, 3.3],
      [4.5, 3, 4.4, 3.2],
      [-1.5, 4.5, 4.4, 3.2],
      [-0.5, -0.5, 10, 4],
      [-3.5, -3, 8.5, 2.9],
      [2.5, -1.5, 8, 2.9],
    ],
  },
];

/** Lobes of different sizes round the ends of the limbs: the gaps between them make it read as leaves and not as one ball. */
function oldCrown(face: number): PropModel {
  const { seed, limbs, lobes } = OLD_CROWNS[face]!;
  const m = model();
  m.cone([0, 0, 0], OLD_TRUNK, [0, 0, 2.5], 2.4, GREY_BARK, BARE);
  for (const [x, y, z] of lobes.slice(0, limbs)) {
    m.rod(
      [
        [0, 0, 1.5],
        [x * 0.8, y * 0.8, z],
      ],
      [1.6, 0.9],
      GREY_BARK,
    );
  }
  lobes.forEach(([x, y, z, radius], i) => {
    crown(
      m,
      {
        centre: [x, y, z],
        radii: [radius, radius, radius * 0.7],
        bundles: 13,
        bundle: 1.9,
        seed: seed + i,
        strand: 3,
        flecks: 6,
      },
      DARK_GREEN,
    );
  });
  return m;
}

function stump(): PropModel {
  const m = model();
  roots(m, 5, 4.6, 1.1, 41);
  m.cone([0, 0, 0], 3.4, [0, 0, 2.8], 3, GREY_BARK);
  rings(m, 2.8, 3);
  return m;
}

const EARTH: Material = [11, 3, 0];
const MOSS: Material = [16, 6, 6];

/** Lies across its two cells, with the plate of its torn-up roots on edge at the west end. */
function fallenLog(): PropModel {
  const rand = random(911);
  const m = model();
  const plate: Vec3 = [-5.4, 0, 2.6];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + rand() * 0.4;
    const reach = 3 + rand() * 1.2;
    const out = (share: number, back: number): Vec3 => [
      plate[0] - back,
      Math.cos(angle) * reach * share,
      Math.max(0.2, plate[2] + Math.sin(angle) * reach * share),
    ];
    m.rod([plate, out(0.6, 0.6), out(1.1, 1.4)], [1.2, 0.8, 0.4], GREY_BARK);
  }
  m.ball([plate[0] - 0.7, 0, plate[2]], [1, 2.7, 2.6], EARTH);
  m.cone([-5, 0, 2.4], 2.3, [7, 0.3, 1.8], 1.7, GREY_BARK);
  m.cone([6.9, 0.3, 1.8], 1.2, [7.1, 0.3, 1.8], 1.2, CUT_WOOD, BARE);
  m.rod(
    [
      [1, 0.4, 3.4],
      [2.2, 1.6, 6],
    ],
    [0.8, 0.5],
    GREY_BARK,
  );
  m.rod(
    [
      [4, 0, 3],
      [5, -1.8, 4.8],
    ],
    [0.7, 0.4],
    GREY_BARK,
  );
  for (const [x, y, size] of [
    [-3, 0.2, 1.4],
    [-1.4, -0.3, 1.1],
    [2.6, 0.3, 1.5],
    [5, 0.4, 1],
  ] as const) {
    m.ball([x, y, 3.7 - x * 0.06], [size, size * 0.8, 0.6], MOSS, BARE);
  }
  return m;
}

export const TREES: Record<string, PropModel> = {
  tree: tree(),
  "apple-tree": appleTree(),
  ...perFace("snowy-pine", PINES.length, snowyPine),
  ...perFace("dead-tree", DEAD_TREES.length, deadTree),
  "old-tree": oldTree(),
  "old-tree-trunk": oldTrunk(),
  ...perFace("old-tree-crown", OLD_CROWNS.length, oldCrown),
  "tree-stump": stump(),
  "fallen-log": fallenLog(),
};
