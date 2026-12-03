import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import { emptyMap, replaceStack } from "../lib/mapData";
import { statusesById } from "../lib/status";
import type { TileDef } from "../lib/types";
import { TICK_MS } from "./constants";
import { GameSession } from "./GameSession";
import { shippedTiles } from "./testShippedTiles";

const FIELD_RADIUS = 20;
const MIDNIGHT_MINUTES = 0;
const WATCH_MS = 60_000;
/** Closer than this, one noise twice from the same creature is a brain going round a loop. */
const REPEAT_MS = 5_000;
/** Enough hit points that a player's blow moves the share by under a point, and `/health` still takes the figure. */
const STURDY_BASE_HP = 3_000;

function sturdy(tiles: TileDef[], ids: readonly string[]): TileDef[] {
  return tiles.map((tile) => {
    const battler = tile.interactions?.battler;
    if (!ids.includes(tile.id) || !battler) return tile;
    return {
      ...tile,
      interactions: { ...tile.interactions, battler: { ...battler, baseHp: STURDY_BASE_HP } },
    };
  });
}

/**
 * A creature on open ground at a share of its health, struck once by a player
 * who then stands beside where it lives, and every noise made on the field for
 * a minute. A noise does not say who made it, and the player makes none.
 */
function noisesOf(creature: string, share: number): { text: string; atMs: number }[] {
  const tiles = sturdy(shippedTiles(), ["player", creature]);
  let map = emptyMap();
  for (let x = -FIELD_RADIUS; x <= FIELD_RADIUS; x++) {
    for (let y = -FIELD_RADIUS; y <= FIELD_RADIUS; y++) {
      map = replaceStack(map, x, y, 0, [{ tileId: "dirt" }]);
    }
  }
  map = replaceStack(map, 0, 0, 0, [{ tileId: "dirt" }, { tileId: creature }]);
  map = replaceStack(map, 1, 0, 0, [
    { tileId: "dirt" },
    { tileId: "player", direction: "w", owner: "alice" },
  ]);
  const session = new GameSession(map, tiles, {
    actorIds: ["alice"],
    spawnAt: { x: FIELD_RADIUS, y: FIELD_RADIUS, z: 0, stackIndex: 1 },
    seed: 20261203,
    clock: () => MIDNIGHT_MINUTES,
    statuses: statusesById(statusesJson as unknown[]),
  });
  const body = session.actorSnapshots().find((actor) => actor.tileId === creature)!;
  const hp = Math.floor(body.maxHp! * share);
  expect(session.runCommand(`/health ${hp} ${body.id}`, "alice").ok).toBe(true);
  session.setTarget(body.id, "alice");
  session.setAttackMode(true, "alice");

  const heard: { text: string; atMs: number }[] = [];
  let struck = false;
  for (let atMs = 0; atMs < WATCH_MS; atMs += TICK_MS) {
    session.tick(TICK_MS);
    if (!struck && session.drainDamage().some((hit) => hit.targetId === body.id)) {
      struck = true;
      session.setAttackMode(false, "alice");
      session.setTarget(null, "alice");
    }
    for (const noise of session.drainNoise()) heard.push({ text: noise.text, atMs });
  }
  return heard;
}

function repeats(heard: { text: string; atMs: number }[]): string[] {
  const last = new Map<string, number>();
  const out: string[] = [];
  for (const { text, atMs } of heard) {
    const before = last.get(text);
    if (before !== undefined && atMs - before < REPEAT_MS) {
      out.push(`${text} at ${Math.round(before)}ms and ${Math.round(atMs)}ms`);
    }
    last.set(text, atMs);
  }
  return out;
}

describe("a wounded creature beside a player who hit it", () => {
  it.each([
    ["troll", 0.2],
    ["river-troll", 0.3],
  ])("%s does not repeat a noise within seconds", (creature, share) => {
    expect(repeats(noisesOf(creature, share))).toEqual([]);
  });
});
