import path from "node:path";
import { PNG } from "pngjs";
import { CELL_SIZE } from "../app/lib/types";
import { normalise, type Vec3 } from "./limb-caster";
import { boxAround, boxCorners, inBox, round } from "./model-box";
import { castModel, writeCast } from "./model-caster";
import { paint, paletteRgba } from "./tileset-output";

/** Four cells square with the beast standing on the third, so its snout, tail and lean all fit. */
export const FRAME_CELLS = 4;
export const BASE_CELL = 2;
export const FRAME_PX = FRAME_CELLS * CELL_SIZE;
const OUTLINE = 0;

export type Facing = "n" | "e" | "s" | "w";
export const FACINGS: Facing[] = ["s", "n", "e", "w"];

/** The way a facing looks on the ground: x is east and y is south. */
const AHEAD: Record<Facing, [number, number]> = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
};

/** Along the beast, across it to its right, and up, from the middle of its cell on the ground, in pixels before `size`. */
export type Ellipsoid<P extends string> = {
  part: P;
  at: Vec3;
  radii: Vec3;
  /** Repaints a point of this ellipsoid as another part, for markings that follow the body. */
  marking?: (along: number, across: number, up: number) => P | null;
  /** Ellipsoids sharing a group are one piece to `lines`; the rest are the body. */
  group?: string;
  /** A ball inside it, seen through it: drawn as `part` wherever the line of sight from the surface passes through the ball. */
  core?: { at: Vec3; r: number; part: P };
};

type Four = [number, number, number, number];

/**
 * `swing` is how far along the beast each paw is from under its hip, in the
 * order of `legs`. `lift`, for a beast with jointed `limb`s, is how far each
 * leg is folded off the ground, from 0 planted to 1 tucked mid-swing.
 */
export type Pose = {
  swing: Four;
  dropPx: number;
  lifts: boolean;
  lift?: Four;
  /** For a beast whose body moves rather than its legs, how far through the walk cycle, from 0 to 1. */
  phase?: number;
  /** For a beast with no legs, how high it holds its head off the ground. */
  raise?: number;
};

/** A joint of a leg drawn as a chain, swept to the next joint with its radius blended between them. */
export type LimbPoint = { at: Vec3; r: number; paw?: boolean };

/**
 * A body with no legs, swept through `points` like a leg. `part` and `group`
 * are asked of each segment, so markings and `lines` can follow it.
 */
export type Tube<P extends string> = {
  points: LimbPoint[];
  part: (segment: number) => P;
  group: (segment: number) => string;
};

/** A flat piece `r` thick each side: a fan of triangles from its first point round the rest. */
export type Sheet<P extends string> = { points: Vec3[]; r: number; part: P; group: string };

/**
 * A line one pixel wide from `from` to `to`, for a feature thinner than a
 * pixel: a tube that thin is drawn as dots where it crosses the pixel grid
 * at a slant. It is drawn over the cast, where nothing nearer the viewer
 * covers it.
 */
export type Stroke = { from: Vec3; to: Vec3; index: number };

/**
 * `free` draws it over empty pixels too, for something thinner than the model
 * that sticks out of it: after the outline, or with `edged` before it, so the
 * outline runs round the mark as well.
 */
export type Mark = { at: Vec3; index: number; side: Vec3; free?: boolean; edged?: boolean };

type Hit<P extends string> = { part: P; normal: Vec3; group: string };

export type Beast<P extends string> = {
  id: string;
  name: string;
  /** The model, marks included, is drawn this many times larger; the walk still sinks it by a whole pixel. */
  size: number;
  topPx: number;
  /** Fixed, or worked out for each frame when the whole body moves. */
  trunk: Ellipsoid<P>[] | ((pose: Pose) => Ellipsoid<P>[]);
  /** Front right, front left, hind right, hind left. */
  legs: [number, number][];
  hipUp: number;
  thigh: number;
  knee: number;
  foot: number;
  /** How much of the lower leg, from the ground up, is drawn as foot. */
  footShare: number;
  fur: P;
  footPart: P;
  stride: number;
  shade: (part: P, band: number) => number;
  /** Pixels too small for the model, put on after the cast where the model has them: eyes, tusks. */
  marks: Mark[] | ((pose: Pose) => Mark[]);
  stepMs: number;
  /** Each leg as a chain of joints from the body to the paw, in place of the two-part leg the sizes above make. */
  limb?: (leg: number, pose: Pose, drop: number) => LimbPoint[];
  /** Its own frames, in place of the standing frame and two strides `posesFor` makes; the first is the standing one. */
  poses?: Pose[];
  /** The frames the walk plays, in order. */
  walk?: number[];
  /**
   * Draws the beast this many times longer along its body when it faces one of
   * these ways. Facing south or east it walks towards the viewer, and the
   * projection lays its length over its height until it reads as a short lump.
   */
  stretch?: Partial<Record<Facing, number>>;
  /**
   * Draws the outline colour where one piece (the body, a group of the trunk,
   * a leg) is seen next to another at least this many pixels nearer the
   * viewer, as the yeti's lines are, and none where two pieces join.
   */
  lines?: number;
  /** Bodies swept along a line for each frame, drawn under the trunk and over the legs. */
  tubes?: (pose: Pose) => Tube<P>[];
  /** Flat pieces for each frame, drawn under the trunk and the tubes: a wing's membrane. */
  sheets?: (pose: Pose) => Sheet<P>[];
  /** Lines one pixel wide for each frame, drawn over the cast where it shows them. */
  strokes?: (pose: Pose) => Stroke[];
  /** Its frame, `cells` square with the beast standing on cell `base` from the top left, in place of four with the third. */
  frame?: Frame;
  /**
   * A surface turned to reflect the light at the viewer by more than this,
   * from 0 to 1, is shaded as band 3: the shine on something wet.
   */
  gloss?: number;
  /** Its 3D body has no dark edge round it, for something that is a light. */
  bare?: boolean;
};

export type Frame = { cells: number; base: number };

const DEFAULT_FRAME: Frame = { cells: FRAME_CELLS, base: BASE_CELL };

export function frameOf<P extends string>(beast: Beast<P>): Frame & { px: number } {
  const frame = beast.frame ?? DEFAULT_FRAME;
  return { ...frame, px: frame.cells * CELL_SIZE };
}

export function trunkOf<P extends string>(beast: Beast<P>, pose: Pose): Ellipsoid<P>[] {
  return typeof beast.trunk === "function" ? beast.trunk(pose) : beast.trunk;
}

export function marksOf<P extends string>(beast: Beast<P>, pose: Pose): Mark[] {
  return typeof beast.marks === "function" ? beast.marks(pose) : beast.marks;
}

/** The walk's one-pixel sink in model units. */
export function dropOf<P extends string>(beast: Beast<P>, pose: Pose): number {
  return pose.dropPx / beast.size;
}

export function posesOf<P extends string>(beast: Beast<P>): Pose[] {
  return beast.poses ?? posesFor(beast.stride);
}

export function walkOf<P extends string>(beast: Beast<P>): number[] {
  return beast.walk ?? [0, 1, 0, 2];
}

/**
 * The standing frame is also the walk's passing frame: one front foot a little
 * ahead of the other and the hind pair staggered the other way. The two
 * strides move a front leg with the hind leg on the other side, and the body
 * sinks a pixel on each, which the planted legs take up.
 */
export function posesFor(stride: number): Pose[] {
  return [
    { swing: [0.5, -0.3, -0.5, 0.3], dropPx: 0, lifts: false },
    { swing: [stride, -stride, -stride, stride], dropPx: 1, lifts: true },
    { swing: [-stride, stride, stride, -stride], dropPx: 1, lifts: true },
  ];
}

/** A joint as [along from under the hip or shoulder, height above the ground, radius]. */
export type Bone = [number, number, number];

type Gait = { planted: Bone[]; folded: Bone[] };

/**
 * A `limb` from two shapes of each leg. The shape blends from planted to
 * folded by the leg's `lift`, then the whole leg swings about its top joint so
 * the paw lands `swing` ahead. The walk's drop squashes it towards the ground,
 * so a planted paw stays down while the body sinks.
 */
export function jointedLimb(legs: [number, number][], gaits: { front: Gait; hind: Gait }) {
  return (leg: number, pose: Pose, drop: number): LimbPoint[] => {
    const [along, across] = legs[leg]!;
    const { planted, folded } = leg < 2 ? gaits.front : gaits.hind;
    const t = pose.lift?.[leg] ?? 0;
    const [rootAlong, rootUp] = planted[0]!;
    const angle = Math.atan2(pose.swing[leg]!, rootUp);
    const squash = (rootUp - drop) / rootUp;
    return planted.map((bone, i) => {
      const other = folded[i]!;
      const dx = bone[0] + (other[0] - bone[0]) * t - rootAlong;
      const dz = bone[1] + (other[1] - bone[1]) * t - rootUp;
      const swungX = dx * Math.cos(angle) - dz * Math.sin(angle);
      const swungZ = dx * Math.sin(angle) + dz * Math.cos(angle);
      const at: Vec3 = [along + rootAlong + swungX, across, (rootUp + swungZ) * squash];
      return { at, r: bone[2], paw: i === planted.length - 1 };
    });
  };
}

const LANDING_LIFT = 0.3;
const PASSING = 0.4;

/**
 * A trot for a beast with jointed legs: each diagonal pair lands `stride`
 * ahead together, then passes under the body planted while the other pair
 * swings through folded. The body is a pixel lower on the landings. The first
 * frame stands on `standing`, and the walk plays the other four in order.
 */
export function trotPoses(stride: number, standing: Four): Pose[] {
  return [
    { swing: standing, dropPx: 0, lifts: false },
    {
      swing: [stride, -stride, -stride, stride],
      lift: [0, LANDING_LIFT, LANDING_LIFT, 0],
      dropPx: 1,
      lifts: true,
    },
    { swing: [-PASSING, PASSING, PASSING, -PASSING], lift: [0, 1, 1, 0], dropPx: 0, lifts: true },
    {
      swing: [-stride, stride, stride, -stride],
      lift: [LANDING_LIFT, 0, 0, LANDING_LIFT],
      dropPx: 1,
      lifts: true,
    },
    { swing: [PASSING, -PASSING, -PASSING, PASSING], lift: [1, 0, 0, 1], dropPx: 0, lifts: true },
  ];
}

/** A leg swung back is pushing off: its foot is just off the ground, a front leg bends forward at the wrist and a hind leg back at the hock. */
const FOOT_LIFT = 0.8;
const FRONT_FOLD = 0.8;
const HIND_FOLD = 0.9;
const HIND_REST_FOLD = 0.3;

type Joint = { hip: Vec3; knee: Vec3; foot: Vec3 };

export function jointOf<P extends string>(beast: Beast<P>, leg: number, pose: Pose): Joint {
  const [along, across] = beast.legs[leg]!;
  const swing = pose.swing[leg]!;
  const front = leg < 2;
  const lifted = pose.lifts && swing < 0;
  const hip: Vec3 = [along, across, beast.hipUp - dropOf(beast, pose)];
  const foot: Vec3 = [along + swing, across, lifted ? FOOT_LIFT : 0];
  const fold = front ? (lifted ? FRONT_FOLD : 0) : -(lifted ? HIND_FOLD : HIND_REST_FOLD);
  const knee: Vec3 = [(hip[0] + foot[0]) / 2 + fold, across, (hip[2] + foot[2]) / 2];
  return { hip, knee, foot };
}

/**
 * Where `p` lies within the tapered tube from `a` to `b`, whose radius runs
 * from `radiusA` to `radiusB`: the offset from the axis and how far along it,
 * from 0 at `a` to 1 at `b`, or null outside. It allocates only on a hit,
 * since nearly every call on a ray misses.
 */
function inSegment(
  p: Vec3,
  a: Vec3,
  b: Vec3,
  radiusA: number,
  radiusB: number,
): { off: Vec3; t: number } | null {
  const d0 = b[0] - a[0];
  const d1 = b[1] - a[1];
  const d2 = b[2] - a[2];
  const rel0 = p[0] - a[0];
  const rel1 = p[1] - a[1];
  const rel2 = p[2] - a[2];
  const lengthSq = d0 ** 2 + d1 ** 2 + d2 ** 2;
  const t = Math.max(0, Math.min(1, (rel0 * d0 + rel1 * d1 + rel2 * d2) / lengthSq));
  const off0 = rel0 - d0 * t;
  const off1 = rel1 - d1 * t;
  const off2 = rel2 - d2 * t;
  if (Math.sqrt(off0 * off0 + off1 * off1 + off2 * off2) > radiusA + (radiusB - radiusA) * t) {
    return null;
  }
  return { off: [off0, off1, off2], t };
}

function legHit<P extends string>(
  beast: Beast<P>,
  p: Vec3,
  joint: Joint,
): Omit<Hit<P>, "group"> | null {
  const upper = inSegment(p, joint.hip, joint.knee, beast.thigh, beast.knee);
  if (upper) return { part: beast.fur, normal: upper.off };
  if (p[2] < 0) return null;
  const lower = inSegment(p, joint.knee, joint.foot, beast.knee, beast.foot);
  if (!lower) return null;
  return { part: lower.t > 1 - beast.footShare ? beast.footPart : beast.fur, normal: lower.off };
}

function chainHit<P extends string>(
  beast: Beast<P>,
  p: Vec3,
  chain: LimbPoint[],
): Omit<Hit<P>, "group"> | null {
  for (let i = chain.length - 2; i >= 0; i--) {
    const a = chain[i]!;
    const b = chain[i + 1]!;
    const hit = inSegment(p, a.at, b.at, a.r, b.r);
    if (!hit) continue;
    return { part: b.paw && hit.t > 0.5 ? beast.footPart : beast.fur, normal: hit.off };
  }
  return null;
}

function tubeHit<P extends string>(p: Vec3, tube: Tube<P>): Hit<P> | null {
  const { points } = tube;
  for (let i = points.length - 2; i >= 0; i--) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const hit = inSegment(p, a.at, b.at, a.r, b.r);
    if (!hit) continue;
    return { part: tube.part(i), normal: hit.off, group: tube.group(i) };
  }
  return null;
}

type Triangle = { a: Vec3; ab: Vec3; ac: Vec3; normal: Vec3 };

function trianglesOf<P extends string>({ points }: Sheet<P>): Triangle[] {
  const a = points[0]!;
  return points.slice(1, -1).map((b, i) => {
    const c = points[i + 2]!;
    const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const ac: Vec3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const normal = normalise([
      ab[1] * ac[2] - ab[2] * ac[1],
      ab[2] * ac[0] - ab[0] * ac[2],
      ab[0] * ac[1] - ab[1] * ac[0],
    ]);
    return { a, ab, ac, normal };
  });
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The normal of the side `p` is on, where `p` is within `r` of the triangle's face. */
function triangleHit(p: Vec3, { a, ab, ac, normal }: Triangle, r: number): Vec3 | null {
  const rel: Vec3 = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const off = dot(rel, normal);
  if (Math.abs(off) > r) return null;
  const bb = dot(ab, ab);
  const bc = dot(ab, ac);
  const cc = dot(ac, ac);
  const pb = dot(rel, ab);
  const pc = dot(rel, ac);
  const area = bb * cc - bc * bc;
  const v = (cc * pb - bc * pc) / area;
  const w = (bb * pc - bc * pb) / area;
  if (v < 0 || w < 0 || v + w > 1) return null;
  return off < 0 ? [-normal[0], -normal[1], -normal[2]] : normal;
}

/** Whether the line through `point` along `sight` meets the ball, on the far side of `point` from the viewer. */
function seesThrough(point: Vec3, sight: Vec3, ball: { at: Vec3; r: number }): boolean {
  const w: Vec3 = [point[0] - ball.at[0], point[1] - ball.at[1], point[2] - ball.at[2]];
  const t =
    (w[0] * sight[0] + w[1] * sight[1] + w[2] * sight[2]) /
    (sight[0] ** 2 + sight[1] ** 2 + sight[2] ** 2);
  if (t < 0) return false;
  const miss = [w[0] - t * sight[0], w[1] - t * sight[1], w[2] - t * sight[2]];
  return miss[0]! ** 2 + miss[1]! ** 2 + miss[2]! ** 2 < ball.r ** 2;
}

/** A leg's points are in `legUp`, which sits `drop` below the body's `up`. */
const raised = ([along, across, legUp]: Vec3, drop: number): Vec3 => [along, across, legUp + drop];

export function sampler<P extends string>(beast: Beast<P>, facing: Facing, pose: Pose) {
  const [ax, ay] = AHEAD[facing];
  const centre = CELL_SIZE / 2;
  const joints = beast.legs.map((_, i) => jointOf(beast, i, pose));
  const stretch = beast.stretch?.[facing] ?? 1;
  const chains = beast.limb
    ? beast.legs.map((_, i) => beast.limb!(i, pose, dropOf(beast, pose)))
    : null;
  const legTop = chains
    ? Math.max(...chains.flat().map((point) => point.at[2] + point.r))
    : beast.hipUp;
  const trunk = trunkOf(beast, pose);
  const tubes = (beast.tubes?.(pose) ?? []).map((tube) => ({
    tube,
    box: boxAround(tube.points.map(({ at, r }) => ({ at, r: round(r) }))),
  }));
  const sheets = (beast.sheets?.(pose) ?? []).map((sheet) => ({
    sheet,
    triangles: trianglesOf(sheet),
    box: boxAround(sheet.points.map((at) => ({ at, r: round(sheet.r) }))),
  }));
  const drop = dropOf(beast, pose);
  const legReach = Math.max(beast.thigh, beast.knee, beast.foot);
  /**
   * Every primitive below meets only points within its box: an ellipsoid its
   * radii from its centre, a tube or sheet its `r` from its points, a leg its
   * widest radius from its joints. Most samples on a ray miss all of them, so
   * one test against the box they share answers those without testing each.
   */
  const trunkBox = boxAround(trunk.map(({ at, radii }) => ({ at, r: radii })));
  const legBox = boxAround(
    chains
      ? chains.flat().map(({ at, r }) => ({ at: raised(at, drop), r: round(r) }))
      : joints.flatMap(({ hip, knee, foot }) =>
          [hip, knee, foot].map((at) => ({ at: raised(at, drop), r: round(legReach) })),
        ),
  );
  const box = boxAround([
    ...boxCorners(trunkBox),
    ...tubes.flatMap(({ box }) => boxCorners(box)),
    ...sheets.flatMap(({ box }) => boxCorners(box)),
    ...boxCorners(legBox),
  ]);
  /** The way back along the ray towards the viewer, which is one pixel east, south and up per pixel, in the beast's own axes. */
  const sight: Vec3 = [(ax + ay) / stretch, ax - ay, 1];
  const toWorld = ([nAlong, nAcross, nUp]: Vec3): Vec3 => {
    const n = nAlong / stretch;
    return normalise([n * ax - nAcross * ay, n * ay + nAcross * ax, nUp]);
  };
  const toCast = ([along, across, up]: Vec3): Vec3 => [
    (along * stretch * ax - across * ay) * beast.size + centre,
    (along * stretch * ay + across * ax) * beast.size + centre,
    (up - drop) * beast.size,
  ];
  const { min, max } = box;
  /** Turning to face `facing` is linear, so the turned box's extremes are among these corners of the unturned one. */
  const corners: Vec3[] = [
    [min[0], min[1], min[2]],
    [max[0], max[1], max[2]],
    [min[0], max[1], min[2]],
    [max[0], min[1], max[2]],
  ];
  const bounds = boxAround(corners.map((corner) => ({ at: toCast(corner), r: round(0) })));
  const sample = (p: Vec3, scale: number): Hit<P> | null => {
    const x = (p[0] / scale - centre) / beast.size;
    const y = (p[1] / scale - centre) / beast.size;
    const along = (x * ax + y * ay) / stretch;
    const across = -x * ay + y * ax;
    const up = p[2] / scale / beast.size + drop;
    if (!inBox(box, along, across, up)) return null;

    const inTrunk = inBox(trunkBox, along, across, up);
    for (let i = inTrunk ? trunk.length - 1 : -1; i >= 0; i--) {
      const { part, at, radii, marking, group, core } = trunk[i]!;
      const d0 = along - at[0];
      const d1 = across - at[1];
      const d2 = up - at[2];
      if ((d0 / radii[0]) ** 2 + (d1 / radii[1]) ** 2 + (d2 / radii[2]) ** 2 > 1) continue;
      return {
        part:
          (core && seesThrough([along, across, up], sight, core) ? core.part : null) ??
          marking?.(along, across, up) ??
          part,
        normal: toWorld([d0 / radii[0] ** 2, d1 / radii[1] ** 2, d2 / radii[2] ** 2]),
        group: group ?? "body",
      };
    }
    const q: Vec3 = [along, across, up];
    for (const { tube, box } of tubes) {
      if (!inBox(box, along, across, up)) continue;
      const hit = tubeHit(q, tube);
      if (hit) return { ...hit, normal: toWorld(hit.normal) };
    }
    for (const { sheet, triangles, box } of sheets) {
      if (!inBox(box, along, across, up)) continue;
      for (const triangle of triangles) {
        const normal = triangleHit(q, triangle, sheet.r);
        if (normal) return { part: sheet.part, normal: toWorld(normal), group: sheet.group };
      }
    }
    const legUp = up - drop;
    if (legUp < 0 || legUp > legTop || !inBox(legBox, along, across, up)) return null;
    const legQ: Vec3 = [along, across, legUp];
    if (chains) {
      for (let leg = 0; leg < chains.length; leg++) {
        const hit = chainHit(beast, legQ, chains[leg]!);
        if (hit) return { part: hit.part, normal: toWorld(hit.normal), group: `leg ${leg}` };
      }
      return null;
    }
    for (let leg = 0; leg < joints.length; leg++) {
      const hit = legHit(beast, legQ, joints[leg]!);
      if (hit) return { part: hit.part, normal: toWorld(hit.normal), group: `leg ${leg}` };
    }
    return null;
  };
  return { sample, bounds };
}

/** Lit from the south-west and above, as every block here: top bright, south side mid, east side dark. */
const LIGHT = normalise([-0.5, 0.45, 0.75]);
/** Halfway between the light and the viewer, who looks down from the south-east. */
const SHINE = normalise([
  LIGHT[0] + 1 / Math.sqrt(3),
  LIGHT[1] + 1 / Math.sqrt(3),
  LIGHT[2] + 1 / Math.sqrt(3),
]);

export function shader<P extends string>(beast: Beast<P>) {
  return (hit: Hit<P>): number => {
    const lit = hit.normal[0] * LIGHT[0] + hit.normal[1] * LIGHT[1] + hit.normal[2] * LIGHT[2];
    const shine = hit.normal[0] * SHINE[0] + hit.normal[1] * SHINE[1] + hit.normal[2] * SHINE[2];
    if (beast.gloss !== undefined && shine > beast.gloss) return beast.shade(hit.part, 3);
    return beast.shade(hit.part, lit > 0.45 ? 0 : lit > -0.4 ? 1 : 2);
  };
}

/** A mark shows when the way it faces out of the body points south, east or up, the sides the projection draws. */
function markPixels<P extends string>(beast: Beast<P>, facing: Facing, pose: Pose) {
  const [ax, ay] = AHEAD[facing];
  const centre = CELL_SIZE / 2;
  const ground = frameOf(beast).base * CELL_SIZE;
  const seen: { u: number; v: number; index: number; free: boolean; edged: boolean }[] = [];
  for (const { at, index, side, free, edged } of marksOf(beast, pose)) {
    const [along, across, raised] = at;
    const outX = side[0] * ax - side[1] * ay;
    const outY = side[0] * ay + side[1] * ax;
    if (outX + outY + side[2] <= 0) continue;
    const up = raised * beast.size - pose.dropPx;
    const ahead = along * (beast.stretch?.[facing] ?? 1);
    const x = centre + (ahead * ax - across * ay) * beast.size;
    const y = centre + (ahead * ay + across * ax) * beast.size;
    seen.push({
      u: Math.floor(x + ground - up),
      v: Math.floor(y + ground - up),
      index,
      free: free ?? false,
      edged: edged ?? false,
    });
  }
  return seen;
}

/** Further than this under the surface of the cast, in pixels, a stroke is hidden. A stroke lying in a sheet is half the sheet's thickness under it. */
const STROKE_COVER_PX = 1;

/**
 * The pixels of each stroke, walked with Bresenham's line so they join corner
 * to corner with no gaps and no doubled steps. A pixel is left out when the
 * model is met on its ray more than `STROKE_COVER_PX` above the stroke.
 */
function strokePixels<P extends string>(
  beast: Beast<P>,
  facing: Facing,
  pose: Pose,
  sample: (p: Vec3, scale: number) => Hit<P> | null,
): { n: number; index: number }[] {
  const [ax, ay] = AHEAD[facing];
  const centre = CELL_SIZE / 2;
  const { px, base } = frameOf(beast);
  const ground = base * CELL_SIZE;
  const stretch = beast.stretch?.[facing] ?? 1;
  const project = ([along, across, raised]: Vec3): Vec3 => {
    const up = raised * beast.size - pose.dropPx;
    const ahead = along * stretch;
    const x = centre + (ahead * ax - across * ay) * beast.size;
    const y = centre + (ahead * ay + across * ax) * beast.size;
    return [Math.floor(x + ground - up), Math.floor(y + ground - up), up];
  };
  const seen: { n: number; index: number }[] = [];
  for (const { from, to, index } of beast.strokes?.(pose) ?? []) {
    const a = project(from);
    const b = project(to);
    const du = Math.abs(b[0] - a[0]);
    const dv = Math.abs(b[1] - a[1]);
    const steps = Math.max(du, dv);
    const stepU = Math.sign(b[0] - a[0]);
    const stepV = Math.sign(b[1] - a[1]);
    let u = a[0];
    let v = a[1];
    let error = du - dv;
    for (let i = 0; i <= steps; i++) {
      const up = a[2] + ((b[2] - a[2]) * i) / Math.max(steps, 1);
      let covered = false;
      for (let z = beast.topPx; z > up + STROKE_COVER_PX && !covered; z -= LINE_STEP_PX) {
        covered = sample([u + 0.5 - ground + z, v + 0.5 - ground + z, z], 1) !== null;
      }
      if (!covered && u >= 0 && v >= 0 && u < px && v < px) seen.push({ n: v * px + u, index });
      const doubled = error * 2;
      if (doubled > -dv) {
        error -= dv;
        u += stepU;
      }
      if (doubled < du) {
        error += du;
        v += stepV;
      }
    }
  }
  return seen;
}

/** A dark edge all the way round, as the cat, the wolf and the bear have. */
function outlined(pixels: Int16Array, size: number): Int16Array {
  const out = pixels.slice();
  const filled = (u: number, v: number) =>
    u >= 0 && v >= 0 && u < size && v < size && pixels[v * size + u]! >= 0;
  for (let v = 0; v < size; v++) {
    for (let u = 0; u < size; u++) {
      if (filled(u, v)) continue;
      if (filled(u - 1, v) || filled(u + 1, v) || filled(u, v - 1) || filled(u, v + 1)) {
        out[v * size + u] = OUTLINE;
      }
    }
  }
  return out;
}

export const LINE_STEP_PX = 1 / 8;

/**
 * The drawn pixels that a neighbouring pixel of another piece covers from at
 * least `gap` pixels nearer. A ray down the middle of each pixel finds the
 * piece it shows and how high it meets it; on the projection's rays, higher
 * is nearer the viewer.
 */
function lineAt<P extends string>(
  sample: (p: Vec3, scale: number) => Hit<P> | null,
  { spritePx, groundPx, topPx }: { spritePx: number; groundPx: number; topPx: number },
  pixels: Int16Array,
  gap: number,
): number[] {
  const seen: ({ group: string; z: number } | null)[] = [];
  for (let v = 0; v < spritePx; v++) {
    for (let u = 0; u < spritePx; u++) {
      let found: { group: string; z: number } | null = null;
      for (let z = topPx; z >= 0 && !found; z -= LINE_STEP_PX) {
        const hit = sample([u + 0.5 - groundPx + z, v + 0.5 - groundPx + z, z], 1);
        if (hit) found = { group: hit.group, z };
      }
      seen.push(found);
    }
  }
  const lines: number[] = [];
  for (let n = 0; n < seen.length; n++) {
    const here = seen[n];
    if (!here || pixels[n]! < 0) continue;
    const u = n % spritePx;
    const neighbours = [
      u > 0 ? n - 1 : -1,
      u < spritePx - 1 ? n + 1 : -1,
      n - spritePx,
      n + spritePx,
    ];
    const covered = neighbours.some((m) => {
      const there = m >= 0 ? seen[m] : null;
      return there && there.group !== here.group && there.z - here.z >= gap;
    });
    if (covered) lines.push(n);
  }
  return lines;
}

function projection<P extends string>(beast: Beast<P>) {
  const { px, base } = frameOf(beast);
  return { spritePx: px, groundPx: base * CELL_SIZE, topPx: beast.topPx };
}

export function cast<P extends string>(beast: Beast<P>, facing: Facing, pose: Pose): Int16Array {
  const model = { ...sampler(beast, facing, pose), shade: shader(beast) };
  const pixels = castModel(model, projection(beast));
  if (beast.lines !== undefined) {
    for (const n of lineAt(model.sample, projection(beast), pixels, beast.lines)) {
      pixels[n] = OUTLINE;
    }
  }
  for (const { n, index } of strokePixels(beast, facing, pose, model.sample)) {
    if (pixels[n]! >= 0) pixels[n] = index;
  }
  const size = frameOf(beast).px;
  const marks = markPixels(beast, facing, pose);
  for (const { u, v, index, free, edged: before } of marks) {
    if (free ? before : pixels[v * size + u]! >= 0) pixels[v * size + u] = index;
  }
  const onEdge = (n: number) =>
    n < size || n >= size * (size - 1) || n % size === 0 || n % size === size - 1;
  if (pixels.some((index, n) => index >= 0 && onEdge(n))) {
    throw new Error(`the ${beast.id} facing ${facing} runs off its frame`);
  }
  const edged = outlined(pixels, size);
  for (const { u, v, index, free, edged: before } of marks) {
    if (free && !before) edged[v * size + u] = index;
  }
  return edged;
}

function frameSprite(pose: number, row: number, durationMs: number, { cells, base }: Frame) {
  return {
    sprite: {
      rect: { x: pose * cells, y: row * cells, w: cells, h: cells },
      base: { x: base, y: base },
    },
    durationMs,
  };
}

/** `firstRow` counts frames of this size from the top of the sheet. */
export function facingFrames(
  firstRow: number,
  poses: readonly number[],
  durationMs: number,
  frame: Frame = DEFAULT_FRAME,
) {
  return Object.fromEntries(
    FACINGS.map((facing, row) => [
      facing,
      { frames: poses.map((pose) => frameSprite(pose, firstRow + row, durationMs, frame)) },
    ]),
  );
}

/** Paints every facing and walking pose of `beast` into `sheet`, a row of frames per facing from `firstRow`. */
export function paintBeast<P extends string>(sheet: PNG, beast: Beast<P>, firstRow: number) {
  const poses = posesOf(beast);
  const { px } = frameOf(beast);
  FACINGS.forEach((facing, f) => {
    const row = firstRow + f;
    poses.forEach((pose, column) => {
      cast(beast, facing, pose).forEach((index, n) => {
        if (index < 0) return;
        const x = column * px + (n % px);
        paint(sheet, x, row * px + Math.floor(n / px), index);
      });
    });
  });
}

/**
 * Writes `sheet` eight times larger on `grass-2`'s colour as `<name>.png`, and
 * with `LARGE` set each beast's standing pose cast six times larger.
 */
export async function writePreview(dir: string, name: string, sheet: PNG, beasts: Beast<string>[]) {
  const scale = 8;
  const preview = new PNG({ width: sheet.width * scale, height: sheet.height * scale });
  const backdrop = paletteRgba(15);
  for (let y = 0; y < preview.height; y++) {
    for (let x = 0; x < preview.width; x++) {
      const from = (sheet.width * Math.floor(y / scale) + Math.floor(x / scale)) << 2;
      const to = (preview.width * y + x) << 2;
      const opaque = sheet.data[from + 3]! > 0;
      for (let c = 0; c < 4; c++) {
        preview.data[to + c] = opaque ? sheet.data[from + c]! : backdrop[c]!;
      }
    }
  }
  await Bun.write(path.join(dir, `${name}.png`), PNG.sync.write(preview));
  const large = 6;
  for (const beast of process.env.LARGE ? beasts : []) {
    for (const facing of FACINGS) {
      const model = { ...sampler(beast, facing, posesOf(beast)[0]!), shade: shader(beast) };
      const pixels = castModel(model, projection(beast), large);
      const { px } = frameOf(beast);
      await writeCast(path.join(dir, `${beast.id}-${facing}.png`), pixels, px * large);
    }
  }
}
