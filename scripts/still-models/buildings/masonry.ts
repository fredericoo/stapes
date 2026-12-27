import type { Material, PropModel } from "../../prop-model";
import {
  BARE,
  block,
  HALF,
  LEVEL,
  model,
  onSides,
  paintSouth,
  PLASTER,
  SEEN_SIDES,
  type Side,
} from "./shared";

export type Masonry = { stone: Material; odd: Material; mortar: Material };

export const RUBBLE: Masonry = { stone: [25, 25, 22], odd: [27, 27, 8], mortar: [22, 22, 4] };
export const LIMEWASH: Masonry = { stone: [27, 27, 25], odd: [25, 25, 22], mortar: [25, 25, 22] };
export const BRICKWORK: Masonry = { stone: [27, 22, 8], odd: [27, 25, 22], mortar: [25, 8, 4] };

/**
 * The courses of one level, each with a bed of mortar under it. Joints are
 * where stones meet along a cell, so a run of cells lays the same wall on.
 */
const COURSES = [
  { from: 0, to: 3, joints: [-4, 0], odd: [1] },
  { from: 3, to: 5, joints: [-2, 2], odd: [0] },
  { from: 5, to: 8, joints: [-4, 1], odd: [] },
] as const;

const MORTAR = 1;

/** Courses of stone on the south side of a wall whose face is `out` from the middle and `half` to each side. */
export function layStone(
  m: PropModel,
  { odd, mortar }: Masonry,
  {
    height = LEVEL,
    half = HALF,
    out = HALF,
  }: { height?: number; half?: number; out?: number } = {},
) {
  const within = (x: number) => Math.max(-half, Math.min(half, x));
  for (const course of COURSES) {
    if (course.from >= height) continue;
    const top = Math.min(course.to, height);
    course.odd.forEach((stone) => {
      const left = within(course.joints[stone]!);
      const right = within(course.joints[stone + 1] ?? HALF);
      if (right > left) paintSouth(m, [left, course.from], [right, top], odd, out);
    });
    paintSouth(m, [-half, course.from], [half, course.from + MORTAR], mortar, out + 0.05);
    for (const joint of course.joints) {
      if (joint < -half || joint + MORTAR > half) continue;
      paintSouth(m, [joint, course.from], [joint + MORTAR, top], mortar, out + 0.05);
    }
  }
}

export function stoneBlock(
  masonry: Masonry,
  height = LEVEL,
  sides: readonly Side[] = SEEN_SIDES,
): PropModel {
  const m = block(model(), height, masonry.stone);
  onSides(m, sides, () => layStone(m, masonry, { height }));
  return m;
}

const MARBLE: Material = [27, 28, 25];
const MARBLE_SHAFT: Material = [28, 27, 25];
const FLUTE: Material = [27, 25, 22];
const CRACK: Material = [22, 22, 8];

const PILLAR_PART = 4;
const SHAFT = 2.6;

type PillarPart = { base?: boolean; capital?: boolean; cracked?: number };

/** Half a level of a marble pillar, which is stacked out of a bottom, middles and a top. */
function pillar({ base, capital, cracked }: PillarPart): PropModel {
  const m = model();
  m.cone([0, 0, 0], SHAFT, [0, 0, PILLAR_PART], SHAFT, MARBLE_SHAFT, BARE);
  for (const turn of [20, -20, -70, -110]) {
    m.group({ turn }, () => paintSouth(m, [-0.4, 0], [0.4, PILLAR_PART], FLUTE, SHAFT));
  }
  if (base) {
    m.box([-HALF, -HALF, 0], [HALF, HALF, 1], MARBLE, BARE);
    m.cone([0, 0, 1], 3.6, [0, 0, 2], 3, MARBLE_SHAFT, BARE);
  }
  if (capital) {
    m.cone([0, 0, 1.5], SHAFT, [0, 0, 2.6], 3.6, MARBLE_SHAFT, BARE);
    m.box([-HALF, -HALF, 2.5], [HALF, HALF, PILLAR_PART], MARBLE, BARE);
  }
  if (cracked !== undefined) {
    m.group({ turn: cracked }, () => {
      paintSouth(m, [-0.5, 2], [0.5, 4], CRACK, SHAFT + 0.1);
      paintSouth(m, [0.3, 0.8], [1.3, 2.2], CRACK, SHAFT + 0.1);
    });
  }
  return m;
}

function brokenPillar(): PropModel {
  const m = model();
  m.cone([0, 0, 0], SHAFT, [0, 0, 1.6], SHAFT, MARBLE_SHAFT, BARE);
  m.cone([-0.7, -0.7, 1.6], 1.8, [-0.9, -0.9, 3.4], 1.2, MARBLE_SHAFT, BARE);
  for (const turn of [20, -70]) {
    m.group({ turn }, () => paintSouth(m, [-0.4, 0], [0.4, 1.6], FLUTE, SHAFT));
  }
  m.ball([2.6, 2.4, 0.5], [1, 0.8, 0.7], FLUTE);
  m.ball([-2.8, 2.2, 0.4], [0.7, 0.7, 0.5], FLUTE);
  return m;
}

/** A dressed block, with a groove round its foot that marks one from the next in a stack. */
function dressedBlock(height: number, stone: Material, groove: Material): PropModel {
  const m = block(model(), height, stone);
  onSides(m, SEEN_SIDES, () => {
    paintSouth(m, [-HALF, 0], [HALF, 1], groove);
    paintSouth(m, [-HALF, 1], [-HALF + 1, height], groove);
  });
  return m;
}

function brickSlab(height: number): PropModel {
  return stoneBlock({ stone: [25, 22, 8], odd: [25, 25, 22], mortar: [22, 8, 4] }, height);
}

function timberBlock(): PropModel {
  const m = block(model(), 4, [13, 11, 3]);
  for (const y of [-2.2, -0.2, 1.8]) {
    m.sheet(
      [
        [-HALF, y, 4.05],
        [HALF, y, 4.05],
        [HALF, y + 0.6, 4.05],
        [-HALF, y + 0.6, 4.05],
      ],
      [11, 11, 11],
      BARE,
    );
  }
  onSides(m, SEEN_SIDES, () => {
    paintSouth(m, [-HALF, 0], [HALF, 1], [3, 3, 2]);
    paintSouth(m, [-HALF, 2], [HALF, 2.6], [3, 3, 2]);
  });
  return m;
}

function rubble(stones: readonly (readonly [number, number, number])[]): PropModel {
  const m = model();
  stones.forEach(([x, y, r], i) => {
    m.ball([x, y, r * 0.55], [r, r * 0.85, r * 0.75], i % 3 === 1 ? [25, 22, 8] : [27, 25, 22]);
  });
  return m;
}

export const MASONRY: Record<string, PropModel> = {
  plaster: block(model(), 4, PLASTER),
  "marble-block": dressedBlock(4, MARBLE, [27, 25, 22]),
  "brick-slab": brickSlab(4),
  "stone-wall": stoneBlock(BRICKWORK),
  "timber-block": timberBlock(),
  "marble-pillar-bottom": pillar({ base: true }),
  "marble-pillar-middle": pillar({}),
  "marble-pillar-top": pillar({ capital: true }),
  "marble-pillar-bottom-cracked": pillar({ base: true, cracked: -20 }),
  "marble-pillar-middle-cracked": pillar({ cracked: 10 }),
  "marble-pillar-middle-cracked-2": pillar({ cracked: -75 }),
  "marble-pillar-top-cracked": pillar({ capital: true, cracked: -10 }),
  "marble-pillar-broken": brokenPillar(),
  "rubble#0": rubble([
    [-1.6, -0.8, 1.7],
    [1.6, 0.4, 1.4],
    [-0.4, 2.2, 1],
    [2.4, -2, 0.9],
  ]),
  "rubble#1": rubble([
    [1.2, -1.2, 1.8],
    [-2, 0.6, 1.3],
    [0.8, 2, 1.1],
    [-0.8, -2.6, 0.8],
  ]),
};
