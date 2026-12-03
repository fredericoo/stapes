import path from "node:path";
import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import type { Vec3 } from "./limb-caster";
import { castModel, writeCast } from "./model-caster";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "smithy-forge";

const SPRITE_CELLS = 2;
const SPRITE_PX = SPRITE_CELLS * CELL_SIZE;
const PROJECTION = { spritePx: SPRITE_PX, groundPx: SPRITE_PX - CELL_SIZE, topPx: SPRITE_PX - 1 };

/** Palette indices. The stone is the anvil's greys; the fire runs from dull red to white heat. */
const STONE = { top: 25, south: 22, east: 8, chip: 4 };
const OUTLINE = 0;
const EMBERS = [3, 9, 12, 17, 19, 28];

/**
 * A squat masonry hearth with rounded corners, in pixels of its cell. Its fire
 * shows the way the Ultima VI forge's does: a trough of coals sunk into the
 * top, and an arched mouth on the south face, with no loose flames above it.
 */
const HEARTH = { cx: 4, cy: 4.3, halfX: 3.2, halfY: 3, corner: 1.1, top: 4 };
const TROUGH = { x0: 1.7, x1: 6.3, y0: 2.2, y1: 6, floor: 3.2 };
const MOUTH = { cx: 4, halfWidth: 1.6, springs: 1.1, crown: 2.4 };

/** Darker stones in the face, fixed so the masonry reads without a grid of mortar. */
const CHIPS: { at: [number, number, number]; r: number }[] = [
  { at: [1.6, 7.3, 3.2], r: 0.45 },
  { at: [6.4, 7.3, 0.8], r: 0.45 },
  { at: [7.2, 3.2, 2.6], r: 0.45 },
  { at: [7.2, 5.6, 1], r: 0.4 },
];

/** How hot each frame burns: the light's intensity and how far the embers shift up the ramp. */
const FRAMES = [
  { light: 1, heat: 1 },
  { light: 0.88, heat: 0 },
  { light: 0.95, heat: 1 },
  { light: 0.82, heat: -1 },
];
const FRAME_MS = 220;

type Hit =
  | { part: "stone"; face: "top" | "south" | "east"; chip: boolean }
  | { part: "coals"; at: [number, number] }
  | { part: "mouth"; z: number; off: number };

/** Signed distance from the hearth's rounded footprint; negative inside. */
function footprint(x: number, y: number): number {
  const qx = Math.abs(x - HEARTH.cx) - (HEARTH.halfX - HEARTH.corner);
  const qy = Math.abs(y - HEARTH.cy) - (HEARTH.halfY - HEARTH.corner);
  return (
    Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - HEARTH.corner
  );
}

/** Which way the side faces at a point on it, as the larger of its east and south components. */
function sideFace(x: number, y: number): "south" | "east" {
  const qx = x - HEARTH.cx - (HEARTH.halfX - HEARTH.corner);
  const qy = y - HEARTH.cy - (HEARTH.halfY - HEARTH.corner);
  return qy >= qx ? "south" : "east";
}

function inTrough(x: number, y: number): boolean {
  return x >= TROUGH.x0 && x <= TROUGH.x1 && y >= TROUGH.y0 && y <= TROUGH.y1;
}

/** The mouth's arch: straight jambs up to `springs`, then a half-ellipse to `crown`. */
function inMouth(x: number, z: number): boolean {
  const off = Math.abs(x - MOUTH.cx);
  if (off > MOUTH.halfWidth || z < 0) return false;
  if (z <= MOUTH.springs) return true;
  const rise = MOUTH.crown - MOUTH.springs;
  return ((z - MOUTH.springs) / rise) ** 2 + (off / MOUTH.halfWidth) ** 2 <= 1;
}

function sample(raw: Vec3, scale: number): Hit | null {
  const [x, y, z] = [raw[0] / scale, raw[1] / scale, raw[2] / scale];
  if (z < 0 || z > HEARTH.top) return null;
  const d = footprint(x, y);
  if (d > 0) return null;
  if (inTrough(x, y)) {
    if (z > TROUGH.floor) return null;
    if (z > TROUGH.floor - 0.4) return { part: "coals", at: [x, y] };
  }
  const nearTop = HEARTH.top - z < 0.35;
  if (nearTop && d < -0.2) return { part: "stone", face: "top", chip: false };
  const face = sideFace(x, y);
  if (face === "south" && d > -0.35 && inMouth(x, z)) {
    return { part: "mouth", z, off: Math.abs(x - MOUTH.cx) / MOUTH.halfWidth };
  }
  const chip = CHIPS.some(({ at, r }) => Math.hypot(x - at[0], y - at[1], z - at[2]) < r);
  return { part: "stone", face: nearTop ? "top" : face, chip };
}

/** A fixed scatter of coals, hottest in the middle of the trough, nudged up or down the ramp each frame. */
function coal([x, y]: [number, number], heat: number): number {
  const cell = Math.floor(x * 2) * 7 + Math.floor(y * 2) * 13;
  const grain = Math.abs((Math.sin(cell * 12.9898) * 43758.5453) % 1);
  const middle = 1 - Math.hypot((x - 4) / 2.3, (y - 4.1) / 1.9);
  const step = Math.round(grain * 2 + middle * 2.5 + heat * (grain > 0.5 ? 1 : 0));
  return EMBERS[Math.max(0, Math.min(EMBERS.length - 1, step))]!;
}

function shader(heat: number) {
  return (hit: Hit): number => {
    if (hit.part === "coals") return coal(hit.at, heat);
    if (hit.part === "mouth") {
      if (hit.z > 1.8) return EMBERS[0]!;
      const glow = hit.z < 0.7 ? 4 : hit.z < 1.3 ? 3 : 2;
      return EMBERS[Math.max(1, glow - (hit.off > 0.6 ? 1 : 0) + (heat > 0 ? 1 : 0))]!;
    }
    if (hit.chip) return STONE.chip;
    return STONE[hit.face];
  };
}

const FIRE = new Set(EMBERS);

/** A near-black edge around the stone, as the anvil has; the fire is left unedged. */
function edge(pixels: Int16Array, size: number): Int16Array {
  const out = pixels.slice();
  const stone = (u: number, v: number) => {
    if (u < 0 || v < 0 || u >= size || v >= size) return false;
    const index = pixels[v * size + u]!;
    return index >= 0 && !FIRE.has(index);
  };
  for (let v = 0; v < size; v++) {
    for (let u = 0; u < size; u++) {
      if (pixels[v * size + u]! >= 0) continue;
      if (stone(u - 1, v) || stone(u + 1, v) || stone(u, v - 1) || stone(u, v + 1)) {
        out[v * size + u] = OUTLINE;
      }
    }
  }
  return out;
}

function forgeTile(): TileDef {
  const frames = FRAMES.map(({ light }, column) => ({
    sprite: {
      rect: { x: column * SPRITE_CELLS, y: 0, w: SPRITE_CELLS, h: SPRITE_CELLS },
      base: { x: SPRITE_CELLS - 1, y: SPRITE_CELLS - 1 },
    },
    durationMs: FRAME_MS,
    light: { radius: 6, intensity: light, color: "#ff8e52" },
  }));
  return {
    id: "smithy-forge",
    name: "Forge",
    height: 3,
    type: "simple",
    kind: "prop",
    attributes: {},
    walkable: false,
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    sprite: { frames },
  } as TileDef;
}

async function main() {
  const sheet = new PNG({ width: FRAMES.length * SPRITE_PX, height: SPRITE_PX });
  sheet.data.fill(0);
  const preview = process.env.PREVIEW;
  for (const [column, { heat }] of FRAMES.entries()) {
    const model = {
      sample,
      shade: shader(heat),
      bounds: { min: [0, 0, 0] as Vec3, max: [8, 8, HEARTH.top] as Vec3 },
    };
    const pixels = edge(castModel(model, PROJECTION), SPRITE_PX);
    for (let i = 0; i < pixels.length; i++) {
      if (pixels[i]! < 0) continue;
      paint(sheet, column * SPRITE_PX + (i % SPRITE_PX), Math.floor(i / SPRITE_PX), pixels[i]!);
    }
    if (preview) {
      const big = castModel(model, PROJECTION, 4);
      await writeCast(path.join(preview, `smithy-forge-${column}.png`), big, SPRITE_PX * 4);
    }
  }
  await writeTileset(TILESET_ID, "Smithy Forge", sheet, [forgeTile()]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
