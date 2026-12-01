import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import { inAreaShape } from "../lib/area";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { statusesById } from "../lib/status";
import type { MapFile, PlacedTile, TileDef } from "../lib/types";
import { TICK_MS } from "./constants";
import { GameSession } from "./GameSession";
import { shippedTiles } from "./testShippedTiles";

const NOON_MINUTES = 12 * 60;
const FIELD_RADIUS = 14;
const NEST_RADIUS = 2;
const SPIT_WATCH_MS = 20_000;
const SPIN_WATCH_MS = 60_000;
const NEST_WATCH_MS = 20_000;
const STEP_WATCH_MS = 2_000;
/** Past the spider's sight of 6 cells, so it lurks rather than hunts, and near enough that its brain keeps thinking. */
const OUT_OF_SIGHT_X = 10;

const STURDY_BASE_HP = 10_000;

/** These tests watch what a spider does, not what it costs, so the player has health to spare. */
function sturdyPlayer(tiles: TileDef[]): TileDef[] {
  return tiles.map((tile) => {
    if (tile.id !== "player") return tile;
    const battler = tile.interactions!.battler!;
    return {
      ...tile,
      interactions: { ...tile.interactions, battler: { ...battler, baseHp: STURDY_BASE_HP } },
    };
  });
}

const authored = sturdyPlayer(shippedTiles());
const statuses = statusesById(statusesJson as unknown[]);

function field(placed: { x: number; tiles: PlacedTile[] }[], aliceX: number): GameSession {
  let map = emptyMap();
  for (let x = -FIELD_RADIUS; x <= FIELD_RADIUS; x++) {
    for (let y = -FIELD_RADIUS; y <= FIELD_RADIUS; y++) {
      map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
    }
  }
  for (const { x, tiles } of placed) {
    map = replaceStack(map, x, 0, 0, [{ tileId: "dirt" }, ...tiles]);
  }
  map = replaceStack(map, aliceX, 0, 0, [
    { tileId: "dirt" },
    { tileId: "player", direction: "w", owner: "alice" },
  ]);
  return new GameSession(map, authored, {
    actorIds: ["alice"],
    spawnAt: { x: FIELD_RADIUS, y: FIELD_RADIUS, z: 0, stackIndex: 1 },
    seed: 20261129,
    clock: () => NOON_MINUTES,
    statuses,
  });
}

function tickUntil(session: GameSession, ms: number, done: () => boolean): boolean {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
    session.tick(TICK_MS);
    if (done()) return true;
  }
  return done();
}

function websIn(map: MapFile): { x: number; y: number }[] {
  const webs: { x: number; y: number }[] = [];
  for (let x = -FIELD_RADIUS; x <= FIELD_RADIUS; x++) {
    for (let y = -FIELD_RADIUS; y <= FIELD_RADIUS; y++) {
      if (getStack(map, x, y, 0).some((placed) => placed.tileId === "spider-web")) {
        webs.push({ x, y });
      }
    }
  }
  return webs;
}

const paralysed = (session: GameSession) =>
  (session.statusesOf("alice") ?? []).some((status) => status.defId === "paralysed");

const bodyOf = (session: GameSession, tileId: string) =>
  session.actorSnapshots().find((actor) => actor.tileId === tileId)!;

describe("the spider we ship", () => {
  it("spits web that holds somebody it can see from a few cells off", () => {
    const session = field([{ x: 0, tiles: [{ tileId: "spider" }] }], 5);
    let spat = false;
    const held = tickUntil(session, SPIT_WATCH_MS, () => {
      const flights = session.getSnapshot("alice").projectiles;
      spat ||= flights.some((flight) => flight.tileId === "web-shot");
      return paralysed(session);
    });
    expect(spat).toBe(true);
    expect(held).toBe(true);
  });

  it("spins webs around its patch while nobody is in sight", () => {
    const session = field([{ x: 0, tiles: [{ tileId: "spider" }] }], OUT_OF_SIGHT_X);
    expect(tickUntil(session, SPIN_WATCH_MS, () => websIn(session.getMap()).length > 0)).toBe(true);
  });
});

describe("a spider web", () => {
  it("holds whoever walks into it, and tears", () => {
    const session = field([{ x: 1, tiles: [{ tileId: "spider-web" }] }], 2);
    session.setInput({ directions: ["w"] }, "alice");
    const held = tickUntil(session, STEP_WATCH_MS, () => paralysed(session));
    session.setInput({ directions: [] }, "alice");
    expect(held).toBe(true);
    expect(websIn(session.getMap())).toEqual([]);
  });
});

describe("the giant spider we ship", () => {
  it("rings itself in web when somebody comes close", () => {
    const session = field([{ x: 0, tiles: [{ tileId: "giant-spider" }] }], 2);
    expect(tickUntil(session, NEST_WATCH_MS, () => websIn(session.getMap()).length > 1)).toBe(true);

    const giant = bodyOf(session, "giant-spider");
    for (const web of websIn(session.getMap())) {
      expect(inAreaShape("ring", NEST_RADIUS, web.x - giant.x, web.y - giant.y)).toBe(true);
    }
  });
});
