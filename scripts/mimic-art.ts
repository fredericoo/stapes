import { PNG } from "pngjs";
import { CELL_SIZE } from "../app/lib/types";
import { type Facing, FACINGS, cast, frameOf, posesOf } from "./quadruped-caster";
import { CRATE_MIMIC, MIMIC_LID_DEG, MIMIC_LIFT_PX } from "./shore-beasts-model";
import { paint, paletteRgba } from "./tileset-output";

const OUTLINE = 0;
const MAW = 0;
const INNER_WALL = 11;
const TOOTH = 28;
const TONGUE = 10;
const EYE = 19;
const LID_UNDERSIDE = 11;
const LID_EDGE = 2;
const SAMPLES = 4;

/** The way a facing points on the ground: x is east and y is south. */
const AHEAD: Record<Facing, [number, number]> = {
  n: [0, -1],
  e: [1, 0],
  s: [0, 1],
  w: [-1, 0],
};

/** Where the box's art is: its sprite's top-left pixel in `art`, its size in cells, and the cell its ground is on. */
export type BoxArt = {
  art: PNG;
  x: number;
  y: number;
  cells: number;
  base: number;
  heightPx: number;
};

type Pixel = number;

function readIndex(art: PNG, x: number, y: number): Pixel {
  const at = (y * art.width + x) << 2;
  if (art.data[at + 3]! === 0) return -1;
  for (let index = 0; ; index++) {
    const [r, g, b] = paletteRgba(index);
    if (r === art.data[at] && g === art.data[at + 1] && b === art.data[at + 2]) return index;
    if (index > 64) throw new Error(`a pixel of the box at ${x},${y} is not in the palette`);
  }
}

/**
 * How far a square of the lid is from its hinge and along it. The hinge runs
 * along the back of the top, the edge away from where the mimic faces, so
 * the lid opens towards whatever it is walking at.
 */
function lidCoords(facing: Facing, i: number, j: number, side: number) {
  const [ax, ay] = AHEAD[facing];
  if (ay === 1) return { d: j, along: i };
  if (ay === -1) return { d: side - j, along: i };
  if (ax === 1) return { d: i, along: j };
  return { d: side - i, along: j };
}

/**
 * One frame of the mimic: its legs as cast, the box's own art lifted over
 * them, and with the lid open, the inside of the box and the lid itself. The
 * lid is the box's top face swung about its hinge and put through the
 * projection a quarter of a pixel at a time, so it is the size the top was
 * and its art is the top's art, foreshortened. Answers palette indices, -1
 * where empty, `px` square.
 */
function mimicFrame(box: BoxArt, facing: Facing, pose: number): Int16Array {
  const { px, base } = frameOf(CRATE_MIMIC);
  const poses = posesOf(CRATE_MIMIC);
  const out =
    pose === 0 ? new Int16Array(px * px).fill(-1) : cast(CRATE_MIMIC, facing, poses[pose]!);
  const lift = pose === 0 ? 0 : MIMIC_LIFT_PX - poses[pose]!.dropPx;
  const deg = MIMIC_LID_DEG[pose] ?? 0;
  const spritePx = box.cells * CELL_SIZE;
  const left = (base - box.base) * CELL_SIZE - lift;
  const top = (base - box.base) * CELL_SIZE - lift;

  for (let v = 0; v < spritePx; v++) {
    for (let u = 0; u < spritePx; u++) {
      const index = readIndex(box.art, box.x + u, box.y + v);
      if (index >= 0) out[(top + v) * px + left + u] = index;
    }
  }
  if (deg === 0) return out;

  const side = CELL_SIZE;
  const square = box.base * CELL_SIZE - box.heightPx;
  const lidArt: Pixel[] = [];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      lidArt.push(readIndex(box.art, box.x + square + i, box.y + square + j));
    }
  }

  for (let j = 1; j < side - 1; j++) {
    for (let i = 1; i < side - 1; i++) {
      const { d, along } = lidCoords(facing, i, j, side - 1);
      let index = MAW;
      if (d === 1) index = INNER_WALL;
      if (d === 2 && (along === 2 || along === 5)) index = EYE;
      if ((d === 3 || d === 4) && (along === 3 || along === 4)) index = TONGUE;
      if (d === side - 2) index = along % 2 === 1 ? TOOTH : MAW;
      out[(top + square + j) * px + left + square + i] = index;
    }
  }

  const [ax, ay] = AHEAD[facing];
  const rad = (deg * Math.PI) / 180;
  const shown = (-ax - ay) * Math.sin(rad) + Math.cos(rad) > 0;
  const normal = [-ax * Math.sin(rad), -ay * Math.sin(rad), Math.cos(rad)];
  const ground = base * CELL_SIZE;
  const zTop = box.heightPx + lift;
  const nearest = new Float32Array(px * px).fill(-Infinity);
  const lid = new Int16Array(px * px).fill(-1);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      for (let sj = 0; sj < SAMPLES; sj++) {
        for (let si = 0; si < SAMPLES; si++) {
          const fi = i + (si + 0.5) / SAMPLES;
          const fj = j + (sj + 0.5) / SAMPLES;
          const { d } = lidCoords(facing, fi, fj, side);
          const hingeX = ax === 0 ? fi : ax === 1 ? 0 : side;
          const hingeY = ay === 0 ? fj : ay === 1 ? 0 : side;
          for (const [layer, depth] of [
            [0, 0],
            [1, -1],
          ] as const) {
            const x = hingeX + ax * d * Math.cos(rad) + normal[0]! * depth;
            const y = hingeY + ay * d * Math.cos(rad) + normal[1]! * depth;
            const z = zTop + d * Math.sin(rad) + normal[2]! * depth;
            const u = Math.floor(ground + x - z);
            const v = Math.floor(ground + y - z);
            if (u < 0 || v < 0 || u >= px || v >= px) continue;
            const n = v * px + u;
            const near = x + y + z;
            if (near <= nearest[n]!) continue;
            nearest[n] = near;
            const facingUp = layer === 0 ? shown : !shown;
            let index = LID_EDGE;
            if (facingUp && layer === 0) index = lidArt[j * side + i] ?? LID_EDGE;
            else if (facingUp) {
              const { along } = lidCoords(facing, i, j, side - 1);
              index = d > side - 1.5 && along % 2 === 1 ? TOOTH : LID_UNDERSIDE;
            }
            lid[n] = index < 0 ? LID_EDGE : index;
          }
        }
      }
    }
  }

  const filledLid = (u: number, v: number) =>
    u >= 0 && v >= 0 && u < px && v < px && lid[v * px + u]! >= 0;
  for (let n = 0; n < lid.length; n++) if (lid[n]! >= 0) out[n] = lid[n]!;
  for (let n = 0; n < lid.length; n++) {
    if (out[n]! >= 0) continue;
    const u = n % px;
    const v = Math.floor(n / px);
    if (filledLid(u - 1, v) || filledLid(u + 1, v) || filledLid(u, v - 1) || filledLid(u, v + 1)) {
      out[n] = OUTLINE;
    }
  }
  return out;
}

/**
 * Paints every facing and pose of the mimic into `sheet`, a row of frames per
 * facing from pixel row `topPx`, over whatever `stackBeasts` cast there.
 */
export function paintMimic(sheet: PNG, topPx: number, box: BoxArt) {
  const { px } = frameOf(CRATE_MIMIC);
  FACINGS.forEach((facing, row) => {
    posesOf(CRATE_MIMIC).forEach((_, pose) => {
      const frame = mimicFrame(box, facing, pose);
      const x0 = pose * px;
      const y0 = topPx + row * px;
      for (let n = 0; n < frame.length; n++) {
        const at = ((y0 + Math.floor(n / px)) * sheet.width + x0 + (n % px)) << 2;
        sheet.data.fill(0, at, at + 4);
        if (frame[n]! >= 0) paint(sheet, x0 + (n % px), y0 + Math.floor(n / px), frame[n]!);
      }
    });
  });
}
