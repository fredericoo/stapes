import * as THREE from "three";
import { LEVEL_PX, levelScreenOffset } from "../lib/geometry";
import type { Projection } from "../lib/projection";
import { craftEffect, pullEffect } from "../lib/interactions";
import { drawnAs } from "../lib/mapData";
import { hexToRgb01 } from "../lib/palette";
import { projectileEffect } from "../lib/projectile";
import {
  shownFraction,
  transitionOf,
  type HeldTransition,
  type TileTransitionNote,
  type Transition,
} from "../lib/tileTransition";
import { CELL_SIZE, HEIGHT_PER_LEVEL, type TileDef } from "../lib/types";
import type { ParticleEmitterSpec } from "./particles";
import { plumeScale } from "./plumeScale";

export const MAX_LIVE_TRANSITIONS = 32;

export const LIGHT_FADE_STEP_MS = 150;

export const TOSS_MS = 300;
export const TOSS_STAGGER_MS = 100;

export const TOSS_PEAK_LEVELS = 0.5;
export const TOSS_BOUNCE_LEVELS = 0.2;
export const TOSS_FIRST_LANDING = 0.72;

export const TAKE_MS = 125;
export const TAKE_PEAK_LEVELS = 0.4;
export const TAKE_SHRINK_FROM = 0.6;

export type LiveTransition = {
  note: TileTransitionNote;
  transition: Transition;
  startMs: number;
};

export function transitionAddress(note: {
  x: number;
  y: number;
  z: number;
  stackIndex: number;
}): string {
  return `${note.z}:${note.x},${note.y}#${note.stackIndex}`;
}

export function placementIdentity(placed: { owner?: string; itemId?: string }): string | undefined {
  if (placed.owner) return `owner:${placed.owner}`;
  if (placed.itemId) return `item:${placed.itemId}`;
  return undefined;
}

export function transitionForNote(
  note: TileTransitionNote,
  tilesById: Readonly<Record<string, TileDef>>,
): Transition | undefined {
  if (note.tossedFrom) return tossTransition(note.tossedFrom.order);
  if (note.takenBy) return { durationMs: TAKE_MS };
  if (note.struckBy) return projectileEffect(tilesById[note.struckBy], "hit");
  if (note.casterEffect) return note.casterEffect;
  if (note.pulled) return pullEffect(tilesById[note.tileId]);
  if (note.crafted) return craftEffect(tilesById[note.tileId], note.crafted);
  return transitionOf(tilesById[note.tileId], note.side);
}

/**
 * A hit is authored once, on the projectile, and plays on whatever body it
 * struck, so it is drawn to that body's size; a spell's caster effect plays on
 * whoever cast it, the same way. Every other transition is the tile's own and
 * is drawn as authored.
 */
export function burstScale(
  note: TileTransitionNote,
  tilesById: Readonly<Record<string, TileDef>>,
): number {
  return playsOnABody(note) ? plumeScale(tilesById[note.tileId]) : 1;
}

function playsOnABody(note: TileTransitionNote): boolean {
  return Boolean(note.struckBy || note.casterEffect);
}

export type TransitionIntake = {
  clockMs: number;
  live: number;
  transitionOf(note: TileTransitionNote): Transition | undefined;
  inWindow(note: TileTransitionNote): boolean;
};

export function admitTransitions(
  heard: readonly HeldTransition[],
  intake: TransitionIntake,
): LiveTransition[] {
  const admitted: LiveTransition[] = [];
  for (const { note, ageMs } of heard) {
    if (intake.live + admitted.length >= MAX_LIVE_TRANSITIONS) break;
    const transition = intake.transitionOf(note);
    if (!transition) continue;
    if (ageMs >= transition.durationMs) continue;
    if (!intake.inWindow(note)) continue;
    admitted.push({ note, transition, startMs: intake.clockMs - ageMs });
  }
  return admitted;
}

export function resolveTransitionSlot(
  stack: readonly { tileId: string }[],
  note: { tileId: string; stackIndex: number },
): number | undefined {
  const at = stack[note.stackIndex];
  if (at && drawnAs(at.tileId, note.tileId)) return note.stackIndex;
  let only: number | undefined;
  for (let i = 0; i < stack.length; i++) {
    const placed = stack[i];
    if (!placed || !drawnAs(placed.tileId, note.tileId)) continue;
    if (only !== undefined) return undefined;
    only = i;
  }
  return only;
}

export function formerSlot(
  note: TileTransitionNote,
  previousStack: readonly { tileId: string }[],
): number | undefined {
  if (!playsOnABody(note) && !note.pulled) return undefined;
  return resolveTransitionSlot(previousStack, note);
}

export function liveShown(live: LiveTransition, clockMs: number): number {
  return shownFraction(live.note.side, clockMs - live.startMs, live.transition.durationMs);
}

export type TransitionPose = {
  scale: number;
  dropLevels: number;
  travel?: { x: number; y: number };
};

export function transitionPose(transition: Transition, shown: number): TransitionPose {
  return {
    scale: transition.scale ? shown : 1,
    dropLevels: transition.drop ? transition.drop.levels * (1 - shown) : 0,
  };
}

/**
 * The thing travels from `from` to its resting place at a constant speed over
 * the whole toss, as a bounce keeps its momentum. Its height is two parabolas:
 * from `from.elev` above its resting place down to it by `TOSS_FIRST_LANDING`,
 * then one bounce of `TOSS_BOUNCE_LEVELS`. From its own cell that is a hop and
 * a bounce in place.
 */
export function tossPose(
  note: { x: number; y: number },
  from: { x: number; y: number; elev: number },
  shown: number,
): TransitionPose {
  const left = 1 - shown;
  return {
    scale: 1,
    dropLevels: tossLift(from.elev / HEIGHT_PER_LEVEL, shown),
    travel: { x: (from.x - note.x) * left, y: (from.y - note.y) * left },
  };
}

function tossLift(startLevels: number, shown: number): number {
  if (shown < TOSS_FIRST_LANDING) {
    const t = shown / TOSS_FIRST_LANDING;
    return startLevels * (1 - t) + TOSS_PEAK_LEVELS * 4 * t * (1 - t);
  }
  const u = (shown - TOSS_FIRST_LANDING) / (1 - TOSS_FIRST_LANDING);
  return TOSS_BOUNCE_LEVELS * 4 * u * (1 - u);
}

export function tossTransition(order: number): Transition {
  return { durationMs: TOSS_MS + order * TOSS_STAGGER_MS };
}

/**
 * The toss run backwards without the bounce: the thing rises off its resting
 * place in one arc to `to.elev` over the taker's cell, and shrinks away over
 * the last stretch, as it goes into their hands.
 */
export function takePose(
  note: { x: number; y: number },
  to: { x: number; y: number; elev: number },
  progress: number,
): TransitionPose {
  const shrinking = (progress - TAKE_SHRINK_FROM) / (1 - TAKE_SHRINK_FROM);
  return {
    scale: 1 - Math.max(0, shrinking),
    dropLevels:
      (to.elev / HEIGHT_PER_LEVEL) * progress + TAKE_PEAK_LEVELS * 4 * progress * (1 - progress),
    travel: { x: (to.x - note.x) * progress, y: (to.y - note.y) * progress },
  };
}

/**
 * Eating one off a pile leaves the rest lying there, and the board redraws
 * them, so only the quads past the ones `left` behind fly to the taker. The
 * last quad always does, since a pile draws at most one quad per thing.
 */
export function quadsTaken<T>(quads: readonly T[], left: number): T[] {
  return quads.slice(Math.min(left, quads.length - 1));
}

const NOT_YET_THROWN: TransitionPose = { scale: 0, dropLevels: 0 };

export function livePose(live: LiveTransition, shown: number): TransitionPose {
  const { takenBy } = live.note;
  if (takenBy) return takePose(live.note, takenBy, 1 - shown);
  const from = live.note.tossedFrom;
  if (!from) return transitionPose(live.transition, shown);
  const sinceThrowMs = shown * live.transition.durationMs - from.order * TOSS_STAGGER_MS;
  if (sinceThrowMs < 0) return NOT_YET_THROWN;
  return tossPose(live.note, from, Math.min(1, sinceThrowMs / TOSS_MS));
}

export function movesQuad(live: LiveTransition): boolean {
  const { scale, drop } = live.transition;
  return Boolean(scale || drop || live.note.tossedFrom || live.note.takenBy);
}

export function movesBox(live: LiveTransition): boolean {
  return Boolean(live.transition.drop || live.note.tossedFrom || live.note.takenBy);
}

export type PoseableQuad = {
  centreX: number;
  centreY: number;
  pivotX: number;
  pivotY: number;
  w: number;
  h: number;
};

export function pixelSnappedQuad(
  quad: PoseableQuad,
  pose: TransitionPose,
  projection: Projection,
): {
  scaleX: number;
  scaleY: number;
  x: number;
  y: number;
  dropLevels: number;
  travelPx: { x: number; y: number };
} {
  const w = Math.round(quad.w * pose.scale);
  const h = Math.round(quad.h * pose.scale);
  const liftPx = Math.round(levelScreenOffset(pose.dropLevels, projection).x);
  const travelX = Math.round((pose.travel?.x ?? 0) * CELL_SIZE);
  const travelY = Math.round((pose.travel?.y ?? 0) * CELL_SIZE);
  const centreX = quad.pivotX + (quad.centreX - quad.pivotX) * pose.scale + liftPx + travelX;
  const centreY = quad.pivotY + (quad.centreY - quad.pivotY) * pose.scale + liftPx + travelY;
  const left = Math.round(centreX - w / 2);
  const top = Math.round(centreY - h / 2);
  return {
    scaleX: w / quad.w,
    scaleY: h / quad.h,
    x: left + w / 2,
    y: top + h / 2,
    dropLevels: liftPx === 0 ? 0 : -liftPx / LEVEL_PX[projection],
    travelPx: { x: travelX, y: travelY },
  };
}

export function rejoinsBatch(mesh: { copy: boolean; moves: boolean }): boolean {
  return !mesh.copy && !mesh.moves;
}

/**
 * A pile is drawn as a single sprite while it forms, so a mover that keeps its
 * own mesh still has to be built again to spread the pile once it has formed.
 */
export function rebuildsWhenFormed(mesh: {
  copy: boolean;
  moves: boolean;
  heldAsOne: boolean;
}): boolean {
  return rejoinsBatch(mesh) || (!mesh.copy && mesh.heldAsOne);
}

export function isFinished(live: LiveTransition, clockMs: number): boolean {
  return clockMs - live.startMs >= live.transition.durationMs;
}

export type TransitionEmitters = {
  live: LiveTransition;
  plumeId: string | null;
  plume: ParticleEmitterSpec | null;
  burst: ParticleEmitterSpec | null;
};

export function goingPlumeId(plumeId: string, noteId: string): string {
  return `${plumeId}:going:${noteId}`;
}

export function appendTransitionEmitters(
  out: ParticleEmitterSpec[],
  transitions: Iterable<TransitionEmitters>,
  clockMs: number,
) {
  for (const t of transitions) {
    const shown = liveShown(t.live, clockMs);
    if (t.plumeId) {
      const at = out.findIndex((spec) => spec.id === t.plumeId);
      const own = out[at];
      if (own) out[at] = { ...own, taper: shown };
    }
    if (t.plume) {
      out.push({
        ...t.plume,
        id: goingPlumeId(t.plume.id, t.live.note.id),
        taper: shown,
      });
    }
    if (t.burst && !isFinished(t.live, clockMs)) out.push(t.burst);
  }
}

export function fadingLightScale(live: LiveTransition, clockMs: number): number {
  const gridMs = Math.floor(clockMs / LIGHT_FADE_STEP_MS) * LIGHT_FADE_STEP_MS;
  return shownFraction("disappear", gridMs - live.startMs, live.transition.durationMs);
}

const PATTERN_NONE = 0;
const PATTERN_CODE = { noise: 1, sweep: 2, dither: 3 } as const;

export type TransitionUniforms = {
  uFxEnabled: { value: number };
  uFxShown: { value: number };
  uFxPattern: { value: number };
  uFxAnchorPx: { value: THREE.Vector2 };
  uFxOriginPx: { value: THREE.Vector2 };
  uFxSpanPx: { value: number };
  uFxSweepAppear: { value: number };
  uFxClumpPx: { value: number };
  uFxEdgeColor: { value: THREE.Vector3 };
  uFxEdgeWidth: { value: number };
};

export function noTransitionUniforms(): TransitionUniforms {
  return {
    uFxEnabled: { value: 0 },
    uFxShown: { value: 1 },
    uFxPattern: { value: PATTERN_NONE },
    uFxAnchorPx: { value: new THREE.Vector2(0, 0) },
    uFxOriginPx: { value: new THREE.Vector2(0, 0) },
    uFxSpanPx: { value: 1 },
    uFxSweepAppear: { value: 0 },
    uFxClumpPx: { value: 1 },
    uFxEdgeColor: { value: new THREE.Vector3(0, 0, 0) },
    uFxEdgeWidth: { value: 0 },
  };
}

export const NO_TRANSITION_UNIFORMS: TransitionUniforms = noTransitionUniforms();

type TransitionRect = { centreX: number; centreY: number; w: number; h: number };

export type TransitionSprite = TransitionRect & {
  /** The part of the quad a sweep crosses, where the rest of it is always empty. */
  drawnIn?: TransitionRect;
};

export function transitionUniforms(
  live: LiveTransition,
  sprite: TransitionSprite,
): TransitionUniforms {
  const u = noTransitionUniforms();
  writeTransitionUniforms(u, live, sprite);
  return u;
}

export function writeTransitionUniforms(
  u: TransitionUniforms,
  live: LiveTransition | null,
  sprite?: TransitionSprite,
) {
  u.uFxEnabled.value = live ? 1 : 0;
  u.uFxShown.value = 1;
  u.uFxPattern.value = PATTERN_NONE;
  u.uFxSweepAppear.value = 0;
  u.uFxEdgeWidth.value = 0;
  if (sprite) u.uFxAnchorPx.value.set(sprite.centreX, sprite.centreY);
  const dissolve = live?.transition.dissolve;
  if (!live || !dissolve) return;

  u.uFxPattern.value = PATTERN_CODE[dissolve.pattern];
  u.uFxClumpPx.value = dissolve.clumpPx;
  u.uFxEdgeWidth.value = dissolve.edgeWidth;
  const [r, g, b] = hexToRgb01(dissolve.edgeColor);
  u.uFxEdgeColor.value.set(srgbToLinear(r), srgbToLinear(g), srgbToLinear(b));

  if (dissolve.pattern === "sweep" && dissolve.from && sprite) {
    const drawn = sprite.drawnIn ?? sprite;
    const originX = drawn.centreX + dissolve.from.x * CELL_SIZE;
    const originY = drawn.centreY + dissolve.from.y * CELL_SIZE;
    u.uFxOriginPx.value.set(originX, originY);
    u.uFxSpanPx.value = farthestCornerPx(originX, originY, drawn);
    u.uFxSweepAppear.value = live.note.side === "appear" ? 1 : 0;
  }
}

function farthestCornerPx(originX: number, originY: number, sprite: TransitionRect): number {
  const halfW = sprite.w / 2;
  const halfH = sprite.h / 2;
  let farthest = 1;
  for (const dx of [-halfW, halfW]) {
    for (const dy of [-halfH, halfH]) {
      const cornerX = sprite.centreX + dx;
      const cornerY = sprite.centreY + dy;
      farthest = Math.max(farthest, Math.hypot(cornerX - originX, cornerY - originY));
    }
  }
  return farthest;
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export const TRANSITION_GLSL_VERTEX_COMMON = `
uniform vec2 uFxAnchorPx;
varying vec2 vFxPx;
`;

export const TRANSITION_GLSL_VERTEX = `
vFxPx = position.xy + uFxAnchorPx;
`;

const FX_EDGE_NUDGE_PX = 0.001;

export const TRANSITION_GLSL_SNAP = `
vec2 fxPx = vFxPx;
if (uFxEnabled > 0.5) {
  vec2 fxScreenPx = worldToScreen(vWorldPx);
  vec2 fxToCentre = floor(fxScreenPx) + 0.5 - fxScreenPx;
  vec2 fxSteps = vec2(
    fxToCentre.x / dFdx(fxScreenPx.x),
    fxToCentre.y / dFdy(fxScreenPx.y)
  );
  vec2 fxAtCentre = vFxPx + dFdx(vFxPx) * fxSteps.x + dFdy(vFxPx) * fxSteps.y;
  // Nudged past the exact pixel edge: at scales like 1/2 a world pixel's
  // centre lands exactly between two art pixels, and float error would leave
  // neighbouring fragments disagreeing about which side they are on.
  fxPx = floor(fxAtCentre + ${FX_EDGE_NUDGE_PX}) + 0.5;
  #ifdef USE_MAP
  vec2 fxUvPerArtPx = vec2(
    dFdx(vMapUv).x / dFdx(vFxPx).x,
    dFdy(vMapUv).y / dFdy(vFxPx).y
  );
  diffuseColor =
    vec4(diffuse, opacity) * texture2D(map, vMapUv + (fxPx - vFxPx) * fxUvPerArtPx);
  #endif
}
`;

export const TRANSITION_GLSL_COMMON = `
uniform float uFxEnabled;
uniform float uFxShown;
uniform float uFxPattern;
uniform vec2 uFxOriginPx;
uniform float uFxSpanPx;
uniform float uFxSweepAppear;
uniform float uFxClumpPx;
uniform vec3 uFxEdgeColor;
uniform float uFxEdgeWidth;
varying vec2 vFxPx;

float fxHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float fxBayer2(vec2 a) {
  a = floor(a);
  return fract(a.x / 2.0 + a.y * a.y * 0.75);
}

float fxBayer4(vec2 a) {
  return fxBayer2(0.5 * a) * 0.25 + fxBayer2(a);
}

float fxKey(vec2 px) {
  if (uFxPattern < 1.5) {
    return 0.65 * fxHash(floor(px / uFxClumpPx)) + 0.35 * fxHash(px);
  }
  if (uFxPattern < 2.5) {
    float reach = clamp(distance(px + 0.5, uFxOriginPx) / uFxSpanPx, 0.0, 1.0);
    float rough = clamp(reach + (fxHash(px) - 0.5) * 0.12, 0.0, 1.0);
    return uFxSweepAppear > 0.5 ? 1.0 - rough : rough;
  }
  return fxBayer4(px);
}
`;

export const TRANSITION_GLSL_DISCARD = `
float fxEdge = 0.0;
if (uFxEnabled > 0.5 && uFxPattern > 0.5) {
  float fxThreshold = (1.0 - uFxShown) * (1.0 + uFxEdgeWidth) - uFxEdgeWidth;
  float fxK = fxKey(floor(fxPx));
  if (fxK < fxThreshold) discard;
  fxEdge = step(fxK, fxThreshold + uFxEdgeWidth) * step(0.0001, uFxEdgeWidth);
}
`;

export const TRANSITION_GLSL_EDGE = `
if (fxEdge > 0.5) {
  diffuseColor.rgb = uFxEdgeColor;
}
`;
