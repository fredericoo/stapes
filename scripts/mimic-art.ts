import { PNG } from "pngjs";
import { CELL_SIZE } from "../app/lib/types";
import { type Facing, FACINGS, cast, frameOf, posesOf } from "./quadruped-caster";
import { CRATE_MIMIC, MIMIC_LID_DEG, MIMIC_LIFT_PX } from "./shore-beasts-model";
import { paint, paletteRgba } from "./tileset-output";

const MAW = 0;
const INNER_WALL = 11;
const TOOTH = 28;
const TONGUE = 10;
const EYE = 19;
const LID_UNDERSIDE = 11;
const LID_EDGE = 2;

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

type LidView = { px: number; ground: number; zTop: number; side: number; lidArt: Pixel[] };

/** A square of the lid from how far it is from the hinge and along it: `lidCoords` the other way round. */
function squareOf(facing: Facing, d: number, along: number, side: number): [number, number] {
  const [ax, ay] = AHEAD[facing];
  if (ay === 1) return [along, d];
  if (ay === -1) return [along, side - 1 - d];
  if (ax === 1) return [d, along];
  return [side - 1 - d, along];
}

/**
 * The lid open `deg` about its hinge, the size of the box's top and a pixel
 * thick. Each pixel is cast back along the projection's ray onto the lid's
 * top and underside, and shows the one square of the art the nearer hit
 * lands on. Pushing the lid's squares forward through the projection
 * instead drew some art pixels twice where the lid is foreshortened. It has
 * no outline of its own: the top's art already carries the box's edge.
 */
function lidAt(
  facing: Facing,
  deg: number,
  { px, ground, zTop, side, lidArt }: LidView,
): Int16Array {
  const [ax, ay] = AHEAD[facing];
  const rad = (deg * Math.PI) / 180;
  const shown = (-ax - ay) * Math.sin(rad) + Math.cos(rad) > 0;
  const normal = [-ax * Math.sin(rad), -ay * Math.sin(rad), Math.cos(rad)] as const;
  const along3 = [ax === 0 ? 1 : 0, ax === 0 ? 0 : 1, 0] as const;
  const out3 = [ax * Math.cos(rad), ay * Math.cos(rad), Math.sin(rad)] as const;
  const hinge = [ax === -1 ? side : 0, ay === -1 ? side : 0, zTop] as const;
  const slope = normal[0] + normal[1] + normal[2];
  const lid = new Int16Array(px * px).fill(-1);

  for (let v = 0; v < px; v++) {
    for (let u = 0; u < px; u++) {
      const U = u + 0.5 - ground;
      const V = v + 0.5 - ground;
      let best: { t: number; index: number } | null = null;
      for (const offset of [0, -1]) {
        if (Math.abs(slope) < 1e-6) continue;
        const t =
          (offset -
            normal[0] * (U - hinge[0]) -
            normal[1] * (V - hinge[1]) +
            normal[2] * hinge[2]) /
          slope;
        const rel = [U + t - hinge[0], V + t - hinge[1], t - hinge[2]] as const;
        const d = rel[0] * out3[0] + rel[1] * out3[1] + rel[2] * out3[2];
        const along = rel[0] * along3[0] + rel[1] * along3[1];
        if (d < 0 || d >= side || along < 0 || along >= side) continue;
        if (best && best.t >= t) continue;
        const facingUp = offset === 0 ? shown : !shown;
        const [i, j] = squareOf(facing, Math.floor(d), Math.floor(along), side);
        let index = LID_EDGE;
        if (facingUp && offset === 0) index = lidArt[j * side + i] ?? LID_EDGE;
        else if (facingUp) {
          index = d >= side - 1.5 && Math.floor(along) % 2 === 1 ? TOOTH : LID_UNDERSIDE;
        }
        best = { t, index: index < 0 ? LID_EDGE : index };
      }
      if (best) lid[v * px + u] = best.index;
    }
  }

  return lid;
}

/**
 * One frame of the mimic: its legs as cast, the box's own art lifted over
 * them, and with the lid open, the inside of the box and the lid itself.
 * Shut, it is the box's art and nothing else, so it matches `wooden-box`
 * pixel for pixel apart from the legs. Answers palette indices, -1 where
 * empty, `px` square.
 */
function mimicFrame(box: BoxArt, facing: Facing, pose: number): Int16Array {
  const { px, base } = frameOf(CRATE_MIMIC);
  const poses = posesOf(CRATE_MIMIC);
  const out = cast(CRATE_MIMIC, facing, poses[pose]!);
  const lift = MIMIC_LIFT_PX - poses[pose]!.dropPx;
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

  const lid = lidAt(facing, deg, {
    px,
    ground: base * CELL_SIZE,
    zTop: box.heightPx + lift,
    side,
    lidArt,
  });

  for (let n = 0; n < lid.length; n++) if (lid[n]! >= 0) out[n] = lid[n]!;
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
