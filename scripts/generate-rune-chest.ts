import { promises as fs } from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { paint, paintRgba, type Rgba, writeTileset } from "./tileset-output";

const TILESET_ID = "rune-chest";
const TILE_ID = "silver-chest";

/** The hand-drawn silver chest this one is made from, in cells of its sheet. */
const SOURCE = { file: "tiny-ranch-tiles.png", x: 16, y: 12 };

const SPRITE_CELLS = 2;
const SPRITE_PX = SPRITE_CELLS * CELL_SIZE;

/** Palette indices. */
const RUNE = 30;
const RUNE_BRIGHT = 29;
const GLINT_CORE = 28;
const GLINT_EDGE = 29;

/** Pixels on the front panel cut as runes: two slashes either side of the lock. */
const RUNE_PIXELS: readonly [x: number, y: number][] = [
  [5, 9],
  [6, 10],
  [10, 9],
  [9, 10],
];

/** The source's two outline colours, the dark blue and the dark plum. */
const OUTLINE_COLOURS = new Set(["72,74,119", "69,41,63"]);

type Pixel = { rgba: Rgba } | { index: number } | null;

async function readSource(): Promise<Pixel[]> {
  const file = path.resolve(import.meta.dirname, "..", "data", "tilesets", SOURCE.file);
  const png = PNG.sync.read(await fs.readFile(file));
  const pixels: Pixel[] = [];
  for (let v = 0; v < SPRITE_PX; v++) {
    for (let u = 0; u < SPRITE_PX; u++) {
      const x = SOURCE.x * CELL_SIZE + u;
      const y = SOURCE.y * CELL_SIZE + v;
      const i = (y * png.width + x) << 2;
      const rgba = [...png.data.subarray(i, i + 4)] as Rgba;
      pixels.push(rgba[3] === 0 ? null : { rgba });
    }
  }
  return pixels;
}

const key = (p: Pixel) => (p && "rgba" in p ? p.rgba.slice(0, 3).join(",") : "");

function carve(source: readonly Pixel[], bright: boolean): Pixel[] {
  const out = source.slice();
  for (const [u, v] of RUNE_PIXELS) out[v * SPRITE_PX + u] = { index: bright ? RUNE_BRIGHT : RUNE };
  return out;
}

/**
 * A glint running down the chest's own outline from its top-left to its
 * bottom right: the outline pixels on one diagonal (`u + v`) take the glint's
 * core colour and the diagonals either side its edge colour.
 */
function glint(pixels: readonly Pixel[], at: number): Pixel[] {
  return pixels.map((p, i) => {
    if (!OUTLINE_COLOURS.has(key(p))) return p;
    const off = Math.abs((i % SPRITE_PX) + Math.floor(i / SPRITE_PX) - at);
    if (off === 0) return { index: GLINT_CORE };
    if (off === 1) return { index: GLINT_EDGE };
    return p;
  });
}

/**
 * Column 0 is the chest at rest. The sweep columns move the glint across it in
 * `SWEEP_STEP` diagonals, from its top-left corner to its foot, and the runes
 * brighten while it passes.
 */
const SWEEP_FROM = 10;
const SWEEP_STEP = 4;
const SWEEP_FRAMES = 5;

function columns(source: readonly Pixel[]): Pixel[][] {
  const lit = carve(source, true);
  const sweep = Array.from({ length: SWEEP_FRAMES }, (_, n) =>
    glint(lit, SWEEP_FROM + n * SWEEP_STEP),
  );
  return [carve(source, false), ...sweep];
}

const REST_MS = 2600;
const SWEEP_MS = 90;

/**
 * Every frame carries the same light, so a glint does not change what the
 * chest lights: a frame whose light differed would be one more light bake for
 * each chunk it reaches, as a lantern's are.
 */
const LIGHT = { radius: 3, intensity: 0.85, color: "#53d5cf" };

function tile(frameCount: number): TileDef {
  const frame = (column: number, durationMs: number) => ({
    sprite: {
      rect: { x: column * SPRITE_CELLS, y: 0, w: SPRITE_CELLS, h: SPRITE_CELLS },
      base: { x: SPRITE_CELLS - 1, y: SPRITE_CELLS - 1 },
    },
    durationMs,
    light: LIGHT,
  });
  return {
    id: TILE_ID,
    type: "simple",
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    sprite: {
      frames: [
        frame(0, REST_MS),
        ...Array.from({ length: frameCount - 1 }, (_, n) => frame(n + 1, SWEEP_MS)),
      ],
    },
  } as TileDef;
}

async function main() {
  const casts = columns(await readSource());
  const sheet = new PNG({ width: casts.length * SPRITE_PX, height: SPRITE_PX });
  sheet.data.fill(0);
  for (const [column, pixels] of casts.entries()) {
    for (const [i, p] of pixels.entries()) {
      if (!p) continue;
      const x = column * SPRITE_PX + (i % SPRITE_PX);
      const y = Math.floor(i / SPRITE_PX);
      if ("index" in p) paint(sheet, x, y, p.index);
      else paintRgba(sheet, x, y, p.rgba);
    }
  }
  await writeTileset(TILESET_ID, "Rune chest", sheet, [tile(casts.length)]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
