import * as THREE from "three";
import { hexToRgb01, STAPES_PALETTE } from "../../lib/palette";

/** A picture is this many art pixels square, with the body standing at its foot point. */
export const PICTURE_PX = 80;
export const PICTURE_FOOT = { x: 40, y: 56 } as const;

/**
 * Turned to isometric, the ground is drawn wider than a height is tall, by
 * √2 × cos 30°. A model is drawn narrower and taller to keep its proportions.
 */
const GROUND_SCALE = 0.88;
const HEIGHT_SCALE = GROUND_SCALE * Math.SQRT2 * Math.cos(Math.PI / 6);

/** A limb thinner than this misses the middle of every pixel it crosses. */
const LEAST_RADIUS_PX = 0.5;

/** How far in front of the surface it lies on a single pixel is drawn. */
const PIXEL_LIFT_PX = 1.5;

const SILHOUETTE_ONLY_PX = 60;
const DEPTH_REACH_PX = 200;

const glsl = (n: number) => (Number.isInteger(n) ? `${n}.0` : `${n}`);

const VERTEX = `
precision highp float;
precision highp sampler2D;
uniform sampler2D uPoints;
uniform ivec2 uPoses;
uniform float uBlend;
uniform vec2 uHeading;
uniform float uLinePx;
in vec4 aUnit;
in vec2 aPart;
in vec4 aPaint;
in vec3 aTraits;
in vec2 aEdge;
flat out ivec4 vPaint;
flat out float vEdge;
out vec3 vNormal;
out float vHeight;

vec4 pointOf(int which) {
  int column = int(aPart.x) * 3 + which;
  return mix(
    texelFetch(uPoints, ivec2(column, uPoses.x), 0),
    texelFetch(uPoints, ivec2(column, uPoses.y), 0),
    uBlend
  );
}

vec3 turned(vec3 p) {
  return vec3(p.x * uHeading.x - p.y * uHeading.y, p.x * uHeading.y + p.y * uHeading.x, p.z);
}

vec2 onPicture(vec3 at) {
  vec2 ground = at.xy * ${glsl(GROUND_SCALE)};
  return vec2(ground.x - ground.y, (ground.x + ground.y) * 0.5 - at.z * ${glsl(HEIGHT_SCALE)});
}

void main() {
  int shape = int(aPart.y);
  bool edge = aEdge != vec2(0.0);
  vec4 a = pointOf(0);
  vec4 b = pointOf(1);
  vec3 at = a.xyz;
  vec3 normal = vec3(0.0, 0.0, 1.0);
  vec2 corner = vec2(0.0);
  float lift = aTraits.x * 1.5;
  bool shown = !(edge && (aTraits.z > 0.5 || aTraits.x > 0.0));

  if (shape == 0) {
    vec3 radii = max(b.xyz, vec3(${glsl(LEAST_RADIUS_PX)}));
    at += aUnit.xyz * radii;
    normal = aUnit.xyz / radii;
    shown = shown && b.x > 0.0;
  } else if (shape == 1) {
    vec3 along = b.xyz - a.xyz;
    along = dot(along, along) < 1e-6 ? vec3(0.0, 0.0, 1.0) : normalize(along);
    vec3 side = normalize(cross(along, abs(along.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
    normal = side * aUnit.x + cross(along, side) * aUnit.y + along * aUnit.z;
    at = mix(a.xyz, b.xyz, aUnit.w) +
      normal * max(mix(a.w, b.w, aUnit.w), ${glsl(LEAST_RADIUS_PX)});
  } else if (shape == 2) {
    vec4 c = pointOf(2);
    at = a.xyz * aUnit.x + b.xyz * aUnit.y + c.xyz * aUnit.z;
    normal = cross(b.xyz - a.xyz, c.xyz - a.xyz);
  } else {
    corner = aUnit.xy;
    lift += ${glsl(PIXEL_LIFT_PX)};
    vec3 faces = turned(b.xyz);
    shown = shown && a.w == 0.0 && faces.x + faces.y + faces.z >= 0.0;
  }

  at = turned(at);
  normal = normalize(turned(normal) + vec3(0.0, 0.0, 1e-6));
  if (shape == 2 && normal.x + normal.y + normal.z < 0.0) normal = -normal;

  vec2 px = onPicture(at);
  if (shape == 3) px = floor(px) + corner;
  px += aEdge + vec2(${glsl(PICTURE_FOOT.x)}, ${glsl(PICTURE_FOOT.y)});
  float near = (at.x + at.y + at.z) / 3.0 + lift - (edge ? uLinePx : 0.0);

  vPaint = ivec4(aPaint);
  vEdge = edge ? 1.0 : 0.0;
  vNormal = normal;
  vHeight = aTraits.y > 0.5 ? at.z : 1.0;
  gl_Position = shown
    ? vec4(px.x / ${glsl(PICTURE_PX / 2)} - 1.0, 1.0 - px.y / ${glsl(PICTURE_PX / 2)}, -near / ${glsl(DEPTH_REACH_PX)}, 1.0)
    : vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** Lit from the south-west and above, as the blocks of the world are. */
const LIGHT = new THREE.Vector3(-0.5, 0.45, 0.75).normalize();
const SHINE = LIGHT.clone()
  .add(new THREE.Vector3(1, 1, 1).normalize())
  .normalize();

const vec3 = ({ x, y, z }: THREE.Vector3) => `vec3(${x}, ${y}, ${z})`;

const FRAGMENT = `
precision highp float;
uniform vec3 uPalette[${STAPES_PALETTE.length}];
uniform float uGloss;
flat in ivec4 vPaint;
flat in float vEdge;
in vec3 vNormal;
in float vHeight;
out vec4 outColor;

void main() {
  if (vHeight < 0.0) discard;
  int index = 0;
  if (vEdge < 0.5) {
    vec3 normal = normalize(vNormal);
    float lit = dot(normal, ${vec3(LIGHT)});
    index = dot(normal, ${vec3(SHINE)}) > uGloss ? vPaint.w
      : lit > 0.45 ? vPaint.x
      : lit > -0.4 ? vPaint.y
      : vPaint.z;
  }
  outColor = vec4(uPalette[index], 1.0);
}`;

const NEVER_SHINES = 2;

export type BodyUniforms = {
  uPoints: { value: THREE.Texture | null };
  uPoses: { value: THREE.Vector2 };
  uBlend: { value: number };
  uHeading: { value: THREE.Vector2 };
  uLinePx: { value: number };
  uGloss: { value: number };
};

export function bodyMaterial(): THREE.RawShaderMaterial & { uniforms: BodyUniforms } {
  const uniforms: BodyUniforms & { uPalette: { value: THREE.Color[] } } = {
    uPoints: { value: null },
    uPoses: { value: new THREE.Vector2() },
    uBlend: { value: 0 },
    uHeading: { value: new THREE.Vector2(1, 0) },
    uLinePx: { value: SILHOUETTE_ONLY_PX },
    uGloss: { value: NEVER_SHINES },
    uPalette: {
      value: STAPES_PALETTE.map((hex) =>
        new THREE.Color().setRGB(...hexToRgb01(hex), THREE.SRGBColorSpace),
      ),
    },
  };
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms,
    side: THREE.DoubleSide,
  }) as unknown as THREE.RawShaderMaterial & { uniforms: BodyUniforms };
}

export function writeModel(
  uniforms: BodyUniforms,
  model: { innerLinePx?: number; gloss?: number },
  points: THREE.Texture,
) {
  uniforms.uPoints.value = points;
  uniforms.uLinePx.value = model.innerLinePx ?? SILHOUETTE_ONLY_PX;
  uniforms.uGloss.value = model.gloss ?? NEVER_SHINES;
}
