import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import { statusesById } from "../lib/status";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import type { Coord, MapFile } from "../lib/types";
import { squareSlot } from "./casting";
import { TICK_MS } from "./constants";
import { emptyEquipment, type Equipment } from "./equipment";
import { GameSession } from "./GameSession";
import { shippedTiles } from "./testShippedTiles";

const tiles = shippedTiles();
const statuses = statusesById(statusesJson);

const WALL_X = 4;
const ROW = 1;
const START: Coord = { x: 2, y: ROW, z: 0 };

/**
 * A floor shut in to the east by a wall one full level high with snow on its
 * top, and open ground past it: the shape of the white peak's ring and its lip.
 */
function walledIn(): MapFile {
  let map = emptyMap();
  for (let x = 0; x <= WALL_X + 2; x++) {
    for (let y = 0; y <= 2; y++) {
      if (x === WALL_X) {
        map = replaceStack(map, x, y, 0, [{ tileId: "snow" }, { tileId: "hill-wall-frost" }]);
        map = replaceStack(map, x, y, 1, [{ tileId: "snow" }]);
      } else {
        map = replaceStack(map, x, y, 0, [{ tileId: "snow" }]);
      }
    }
  }
  return replaceStack(map, 0, 0, 0, [{ tileId: "snow" }, { tileId: "player", direction: "e" }]);
}

/** Open snow, with a flame burning on it where `flameAt` says. */
function field(flameAt: Coord | null): MapFile {
  let map = emptyMap();
  for (let x = 0; x <= 6; x++) {
    for (let y = 0; y <= 2; y++) {
      const burning = flameAt && flameAt.x === x && flameAt.y === y;
      map = replaceStack(map, x, y, 0, [
        { tileId: "snow" },
        ...(burning ? [{ tileId: "flame" }] : []),
      ]);
    }
  }
  return replaceStack(map, 0, 0, 0, [{ tileId: "snow" }, { tileId: "player", direction: "e" }]);
}

const FRONT: Coord = { x: 3, y: ROW, z: 0 };

function cubeRef(session: GameSession, at: Coord) {
  const stackIndex = getStack(session.getMap(), at.x, at.y, at.z).findIndex(
    (p) => p.tileId === "ice-cube",
  );
  return { ...at, stackIndex };
}

function holding(tileId: string | null): Equipment {
  return { ...emptyEquipment(), rune1: tileId ? { id: "itm_rune", tileId } : null };
}

function climber(rune: string | null): GameSession {
  const session = new GameSession(walledIn(), tiles);
  session.spawn("climber", { at: { ...START, direction: "e" }, carrying: holding(rune) });
  return session;
}

function where(session: GameSession): Coord {
  const me = session.actorSnapshots().find((a) => a.id === "climber")!;
  return { x: me.x, y: me.y, z: me.z };
}

function runMs(session: GameSession, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) session.tick(TICK_MS);
}

/** Walks one cell east and waits for the step, and any fall after it, to land. */
function stepEast(session: GameSession): Coord {
  session.requestStep("climber", "e");
  runMs(session, 2_000);
  return where(session);
}

const cubesAt = (session: GameSession, at: Coord) =>
  getStack(session.getMap(), at.x, at.y, at.z).filter((p) => p.tileId === "ice-cube").length;

const cubeAt = (session: GameSession, at: Coord) =>
  getStack(session.getMap(), at.x, at.y, at.z).some((p) => p.tileId === "ice-cube");

describe("the Isa rune", () => {
  it("is needed: a wall one full level high cannot be climbed from the floor", () => {
    const session = climber(null);
    expect(stepEast(session)).toEqual({ x: 3, y: ROW, z: 0 });
    expect(stepEast(session)).toEqual({ x: 3, y: ROW, z: 0 });
  });

  it("raises an ice cube in front of its caster that is climbed onto the wall and over it", () => {
    const session = climber("rune-glacier");
    expect(session.cast(squareSlot("rune1"), "climber")).toBe(true);
    runMs(session, 5_000);
    const front = { x: 3, y: ROW, z: 0 };
    expect(cubeAt(session, front)).toBe(true);

    expect(stepEast(session)).toEqual(front);
    expect(stepEast(session)).toEqual({ x: WALL_X, y: ROW, z: 1 });
    expect(stepEast(session)).toEqual({ x: WALL_X + 1, y: ROW, z: 0 });
  });

  it("is shoved across ground a crate could not cross, and keeps its melt clock", () => {
    const session = new GameSession(field(null), tiles);
    session.spawn("climber", {
      at: { ...START, direction: "e" },
      carrying: holding("rune-glacier"),
    });
    expect(session.cast(squareSlot("rune1"), "climber")).toBe(true);
    runMs(session, 5_000);
    expect(session.push(cubeRef(session, FRONT), "climber")).toBe(true);
    runMs(session, 1_000);
    const shoved = { x: 4, y: ROW, z: 0 };
    expect(cubeAt(session, shoved)).toBe(true);

    runMs(session, 18_000);
    expect(cubeAt(session, shoved)).toBe(false);
  });

  it("melts at once, and is seen to melt, when shoved onto a flame", () => {
    const session = new GameSession(field({ x: 4, y: ROW, z: 0 }), tiles, { statuses });
    session.spawn("climber", {
      at: { ...START, direction: "e" },
      carrying: holding("rune-glacier"),
    });
    expect(session.cast(squareSlot("rune1"), "climber")).toBe(true);
    runMs(session, 5_000);
    expect(session.push(cubeRef(session, FRONT), "climber")).toBe(true);
    runMs(session, 500);
    expect(cubeAt(session, { x: 4, y: ROW, z: 0 })).toBe(true);
    session.takeTransitions();
    runMs(session, 2_000);
    expect(cubeAt(session, { x: 4, y: ROW, z: 0 })).toBe(false);
    expect(session.takeTransitions().map(({ note }) => note)).toContainEqual(
      expect.objectContaining({ side: "disappear", tileId: "ice-cube", x: 4, y: ROW, z: 0 }),
    );
  });

  it("melts the cube before the rune can raise another, so one caster never stacks two", () => {
    const session = climber("rune-glacier");
    const front = { x: 3, y: ROW, z: 0 };
    let casts = 0;
    let most = 0;
    for (let elapsed = 0; elapsed < 45_000; elapsed += TICK_MS) {
      if (session.cast(squareSlot("rune1"), "climber")) casts++;
      session.tick(TICK_MS);
      most = Math.max(most, cubesAt(session, front));
    }
    expect(casts).toBe(3);
    expect(most).toBe(1);
  });
});
