import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { IRON, PLANK, WHITE, WOOD, WOOD_DARK } from "./materials";

function legs(model: PropModel, x: number, y: number, top: number, half: number): PropModel {
  for (const east of [-x, x]) {
    for (const south of [-y, y]) {
      model.box([east - half, south - half, 0], [east + half, south + half, top], WOOD);
    }
  }
  return model;
}

const table = legs(new PropModel(), 2.9, 2.6, 3, 0.6).box([-4, -3.6, 3], [4, 3.6, 4], PLANK);

const stool = legs(new PropModel(), 1.2, 1.2, 1.6, 0.4).cone(
  [0, 0, 1.4],
  2.2,
  [0, 0, 2.2],
  2.2,
  PLANK,
);

const chair = legs(new PropModel(), 1.85, 1.85, 2, 0.45)
  .box([-2.3, -2.3, 1.7], [2.3, 2.3, 2.5], PLANK)
  .box([-2.3, -2.4, 2.5], [2.3, -1.6, 4.9], PLANK)
  .box([-1.3, -1.65, 3], [1.3, -1.5, 4.2], WOOD_DARK);

const barrel = new PropModel()
  .lathe(
    [0, 0],
    [
      [0, 3],
      [1.4, 3.6],
      [4.2, 3.6],
      [5.6, 3],
    ],
    WOOD,
  )
  .cone([0, 0, 1], 3.7, [0, 0, 1.8], 3.8, IRON)
  .cone([0, 0, 3.8], 3.8, [0, 0, 4.6], 3.7, IRON)
  .cone([0, 0, 5.6], 3.1, [0, 0, 6], 3.1, WOOD_DARK)
  .cone([0, 0, 6], 2.3, [0, 0, 6.1], 2.3, PLANK);

/** The feet point the way a bed faces, so its pillow is at the north end. */
function bed(blanket: Material, fold: Material): PropModel {
  return new PropModel()
    .box([-3.4, -7.6, 0], [3.4, 7.6, 1], WOOD_DARK)
    .box([-3.4, -7.8, 0], [3.4, -7, 3.6], WOOD)
    .box([-3.1, -7, 1], [3.1, 7.4, 2], WHITE)
    .ball([0, -5.2, 2.2], [2.4, 1.4, 0.9], WHITE)
    .box([-3.4, -2, 0.8], [3.4, 7.6, 2.5], blanket)
    .box([-3.4, -3.2, 0.8], [3.4, -2, 2.8], fold);
}

type Book = { x: number; w: number; z: number; tall: number; cover: Material };

const RED: Material = [10, 10, 9];
const BLUE: Material = [24, 24, 23];
const GREEN: Material = [16, 16, 6];
const PURPLE: Material = [26, 26, 7];
const OCHRE: Material = [19, 19, 17];
const BROWN: Material = [18, 13, 11];
const TEAL: Material = [30, 30, 6];
const PAPER: Material = [28, 27, 25];

const LOW = 0.6;
const HIGH = 3.4;

/** Upright books side by side on the shelf at `z`, one pixel thick, with gaps where there is none. */
const row = (z: number, books: readonly (readonly [number, Material] | null)[]): Book[] =>
  books.flatMap((book, i) => (book ? [{ x: i - 3, w: 1, z, tall: book[0], cover: book[1] }] : []));

/** Books lying flat on each other, the lowest first. */
const pile = (z: number, x: number, covers: readonly Material[]): Book[] =>
  covers.map((cover, i) => ({ x, w: 3, z: z + i, tall: 1, cover }));

/** It keeps its back to the edge of the cell behind it, where the wall is. */
function bookshelf(books: readonly Book[]): PropModel {
  const model = new PropModel()
    .box([-4, -4, 0], [-3.2, -0.8, 6.8], WOOD)
    .box([3.2, -4, 0], [4, -0.8, 6.8], WOOD)
    .box([-3.2, -4, 0], [3.2, -3.6, 6.2], WOOD)
    .box([-3.2, -3.6, 0], [3.2, -3.4, 6.2], [3, 0, 0], { bare: true });
  for (const z of [0, HIGH - 0.6, 6.2]) {
    model.box([-4, -4, z], [4, -0.8, z + 0.6], z > HIGH ? PLANK : WOOD);
  }
  for (const { x, w, z, tall, cover } of books) {
    model.box([x, -3.4, z], [x + w, -1.2, z + tall], cover, { bare: true });
  }
  return model;
}

const LANTERN_HALF = 1.1;
const LANTERN_RIM = 1.4;

/** The flame is behind glass, so its pixels are drawn on the panes it is seen through. */
function lantern(lit: boolean): PropModel {
  const [glass, rim] = [LANTERN_HALF, LANTERN_RIM];
  const model = new PropModel()
    .box([-rim, -rim, 0], [rim, rim, 0.6], IRON)
    .box([-glass, -glass, 0.6], [glass, glass, 3.2], lit ? [19, 19, 17] : [23, 7, 5])
    .sheet(cap(0, -1), IRON)
    .sheet(cap(0, 1), IRON)
    .sheet(cap(1, -1), IRON)
    .sheet(cap(1, 1), IRON)
    .rod(
      [
        [-0.5, 0.5, 4],
        [-0.4, 0.4, 5.2],
        [0.4, -0.4, 5.2],
        [0.5, -0.5, 4],
      ],
      0.25,
      IRON,
    );
  if (!lit) return model;
  return model.animate(4, 160, (m, pose) => {
    const tall = [2.4, 1.9, 2.6, 2.1][pose]!;
    m.box([-0.5, glass - 0.1, 0.8], [0.3, glass + 0.1, tall], [28, 28, 28], { bare: true });
    m.box([glass - 0.1, -0.5, 0.8], [glass + 0.1, 0.3, tall], [28, 28, 28], { bare: true });
  });
}

/** One side of the lantern's roof, which narrows to a point. */
function cap(axis: 0 | 1, way: -1 | 1): Vec3[] {
  const rim = LANTERN_RIM;
  const corner = (along: number): Vec3 =>
    axis === 0 ? [way * rim, along * rim, 3.2] : [along * rim, way * rim, 3.2];
  return [corner(-1), corner(1), [0, 0, 4.4]];
}

export const FURNITURE: Record<string, PropModel> = {
  table,
  stool,
  chair,
  barrel,
  bed: bed([31, 31, 32], [24, 24, 31]),
  "bed-2": bed([16, 16, 15], [20, 20, 16]),
  bookshelf: bookshelf([
    ...row(LOW, [
      [2, RED],
      [2, OCHRE],
      [2, BLUE],
      [1.4, GREEN],
      [2, PURPLE],
      [2, BROWN],
    ]),
    ...row(HIGH, [
      [2, BLUE],
      [1.4, TEAL],
      [2, RED],
      [2, PAPER],
      [2, OCHRE],
      [1.4, GREEN],
    ]),
  ]),
  "bookshelf-sparse": bookshelf([
    ...row(LOW, [[2, PURPLE], [2, RED], null, null, null, [2, OCHRE]]),
    ...pile(LOW, -1, [GREEN]),
    ...row(HIGH, [null, [2, BROWN], [2, BLUE]]),
  ]),
  "bookshelf-tomes": bookshelf([
    ...pile(LOW, -3, [BROWN, RED]),
    ...pile(LOW, 0, [GREEN, BLUE]),
    ...pile(HIGH, -3, [OCHRE, BROWN]),
    ...row(HIGH, [null, null, null, [2, RED], [2, TEAL], [2, PAPER]]),
  ]),
  lantern: lantern(true),
  "lantern-off": lantern(false),
};
