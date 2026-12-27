import * as THREE from "three";
import {
  DEPTH_MAX,
  DEPTH_MIN,
  DEPTH_OVERHANG_BIAS,
  DEPTH_PLANE_BIAS,
  DEPTH_PLANE_EAST_WEIGHT,
  DEPTH_STACK_BIAS,
  type DepthBox,
  type DepthOrigin,
  GROUND_DEPTH_ORIGIN,
  pxPerHeight,
  RAY_DEPTH_ELEV,
} from "../lib/geometry";
import { type Projection, screenToWorld, wholePixel, worldToScreen } from "../lib/projection";
import { CELL_SIZE } from "../lib/types";
import { SUN_EDGE_ARC } from "../lib/sunSpan";
import {
  FOG_CLEAR_CELLS,
  FOG_FADE_CELLS,
  FOG_LIGHT_FROM,
  FOG_LIGHT_TO,
  FOG_SKY_FULL,
  OPEN_SKY_FACTOR,
} from "../lib/weather";
import { FOG_EDGE_CELLS, FOG_EDGE_WOBBLE_CELLS } from "../lib/weatherAreas";
import { ANIM_GLSL_FUNCTION, NO_ANIMATION } from "./animTable";
import {
  FLIGHT_SHADOW_GLSL_COMMON,
  FLIGHT_SHADOW_GLSL_FRAGMENT,
  type FlightShadowUniforms,
  NO_FLIGHT_SHADOW_UNIFORMS,
} from "./flightShadows";
import {
  COLOR_CYCLE_GLSL_COMMON,
  COLOR_CYCLE_GLSL_FRAGMENT,
  COLOR_CYCLE_GLSL_VERTEX,
  COLOR_CYCLE_GLSL_VERTEX_COMMON,
  type ColorCycleUniforms,
  type CycleCorners,
} from "./colorCycle";
import {
  TERRAIN_COLOUR,
  TERRAIN_FRAGMENT_COMMON,
  TERRAIN_VERTEX,
  TERRAIN_VERTEX_COMMON,
} from "./terrain/terrainShader";
import { TINT_GLSL_COMMON, TINT_GLSL_FRAGMENT, type TintUniforms } from "./spriteTint";
import {
  NO_TRANSITION_UNIFORMS,
  TRANSITION_GLSL_COMMON,
  TRANSITION_GLSL_DISCARD,
  TRANSITION_GLSL_EDGE,
  TRANSITION_GLSL_SNAP,
  TRANSITION_GLSL_VERTEX,
  TRANSITION_GLSL_VERTEX_COMMON,
  type TransitionUniforms,
} from "./tileTransitions";

export type Quad = {
  x: number;
  y: number;
  w: number;
  h: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  box: DepthBox;
  stackBias: number;
  animRow?: number;
  animPhaseMs?: number;
  lightX0: number;
  lightY0: number;
  lightX1: number;
  lightY1: number;
  unlit: boolean;
  /** The current, wave count and cover at the cell's corners, on a colour-cycled tile. */
  cycle?: CycleCorners;
  /** Draws the quad square to the isometric screen, about this world point, instead of turned with the ground. */
  upright?: { x: number; y: number };
};

export type LevelLightUniforms = {
  uLightMap: { value: THREE.Texture };
  uLightOrigin: { value: THREE.Vector2 };
  uLightSize: { value: THREE.Vector2 };
  uLightingEnabled: { value: number };
  uAmbient: { value: THREE.Vector3 };
  uSunMap: { value: THREE.Texture };
  uSunArc: { value: number };
  uSunColor: { value: THREE.Vector3 };
};

export type LevelSunUniforms = Pick<LevelLightUniforms, "uSunMap" | "uSunArc" | "uSunColor">;

/** Black sun, so the placeholder map is never read for anything that shows. */
export function noSunUniforms(placeholder: THREE.Texture): LevelSunUniforms {
  return {
    uSunMap: { value: placeholder },
    uSunArc: { value: 0 },
    uSunColor: { value: new THREE.Vector3(0, 0, 0) },
  };
}

export type DepthOriginUniforms = {
  uDepthOrigin: { value: THREE.Vector3 };
};

export function depthOriginUniforms(): DepthOriginUniforms {
  const u = { uDepthOrigin: { value: new THREE.Vector3() } };
  setDepthOrigin(u, GROUND_DEPTH_ORIGIN);
  return u;
}

export function setDepthOrigin(u: DepthOriginUniforms, origin: DepthOrigin) {
  u.uDepthOrigin.value.set(origin.pxSum, origin.elev, origin.stackBias);
}

export type LevelCutUniforms = {
  uCutMask: { value: THREE.Texture };
  uCutOrigin: { value: THREE.Vector2 };
  uCutSize: { value: THREE.Vector2 };
  uCutEnabled: { value: number };
};

export function noCutUniforms(placeholder: THREE.Texture): LevelCutUniforms {
  return {
    uCutMask: { value: placeholder },
    uCutOrigin: { value: new THREE.Vector2(0, 0) },
    uCutSize: { value: new THREE.Vector2(1, 1) },
    uCutEnabled: { value: 0 },
  };
}

export type LevelAnimUniforms = {
  uAnimTable: { value: THREE.Texture };
  uAnimSize: { value: THREE.Vector2 };
  uAnimClockMs: { value: number };
  uAnimEnabled: { value: number };
};

export type WeatherUniforms = {
  /** 0 to 1 each, so a change of weather can come on over a few seconds. */
  uRain: { value: number };
  uFog: { value: number };
  uWeatherStep: { value: number };
  uViewerPx: { value: THREE.Vector2 };
  uFogColor: { value: THREE.Vector3 };
  /** The cells of the building the viewer is inside, which fog stays out of; laid out as the cut mask is. */
  uShelterMask: { value: THREE.Texture | null };
  uShelterOrigin: { value: THREE.Vector2 };
  uShelterSize: { value: THREE.Vector2 };
  uShelterEnabled: { value: number };
  /** The weather areas in view: each rectangle as (x0, y0, x1 + 1, y1 + 1), and whether (rain, fog) reaches it. */
  uAreaCount: { value: number };
  uAreaRects: { value: THREE.Vector4[] };
  uAreaReach: { value: THREE.Vector2[] };
};

/** How many weather areas the shader is handed; `weatherAreasIn` keeps the last ones when more are in view. */
export const MAX_SHADER_WEATHER_AREAS = 8;

export function weatherUniforms(): WeatherUniforms {
  return {
    uRain: { value: 0 },
    uFog: { value: 0 },
    uWeatherStep: { value: 0 },
    uViewerPx: { value: new THREE.Vector2() },
    uFogColor: { value: new THREE.Vector3() },
    uShelterMask: { value: null },
    uShelterOrigin: { value: new THREE.Vector2() },
    uShelterSize: { value: new THREE.Vector2(1, 1) },
    uShelterEnabled: { value: 0 },
    uAreaCount: { value: 0 },
    uAreaRects: {
      value: Array.from({ length: MAX_SHADER_WEATHER_AREAS }, () => new THREE.Vector4()),
    },
    uAreaReach: {
      value: Array.from({ length: MAX_SHADER_WEATHER_AREAS }, () => new THREE.Vector2(1, 1)),
    },
  };
}

export const NO_WEATHER_UNIFORMS = weatherUniforms();

/**
 * The rain and fog code is compiled into a material only while its define is
 * set. A branch on a uniform is not enough: a software rasteriser runs both
 * sides of it for every fragment and masks the result, so fog's light samples
 * were paid for on a clear day.
 */
export type WeatherDefines = { WEATHER_RAIN?: ""; WEATHER_FOG?: ""; ISOMETRIC?: "" };

/** Which screen the art pixels are counted on; see `projection.ts`. Shares the weather's defines because every world material does. */
export function setProjectionDefine(defines: WeatherDefines, projection: Projection) {
  if (projection === "isometric") defines.ISOMETRIC = "";
  else delete defines.ISOMETRIC;
}

/** Whether the defines changed, which is when every material sharing them has to be recompiled. */
export function setWeatherDefines(defines: WeatherDefines, rain: boolean, fog: boolean): boolean {
  if ("WEATHER_RAIN" in defines === rain && "WEATHER_FOG" in defines === fog) return false;
  if (rain) defines.WEATHER_RAIN = "";
  else delete defines.WEATHER_RAIN;
  if (fog) defines.WEATHER_FOG = "";
  else delete defines.WEATHER_FOG;
  return true;
}

/** Rain is redrawn this often, and fog drifts on the same clock. */
export const WEATHER_STEP_MS = 60;

export function weatherStepAt(clockMs: number): number {
  return Math.floor(clockMs / WEATHER_STEP_MS);
}

export function noAnimUniforms(placeholder: THREE.Texture): LevelAnimUniforms {
  return {
    uAnimTable: { value: placeholder },
    uAnimSize: { value: new THREE.Vector2(1, 1) },
    uAnimClockMs: { value: 0 },
    uAnimEnabled: { value: 0 },
  };
}

/** The two functions of the same names in `projection.ts`, and `pxPerHeight` in `geometry.ts`. */
const PROJECTION_GLSL = `
#ifdef ISOMETRIC
#define PX_PER_HEIGHT ${glsl(pxPerHeight("isometric"))}
vec2 worldToScreen(vec2 p) { return vec2(p.x - p.y, (p.x + p.y) * 0.5); }
vec2 screenToWorld(vec2 p) { return vec2(p.y + p.x * 0.5, p.y - p.x * 0.5); }
#else
#define PX_PER_HEIGHT ${glsl(pxPerHeight("oblique"))}
vec2 worldToScreen(vec2 p) { return p; }
vec2 screenToWorld(vec2 p) { return p; }
#endif
`;

const VERTS_PER_QUAD = 4;
const BOX_COMPONENTS = 4;
/**
 * A separate attribute from `aBox` so the particle layer can omit it: an absent
 * attribute reads as zero, and the shader clamps it up to one cell.
 */
const SPAN_COMPONENTS = 2;
const WADE_COMPONENTS = 3;

const WADE_ALPHA = 0.5;

const SUN_BOUNCE = 0.5;

/** One diagonal line of art pixels in this many carries rain, a streak every `RAIN_GAP_PX` along it. */
const RAIN_LANE_SHARE = 0.16;
const RAIN_GAP_PX = 40;
const RAIN_STREAK_PX = 4;
const RAIN_PX_PER_STEP = 5;
const RAIN_MIX = 0.55;
const RAIN_COLOR = "vec3(0.61, 0.67, 0.7)";
/** The share of open-sky pixels a drop is landing on at any moment. */
const SPLASH_SHARE = 0.004;
const SPLASH_STEPS = 3;

/**
 * Bump the version suffix whenever this shader's source changes, or three.js
 * reuses the stale compiled program from its cache.
 */
export const WORLD_SHADER_CACHE_KEY = "stapes-lit-world-v27-hidden-viewer";

function glsl(n: number): string {
  return Number.isInteger(n) ? `${n}.0` : `${n}`;
}

/** Light whose channels add up to less than this is none at all. */
const UNLIT = 0.01;

/** In place of a light gradient, for a quad whose light is read where the view meets its box. */
const LIT_BY_SIDE = [-1, -1] as const;

function lightCellsPerPixel(
  q: Pick<Quad, "w" | "h" | "lightX0" | "lightY0" | "lightX1" | "lightY1">,
): [number, number] {
  return [
    q.w === 0 ? 0 : (q.lightX1 - q.lightX0) / q.w,
    q.h === 0 ? 0 : (q.lightY1 - q.lightY0) / q.h,
  ];
}

function writeQuadBox(
  boxes: Float32Array,
  stacks: Float32Array,
  spans: Float32Array,
  quadIndex: number,
  box: DepthBox,
  stackBias: number,
) {
  const bb = quadIndex * VERTS_PER_QUAD * BOX_COMPONENTS;
  const sb = quadIndex * VERTS_PER_QUAD * SPAN_COMPONENTS;
  for (let v = 0; v < VERTS_PER_QUAD; v++) {
    const o = bb + v * BOX_COMPONENTS;
    boxes[o] = box.eastPx;
    boxes[o + 1] = box.southPx;
    boxes[o + 2] = box.foot;
    boxes[o + 3] = box.top;
    stacks[quadIndex * VERTS_PER_QUAD + v] = stackBias;
    spans[sb + v * SPAN_COMPONENTS] = box.w ?? 1;
    spans[sb + v * SPAN_COMPONENTS + 1] = box.d ?? 1;
  }
}

function quadIndexArray(n: number): Uint16Array | Uint32Array {
  const indices = n * VERTS_PER_QUAD > 65535 ? new Uint32Array(n * 6) : new Uint16Array(n * 6);
  for (let i = 0; i < n; i++) {
    const base = i * VERTS_PER_QUAD;
    const ib = i * 6;
    indices[ib] = base;
    indices[ib + 1] = base + 2;
    indices[ib + 2] = base + 1;
    indices[ib + 3] = base + 2;
    indices[ib + 4] = base + 3;
    indices[ib + 5] = base + 1;
  }
  return indices;
}

/**
 * One geometry holding every quad of `geos`, each of which came from
 * {@link buildMergedQuadGeometry}. The attributes are copied end to end, and
 * the index is written afresh because every quad's six indices follow the
 * same pattern from its first vertex.
 */
export function concatQuadGeometries(geos: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const first = geos[0];
  const geo = new THREE.BufferGeometry();
  if (!first) return geo;
  let vertices = 0;
  for (const g of geos) vertices += g.getAttribute("position").count;
  for (const name of Object.keys(first.attributes)) {
    const itemSize = first.getAttribute(name).itemSize;
    const array = new Float32Array(vertices * itemSize);
    let offset = 0;
    for (const g of geos) {
      const src = g.getAttribute(name).array as Float32Array;
      array.set(src, offset);
      offset += src.length;
    }
    geo.setAttribute(name, new THREE.BufferAttribute(array, itemSize));
  }
  geo.setIndex(new THREE.BufferAttribute(quadIndexArray(vertices / VERTS_PER_QUAD), 1));
  return geo;
}

/** What `standUpright` does to a mesh, done to one quad of a merged geometry. */
function standCornersUpright(
  positions: Float32Array,
  first: number,
  foot: { x: number; y: number },
) {
  const at = worldToScreen("isometric", foot.x, foot.y);
  const x = wholePixel(at.x);
  const y = wholePixel(at.y);
  for (let o = first; o < first + VERTS_PER_QUAD * 3; o += 3) {
    const on = screenToWorld(
      "isometric",
      x + positions[o]! - foot.x,
      y + positions[o + 1]! - foot.y,
    );
    positions[o] = on.x;
    positions[o + 1] = on.y;
  }
}

export function buildMergedQuadGeometry(quads: Quad[]): THREE.BufferGeometry {
  const n = quads.length;
  const positions = new Float32Array(n * VERTS_PER_QUAD * 3);
  const uvs = new Float32Array(n * VERTS_PER_QUAD * 2);
  const lightUvs = new Float32Array(n * VERTS_PER_QUAD * 2);
  const unlit = new Float32Array(n * VERTS_PER_QUAD);
  const boxes = new Float32Array(n * VERTS_PER_QUAD * BOX_COMPONENTS);
  const stacks = new Float32Array(n * VERTS_PER_QUAD);
  const spans = new Float32Array(n * VERTS_PER_QUAD * SPAN_COMPONENTS);
  const lightScales = new Float32Array(n * VERTS_PER_QUAD * 2);
  const anims = new Float32Array(n * VERTS_PER_QUAD * 2);
  const cycled = quads.some((q) => q.cycle);
  const cycles = cycled ? new Float32Array(n * VERTS_PER_QUAD * 4) : null;
  const cycleWaves = cycled ? new Float32Array(n * VERTS_PER_QUAD * 4) : null;
  const cycleCovers = cycled ? new Float32Array(n * VERTS_PER_QUAD * 4) : null;
  const cycleBanks = cycled ? new Float32Array(n * VERTS_PER_QUAD * 4) : null;
  const indices = quadIndexArray(n);

  for (let i = 0; i < n; i++) {
    const q = quads[i]!;
    const x0 = q.x;
    const y0 = q.y;
    const x1 = q.x + q.w;
    const y1 = q.y + q.h;
    const pb = i * 12;
    positions[pb] = x0;
    positions[pb + 1] = y1;
    positions[pb + 3] = x1;
    positions[pb + 4] = y1;
    positions[pb + 6] = x0;
    positions[pb + 7] = y0;
    positions[pb + 9] = x1;
    positions[pb + 10] = y0;
    if (q.upright) standCornersUpright(positions, pb, q.upright);

    const ub = i * 8;
    uvs[ub] = q.u0;
    uvs[ub + 1] = q.v0;
    uvs[ub + 2] = q.u1;
    uvs[ub + 3] = q.v0;
    uvs[ub + 4] = q.u0;
    uvs[ub + 5] = q.v1;
    uvs[ub + 6] = q.u1;
    uvs[ub + 7] = q.v1;

    lightUvs[ub] = q.lightX0;
    lightUvs[ub + 1] = q.lightY1;
    lightUvs[ub + 2] = q.lightX1;
    lightUvs[ub + 3] = q.lightY1;
    lightUvs[ub + 4] = q.lightX0;
    lightUvs[ub + 5] = q.lightY0;
    lightUvs[ub + 6] = q.lightX1;
    lightUvs[ub + 7] = q.lightY0;

    const u = q.unlit ? 1 : 0;
    const vb = i * VERTS_PER_QUAD;
    unlit[vb] = u;
    unlit[vb + 1] = u;
    unlit[vb + 2] = u;
    unlit[vb + 3] = u;
    if (cycles && cycleWaves && cycleCovers && cycleBanks && q.cycle) {
      for (let v = 0; v < VERTS_PER_QUAD; v++) {
        cycles.set(q.cycle.flow, (vb + v) * 4);
        cycleBanks.set(q.cycle.bank, (vb + v) * 4);
        cycleWaves.set(q.cycle.waves, (vb + v) * 4);
        cycleCovers.set(q.cycle.cover, (vb + v) * 4);
      }
    }

    writeQuadBox(boxes, stacks, spans, i, q.box, q.stackBias);

    const [lsx, lsy] = q.upright ? LIT_BY_SIDE : lightCellsPerPixel(q);
    const row = q.animRow ?? NO_ANIMATION;
    const phase = q.animPhaseMs ?? 0;
    for (let v = 0; v < VERTS_PER_QUAD; v++) {
      lightScales[ub + v * 2] = lsx;
      lightScales[ub + v * 2 + 1] = lsy;
      anims[ub + v * 2] = row;
      anims[ub + v * 2 + 1] = phase;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aLightUv", new THREE.BufferAttribute(lightUvs, 2));
  geo.setAttribute("aUnlit", new THREE.BufferAttribute(unlit, 1));
  geo.setAttribute("aBox", new THREE.BufferAttribute(boxes, BOX_COMPONENTS));
  geo.setAttribute("aStack", new THREE.BufferAttribute(stacks, 1));
  geo.setAttribute("aSpan", new THREE.BufferAttribute(spans, SPAN_COMPONENTS));
  geo.setAttribute("aLightScale", new THREE.BufferAttribute(lightScales, 2));
  geo.setAttribute("aAnim", new THREE.BufferAttribute(anims, 2));
  if (cycles && cycleWaves && cycleCovers && cycleBanks) {
    geo.setAttribute("aCycle", new THREE.BufferAttribute(cycles, 4));
    geo.setAttribute("aCycleBank", new THREE.BufferAttribute(cycleBanks, 4));
    geo.setAttribute("aCycleWaves", new THREE.BufferAttribute(cycleWaves, 4));
    geo.setAttribute("aCycleCover", new THREE.BufferAttribute(cycleCovers, 4));
  }
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  return geo;
}

export function buildSingleQuadGeometry(q: Omit<Quad, "x" | "y">): THREE.BufferGeometry {
  const hw = q.w / 2;
  const hh = q.h / 2;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([-hw, hh, 0, hw, hh, 0, -hw, -hh, 0, hw, -hh, 0]);
  const uvs = new Float32Array([q.u0, q.v0, q.u1, q.v0, q.u0, q.v1, q.u1, q.v1]);
  const lightUvs = new Float32Array([
    q.lightX0,
    q.lightY1,
    q.lightX1,
    q.lightY1,
    q.lightX0,
    q.lightY0,
    q.lightX1,
    q.lightY0,
  ]);
  const unlit = new Float32Array(VERTS_PER_QUAD).fill(q.unlit ? 1 : 0);
  const boxes = new Float32Array(VERTS_PER_QUAD * BOX_COMPONENTS);
  const stacks = new Float32Array(VERTS_PER_QUAD);
  const spans = new Float32Array(VERTS_PER_QUAD * SPAN_COMPONENTS);
  writeQuadBox(boxes, stacks, spans, 0, q.box, q.stackBias);
  const [lsx, lsy] = lightCellsPerPixel(q);
  const lightScales = new Float32Array([lsx, lsy, lsx, lsy, lsx, lsy, lsx, lsy]);
  const anims = new Float32Array(VERTS_PER_QUAD * 2);
  for (let v = 0; v < VERTS_PER_QUAD; v++) anims[v * 2] = NO_ANIMATION;

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute("aLightUv", new THREE.BufferAttribute(lightUvs, 2));
  geo.setAttribute("aUnlit", new THREE.BufferAttribute(unlit, 1));
  geo.setAttribute("aBox", new THREE.BufferAttribute(boxes, BOX_COMPONENTS));
  geo.setAttribute("aStack", new THREE.BufferAttribute(stacks, 1));
  geo.setAttribute("aSpan", new THREE.BufferAttribute(spans, SPAN_COMPONENTS));
  geo.setAttribute("aLightScale", new THREE.BufferAttribute(lightScales, 2));
  geo.setAttribute("aAnim", new THREE.BufferAttribute(anims, 2));
  geo.setAttribute(
    "aWade",
    new THREE.BufferAttribute(new Float32Array(VERTS_PER_QUAD * WADE_COMPONENTS), WADE_COMPONENTS),
  );
  geo.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 2, 3, 1]), 1));
  return geo;
}

export type SpreadSprite = { dx: number; dy: number; stackNudge: number };

const STACK_NUDGES = "stackNudges";

function stackNudgesOf(geo: THREE.BufferGeometry): readonly number[] | undefined {
  return geo.userData[STACK_NUDGES] as readonly number[] | undefined;
}

/**
 * The sprites of a pile that moves, as one geometry centred where a single
 * sprite would be, so a fall or a wade moves the whole heap with one mesh. Each
 * sprite's depth nudge is kept on the geometry because `writeBoxAttr` rewrites
 * every quad's depth while the pile is moving. The mesh is what stands upright
 * here, so its quads must not be stood up as well.
 */
export function buildSpreadQuadGeometry(
  q: Omit<Quad, "x" | "y">,
  sprites: readonly SpreadSprite[],
): THREE.BufferGeometry {
  const geo = buildMergedQuadGeometry(
    sprites.map((sprite) => ({
      ...q,
      x: sprite.dx - q.w / 2,
      y: sprite.dy - q.h / 2,
      stackBias: q.stackBias + sprite.stackNudge,
      upright: undefined,
    })),
  );
  geo.setAttribute(
    "aWade",
    new THREE.BufferAttribute(
      new Float32Array(sprites.length * VERTS_PER_QUAD * WADE_COMPONENTS),
      WADE_COMPONENTS,
    ),
  );
  geo.userData[STACK_NUDGES] = sprites.map((sprite) => sprite.stackNudge);
  return geo;
}

export function writeLightUvAttr(
  geo: THREE.BufferGeometry,
  lightX0: number,
  lightY0: number,
  lightX1: number,
  lightY1: number,
) {
  const attr = geo.getAttribute("aLightUv") as THREE.BufferAttribute;
  const uvs = attr.array as Float32Array;
  uvs[0] = lightX0;
  uvs[1] = lightY1;
  uvs[2] = lightX1;
  uvs[3] = lightY1;
  uvs[4] = lightX0;
  uvs[5] = lightY0;
  uvs[6] = lightX1;
  uvs[7] = lightY0;
  attr.needsUpdate = true;
}

export function writeWadeAttr(
  geo: THREE.BufferGeometry,
  sinkPx: number,
  edgePx: number,
  cornerPx: number,
): boolean {
  const attr = geo.getAttribute("aWade") as THREE.BufferAttribute | undefined;
  if (!attr) return false;
  const arr = attr.array as Float32Array;
  if (arr[0] === sinkPx && arr[1] === edgePx && arr[2] === cornerPx) return false;
  for (let v = 0; v < attr.count; v++) {
    arr[v * WADE_COMPONENTS] = sinkPx;
    arr[v * WADE_COMPONENTS + 1] = edgePx;
    arr[v * WADE_COMPONENTS + 2] = cornerPx;
  }
  attr.needsUpdate = true;
  return true;
}

export function writeBoxAttr(geo: THREE.BufferGeometry, box: DepthBox, stackBias: number) {
  const boxAttr = geo.getAttribute("aBox") as THREE.BufferAttribute;
  const stackAttr = geo.getAttribute("aStack") as THREE.BufferAttribute;
  const spanAttr = geo.getAttribute("aSpan") as THREE.BufferAttribute;
  const nudges = stackNudgesOf(geo);
  for (let i = 0; i < boxAttr.count / VERTS_PER_QUAD; i++) {
    writeQuadBox(
      boxAttr.array as Float32Array,
      stackAttr.array as Float32Array,
      spanAttr.array as Float32Array,
      i,
      box,
      stackBias + (nudges?.[i] ?? 0),
    );
  }
  boxAttr.needsUpdate = true;
  stackAttr.needsUpdate = true;
  spanAttr.needsUpdate = true;
}

/**
 * The animated-frame offset is added straight onto `vMapUv`, which is correct only
 * while the world material has no texture transform. If one is set, the offset
 * must go through `mapTransform`.
 */
export function injectWorldShader(
  shader: { vertexShader: string; fragmentShader: string; uniforms: object },
  lightUniforms: LevelLightUniforms,
  tint: TintUniforms,
  cut: LevelCutUniforms,
  anim: LevelAnimUniforms,
  depth: DepthOriginUniforms,
  transition: TransitionUniforms = NO_TRANSITION_UNIFORMS,
  weather: WeatherUniforms = NO_WEATHER_UNIFORMS,
  cycle: ColorCycleUniforms | null = null,
  flightShadows: FlightShadowUniforms = NO_FLIGHT_SHADOW_UNIFORMS,
) {
  Object.assign(
    shader.uniforms,
    lightUniforms,
    tint,
    cut,
    anim,
    depth,
    transition,
    weather,
    cycle ?? {},
    flightShadows,
  );
  shader.vertexShader = shader.vertexShader
    .replace(
      "#include <common>",
      `#include <common>
#ifdef TERRAIN_SURFACE
${TERRAIN_VERTEX_COMMON}
#endif
attribute vec2 aLightUv;
attribute float aUnlit;
attribute vec4 aBox;
attribute float aStack;
attribute vec2 aSpan;
attribute vec2 aLightScale;
attribute vec2 aAnim;
attribute vec3 aWade;
varying vec2 vLightUv;
varying float vUnlit;
varying vec4 vBox;
varying float vStack;
varying vec2 vSpan;
varying vec2 vWorldPx;
varying vec2 vLightScale;
varying vec3 vWade;
${TRANSITION_GLSL_VERTEX_COMMON}
${COLOR_CYCLE_GLSL_VERTEX_COMMON}

${ANIM_GLSL_FUNCTION}`,
    )
    .replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
vLightUv = aLightUv;
vUnlit = aUnlit;
vBox = aBox;
vStack = aStack;
vSpan = max(aSpan, vec2(1.0));
vLightScale = aLightScale;
vWade = aWade;
#ifdef TERRAIN_SURFACE
${TERRAIN_VERTEX}
#endif
vWorldPx = (modelMatrix * vec4(position, 1.0)).xy;
${TRANSITION_GLSL_VERTEX}
${COLOR_CYCLE_GLSL_VERTEX}
#ifdef USE_MAP
if (uAnimEnabled > 0.5 && aAnim.x >= 0.0) {
  vMapUv += animFrameOffset(aAnim.x, uAnimClockMs + aAnim.y);
}
#endif`,
    );

  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
uniform sampler2D uLightMap;
uniform vec2 uLightOrigin;
uniform vec2 uLightSize;
uniform float uLightingEnabled;
uniform vec3 uAmbient;
uniform sampler2D uSunMap;
uniform float uSunArc;
uniform vec3 uSunColor;
uniform sampler2D uCutMask;
uniform vec2 uCutOrigin;
uniform vec2 uCutSize;
uniform float uCutEnabled;
uniform vec3 uDepthOrigin;
uniform float uRain;
uniform float uFog;
uniform float uWeatherStep;
uniform vec2 uViewerPx;
uniform vec3 uFogColor;
uniform sampler2D uShelterMask;
uniform vec2 uShelterOrigin;
uniform vec2 uShelterSize;
uniform float uShelterEnabled;
uniform int uAreaCount;
uniform vec4 uAreaRects[${MAX_SHADER_WEATHER_AREAS}];
uniform vec2 uAreaReach[${MAX_SHADER_WEATHER_AREAS}];
varying vec2 vLightUv;
varying float vUnlit;
varying vec4 vBox;
varying float vStack;
varying vec2 vSpan;
varying vec2 vWorldPx;
varying vec2 vLightScale;
varying vec3 vWade;
${TINT_GLSL_COMMON}
${TRANSITION_GLSL_COMMON}
${COLOR_CYCLE_GLSL_COMMON}
${FLIGHT_SHADOW_GLSL_COMMON}
${PROJECTION_GLSL}
#ifdef TERRAIN_SURFACE
${TERRAIN_FRAGMENT_COMMON}
#endif
float weatherHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Whether (rain, fog) reaches a cell: the last area that covers it decides,
// and a cell no area covers gets both.
vec2 weatherReach(vec2 cell) {
  vec2 reach = vec2(1.0);
  for (int i = 0; i < ${MAX_SHADER_WEATHER_AREAS}; i++) {
    if (i >= uAreaCount) break;
    vec4 rect = uAreaRects[i];
    if (cell.x >= rect.x && cell.y >= rect.y && cell.x < rect.z && cell.y < rect.w) {
      reach = uAreaReach[i];
    }
  }
  return reach;
}
// The same sum as fogReachAt: each area laid over the ones before it with a
// soft, wandering edge, using a rectangle's signed distance.
float fogReach(vec2 cell) {
  if (uAreaCount == 0) return 1.0;
  float wobble = ${glsl(FOG_EDGE_WOBBLE_CELLS)} *
    (sin(cell.x * 0.53 + cell.y * 0.21) + sin(cell.y * 0.47 - cell.x * 0.19));
  float reach = 1.0;
  for (int i = 0; i < ${MAX_SHADER_WEATHER_AREAS}; i++) {
    if (i >= uAreaCount) break;
    vec4 rect = uAreaRects[i];
    vec2 ext = (rect.zw - rect.xy) * 0.5;
    vec2 q = abs(cell - rect.xy - ext) - ext;
    float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float cover = smoothstep(-${glsl(FOG_EDGE_CELLS)}, ${glsl(FOG_EDGE_CELLS)}, wobble - outside);
    reach = mix(reach, uAreaReach[i].y, cover);
  }
  return reach;
}
// A sun texel holds the arc span (start, end) from which the cell sees the
// sun; filtering blends neighbouring spans, which is what slides a shadow
// edge across a cell instead of flipping it.
float sunThrough(vec2 uv) {
  vec2 span = texture2D(uSunMap, uv).rg;
  return smoothstep(span.x - ${glsl(SUN_EDGE_ARC)}, span.x + ${glsl(SUN_EDGE_ARC)}, uSunArc) *
    (1.0 - smoothstep(span.y - ${glsl(SUN_EDGE_ARC)}, span.y + ${glsl(SUN_EDGE_ARC)}, uSunArc));
}
bool holdsNoLight(vec2 cell) {
  return dot(texture2D(uLightMap, (cell - uLightOrigin) / uLightSize), vec4(1.0)) < ${glsl(UNLIT)};
}
vec3 lightAt(vec2 cell) {
  vec2 lightUv = (cell - uLightOrigin) / uLightSize;
  vec4 lightTexel = texture2D(uLightMap, lightUv);
  // RGB is block light, alpha is the sky factor, so the ambient tint is
  // applied here rather than baked into the map.
  float sun = 0.0;
  if (dot(uSunColor, uSunColor) > 0.0) {
    vec2 cellUv = 1.0 / uLightSize;
    float near =
      sunThrough(lightUv + cellUv) + sunThrough(lightUv - cellUv) +
      sunThrough(lightUv + vec2(cellUv.x, -cellUv.y)) + sunThrough(lightUv - vec2(cellUv.x, -cellUv.y));
    // A shaft lights the floor of a dark room around where it lands; under
    // open sky the skylight already fills that in, so the glow fades out.
    float bounce = near * ${glsl(SUN_BOUNCE / 4)} * (1.0 - lightTexel.a);
    sun = max(sunThrough(lightUv), bounce);
  }
  return min(vec3(1.0), lightTexel.a * uAmbient + sun * uSunColor + lightTexel.rgb);
}`,
    )
    .replace(
      "#include <map_fragment>",
      `#include <map_fragment>
#ifdef TERRAIN_SURFACE
${TERRAIN_COLOUR}
#endif
${COLOR_CYCLE_GLSL_FRAGMENT}
${TRANSITION_GLSL_SNAP}
// vBox.xy is this quad's unshifted base cell, constant across the quad
// however tall the sprite is, so a tall wall is cut with the cell it stands on.
if (uCutEnabled > 0.5) {
  vec2 cutCell = vBox.xy / ${glsl(CELL_SIZE)} - 0.5;
  vec2 cutUv = (cutCell - uCutOrigin) / uCutSize;
  if (texture2D(uCutMask, cutUv).r > 0.5) discard;
}
${TRANSITION_GLSL_DISCARD}
#ifdef SHOWN_THROUGH
// Every other art pixel, so the body reads as being behind what covers it.
vec2 throughPx = floor(worldToScreen(vWorldPx));
if (mod(throughPx.x + throughPx.y, 2.0) > 0.5) discard;
#endif
${TINT_GLSL_FRAGMENT}
// Sample at the art pixel's centre rather than the fragment: a fragment is
// smaller than a texel once zoomed, so sampling per fragment would smear a
// gradient across art that should read flat per pixel.
vec2 depthPx = screenToWorld(floor(worldToScreen(vWorldPx)) + 0.5);
// vLightUv and vWorldPx are both affine across the quad, so stepping from
// the fragment to the pixel centre is just the constant per-quad gradient.
vec2 lightCell = vLightUv + (depthPx - vWorldPx) * vLightScale;
// A 3D model is lit on the side of its box the pixel shows. A solid cell holds
// no light of its own, so the cell that side looks onto is asked as well. A
// light map counts from the middle of a cell, half a cell after its corner.
bool litBySide = vLightScale.x < 0.0;
vec2 facedCell = lightCell;
vec2 otherCell = lightCell;
if (litBySide) {
  vec2 sides = (vBox.xy - depthPx) / PX_PER_HEIGHT;
  float seenElev = max(min(min(sides.x, sides.y), vBox.w), vBox.z);
  vec2 far = vBox.xy / ${glsl(CELL_SIZE)} - 1.0;
  vec2 seen = clamp((depthPx + seenElev * PX_PER_HEIGHT) / ${glsl(CELL_SIZE)} - 0.5, far - vSpan + 0.5, far + 0.5);
  lightCell = min(max(seen, far - vSpan + 1.0), far);
  facedCell = lightCell;
  otherCell = lightCell;
  if (seenElev < vBox.w) {
    vec2 east = vec2(far.x + 1.0, seen.y);
    vec2 south = vec2(seen.x, far.y + 1.0);
    facedCell = sides.x < sides.y ? east : south;
    otherCell = sides.x < sides.y ? south : east;
  }
}
if (uLightingEnabled > 0.5 && vUnlit < 0.5) {
  vec3 light = lightAt(lightCell);
  if (litBySide) {
    // A wall is thinner than its box, so near the box's edge a pixel is taken for
    // the side that meets the next wall. That side is dark, and the other is right.
    light = max(light, max(lightAt(facedCell), lightAt(otherCell)));
    // The top of a solid cell with something on it has no light. It shows when
    // the roof cut lifts what covers it, so it takes the brightest light beside it.
    if (facedCell == lightCell && holdsNoLight(lightCell)) {
      light = max(
        max(lightAt(lightCell + vec2(1.0, 0.0)), lightAt(lightCell - vec2(1.0, 0.0))),
        max(lightAt(lightCell + vec2(0.0, 1.0)), lightAt(lightCell - vec2(0.0, 1.0)))
      );
    }
  }
  diffuseColor.rgb *= light;
#ifdef WEATHER_RAIN
  float skyLight = texture2D(uLightMap, (lightCell - uLightOrigin) / uLightSize).a;
  if (uRain > 0.0 && weatherReach(lightCell).x > 0.5 && skyLight >= ${glsl(OPEN_SKY_FACTOR)}) {
    // Height is drawn up and to the left, so rain falls down and to the right:
    // a lane is one such diagonal of art pixels, and a streak moves along it.
    vec2 rainPx = floor(depthPx);
    float lane = rainPx.x - rainPx.y;
    float laneRoll = weatherHash(vec2(lane, 7.0));
    if (laneRoll < ${glsl(RAIN_LANE_SHARE)} * uRain) {
      float along = floor((rainPx.x + rainPx.y) * 0.5) - uWeatherStep * ${glsl(RAIN_PX_PER_STEP)};
      float inGap = mod(along + laneRoll * 977.0, ${glsl(RAIN_GAP_PX)});
      if (inGap < ${glsl(RAIN_STREAK_PX)}) {
        diffuseColor.rgb = mix(diffuseColor.rgb, ${RAIN_COLOR} * light, ${glsl(RAIN_MIX)});
      }
    }
    float splashRoll = weatherHash(rainPx + floor(uWeatherStep / ${glsl(SPLASH_STEPS)}) * 17.0);
    if (splashRoll < ${glsl(SPLASH_SHARE)} * uRain) {
      diffuseColor.rgb = mix(diffuseColor.rgb, ${RAIN_COLOR} * light, ${glsl(RAIN_MIX)});
    }
  }
#endif
}
${FLIGHT_SHADOW_GLSL_FRAGMENT}
#ifdef WEATHER_FOG
if (uFog > 0.0) {
  float fogDrift = sin((depthPx.x + depthPx.y) * 0.05 + uWeatherStep * 0.02) * ${glsl(CELL_SIZE * 0.75)};
  float fogCells = (length(depthPx - uViewerPx) + fogDrift) / ${glsl(CELL_SIZE)};
  float fogThick = smoothstep(0.0, 1.0, (fogCells - ${glsl(FOG_CLEAR_CELLS)}) / ${glsl(FOG_FADE_CELLS)});
  // Everything below is skipped inside the clear ring round the viewer, where
  // there is no fog to cut.
  if (fogThick > 0.0) {
    // From ground level up fog covers everything, lit or not. A cell under a
    // tree or inside a wall has no sky of its own, so asking each fragment
    // for its sky left those showing through. Below ground the sky decides,
    // which is what fills an open pit and leaves a cave clear.
    float fogSky = 1.0;
    vec2 fogLightCell = litBySide ? facedCell : lightCell;
    if (uLightingEnabled > 0.5) {
      vec2 fogLightUv = (fogLightCell - uLightOrigin) / uLightSize;
      vec4 fogTexel = texture2D(uLightMap, fogLightUv);
      if (vBox.z < 0.0) fogSky = smoothstep(0.0, ${glsl(FOG_SKY_FULL)}, fogTexel.a);
      // A lamp burns a hole in the fog. A wall or a tree holds no light of
      // its own, so the cells round it are asked too, or it would stand
      // fogged in the middle of the hole. The light map is filtered, so a
      // sample on a cell's corner is the mean of the four cells that meet
      // there, and two opposite corners reach all eight neighbours; doubling
      // the mean keeps a wall with lit floor on one side as bright as the floor.
      vec2 fogHalfCell = 0.5 / uLightSize;
      vec3 fogRound = 2.0 * max(
        texture2D(uLightMap, fogLightUv + fogHalfCell).rgb,
        texture2D(uLightMap, fogLightUv - fogHalfCell).rgb
      );
      vec3 fogLight = max(fogTexel.rgb, fogRound);
      fogSky *= 1.0 - smoothstep(${glsl(FOG_LIGHT_FROM)}, ${glsl(FOG_LIGHT_TO)}, max(fogLight.r, max(fogLight.g, fogLight.b)));
    } else if (vBox.z < 0.0) {
      fogSky = 0.0;
    }
    // The building the viewer stands in, by the cell each quad stands on, as the roof cut reads it.
    if (uShelterEnabled > 0.5) {
      vec2 shelterUv = (vBox.xy / ${glsl(CELL_SIZE)} - 0.5 - uShelterOrigin) / uShelterSize;
      if (texture2D(uShelterMask, shelterUv).r > 0.5) fogSky = 0.0;
    }
    // The palette pass snaps any partial mix to the nearest palette colour,
    // which turned every fade into one hard line, so each art pixel is either
    // fog or not, by a Bayer threshold fixed in world pixels.
    float fogAmount = fogThick * fogSky * uFog * fogReach(fogLightCell);
    float fogPixel = step(fxBayer4(depthPx) + ${glsl(1 / 32)}, fogAmount);
    diffuseColor.rgb = mix(diffuseColor.rgb, uFogColor, fogPixel);
  }
}
#endif
${TRANSITION_GLSL_EDGE}
// A ray cast from this pixel: each visible (south/east/top) face caps how far
// it climbs before leaving the box, so the exit point is the lowest of them.
float eastFace = (vBox.x - depthPx.x) / PX_PER_HEIGHT;
float southFace = (vBox.y - depthPx.y) / PX_PER_HEIGHT;
float exitElev = min(min(eastFace, southFace), vBox.w);
// The far (north/west) faces, as many cells of climb behind the near ones as
// the box is wide or deep.
float farFaceElev = max(
  eastFace - vSpan.x * ${glsl(CELL_SIZE)} / PX_PER_HEIGHT,
  southFace - vSpan.y * ${glsl(CELL_SIZE)} / PX_PER_HEIGHT
);
// A surface above the exit point means the ray left without crossing a face —
// art drawn outside its own silhouette — so it falls back to whichever
// neighbouring plane already owns that space.
#ifdef TERRAIN_SURFACE
float surfaceElev = terrainElev;
exitElev = farFaceElev = terrainElev;
#else
float surfaceElev = max(max(exitElev, farFaceElev), vBox.z);
#endif
float overhangBias =
  surfaceElev > exitElev && (farFaceElev > exitElev || vBox.w > vBox.z)
    ? ${glsl(DEPTH_OVERHANG_BIAS)}
    : 0.0;
// Breaks ties between two flat overhanging sprites at the same elevation,
// restoring south-then-east painter order.
float planeBias =
  (vBox.y + vBox.x * ${glsl(DEPTH_PLANE_EAST_WEIGHT)}) *
  ${glsl(DEPTH_PLANE_BIAS)};
// Each term is taken from the frame's origin before it is summed, so a cell
// far from the world's origin keeps the precision of one near it.
float rayDepth =
  (depthPx.x + depthPx.y - uDepthOrigin.x) / ${glsl(CELL_SIZE)} +
  ${glsl(RAY_DEPTH_ELEV)} * (surfaceElev - uDepthOrigin.y) +
  (vStack - uDepthOrigin.z) * ${glsl(DEPTH_STACK_BIAS)} +
  planeBias +
  overhangBias;
gl_FragDepth = clamp(
  (${glsl(DEPTH_MAX)} - rayDepth) / ${glsl(DEPTH_MAX - DEPTH_MIN)},
  0.0,
  1.0
);`,
    )
    .replace(
      "#include <alphatest_fragment>",
      `#include <alphatest_fragment>
// Feet measured from the sprite's own sunk position, not its box, since a
// body's slot is two cells square and the box corner is empty.
if (vWade.y > 0.0) {
  vec2 sunkFeet =
    vBox.xy - ${glsl(CELL_SIZE / 2)} - vBox.z * PX_PER_HEIGHT + vWade.x;
  vec2 fromFeet = sunkFeet - depthPx;
  float fromLine = min(fromFeet.x, fromFeet.y);
  // Rounds the corner between the cut's bottom and right edges to a quarter
  // circle of radius vWade.z, so the waterline curves round the body.
  if (vWade.z > 0.0) {
    vec2 inCorner = max(vec2(vWade.z) - fromFeet, 0.0);
    fromLine = min(fromLine, vWade.z - length(inCorner));
  }
  if (fromLine < 1.0) discard;
  if (fromLine < vWade.y) diffuseColor.a *= ${glsl(WADE_ALPHA)};
}`,
    );
}
