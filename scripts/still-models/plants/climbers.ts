import type { Vec3 } from "../../limb-caster";
import type { Material, PropModel } from "../../prop-model";
import { BARE, flat, model, perFace, random } from "./shared";

const HALF = 4;
const FACES = 4;

/** From the middle of a cell to the side of a wall in it, and to the wall in the cell behind. */
const WALL_FACE = 1;
const BEHIND = -7;

const LEAVES: readonly Material[] = [
  [16, 15, 6],
  [20, 16, 15],
  [15, 6, 6],
];
const STEM = flat(8);

/** Half walls are this tall, so vines that hung lower would lie on the ground. */
const LONGEST_VINE = 4;

/**
 * Leaves and stems on one side of a block, drawn as if it were the south one:
 * `x` runs along the wall and `z` up it, and `y` is the wall's own face.
 */
type Growing = (m: PropModel, y: number, rand: () => number) => void;

function leaf(m: PropModel, at: Vec3, rand: () => number) {
  const size = 0.7 + rand() * 0.4;
  m.ball(at, [size, 0.5, size], LEAVES[Math.floor(rand() * LEAVES.length)]!, BARE);
}

/** Strands over the top edge of the wall under this cell, with leaves lying along that edge. */
const hanging: Growing = (m, y, rand) => {
  const strands = 5;
  for (let i = 0; i < strands; i++) {
    const x = -HALF + 0.8 + ((i + rand() * 0.7) * (2 * HALF - 1.2)) / strands;
    const length = 1 + rand() * (LONGEST_VINE - 1.4);
    m.rod(
      [
        [x, y + 0.2, 0],
        [x, y + 0.2, -length],
      ],
      0.35,
      STEM,
      BARE,
    );
    for (let z = 0; z < length; z += 1.1) {
      leaf(m, [x + (rand() - 0.5) * 1.2, y + 0.3, -z], rand);
    }
    m.ball([x, y - 0.6 - rand(), 0.2], [1.1, 0.9, 0.5], LEAVES[i % 2]!, BARE);
  }
};

/** Stems that climb from the foot of the wall, with leaves to either side. */
const climbing =
  (from: number, to: number): Growing =>
  (m, y, rand) => {
    const stems = 4;
    for (let i = 0; i < stems; i++) {
      let x = -HALF + 1 + ((i + rand() * 0.6) * (2 * HALF - 1.6)) / stems;
      const height = from + rand() * (to - from);
      for (let z = 0; z < height; z += 1) {
        const next = Math.max(-HALF + 0.6, Math.min(HALF - 0.6, x + (rand() - 0.5) * 1.2));
        m.rod(
          [
            [x, y + 0.2, z],
            [next, y + 0.2, Math.min(height, z + 1)],
          ],
          0.35,
          STEM,
          BARE,
        );
        x = next;
        if (rand() < 0.8) leaf(m, [x + (Math.round(z) % 2 ? 0.9 : -0.9), y + 0.4, z + 0.5], rand);
      }
      leaf(m, [x, y + 0.4, height], rand);
    }
  };

/** Turned from south to east, for a side that faces east. */
const EAST = -90;

function growth(seed: number, y: number, turns: readonly number[], growing: Growing): PropModel {
  const m = model();
  const rand = random(seed);
  for (const turn of turns) m.group({ turn }, () => growing(m, y, rand));
  return m;
}

/** Cushions of moss, kept off the edges so that the top of a round pillar holds them. */
function moss(seed: number): PropModel {
  const m = model();
  const rand = random(seed);
  for (let i = 0; i < 4; i++) {
    const at: Vec3 = [(rand() - 0.5) * 4, (rand() - 0.5) * 4, 0];
    const size = 0.9 + rand() * 0.8;
    m.ball(at, [size, size * 0.9, 0.7], LEAVES[i % LEAVES.length]!, BARE);
  }
  return m;
}

/** Vines lie on top of the wall they hang over. Ivy stands in the cell south or east of the wall it climbs. */
export const CLIMBERS: Record<string, PropModel> = {
  ...perFace("vines-south", FACES, (i) => growth(11 + i, WALL_FACE, [0], hanging)),
  ...perFace("vines-east", FACES, (i) => growth(23 + i, WALL_FACE, [EAST], hanging)),
  ...perFace("vines-corner", FACES, (i) => growth(37 + i, WALL_FACE, [0, EAST], hanging)),
  ...perFace("moss-top", FACES, (i) => moss(51 + i)),
  ...perFace("ivy-north", FACES, (i) => growth(61 + i, BEHIND, [0], climbing(2, 4))),
  ...perFace("ivy-west", FACES, (i) => growth(73 + i, BEHIND, [EAST], climbing(2, 4))),
  ...perFace("ivy-tall-north", FACES, (i) => growth(87 + i, BEHIND, [0], climbing(5, 7))),
  ...perFace("ivy-tall-west", FACES, (i) => growth(97 + i, BEHIND, [EAST], climbing(5, 7))),
};
