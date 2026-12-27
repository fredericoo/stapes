import type { Material, PropModel } from "../../prop-model";
import type { Vec3 } from "../../limb-caster";
import { BARE, HALF, model, PLASTER } from "./shared";

type Covering = {
  slope: Material;
  /** The shadow under each course's edge. */
  course: Material;
  /** Single lighter shingles. */
  odd: Material;
  edge: Material;
  thickness: number;
  overhang: number;
};

const shingles = (slope: Material, course: Material, odd: Material): Covering => ({
  slope,
  course,
  odd,
  edge: course,
  thickness: 1,
  overhang: 1,
});

const RED = shingles([9, 3, 3], [3, 2, 2], [10, 9, 3]);
const YELLOW = shingles([18, 13, 11], [13, 11, 3], [19, 18, 13]);
const BLUE = shingles([23, 7, 5], [7, 5, 4], [24, 23, 7]);
const THATCH: Covering = {
  slope: [19, 18, 13],
  course: [18, 13, 11],
  odd: [21, 19, 18],
  edge: [18, 13, 11],
  thickness: 1.8,
  overhang: 1.6,
};

/** A point on a slope: `x` along the eave, `up` from its low edge towards its high one, `out` above it. */
type OnSlope = (x: number, up: number, out?: number) => Vec3;

const CELL = 2 * HALF;

/**
 * Each course is laid a little steeper than the roof. That is what turns a low
 * roof's north and east slopes far enough from the light to be shaded.
 */
const COURSE = 4;
const COURSE_LIFT = 0.45;
const LIFT = 0.06;

/** Marks on a slope show only on the ones that face the viewer: the others are drawn too narrow for them. */
const FACING_THE_VIEWER = 0.5;

function cover(m: PropModel, at: OnSlope, run: number, covering: Covering) {
  const { slope, course, odd, edge, thickness, overhang } = covering;
  const quad = ([x0, up0, out0]: Vec3, [x1, up1, out1]: Vec3, paint: Material) =>
    m.sheet(
      [at(x0, up0, out0), at(x1, up0, out0), at(x1, up1, out1), at(x0, up1, out1)],
      paint,
      BARE,
    );

  quad([-HALF, -overhang, thickness], [HALF, 0, thickness], slope);
  for (let up = 0; up < run; up += COURSE) {
    quad([-HALF, up, thickness], [HALF, up + COURSE, thickness + COURSE_LIFT], slope);
  }
  quad([-HALF, 0, thickness + LIFT], [HALF, 1, thickness + LIFT], course);
  quad([-HALF, -overhang, 0], [HALF, -overhang, thickness], edge);
  for (const x of [-HALF, HALF]) {
    m.sheet(
      [at(x, -overhang), at(x, run), at(x, run, thickness), at(x, -overhang, thickness)],
      edge,
      BARE,
    );
  }

  const level = at(0, 0);
  const above = at(0, 1);
  const outward: Vec3 = [level[0] - above[0], level[1] - above[1], FACING_THE_VIEWER];
  const mark = (x: number, up: number, [index]: Material) => {
    if (up < run) m.pixel(at(x + 0.5, up + 0.5, thickness + COURSE_LIFT), index, outward);
  };
  for (const x of [-4, -3, -2, 0, 1, 2]) mark(x, 4, course);
  for (const up of [1, 2, 3]) mark(-1, up, course);
  for (const up of [5, 6, 7]) mark(3, up, course);
  for (const x of [1, 2]) mark(x, 2, odd);
  mark(-3, 6, odd);
}

/** An eave facing south is low along its north edge and rises to the south, and what is under it is wall. */
function eave(rise: number, covering: Covering): PropModel {
  const m = model();
  m.prism(
    [
      [-HALF, -HALF, 0],
      [-HALF, HALF, 0],
      [-HALF, HALF, rise],
    ],
    [CELL, 0, 0],
    PLASTER,
    BARE,
  );
  const pitch = rise / CELL;
  cover(m, (x, up, out = 0) => [x, up - HALF, up * pitch + out], CELL, covering);
  return m;
}

/** A ridge facing south runs from north to south, and falls to the east and the west. */
function ridge(rise: number, covering: Covering): PropModel {
  const m = model();
  m.prism(
    [
      [-HALF, -HALF, 0],
      [HALF, -HALF, 0],
      [0, -HALF, rise],
    ],
    [0, CELL, 0],
    PLASTER,
    BARE,
  );
  const pitch = rise / HALF;
  for (const side of [-1, 1]) {
    cover(m, (x, up, out = 0) => [side * (HALF - up), x, up * pitch + out], HALF, covering);
  }
  return m;
}

const STEEP = 8;
const LOW = 4;

export const ROOFS: Record<string, PropModel> = {
  "roof-1": eave(STEEP, RED),
  "roof-2": eave(STEEP, YELLOW),
  "roof-4": eave(STEEP, BLUE),
  "roof-3": ridge(STEEP / 2, RED),
  "roof-5": ridge(STEEP / 2, YELLOW),
  "roof-6": ridge(STEEP / 2, BLUE),
  "low-roof-red": eave(LOW, RED),
  "low-roof-red-ridge": ridge(LOW / 2, RED),
  "low-roof-yellow": eave(LOW, YELLOW),
  "low-roof-yellow-ridge": ridge(LOW / 2, YELLOW),
  "low-roof-blue": eave(LOW, BLUE),
  "low-roof-blue-ridge": ridge(LOW / 2, BLUE),
  "thatch-roof": eave(STEEP, THATCH),
  "thatch-roof-ridge": ridge(STEEP / 2, THATCH),
  "low-roof-thatch": eave(LOW, THATCH),
  "low-roof-thatch-ridge": ridge(LOW / 2, THATCH),
};
