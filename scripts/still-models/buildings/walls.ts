import { E, N, S, W } from "../../../app/lib/autotile";
import type { Material, PropModel } from "../../prop-model";
import { BRICKWORK, layStone } from "./masonry";
import {
  BARE,
  block,
  DARK_TIMBER,
  HALF,
  LEVEL,
  model,
  onSides,
  paintSouth,
  perSlice,
  PLASTER,
  SEEN_SIDES,
  SIDES,
  TIMBER,
} from "./shared";

const POST = 1;
const HALF_WALL = 4;

/** Plaster between a beam along the top and a post at each corner that stands free. */
function timbered(m: PropModel, height: number, neighbours: number) {
  onSides(m, SEEN_SIDES, ({ bit, left, right }) => {
    if (neighbours & bit) return;
    paintSouth(m, [-HALF, height - POST], [HALF, height], TIMBER);
    if (!(neighbours & left)) paintSouth(m, [-HALF, 0], [-HALF + POST, height], TIMBER);
    if (!(neighbours & right)) paintSouth(m, [HALF - POST, 0], [HALF, height], TIMBER);
  });
}

/** Seen where a roof is cut away: the beams that run along the free edges of a wall's top. */
function topBeams(m: PropModel, height: number, neighbours: number) {
  for (const { bit, turn } of SIDES) {
    if (neighbours & bit) continue;
    m.group({ turn }, () =>
      m.box([-HALF, HALF - POST, height - 0.5], [HALF, HALF, height + 0.02], TIMBER, BARE),
    );
  }
}

function plasterWall(height: number) {
  return (neighbours: number) => {
    const m = block(model(), height, PLASTER);
    timbered(m, height, neighbours);
    topBeams(m, height, neighbours);
    return m;
  };
}

function brickWall(neighbours: number): PropModel {
  const m = block(model(), LEVEL, BRICKWORK.stone);
  onSides(m, SEEN_SIDES, ({ bit }) => {
    if (!(neighbours & bit)) layStone(m, BRICKWORK);
  });
  return m;
}

const FENCE_POST = 1;
const RAIL = 0.5;

function fence(neighbours: number): PropModel {
  const m = model();
  m.box([-FENCE_POST, -FENCE_POST, 0], [FENCE_POST, FENCE_POST, 4], TIMBER, BARE);
  for (const { bit, turn } of SIDES) {
    if (!(neighbours & bit)) continue;
    m.group({ turn }, () => {
      m.box([-FENCE_POST, 0, 3], [FENCE_POST, HALF, 4], TIMBER, BARE);
      m.box([-RAIL, 0, 0.8], [RAIL, HALF, 1.6], DARK_TIMBER, BARE);
    });
  }
  return m;
}

/** The two sides of a thing in a wall that runs east to west. Its ends are inside the wall. */
const FRONT_AND_BACK = SIDES.filter(({ bit }) => bit === S || bit === N);

const GLASS: Material = [5, 7, 5];

function windowIn(m: PropModel, frame: Material, glass: Material) {
  onSides(m, FRONT_AND_BACK, () => {
    m.box([-2.5, HALF, 1.6], [2.5, HALF + 0.6, 2.4], frame, BARE);
    paintSouth(m, [-2.5, 2], [2.5, 7], frame, HALF + 0.1);
    paintSouth(m, [-1.5, 3], [1.5, 6], glass, HALF + 0.2);
    paintSouth(m, [-1.5, 5], [-0.5, 6], [24, 24, 23], HALF + 0.3);
  });
}

function houseWindow(): PropModel {
  const m = block(model(), LEVEL, PLASTER);
  timbered(m, LEVEL, E | W);
  topBeams(m, LEVEL, E | W);
  onSides(m, FRONT_AND_BACK, () => paintSouth(m, [-HALF, 7], [HALF, 8], TIMBER));
  windowIn(m, DARK_TIMBER, GLASS);
  return m;
}

function stoneWindow(): PropModel {
  const m = block(model(), LEVEL, BRICKWORK.stone);
  onSides(m, FRONT_AND_BACK, () => layStone(m, BRICKWORK));
  windowIn(m, [25, 8, 4], [0, 0, 0]);
  return m;
}

const JAMB = 1;
const HEAD = 7;

/** The posts and the lintel round a doorway as deep as the wall. */
function doorway(m: PropModel, frame: Material, wall: Material) {
  for (const x of [-HALF, HALF - JAMB]) {
    m.box([x, -HALF, 0], [x + JAMB, HALF, LEVEL], frame, BARE);
  }
  m.box([-HALF, -HALF, HEAD], [HALF, HALF, LEVEL], frame, BARE);
  m.box([-HALF, -HALF + POST, HEAD + 0.5], [HALF, HALF - POST, LEVEL + 0.02], wall, BARE);
}

type Door = { frame: Material; wall: Material; leaf: Material; groove: Material; knob: number };

const WOODEN: Door = {
  frame: TIMBER,
  wall: PLASTER,
  leaf: [13, 11, 3],
  groove: [3, 3, 2],
  knob: 19,
};
const METAL: Door = {
  frame: [25, 22, 8],
  wall: BRICKWORK.stone,
  leaf: [22, 7, 1],
  groove: [1, 1, 0],
  knob: 27,
};

const LEAF_BACK = 2.6;

function closedDoor({ frame, wall, leaf, groove, knob }: Door): PropModel {
  const m = model();
  doorway(m, frame, wall);
  m.box([-3, -LEAF_BACK, 0], [3, LEAF_BACK, HEAD], leaf, BARE);
  onSides(m, FRONT_AND_BACK, () => {
    for (const x of [-1.5, 0.5]) paintSouth(m, [x, 0], [x + 1, HEAD], groove, LEAF_BACK);
    m.pixel([1.8, LEAF_BACK + 0.2, 3.4], knob, [0, 1, 0]);
  });
  return m;
}

/** The leaf stands back against the jamb, inside the thickness of the wall. */
function openDoor({ frame, wall, leaf, groove }: Door): PropModel {
  const m = model();
  doorway(m, frame, wall);
  m.box([-3, -3, 0], [-2, 3, HEAD], leaf, BARE);
  m.group({ at: [-2, 0, 0], turn: -90 }, () => {
    for (const x of [-1.5, 0.5]) paintSouth(m, [x, 0], [x + 1, HEAD], groove, 0);
  });
  return m;
}

const IRON: Material = [25, 22, 8];

function grate(): PropModel {
  const m = model();
  m.box([-HALF, -POST, 0], [HALF, POST, 1], IRON, BARE);
  m.box([-HALF, -POST, HEAD], [HALF, POST, LEVEL], IRON, BARE);
  for (const x of [-3, -1, 1, 3]) m.cone([x, 0, 1], 0.5, [x, 0, HEAD], 0.5, IRON, BARE);
  m.box([-HALF, -0.4, 3.6], [HALF, 0.4, 4.4], [22, 8, 4], BARE);
  return m;
}

export const WALLS: Record<string, PropModel> = {
  ...perSlice("sw2", plasterWall(LEVEL)),
  ...perSlice("half-wall", plasterWall(HALF_WALL)),
  ...perSlice("brick-wall", brickWall),
  ...perSlice("fence", fence),
  "window-1": houseWindow(),
  "window-2": stoneWindow(),
  "door-closed": closedDoor(WOODEN),
  "door-open": openDoor(WOODEN),
  "metal-door-closed": closedDoor(METAL),
  "metal-door-open": openDoor(METAL),
  grate: grate(),
};
