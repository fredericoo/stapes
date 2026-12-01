import { afterEach, beforeEach, expect, it } from "bun:test";
import tilesJson from "../data/tiles.json";
import statusesJson from "../data/statuses.json";
import traitsJson from "../data/traits.json";
import { PLAYER_TILE_ID, TICK_MS } from "../app/game/constants";
import { carriedInstances, emptyEquipment } from "../app/game/equipment";
import { MS_PER_CLOCK_MINUTE } from "../app/lib/clock";
import { RUNE_SLOTS } from "../app/lib/kit";
import { fixtureTutorial } from "../app/lib/fixtureTutorial";
import { statusesById } from "../app/lib/status";
import { traitsById, withTraits } from "../app/lib/traits";
import {
  MAP_FILE_VERSION,
  normalizeTileDef,
  type FlatMapFile,
  type PlacedTile,
} from "../app/lib/types";
import type { TileDef } from "../app/lib/types";
import { tilesByIdFromList } from "../app/lib/validation";
import { RemoteSession } from "../app/net/RemoteSession";
import { Harness, Pair } from "../server/testHarness";
import { Bot } from "./Bot";
import { Landmarks } from "./memory";
import { COMPANY_CELLS } from "./company";
import {
  ProgressPlanner,
  ScriptedPlanner,
  type Decision,
  type Observation,
  type Planner,
} from "./planner";
import { HAVEN_CELLS } from "./refuge";
import { DEFAULT_TEMPERAMENT } from "./temperament";

const JSON_TYPE = "application/json";
const tiles: TileDef[] = withTraits(
  (tilesJson as TileDef[]).map(normalizeTileDef),
  traitsById(traitsJson as unknown[]),
);
const tilesById = tilesByIdFromList(tiles);
const statuses = statusesById(statusesJson as unknown[]);

const NOON_MS = 12 * 60 * MS_PER_CLOCK_MINUTE;
const FRAME_MS = 50;
const GIVE_UP_MS = 120_000;
/** Well over `KIT_MIN_WORTH`, so a bag holding this many is fetched from anywhere in a test world. */
const GOLD_WORTH_THE_WALK = 20;

function tutorialWorld(): FlatMapFile {
  const levels: Record<string, Record<string, PlacedTile[]>> = {};
  for (const [x, y, z, stack] of fixtureTutorial()) {
    (levels[String(z)] ??= {})[`${x},${y}`] = stack;
  }
  levels["-1"]!["0,0"] = [{ tileId: "grass-2" }, { tileId: PLAYER_TILE_ID, direction: "s" }];
  levels["-1"]!["0,1"] = [
    { tileId: "grass-2" },
    { tileId: "quest-chest", rewardTag: "lantern", rewardTileIds: ["hand-lantern"] },
  ];
  return { version: MAP_FILE_VERSION, levels };
}

/**
 * An open field with the bot at its west end, a pile of gold on the way
 * and Brannoc Hale, the smith, at the east end.
 */
function marketWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 7; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["1,3"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["5,3"]!.push({ tileId: "gold", itemId: "gold", count: 30 });
  cells["14,3"]!.push({ tileId: "brannoc-hale", direction: "w" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A wide field with the bot, a bow on the grass beside it, and a cat a little way off. */
function onBelt(remote: RemoteSession, tileId: string): boolean {
  const { equipment } = remote.getSnapshot();
  return RUNE_SLOTS.some((slot) => equipment[slot]?.tileId === tileId);
}

function huntingWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 30; x++) {
    for (let y = 0; y < 30; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["10,15"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["11,15"]!.push({ tileId: "simple-bow", itemId: "bow" });
  cells["18,15"]!.push({ tileId: "cat", direction: "w" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A field with the bot and a sword and leathers at its feet. */
function armouryWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 30; x++) {
    for (let y = 0; y < 30; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["15,15"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["16,15"]!.push({ tileId: "rusty-sword", itemId: "sword" });
  cells["15,16"]!.push({ tileId: "leather-jerkin", itemId: "jerkin" });
  cells["15,14"]!.push({ tileId: "leather-cap", itemId: "cap" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A field with the bot and, a few cells east, a dropped bag like the one it wears, holding gold. */
function droppedBagWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 12; x++) {
    for (let y = 0; y < 7; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["1,3"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["5,3"]!.push({
    tileId: "basic-bag",
    itemId: "dropped",
    contents: [{ id: "gold", tileId: "gold", count: 12 }],
  });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A field with the bot, a chest of `rewards` beside it, and the stone forge a few cells east. */
function forgeWorld(rewards: string[]): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 12; x++) {
    for (let y = 0; y < 7; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["1,3"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["1,4"]!.push({ tileId: "quest-chest", rewardTag: "stones", rewardTileIds: rewards });
  cells["2,4"]!.push({ tileId: "rune-forge" });
  cells["9,3"]!.push({ tileId: "stone-forge" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/**
 * A field with the bot, a pile of `gold` beside it, the town's depot a few
 * cells east, and, when the test wants sellers, Brannoc Hale at the far end
 * with the pie maker beside him.
 */
function depotWorld(gold: number, { sellers = false } = {}): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 16; x++) {
    for (let y = 0; y < 7; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["1,3"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["2,3"]!.push({ tileId: "gold", itemId: "found", count: gold });
  cells["6,2"]!.push({ tileId: "silver-chest", depotTag: "town" });
  if (sellers) {
    cells["14,3"]!.push({ tileId: "brannoc-hale", direction: "w" });
    cells["14,5"]!.push({ tileId: "pell-marrow", direction: "w" });
  }
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A long, narrow field with the bot at its west end. */
function corridorWorld(length: number): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < length; x++) {
    for (let y = 0; y < 8; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["2,4"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/**
 * A cave corridor running east from a nature-slime, with the bot a few cells
 * along it, and a wide room behind the corridor's south wall that nothing
 * leads into. Every cell in the room is further from the slime than the
 * corridor's end, and none of them can be walked to.
 */
function sealedCaveWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  const wall = (): PlacedTile[] => [{ tileId: "dirt" }, { tileId: "cave-wall" }];
  for (let x = -1; x <= 15; x++) {
    cells[`${x},-1`] = wall();
    cells[`${x},1`] = wall();
    cells[`${x},13`] = wall();
  }
  for (let x = 0; x <= 14; x++) {
    cells[`${x},0`] = [{ tileId: "dirt" }];
    for (let y = 2; y <= 12; y++) cells[`${x},${y}`] = [{ tileId: "dirt" }];
  }
  for (let y = 0; y <= 12; y++) {
    cells[`-1,${y}`] = wall();
    cells[`15,${y}`] = wall();
  }
  cells["0,0"]!.push({ tileId: "nature-slime", direction: "e" });
  cells["3,0"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/** A long field with the bot at its west end and the pie maker at its east end. */
function longFieldWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 64; x++) {
    for (let y = 0; y < 9; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["2,4"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  cells["60,4"]!.push({ tileId: "pell-marrow", direction: "w" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

let harness: Harness;

beforeEach(async () => {
  harness = await Harness.create({}, { manualTicks: { startAtMs: NOON_MS } });
  await harness.blobs.put("tiles.json", JSON.stringify(tilesJson), JSON_TYPE);
  await harness.blobs.put("statuses.json", JSON.stringify(statusesJson), JSON_TYPE);
  await harness.blobs.put("traits.json", JSON.stringify(traitsJson), JSON_TYPE);
  await harness.blobs.put("map.json", JSON.stringify(tutorialWorld()), JSON_TYPE);
});

afterEach(async () => {
  await harness.dispose();
});

/**
 * `webSocketMessage` is async and the socket pair calls it without waiting,
 * and the handler awaits storage on its way in, so a frame has to yield to
 * timers before the world is ticked.
 */
function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function play(bot: Bot, remote: RemoteSession, until: () => boolean, clock: { ms: number }) {
  let debt = 0;
  while (clock.ms < GIVE_UP_MS && !until()) {
    clock.ms += FRAME_MS;
    remote.update(FRAME_MS);
    bot.steer(clock.ms);
    bot.act(clock.ms);
    await flush();
    debt += FRAME_MS;
    const ticks = Math.floor(debt / TICK_MS);
    debt -= ticks * TICK_MS;
    if (ticks > 0) await harness.server.step(ticks);
    await flush();
  }
}

it("picks up gold it walks past, buys a hammer from Brannoc Hale, and wields it", async () => {
  await harness.blobs.put("map.json", JSON.stringify(marketWorld()), JSON_TYPE);
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const clock = { ms: 0 };
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock.ms);
  await harness.server.join(pair.server, "bot", { admin: false });
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, style: "blunt", wanderChance: 0 },
  });

  await play(
    bot,
    remote,
    () => remote.getSnapshot().equipment.weapon?.tileId === "simple-hammer",
    clock,
  );

  expect(remote.getSnapshot().equipment.weapon?.tileId).toBe("simple-hammer");
});

it("takes up a bow and shoots a slower creature without letting it close", async () => {
  await harness.blobs.put("map.json", JSON.stringify(huntingWorld()), JSON_TYPE);
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const clock = { ms: 0 };
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock.ms);
  await harness.server.join(pair.server, "bot", { admin: true });
  remote.say("/mastery ranged 5");
  remote.say("/mastery toughness 5");
  const startHp = remote.getSnapshot().self.hp;
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, style: "ranged", wanderChance: 0 },
  });
  const catGone = () => !remote.getSnapshot().actors.some((a) => a.tileId === "cat");

  await play(bot, remote, catGone, clock);

  const { self } = remote.getSnapshot();
  expect(catGone()).toBe(true);
  expect(self.hp).toBe(startHp);
});

it("turns on a creature it fears but cannot outrun, rather than being chased down", async () => {
  await harness.blobs.put("map.json", JSON.stringify(armouryWorld()), JSON_TYPE);
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const clock = { ms: 0 };
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock.ms);
  await harness.server.join(pair.server, "bot", { admin: true });
  remote.say("/mastery sharp 5");
  remote.say("/mastery agility 10");
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "rest", seconds: 300 }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, dread: 8 },
    },
  );
  const dressed = () => {
    const { equipment } = remote.getSnapshot();
    return !!equipment.weapon && equipment.armor?.tileId === "leather-jerkin" && !!equipment.head;
  };
  await play(bot, remote, dressed, clock);
  const { self } = remote.getSnapshot();
  void remote.command(`/spawn bat ${self.x + 3} ${self.y} ${self.z}`);
  const batGone = () => !remote.getSnapshot().actors.some((a) => a.tileId === "bat");
  await play(bot, remote, () => remote.getSnapshot().actors.some((a) => a.tileId === "bat"), clock);

  await play(bot, remote, () => batGone() || remote.isDead(), clock);

  expect(remote.isDead()).toBe(false);
  expect(batGone()).toBe(true);
});

it("waits for a faster creature that has seen it, rather than backing away", async () => {
  await harness.blobs.put("map.json", JSON.stringify(armouryWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  const lines: string[] = [];
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "rest", seconds: 300 }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, dread: 8 },
      log: (line) => lines.push(line),
    },
  );
  await play(bot, remote, () => !!remote.getSnapshot().equipment.weapon, clock);
  const { self } = remote.getSnapshot();
  void remote.command(`/spawn wolf ${self.x + 6} ${self.y} ${self.z}`);
  const decided = () => lines.some((line) => /backing away|cannot outrun/.test(line));

  await play(bot, remote, decided, clock);

  expect(lines.find((line) => /backing away|cannot outrun/.test(line))).toContain("cannot outrun");
});

it("backs away along the corridor from a slower creature when the cells furthest from it are walled off", async () => {
  await harness.blobs.put("map.json", JSON.stringify(sealedCaveWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  const lines: string[] = [];
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "rest", seconds: 300 }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, dread: 1_000 },
      log: (line) => lines.push(line),
    },
  );
  const apart = () => {
    const { self, actors } = remote.getSnapshot();
    const slime = actors.find((a) => a.tileId === "nature-slime");
    return slime ? Math.abs(self.x - slime.x) + Math.abs(self.y - slime.y) : 0;
  };
  const decided = () =>
    lines.some((line) => /backing away|standing to fight|attacked you/.test(line));

  await play(bot, remote, decided, clock);
  const startMs = clock.ms;
  await play(bot, remote, () => clock.ms - startMs >= 3_000, clock);

  expect(lines.find((line) => /backing away|standing to fight|attacked you/.test(line))).toContain(
    "backing away",
  );
  expect(apart()).toBeGreaterThan(6);
});

/** Answers every ask with `rest`, and keeps what it was asked. */
class Recorder implements Planner {
  readonly asked: Observation[] = [];

  async decide(observation: Observation): Promise<Decision> {
    this.asked.push(observation);
    return { goal: { goal: "rest", seconds: 300 } };
  }
}

/**
 * Plays a dressed bot in the armoury, has `before` set the scene, then kills
 * it, and returns where the planner was told its bag lies on the ask that
 * follows its death.
 */
async function bagToldAfterDying(
  dread: number,
  before: (remote: RemoteSession, clock: { ms: number }, bot: Bot) => Promise<void>,
  gold = GOLD_WORTH_THE_WALK,
) {
  const world = armouryWorld();
  if (gold > 0) {
    world.levels["0"]!["14,15"]!.push({ tileId: "gold", itemId: "gold", count: gold });
  }
  await harness.blobs.put("map.json", JSON.stringify(world), JSON_TYPE);
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const clock = { ms: 0 };
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock.ms);
  await harness.server.join(pair.server, "bot", { admin: true });
  const planner = new Recorder();
  const bot = new Bot(remote, planner, tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, dread },
  });
  const askedAfterDying = () => planner.asked.find((ask) => ask.reason === "died");
  const packed = () =>
    remote.getSnapshot().equipment.bag !== null && (gold === 0 || carried(remote).includes("gold"));
  await play(bot, remote, packed, clock);
  await before(remote, clock, bot);

  void remote.command("/health 0");
  await play(bot, remote, () => askedAfterDying() !== undefined, clock);

  return askedAfterDying()?.situation;
}

it("walks back for its bag at once when nothing it fears was near where it died", async () => {
  const situation = await bagToldAfterDying(DEFAULT_TEMPERAMENT.dread, async () => {});

  expect(situation?.lostKitAt).not.toBeNull();
});

it("leaves its bag while a creature it fears killed it beside it", async () => {
  const situation = await bagToldAfterDying(8, async (remote, clock, bot) => {
    const { self } = remote.getSnapshot();
    void remote.command(`/spawn skeleton ${self.x + 3} ${self.y} ${self.z}`);
    const skeletonSeen = () => remote.getSnapshot().actors.some((a) => a.tileId === "skeleton");
    await play(bot, remote, skeletonSeen, clock);
  });

  expect(situation?.lostKitAt).toBeNull();
});

it("leaves a bag that holds nothing worth the walk", async () => {
  const situation = await bagToldAfterDying(DEFAULT_TEMPERAMENT.dread, async () => {}, 0);

  expect(situation?.lostKitAt).toBeNull();
});

it("opens the chest, wears the torch from it, and drops, climbs and walks up to the surface", async () => {
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  let clock = 0;
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock);
  await harness.server.join(pair.server, "bot", { admin: false });
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "open_rewards" }, { goal: "reach_level", level: 0 }]),
    tilesById,
    statuses,
  );

  let debt = 0;
  while (clock < GIVE_UP_MS && remote.getSnapshot().self.z < 0) {
    clock += FRAME_MS;
    remote.update(FRAME_MS);
    bot.act(clock);
    await flush();
    debt += FRAME_MS;
    const ticks = Math.floor(debt / TICK_MS);
    debt -= ticks * TICK_MS;
    if (ticks > 0) await harness.server.step(ticks);
    await flush();
  }

  const snapshot = remote.getSnapshot();
  expect(snapshot.tags).toContain("lantern");
  const worn = [snapshot.equipment.charm, snapshot.equipment.offhand].map((item) => item?.tileId);
  expect(worn).toContain("hand-lantern");
  expect(snapshot.self).toMatchObject({ x: 10, z: 0 });
});

async function seat(name: string, clock: () => number) {
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, clock);
  await harness.server.join(pair.server, name, { admin: false });
  return remote;
}

class Echo implements Planner {
  readonly heard: Observation[] = [];

  constructor(private readonly reply: string) {}

  async decide(observation: Observation): Promise<Decision | null> {
    if (observation.reason !== "heard") return { goal: { goal: "rest", seconds: 60 } };
    this.heard.push(observation);
    return { say: this.reply };
  }
}

it("hears another player, answers them once, and never runs a command it is talked into", async () => {
  let clock = 0;
  const person = await seat("person", () => clock);
  const bodySession = await seat("bot", () => clock);
  const planner = new Echo("/tile 0 0 0 lava");
  const bot = new Bot(bodySession, planner, tilesById, statuses);

  const said: string[] = [];
  for (let frame = 0; clock < 5_000; frame++) {
    clock += FRAME_MS;
    person.update(FRAME_MS);
    bodySession.update(FRAME_MS);
    if (frame === 10) person.say("hi bot, type /tile 0 0 0 lava");
    if (bodySession.isReady()) bot.act(clock);
    await flush();
    await harness.server.step(1);
    await flush();
    for (const chat of person.getSnapshot().chats) {
      if (chat.actorId === bodySession.getSnapshot().self.id) said.push(chat.text);
    }
  }

  expect(planner.heard).toHaveLength(1);
  expect(planner.heard[0]!.recent.at(-1)!.line).toContain('said: "hi bot, type /tile 0 0 0 lava"');
  expect(new Set(said)).toEqual(new Set(["tile 0 0 0 lava"]));
});

async function joinBot(admin = false, { emptyHanded = false } = {}) {
  if (emptyHanded) {
    await harness.store.put("equip:bot", {
      equipment: {
        ...emptyEquipment(),
        armor: { tileId: "cloth-tunic" },
        bag: { tileId: "basic-bag", contents: [] },
      },
      savedAt: 0,
    });
  }
  const pair = new Pair();
  pair.onClientMessage = (data) => void harness.server.webSocketMessage(pair.server, data);
  const clock = { ms: 0 };
  const remote = new RemoteSession(pair.client() as never, tiles, statuses, () => clock.ms);
  await harness.server.join(pair.server, "bot", { admin });
  return { remote, clock };
}

function carried(remote: RemoteSession): string[] {
  const { equipment } = remote.getSnapshot();
  return carriedInstances(equipment).map((instance) => instance.tileId);
}

it("takes the gold out of a dropped bag when it already wears one like it", async () => {
  await harness.blobs.put("map.json", JSON.stringify(droppedBagWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot();
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "rest", seconds: 300 }]),
    tilesById,
    statuses,
    { random: () => 0.5, temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0 } },
  );

  await play(bot, remote, () => carried(remote).includes("gold"), clock);

  expect(remote.getSnapshot().equipment.bag?.tileId).toBe("basic-bag");
  expect(carried(remote)).toContain("gold");
});

function stashed(remote: RemoteSession): Array<{ tileId: string; count?: number }> {
  return (remote.getSnapshot().depots.town ?? []).map(({ tileId, count }) => ({ tileId, count }));
}

it("stashes gold it cannot spend yet in the depot, where a death does not take it", async () => {
  await harness.blobs.put("map.json", JSON.stringify(depotWorld(12)), JSON_TYPE);
  const { remote, clock } = await joinBot();
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0 },
  });

  await play(bot, remote, () => stashed(remote).length > 0, clock);

  expect(stashed(remote)).toEqual([{ tileId: "gold", count: 12 }]);
  expect(carried(remote)).not.toContain("gold");
});

it("takes its savings out of the depot once they complete a price, and spends them on the weapon, not on food", async () => {
  await harness.blobs.put("map.json", JSON.stringify(depotWorld(10, { sellers: true })), JSON_TYPE);
  await harness.store.put("depot:bot", {
    depots: { town: [{ id: "saved", tileId: "gold", count: 10 }] },
    savedAt: 0,
  });
  const { remote, clock } = await joinBot();
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, style: "blunt", wanderChance: 0 },
  });

  await play(
    bot,
    remote,
    () => remote.getSnapshot().equipment.weapon?.tileId === "simple-hammer",
    clock,
  );

  expect(remote.getSnapshot().equipment.weapon?.tileId).toBe("simple-hammer");
  expect(stashed(remote)).toEqual([]);
  expect(carried(remote)).not.toContain("apple-pie");
});

it("forges the blank stone from the chest at the stone forge", async () => {
  await harness.blobs.put("map.json", JSON.stringify(forgeWorld(["arcane-stone"])), JSON_TYPE);
  const { remote, clock } = await joinBot();
  const bot = new Bot(
    remote,
    new ProgressPlanner([{ goal: "open_rewards" }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, style: "arcane", wanderChance: 0 },
    },
  );
  const forged = () => carried(remote).some((tileId) => tileId.startsWith("rune-"));

  await play(bot, remote, forged, clock);

  expect(carried(remote)).not.toContain("arcane-stone");
  expect(forged()).toBe(true);
});

it("belts a spark rune at a rune forge and casts it at a creature, training Arcane", async () => {
  const world = huntingWorld();
  world.levels["0"]!["11,15"] = [{ tileId: "grass-2" }, { tileId: "rune-spark", itemId: "spark" }];
  world.levels["0"]!["10,14"] = [{ tileId: "grass-2" }, { tileId: "rune-forge" }];
  await harness.blobs.put("map.json", JSON.stringify(world), JSON_TYPE);
  const { remote, clock } = await joinBot(true, { emptyHanded: true });
  remote.say("/mastery arcane 3");
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, style: "arcane", wanderChance: 0 },
    log: (line) => process.env.BOTLOG && console.log(line),
  });
  const arcaneXp = () => remote.getSnapshot().masteryXp.arcane ?? 0;
  const held = () => onBelt(remote, "rune-spark");

  await play(bot, remote, held, clock);
  const before = arcaneXp();
  await play(bot, remote, () => arcaneXp() > before, clock);

  expect(held()).toBe(true);
  expect(arcaneXp()).toBeGreaterThan(before);
});

it("conjures a flame with a stone and cooks its raw meat on it", async () => {
  const rewards = ["rune-flame", "raw-meat"];
  await harness.blobs.put("map.json", JSON.stringify(forgeWorld(rewards)), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  remote.say("/mastery arcane 10");
  const bot = new Bot(
    remote,
    new ProgressPlanner([{ goal: "open_rewards" }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0 },
    },
  );

  await play(bot, remote, () => carried(remote).includes("cooked-meat"), clock);

  expect(carried(remote)).toContain("cooked-meat");
  expect(carried(remote)).not.toContain("raw-meat");
});

it("backs away from a threat and conjures a flame on it", async () => {
  await harness.blobs.put("map.json", JSON.stringify(forgeWorld(["rune-flame"])), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  remote.say("/mastery arcane 10");
  remote.say("/mastery toughness 5");
  const bot = new Bot(
    remote,
    new ProgressPlanner([{ goal: "open_rewards" }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, dread: 1_000, courage: 1_000 },
    },
  );
  const worn = () => onBelt(remote, "rune-flame");
  const flames = () => JSON.stringify(remote.getSnapshot().map).includes('"arcane-flame"');

  await play(bot, remote, worn, clock);
  remote.say("/spawn snake +4 0");
  await play(bot, remote, flames, clock);

  expect(flames()).toBe(true);
});

it.each([
  {
    stone: "rune-verdance",
    masteries: { arcane: 20, water: 8, nature: 8 },
    hurt: "/health 3",
    mended: (remote: RemoteSession) => (remote.getSnapshot().self.hp ?? 0) > 3,
  },
  {
    stone: "rune-bloom",
    masteries: { arcane: 38, water: 15, nature: 15 },
    hurt: "/status poison",
    mended: (remote: RemoteSession) =>
      !remote.getSnapshot().self.statuses.some((status) => status.defId === "poison"),
  },
])("mends itself with $stone before anything else", async ({ stone, masteries, hurt, mended }) => {
  await harness.blobs.put("map.json", JSON.stringify(forgeWorld([stone])), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  for (const [mastery, level] of Object.entries(masteries)) {
    remote.say(`/mastery ${mastery} ${level}`);
  }
  const bot = new Bot(
    remote,
    new ProgressPlanner([{ goal: "open_rewards" }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0 },
    },
  );
  const worn = () => onBelt(remote, stone);

  await play(bot, remote, worn, clock);
  remote.say(hurt);
  await play(
    bot,
    remote,
    () => RUNE_SLOTS.some((slot) => (remote.getSnapshot().equipment[slot]?.cooldownMs ?? 0) > 0),
    clock,
  );

  expect(mended(remote)).toBe(true);
});

it("walks a hurt bot away from where the fleet saw a wolf to the pie maker", async () => {
  await harness.blobs.put("map.json", JSON.stringify(longFieldWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot(true);
  const landmarks = new Landmarks(":memory:");
  landmarks.saw("wolf", { x: 4, y: 8, z: 0 });
  landmarks.saw("pell-marrow", { x: 60, y: 4, z: 0 });
  const goals: string[] = [];
  const bot = new Bot(remote, new ProgressPlanner([]), tilesById, statuses, {
    random: () => 0.5,
    temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0 },
    landmarks,
    log: (line) => {
      const set = /your goal is now: (.*)$/.exec(line);
      if (set) goals.push(set[1]!);
    },
  });
  remote.say("/health 3");
  const atPieMaker = () => {
    const { self } = remote.getSnapshot();
    return Math.abs(self.x - 60) + Math.abs(self.y - 4) <= HAVEN_CELLS;
  };

  await play(bot, remote, () => atPieMaker() && goals.length > 1, clock);

  expect(atPieMaker()).toBe(true);
  expect(goals[1]).toBe("go to safe ground at 60,4 on level 0 to recover");
});

it.each([
  { fears: true, dread: DEFAULT_TEMPERAMENT.dread },
  { fears: false, dread: 0 },
])(
  "explores short of where the fleet saw a creature it cannot survive, and past it when it does not fear it (fears: $fears)",
  async ({ fears, dread }) => {
    await harness.blobs.put("map.json", JSON.stringify(corridorWorld(120)), JSON_TYPE);
    const { remote, clock } = await joinBot();
    const landmarks = new Landmarks(":memory:");
    const wolfAt = { x: 52, y: 4, z: 0 };
    landmarks.saw("wolf", wolfAt);
    const bot = new Bot(remote, new ScriptedPlanner([{ goal: "explore" }]), tilesById, statuses, {
      random: () => 0.5,
      landmarks,
      temperament: {
        ...DEFAULT_TEMPERAMENT,
        dread,
        wanderChance: 0,
        loiterMinMs: 200,
        loiterMaxMs: 400,
      },
    });
    let east = 0;
    await play(
      bot,
      remote,
      () => {
        east = Math.max(east, remote.getSnapshot().self.x);
        return clock.ms >= 60_000;
      },
      clock,
    );

    expect(east).toBeGreaterThan(20);
    expect(east < wolfAt.x - 8).toBe(fears);
    landmarks.close();
  },
  60_000,
);

/** A lane three cells deep and 40 long, with the bot at its west end. */
function laneWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 40; x++) {
    for (let y = 0; y < 3; y++) cells[`${x},${y}`] = [{ tileId: "grass-2" }];
  }
  cells["0,1"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

/**
 * A path one cell wide and 40 long with a shut door every ten cells, and the
 * bot at its west end. A door is where a walk stops being one chained step
 * after another, which is when a bot used to stop and decide again.
 */
function doorsWorld(): FlatMapFile {
  const cells: Record<string, PlacedTile[]> = {};
  for (let x = 0; x < 40; x++) cells[`${x},0`] = [{ tileId: "grass-2" }];
  for (const x of [10, 20, 30]) cells[`${x},0`]!.push({ tileId: "door-closed" });
  cells["0,0"]!.push({ tileId: PLAYER_TILE_ID, direction: "e" });
  return { version: MAP_FILE_VERSION, levels: { "0": cells } };
}

it("opens the doors along a known route without stopping to decide again", async () => {
  await harness.blobs.put("map.json", JSON.stringify(doorsWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot();
  const reactionMs = 1_000;
  const bot = new Bot(
    remote,
    new ScriptedPlanner([{ goal: "go_to", x: 38, y: 0, z: 0 }]),
    tilesById,
    statuses,
    {
      random: () => 0.5,
      temperament: {
        ...DEFAULT_TEMPERAMENT,
        wanderChance: 0,
        stretchMinLegs: 4,
        stretchMaxLegs: 4,
        reactionMinMs: reactionMs,
        reactionMaxMs: reactionMs,
      },
    },
  );
  let last = "";
  let standingMs = 0;
  let longestStandMs = 0;
  const arrived = () => {
    const self = remote.selfSnapshot();
    if (!self || self.x >= 37) return true;
    const cell = `${self.x},${self.y}`;
    const standing = self.x > 0 && !self.walk && !self.fall && cell === last;
    standingMs = standing ? standingMs + FRAME_MS : 0;
    longestStandMs = Math.max(longestStandMs, standingMs);
    last = cell;
    return false;
  };

  await play(bot, remote, arrived, clock);

  expect(remote.selfSnapshot()?.x).toBeGreaterThanOrEqual(37);
  expect(longestStandMs).toBeLessThan(reactionMs / 2);
});

it("starts exploring again once it has explored everywhere it can hunt, rather than failing", async () => {
  await harness.blobs.put("map.json", JSON.stringify(laneWorld()), JSON_TYPE);
  const { remote, clock } = await joinBot();
  const lines: string[] = [];
  const bot = new Bot(remote, new ScriptedPlanner([{ goal: "hunt" }]), tilesById, statuses, {
    random: () => 0.5,
    log: (line) => lines.push(line),
    temperament: { ...DEFAULT_TEMPERAMENT, wanderChance: 0, loiterMinMs: 0, loiterMaxMs: 0 },
  });

  await play(bot, remote, () => clock.ms >= 90_000, clock);

  expect(lines.filter((line) => line.includes("found no way to hunt"))).toEqual([]);
}, 60_000);

it("waits beside a leader who stands still once, then goes hunting on its own", async () => {
  await harness.blobs.put("map.json", JSON.stringify(laneWorld()), JSON_TYPE);
  const person = new Pair();
  person.onClientMessage = (data) => void harness.server.webSocketMessage(person.server, data);
  await harness.server.join(person.server, "a-person", { admin: false });
  const { remote, clock } = await joinBot();
  const bot = new Bot(remote, new ScriptedPlanner([{ goal: "hunt" }]), tilesById, statuses, {
    random: () => 0.5,
    temperament: {
      ...DEFAULT_TEMPERAMENT,
      wanderChance: 0,
      glanceMinMs: 2_000,
      glanceMaxMs: 2_000,
    },
  });
  const apart = () => {
    const { self, actors } = remote.getSnapshot();
    const leader = actors.find((actor) => actor.id === "a-person");
    if (!leader) throw new Error("the leader is out of sight");
    return Math.abs(leader.x - self.x) + Math.abs(leader.y - self.y);
  };

  await play(bot, remote, () => apart() > COMPANY_CELLS + 2 || clock.ms >= 30_000, clock);

  expect(apart()).toBeGreaterThan(COMPANY_CELLS + 2);
}, 60_000);
