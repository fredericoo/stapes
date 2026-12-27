import { E, N, NE, NW, S, SE, SW, W } from "../../../app/lib/autotile";
import type { Material, PropModel } from "../../prop-model";
import { BRICKWORK, layStone } from "./masonry";
import {
  BARE,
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

/** Half the thickness of a wall, which stands along the middle of its cells. */
const THIN = 1;

type Span = readonly [from: number, to: number];

/** How far a wall reaches along an axis: to each neighbour, and right across the cell from a lone one. */
function reach(neighbours: number, back: number, ahead: number, crossed: boolean): Span | null {
  const hasBack = (neighbours & back) !== 0;
  const hasAhead = (neighbours & ahead) !== 0;
  if (!hasBack && !hasAhead) return null;
  return [hasBack || !crossed ? -HALF : -THIN, hasAhead || !crossed ? HALF : THIN];
}

type Runs = { alongX: Span | null; alongY: Span | null };

function runsOf(neighbours: number): Runs {
  return {
    alongX: reach(neighbours, W, E, (neighbours & (N | S)) !== 0),
    alongY: reach(neighbours, N, S, (neighbours & (E | W)) !== 0),
  };
}

function thinWall({ alongX, alongY }: Runs, height: number, material: Material): PropModel {
  const m = model();
  if (alongX) m.box([alongX[0], -THIN, 0], [alongX[1], THIN, height], material, BARE);
  if (alongY) m.box([-THIN, alongY[0], 0], [THIN, alongY[1], height], material, BARE);
  if (!alongX && !alongY) m.box([-THIN, -THIN, 0], [THIN, THIN, height], material, BARE);
  return m;
}

const CORNERS = [
  { bit: NE, x: 1, y: -1 },
  { bit: SE, x: 1, y: 1 },
  { bit: SW, x: -1, y: 1 },
  { bit: NW, x: -1, y: -1 },
] as const;

/** A wall several cells deep is solid between the middles of its cells. */
function fillCorners(m: PropModel, mask: number, height: number, material: Material) {
  for (const { bit, x, y } of CORNERS) {
    if (!(mask & bit)) continue;
    m.box(
      [Math.min(0, x * HALF), Math.min(0, y * HALF), 0],
      [Math.max(0, x * HALF), Math.max(0, y * HALF), height],
      material,
      BARE,
    );
  }
}

const PROUD = 0.1;

function post(m: PropModel, x: number, y: number, height: number) {
  const half = THIN + PROUD;
  m.box([x - half, y - half, 0], [x + half, y + half, height + PROUD], TIMBER, BARE);
}

/** A post stands wherever a wall turns, meets another or ends. */
function posts(m: PropModel, neighbours: number, height: number) {
  const end = HALF - THIN;
  if (neighbours === E) post(m, -end, 0, height);
  else if (neighbours === W) post(m, end, 0, height);
  else if (neighbours === S) post(m, 0, -end, height);
  else if (neighbours === N) post(m, 0, end, height);
  else if (neighbours !== (E | W) && neighbours !== (N | S)) post(m, 0, 0, height);
}

const EDGES = N | E | S | W;

function plasterWall(height: number) {
  return (mask: number) => {
    const neighbours = mask & EDGES;
    const m = thinWall(runsOf(neighbours), height, PLASTER);
    fillCorners(m, mask, height, PLASTER);
    posts(m, neighbours, height);
    return m;
  };
}

function brickWall(mask: number): PropModel {
  const runs = runsOf(mask & EDGES);
  const m = thinWall(runs, LEVEL, BRICKWORK.stone);
  fillCorners(m, mask, LEVEL, BRICKWORK.stone);
  const [west, east] = runs.alongX ?? [-THIN, THIN];
  const [north, south] = runs.alongY ?? [-THIN, THIN];
  onSides(m, SEEN_SIDES, ({ bit }) =>
    layStone(m, BRICKWORK, { span: bit === S ? [west, east] : [-south, -north], out: THIN }),
  );
  return m;
}

const FENCE_POST = 1;
const FENCE_TOP = 3.4;
const RAIL = 0.5;

function fence(neighbours: number): PropModel {
  const m = model();
  m.box([-FENCE_POST, -FENCE_POST, 0], [FENCE_POST, FENCE_POST, FENCE_TOP], TIMBER, BARE);
  for (const { bit, turn } of SIDES) {
    if (!(neighbours & bit)) continue;
    m.group({ turn }, () => {
      m.box([-FENCE_POST, 0, FENCE_TOP - 0.6], [FENCE_POST, HALF, FENCE_TOP], TIMBER, BARE);
      m.box([-RAIL, 0, 1], [RAIL, HALF, 1.5], DARK_TIMBER, BARE);
    });
  }
  return m;
}

/** The two sides of a thing in a wall that runs east to west. Its ends are inside the wall. */
const FRONT_AND_BACK = SIDES.filter(({ bit }) => bit === S || bit === N);

const GLASS: Material = [5, 7, 5];

function windowIn(m: PropModel, frame: Material, glass: Material) {
  onSides(m, FRONT_AND_BACK, () => {
    m.box([-3, THIN, 2.6], [3, THIN + 0.6, 3], frame, BARE);
    paintSouth(m, [-3, 3], [3, 6.5], frame, THIN + 0.1);
    paintSouth(m, [-2, 3.5], [2, 6], glass, THIN + 0.2);
    paintSouth(m, [-2, 5], [-1, 6], [24, 24, 23], THIN + 0.3);
  });
}

const ACROSS: Runs = { alongX: [-HALF, HALF], alongY: null };

function houseWindow(): PropModel {
  const m = thinWall(ACROSS, LEVEL, PLASTER);
  windowIn(m, DARK_TIMBER, GLASS);
  return m;
}

function stoneWindow(): PropModel {
  const m = thinWall(ACROSS, LEVEL, BRICKWORK.stone);
  onSides(m, FRONT_AND_BACK, () => layStone(m, BRICKWORK, { out: THIN }));
  windowIn(m, [25, 8, 4], [0, 0, 0]);
  return m;
}

const JAMB = 1;
const HEAD = 7;

/** The posts and the lintel round a doorway as deep as the wall. */
function doorway(m: PropModel, frame: Material) {
  for (const x of [-HALF, HALF - JAMB]) {
    m.box([x, -THIN, 0], [x + JAMB, THIN, LEVEL], frame, BARE);
  }
  m.box([-HALF, -THIN, HEAD], [HALF, THIN, LEVEL], frame, BARE);
}

type Door = { frame: Material; leaf: Material; groove: Material; knob: number };

const WOODEN: Door = {
  frame: TIMBER,
  leaf: [13, 11, 3],
  groove: [3, 3, 2],
  knob: 19,
};
const METAL: Door = {
  frame: [25, 22, 8],
  leaf: [22, 7, 1],
  groove: [1, 1, 0],
  knob: 27,
};

const LEAF_BACK = 0.5;

function closedDoor({ frame, leaf, groove, knob }: Door): PropModel {
  const m = model();
  doorway(m, frame);
  m.box([-3, -LEAF_BACK, 0], [3, LEAF_BACK, HEAD], leaf, BARE);
  onSides(m, FRONT_AND_BACK, () => {
    for (const x of [-1.5, 0.5]) paintSouth(m, [x, 0], [x + 1, HEAD], groove, LEAF_BACK);
    m.pixel([1.8, LEAF_BACK + 0.2, 3.4], knob, [0, 1, 0]);
  });
  return m;
}

/** The leaf stands open into the room, square to the wall. */
function openDoor({ frame, leaf, groove }: Door): PropModel {
  const m = model();
  doorway(m, frame);
  m.box([-3, -HALF, 0], [-2, THIN, HEAD], leaf, BARE);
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
