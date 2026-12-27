import * as THREE from "three";
import { depthStackBias, PX_PER_HEIGHT } from "../../lib/geometry";
import { hexToRgb01, STAPES_PALETTE } from "../../lib/palette";
import { CELL_SIZE, HEIGHT_PER_LEVEL } from "../../lib/types";
import { GROUNDS, RAMP_SHADES, ROCK_PATTERNS, ROCKS } from "./materials";
import { RAMP_EDGES, SURFACES, type TerrainSurface } from "./relief";

const glsl = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);
const ivec4 = (values: readonly number[]) => `ivec4(${values.join(", ")})`;
const table = (type: string, name: string, rows: readonly string[]) =>
  `const ${type} ${name}[${rows.length}] = ${type}[${rows.length}](${rows.join(", ")});`;

/** How long falling water takes to drop a pixel, and how many it drops before its streaks repeat. */
const FALL_STEP_MS = 90;
const FALL_PERIOD_PX = 24;

/** The slopes below are for ground drawn two pixels up for each unit of height, so a taller level is painted the same. */
const SLOPE_AS_PAINTED = 2 / PX_PER_HEIGHT;

const EDGE_PX = 1;

/** How steep ground can be and stay covered, as pixels climbed for each one crossed. */
const COVERED_SLOPE = "0.95";

export const TERRAIN_VERTEX_COMMON = `
attribute vec3 aSlope;
attribute vec4 aGround;
attribute vec2 aPassage;
attribute float aHeight;
attribute float aElev;
varying float vTerrainElev;
varying vec3 vSlope;
varying float vHeight;
varying vec2 vPassage;
flat varying ivec4 vGround;
flat varying float vFallen;
`;

export const TERRAIN_VERTEX = `
vSlope = vec3(aSlope.xy * ${glsl(SLOPE_AS_PAINTED)}, 1.0);
vHeight = aHeight;
vTerrainElev = aElev;
vPassage = aPassage;
vGround = ivec4(aGround);
vFallen = floor(mod(uAnimClockMs / ${glsl(FALL_STEP_MS)}, ${glsl(FALL_PERIOD_PX)}));
`;

export const TERRAIN_FRAGMENT_COMMON = `
varying vec3 vSlope;
varying float vHeight;
varying float vTerrainElev;
varying vec2 vPassage;
flat varying ivec4 vGround;
flat varying float vFallen;
uniform vec3 uTerrainPalette[${STAPES_PALETTE.length}];
${table(
  "ivec4",
  "ROCK_SHADES",
  ROCKS.map((rock) => ivec4(rock.shades)),
)}
${table(
  "ivec3",
  "ROCK_KIND",
  ROCKS.map((rock) => `ivec3(${rock.top}, ${rock.fleck}, ${rock.pattern})`),
)}
${table("ivec4", "GROUND_SHADES", GROUNDS.map(ivec4))}
${table("ivec4", "RAMP_SHADES", RAMP_SHADES.map(ivec4))}

float terrainHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float terrainNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(terrainHash(i), terrainHash(i + vec3(1, 0, 0)), f.x),
        mix(terrainHash(i + vec3(0, 1, 0)), terrainHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(terrainHash(i + vec3(0, 0, 1)), terrainHash(i + vec3(1, 0, 1)), f.x),
        mix(terrainHash(i + vec3(0, 1, 1)), terrainHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
int shadeOf(ivec4 shades, float lit) {
  return lit > 0.5 ? shades.x : lit > 0.0 ? shades.y : lit > -0.42 ? shades.z : shades.w;
}
int fallPaint(vec3 at, vec3 normal, float slope, float height) {
  ivec4 shades = ROCK_SHADES[vGround.x];
  float along = floor(abs(normal.x) > abs(normal.y) ? at.y : at.x);
  if (slope < 0.3 && height > 1.0) {
    float ripple = terrainHash(vec3(along, floor(vFallen / 4.0), floor((at.x + at.y) / 3.0)));
    return ripple > 0.8 ? ROCK_KIND[vGround.x].y : ROCK_KIND[vGround.x].x;
  }
  if (slope < 1.1 && height < 1.2) return terrainHash(vec3(at.xy, floor(vFallen / 2.0))) > 0.4 ? shades.x : shades.y;
  float down = mod(at.z + vFallen + terrainHash(vec3(along, 1.0, 1.0)) * ${glsl(FALL_PERIOD_PX)}, ${glsl(FALL_PERIOD_PX)});
  float streak = terrainHash(vec3(along, floor(down / 4.0), 7.0));
  return streak > 0.82 ? shades.x : streak > 0.5 ? shades.y : streak > 0.25 ? shades.z : shades.w;
}
/** A ramp has a dark line down each open side and a darker side, so it stands out from any ground. */
int rampPaint(vec3 at) {
  ivec4 shades = RAMP_SHADES[vGround.y];
  float speck = terrainHash(floor(at));
  if (vGround.w == ${SURFACES.rampSide}) return speck > 0.8 ? shades.w : shades.z;
  bool near = vPassage.x < ${glsl(EDGE_PX - CELL_SIZE / 2)};
  bool far = vPassage.x > ${glsl(CELL_SIZE / 2 - EDGE_PX)} && vPassage.y < ${glsl((RAMP_EDGES.near + RAMP_EDGES.both) / 2)};
  if (near || far) return shades.w;
  return speck > 0.88 ? shades.y : shades.x;
}
/** \`at\` is a point of the ground plane and its height, all in art pixels. */
int terrainPaint(vec3 at, float height) {
  if (vGround.w != ${SURFACES.hill}) return rampPaint(at);
  vec3 normal = normalize(vSlope);
  float slope = length(vSlope.xy);
  float rough = terrainNoise(at * 0.45);
  float lit = dot(normal, normalize(vec3(-0.5, 0.45, 0.75)));
  if (ROCK_KIND[vGround.x].z == ${ROCK_PATTERNS.falls}) return fallPaint(at, normal, slope, height);
  bool away = normal.x + normal.y < 0.0;
  bool upper = height > ${HEIGHT_PER_LEVEL / 2}.0;
  int ground = height > ${HEIGHT_PER_LEVEL / 2}.0 ? vGround.y : vGround.z;
  if (ground >= 0 && (away || slope < ${COVERED_SLOPE} + (rough - 0.5) * 0.9)) {
    ivec4 shades = GROUND_SHADES[ground];
    if (slope < (away ? 0.12 : 0.2)) return shades.y;
    if (!upper) return lit > 0.8 ? shades.z : shades.w;
    return away ? shades.w : lit > 0.55 ? shades.x : shades.z;
  }
  ivec3 kind = ROCK_KIND[vGround.x];
  ivec4 shades = ROCK_SHADES[vGround.x];
  if (slope < 0.3 && ground < 0 && height > 1.0) {
    return terrainHash(vec3(floor(at.xy * vec2(0.5, 1.0)), 3.0)) > 0.95 ? kind.y : kind.x;
  }
  float bump = (rough - 0.5) * 0.7;
  if (kind.z == ${1}) {
    float band = fract((at.z + rough * 3.0) / 8.0);
    bump = band < 0.25 ? -0.45 : band > 0.6 ? 0.3 : 0.0;
  } else if (kind.z == ${2}) {
    float along = abs(normal.x) > abs(normal.y) ? at.y : at.x;
    float column = mod(floor(along), 3.0);
    bump = column < 1.0 ? -0.6 : column < 2.0 ? 0.35 : 0.0;
  } else if (kind.z == ${3}) {
    if (rough + 0.35 / (1.0 + slope) > 0.86) return 28;
    bump *= 0.7;
  }
  return shadeOf(shades, lit + bump);
}
/** Whether a pixel is in a passage's mouth: 0 is rock, 1 its dark side and 2 open air. */
int passagePart(float height) {
  if (vPassage.y < 0.5) return 0;
  float fromMiddle = abs(vPassage.x);
  if (height > (fromMiddle < 2.0 ? 3.0 : 2.5) || fromMiddle > 3.0) return 0;
  return height < 1.0 && vPassage.x - height * ${glsl(PX_PER_HEIGHT)} >= -3.0 ? 2 : 1;
}
`;

/**
 * In place of the map's own colour. The dark of a passage is put just over its
 * floor, so a body standing in the opening is drawn in front of it.
 */
export const TERRAIN_COLOUR = `
float terrainElev = vTerrainElev;
if (vHeight < 0.0 || vHeight > ${HEIGHT_PER_LEVEL}.001) discard;
{
  int passage = passagePart(vHeight);
  if (passage == 2) discard;
  if (passage == 1) terrainElev += 0.1 - vHeight;
  vec3 at = vec3(vWorldPx + vTerrainElev * ${glsl(PX_PER_HEIGHT)}, vTerrainElev * ${glsl(PX_PER_HEIGHT)});
  int index = passage == 1 ? 0 : terrainPaint(floor(at + 0.5), vHeight);
  diffuseColor.rgb = uTerrainPalette[index];
}
`;

export const terrainPalette = {
  uTerrainPalette: {
    value: STAPES_PALETTE.map((hex) =>
      new THREE.Color().setRGB(...hexToRgb01(hex), THREE.SRGBColorSpace),
    ),
  },
};

export function terrainGeometry(surface: TerrainSurface, z: number): THREE.BufferGeometry {
  const count = surface.positions.length / 2;
  const floor = z * HEIGHT_PER_LEVEL;
  const position = new Float32Array(count * 3);
  const elev = new Float32Array(count);
  const height = new Float32Array(count);
  const box = new Float32Array(count * 4);
  const stack = new Float32Array(count).fill(depthStackBias(z, 0));
  const lightScale = new Float32Array(count * 2).fill(1 / CELL_SIZE);
  const anim = new Float32Array(count * 2).fill(-1);
  for (let i = 0; i < count; i++) {
    const x = surface.positions[i * 2]!;
    const y = surface.positions[i * 2 + 1]!;
    position[i * 3] = x;
    position[i * 3 + 1] = y;
    height[i] = surface.heights[i * 2]!;
    elev[i] = surface.heights[i * 2 + 1]!;
    box[i * 4] = (surface.cells[i * 2]! + 1) * CELL_SIZE;
    box[i * 4 + 1] = (surface.cells[i * 2 + 1]! + 1) * CELL_SIZE;
    box[i * 4 + 2] = floor;
    box[i * 4 + 3] = floor;
  }
  const geometry = new THREE.BufferGeometry();
  const add = (name: string, array: Float32Array, size: number) =>
    geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  add("position", position, 3);
  add("uv", new Float32Array(count * 2), 2);
  add("aLightUv", surface.lights, 2);
  add("aUnlit", new Float32Array(count), 1);
  add("aBox", box, 4);
  add("aStack", stack, 1);
  add("aSpan", new Float32Array(count * 2).fill(1), 2);
  add("aLightScale", lightScale, 2);
  add("aAnim", anim, 2);
  add("aElev", elev, 1);
  add("aHeight", height, 1);
  add("aSlope", surface.normals, 3);
  add("aGround", surface.materials, 4);
  add("aPassage", surface.passages, 2);
  geometry.setIndex(new THREE.BufferAttribute(surface.indices, 1));
  return geometry;
}
