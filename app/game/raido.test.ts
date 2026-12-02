import { describe, expect, it } from "vitest";
import { emptyMap, replaceStack } from "../lib/mapData";
import type { Coord, MapFile } from "../lib/types";
import { squareSlot } from "./casting";
import { TICK_MS } from "./constants";
import { emptyEquipment, type Equipment } from "./equipment";
import { GameSession } from "./GameSession";
import { shippedTiles } from "./testShippedTiles";

const tiles = shippedTiles();

const ROW = 1;
const GAP_X = 3;
const LAST_X = 7;

/**
 * Two hills a full level high with a one-cell gap between them down to the
 * ground: the shape of the hollow's ridge. A `wall` column, if given, stands a
 * full level above the far hill's top.
 */
function ridge(wallAt?: number): MapFile {
  let map = emptyMap();
  for (let x = 0; x <= LAST_X; x++) {
    for (let y = 0; y <= 2; y++) {
      if (x === GAP_X) {
        map = replaceStack(map, x, y, 0, [{ tileId: "grass-2" }]);
        continue;
      }
      map = replaceStack(map, x, y, 0, [{ tileId: "grass-2" }, { tileId: "hill-wall" }]);
      map =
        x === wallAt
          ? replaceStack(map, x, y, 1, [{ tileId: "grass-2" }, { tileId: "hill-wall" }])
          : replaceStack(map, x, y, 1, [{ tileId: "grass-2" }]);
    }
  }
  return replaceStack(map, 0, 0, 1, [{ tileId: "grass-2" }, { tileId: "player", direction: "e" }]);
}

function holding(tileId: string | null): Equipment {
  return { ...emptyEquipment(), rune1: tileId ? { id: "itm_rune", tileId } : null };
}

function jumper(rune: string | null, map: MapFile = ridge(), at = GAP_X - 1): GameSession {
  const session = new GameSession(map, tiles);
  session.spawn("jumper", {
    at: { x: at, y: ROW, z: 1, direction: "e" },
    carrying: holding(rune),
  });
  return session;
}

function where(session: GameSession): Coord {
  const me = session.actorSnapshots().find((a) => a.id === "jumper")!;
  return { x: me.x, y: me.y, z: me.z };
}

function runMs(session: GameSession, ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) session.tick(TICK_MS);
}

const dash = (session: GameSession) => session.cast(squareSlot("rune1"), "jumper");

describe("the Raido rune", () => {
  it("is needed: a step off a hill into a one-cell gap falls to its floor", () => {
    const session = jumper(null);
    session.requestStep("jumper", "e");
    runMs(session, 2_000);
    expect(where(session)).toEqual({ x: GAP_X, y: ROW, z: 0 });
  });

  it("bounds over the gap onto the next hill", () => {
    const session = jumper("rune-raido");
    expect(dash(session)).toBe(true);
    runMs(session, 2_000);
    expect(where(session)).toEqual({ x: GAP_X + 1, y: ROW, z: 1 });
  });

  it("moves two cells over flat ground", () => {
    const session = jumper("rune-raido", ridge(), GAP_X + 1);
    expect(dash(session)).toBe(true);
    runMs(session, 2_000);
    expect(where(session)).toEqual({ x: GAP_X + 3, y: ROW, z: 1 });
  });

  it("is cut short to one cell by a wall where it would land", () => {
    const session = jumper("rune-raido", ridge(GAP_X + 3), GAP_X + 1);
    expect(dash(session)).toBe(true);
    runMs(session, 2_000);
    expect(where(session)).toEqual({ x: GAP_X + 2, y: ROW, z: 1 });
  });

  it("is refused facing a wall", () => {
    const session = jumper("rune-raido", ridge(GAP_X + 2), GAP_X + 1);
    expect(dash(session)).toBe(false);
    expect(where(session)).toEqual({ x: GAP_X + 1, y: ROW, z: 1 });
  });
});
