import * as THREE from "three";
import { flies, standingSurfacesBetween } from "../game/movement";
import { elevationScreenOffset } from "../lib/geometry";
import { GAME_PROJECTION, type Projection } from "../lib/projection";
import { CELL_SIZE, HEIGHT_PER_LEVEL, type MapFile, type TileDef } from "../lib/types";

/** More fliers than this in view and the furthest from the camera go without a shadow. */
export const MAX_FLIGHT_SHADOWS = 16;
/** How far below its feet a flier still finds the ground to shade. */
const MAX_DROP_LEVELS = 8;
/** What the ground's colour is multiplied by inside a shadow, before the palette pass snaps it. */
const SHADOW_SHADE = 0.55;
/** How far a top face may sit from the shaded surface and still be drawn on as the same one. */
const SAME_SURFACE_ELEV = 0.75;
const MIN_RADIUS_PX = 1;
/** A twelfth of the sprite's width: a wyvern's sprite is mostly wing, so a wade ring's quarter is far too wide. */
const RADIUS_SHARE = 12;
/** Each level of height takes this share off the radius, down to `MIN_RADIUS_SCALE`. */
const SHRINK_PER_LEVEL = 0.2;
const MIN_RADIUS_SCALE = 0.3;

/**
 * Where the shadow sits is given in ground-plane pixels: the screen point
 * with its height added back up-left, so a top face at any elevation can be
 * compared against it after doing the same.
 */
export type FlightShadow = {
  groundX: number;
  groundY: number;
  radiusPx: number;
  surfaceAbs: number;
};

export type FlightShadowUniforms = {
  uFlightShadows: { value: THREE.Vector4[] };
  uFlightShadowCount: { value: number };
};

export function createFlightShadowUniforms(): FlightShadowUniforms {
  return {
    uFlightShadows: {
      value: Array.from({ length: MAX_FLIGHT_SHADOWS }, () => new THREE.Vector4()),
    },
    uFlightShadowCount: { value: 0 },
  };
}

export const NO_FLIGHT_SHADOW_UNIFORMS = createFlightShadowUniforms();

export function flightShadowRadiusPx(spriteWidthPx: number, levelsUp: number): number {
  const scale = Math.max(MIN_RADIUS_SCALE, 1 - SHRINK_PER_LEVEL * levelsUp);
  return Math.max(MIN_RADIUS_PX, (spriteWidthPx / RADIUS_SHARE) * scale);
}

function spriteWidthPx(def: TileDef): number {
  const frames = def.sprite?.frames ?? Object.values(def.sprites ?? {})[0]?.frames;
  return (frames?.[0]?.sprite.rect.w ?? 1) * CELL_SIZE;
}

/** The highest surface a flier's feet are over, or null when there is none within reach. */
export function surfaceUnder(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  cellX: number,
  cellY: number,
  footAbs: number,
): number | null {
  const lowest = footAbs - MAX_DROP_LEVELS * HEIGHT_PER_LEVEL;
  let best: number | null = null;
  for (const surface of standingSurfacesBetween(map, cellX, cellY, lowest, footAbs, tilesById)) {
    if (best === null || surface.abs > best) best = surface.abs;
  }
  return best;
}

export type FlierPlacement = {
  tileId: string;
  /** The screen point under the feet, as the sprite is drawn. */
  feet: { x: number; y: number };
  footAbs: number;
};

export function flightShadowFor(
  map: MapFile,
  tilesById: Record<string, TileDef>,
  placed: FlierPlacement,
  projection: Projection = GAME_PROJECTION,
): FlightShadow | null {
  const def = tilesById[placed.tileId];
  if (!def || !flies(def)) return null;
  const up = elevationScreenOffset(placed.footAbs, projection);
  const groundX = placed.feet.x - up.x;
  const groundY = placed.feet.y - up.y;
  const cellX = Math.floor(groundX / CELL_SIZE);
  const cellY = Math.floor(groundY / CELL_SIZE);
  const surfaceAbs = surfaceUnder(map, tilesById, cellX, cellY, placed.footAbs);
  if (surfaceAbs === null) return null;
  const levelsUp = (placed.footAbs - surfaceAbs) / HEIGHT_PER_LEVEL;
  return {
    groundX,
    groundY,
    radiusPx: flightShadowRadiusPx(spriteWidthPx(def), levelsUp),
    surfaceAbs,
  };
}

/** Writes the shadows nearest `(cx, cy)` into the uniforms, and says whether anything changed. */
export function writeFlightShadows(
  uniforms: FlightShadowUniforms,
  shadows: readonly FlightShadow[],
  cx: number,
  cy: number,
): boolean {
  const kept =
    shadows.length <= MAX_FLIGHT_SHADOWS
      ? shadows
      : [...shadows]
          .sort(
            (a, b) =>
              Math.hypot(a.groundX - cx, a.groundY - cy) -
              Math.hypot(b.groundX - cx, b.groundY - cy),
          )
          .slice(0, MAX_FLIGHT_SHADOWS);
  let changed = uniforms.uFlightShadowCount.value !== kept.length;
  kept.forEach((shadow, i) => {
    const v = uniforms.uFlightShadows.value[i]!;
    if (
      v.x !== shadow.groundX ||
      v.y !== shadow.groundY ||
      v.z !== shadow.radiusPx ||
      v.w !== shadow.surfaceAbs
    ) {
      v.set(shadow.groundX, shadow.groundY, shadow.radiusPx, shadow.surfaceAbs);
      changed = true;
    }
  });
  uniforms.uFlightShadowCount.value = kept.length;
  return changed;
}

export const FLIGHT_SHADOW_GLSL_COMMON = `
uniform vec4 uFlightShadows[${MAX_FLIGHT_SHADOWS}];
uniform int uFlightShadowCount;
`;

/**
 * Shades only pixels on a top face, so a shadow lies on the floor and on a
 * wall's top but never on a wall's side or on a body. A top face at height h
 * is drawn h * PX_PER_HEIGHT up-left of its cell, so adding that back puts
 * the pixel on the same ground plane as the shadow's centre.
 */
export const FLIGHT_SHADOW_GLSL_FRAGMENT = `
if (uFlightShadowCount > 0) {
  float topEast = (vBox.x - depthPx.x) / PX_PER_HEIGHT;
  float topSouth = (vBox.y - depthPx.y) / PX_PER_HEIGHT;
  if (min(topEast, topSouth) >= vBox.w - 0.01) {
    vec2 shadowGround = depthPx + vBox.w * PX_PER_HEIGHT;
    for (int i = 0; i < ${MAX_FLIGHT_SHADOWS}; i++) {
      if (i >= uFlightShadowCount) break;
      vec4 shadow = uFlightShadows[i];
      if (abs(shadow.w - vBox.w) > ${SAME_SURFACE_ELEV.toFixed(2)}) continue;
      vec2 p = shadowGround - shadow.xy;
      if (dot(p, p) >= shadow.z * shadow.z) continue;
      diffuseColor.rgb *= ${SHADOW_SHADE.toFixed(2)};
      break;
    }
  }
}
`;
