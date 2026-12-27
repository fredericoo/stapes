import { describe, expect, it } from "vitest";
import { GameSession } from "./GameSession";
import { TICK_MS, WALK_DURATION_MS } from "./constants";
import { canWalk, facingFor, stepDurationMs } from "./movement";
import { wholeTicksMs } from "./ticks";
import { emptyMap, replaceStack } from "../lib/mapData";
import { FRAME, tile } from "../lib/testTile";
import { OCTANTS } from "../lib/types";
import type { Coord, MapFile, TileDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";

const tiles: TileDef[] = [
  tile({ id: "grass", height: 0 }),
  tile({ id: "mud", height: 0, walkSpeedPercent: -50 }),
  tile({ id: "wall", height: 4, walkable: false }),
  tile({ id: "slab", height: 2 }),
  tile({
    id: "player",
    height: 4,
    directional: true,
    affectedByGravity: true,
    walkable: false,
    variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
  }),
  tile({ id: "bat", height: 2, actor: true, walkable: false }),
];
const tilesById = tilesByIdFromList(tiles);
const player = tilesById.player!;

const HERE = { x: 0, y: 0, z: 0, stackIndex: 1 };

function field(half: number, ground = "grass"): MapFile {
  let map = emptyMap();
  for (let x = -half; x <= half; x++) {
    for (let y = -half; y <= half; y++) map = replaceStack(map, x, y, 0, [{ tileId: ground }]);
  }
  return map;
}

function on(map: MapFile, cells: [number, number][], ...stack: string[]): MapFile {
  return cells.reduce(
    (built, [x, y]) =>
      replaceStack(
        built,
        x,
        y,
        0,
        ["grass", ...stack].map((tileId) => ({ tileId })),
      ),
    map,
  );
}

function southEast(map: MapFile, body: TileDef = player): Coord | null {
  const step = canWalk(map, HERE, "se", body, tilesById);
  return step.ok ? step.to : null;
}

describe("a diagonal step", () => {
  it("lands in the cell across the corner", () => {
    expect(southEast(field(2))).toEqual({ x: 1, y: 1, z: 0 });
  });

  it.each([
    ["east", [1, 0]],
    ["south", [0, 1]],
  ] as const)("does not cut the corner of a wall to the %s", (_side, [x, y]) => {
    const map = on(field(2), [[x, y]], "wall");
    expect(southEast(map)).toBeNull();
    expect(southEast(map, tilesById.bat!)).toBeNull();
  });

  it("is closed when the cell itself is", () => {
    expect(southEast(on(field(2), [[1, 1]], "wall"))).toBeNull();
  });

  it("climbs no higher than a straight step does", () => {
    const slope = on(on(field(2), [[1, 0]], "slab"), [[1, 1]], "slab", "slab");
    expect(canWalk(slope, { x: 1, y: 0, z: 0, stackIndex: 2 }, "s", player, tilesById).ok).toBe(
      true,
    );
    expect(southEast(slope)).toBeNull();
    expect(southEast(on(field(2), [[1, 1]], "slab"))).toEqual({ x: 1, y: 1, z: 0 });
  });

  it("passes another player as a straight step does", () => {
    const other = { tileId: "player", owner: "b" };
    const map = replaceStack(field(2), 1, 0, 0, [{ tileId: "grass" }, other]);
    expect(southEast(map)).toEqual({ x: 1, y: 1, z: 0 });
  });

  it("is drawn from the side", () => {
    expect(OCTANTS.map(facingFor)).toEqual(["n", "e", "e", "e", "s", "w", "w", "w"]);
  });
});

describe("the pace of a diagonal", () => {
  /** Speed over the ground in cells a second, once the first step is under way. */
  function speed(direction: "e" | "se", ground = "grass"): number {
    const session = new GameSession(field(40, ground), tiles, {
      actorIds: ["a"],
      spawnAt: { x: -39, y: -39, z: 0, stackIndex: 1 },
    });
    const TICKS = 600;
    for (let tick = 0; tick < TICKS; tick++) {
      session.requestStep("a", direction);
      session.tick(TICK_MS);
    }
    const { x, y } = session.actorSnapshots().find(({ id }) => id === "a")!;
    return Math.hypot(x + 39, y + 39) / ((TICKS * TICK_MS) / 1000);
  }

  it.each(["grass", "mud"])("is the pace of a straight walk on %s", (ground) => {
    const straight = speed("e", ground);
    const cellsInOneStep = 2 / 20;
    expect(Math.abs(speed("se", ground) - straight)).toBeLessThanOrEqual(cellsInOneStep);
  });

  it("is measured from the ticks a straight step really takes", () => {
    const wolfMs = 140;
    expect(stepDurationMs(wolfMs, "e")).toBe(wolfMs);
    expect(stepDurationMs(wolfMs, "ne")).toBeCloseTo(5 * TICK_MS * Math.SQRT2);
    expect(wholeTicksMs(WALK_DURATION_MS, TICK_MS)).toBeCloseTo(WALK_DURATION_MS);
  });
});
