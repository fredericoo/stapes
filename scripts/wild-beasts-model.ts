import { type Bone, jointedLimbs } from "./jointed-limbs";
import type { Vec3 } from "./limb-caster";
import type {
  Beast,
  Ellipsoid,
  LimbPoint,
  Mark,
  Pose,
  Sheet,
  Stroke,
  Tube,
} from "./quadruped-caster";
import { cyclePoses, type LegSet, NO_LEGS, splayedLegs } from "./shore-beasts-model";

const DEG = Math.PI / 180;
type Side = 1 | -1;
const SIDES: Side[] = [1, -1];

/** A stride on two legs: a foot lands ahead, passes under planted, and the other swings through. */
function bipedPoses(stride: number, armSwing = 0): Pose[] {
  return [
    { swing: [0.3, -0.2, 0, 0], dropPx: 0, lifts: false },
    {
      swing: [stride, -stride, -armSwing, armSwing],
      lift: [0, 0.3, 0, 0],
      dropPx: 1,
      lifts: true,
    },
    { swing: [-0.3, 0.3, 0, 0], lift: [0, 1, 0.5, 0], dropPx: 0, lifts: true },
    {
      swing: [-stride, stride, armSwing, -armSwing],
      lift: [0.3, 0, 0, 0],
      dropPx: 1,
      lifts: true,
    },
    { swing: [0.3, -0.3, 0, 0], lift: [1, 0, 0, 0.5], dropPx: 0, lifts: true },
  ];
}

type HeronPart = "body" | "wing" | "neck" | "head" | "beak" | "leg";

/** Long legs that bend backwards at the ankle, the way a bird's do, on three spread toes. */
const HERON_LEG_PLANTED: Bone[] = [
  [0, 5.6, 0.55],
  [0.3, 3.4, 0.32],
  [-0.15, 0.5, 0.28],
  [0.9, 0.3, 0.25],
];
const HERON_LEG_FOLDED: Bone[] = [
  [0, 5.6, 0.55],
  [0.8, 3.9, 0.32],
  [-0.5, 1.9, 0.28],
  [0.4, 1.6, 0.25],
];
const HERON_LIMBS: [number, number][] = [
  [0, 0.7],
  [0, -0.7],
];

/**
 * The neck in an S, the head and the dagger of a beak. Standing it is drawn
 * up tall and still, the way a heron passes for a reed; walking it is held
 * lower and further forward, stalking.
 */
function heronNeck(pose: Pose): { neck: Tube<HeronPart>; head: Vec3 } {
  const [lean, rise] = pose.lifts ? [0.7, -0.8] : [0, 0];
  const points: Vec3[] = [
    [1.3, 0, 7.2],
    [2.0 + lean, 0, 8.4 + rise / 2],
    [1.5 + lean, 0, 9.6 + rise],
    [2.0 + lean, 0, 10.6 + rise],
  ];
  return {
    neck: {
      points: points.map((at, i) => ({ at, r: [0.6, 0.5, 0.45, 0.45][i]! })),
      part: () => "neck",
      group: () => "neck",
    },
    head: [2.4 + lean, 0, 10.8 + rise],
  };
}

/**
 * A grey heron that stands in the shallows, still enough to pass for the
 * reeds round it: a slate body with darker wings folded along it, a white
 * neck in an S, a black crest trailing off the back of the head, a long
 * yellow beak and long yellow legs.
 */
export const REED_HERON: Beast<HeronPart> = {
  id: "reed-heron",
  name: "Reed Heron",
  size: 1.25,
  topPx: 16,
  trunk: (pose) => {
    const { head } = heronNeck(pose);
    return [
      { part: "wing", at: [-2.0, 0, 6.6], radii: [1.0, 0.9, 0.45] },
      { part: "wing", at: [-0.2, 0, 6.9], radii: [1.9, 1.15, 0.9] },
      { part: "body", at: [0.2, 0, 6.5], radii: [1.8, 1.05, 1.0] },
      { part: "head", at: head, radii: [0.75, 0.5, 0.5], group: "head" },
    ];
  },
  tubes: (pose) => {
    const { neck, head } = heronNeck(pose);
    return [
      neck,
      {
        points: [
          { at: [head[0] + 0.5, 0, head[2]], r: 0.32 },
          { at: [head[0] + 2.0, 0, head[2] - 0.35], r: 0.12 },
        ],
        part: () => "beak",
        group: () => "head",
      },
    ];
  },
  strokes: (pose) => {
    const { head } = heronNeck(pose);
    return [
      { from: [head[0] - 0.3, 0, head[2] + 0.4], to: [head[0] - 1.4, 0, head[2] + 0.5], index: 0 },
    ];
  },
  legs: HERON_LIMBS,
  hipUp: 5.6,
  thigh: 0.55,
  knee: 0.32,
  foot: 0.25,
  footShare: 0.2,
  fur: "leg",
  footPart: "leg",
  stride: 1.4,
  shade: (part, band) => {
    if (part === "neck") return [28, 27, 25][band]!;
    if (part === "wing") return [22, 7, 5][band]!;
    if (part === "head") return [27, 25, 22][band]!;
    if (part === "beak") return [19, 17, 13][band]!;
    if (part === "leg") return [22, 8, 4][band]!;
    return [25, 22, 7][band]!;
  },
  marks: (pose) => {
    const { head } = heronNeck(pose);
    return SIDES.map((side): Mark => ({
      at: [head[0] + 0.3, 0.45 * side, head[2] + 0.15],
      index: 19,
      side: [0.4, side, 0.4],
    }));
  },
  stepMs: 150,
  limb: jointedLimbs(
    HERON_LIMBS,
    2,
    { planted: HERON_LEG_PLANTED, folded: HERON_LEG_FOLDED },
    { planted: HERON_LEG_PLANTED, folded: HERON_LEG_FOLDED },
  ),
  poses: bipedPoses(1.4),
  walk: [1, 2, 3, 4],
  lines: 1,
};

type ScorpionPart = "shell" | "glow" | "leg" | "claw" | "sting";

const SCORPION_LEGS: LegSet = {
  anglesDeg: [60, 85, 110, 135],
  rootOut: 1.0,
  rootUp: 1.3,
  kneeOut: 2.5,
  kneeUp: 1.7,
  footOut: 3.5,
  r: [0.35, 0.3, 0.22],
  swingDeg: 12,
  lift: 0.4,
};

/** The tail rises off the end of the body and curls forward over the back, the sting hanging over the head. */
const SCORPION_TAIL: Vec3[] = [
  [-2.8, 0, 1.7],
  [-4.0, 0, 2.8],
  [-4.2, 0, 4.4],
  [-3.3, 0, 5.6],
  [-2.1, 0, 5.8],
];

/** A ridge of light down the middle of the back, where the glass is thinnest. */
function glassRidge(_along: number, across: number, up: number): ScorpionPart | null {
  return Math.abs(across) < 0.35 && up > 1.8 ? "glow" : null;
}

/** Each pincer on an arm reaching forward from beside the head, held open. */
function scorpionClaws(): { arms: Tube<ScorpionPart>[]; pincers: Ellipsoid<ScorpionPart>[] } {
  const arms: Tube<ScorpionPart>[] = [];
  const pincers: Ellipsoid<ScorpionPart>[] = [];
  for (const side of SIDES) {
    const hand: Vec3 = [3.6, 1.4 * side, 1.5];
    arms.push({
      points: [
        { at: [1.8, 0.8 * side, 1.4], r: 0.38 },
        { at: [2.6, 1.9 * side, 1.5], r: 0.34 },
        { at: hand, r: 0.4 },
      ],
      part: () => "leg",
      group: () => `claw ${side}`,
    });
    pincers.push(
      { part: "claw", at: hand, radii: [0.85, 0.6, 0.45], group: `claw ${side}` },
      {
        part: "claw",
        at: [hand[0] + 0.85, hand[1] - 0.3 * side, hand[2]],
        radii: [0.55, 0.28, 0.3],
        group: `claw ${side}`,
      },
      {
        part: "claw",
        at: [hand[0] + 0.8, hand[1] + 0.3 * side, hand[2]],
        radii: [0.5, 0.25, 0.28],
        group: `claw ${side}`,
      },
    );
  }
  return { arms, pincers };
}

/**
 * A desert scorpion the colour of sand turned to glass: amber plates with a
 * paler ridge of light down the back, open pincers held forward, eight legs
 * and a segmented tail curled over its back to a red sting.
 */
export const GLASS_SCORPION: Beast<ScorpionPart> = {
  id: "glass-scorpion",
  name: "Glass Scorpion",
  size: 1.15,
  topPx: 8,
  trunk: () => [
    ...scorpionClaws().pincers,
    { part: "sting", at: [-1.5, 0, 5.4], radii: [0.6, 0.4, 0.45], group: "tail" },
    { part: "shell", at: [-2.2, 0, 1.6], radii: [0.95, 1.05, 0.6], marking: glassRidge },
    { part: "shell", at: [-0.8, 0, 1.6], radii: [1.2, 1.35, 0.7], marking: glassRidge },
    { part: "shell", at: [1.0, 0, 1.5], radii: [1.35, 1.25, 0.65], marking: glassRidge },
  ],
  tubes: (pose) => [
    ...scorpionClaws().arms,
    {
      points: SCORPION_TAIL.map((at, i) => ({ at, r: [0.6, 0.55, 0.5, 0.45, 0.4][i]! })),
      part: (segment) => (segment % 2 === 0 ? "shell" : "glow"),
      group: () => "tail",
    },
    ...splayedLegs(SCORPION_LEGS, pose, 1, "leg" as ScorpionPart),
  ],
  ...NO_LEGS,
  fur: "leg",
  footPart: "leg",
  shade: (part, band) => {
    if (part === "glow") return [28, 19, 17][band]!;
    if (part === "sting") return [10, 9, 3][band]!;
    if (part === "leg") return [11, 3, 3][band]!;
    if (part === "claw") return [17, 12, 11][band]!;
    return [17, 12, 11][band]!;
  },
  marks: SIDES.map((side) => ({ at: [2.1, 0.4 * side, 2.0], index: 0, side: [0.5, side, 0.6] })),
  stepMs: 80,
  poses: cyclePoses(0),
  walk: [1, 2, 3, 4],
  lines: 1.2,
  frame: { cells: 4, base: 2 },
};

type MothPart = "fur" | "wing" | "hindwing" | "eyespot";

const MOTH_QUARTERS = 4;
/** How far above level the wings are held at each quarter of a beat: a quick, deep flutter. */
const MOTH_BEAT = [55, 15, -25, 15];
const MOTH_DROP_PX = [1, 0, 0, 1];
const MOTH_HOVER = 4;

function mothQuarter(pose: Pose): number {
  return Math.round((pose.phase ?? 0) * MOTH_QUARTERS) % MOTH_QUARTERS;
}

/** A point on a wing `span` out from the root and `back` behind it, raised by the beat. */
function wingPoint(root: Vec3, side: Side, deg: number, span: number, back: number): Vec3 {
  const rad = deg * DEG;
  return [root[0] - back, root[1] + side * Math.cos(rad) * span, root[2] + Math.sin(rad) * span];
}

/** A broad, rounded forewing and a smaller hindwing behind it, each a fan from the body. */
function mothWings(pose: Pose): Sheet<MothPart>[] {
  const deg = MOTH_BEAT[mothQuarter(pose)]!;
  return SIDES.flatMap((side) => {
    const root: Vec3 = [0.3, 0.4 * side, MOTH_HOVER + 0.6];
    const group = `wing ${side}`;
    const fore = [
      root,
      wingPoint(root, side, deg, 2.2, -1.2),
      wingPoint(root, side, deg, 3.8, -0.4),
      wingPoint(root, side, deg, 3.9, 0.8),
      wingPoint(root, side, deg, 2.6, 1.6),
      wingPoint(root, side, deg, 0.8, 1.2),
    ];
    const hind = [
      [root[0] - 0.8, root[1], root[2]] as Vec3,
      wingPoint(root, side, deg * 0.8, 2.4, 1.4),
      wingPoint(root, side, deg * 0.8, 2.0, 2.6),
      wingPoint(root, side, deg * 0.8, 0.8, 2.6),
    ];
    return [
      { points: hind, r: 0.35, part: "hindwing", group },
      { points: fore, r: 0.35, part: "wing", group },
    ] as Sheet<MothPart>[];
  });
}

/** Feathered antennae swept back off the head. */
function mothAntennae(pose: Pose): Stroke[] {
  const drop = MOTH_DROP_PX[mothQuarter(pose)]!;
  return SIDES.map((side) => ({
    from: [1.4, 0.25 * side, MOTH_HOVER + 1.0 - drop],
    to: [2.2, 0.9 * side, MOTH_HOVER + 1.9 - drop],
    index: 27,
  }));
}

/**
 * A moth of the snowfields as wide as a hand is long: a white furred body,
 * broad pale forewings of frost blue with a dark eyespot each, smaller
 * hindwings, and feathered antennae. It gives off a cold light of its own,
 * which the tile sets on each frame.
 */
export const FROST_MOTH: Beast<MothPart> = {
  id: "frost-moth",
  name: "Frost Moth",
  size: 1.5,
  topPx: 14,
  trunk: (pose) => {
    const drop = MOTH_DROP_PX[mothQuarter(pose)]!;
    return [
      { part: "fur", at: [-1.0, 0, MOTH_HOVER + 0.3 - drop], radii: [1.1, 0.55, 0.55] },
      { part: "fur", at: [0.4, 0, MOTH_HOVER + 0.6 - drop], radii: [0.7, 0.6, 0.6] },
      { part: "fur", at: [1.2, 0, MOTH_HOVER + 0.7 - drop], radii: [0.45, 0.45, 0.45] },
    ];
  },
  sheets: (pose) => mothWings(pose),
  strokes: (pose) => mothAntennae(pose),
  ...NO_LEGS,
  fur: "fur",
  footPart: "fur",
  shade: (part, band) => {
    if (part === "fur") return [25, 22, 7][band]!;
    if (part === "hindwing") return [30, 24, 23][band]!;
    if (part === "eyespot") return 7;
    return [29, 30, 24][band]!;
  },
  marks: (pose) => {
    const deg = MOTH_BEAT[mothQuarter(pose)]!;
    return SIDES.map((side): Mark => {
      const root: Vec3 = [0.3, 0.4 * side, MOTH_HOVER + 0.6];
      return { at: wingPoint(root, side, deg, 2.6, 0.4), index: 7, side: [0, 0, 1] };
    });
  },
  stepMs: 70,
  poses: MOTH_DROP_PX.map((dropPx, quarter) => ({
    swing: [0, 0, 0, 0],
    dropPx,
    lifts: false,
    phase: quarter / MOTH_QUARTERS,
  })),
  walk: [0, 1, 2, 3],
  lines: 1,
  frame: { cells: 4, base: 2 },
};

type PeatPart = "hide" | "peat" | "rope" | "reed" | "face";

/** Short, bowed legs, sunk into the stride, the feet dragged. */
const PEAT_LEG_PLANTED: Bone[] = [
  [0, 5.6, 1.0],
  [0.45, 3.1, 0.85],
  [-0.1, 0.8, 0.75],
  [0.8, 0.5, 0.7],
];
const PEAT_LEG_FOLDED: Bone[] = [
  [0, 5.6, 1.0],
  [0.9, 3.4, 0.85],
  [0.2, 1.2, 0.75],
  [1.0, 1.0, 0.7],
];

/** Long arms hanging low in front, the hands near the knees. */
const PEAT_ARM_PLANTED: Bone[] = [
  [0, 9.4, 0.9],
  [0.9, 7.2, 0.75],
  [1.6, 5.0, 0.65],
  [1.8, 4.2, 0.75],
];
const PEAT_ARM_FOLDED: Bone[] = [
  [0, 9.4, 0.9],
  [1.1, 7.4, 0.75],
  [2.1, 5.5, 0.65],
  [2.3, 4.7, 0.75],
];

const PEAT_LIMBS: [number, number][] = [
  [0, 1.2],
  [0, -1.2],
  [0.6, 2.3],
  [0.6, -2.3],
];

/** Clods of peat still clinging to the hide, scattered over the back and shoulders. */
function clods(along: number, across: number, up: number): PeatPart | null {
  const n = Math.sin(along * 3.1 + up * 2.3) + Math.sin(across * 2.7 - up * 1.7);
  return n > 1.1 ? "peat" : null;
}

/** Reeds still growing out of the peat on its back and head. */
const PEAT_REEDS: Stroke[] = [
  { from: [-0.6, 0.6, 10.2], to: [-1.0, 0.8, 12.4], index: 16 },
  { from: [-0.4, -0.7, 10.0], to: [-0.9, -1.0, 11.8], index: 15 },
  { from: [0.9, 0.3, 11.4], to: [0.6, 0.5, 13.0], index: 16 },
];

/**
 * A body sunk in the bog before Wyrd, so the curse came too late to wake it
 * whole: leathered dark red-brown by the peat, hunched low, long arms hanging
 * in front, a frayed rope still round its neck, clods of peat on its back and
 * reeds growing out of them.
 */
export const PEAT_MAN: Beast<PeatPart> = {
  id: "peat-man",
  name: "Peat Man",
  size: 0.95,
  topPx: 14,
  trunk: [
    { part: "hide", at: [0, 0, 6.0], radii: [1.3, 1.8, 1.2], marking: clods },
    { part: "hide", at: [0.4, 0, 7.8], radii: [1.4, 2.0, 1.6], marking: clods },
    { part: "hide", at: [0.8, 0, 9.3], radii: [1.4, 2.3, 1.1], marking: clods },
    { part: "rope", at: [1.4, 0, 10.0], radii: [0.75, 0.75, 0.3], group: "head" },
    { part: "face", at: [1.9, 0, 10.6], radii: [1.1, 1.0, 1.05], group: "head" },
  ],
  legs: PEAT_LIMBS,
  hipUp: 5.6,
  thigh: 1.0,
  knee: 0.85,
  foot: 0.7,
  footShare: 0.25,
  fur: "hide",
  footPart: "hide",
  stride: 1.1,
  shade: (part, band) => {
    if (part === "peat") return [4, 1, 0][band]!;
    if (part === "rope") return [19, 18, 13][band]!;
    if (part === "face") return [18, 13, 11][band]!;
    return [11, 3, 2][band]!;
  },
  marks: [
    { at: [2.85, 0.4, 10.8], index: 0, side: [1, 0.3, 0.2] },
    { at: [2.85, -0.4, 10.8], index: 0, side: [1, -0.3, 0.2] },
  ],
  strokes: () => PEAT_REEDS,
  stepMs: 170,
  limb: jointedLimbs(
    PEAT_LIMBS,
    2,
    { planted: PEAT_LEG_PLANTED, folded: PEAT_LEG_FOLDED },
    { planted: PEAT_ARM_PLANTED, folded: PEAT_ARM_FOLDED },
  ),
  poses: bipedPoses(1.1, 0.6),
  walk: [1, 2, 3, 4],
  lines: 0.8,
};

type OlmPart = "skin" | "belly" | "gill" | "leg";

const OLM_LENGTH = 11;
const OLM_STEP = 0.5;
const OLM_BODY_UP = 0.8;

/** The body swims along the ground in an S, the bends travelling back down it as it goes. */
function olmSpine(u: number, pose: Pose): Vec3 {
  const phase = (pose.phase ?? 0) * 2 * Math.PI;
  const sway = pose.lifts ? 0.9 : 0.4;
  return [
    3.5 - u,
    sway * Math.min(1, u / 4) * Math.sin((2 * Math.PI * u) / 7 - phase),
    OLM_BODY_UP * Math.max(0.5, 1 - Math.max(0, u - 6) / 8),
  ];
}

function olmRadius(u: number): number {
  if (u < 1.2) return 0.65 + 0.2 * u;
  if (u < 6) return 0.88;
  return Math.max(0.15, 0.88 - (u - 6) * 0.14);
}

/** Four small legs far apart along the body, hardly more than stubs. */
function olmLegs(pose: Pose): Tube<OlmPart>[] {
  const moving = pose.lifts ? 1 : 0;
  return [1.6, 5.0].flatMap((u, pair) =>
    SIDES.map((side) => {
      const [along, across] = olmSpine(u, pose);
      const turn = 2 * Math.PI * ((pose.phase ?? 0) + ((pair + (side === 1 ? 0 : 1)) % 2) / 2);
      const swing = Math.sin(turn) * 0.5 * moving;
      return {
        points: [
          { at: [along, across + 0.4 * side, OLM_BODY_UP], r: 0.28 },
          { at: [along + swing, across + 1.4 * side, 0.2], r: 0.22 },
        ] as LimbPoint[],
        part: () => "leg",
        group: () => `leg ${pair} ${side}`,
      };
    }),
  );
}

/**
 * A blind cave olm, long and thin as an eel with four small legs: pale pink
 * skin with no eyes at all, a flat, rounded snout, and three feathery red
 * gills standing out either side of the head.
 */
export const CAVE_OLM: Beast<OlmPart> = {
  id: "cave-olm",
  name: "Cave Olm",
  size: 1,
  topPx: 5,
  trunk: (pose) => {
    const [along, across, up] = olmSpine(0, pose);
    return [
      {
        part: "skin",
        at: [along + 0.6, across, up],
        radii: [1.2, 0.75, 0.45],
        marking: (_a, _c, z) => (z < up - 0.2 ? "belly" : null),
        group: "head",
      },
    ];
  },
  tubes: (pose) => {
    const points = [];
    for (let u = 0; u <= OLM_LENGTH; u += OLM_STEP) {
      points.push({ at: olmSpine(u, pose), r: olmRadius(u) });
    }
    return [
      { points, part: () => "skin", group: () => "body" },
      ...olmLegs(pose),
    ] as Tube<OlmPart>[];
  },
  strokes: (pose) => {
    const [along, across, up] = olmSpine(0.4, pose);
    return SIDES.flatMap((side) =>
      [-0.3, 0, 0.3].map((back, i): Stroke => ({
        from: [along - back, across + 0.6 * side, up + 0.2],
        to: [along - back - 0.4, across + (1.4 + 0.1 * i) * side, up + 0.6 + 0.3 * i],
        index: 10,
      })),
    );
  },
  ...NO_LEGS,
  fur: "skin",
  footPart: "leg",
  shade: (part, band) => {
    if (part === "gill") return [10, 9, 3][band]!;
    if (part === "belly") return [18, 14, 8][band]!;
    if (part === "leg") return [14, 8, 8][band]!;
    return [28, 14, 8][band]!;
  },
  marks: [],
  stepMs: 110,
  poses: cyclePoses(0),
  walk: [1, 2, 3, 4],
  lines: 1,
};

export const WILD_BEASTS = [
  REED_HERON,
  GLASS_SCORPION,
  FROST_MOTH,
  PEAT_MAN,
  CAVE_OLM,
] as Beast<string>[];
