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

export type Masonry = { stone: Material; odd: Material; mortar: Material; top?: Material };

export const RUBBLE: Masonry = { stone: [25, 25, 22], odd: [27, 27, 8], mortar: [22, 22, 4] };
export const LIMEWASH: Masonry = { stone: [27, 27, 25], odd: [25, 25, 22], mortar: [25, 25, 22] };
export const BRICKWORK: Masonry = { stone: [27, 22, 8], odd: [27, 25, 22], mortar: [25, 8, 4] };

/** The rubble inside a wall. */
const DARK_TOP: Material = [8, 4, 2];

/**
 * The courses of one level, each with a bed of mortar under it. Joints are
 * where stones meet along a cell, so a run of cells lays the same wall on.
 */
const COURSES = [
  { from: 0, to: 2.5, joints: [-4, 0], odd: [1] },
  { from: 2.5, to: 4, joints: [-2, 2], odd: [0] },
  { from: 4, to: 6.5, joints: [-4, 1], odd: [] },
  { from: 6.5, to: 8, joints: [-3, 3], odd: [] },
] as const;

const JOINT = 1;
const BED = 0.5;

/** Courses of stone on the south side of a wall whose face is `out` from the middle, along `span` of it. */
export function layStone(
  m: PropModel,
  { odd, mortar }: Masonry,
  {
    height = LEVEL,
    span: [start, end] = [-HALF, HALF],
    out = HALF,
  }: { height?: number; span?: readonly [number, number]; out?: number } = {},
) {
  const within = (x: number) => Math.max(start, Math.min(end, x));
  for (const course of COURSES) {
    if (course.from >= height) continue;
    const top = Math.min(course.to, height);
    course.odd.forEach((stone) => {
      const left = within(course.joints[stone]!);
      const right = within(course.joints[stone + 1] ?? HALF);
      if (right > left) paintSouth(m, [left, course.from], [right, top], odd, out);
    });
    paintSouth(m, [start, course.from], [end, course.from + BED], mortar, out + 0.05);
    for (const joint of course.joints) {
      if (joint < start || joint + JOINT > end) continue;
      paintSouth(m, [joint, course.from], [joint + JOINT, top], mortar, out + 0.05);
    }
  }
}

export function stoneBlock(
  masonry: Masonry,
  height = LEVEL,
  sides: readonly Side[] = SEEN_SIDES,
): PropModel {
  const m = block(model(), height, masonry.stone);
  if (masonry.top !== undefined) {
    m.box([-HALF, -HALF, height - 0.5], [HALF, HALF, height + 0.02], masonry.top, BARE);
  }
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
  return stoneBlock(
    { stone: [25, 22, 8], odd: [25, 25, 22], mortar: [22, 8, 4], top: DARK_TOP },
    height,
  );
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

export const MASONRY: Record<string, PropModel> = {
  plaster: block(model(), 4, PLASTER),
  "marble-block": dressedBlock(4, MARBLE, [27, 25, 22]),
  "brick-slab": brickSlab(4),
  "stone-wall": stoneBlock({ ...BRICKWORK, top: DARK_TOP }),
  "timber-block": timberBlock(),
  "marble-pillar-bottom": pillar({ base: true }),
  "marble-pillar-middle": pillar({}),
  "marble-pillar-top": pillar({ capital: true }),
  "marble-pillar-bottom-cracked": pillar({ base: true, cracked: -20 }),
  "marble-pillar-middle-cracked": pillar({ cracked: 10 }),
  "marble-pillar-middle-cracked-2": pillar({ cracked: -75 }),
  "marble-pillar-top-cracked": pillar({ capital: true, cracked: -10 }),
  "marble-pillar-broken": brokenPillar(),
};
