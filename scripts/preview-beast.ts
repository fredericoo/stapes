import path from "node:path";
import { parseArgs } from "node:util";
import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import { CELL_SIZE } from "../app/lib/types";
import { type Beast, FACINGS, frameOf, paintBeast, posesOf } from "./quadruped-caster";
import { readJson } from "./tileset-output";

const USAGE = `bun run preview:beast <model.ts> <EXPORT> [--on <ground tile>] [--out <dir>] [--scale <n>]

Casts one beast exported from a model module, every facing and pose, and writes
<out>/<beast id>.png enlarged on the colour of a ground tile (grass-2 by
default), with a line between frames. Rows are south, north, east and west; the
first column is the standing pose. Nothing in data/ is touched.`;

const { values, positionals } = parseArgs({
  args: Bun.argv.slice(2),
  allowPositionals: true,
  options: {
    on: { type: "string", default: "grass-2" },
    out: { type: "string", default: "." },
    scale: { type: "string", default: "6" },
    help: { type: "boolean", default: false },
  },
});

const [modelPath, exportName] = positionals;
if (values.help || !modelPath || !exportName) {
  console.log(USAGE);
  process.exit(values.help ? 0 : 1);
}

const DATA = path.resolve(import.meta.dirname, "..", "data");
const GRID: [number, number, number] = [40, 40, 40];

/**
 * The colour a ground tile mostly is: the commonest opaque pixel of the cell
 * its anchor names. An autotile's or a scatter's anchor is one of its pieces,
 * not the whole of it, but the piece is mostly the ground's own colour.
 */
async function groundColour(tileId: string): Promise<[number, number, number]> {
  const tiles = await readJson<TileDef[]>(path.join(DATA, "tiles.json"));
  const sets = await readJson<{ id: string; file: string }[]>(path.join(DATA, "tilesets.json"));
  const tile = tiles.find((t) => t.id === tileId);
  if (!tile) throw new Error(`There is no tile called ${tileId}`);
  const file = sets.find((set) => set.id === tile.anchor.tilesetId)!.file;
  const art = PNG.sync.read(
    Buffer.from(await Bun.file(path.join(DATA, "tilesets", file)).arrayBuffer()),
  );
  const counts = new Map<number, number>();
  for (let v = 0; v < CELL_SIZE; v++) {
    for (let u = 0; u < CELL_SIZE; u++) {
      const at = ((tile.anchor.y * CELL_SIZE + v) * art.width + tile.anchor.x * CELL_SIZE + u) << 2;
      if (art.data[at + 3] === 0) continue;
      const rgb = (art.data[at]! << 16) | (art.data[at + 1]! << 8) | art.data[at + 2]!;
      counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
    }
  }
  const [rgb] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0x239063];
  return [(rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff];
}

const module: Record<string, unknown> = await import(path.resolve(modelPath));
const beast = module[exportName] as Beast<string> | undefined;
if (!beast?.poses && !beast?.legs) {
  console.error(`${modelPath} exports no beast called ${exportName}`);
  process.exit(1);
}

const scale = Number(values.scale);
const backdrop = await groundColour(values.on!);
const { px } = frameOf(beast);
const sheet = new PNG({ width: posesOf(beast).length * px, height: FACINGS.length * px });
sheet.data.fill(0);
paintBeast(sheet, beast, 0);

const out = new PNG({ width: sheet.width * scale, height: sheet.height * scale });
for (let y = 0; y < out.height; y++) {
  for (let x = 0; x < out.width; x++) {
    const from = (sheet.width * Math.floor(y / scale) + Math.floor(x / scale)) << 2;
    const to = (out.width * y + x) << 2;
    const line = x % (px * scale) === 0 || y % (px * scale) === 0;
    const opaque = sheet.data[from + 3]! > 0;
    for (let c = 0; c < 3; c++) {
      out.data[to + c] = opaque ? sheet.data[from + c]! : line ? GRID[c]! : backdrop[c]!;
    }
    out.data[to + 3] = 255;
  }
}
const file = path.join(path.resolve(values.out!), `${beast.id}.png`);
await Bun.write(file, PNG.sync.write(out));
console.log(
  `${file} — ${beast.name} on ${values.on}, ${FACINGS.length} facings × ${posesOf(beast).length} poses`,
);
