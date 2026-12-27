import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { firstResidentId } from "../app/game/testResidents";
import { Harness, Pair } from "./testHarness";
import tilesJson from "../data/tiles.json";
import statusesJson from "../data/statuses.json";
import traitsJson from "../data/traits.json";
import { RemoteSession } from "../app/net/RemoteSession";
import { MAP_FILE_VERSION, normalizeTileDef } from "../app/lib/types";
import { getStack, listCoords, replaceStack } from "../app/lib/mapData";
import {
  covers,
  visibleStack,
  withinBodyReach,
  BODY_REACH_ON_LEVEL,
  INTEREST_REACH_CHUNKS,
  KEPT_PAST_REACH_CHUNKS,
} from "../app/net/interest";
import { MIN_LEVEL, MAX_LEVEL } from "../app/lib/types";
import type { MapFile } from "../app/lib/types";
import type { ActorPosition } from "../app/game/GameSession";
import type { Coord, FlatMapFile, TileDef } from "../app/lib/types";
import { PLAYER_TILE_ID, TICK_MS, WALK_DURATION_MS } from "../app/game/constants";
import { CHUNK_SIZE } from "../app/lib/types";
import { statusesById } from "../app/lib/status";

const JSON_TYPE = "application/json";
const tiles: TileDef[] = (tilesJson as TileDef[]).map(normalizeTileDef);
const statuses = statusesById(statusesJson as unknown[]);

const SPAWN_X = CHUNK_SIZE;
const DEER_X = SPAWN_X + 2;
const DEER_ID = firstResidentId();

function strip(): FlatMapFile {
  const cells: Record<string, unknown[]> = {};
  for (let x = 0; x <= CHUNK_SIZE * 8; x++) cells[`${x},0`] = [{ tileId: "grass" }];
  cells[`${SPAWN_X},0`] = [{ tileId: "grass" }, { tileId: PLAYER_TILE_ID, direction: "s" }];
  cells[`${DEER_X},0`] = [{ tileId: "grass" }, { tileId: "deer", direction: "w" }];
  return { version: MAP_FILE_VERSION, levels: { "0": cells } } as FlatMapFile;
}

const NOON_MS = 12 * 60 * 60 * 1000;

let harness: Harness;

beforeEach(async () => {
  worldDebt = 0;
  harness = await Harness.create({}, { manualTicks: { startAtMs: NOON_MS } });
  await harness.blobs.put("tiles.json", JSON.stringify(tilesJson), JSON_TYPE);
  await harness.blobs.put("statuses.json", JSON.stringify(statusesJson), JSON_TYPE);
  await harness.blobs.put("traits.json", JSON.stringify(traitsJson), JSON_TYPE);
  await harness.blobs.put("map.json", JSON.stringify(strip()), JSON_TYPE);
});

afterEach(async () => {
  await harness.dispose();
});

async function play(actorId: string, dropsGroundOutOfReach = false) {
  const pair = new Pair();
  const socket = pair.client();
  pair.onClientMessage = (data) => {
    void harness.server.webSocketMessage(pair.server, data);
  };
  pair.onClientClose = () => {
    harness.hub.drop(pair.server);
    void harness.server.webSocketClose(pair.server);
  };
  let clock = 0;
  const remote = new RemoteSession(socket as unknown as WebSocket, tiles, statuses, () => clock);
  remote.setDropsGroundOutOfReach(dropsGroundOutOfReach);
  await harness.server.join(pair.server, actorId, { admin: true });
  expect(remote.isReady()).toBe(true);

  const advance = async (ms: number, frameMs = 16) => {
    for (let spent = 0; spent < ms; spent += frameMs) {
      clock += frameMs;
      remote.update(frameMs);
      await flush();
      await tickWorld(frameMs);
      await flush();
    }
  };
  return { remote, pair, advance };
}

/**
 * `webSocketMessage` is async and the socket pair calls it without waiting, so
 * a step sent this frame is still a pending promise when the frame ends. A
 * microtask is not enough — the handler awaits storage on its way in.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

let worldDebt = 0;
async function tickWorld(ms: number) {
  worldDebt += ms;
  const ticks = Math.floor(worldDebt / TICK_MS);
  worldDebt -= ticks * TICK_MS;
  if (ticks > 0) await harness.server.step(ticks);
}

async function stepCreature(
  actorId: string,
  direction: "n" | "e" | "s" | "w",
  advance: (ms: number) => Promise<void>,
) {
  const internals = harness.server as unknown as {
    session: { requestStep(id: string, d: string): string };
  };
  for (let tries = 0; tries < 20; tries++) {
    if (internals.session.requestStep(actorId, direction) === "started") return;
    await advance(WALK_DURATION_MS);
  }
  throw new Error(`${actorId} would not step ${direction}`);
}

function kill(actorId: string) {
  const internals = harness.server as unknown as {
    session: { actors: Map<string, unknown>; applyDamage(a: unknown, n: number): void };
  };
  const body = internals.session.actors.get(actorId);
  expect(body).toBeDefined();
  internals.session.applyDamage(body, 10_000);
}

function divergence(remote: RemoteSession, actorId: string): string[] {
  const world = harness.server as unknown as {
    session: {
      getMap(): MapFile;
      actorPosition(id: string): ActorPosition | null;
      actorSnapshots(): { id: string; x: number; y: number; z: number }[];
    };
    subscribed: Map<string, Set<string>>;
  };
  const serverMap = world.session.getMap();
  const clientMap = remote.getSnapshot().map;
  const chunks = world.subscribed.get(actorId) ?? new Set<string>();
  const me = world.session.actorPosition(actorId);
  const held = new Set(
    world.session
      .actorSnapshots()
      .filter((a) => a.id === actorId || (me && withinBodyReach(me, a.x, a.y, a.z)))
      .map((a) => a.id),
  );
  const out: string[] = [];
  for (let z = MIN_LEVEL; z <= MAX_LEVEL; z++) {
    const seen = new Set<string>();
    for (const map of [serverMap, clientMap]) {
      for (const { x, y } of listCoords(map, z)) {
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!covers(chunks, x, y)) continue;
        const mine = getStack(clientMap, x, y, z);
        const theirs = visibleStack(getStack(serverMap, x, y, z), held);
        if (JSON.stringify(mine) === JSON.stringify(theirs)) continue;
        out.push(`${x},${y},${z}: client ${JSON.stringify(mine)} world ${JSON.stringify(theirs)}`);
      }
    }
  }
  return out;
}

const WALKING_TEST_MS = 15_000;

async function walk(
  play: { remote: RemoteSession; advance: (ms: number) => Promise<void> },
  direction: "e" | "w",
  steps: number,
) {
  play.remote.setInput({ directions: [direction] });
  await play.advance(WALK_DURATION_MS * steps + 200);
  play.remote.setInput({ directions: [] });
  await play.advance(WALK_DURATION_MS);
}

describe("a client playing against a real world", () => {
  it("has the creature on its board to begin with", async () => {
    const { remote, advance } = await play("alice");
    await advance(200);

    const snap = remote.getSnapshot();
    expect(snap.actors.map((a) => a.id)).toContain(DEER_ID);
  });

  it("takes a dead body off the board it draws", async () => {
    const { remote, advance } = await play("alice");
    await advance(200);

    kill(DEER_ID);
    await advance(500);

    const snap = remote.getSnapshot();
    expect(snap.actors.map((a) => a.id)).not.toContain(DEER_ID);
    const stack = getStack(snap.map, DEER_X, 0, 0);
    expect(stack.filter((placed) => placed.owner)).toEqual([]);
  });
});

describe("walking about with a creature in the world", () => {
  it(
    "never lets the client's board drift from the world's",
    async () => {
      const session = await play("alice");
      await session.advance(300);
      expect(divergence(session.remote, "alice")).toEqual([]);

      await walk(session, "e", CHUNK_SIZE * 2);
      await session.advance(1000);
      await walk(session, "w", CHUNK_SIZE * 2);
      await session.advance(1000);

      expect(divergence(session.remote, "alice")).toEqual([]);
    },
    WALKING_TEST_MS,
  );

  it(
    "does not keep a body where it no longer is",
    async () => {
      const session = await play("alice");
      await session.advance(300);

      await walk(session, "e", BODY_REACH_ON_LEVEL + CHUNK_SIZE);
      await session.advance(500);
      const away = session.remote.getSnapshot().self.x;
      expect(away - DEER_X).toBeGreaterThan(BODY_REACH_ON_LEVEL);

      const world = harness.server as unknown as {
        session: { actorPosition(id: string): { x: number } | null };
      };
      const before = world.session.actorPosition(DEER_ID)!.x;
      await stepCreature(DEER_ID, "e", session.advance);
      await session.advance(1000);
      expect(world.session.actorPosition(DEER_ID)!.x).not.toBe(before);

      await walk(session, "w", BODY_REACH_ON_LEVEL + CHUNK_SIZE);
      await session.advance(1000);

      expect(divergence(session.remote, "alice")).toEqual([]);
    },
    WALKING_TEST_MS,
  );

  it("does not leave a body behind when it walks out of reach itself", async () => {
    const session = await play("alice");
    await session.advance(300);
    expect(session.remote.getSnapshot().actors.map((a) => a.id)).toContain(DEER_ID);

    for (let i = 0; i < BODY_REACH_ON_LEVEL + 4; i++) {
      await stepCreature(DEER_ID, "e", session.advance);
      await session.advance(WALK_DURATION_MS);
    }
    await session.advance(500);

    expect(divergence(session.remote, "alice")).toEqual([]);
  });

  it("never walks the player backwards", async () => {
    const session = await play("alice");
    await session.advance(300);
    const seen: number[] = [];
    session.remote.setInput({ directions: ["e"] });
    for (let i = 0; i < CHUNK_SIZE * 2; i++) {
      await session.advance(WALK_DURATION_MS);
      seen.push(session.remote.getSnapshot().self.x);
    }
    session.remote.setInput({ directions: [] });

    const wentBack = seen.filter((x, i) => i > 0 && x < seen[i - 1]!);
    const walked = seen.at(-1)! - seen[0]!;
    expect(wentBack).toEqual([]);
    expect(walked).toBeGreaterThan(CHUNK_SIZE);
  });

  it("keeps up with a player who walks diagonally for a long way", async () => {
    const width = 80;
    const cells: Record<string, unknown[]> = {};
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < width; y++) cells[`${x},${y}`] = [{ tileId: "grass" }];
    }
    cells["1,1"] = [{ tileId: "grass" }, { tileId: PLAYER_TILE_ID, direction: "s" }];
    const field = { version: MAP_FILE_VERSION, levels: { "0": cells } };
    await harness.blobs.put("map.json", JSON.stringify(field), JSON_TYPE);

    const session = await play("alice");
    await session.advance(300);
    const steps = 40;
    session.remote.setInput({ directions: ["se"] });
    await session.advance(steps * WALK_DURATION_MS * Math.SQRT2);

    const world = harness.server as unknown as {
      session: { actorPosition(id: string): ActorPosition | null };
    };
    const drawn = session.remote.getSnapshot().self;
    const real = world.session.actorPosition("alice")!;
    expect(drawn.x).toBe(drawn.y);
    expect(drawn.x).toBeGreaterThanOrEqual(steps);
    expect(drawn.x - real.x).toBeLessThanOrEqual(1);
  });
});

describe("leaving ground behind", () => {
  const FAR_CHUNKS = INTEREST_REACH_CHUNKS + KEPT_PAST_REACH_CHUNKS + 3;
  const FAR_X = SPAWN_X + FAR_CHUNKS * CHUNK_SIZE;

  function longStrip(): FlatMapFile {
    const map = strip();
    const cells = map.levels["0"]!;
    for (let x = 0; x <= FAR_X + CHUNK_SIZE; x++) cells[`${x},0`] ??= [{ tileId: "grass" }];
    return map;
  }

  async function goto(session: Awaited<ReturnType<typeof play>>, x: number) {
    const reply = session.remote.command(`/goto ${x} 0`);
    await session.advance(100);
    expect((await reply).ok).toBe(true);
    await session.advance(1500);
  }

  it(
    "drops the chunks out of reach, and is handed them whole on the way back",
    async () => {
      await harness.blobs.put("map.json", JSON.stringify(longStrip()), JSON_TYPE);
      const session = await play("alice", true);
      await session.advance(300);
      expect(getStack(session.remote.getSnapshot().map, SPAWN_X + 1, 0, 0)).not.toEqual([]);

      await goto(session, FAR_X);
      expect(getStack(session.remote.getSnapshot().map, SPAWN_X + 1, 0, 0)).toEqual([]);
      expect(session.remote.getSnapshot().actors.map((a) => a.id)).not.toContain(DEER_ID);
      expect(divergence(session.remote, "alice")).toEqual([]);

      await goto(session, SPAWN_X);
      expect(getStack(session.remote.getSnapshot().map, SPAWN_X + 1, 0, 0)).not.toEqual([]);
      expect(session.remote.getSnapshot().actors.map((a) => a.id)).toContain(DEER_ID);
      expect(divergence(session.remote, "alice")).toEqual([]);
    },
    WALKING_TEST_MS,
  );
});

describe("somebody joining out of reach", () => {
  it(
    "costs this client nothing to track, and is there once it walks back",
    async () => {
      const session = await play("alice");
      await session.advance(300);
      await walk(session, "e", BODY_REACH_ON_LEVEL + CHUNK_SIZE);
      await session.advance(500);

      const bob = new Pair();
      bob.client().addEventListener("message", () => {});
      await harness.server.join(bob.server, "bob", { admin: false });
      await session.advance(500);

      const internals = session.remote as unknown as { motions: Map<string, unknown> };
      expect(session.remote.playerCount()).toBe(2);
      expect(internals.motions.has("bob")).toBe(false);

      await walk(session, "w", BODY_REACH_ON_LEVEL + CHUNK_SIZE);
      await session.advance(1000);
      expect(session.remote.getSnapshot().actors.map((a) => a.id)).toContain("bob");
    },
    WALKING_TEST_MS,
  );
});

describe("walking a round trip away from the world", () => {
  const ONE_WAY_MS = 250;

  function field(): FlatMapFile {
    const cells: Record<string, unknown[]> = {};
    for (let x = 0; x <= CHUNK_SIZE * 2; x++) {
      for (let y = -2; y <= 2; y++) cells[`${x},${y}`] = [{ tileId: "grass" }];
    }
    cells[`${SPAWN_X},0`] = [{ tileId: "grass" }, { tileId: PLAYER_TILE_ID, direction: "s" }];
    return { version: MAP_FILE_VERSION, levels: { "0": cells } } as FlatMapFile;
  }

  /**
   * Each frame is held for `ONE_WAY_MS` of the client's clock in both directions,
   * so a step is drawn well before the world hears of it, and a refusal is heard
   * well after the client has drawn the steps that followed it.
   */
  async function playFar(actorId: string, onServerHears: (seq: number) => void) {
    await harness.blobs.put("map.json", JSON.stringify(field()), JSON_TYPE);
    const pair = new Pair();
    const socket = pair.client();
    let clock = 0;
    const up: { at: number; data: string }[] = [];
    const down: { at: number; data: string }[] = [];
    const listeners: ((event: { data: unknown }) => void)[] = [];
    pair.onClientMessage = (data) => up.push({ at: clock + ONE_WAY_MS, data });
    socket.addEventListener("message", (event) =>
      down.push({ at: clock + ONE_WAY_MS, data: event.data }),
    );
    const sent: { type: string }[] = [];
    const far = {
      readyState: 1,
      send: (data: string) => {
        sent.push(JSON.parse(data) as { type: string });
        socket.send(data);
      },
      close: () => socket.close(),
      addEventListener: (type: string, cb: (event: { data: unknown }) => void) => {
        if (type === "message") listeners.push(cb);
      },
      removeEventListener: () => {},
    };
    const hear = (data: string) => {
      for (const cb of listeners) cb({ data });
    };
    const remote = new RemoteSession(far as unknown as WebSocket, tiles, statuses, () => clock);
    await harness.server.join(pair.server, actorId, { admin: true });
    await flush();
    for (const frame of down.splice(0)) hear(frame.data);
    expect(remote.isReady()).toBe(true);

    const internals = harness.server as unknown as {
      session: { actorSnapshots(): { id: string; walk: { to: Coord } | null }[] };
    };
    const walkedTo: Coord[] = [];
    let lastWalk: { to: Coord } | null = null;
    const advance = async (ms: number, onFrame?: () => void, frameMs = 16) => {
      for (let spent = 0; spent < ms; spent += frameMs) {
        clock += frameMs;
        while (down[0] && down[0].at <= clock) hear(down.shift()!.data);
        remote.update(frameMs);
        onFrame?.();
        while (up[0] && up[0].at <= clock) {
          const { data } = up.shift()!;
          const message = JSON.parse(data) as { type: string; seq?: number };
          if (message.type === "step") onServerHears(message.seq!);
          await harness.server.webSocketMessage(pair.server, data);
        }
        await flush();
        await tickWorld(frameMs);
        await flush();
        const walk = internals.session.actorSnapshots().find((a) => a.id === actorId)?.walk;
        if (walk && walk !== lastWalk) walkedTo.push(walk.to);
        lastWalk = walk ?? null;
      }
    };
    const stepsSent = () => sent.filter((message) => message.type === "step").length;
    return { remote, advance, stepsSent, walkedTo };
  }

  it("walks on from where a dash cast mid-walk lands, never back towards where it began", async () => {
    const internals = harness.server as unknown as {
      session: { actorPosition(id: string): ActorPosition | null };
    };
    const { remote, advance } = await playFar("alice", () => {});
    await advance(300);
    void remote.command("/give rune-raido rune1");
    void remote.command("/mastery arcane 20");
    void remote.command("/mastery nature 10");
    await advance(1_500);

    const worldX: number[] = [];
    remote.setInput({ directions: ["e"] });
    let cast = false;
    await advance(WALK_DURATION_MS * 15, () => {
      if (!cast && worldX.length > 40) cast = remote.cast({ from: "square", square: "rune1" });
      worldX.push(internals.session.actorPosition("alice")!.x);
    });
    remote.setInput({ directions: [] });

    expect(cast).toBe(true);
    expect(worldX.filter((x, i) => i > 0 && x < worldX[i - 1]!)).toEqual([]);
    const stillest = Math.max(
      ...worldX.map((x, i) => worldX.slice(i).findIndex((later) => later !== x)),
    );
    expect(stillest * 16).toBeLessThan(WALK_DURATION_MS * 5);
  });

  it("walks none of the steps drawn before a refusal was heard", async () => {
    const wallX = SPAWN_X + 2;
    const internals = harness.server as unknown as {
      session: { map: MapFile; actorPosition(id: string): ActorPosition | null };
    };
    const { remote, advance, stepsSent, walkedTo } = await playFar("alice", (seq) => {
      if (seq !== 1) return;
      internals.session.map = replaceStack(internals.session.map, wallX, 0, 0, [
        { tileId: "grass" },
        { tileId: "brick-wall" },
      ]);
    });
    await advance(300);

    remote.setInput({ directions: ["e"] });
    await advance(WALK_DURATION_MS * 8, () => {
      if (stepsSent() === 2) remote.setInput({ directions: ["n"] });
      if (stepsSent() === 3) remote.setInput({ directions: ["w"] });
    });
    remote.setInput({ directions: [] });
    await advance(WALK_DURATION_MS + 32);

    const drawn = remote.getSnapshot().self;
    await advance(4_000);
    const settled = remote.getSnapshot().self;
    const world = internals.session.actorPosition("alice")!;

    expect(walkedTo.filter((cell) => cell.y !== 0)).toEqual([]);
    expect({ x: settled.x, y: settled.y }).toEqual({ x: drawn.x, y: drawn.y });
    expect({ x: world.x, y: world.y }).toEqual({ x: drawn.x, y: drawn.y });
    expect(divergence(remote, "alice")).toEqual([]);
  });
});
