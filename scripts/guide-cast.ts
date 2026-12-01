import path from "node:path";
import { parseArgs } from "node:util";
import { PNG } from "pngjs";
import type { Projection, Vec3 } from "./limb-caster";
import { castModel } from "./model-caster";
import { paletteRgba } from "./tileset-output";

/**
 * Solid shapes cast through the game's projection, to look at before drawing:
 * a box, a slab swung about a hinge, a union of them. The cast is a guide to
 * where an edge falls at each angle, not art for the game; draw the art by
 * hand or by a caster, then hold it against the guide frame by frame.
 */

/** Palette indices for each way a face can point. Only top, south and east face the camera unturned. */
export type Ramp = {
  top: number;
  south: number;
  east: number;
  north: number;
  west: number;
  bottom: number;
};

/** The wooden-box ramp, which is what the mimic's lid was checked against. */
export const WOOD: Ramp = { top: 18, south: 13, east: 8, north: 11, west: 11, bottom: 11 };

export type Hit = { normal: Vec3; ramp: Ramp };
export type Solid = (p: Vec3) => Hit | null;

/** An axis-aligned box from `min` to `max`, in pixels of the cell, `z` up and `y` south. */
export function box(min: Vec3, max: Vec3, ramp: Ramp = WOOD): Solid {
  return ([x, y, z]) => {
    if (x < min[0] || x >= max[0] || y < min[1] || y >= max[1] || z < min[2] || z >= max[2])
      return null;
    const gaps: [number, Vec3][] = [
      [max[2] - z, [0, 0, 1]],
      [z - min[2], [0, 0, -1]],
      [max[1] - y, [0, 1, 0]],
      [y - min[1], [0, -1, 0]],
      [max[0] - x, [1, 0, 0]],
      [x - min[0], [-1, 0, 0]],
    ];
    return { normal: gaps.sort((a, b) => a[0] - b[0])[0]![1], ramp };
  };
}

function turn([a, b]: [number, number], rad: number): [number, number] {
  return [a * Math.cos(rad) - b * Math.sin(rad), a * Math.sin(rad) + b * Math.cos(rad)];
}

/**
 * The solid turned `deg` about a line through `pivot` along `axis`, by the
 * right-hand rule: about `x`, positive lifts the south edge; about `y`,
 * positive lifts the west edge. Each point is turned back into the solid's
 * own frame and sampled there, so every pixel of the cast asks the shape once
 * and none is drawn twice.
 */
export function rotate(solid: Solid, axis: "x" | "y", pivot: Vec3, deg: number): Solid {
  const rad = (deg * Math.PI) / 180;
  const [i, j] = axis === "x" ? [1, 2] : [2, 0];
  return (p) => {
    const local: Vec3 = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]];
    [local[i], local[j]] = turn([local[i]!, local[j]!], -rad);
    const hit = solid([local[0] + pivot[0], local[1] + pivot[1], local[2] + pivot[2]]);
    if (!hit) return null;
    const normal: Vec3 = [...hit.normal];
    [normal[i], normal[j]] = turn([normal[i]!, normal[j]!], rad);
    return { ...hit, normal };
  };
}

/** The first of the solids that holds the point. */
export function union(...solids: Solid[]): Solid {
  return (p) => {
    for (const solid of solids) {
      const hit = solid(p);
      if (hit) return hit;
    }
    return null;
  };
}

function shade({ normal: [x, y, z], ramp }: Hit): number {
  const [ax, ay, az] = [Math.abs(x), Math.abs(y), Math.abs(z)];
  if (az >= ax && az >= ay) return z > 0 ? ramp.top : ramp.bottom;
  if (ay >= ax) return y > 0 ? ramp.south : ramp.north;
  return x > 0 ? ramp.east : ramp.west;
}

/** A sheet of guides: one row per facing or motion, one column per frame. */
export type Guide = { projection: Projection; rows: { label: string; frames: Solid[] }[] };

const BACKDROP = [230, 194, 138, 255];
const GRID = [40, 40, 40, 255];

/** Casts every frame of the guide and writes them enlarged `scale` times, with a line between frames. */
export async function writeGuide(file: string, guide: Guide, scale = 8) {
  const px = guide.projection.spritePx;
  const columns = Math.max(...guide.rows.map((row) => row.frames.length));
  const sheet = new PNG({ width: columns * px * scale, height: guide.rows.length * px * scale });
  guide.rows.forEach((row, r) =>
    row.frames.forEach((solid, c) => {
      const pixels = castModel({ sample: solid, shade }, guide.projection);
      for (let y = 0; y < px * scale; y++) {
        for (let x = 0; x < px * scale; x++) {
          const index = pixels[Math.floor(y / scale) * px + Math.floor(x / scale)]!;
          const colour = x === 0 || y === 0 ? GRID : index >= 0 ? paletteRgba(index) : BACKDROP;
          const at = ((r * px * scale + y) * sheet.width + c * px * scale + x) << 2;
          for (let k = 0; k < 4; k++) sheet.data[at + k] = colour[k]!;
        }
      }
    }),
  );
  await Bun.write(file, PNG.sync.write(sheet));
}

const USAGE = `bun run guide:cast <guides.ts> [--out <file.png>] [--scale <n>]

Casts the Guide a module exports by default, built from box, rotate and union
in scripts/guide-cast.ts, and writes the frames as one enlarged sheet.`;

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    allowPositionals: true,
    options: {
      out: { type: "string", default: "guide.png" },
      scale: { type: "string", default: "8" },
      help: { type: "boolean", default: false },
    },
  });
  if (values.help || !positionals[0]) {
    console.log(USAGE);
    process.exit(values.help ? 0 : 1);
  }
  const guide = ((await import(path.resolve(positionals[0]))) as { default: Guide }).default;
  await writeGuide(path.resolve(values.out!), guide, Number(values.scale));
  console.log(
    `${values.out} — ${guide.rows.map((row) => `${row.label} ×${row.frames.length}`).join(", ")}`,
  );
}
