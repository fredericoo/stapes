import { NUMBERS_PER_PART, type StillModel } from "./format";

/** Room for the outline, and for a pixel mark, which is drawn from its corner. */
const MARGIN_PX = 2;

export type StillBounds = { left: number; right: number; top: number; bottom: number };

/** The art pixels a model covers in any of its poses, measured from its foot on the screen. */
export function stillBounds(model: StillModel, turn: number, upScale = 1): StillBounds {
  const bounds = { left: 0, right: 0, top: 0, bottom: 0 };
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const cover = (x: number, y: number, z: number, dx = 0, dy = 0) => {
    const east = x * cos - y * sin;
    const south = x * sin + y * cos;
    const across = east - south;
    const down = (east + south) / 2 - z * upScale;
    bounds.left = Math.min(bounds.left, across - dx);
    bounds.right = Math.max(bounds.right, across + dx);
    bounds.top = Math.min(bounds.top, down - dy);
    bounds.bottom = Math.max(bounds.bottom, down + dy);
  };
  const round = (x: number, y: number, z: number, r: number, tall = r) =>
    cover(x, y, z, r * Math.SQRT2, Math.hypot(r / Math.SQRT2, tall * upScale));

  for (const pose of model.poses) {
    model.parts.forEach(({ shape }, part) => {
      const n = pose.slice(part * NUMBERS_PER_PART, (part + 1) * NUMBERS_PER_PART);
      const [ax, ay, az, aw, bx, by, bz, bw, cx, cy, cz, cw] = n;
      if (shape === 0) {
        round(ax!, ay!, az!, Math.max(bx!, by!), bz!);
      } else if (shape === 1 || shape === 5) {
        round(ax!, ay!, az!, aw!);
        round(bx!, by!, bz!, bw!);
      } else if (shape === 2) {
        cover(ax!, ay!, az!);
        cover(bx!, by!, bz!);
        cover(cx!, cy!, cz!);
      } else if (shape === 3) {
        cover(ax!, ay!, az!);
      } else {
        for (const i of [-1, 1]) {
          for (const j of [-1, 1]) {
            for (const k of [-1, 1]) {
              cover(
                ax! + i * bx! + j * cx! + k * aw!,
                ay! + i * by! + j * cy! + k * bw!,
                az! + i * bz! + j * cz! + k * cw!,
              );
            }
          }
        }
      }
    });
  }
  return {
    left: Math.floor(bounds.left) - MARGIN_PX,
    right: Math.ceil(bounds.right) + MARGIN_PX,
    top: Math.floor(bounds.top) - MARGIN_PX,
    bottom: Math.ceil(bounds.bottom) + MARGIN_PX,
  };
}
