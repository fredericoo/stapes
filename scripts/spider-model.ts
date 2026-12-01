import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Mark, Pose, Tube } from "./quadruped-caster";

type SpiderPart = "body" | "abdomen" | "marking" | "leg" | "band" | "fang";

/** The two halves of the body, along it and up from the ground, in model units before `size`. */
const HEAD_ALONG = 1.1;
const HEAD_UP = 1.2;
const HEAD_RADII: Vec3 = [0.95, 0.85, 0.65];
const ABDOMEN_ALONG = -1.5;
const ABDOMEN_UP = 1.7;
const ABDOMEN_RADII: Vec3 = [1.55, 1.3, 1.0];

/**
 * Each leg leaves the side of the head, rises to a knee at about the body's
 * height and comes down to a foot well out to the side. A knee held higher
 * leans up and left in the projection, so every leg drew as a streak towards
 * the south-east. The angles are from straight ahead.
 */
const LEG_ANGLES_DEG = [35, 70, 110, 150];
const LEG_ROOT_OUT = 0.7;
const KNEE_OUT = 2.8;
const KNEE_UP = 1.5;
const FOOT_OUT = 5.0;
const LEG_ROOT_R = 0.4;
const LEG_KNEE_R = 0.35;
const LEG_FOOT_R = 0.25;

/** How far a leg swings either side of its angle over a step, and how high its foot comes up as it swings forward. */
const STEP_SWING_DEG = 14;
const STEP_LIFT = 0.4;
const WALK_FRAMES = 4;

/** A short stripe of the band colour just below the knee, this far down the shin. */
const BAND_SHARE = 0.3;
const BANDED_SEGMENT = 1;

const DEG = Math.PI / 180;

type Side = 1 | -1;

/**
 * A spider walks on two sets of four legs in turn: the first and third on one
 * side with the second and fourth on the other. A set swinging forward is
 * lifted; the other is planted and pushing back.
 */
function stepOf(pair: number, side: Side, pose: Pose): { swing: number; lift: number } {
  const set = (pair + (side === 1 ? 0 : 1)) % 2;
  const turn = 2 * Math.PI * ((pose.phase ?? 0) + set / 2);
  const moving = pose.lifts ? 1 : 0;
  return {
    swing: Math.sin(turn) * STEP_SWING_DEG * DEG * moving,
    lift: Math.max(0, Math.cos(turn)) * STEP_LIFT * moving,
  };
}

/** Tubes sink with the body on the walk's drop, so a planted foot is raised by the drop to stay on the ground. */
function legOf(pair: number, side: Side, pose: Pose, drop: number): Vec3[] {
  const { swing, lift } = stepOf(pair, side, pose);
  const angle = LEG_ANGLES_DEG[pair]! * DEG + swing;
  const ahead = Math.cos(angle);
  const out = Math.sin(angle) * side;
  const at = (reach: number, up: number): Vec3 => [HEAD_ALONG + ahead * reach, out * reach, up];
  const foot = lift + drop;
  const bandOut = KNEE_OUT + (FOOT_OUT - KNEE_OUT) * BAND_SHARE;
  const bandUp = KNEE_UP + (foot - KNEE_UP) * BAND_SHARE;
  return [
    at(LEG_ROOT_OUT, HEAD_UP),
    at(KNEE_OUT, KNEE_UP),
    at(bandOut, bandUp),
    at(FOOT_OUT, foot),
  ];
}

function legTubes(pose: Pose, size: number): Tube<SpiderPart>[] {
  const drop = pose.dropPx / size;
  return LEG_ANGLES_DEG.flatMap((_, pair) =>
    ([1, -1] as Side[]).map((side) => {
      const [root, knee, band, foot] = legOf(pair, side, pose, drop);
      return {
        points: [
          { at: root!, r: LEG_ROOT_R },
          { at: knee!, r: LEG_KNEE_R },
          { at: band!, r: LEG_KNEE_R },
          { at: foot!, r: LEG_FOOT_R },
        ],
        part: (segment: number) => (segment === BANDED_SEGMENT ? "band" : "leg"),
        group: () => `leg ${pair} ${side}`,
      };
    }),
  );
}

/** A diamond down the middle of the abdomen's back, the way most spiders are marked. */
function diamond(along: number, across: number, up: number): SpiderPart | null {
  if (up < ABDOMEN_UP) return null;
  const fromMiddle = Math.abs(along - ABDOMEN_ALONG) / ABDOMEN_RADII[0];
  return Math.abs(across) < 0.55 * (1 - fromMiddle) ? "marking" : null;
}

const TRUNK: Ellipsoid<SpiderPart>[] = [
  {
    part: "abdomen",
    at: [ABDOMEN_ALONG, 0, ABDOMEN_UP],
    radii: ABDOMEN_RADII,
    marking: diamond,
    group: "abdomen",
  },
  { part: "body", at: [HEAD_ALONG, 0, HEAD_UP], radii: HEAD_RADII },
  { part: "fang", at: [2.0, 0.35, 0.8], radii: [0.4, 0.25, 0.4] },
  { part: "fang", at: [2.0, -0.35, 0.8], radii: [0.4, 0.25, 0.4] },
];

function eyes(index: number): Mark[] {
  return [0.35, -0.35].map((across) => ({
    at: [2.0, across, 1.6] as Vec3,
    index,
    side: [1, Math.sign(across) * 0.4, 0.5] as Vec3,
  }));
}

/**
 * A walk of four frames after the standing one, each a quarter of the way
 * further through the step. The body dips by `bobPx` on every other frame; a
 * pixel is a large share of the small spider, so its body stays level.
 */
function walkPoses(bobPx: number): Pose[] {
  return [
    { swing: [0, 0, 0, 0], dropPx: 0, lifts: false },
    ...Array.from({ length: WALK_FRAMES }, (_, i): Pose => ({
      swing: [0, 0, 0, 0],
      dropPx: (i % 2) * bobPx,
      lifts: true,
      phase: i / WALK_FRAMES,
    })),
  ];
}

type SpiderSpec = {
  id: string;
  name: string;
  size: number;
  topPx: number;
  frameCells: number;
  baseCell: number;
  shade: (part: SpiderPart, band: number) => number;
  eye: number;
  stepMs: number;
  bobPx: number;
};

function spider(spec: SpiderSpec): Beast<SpiderPart> {
  return {
    id: spec.id,
    name: spec.name,
    size: spec.size,
    topPx: spec.topPx,
    trunk: TRUNK,
    legs: [],
    hipUp: 0,
    thigh: 0,
    knee: 0,
    foot: 0,
    footShare: 0,
    fur: "leg",
    footPart: "leg",
    stride: 0,
    shade: spec.shade,
    marks: eyes(spec.eye),
    stepMs: spec.stepMs,
    poses: walkPoses(spec.bobPx),
    walk: [1, 2, 3, 4],
    tubes: (pose) => legTubes(pose, spec.size),
    lines: 2,
    frame: { cells: spec.frameCells, base: spec.baseCell },
  };
}

/**
 * A brown wood spider about the size of a cat: a mauve-brown body, a pale
 * diamond down its abdomen, orange bands on its legs and red eyes.
 */
export const SPIDER = spider({
  id: "spider",
  name: "Spider",
  size: 1.4,
  topPx: 10,
  frameCells: 3,
  baseCell: 1,
  shade: (part, band) => {
    if (part === "marking") return [18, 13, 11][band]!;
    if (part === "band") return [13, 11, 3][band]!;
    if (part === "fang") return 0;
    return [8, 4, 2][band]!;
  },
  eye: 10,
  stepMs: 90,
  bobPx: 0,
});

/**
 * Twice the spider's size and black-grey rather than brown, with a red
 * hourglass on its back, red bands on its legs and red eyes.
 */
export const GIANT_SPIDER = spider({
  id: "giant-spider",
  name: "Giant Spider",
  size: 2.6,
  topPx: 20,
  frameCells: 5,
  baseCell: 2,
  shade: (part, band) => {
    if (part === "marking") return [10, 9, 3][band]!;
    if (part === "band") return [9, 3, 2][band]!;
    if (part === "fang") return 0;
    return [22, 4, 1][band]!;
  },
  eye: 10,
  stepMs: 110,
  bobPx: 1,
});
