import { type Bone, jointedLimbs } from "./jointed-limbs";
import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Pose, Stroke, Tube } from "./quadruped-caster";

const DEG = Math.PI / 180;
const WALK_FRAMES = 4;
type Side = 1 | -1;
const SIDES: Side[] = [1, -1];

export const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

/** The standing frame, then four frames a quarter of a step apart. */
export function cyclePoses(dropEvery: number): Pose[] {
  return [
    { swing: [0, 0, 0, 0], dropPx: 0, lifts: false },
    ...Array.from({ length: WALK_FRAMES }, (_, i): Pose => ({
      swing: [0, 0, 0, 0],
      dropPx: dropEvery > 0 && i % dropEvery === 0 ? 1 : 0,
      lifts: true,
      phase: i / WALK_FRAMES,
    })),
  ];
}

export type LegSet = {
  anglesDeg: number[];
  rootOut: number;
  rootUp: number;
  kneeOut: number;
  kneeUp: number;
  footOut: number;
  r: [number, number, number];
  swingDeg: number;
  lift: number;
  /** How far a foot reaches further out and pulls back in through the step, for a walk to the side. */
  reachSwing?: number;
};

/**
 * Splayed legs that step in two alternating sets, the way `spider-model` walks:
 * a pair's legs on the two sides are in opposite sets, and so are neighbouring
 * pairs on one side. `rootUp` rises with `raise`, for a body lifted off the ground.
 */
export function splayedLegs<P extends string>(
  set: LegSet,
  pose: Pose,
  size: number,
  part: P,
  raise = 0,
): Tube<P>[] {
  const drop = pose.dropPx / size;
  const moving = pose.lifts ? 1 : 0;
  return set.anglesDeg.flatMap((deg, pair) =>
    SIDES.map((side) => {
      const turn = 2 * Math.PI * ((pose.phase ?? 0) + ((pair + (side === 1 ? 0 : 1)) % 2) / 2);
      const angle = (deg + Math.sin(turn) * set.swingDeg * moving) * DEG;
      const lift = Math.max(0, Math.cos(turn)) * set.lift * moving;
      const reach = set.footOut + Math.sin(turn) * (set.reachSwing ?? 0) * moving;
      const at = (reach: number, up: number): Vec3 => [
        Math.cos(angle) * reach,
        Math.sin(angle) * side * reach,
        up,
      ];
      return {
        points: [
          { at: at(set.rootOut, set.rootUp + raise), r: set.r[0] },
          { at: at(set.kneeOut, set.kneeUp + raise), r: set.r[1] },
          { at: at(reach, lift + drop), r: set.r[2] },
        ],
        part: () => part,
        group: () => `leg ${pair} ${side}`,
      };
    }),
  );
}

type CrabPart = "shell" | "leg" | "claw" | "pot" | "rim";

const CRAB_LEGS: LegSet = {
  anglesDeg: [65, 95, 125],
  rootOut: 1.3,
  rootUp: 1.4,
  kneeOut: 2.7,
  kneeUp: 1.9,
  footOut: 3.9,
  r: [0.4, 0.33, 0.25],
  swingDeg: 4,
  lift: 0.5,
  reachSwing: 0.8,
};

/** Each claw on an arm out from the front of the body, held up while it stands and lower while it scuttles. */
function crabClaws(pose: Pose): { arms: Tube<CrabPart>[]; pincers: Ellipsoid<CrabPart>[] } {
  const raised = pose.lifts ? 0 : 0.9;
  const arms: Tube<CrabPart>[] = [];
  const pincers: Ellipsoid<CrabPart>[] = [];
  for (const side of SIDES) {
    const hand: Vec3 = [2.9, 1.6 * side, 1.7 + raised];
    arms.push({
      points: [
        { at: [1.1, 1.4 * side, 1.4], r: 0.45 },
        { at: [2.0, 2.3 * side, 1.5 + raised / 2], r: 0.4 },
        { at: hand, r: 0.45 },
      ],
      part: () => "leg",
      group: () => `claw ${side}`,
    });
    pincers.push(
      { part: "claw", at: hand, radii: [0.95, 0.65, 0.6], group: `claw ${side}` },
      {
        part: "claw",
        at: [hand[0] + 0.9, hand[1] - 0.25 * side, hand[2] + 0.25],
        radii: [0.6, 0.35, 0.35],
        group: `claw ${side}`,
      },
    );
  }
  return { arms, pincers };
}

/** A point of a crab drawn claws-forward, turned so the claws face to the right of the way it walks. */
function sideways([forward, side, up]: Vec3): Vec3 {
  return [-side, forward, up];
}

/**
 * A crab walks sideways, so a facing is the way it moves and its claws point
 * a quarter turn to the right of it: walking north it faces east, walking
 * east it faces south. Every part is modelled claws-forward and turned here.
 */
function walksSideways<P extends string>(beast: Beast<P>): Beast<P> {
  const turnTube = (tube: Tube<P>): Tube<P> => ({
    ...tube,
    points: tube.points.map((point) => ({ ...point, at: sideways(point.at) })),
  });
  const turnEllipsoid = (piece: Ellipsoid<P>): Ellipsoid<P> => ({
    ...piece,
    at: sideways(piece.at),
    radii: [piece.radii[1], piece.radii[0], piece.radii[2]],
  });
  const trunk = beast.trunk;
  const marks = beast.marks;
  return {
    ...beast,
    trunk: (pose) => (typeof trunk === "function" ? trunk(pose) : trunk).map(turnEllipsoid),
    tubes: (pose) => (beast.tubes?.(pose) ?? []).map(turnTube),
    strokes: (pose) =>
      (beast.strokes?.(pose) ?? []).map((stroke) => ({
        ...stroke,
        from: sideways(stroke.from),
        to: sideways(stroke.to),
      })),
    marks: (pose) =>
      (typeof marks === "function" ? marks(pose) : marks).map((mark) => ({
        ...mark,
        at: sideways(mark.at),
        side: sideways(mark.side),
      })),
  };
}

/**
 * A shore crab about the size of a cat, wearing a dented iron pot from the
 * wreck as its shell: a wide red body under the pot, two raised claws, three
 * splayed legs a side and eyes on stalks. The pot is what it drops.
 */
export const WRECK_CRAB: Beast<CrabPart> = walksSideways({
  id: "wreck-crab",
  name: "Wreck Crab",
  size: 1.35,
  topPx: 8,
  trunk: (pose) => [
    ...crabClaws(pose).pincers,
    { part: "shell", at: [0.3, 0, 1.5], radii: [1.6, 2.2, 0.95] },
    {
      part: "pot",
      at: [-0.4, 0, 2.2],
      radii: [1.85, 1.95, 1.85],
      marking: (_along, _across, up) => (up < 2.55 ? "rim" : null),
      group: "pot",
    },
  ],
  ...NO_LEGS,
  fur: "leg",
  footPart: "leg",
  shade: (part, band) => {
    if (part === "pot") return [25, 22, 4][band]!;
    if (part === "rim") return [22, 4, 0][band]!;
    if (part === "claw") return [12, 10, 9][band]!;
    return [10, 9, 3][band]!;
  },
  tubes: (pose) => [
    ...crabClaws(pose).arms,
    ...splayedLegs(CRAB_LEGS, pose, 1.35, "leg" as CrabPart),
  ],
  strokes: () =>
    SIDES.map((side) => ({ from: [1.5, 0.6 * side, 1.9], to: [1.75, 0.7 * side, 2.9], index: 9 })),
  marks: () => [
    ...SIDES.map((side) => ({
      at: [1.8, 0.7 * side, 3.1] as Vec3,
      index: 0,
      side: [0, 0, 1] as Vec3,
      free: true,
    })),
    { at: [-1.0, 0.7, 3.6], index: 27, side: [0, 0.3, 1] },
  ],
  stepMs: 80,
  poses: cyclePoses(2),
  walk: [1, 2, 3, 4],
  lines: 1.2,
  frame: { cells: 3, base: 1 },
});

type EelPart = "skin" | "spot" | "belly" | "mouth";

const EEL_LENGTH = 15;
const EEL_STEP = 0.6;
/** Where the neck goes under, counted along the body from the head. */
const EEL_NECK = 4.5;

/**
 * The spine of a moray rising out of deep water: the neck stands up out of the
 * surface with the head on top of it, and behind it the body rolls along
 * under the surface in a wave whose crests break it. A point below the ground
 * is not drawn, which is what hides the rest.
 */
function eelSpine(u: number, pose: Pose, raise: number): Vec3 {
  const phase = (pose.phase ?? 0) * 2 * Math.PI;
  const neck = Math.max(0, 1 - u / EEL_NECK);
  const wave = Math.sin((2 * Math.PI * (u - EEL_NECK)) / 6 - phase);
  const behind = Math.min(1, Math.max(0, (u - EEL_NECK + 1) / 2));
  return [
    2 - 0.7 * u,
    1.1 * Math.sin((2 * Math.PI * u) / 9 - phase) * Math.min(1, u / EEL_NECK),
    raise * neck * neck * (3 - 2 * neck) + behind * (1.5 * wave - 1.5),
  ];
}

function eelRadius(u: number): number {
  return 1.35 - 0.8 * (u / EEL_LENGTH);
}

function eelBody(pose: Pose, raise: number): Tube<EelPart> {
  const points = [];
  for (let u = 0.5; u <= EEL_LENGTH; u += EEL_STEP) {
    points.push({ at: eelSpine(u, pose, raise), r: eelRadius(u) });
  }
  return {
    points,
    part: (segment) => (segment % 4 === 2 ? "spot" : "skin"),
    group: () => "body",
  };
}

/** A moray holds its jaws open as it breathes, wider while it is standing its ground. */
function eelHead(pose: Pose, raise: number): Ellipsoid<EelPart>[] {
  const [along, across, up] = eelSpine(0, pose, raise);
  const gape = pose.lifts ? 0.35 : 0.6;
  return [
    {
      part: "mouth",
      at: [along + 1.6, across, up - 0.3],
      radii: [1.3, 0.8, 0.5 + gape / 2],
      group: "head",
    },
    {
      part: "belly",
      at: [along + 1.4, across, up - 0.55 - gape],
      radii: [1.5, 0.9, 0.45],
      group: "head",
    },
    {
      part: "skin",
      at: [along + 0.9, across, up + 0.3],
      radii: [1.9, 1.2, 0.95],
      marking: (a, _c, z) => (a > along + 1.8 && z < up + 0.05 ? "mouth" : null),
      group: "head",
    },
  ];
}

const EEL_RAISE = { standing: 6, swimming: 4 };
const eelRaise = (pose: Pose) => (pose.lifts ? EEL_RAISE.swimming : EEL_RAISE.standing);

/**
 * A green moray as long as two cells, mottled yellow, that lives only in
 * deep water. All a player sees is the neck and gaping head reared out of
 * the surface and the coils rolling behind it; anything under the surface
 * is below the ground plane, which the cast never draws.
 */
export const SURF_EEL: Beast<EelPart> = {
  id: "surf-eel",
  name: "Surf Eel",
  size: 1,
  topPx: 9,
  trunk: (pose) => eelHead(pose, eelRaise(pose)),
  tubes: (pose) => [eelBody(pose, eelRaise(pose))],
  ...NO_LEGS,
  fur: "skin",
  footPart: "skin",
  shade: (part, band) => {
    if (part === "spot") return [21, 20, 15][band]!;
    if (part === "belly") return [21, 20, 20][band]!;
    if (part === "mouth") return [9, 3, 3][band]!;
    return [15, 6, 1][band]!;
  },
  marks: (pose) => {
    const [along, across, up] = eelSpine(0, pose, eelRaise(pose));
    const gape = pose.lifts ? 0.35 : 0.6;
    return [
      ...SIDES.map((side) => ({
        at: [along + 1.4, across + 1.0 * side, up + 0.7] as Vec3,
        index: 19,
        side: [0.3, side, 0.6] as Vec3,
      })),
      ...[2.0, 2.6].map((ahead) => ({
        at: [along + ahead, across, up - 0.6 - gape / 2] as Vec3,
        index: 28,
        side: [1, 0, 0.3] as Vec3,
      })),
    ];
  },
  stepMs: 120,
  poses: cyclePoses(0),
  walk: [1, 2, 3, 4],
  lines: 1.5,
};

type MimicPart = "leg";

/** How far the box rises off the ground on its legs while it walks, in pixels; the walk's drop takes one off. */
export const MIMIC_LIFT_PX = 2;

/**
 * How far the lid stands open in each frame, in degrees: a gnaw of open,
 * half shut, shut and half open, the first four frames standing still and
 * the last four as it walks. Shut, the mimic is the box's own art on legs.
 * Wide open stays well past 45 degrees: near it the lid is edge-on to the
 * view facing south or east, and only its thickness shows.
 */
export const MIMIC_LID_DEG = [62, 28, 0, 28, 58, 26, 0, 26];

/** The frames it plays standing still: a gnaw on the spot. */
export const MIMIC_GNAW = [0, 1, 2, 3];

/**
 * The box sinks a pixel on the half-shut frames and never on the shut one:
 * sunk, the box covers its feet, and shut it has to read as the box on legs.
 */
const GNAW_POSES: Pose[] = [0, 1, 0, 1].map((dropPx) => ({
  swing: [0, 0, 0, 0],
  dropPx,
  lifts: false,
}));
const WALK_POSES: Pose[] = cyclePoses(0)
  .slice(1)
  .map((pose, i) => ({ ...pose, dropPx: i % 2 }));

const MIMIC_LEGS: LegSet = {
  anglesDeg: [50, 130],
  rootOut: 1.2,
  rootUp: 0.7,
  kneeOut: 3.4,
  kneeUp: 1.8,
  footOut: 4.6,
  r: [0.65, 0.55, 0.45],
  swingDeg: 16,
  lift: 0.6,
};

/**
 * Salvage that bites, once it has been found out. Only its legs are cast
 * here: the box is `wooden-box`'s own art, put together over them by
 * `scripts/mimic-art.ts`, so its sides stay the box's sides, up on its legs
 * and gnawing in every frame.
 */
export const CRATE_MIMIC: Beast<MimicPart> = {
  id: "crate-mimic",
  name: "Crate Mimic",
  size: 1,
  topPx: 6,
  trunk: [],
  tubes: (pose) => splayedLegs(MIMIC_LEGS, pose, 1, "leg" as MimicPart, MIMIC_LIFT_PX),
  ...NO_LEGS,
  fur: "leg",
  footPart: "leg",
  shade: (_part, band) => [22, 8, 4][band]!,
  marks: [],
  stepMs: 60,
  poses: [...GNAW_POSES, ...WALK_POSES],
  walk: [4, 5, 6, 7],
  lines: 1.5,
};

type SailorPart = "skin" | "shirt" | "stripe" | "trousers" | "hair" | "weed";

/** Bare feet that drag: the knee barely lifts, and the foot scuffs forward close to the ground. */
const SAILOR_LEG_PLANTED: Bone[] = [
  [0, 6.4, 1.05],
  [0.35, 3.5, 0.85],
  [-0.1, 0.9, 0.7],
  [0.9, 0.55, 0.65],
];
const SAILOR_LEG_FOLDED: Bone[] = [
  [0, 6.4, 1.05],
  [0.9, 3.8, 0.85],
  [0.3, 1.4, 0.7],
  [1.1, 1.1, 0.65],
];

/** Arms held out in front at chest height, hands hanging from the wrists. */
const SAILOR_ARM_PLANTED: Bone[] = [
  [0, 10.6, 0.85],
  [1.5, 9.3, 0.7],
  [3.3, 8.9, 0.6],
  [4.0, 8.4, 0.65],
];
const SAILOR_ARM_FOLDED: Bone[] = [
  [0, 10.6, 0.85],
  [1.4, 9.6, 0.7],
  [3.2, 9.5, 0.6],
  [3.9, 9.0, 0.65],
];

/** Right leg, left leg, right arm, left arm. */
const SAILOR_LIMBS: [number, number][] = [
  [0, 1.15],
  [0, -1.15],
  [0.5, 2.3],
  [0.5, -2.3],
];

const SAILOR_STRIDE = 1.3;
const SAILOR_ARM_SWING = 0.5;
/** A shamble: a stride, then a pause with both feet down, then the other stride. */
const SAILOR_POSES: Pose[] = [
  { swing: [0.3, -0.2, 0, 0], dropPx: 0, lifts: false },
  {
    swing: [SAILOR_STRIDE, -SAILOR_STRIDE, -SAILOR_ARM_SWING, SAILOR_ARM_SWING],
    lift: [0, 0.2, 0, 0],
    dropPx: 1,
    lifts: true,
  },
  { swing: [-0.3, 0.3, 0, 0], lift: [0, 1, 0.6, 0], dropPx: 0, lifts: true },
  {
    swing: [-SAILOR_STRIDE, SAILOR_STRIDE, SAILOR_ARM_SWING, -SAILOR_ARM_SWING],
    lift: [0.2, 0, 0, 0],
    dropPx: 1,
    lifts: true,
  },
  { swing: [0.3, -0.3, 0, 0], lift: [1, 0, 0, 0.6], dropPx: 0, lifts: true },
];

/** Horizontal bands round the shirt, a sailor's stripes. */
function stripes(_along: number, _across: number, up: number): SailorPart | null {
  return Math.floor(up / 1.3) % 2 === 0 ? "stripe" : null;
}

const HEAD = "head";

/** The body bent forward from the hips, the head hanging ahead of the shoulders. */
const SAILOR_TRUNK: Ellipsoid<SailorPart>[] = [
  { part: "trousers", at: [0, 0, 6.6], radii: [1.25, 1.75, 1.2] },
  { part: "shirt", at: [0.35, 0, 8.6], radii: [1.3, 1.9, 1.6], marking: stripes },
  { part: "shirt", at: [0.6, 0, 10.0], radii: [1.25, 2.2, 1.0], marking: stripes },
  { part: "hair", at: [0.95, 0, 12.25], radii: [1.15, 1.15, 1.0], group: HEAD },
  { part: "skin", at: [1.45, 0, 11.6], radii: [1.1, 1.0, 1.15], group: HEAD },
];

/** Weed trailing from the shoulders and the hair, and down the back of the shirt. */
const SAILOR_WEED: Stroke[] = [
  { from: [0.9, 1.9, 10.6], to: [1.2, 2.0, 7.6], index: 16 },
  { from: [-0.4, -1.6, 10.4], to: [-0.6, -1.5, 7.0], index: 16 },
  { from: [1.5, 0.6, 12.6], to: [1.9, 0.9, 10.4], index: 6 },
  { from: [0.2, -0.5, 12.4], to: [-0.3, -0.6, 9.6], index: 6 },
];

/**
 * A sailor from a ship Wyrd sank before it reached the shore. He was never
 * an islander, so the loop did not wake him whole: grey-blue skin, a striped
 * shirt black with the sea, weed hanging off him, pale eyes that light up,
 * arms held out in front, and a slow shamble on bare feet.
 */
export const DROWNED_SAILOR: Beast<SailorPart> = {
  id: "drowned-sailor",
  name: "Drowned Sailor",
  size: 0.8,
  topPx: 12,
  trunk: SAILOR_TRUNK,
  legs: SAILOR_LIMBS,
  hipUp: 6.4,
  thigh: 1.05,
  knee: 0.85,
  foot: 0.65,
  footShare: 0.3,
  fur: "shirt",
  footPart: "skin",
  stride: SAILOR_STRIDE,
  shade: (part, band) => {
    if (part === "shirt") return [7, 5, 0][band]!;
    if (part === "stripe") return [28, 27, 25][band]!;
    if (part === "trousers") return [8, 4, 2][band]!;
    if (part === "hair") return [6, 1, 0][band]!;
    return [27, 25, 22][band]!;
  },
  marks: [
    { at: [2.45, 0.45, 11.85], index: 29, side: [1, 0.3, 0.2] },
    { at: [2.45, -0.45, 11.85], index: 29, side: [1, -0.3, 0.2] },
    { at: [0.3, 2.0, 10.7], index: 27, side: [0, 0.5, 1] },
    { at: [-0.3, 1.2, 10.9], index: 27, side: [0, 0.3, 1] },
  ],
  strokes: () => SAILOR_WEED,
  stepMs: 160,
  limb: jointedLimbs(
    SAILOR_LIMBS,
    2,
    { planted: SAILOR_LEG_PLANTED, folded: SAILOR_LEG_FOLDED },
    { planted: SAILOR_ARM_PLANTED, folded: SAILOR_ARM_FOLDED },
  ),
  poses: SAILOR_POSES,
  walk: [1, 2, 3, 4],
  lines: 0.8,
};

export const SHORE_BEASTS = [WRECK_CRAB, SURF_EEL, CRATE_MIMIC, DROWNED_SAILOR] as Beast<string>[];
