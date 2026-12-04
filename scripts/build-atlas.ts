import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { PNG } from "pngjs";
import { placesOf } from "../app/editor/compose/components/place";
import type { Atlas } from "../app/lib/atlas";
import { parseMapDoc } from "../app/editor/compose/doc";
import { layOut } from "../app/editor/compose/layout";
import { normalizeTiles, spriteRect, type TileDef, type TileSprite } from "../app/lib/types";
import { buildWorldMap } from "../server/worldMap";

const USAGE = `bun scripts/build-atlas.ts --out <dir> [--tree data/world.json]

Builds the public surface map from a map tree: surface.png, one pixel per cell
coloured by the topmost tile with the light falling from the north-west, and
atlas.json with the named places and where every creature stands on the
surface.`;

const { values } = parseArgs({
  options: {
    out: { type: "string" },
    tree: { type: "string", default: "data/world.json" },
    help: { type: "boolean" },
  },
});
if (values.help || !values.out) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}

const CELL_PX = 8;
const SEA: Rgb = [38, 74, 92];
/** How much brighter a cell is drawn than the one north-west of it, per level it stands above it. */
const SHADE_PER_LEVEL = 0.12;
const SHADE_LIMIT = 0.3;

type Rgb = [number, number, number];
type Placement = { tileId: string };
type FlatMap = { levels: Record<string, Record<string, Placement[]>> };

const treeText = await readFile(values.tree!, "utf8");
const tilesText = await readFile("data/tiles.json", "utf8");
const tiles = normalizeTiles(JSON.parse(tilesText) as unknown[]);
const tilesById = new Map(tiles.map((tile) => [tile.id, tile]));

const built = buildWorldMap(treeText, tilesText);
const map = JSON.parse(built.text) as FlatMap;
const parsed = parseMapDoc(JSON.parse(treeText) as unknown);
if (!parsed.ok) throw new Error(`Not a map tree: ${parsed.reason}`);
const places = placesOf(layOut(parsed.doc));

const sheets = new Map<string, PNG>();
async function sheet(tilesetId: string): Promise<PNG> {
  let png = sheets.get(tilesetId);
  if (!png) {
    png = PNG.sync.read(await readFile(join("data/tilesets", `${tilesetId}.png`)));
    sheets.set(tilesetId, png);
  }
  return png;
}

function spritesOf(tile: TileDef): TileSprite[] {
  return [
    tile.sprite,
    tile.sprites?.s,
    ...Object.values(tile.sprites ?? {}),
    ...Object.values(tile.slices ?? {}),
    ...(tile.scatter ?? []),
    ...Object.values(tile.variants ?? {}),
  ].filter((sprite): sprite is TileSprite => sprite !== undefined);
}

const colours = new Map<string, Rgb | null>();
async function colourOf(tileId: string): Promise<Rgb | null> {
  if (colours.has(tileId)) return colours.get(tileId)!;
  const tile = tilesById.get(tileId);
  let colour: Rgb | null = null;
  if (tile) {
    const png = await sheet(tile.anchor.tilesetId).catch(() => null);
    const sum = [0, 0, 0];
    let count = 0;
    for (const sprite of png ? spritesOf(tile) : []) {
      const frame = sprite.frames[0];
      if (!frame || !png) continue;
      const rect = spriteRect(tile.anchor, frame.sprite);
      for (let py = rect.y * CELL_PX; py < (rect.y + rect.h) * CELL_PX; py++) {
        for (let px = rect.x * CELL_PX; px < (rect.x + rect.w) * CELL_PX; px++) {
          if (px >= png.width || py >= png.height) continue;
          const i = (py * png.width + px) * 4;
          if (png.data[i + 3]! < 128) continue;
          sum[0] += png.data[i]!;
          sum[1] += png.data[i + 1]!;
          sum[2] += png.data[i + 2]!;
          count++;
        }
      }
    }
    if (count > 0) colour = [sum[0]! / count, sum[1]! / count, sum[2]! / count];
  }
  colours.set(tileId, colour);
  return colour;
}

/** Bodies and things lying about are not the ground, so a cell is coloured by what is under them. */
function isGround(tileId: string): boolean {
  const kind = tilesById.get(tileId)?.kind;
  return kind !== "battler" && kind !== "item" && kind !== "projectile";
}

let width = 0;
let height = 0;
for (const cells of Object.values(map.levels)) {
  for (const key of Object.keys(cells)) {
    const [x, y] = key.split(",").map(Number) as [number, number];
    width = Math.max(width, x + 1);
    height = Math.max(height, y + 1);
  }
}

const top = new Int16Array(width * height).fill(-32768);
const stacks = new Map<number, Placement[]>();
for (const [level, cells] of Object.entries(map.levels)) {
  const z = Number(level);
  for (const [key, stack] of Object.entries(cells)) {
    if (stack.length === 0) continue;
    const [x, y] = key.split(",").map(Number) as [number, number];
    const i = y * width + x;
    if (z > top[i]!) {
      top[i] = z;
      stacks.set(i, stack);
    }
  }
}

const creatures: Record<string, [number, number][]> = {};
const below: Record<string, [number, number][]> = {};
const groundCounts: Record<string, Map<string, number>> = {};
for (const [level, cells] of Object.entries(map.levels)) {
  const z = Number(level);
  for (const [key, stack] of Object.entries(cells)) {
    let ground: string | undefined;
    for (const placed of stack) if (isGround(placed.tileId)) ground = placed.tileId;
    for (const placed of stack) {
      if (tilesById.get(placed.tileId)?.kind !== "battler") continue;
      const [x, y] = key.split(",").map(Number) as [number, number];
      if (z === top[y * width + x]) (creatures[placed.tileId] ??= []).push([x, y]);
      else (below[placed.tileId] ??= []).push([x, y]);
      if (ground) {
        const counts = (groundCounts[placed.tileId] ??= new Map());
        counts.set(ground, (counts.get(ground) ?? 0) + 1);
      }
    }
  }
}
const grounds = Object.fromEntries(
  Object.entries(groundCounts).map(([id, counts]) => [
    id,
    [...counts].sort((a, b) => b[1] - a[1])[0]![0],
  ]),
);

const png = new PNG({ width, height });
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = y * width + x;
    const stack = stacks.get(i);
    let colour: Rgb = SEA;
    if (stack) {
      for (let s = stack.length - 1; s >= 0; s--) {
        if (!isGround(stack[s]!.tileId)) continue;
        const found = await colourOf(stack[s]!.tileId);
        if (found) {
          colour = found;
          break;
        }
      }
    }
    const z = top[i]!;
    const nw = x > 0 && y > 0 ? top[i - width - 1]! : z;
    const rise = z === -32768 || nw === -32768 ? 0 : z - nw;
    const shade = 1 + Math.max(-SHADE_LIMIT, Math.min(SHADE_LIMIT, rise * SHADE_PER_LEVEL));
    const o = i * 4;
    png.data[o] = Math.min(255, Math.round(colour[0] * shade));
    png.data[o + 1] = Math.min(255, Math.round(colour[1] * shade));
    png.data[o + 2] = Math.min(255, Math.round(colour[2] * shade));
    png.data[o + 3] = 255;
  }
}

const atlas: Atlas = { width, height, places, creatures, below, grounds };
await mkdir(values.out!, { recursive: true });
await writeFile(join(values.out!, "surface.png"), PNG.sync.write(png));
await writeFile(join(values.out!, "atlas.json"), JSON.stringify(atlas));
console.log(
  `[atlas] ${width}×${height} cells, ${places.length} places, ${Object.keys(creatures).length} creatures on the surface`,
);
