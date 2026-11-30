import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, LimbPoint, Mark, Pose, Sheet, Tube } from "./quadruped-caster";

const DEG = Math.PI / 180;
type Side = 1 | -1;
const SIDES: Side[] = [1, -1];

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

type VulturePart = "feather" | "wing" | "flight" | "ruff" | "head" | "beak" | "leg";

const QUARTERS = 4;
/** How far above level each wing is held at each quarter of a beat, in degrees: a slow beat with the tips held up. */
const VULTURE_BEAT = [38, 12, -12, 12];
/** The body bobs a pixel lower on the upstroke and rises on the downstroke. */
const VULTURE_DROP_PX = [1, 0, 0, 1];
const HOVER = 5;
const WING_SPAN = 6;
const FINGERS = 4;

function quarterOf(pose: Pose): number {
  return Math.round((pose.phase ?? 0) * QUARTERS) % QUARTERS;
}

/**
 * A broad wing straight out from the shoulder, bending up at the wrist: dark
 * coverts along the leading half and greyer flight feathers along the
 * trailing half. Four long primaries fan off the tip, which is what makes a
 * vulture's wing read as fingers at a distance.
 */
function vultureWing(pose: Pose, side: Side) {
  const deg = VULTURE_BEAT[quarterOf(pose)]! * DEG;
  const shoulder: Vec3 = [0.8, 1.1 * side, HOVER + 1.6];
  const out = (from: Vec3, angle: number, span: number, back = 0): Vec3 => [
    from[0] - back,
    from[1] + side * Math.cos(angle) * span,
    from[2] + Math.sin(angle) * span,
  ];
  const wrist = out(shoulder, deg * 0.6, WING_SPAN * 0.5);
  const tip = out(wrist, deg * 1.3, WING_SPAN * 0.45, 0.3);
  const lerp = (a: Vec3, b: Vec3, t: number): Vec3 => [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
  const back = (p: Vec3, by: number): Vec3 => [p[0] - by, p[1], p[2]];
  const group = `wing ${side}`;
  const skins: Sheet<VulturePart>[] = [
    {
      points: [shoulder, wrist, tip, back(tip, 1.0), back(wrist, 1.7), back(shoulder, 1.6)],
      r: 0.45,
      part: "wing",
      group,
    },
    {
      points: [
        back(shoulder, 1.6),
        back(wrist, 1.7),
        back(tip, 1.0),
        back(tip, 2.6),
        back(wrist, 3.4),
        back(shoulder, 3.1),
      ],
      r: 0.45,
      part: "flight",
      group,
    },
  ];
  const fingers: Tube<VulturePart>[] = Array.from({ length: FINGERS }, (_, i) => {
    const root = lerp(tip, back(tip, 2.6), i / (FINGERS - 1));
    return {
      points: [
        { at: root, r: 0.4 },
        { at: out(root, deg * 1.3, 2.4 - 0.3 * i, 0.5 * i), r: 0.28 },
      ],
      part: () => "flight",
      group: () => group,
    };
  });
  return { skins, fingers };
}

/** The legs hang under the body with the talons curled, and take the beat's bob with it. */
function vultureLegs(pose: Pose): Tube<VulturePart>[] {
  const drop = VULTURE_DROP_PX[quarterOf(pose)]!;
  return SIDES.map((side) => ({
    points: [
      { at: [-0.3, 0.6 * side, HOVER + 0.4 - drop], r: 0.45 },
      { at: [-0.5, 0.7 * side, HOVER - 1.6 - drop], r: 0.3 },
      { at: [-0.1, 0.7 * side, HOVER - 2.1 - drop], r: 0.35 },
    ] as LimbPoint[],
    part: () => "leg",
    group: () => `leg ${side}`,
  }));
}

/**
 * A desert vulture in flight: a dark brown body under broad wings fingered at
 * the tips, a short fanned tail, a white ruff, and a bare red head on a thin
 * neck with a pale hooked beak. It hovers like the bat, beating in the same
 * four frames whether it stands or moves.
 */
export const DUNE_VULTURE: Beast<VulturePart> = {
  id: "dune-vulture",
  name: "Dune Vulture",
  size: 1.1,
  topPx: 16,
  trunk: [
    { part: "feather", at: [-2.6, 0, HOVER + 1.2], radii: [1.4, 1.2, 0.45], group: "tail" },
    { part: "feather", at: [-0.2, 0, HOVER + 1.4], radii: [2.2, 1.45, 1.3] },
    { part: "ruff", at: [1.7, 0, HOVER + 2.1], radii: [0.95, 1.2, 0.95] },
    { part: "head", at: [2.5, 0, HOVER + 2.7], radii: [0.55, 0.45, 0.6], group: "head" },
    { part: "head", at: [3.1, 0, HOVER + 2.9], radii: [0.75, 0.6, 0.6], group: "head" },
    { part: "beak", at: [3.9, 0, HOVER + 2.7], radii: [0.5, 0.3, 0.35], group: "head" },
  ],
  tubes: (pose) => [
    ...SIDES.flatMap((side) => vultureWing(pose, side).fingers),
    ...vultureLegs(pose),
  ],
  sheets: (pose) => SIDES.flatMap((side) => vultureWing(pose, side).skins),
  ...NO_LEGS,
  fur: "feather",
  footPart: "leg",
  shade: (part, band) => {
    if (part === "ruff") return [27, 25, 22][band]!;
    if (part === "head") return [14, 9, 3][band]!;
    if (part === "beak") return [19, 18, 13][band]!;
    if (part === "leg") return [25, 22, 4][band]!;
    if (part === "wing") return [11, 8, 2][band]!;
    if (part === "flight") return [4, 1, 0][band]!;
    return [8, 4, 2][band]!;
  },
  marks: SIDES.map((side) => ({
    at: [3.3, 0.55 * side, HOVER + 3.1] as Vec3,
    index: 0,
    side: [0.3, side, 0.5] as Vec3,
  })),
  stepMs: 140,
  poses: VULTURE_DROP_PX.map((dropPx, quarter) => ({
    swing: [0, 0, 0, 0],
    dropPx,
    lifts: false,
    phase: quarter / QUARTERS,
  })),
  walk: [0, 1, 2, 3],
  lines: 1,
  frame: { cells: 6, base: 3 },
};

type ToadPart = "skin" | "ember" | "belly" | "leg";

/** Cracks in the skin where the fire inside shows through: thin lines where two crossing waves meet. */
function cracks(along: number, across: number, up: number): ToadPart | null {
  const a = Math.sin(along * 2.1 + across * 1.3 + 0.4);
  const b = Math.sin(across * 2.6 - along * 0.9 + up * 1.1);
  if (up < 1.4) return "belly";
  return Math.abs(a + b) < 0.45 ? "ember" : null;
}

/** How high the toad is off the ground at each frame of a hop: crouched, pushing off, at the top, landing. */
const TOAD_HOP = [0, 1.2, 2.2, 0.9];

function toadHop(pose: Pose): number {
  if (!pose.lifts) return 0;
  return TOAD_HOP[Math.round((pose.phase ?? 0) * 4) % 4]!;
}

/** Tucked, the hind legs are fat haunches beside the body; in the air they kick out straight behind it. */
function toadHindLegs(pose: Pose): { haunches: Ellipsoid<ToadPart>[]; kicks: Tube<ToadPart>[] } {
  const hop = toadHop(pose);
  if (hop < 1) {
    return {
      haunches: SIDES.flatMap((side) => [
        {
          part: "skin",
          at: [-1.1, 1.7 * side, 1.3 + hop],
          radii: [1.4, 0.85, 1.0],
          marking: cracks,
        },
        { part: "leg", at: [-0.1, 2.2 * side, 0.35 + hop], radii: [1.0, 0.65, 0.35] },
      ]),
      kicks: [],
    };
  }
  return {
    haunches: [],
    kicks: SIDES.map((side) => ({
      points: [
        { at: [-1.0, 1.4 * side, 1.6 + hop], r: 0.85 },
        { at: [-2.4, 1.6 * side, 1.0 + hop], r: 0.6 },
        { at: [-3.4, 1.3 * side, 0.6 + hop], r: 0.5 },
      ],
      part: () => "leg",
      group: () => `leg ${side}`,
    })),
  };
}

/**
 * A squat black toad as big as a cat, its warty skin split by cracks that glow
 * orange with the fire inside it, a pale red belly and yellow eyes on top of
 * a wide head. It goes about in hops: crouched, pushing off, in the air with
 * its hind legs kicked out behind it, and landing.
 */
export const CINDER_TOAD: Beast<ToadPart> = {
  id: "cinder-toad",
  name: "Cinder Toad",
  size: 1.15,
  topPx: 10,
  trunk: (pose) => {
    const hop = toadHop(pose);
    return [
      ...toadHindLegs(pose).haunches,
      { part: "skin", at: [0, 0, 2.2 + hop], radii: [2.2, 1.9, 1.5], marking: cracks },
      { part: "skin", at: [1.8, 0, 2.5 + hop], radii: [1.3, 1.65, 1.05], marking: cracks },
      ...SIDES.map((side): Ellipsoid<ToadPart> => ({
        part: "skin",
        at: [2.0, 0.85 * side, 3.4 + hop],
        radii: [0.5, 0.5, 0.45],
        group: "head",
      })),
    ];
  },
  tubes: (pose) => {
    const hop = toadHop(pose);
    const reach = hop > 0 && hop < 2 ? 0.7 : 0;
    return [
      ...toadHindLegs(pose).kicks,
      ...SIDES.map((side): Tube<ToadPart> => ({
        points: [
          { at: [1.4, 1.2 * side, 1.9 + hop], r: 0.5 },
          { at: [2.0 + reach, 1.7 * side, 0.9 + hop], r: 0.4 },
          { at: [2.4 + reach, 1.8 * side, Math.max(0.3, hop * 0.4)], r: 0.45 },
        ],
        part: () => "leg",
        group: () => `arm ${side}`,
      })),
    ];
  },
  ...NO_LEGS,
  fur: "skin",
  footPart: "leg",
  shade: (part, band) => {
    if (part === "ember") return [19, 17, 12][band]!;
    if (part === "belly") return [11, 3, 3][band]!;
    if (part === "leg") return [8, 4, 1][band]!;
    return [8, 4, 1][band]!;
  },
  marks: (pose) =>
    SIDES.map((side): Mark => ({
      at: [2.35, 0.95 * side, 3.65 + toadHop(pose)],
      index: 19,
      side: [0.5, side, 0.6],
    })),
  stepMs: 130,
  poses: [
    { swing: [0, 0, 0, 0], dropPx: 0, lifts: false },
    ...[0, 1, 2, 3].map((i): Pose => ({
      swing: [0, 0, 0, 0],
      dropPx: 0,
      lifts: true,
      phase: i / 4,
    })),
  ],
  walk: [1, 2, 3, 4],
  lines: 1.2,
  frame: { cells: 3, base: 1 },
};

type SalamanderPart = "skin" | "spot" | "leg";

const SALAMANDER_STEP = 0.5;

type SalamanderSpec = {
  id: string;
  name: string;
  size: number;
  topPx: number;
  frame: { cells: number; base: number };
  stepMs: number;
  /** How many spots run down the back, alternating sides, from the neck. */
  spots: number;
  /** How much thicker than the matriarch's the body and head are; a hatchling is mostly head and belly. */
  girth: number;
  skin: [number, number, number];
  spot: [number, number, number];
};

const SALAMANDER_LENGTH = 13;
const SALAMANDER_NECK = 4.6;
const BODY_UP = 1.1;
const SHOULDER_U = 1.2;
const HIP_U = 4.6;

/** A lizard's body bends from side to side as it walks, the bends travelling back down the tail. */
function salamanderSpine(u: number, pose: Pose): Vec3 {
  const phase = (pose.phase ?? 0) * 2 * Math.PI;
  const sway = pose.lifts ? 0.9 : 0.45;
  const grows = Math.min(1, u / 6);
  return [
    SALAMANDER_NECK - u,
    sway * (0.3 + 0.7 * grows) * Math.sin((2 * Math.PI * u) / 9 - phase),
    BODY_UP * Math.max(0.35, 1 - Math.max(0, u - HIP_U) / 9),
  ];
}

function salamanderRadius(u: number, girth: number): number {
  if (u < 3) return girth * (0.95 + 0.25 * (u / 3));
  if (u < HIP_U + 0.5) return girth * 1.2;
  return Math.max(0.2, girth * 1.2 - (u - HIP_U - 0.5) * 0.135 * girth);
}

/**
 * Legs out to the sides and bent at the elbow, stepping in diagonal pairs:
 * the front right with the hind left. A leg swinging forward is lifted.
 */
function salamanderLegs(pose: Pose, girth: number): Tube<SalamanderPart>[] {
  const moving = pose.lifts ? 1 : 0;
  return [SHOULDER_U, HIP_U].flatMap((u, pair) =>
    SIDES.map((side) => {
      const [along, across] = salamanderSpine(u, pose);
      const turn = 2 * Math.PI * ((pose.phase ?? 0) + ((pair + (side === 1 ? 0 : 1)) % 2) / 2);
      const swing = (pair === 0 ? 0.5 : -0.4) + Math.sin(turn) * 1.0 * moving;
      const lift = Math.max(0, Math.cos(turn)) * 0.6 * moving;
      return {
        points: [
          { at: [along, across + 0.6 * girth * side, BODY_UP], r: 0.6 * girth },
          { at: [along + swing * 0.4, across + 2.4 * girth * side, BODY_UP + 0.6], r: 0.5 * girth },
          { at: [along + swing, across + 3.0 * girth * side, lift], r: 0.48 * girth },
        ],
        part: () => "leg",
        group: () => `leg ${pair} ${side}`,
      };
    }),
  );
}

/** Black, with bright spots down the back in two staggered rows and a pair behind the eyes. */
function salamanderTrunk(spec: SalamanderSpec, pose: Pose): Ellipsoid<SalamanderPart>[] {
  const [hAlong, hAcross, hUp] = salamanderSpine(0, pose);
  const spots: Ellipsoid<SalamanderPart>[] = Array.from({ length: spec.spots }, (_, i) => {
    const u = 0.6 + i * 1.15;
    const [along, across, up] = salamanderSpine(u, pose);
    const side = i % 2 === 0 ? 1 : -1;
    const r = salamanderRadius(u, spec.girth);
    return {
      part: "spot",
      at: [along, across + 0.4 * r * side, up + 0.8 * r],
      radii: [0.75 * spec.girth, 0.6 * spec.girth, 0.45 * spec.girth],
    };
  });
  return [
    ...spots,
    ...SIDES.map((side): Ellipsoid<SalamanderPart> => ({
      part: "spot",
      at: [hAlong + 0.9, hAcross + 0.55 * spec.girth * side, hUp + 0.65 * spec.girth],
      radii: [0.7 * spec.girth, 0.4 * spec.girth, 0.35 * spec.girth],
      group: "head",
    })),
    {
      part: "skin",
      at: [hAlong + 1.3, hAcross, hUp + 0.05],
      radii: [1.6 * spec.girth, 1.05 * spec.girth, 0.75 * spec.girth],
      group: "head",
    },
  ];
}

function salamander(spec: SalamanderSpec): Beast<SalamanderPart> {
  return {
    id: spec.id,
    name: spec.name,
    size: spec.size,
    topPx: spec.topPx,
    trunk: (pose) => salamanderTrunk(spec, pose),
    tubes: (pose) => {
      const points = [];
      for (let u = 0; u <= SALAMANDER_LENGTH; u += SALAMANDER_STEP) {
        points.push({ at: salamanderSpine(u, pose), r: salamanderRadius(u, spec.girth) });
      }
      return [
        { points, part: () => "skin", group: () => "body" },
        ...salamanderLegs(pose, spec.girth),
      ] as Tube<SalamanderPart>[];
    },
    ...NO_LEGS,
    fur: "skin",
    footPart: "leg",
    shade: (part, band) => (part === "spot" ? spec.spot : spec.skin)[band]!,
    marks: (pose) => {
      const [along, across, up] = salamanderSpine(0, pose);
      return SIDES.map((side): Mark => ({
        at: [
          along + 1.3 + 0.6 * spec.girth,
          across + 0.75 * spec.girth * side,
          up + 0.45 * spec.girth,
        ],
        index: 0,
        side: [0.3, side, 0.4],
      }));
    },
    stepMs: spec.stepMs,
    poses: [
      { swing: [0, 0, 0, 0], dropPx: 0, lifts: false },
      ...[0, 1, 2, 3].map((i): Pose => ({
        swing: [0, 0, 0, 0],
        dropPx: 0,
        lifts: true,
        phase: i / 4,
      })),
    ],
    walk: [1, 2, 3, 4],
    lines: 1,
    frame: spec.frame,
  };
}

/**
 * The fire salamander that guards a clutch on a lava shelf: long and low,
 * red-black so she stands off the basalt, with two rows of yellow-orange
 * spots down the back and a bright pair behind the eyes, splayed legs
 * stepping in diagonal pairs and the body bending from side to side as it
 * walks.
 */
export const SALAMANDER_MATRIARCH = salamander({
  id: "salamander-matriarch",
  name: "Salamander Matriarch",
  size: 1.3,
  topPx: 6,
  frame: { cells: 5, base: 2 },
  stepMs: 120,
  spots: 9,
  girth: 1,
  skin: [3, 2, 0],
  spot: [19, 17, 12],
});

/**
 * What hatches from a salamander egg: the matriarch at half her size, thicker
 * for its length, and still the orange of the egg it came from, with the
 * black only showing as spots. Being bright also keeps it from being lost
 * against the gorge at this size.
 */
export const SALAMANDER_HATCHLING = salamander({
  id: "salamander-hatchling",
  name: "Salamander Hatchling",
  size: 0.62,
  topPx: 5,
  frame: { cells: 3, base: 1 },
  stepMs: 80,
  spots: 4,
  girth: 1.35,
  skin: [17, 12, 9],
  spot: [4, 1, 0],
});

export const FIRE_BEASTS = [
  DUNE_VULTURE,
  CINDER_TOAD,
  SALAMANDER_MATRIARCH,
  SALAMANDER_HATCHLING,
] as Beast<string>[];
