import { type GameSocket, HELLO_PADDING, type WorldContext } from "./sockets";
import { BARE, isBare, outfitKey, type HumanAppearance } from "../app/lib/humanSprite";
import * as v from "valibot";
import {
  GameSession,
  type ActorPosition,
  type ActorSnapshot,
  type Death,
} from "../app/game/GameSession";
import { TICK_MS } from "../app/game/constants";
import {
  BodyGrid,
  INTEREST_REACH_CHUNKS,
  chunksEntered,
  covers,
  interestChunks,
  sameChunks,
  visibleStack,
  withinBodyReach,
  withinBodyReachOf,
} from "../app/net/interest";
import { audienceOf, cellInScope, type ScopedCell } from "../app/net/scope";
import { handoverCellsJson, mapOfInterestJson } from "./chunkJson";
import { NearIndex } from "./nearIndex";
import { chunksAround, loadedChunkKeys, type ResidencyIndex } from "../app/game/residency";
import { TextByLists } from "./textByLists";
import { cellKey } from "../app/game/pressurePlates";
import {
  findSpawnPoints,
  presentItemIds,
  type SpawnPoint,
  withMigratedItemIds,
} from "../app/game/respawn";
import { type DeathCost, deathCostSchema, NOTHING_LOST } from "../app/game/deathCost";
import { INSERT_DEATH_SQL } from "./deaths";
import { type Equipment, emptyEquipment, restoredEquipment } from "../app/game/equipment";
import { DepotLedger, restoredDepots, withoutItemsBoundTo, type Depots } from "../app/game/depot";
import type { CastProgress, CastSlot } from "../app/game/casting";
import type { Progress } from "../app/game/progress";
import { destinationOf, parseCommand, type CommandReply } from "../app/game/commands";
import { resolveRespawn } from "../app/lib/interactions";
import { battlerIssues } from "../app/lib/battler";
import { minutesOfDayAt, wrapMinutes, type MinutesOfDay } from "../app/lib/clock";
import { weatherAt, type WeatherKind } from "../app/lib/weather";
import type { WeatherArea } from "../app/lib/weatherAreas";
import { masteriesFromXp, masteryXpBlockSchema, rating, type MasteryXp } from "../app/lib/mastery";
import {
  changedCellsOnLevel,
  chunkIndexOf,
  chunkKeyFor,
  type ChangedChunk,
  changedChunks,
  chunkifyMap,
  getStack,
  boardWithAway,
  mapFromChunks,
  presentInEither,
  shareCells,
  UNLOADED_CHUNK,
} from "../app/lib/mapData";
import { StackPool } from "../app/lib/stackPool";
import { startingWorldOf, type StartingWorld } from "./startingWorld";
import type { DataStore } from "../app/lib/dataStore";
import { tilesByIdFromList, type RemovedPlacement } from "../app/lib/validation";
import { type StatusDef, statusesById } from "../app/lib/status";
import { brainExpansionIssues, traitsById, type TraitCatalogue } from "../app/lib/traits";
import type { StatusInstance } from "../app/game/statuses";
import type {
  ChunkCells,
  Coord,
  Direction,
  FlatMapFile,
  MapFile,
  PlacedTile,
  TileDef,
} from "../app/lib/types";
import { parseCoordKey } from "../app/lib/types";
import { setSpawnTileAt } from "../app/game/affordances";
import { CHAT_MIN_INTERVAL_MS, sanitizeChatText } from "../app/net/chat";
import {
  CLOSE_REPLACED,
  CLOSE_WORLD_FULL,
  MAX_STEPS_AHEAD,
  parseClientMessage,
  type ClientMessage,
  type AppearancePatch,
  type CarriedLightsPatch,
  type OutfitPatch,
  type AfflictedPatch,
  type CellAffliction,
  type StatusIdsPatch,
  type PvpPatch,
  type AimPatch,
  type CastingPatch,
  type ExtractionPatch,
  type CellPatch,
  type HpPatch,
  type NamePatch,
  type MotionEvent,
  type ServerMessage,
} from "../app/net/protocol";

type TickPatch = Omit<Extract<ServerMessage, { type: "patch" }>, "type">;

type SharedPatch = Omit<TickPatch, "cells" | "names" | "appearances"> & { cells: ScopedCell[] };

const [GROUND_ONLY_HEAD, GROUND_ONLY_TAIL] = (() => {
  const empty: Extract<ServerMessage, { type: "patch" }> = {
    type: "patch",
    cells: [],
    events: [],
    hps: [],
    names: [],
    appearances: [],
    carriedLights: [],
    outfits: [],
    statusIds: [],
    pvp: [],
    extractions: [],
    castings: [],
    aims: [],
  };
  const [head, tail] = JSON.stringify(empty).split('"cells":[]');
  return [`${head}"cells":[`, `]${tail}`];
})();

/** `GROUND_ONLY_TAIL` left open for a `handover` id and the closing brace. */
const HANDOVER_TAIL_HEAD = `${GROUND_ONLY_TAIL.slice(0, -1)},"handover":`;

const NO_CHUNKS_TO_TAKE: readonly string[] = [];

/** Past this a handover with no answer is given up on, so a lost ack cannot stop a player's ground for good. */
const HANDOVER_ACK_TIMEOUT_MS = 3000;

function cellAfflictionKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`;
}

function parseCellAfflictionKey(key: string): { x: number; y: number; z: number } {
  const [x, y, z] = key.split(",").map(Number);
  return { x: x!, y: y!, z: z! };
}

function afflictionReading(entries: readonly CellAffliction[]): string {
  return entries
    .map((one) => `${one.tileId}:${one.defIds.join(",")}`)
    .sort()
    .join("|");
}

function afflictionsByCell(burning: readonly AfflictedPatch[]): Map<string, CellAffliction[]> {
  const out = new Map<string, CellAffliction[]>();
  for (const one of burning) {
    const key = cellAfflictionKey(one.x, one.y, one.z);
    let entries = out.get(key);
    if (!entries) out.set(key, (entries = []));
    entries.push({ tileId: one.tileId, defIds: one.defIds });
  }
  return out;
}

function wholePatch(patch: SharedPatch): TickPatch {
  return {
    ...patch,
    names: [],
    appearances: [],
    cells: patch.cells.map((scoped) => scoped.cell),
  };
}

function isEmptyPatch(
  patch: Omit<TickPatch, "cells" | "names" | "appearances"> & { cells: readonly unknown[] },
): boolean {
  return (
    patch.cells.length === 0 &&
    patch.events.length === 0 &&
    patch.hps.length === 0 &&
    patch.carriedLights.length === 0 &&
    patch.outfits.length === 0 &&
    patch.statusIds.length === 0 &&
    patch.pvp.length === 0 &&
    patch.extractions.length === 0 &&
    patch.castings.length === 0 &&
    patch.aims.length === 0
  );
}

function onlyBodiesMoved(before: PlacedTile[], after: PlacedTile[]): boolean {
  let i = 0;
  let j = 0;
  for (;;) {
    while (i < before.length && before[i]!.owner) i++;
    while (j < after.length && after[j]!.owner) j++;
    const endOfBefore = i >= before.length;
    const endOfAfter = j >= after.length;
    if (endOfBefore || endOfAfter) return endOfBefore && endOfAfter;
    if (before[i] !== after[j]) return false;
    i++;
    j++;
  }
}

function bodiesIn(before: PlacedTile[], after: PlacedTile[]): string[] {
  let out: string[] | null = null;
  for (const stack of [before, after]) {
    for (const placed of stack) {
      if (!placed.owner) continue;
      out ??= [];
      if (!out.includes(placed.owner)) out.push(placed.owner);
    }
  }
  return out ?? NO_BODIES;
}

const NO_BODIES: string[] = [];

const NO_CHUNKS: ReadonlySet<string> = new Set();
const NO_ACTORS: ReadonlySet<string> = new Set();
const NO_SOCKETS: ReadonlySet<GameSocket> = new Set();

const CHECKPOINT_KEY = "world";

const CHUNK_KEY_PREFIX = "chunk:";

const CHUNKS_STREAMED_PER_TICK = 2;

/** About 3 MB of the showcase island's rows, which average 11 kB each. */
const STARTING_ROWS_PER_FLUSH = 256;

function boardKey(levelKey: string, chunkKey: string): string {
  return `${CHUNK_KEY_PREFIX}${levelKey}:${chunkKey}`;
}

function parseBoardKey(key: string): { levelKey: string; chunkKey: string } | null {
  if (!key.startsWith(CHUNK_KEY_PREFIX)) return null;
  const rest = key.slice(CHUNK_KEY_PREFIX.length);
  const at = rest.indexOf(":");
  if (at < 0) return null;
  return { levelKey: rest.slice(0, at), chunkKey: rest.slice(at + 1) };
}

/**
 * Written with every board checkpoint, so a restart can read the chunks it
 * keeps and leave the rest of the board in the store.
 */
const RESIDENCY_KEY = "residency";

const RESPAWN_POINTS_KEY = "respawnPoints";

/**
 * A point's `itemIds` are the only part of it that changes after load, so they
 * are written under this prefix, one key per point, rather than rewriting
 * every point under `RESPAWN_POINTS_KEY`. Load folds them back in and the
 * next whole write clears them.
 */
const RESPAWN_ITEMS_KEY_PREFIX = "respawnItems:";

const RESPAWN_PENDING_KEY = "respawnPending";

const RESPAWN_RETRY_MS = 5_000;

/**
 * Two chunks past what a client is sent, so a chunk is back in memory before
 * anybody can see it, and a creature at the edge of the view still has room to
 * be chased into.
 */
const LOADED_REACH_CHUNKS = INTEREST_REACH_CHUNKS + 2;

const UNLOAD_IDLE_MS = 120_000;

const RESIDENCY_EVERY_MS = 10_000;

/**
 * A batch put back costs about 3ms on the showcase island and each chunk in it
 * about 1ms more, so a tick takes a few and a player crossing into new chunks
 * is not a stall. Fewer a tick would make a join far from the kept chunks wait
 * longer for its 121. The reach's two spare chunks are what this can lag by.
 */
const CHUNKS_LOADED_PER_TICK = 4;

/** About 10ms of unloading on the same board. */
const CHUNKS_UNLOADED_PER_PASS = 32;

function currentNames(actors: ActorSnapshot[]): NamePatch[] {
  const out: NamePatch[] = [];
  for (const actor of actors) {
    if (actor.name === null) continue;
    out.push({ actorId: actor.id, name: actor.name });
  }
  return out;
}

function currentAppearances(actors: ActorSnapshot[]): AppearancePatch[] {
  const out: AppearancePatch[] = [];
  for (const actor of actors) {
    if (actor.appearance === null) continue;
    out.push({ actorId: actor.id, appearance: actor.appearance });
  }
  return out;
}

function currentHps(actors: ActorSnapshot[]): HpPatch[] {
  const out: HpPatch[] = [];
  for (const actor of actors) {
    if (actor.hp === null || actor.maxHp === null) continue;
    out.push({
      actorId: actor.id,
      hp: actor.hp,
      maxHp: actor.maxHp,
      rating: actor.rating ?? 0,
    });
  }
  return out;
}

function currentCarriedLights(actors: ActorSnapshot[]): CarriedLightsPatch[] {
  const out: CarriedLightsPatch[] = [];
  for (const actor of actors) {
    if (actor.carriedLights.length === 0) continue;
    out.push({ actorId: actor.id, tileIds: actor.carriedLights });
  }
  return out;
}

function currentOutfits(actors: ActorSnapshot[]): OutfitPatch[] {
  const out: OutfitPatch[] = [];
  for (const actor of actors) {
    if (isBare(actor.outfit)) continue;
    out.push({ actorId: actor.id, outfit: actor.outfit });
  }
  return out;
}

function currentStatusIds(actors: ActorSnapshot[]): StatusIdsPatch[] {
  const out: StatusIdsPatch[] = [];
  for (const actor of actors) {
    if (actor.statuses.length === 0) continue;
    out.push({ actorId: actor.id, defIds: statusIdsOf(actor) });
  }
  return out;
}

function statusIdsOf(actor: ActorSnapshot): string[] {
  return actor.statuses.map((status) => status.defId).sort();
}

function currentPvp(actors: ActorSnapshot[]): PvpPatch[] {
  const out: PvpPatch[] = [];
  for (const actor of actors) {
    if (!actor.pvp) continue;
    out.push({ actorId: actor.id, on: true });
  }
  return out;
}

function currentExtractions(actors: ActorSnapshot[]): ExtractionPatch[] {
  const out: ExtractionPatch[] = [];
  for (const actor of actors) {
    if (!actor.extracting) continue;
    out.push({ actorId: actor.id, progress: progressOf(actor.extracting) });
  }
  return out;
}

function actorsInReach(
  session: GameSession,
  at: { x: number; y: number; z: number } | null,
  self: string,
): ActorSnapshot[] {
  if (!at) return session.actorSnapshotsWhere((id) => id === self);
  return session.actorSnapshotsWhere(
    (id, where) =>
      id === self || (withinBodyReach(at, where.x, where.y, where.z) && !session.hiddenOf(id)),
  );
}

function currentAims(actors: ActorSnapshot[]): AimPatch[] {
  const out: AimPatch[] = [];
  for (const actor of actors) {
    if (!actor.aiming) continue;
    out.push({ actorId: actor.id, targetId: actor.aiming });
  }
  return out;
}

function currentCastings(actors: ActorSnapshot[]): CastingPatch[] {
  const out: CastingPatch[] = [];
  for (const actor of actors) {
    if (!actor.casting) continue;
    out.push({ actorId: actor.id, progress: castProgressOf(actor.casting) });
  }
  return out;
}

function progressOf(
  running: NonNullable<ActorSnapshot["extracting"]>,
): NonNullable<ExtractionPatch["progress"]> {
  return {
    remainingMs: running.remainingMs,
    durationMs: running.durationMs,
  };
}

function castProgressOf(casting: CastProgress): CastProgress {
  return {
    remainingMs: casting.remainingMs,
    durationMs: casting.durationMs,
    slot: casting.slot,
    ...(casting.targetId ? { targetId: casting.targetId } : {}),
    ...(casting.area ? { area: casting.area } : {}),
  };
}

export const CHAT_LOG_MAX_ROWS = 5_000;

const MAX_QUEUED_STEPS = MAX_STEPS_AHEAD;

const MAX_QUEUED_INTENTS = MAX_QUEUED_STEPS * 2;

const POSITION_KEY_PREFIX = "pos:";

/**
 * Written by `FORGET_POSITIONS_SQL` in `server/db.ts`, which spells the key out
 * because a migration's text never changes. The reseed that finds it drops
 * every saved position and deletes it.
 */
export const FORGET_POSITIONS_KEY = "forgetPositions";

const EQUIPMENT_KEY_PREFIX = "equip:";

const TAGS_KEY_PREFIX = "tags:";

const MASTERIES_KEY_PREFIX = "mast:";

/**
 * Keyed by character. A death leaves it alone, so a reborn character comes
 * back at the respawn point it last marked.
 */
const SPAWN_KEY_PREFIX = "spawn:";

const STATUSES_KEY_PREFIX = "status:";

const HP_KEY_PREFIX = "hp:";

const PVP_KEY_PREFIX = "pvp:";

const HIDDEN_KEY_PREFIX = "hidden:";

const DIED_AWAY_KEY_PREFIX = "diedAway:";

/**
 * Keyed by character: the administrator commands a pull request's preview set
 * up for its reviewer, run as that character the next time it enters.
 */
const REVIEW_SETUP_KEY_PREFIX = "reviewSetup:";

/**
 * Keyed by account, not character. Never pruned and never cleared by a death:
 * a depot is the one thing a player keeps across lives.
 */
const DEPOT_KEY_PREFIX = "depot:";

export const MAX_REMEMBERED_ACTORS = 1_000;

export const MAX_ONLINE_PLAYERS = 250;

const ACTOR_FLUSH_INTERVAL_MS = 30_000;

const TICK_FAILURE_LOG_INTERVAL = 300;

const MAX_TICK_BACKLOG_MS = TICK_MS * 3;

const TICK_POLL_MS = 1;

type SavedPosition = ActorPosition & { savedAt: number };

type SavedEquipment = { equipment: Equipment; savedAt: number };

type SavedTags = { tags: string[]; savedAt: number };

type SavedSpawn = Coord & { savedAt: number };

type SavedMasteries = { masteries: MasteryXp; savedAt: number };

type SavedStatuses = { statuses: StatusInstance[]; savedAt: number };

type SavedHp = { hp: number | null; savedAt: number };

type SavedPvp = { on: boolean; savedAt: number };

type SavedHidden = { on: boolean; savedAt: number };

/**
 * What an administrator sees of one character: read from the running session
 * when the character is in it (`live`), and from its saved rows otherwise.
 * `hp` is null at full health, which is how both of them store it.
 */
export type CharacterSheet = {
  live: boolean;
  dead: boolean;
  position: ActorPosition | null;
  spawn: Coord | null;
  equipment: Equipment | null;
  masteryXp: MasteryXp;
  statuses: StatusInstance[];
  hp: number | null;
  tags: string[];
  pvp: boolean;
  hidden: boolean;
};

type SavedDiedAway = { cost: DeathCost; savedAt: number };
type SavedReviewSetup = { commands: string[]; savedAt: number };
type SavedDepots = { depots: Depots; savedAt: number };

const savedStatusSchema = v.object({
  defId: v.pipe(v.string(), v.minLength(1)),
  durationMs: v.pipe(v.number(), v.finite(), v.minValue(0)),
  remainingMs: v.pipe(v.number(), v.finite(), v.minValue(0)),
  sinceEffectMs: v.pipe(v.number(), v.finite(), v.minValue(0)),
});

const savedStatusesSchema = v.array(savedStatusSchema);

type Attachment = { actorId: string; admin: boolean; accountId: string };

type WrittenActor = {
  position: ActorPosition | null;
  equipment: Equipment | null;
  tags: readonly string[] | null;
  masteries: MasteryXp | null;
  pvp: boolean;
};

type StoredVitals = {
  hp: number | null;
  statuses: readonly StatusInstance[] | null;
};

function samePosition(a: ActorPosition, b: ActorPosition): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z && a.direction === b.direction;
}

type QueuedStep = {
  seq: number;
  to: Coord;
  preferDescend: boolean;
};

type BoardAction = Extract<
  ClientMessage,
  {
    type:
      | "interact"
      | "pickUp"
      | "equip"
      | "moveItem"
      | "splitPile"
      | "drop"
      | "consume"
      | "talk"
      | "craft";
  }
>;

/**
 * An `act` waits behind the steps queued before it and for the walk they start to
 * commit, because the client sends it from where its prediction has the body,
 * which is where those steps end.
 */
type QueuedIntent =
  | ({ kind: "step" } & QueuedStep)
  | { kind: "face"; direction: Direction }
  | { kind: "cast"; slot: CastSlot }
  | { kind: "act"; message: BoardAction };

type QueuedAction = Exclude<QueuedIntent, { kind: "step" }>;

function applyBoardAction(session: GameSession, actorId: string, message: BoardAction) {
  if (message.type === "pickUp") session.pickUp(message.ref, actorId);
  else if (message.type === "equip") session.equip(message.ref, actorId);
  else if (message.type === "moveItem") {
    session.moveItem(message.from, message.to, message.count, actorId);
  } else if (message.type === "splitPile") session.splitPile(message.slot, message.count, actorId);
  else if (message.type === "consume") session.consume(message.from, actorId);
  else if (message.type === "talk") session.talk(message.action, actorId);
  else if (message.type === "craft") session.craft(message.ref, message.recipe, actorId);
  else if (message.type === "drop") {
    session.drop(message.from, message.to, message.count, actorId);
  } else session.interact(message.ref, actorId);
}

type Checkpoint = {
  map?: FlatMapFile;
  spawn: { x: number; y: number; z: number; stackIndex: number };
  seed?: number;
  dead?: string[];
};

/**
 * Compared by identity: motion state is mutated in place as it advances, so the
 * same object on two ticks is the same motion and a new object is a new one.
 */
type SentMotion = {
  walk: unknown;
  fall: unknown;
  slide: unknown;
  strike: unknown;
};

type Point = { x: number; y: number; z: number };

function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

type CellBody = { id: string; now: Point | null; was: Point | null };

type Reach = {
  entered: number[] | null;
  departed: string[] | null;
  held: ReadonlySet<string>;
  before: ReadonlySet<string>;
};

type CutMemo = {
  cut: number;
  at: Point | null;
  chunks: ReadonlySet<string>;
  known: ReadonlySet<string>;
};

class Fragments<T> {
  private readonly text: Array<string | undefined>;

  constructor(
    private readonly items: readonly T[],
    private readonly make?: (i: number) => T,
  ) {
    this.text = new Array(items.length);
  }

  at(i: number): string {
    return (this.text[i] ??= JSON.stringify(this.make ? this.make(i) : this.items[i]));
  }
}

type Columns = { x: Int32Array; y: Int32Array; z: Int32Array; has: Uint8Array };

function columns(length: number): Columns {
  return {
    x: new Int32Array(length),
    y: new Int32Array(length),
    z: new Int32Array(length),
    has: new Uint8Array(length),
  };
}

function setColumn(into: Columns, i: number, at: Point | null) {
  if (at === null) return;
  into.x[i] = at.x;
  into.y[i] = at.y;
  into.z[i] = at.z;
  into.has[i] = 1;
}

function mayHold(
  now: Columns,
  was: Columns,
  i: number,
  at: Point | null,
  lastAt: Point | null | undefined,
): boolean {
  if (
    at !== null &&
    now.has[i] === 1 &&
    withinBodyReachOf(at.x, at.y, at.z, now.x[i]!, now.y[i]!, now.z[i]!)
  ) {
    return true;
  }
  if (lastAt === undefined) return true;
  return (
    lastAt !== null &&
    was.has[i] === 1 &&
    withinBodyReachOf(lastAt.x, lastAt.y, lastAt.z, was.x[i]!, was.y[i]!, was.z[i]!)
  );
}

function holdsBody(
  frame: TickFrame,
  id: string,
  index: number,
  actorId: string,
  at: Point | null,
  held: ReadonlySet<string>,
): boolean {
  if (id === actorId) return held.has(id);
  if (index < 0 || at === null) return false;
  const { bodies } = frame;
  return (
    withinBodyReachOf(at.x, at.y, at.z, bodies.x[index]!, bodies.y[index]!, bodies.z[index]!) &&
    held.has(id)
  );
}

function concealedFrom(frame: TickFrame, j: number, viewer: string): boolean {
  const { onlyTo, notTo } = frame.events;
  const only = onlyTo[j];
  return (only !== null && only !== viewer) || notTo[j] === viewer;
}

const CELL_TERRAIN = 0;
const CELL_ONE_BODY = 1;
const CELL_BODIES = 2;

const FOR_PLACE = 1;
const FOR_BODY = 2;

type TickFrame = {
  actors: ActorSnapshot[];
  patch: SharedPatch;
  chunkOf: string[];
  indexOf: Map<string, number>;
  grid: BodyGrid;
  bodies: Columns;
  hidden: Uint8Array;
  changed: { ids: string[]; index: Int32Array; was: Columns };
  cells: {
    kind: Uint8Array;
    at: Columns;
    cx: Int32Array;
    cy: Int32Array;
    bodiesHere: Uint8Array;
    anyBody: Uint8Array;
    owner: Array<string | null>;
    now: Columns;
    was: Columns;
    bodies: Array<CellBody[] | null>;
  };
  events: {
    kind: Uint8Array;
    cx: Int32Array;
    cy: Int32Array;
    chunk: Array<string | null>;
    actorId: Array<string | null>;
    actor: Int32Array;
    onlyTo: Array<string | null>;
    notTo: Array<string | null>;
  };
  concealing: boolean;
  entryActor: Record<EntryList, Int32Array>;
  near: {
    cells: NearIndex;
    everywhereCells: Int32Array;
    events: NearIndex;
    everywhereEvents: Int32Array;
    changed: NearIndex;
    cellStamp: Int32Array;
    eventStamp: Int32Array;
    changedStamp: Int32Array;
    mark: number;
  };
  json: {
    cells: Fragments<CellPatch>;
    bare: Fragments<CellPatch>;
    events: Fragments<MotionEvent>;
  } & { [L in EntryList]: Fragments<SharedPatch[L][number]> };
  payloads: TextByLists;
};

const ENTRY_LISTS = [
  "hps",
  "carriedLights",
  "outfits",
  "statusIds",
  "pvp",
  "extractions",
  "castings",
  "aims",
] as const satisfies ReadonlyArray<keyof SharedPatch>;

type EntryList = (typeof ENTRY_LISTS)[number];

type Cut = {
  cells: Array<number | CellPatch>;
  events: Array<number | MotionEvent>;
  names: NamePatch[];
  appearances: AppearancePatch[];
} & { [L in EntryList]: Array<number | SharedPatch[L][number]> };

function listJson<T>(parts: ReadonlyArray<number | T>, shared: Fragments<T>): string {
  if (parts.length === 0) return "[]";
  let out = "[";
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k]!;
    if (k > 0) out += ",";
    out += typeof part === "number" ? shared.at(part) : JSON.stringify(part);
  }
  return `${out}]`;
}

function cellsJson(
  parts: ReadonlyArray<number | CellPatch>,
  cells: Fragments<CellPatch>,
  bare: Fragments<CellPatch>,
): string {
  if (parts.length === 0) return "[]";
  let out = "[";
  for (let k = 0; k < parts.length; k++) {
    const part = parts[k]!;
    if (k > 0) out += ",";
    if (typeof part !== "number") out += JSON.stringify(part);
    else out += part >= 0 ? cells.at(part) : bare.at(-part - 1);
  }
  return `${out}]`;
}

function serializeCut(cut: Cut, frame: TickFrame): string {
  const { json } = frame;
  return (
    `{"type":"patch","cells":${cellsJson(cut.cells, json.cells, json.bare)}` +
    `,"events":${listJson(cut.events, json.events)}` +
    `,"hps":${listJson(cut.hps, json.hps)}` +
    `,"names":${JSON.stringify(cut.names)}` +
    `,"appearances":${JSON.stringify(cut.appearances)}` +
    `,"carriedLights":${listJson(cut.carriedLights, json.carriedLights)}` +
    `,"outfits":${listJson(cut.outfits, json.outfits)}` +
    `,"statusIds":${listJson(cut.statusIds, json.statusIds)}` +
    `,"pvp":${listJson(cut.pvp, json.pvp)}` +
    `,"extractions":${listJson(cut.extractions, json.extractions)}` +
    `,"castings":${listJson(cut.castings, json.castings)}` +
    `,"aims":${listJson(cut.aims, json.aims)}}`
  );
}

/** The cut's lists, in a fixed order, when every entry is an index into the frame and nothing else is in it. */
function indexLists(cut: Cut): number[][] | null {
  if (cut.names.length > 0 || cut.appearances.length > 0) return null;
  const lists = [cut.cells, cut.events, ...ENTRY_LISTS.map((list) => cut[list])];
  for (const list of lists) {
    for (let k = 0; k < list.length; k++) if (typeof list[k] !== "number") return null;
  }
  return lists as number[][];
}

function cutPayload(cut: Cut, frame: TickFrame): string {
  const lists = indexLists(cut);
  if (lists === null) return serializeCut(cut, frame);
  return frame.payloads.textFor(lists, () => serializeCut(cut, frame));
}

function emptyCut(): Cut {
  return {
    cells: [],
    events: [],
    names: [],
    appearances: [],
    hps: [],
    carriedLights: [],
    outfits: [],
    statusIds: [],
    pvp: [],
    extractions: [],
    castings: [],
    aims: [],
  };
}

function isEmptyCut(cut: Cut): boolean {
  return (
    cut.cells.length === 0 &&
    cut.events.length === 0 &&
    ENTRY_LISTS.every((list) => cut[list].length === 0)
  );
}

function isUnloadedChunk(map: MapFile, chk: string): boolean {
  for (const zk in map.levels) if (map.levels[zk]![chk] === UNLOADED_CHUNK) return true;
  return false;
}

function sameChunkIn(a: MapFile, b: MapFile, chk: string): boolean {
  for (const zk of new Set([...Object.keys(a.levels), ...Object.keys(b.levels)])) {
    if (a.levels[zk]?.[chk] !== b.levels[zk]?.[chk]) return false;
  }
  return true;
}

export class GameServer {
  constructor(
    protected readonly ctx: WorldContext,
    protected readonly env: {
      dataStore: DataStore;
      nameOf?: (actorId: string) => Promise<string | null>;
      appearanceOf?: (actorId: string) => Promise<HumanAppearance | null>;
      maxOnlinePlayers?: number;
      manualTicks?: { startAtMs: number };
      seed?: number;
      /** The weather the world has when no command has set one; `weatherAt` decides when absent. */
      weather?: WeatherKind;
      residency?: { reachChunks?: number; idleMs?: number };
    },
  ) {}

  private session: GameSession | null = null;
  private readonly depots = new DepotLedger();
  private readonly accountOf = new Map<string, string>();
  private clockOffsetMinutes = 0;
  private weatherSetByHand: WeatherKind | null = null;
  private weatherSent: WeatherKind | null = null;
  private weatherAreas: WeatherArea[] = [];
  private tiles: TileDef[] = [];
  private statusDefs: Record<string, StatusDef> = {};
  private traits: TraitCatalogue = {};
  private broadcastMap: MapFile | null = null;
  private sentMotion = new Map<string, SentMotion>();
  private readonly announcedActors = new Map<string, Set<string>>();
  private readonly bodiesAtLastCut = new Map<string, Point & { cut: number; hidden: boolean }>();
  private cutCount = 0;
  private readonly lastCut = new Map<string, CutMemo>();
  private readonly subscriptionsToCheck = new Set<string>();
  private readonly handoversInFlight = new Map<string, { handover: number; sentAtMs: number }>();
  private nextHandover = 0;
  private readonly socketsByActor = new Map<string, Set<GameSocket>>();
  private readonly adminSockets = new Set<GameSocket>();
  private seatedSockets: ReadonlyArray<readonly [GameSocket, string]> | null = null;
  private joining: Promise<void> = Promise.resolve();
  private sentHp = new Map<string, { hp: number; maxHp: number; rating: number }>();
  private sentCarriedLights = new Map<string, string>();
  private sentOutfits = new Map<string, string>();
  private sentStatusIds = new Map<string, { defIds: string[]; key: string }>();
  private sentPvp = new Map<string, boolean>();
  private sentAims = new Map<string, string | null>();
  /**
   * These three are compared by identity: the runtime mutates one object in
   * place for a whole pull, wait or cast and replaces it only when one starts
   * or ends, so comparing the numbers would report a change every tick.
   */
  private sentExtractions = new Map<string, ActorSnapshot["extracting"]>();
  private sentNextBlow = new Map<string, Progress | null>();
  private sentCastings = new Map<string, ActorSnapshot["casting"]>();
  private sentAfflicted = new Map<string, string>();
  private burning = new Map<string, CellAffliction[]>();
  private events: MotionEvent[] = [];
  private commandReplies: Array<{ ws: GameSocket; requestId: number; reply: CommandReply }> = [];
  private readonly queuedIntents = new Map<string, QueuedIntent[]>();
  private readonly stepChains = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private tickDueAt = 0;
  private asleepAtMs: number | null = null;
  private decayWake: ReturnType<typeof setTimeout> | null = null;
  private consecutiveTickFailures = 0;
  private ticksStepped = 0;
  private loading: Promise<void> | null = null;
  private lastSaidAt = new Map<string, number>();
  private actorsSavedAt = 0;
  private checkpointedMap: MapFile | null = null;
  /** When each chunk was last near a player or otherwise kept. */
  private readonly chunkWantedAt = new Map<string, number>();
  private readonly chunksLoading = new Map<string, Promise<void>>();
  /** Chunks read from the store and waiting for a tick to put them on the board. */
  private readonly chunksRead = new Map<string, Map<string, ChunkCells>>();
  private wakefulChunks = "";
  private residencyAt = 0;
  /** A separate pool from the one a first start parses with, which holds every line of the map file. */
  private readonly reloadPool = new StackPool();
  /** Due respawns whose cell is in a chunk out of memory; they run when it is back. */
  private readonly respawnsAwaitingLoad = new Set<string>();
  /** Joins waiting for ticks to put their chunks on the board. */
  private chunkWaiters: { keys: string[]; done: () => void }[] = [];
  private writtenActors = new Map<string, WrittenActor>();
  /**
   * What storage holds for each seated player's `hp:` and `statuses:`,
   * seeded at seating. Unlike `writtenActors` it survives a forced save, which
   * would otherwise compare a healed body against "no record" and leave the
   * stored wound to come back on the next seat.
   */
  private storedVitals = new Map<string, StoredVitals>();
  private chatLogReady = false;
  private dead = new Set<string>();
  private pendingDeathWrites = new Map<string, { death: Death; told: boolean }>();
  private silenced = new Set<string>();
  private justDied: Death[] = [];
  private readonly subscribed = new Map<string, Set<string>>();
  private readonly spawns = new Map<string, Coord>();
  private readonly subscriptionCentre = new WeakMap<Set<string>, string>();
  private readonly lingering = new Map<string, number>();
  private static readonly MAX_LINGER_MS = 15 * 60_000;
  private respawnPoints = new Map<string, SpawnPoint>();
  private respawnPointsByCell = new Map<string, SpawnPoint[]>();
  private readonly respawnItemKeys = new Set<string>();
  private respawnPending = new Map<string, number>();
  /**
   * The pending respawns whose deadline is the start of their hours rather than
   * their drawn delay, so a `/time` that moves the clock can bring them forward.
   */
  private waitingForHours = new Set<string>();

  private store(): DataStore {
    return this.env.dataStore;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.session) return;
    this.loading ??= this.load();
    try {
      await this.loading;
    } finally {
      this.loading = null;
    }
  }

  private async load() {
    const store = this.store();
    this.tiles = await store.readTiles();
    GameServer.warnUnloadableBattlers(this.tiles);
    this.statusDefs = statusesById(await store.readStatuses());
    this.traits = traitsById(await store.readTraits());
    GameServer.warnUnloadableBrains(this.tiles, this.traits);
    this.weatherAreas = await store.readWeatherAreas();

    const pool = new StackPool();
    const checkpoint = await this.ctx.storage.get<Checkpoint>(CHECKPOINT_KEY);
    const residency =
      checkpoint && !checkpoint.map
        ? await this.ctx.storage.get<ResidencyIndex>(RESIDENCY_KEY)
        : undefined;
    const board = checkpoint
      ? residency
        ? await this.keptBoard(residency, pool)
        : await this.checkpointedBoard(checkpoint, pool)
      : null;
    const first = board
      ? null
      : startingWorldOf(await store.readMap(pool), this.tiles, this.traits);
    const start = first
      ? { map: await this.writeStartingRows(first), ...first, seed: this.env.seed }
      : { map: board!, spawnAt: checkpoint!.spawn, residency, seed: checkpoint!.seed };
    this.session = new GameSession(start.map, this.tiles, {
      actorIds: [],
      spawnAt: start.spawnAt,
      residency: start.residency,
      seed: start.seed,
      statuses: this.statusDefs,
      traits: this.traits,
      clock: () => this.minutesOfDay(),
      depots: this.depots,
    });
    this.session.rateCreatures();
    this.dead = new Set(board ? (checkpoint!.dead ?? []) : []);
    this.broadcastMap = this.session.getMap();
    /**
     * Not `this.session.getMap()`: constructing the session changes the board it
     * was given (adopting bodies, settling plates), so the first flush has to
     * write every chunk it holds.
     */
    this.checkpointedMap = null;
    await this.restoreActors();
    await this.pruneRemembered();
    await this.loadRespawnState(board != null, first?.points);
  }

  /**
   * Writes every chunk row of a board nobody has played, with its index, and
   * returns the board a session starts with: the kept chunks, and
   * `UNLOADED_CHUNK` for every other. The store is flushed every
   * `STARTING_ROWS_PER_FLUSH` rows, so the rows are never all held at once.
   */
  private async writeStartingRows(start: StartingWorld): Promise<MapFile> {
    const kept = new Set(start.residency.kept);
    const keptRows: ChangedChunk[] = [];
    const away = new Set<string>();
    const levelKeys = new Set<string>();
    let entries: Record<string, unknown> = {};
    let pending = 0;
    for await (const row of start.rows()) {
      levelKeys.add(row.levelKey);
      entries[boardKey(row.levelKey, row.chunkKey)] = row.cells;
      if (kept.has(row.chunkKey)) {
        keptRows.push({ ...row, cells: shareCells(row.cells, this.reloadPool, true) });
      } else {
        away.add(row.chunkKey);
      }
      if (++pending < STARTING_ROWS_PER_FLUSH) continue;
      await this.ctx.storage.put(entries, { allowUnconfirmed: true });
      await this.ctx.storage.flush();
      entries = {};
      pending = 0;
    }
    entries[RESIDENCY_KEY] = start.residency;
    await this.ctx.storage.put(entries, { allowUnconfirmed: true });
    const { levels } = mapFromChunks(keptRows);
    for (const zk of levelKeys) levels[zk] ??= {};
    return boardWithAway(levels, away);
  }

  /**
   * The stored board with only the chunks `index` keeps read in; every other
   * stored chunk is `UNLOADED_CHUNK` on every level, read when somebody comes near.
   */
  private async keptBoard(index: ResidencyIndex, pool: StackPool): Promise<MapFile | null> {
    const kept = new Set(index.kept);
    const keys = await this.ctx.storage.listKeys(CHUNK_KEY_PREFIX);
    const away = new Set<string>();
    const levelKeys = new Set<string>();
    const reads: Promise<ChangedChunk | null>[] = [];
    for (const key of keys) {
      const parsed = parseBoardKey(key);
      if (!parsed) continue;
      levelKeys.add(parsed.levelKey);
      if (!kept.has(parsed.chunkKey)) {
        away.add(parsed.chunkKey);
        continue;
      }
      reads.push(
        this.ctx.storage
          .get<ChunkCells>(key)
          .then((cells) => (cells ? { ...parsed, cells: shareCells(cells, pool) } : null)),
      );
    }
    if (levelKeys.size === 0) return null;
    const { levels } = mapFromChunks((await Promise.all(reads)).filter((chunk) => chunk !== null));
    for (const zk of levelKeys) levels[zk] ??= {};
    return boardWithAway(levels, away);
  }

  private async checkpointedBoard(
    checkpoint: Checkpoint,
    pool: StackPool,
  ): Promise<MapFile | null> {
    if (checkpoint.map) return chunkifyMap(checkpoint.map);

    const stored = await this.ctx.storage.list<ChunkCells>({
      prefix: CHUNK_KEY_PREFIX,
      revive: (cells) => shareCells(cells as ChunkCells, pool),
    });
    const chunks = [];
    for (const [key, cells] of stored) {
      const parsed = parseBoardKey(key);
      if (parsed) chunks.push({ ...parsed, cells });
    }
    if (chunks.length === 0) return null;
    return mapFromChunks(chunks);
  }

  private async loadRespawnState(resumed: boolean, found?: SpawnPoint[]) {
    const session = this.session;
    if (!session) return;
    const tilesById = tilesByIdFromList(this.tiles);

    const stored = resumed ? await this.storedRespawnPoints() : undefined;
    const points = (stored ?? found ?? findSpawnPoints(session.getMap(), tilesById))
      .filter((point) => {
        const def = tilesById[point.placed.tileId];
        return def != null && resolveRespawn(def) != null;
      })
      .map((point) => withMigratedItemIds(session.getMap(), point));
    this.setRespawnPoints(points);
    for (const point of this.respawnPoints.values()) {
      this.forgetDepartedItems(point);
    }
    this.persistRespawnPoints();

    const pending = await this.ctx.storage.get<Record<string, number>>(RESPAWN_PENDING_KEY);
    this.respawnPending = new Map(
      Object.entries(pending ?? {}).filter(([key]) => this.respawnPoints.has(key)),
    );

    const nowMs = this.now();
    for (const point of this.respawnPoints.values()) {
      if (this.respawnPending.has(point.key)) continue;
      if (!point.ownerId && session.isUnloaded(point.cell)) continue;
      if (session.isSpawnFilled(point)) continue;
      this.respawnPending.set(point.key, nowMs + session.respawnDelayMs(point.respawn));
    }
    this.persistRespawnPending();
    this.scheduleRespawnAlarm();
  }

  private setRespawnPoints(points: SpawnPoint[]) {
    this.session?.setResidentHomes(points);
    this.respawnPoints = new Map(points.map((point) => [point.key, point]));
    this.respawnPointsByCell = new Map();
    for (const point of points) {
      if (point.ownerId) continue;
      const key = cellKey(point.cell);
      const list = this.respawnPointsByCell.get(key) ?? [];
      list.push(point);
      this.respawnPointsByCell.set(key, list);
    }
  }

  private static warnUnloadableBattlers(tiles: readonly TileDef[]) {
    for (const def of tiles) {
      const issues = battlerIssues(def);
      if (issues.length === 0) continue;
      console.warn(
        `stapes: tile "${def.id}" is kind battler but its block does not parse, so it has no hit points or spells:\n  ${issues.join("\n  ")}`,
      );
    }
  }

  private static warnUnloadableBrains(tiles: readonly TileDef[], traits: TraitCatalogue) {
    for (const issue of brainExpansionIssues(tiles, traits)) {
      console.warn(
        `stapes: a brain does not expand, so its creature stands still: ${issue.message}`,
      );
    }
  }

  private static reportWriteFailure(what: string) {
    return (error: unknown) => {
      console.error(`stapes: ${what} failed`, error);
    };
  }

  private async storedRespawnPoints(): Promise<SpawnPoint[] | undefined> {
    const points = await this.ctx.storage.get<SpawnPoint[]>(RESPAWN_POINTS_KEY);
    const items = await this.ctx.storage.list<string[]>({ prefix: RESPAWN_ITEMS_KEY_PREFIX });
    for (const key of items.keys()) this.respawnItemKeys.add(key);
    if (!points) return undefined;
    return points.map((point) => {
      const itemIds = items.get(RESPAWN_ITEMS_KEY_PREFIX + point.key);
      return itemIds ? { ...point, itemIds } : point;
    });
  }

  private persistRespawnPoints() {
    this.ctx.storage
      .put(RESPAWN_POINTS_KEY, [...this.respawnPoints.values()], {
        allowUnconfirmed: true,
      })
      .catch(GameServer.reportWriteFailure("respawn points write"));
    if (this.respawnItemKeys.size === 0) return;
    this.ctx.storage
      .delete([...this.respawnItemKeys])
      .catch(GameServer.reportWriteFailure("respawn items clear"));
    this.respawnItemKeys.clear();
  }

  private persistRespawnItems(point: SpawnPoint) {
    const key = RESPAWN_ITEMS_KEY_PREFIX + point.key;
    this.respawnItemKeys.add(key);
    this.ctx.storage
      .put(key, point.itemIds ?? [], { allowUnconfirmed: true })
      .catch(GameServer.reportWriteFailure("respawn items write"));
  }

  private persistRespawnPending() {
    this.ctx.storage
      .put(RESPAWN_PENDING_KEY, Object.fromEntries(this.respawnPending), {
        allowUnconfirmed: true,
      })
      .catch(GameServer.reportWriteFailure("respawn deadlines write"));
  }

  private scheduleRespawnAlarm() {
    if (this.env.manualTicks) return;
    const due: number[] = [];
    for (const [key, atMs] of this.respawnPending) {
      if (!this.respawnsAwaitingLoad.has(key)) due.push(atMs);
    }
    if (due.length === 0) {
      this.ctx.storage.deleteAlarm().catch(GameServer.reportWriteFailure("respawn alarm clear"));
      return;
    }
    this.ctx.storage
      .setAlarm(Math.min(...due))
      .catch(GameServer.reportWriteFailure("respawn alarm set"));
  }

  private armRespawn(point: SpawnPoint, nowMs: number) {
    const session = this.session;
    if (!session || this.respawnPending.has(point.key)) return;
    this.respawnPending.set(point.key, nowMs + session.respawnDelayMs(point.respawn));
    this.persistRespawnPending();
    this.scheduleRespawnAlarm();
  }

  private processDueRespawns(nowMs: number) {
    const session = this.session;
    if (!session || this.respawnPending.size === 0) return;

    let dirty = false;
    for (const [key, dueAtMs] of this.respawnPending) {
      if (dueAtMs > nowMs || this.respawnsAwaitingLoad.has(key)) continue;
      dirty = true;
      const point = this.respawnPoints.get(key);
      if (!point) {
        this.respawnPending.delete(key);
        continue;
      }
      const outsideHoursMs = session.respawnHoursWaitMs(point);
      if (outsideHoursMs > 0) {
        this.respawnPending.set(key, nowMs + outsideHoursMs);
        this.waitingForHours.add(key);
        continue;
      }
      this.waitingForHours.delete(key);
      if (session.isUnloaded(point.cell)) {
        this.respawnsAwaitingLoad.add(key);
        continue;
      }
      const outcome = session.respawnAt(point);
      if (outcome.kind === "blocked") {
        this.respawnPending.set(key, nowMs + RESPAWN_RETRY_MS);
        continue;
      }
      this.respawnPending.delete(key);
      this.dead.delete(key);
      if (this.adoptSpawnedItem(point, outcome.itemId)) this.persistRespawnItems(point);
    }
    this.collectTransitionEvents(session);
    if (dirty) {
      this.persistRespawnPending();
      this.scheduleRespawnAlarm();
    }
  }

  private adoptSpawnedItem(point: SpawnPoint, itemId: string | undefined) {
    const map = this.session?.getMap();
    if (!itemId || !map) return false;
    point.itemIds = [...presentItemIds(map, point), itemId];
    return true;
  }

  private sweepRespawnCells(cells: ScopedCell[]) {
    const session = this.session;
    if (!session || this.respawnPointsByCell.size === 0) return;
    const nowMs = this.now();
    for (const { cell } of cells) {
      const points = this.respawnPointsByCell.get(cellKey(cell));
      if (!points) continue;
      for (const point of points) {
        if (this.forgetDepartedItems(point)) this.persistRespawnItems(point);
        if (this.respawnPending.has(point.key)) continue;
        if (session.isSpawnFilled(point)) continue;
        this.armRespawn(point, nowMs);
      }
    }
  }

  private forgetDepartedItems(point: SpawnPoint): boolean {
    const map = this.session?.getMap();
    if (!map || !point.itemIds || this.session!.isUnloaded(point.cell)) return false;
    const present = presentItemIds(map, point);
    /** `present` is a subset of `itemIds`, so equal lengths mean equal sets. */
    if (present.length === point.itemIds.length) return false;
    point.itemIds = present;
    return true;
  }

  async alarm() {
    await this.ensureLoaded();
    this.processDueRespawns(this.now());
    this.wake();
  }

  private async restoreActors() {
    const live: string[] = [];
    for (const [, actorId] of this.seated()) live.push(actorId);
    this.session?.reapAbsentActors(live);
    for (const id of live) {
      if (this.dead.has(id)) {
        this.silenced.add(id);
        continue;
      }
      await this.seatActor(id);
    }
  }

  private async restoredActor(actorId: string) {
    const [at, carrying, tagged, earned, statuses, hp, pvp, hidden] = await Promise.all([
      this.lastPositionOf(actorId),
      this.lastEquipmentOf(actorId),
      this.lastTagsOf(actorId),
      this.lastMasteriesOf(actorId),
      this.lastStatusesOf(actorId),
      this.lastHpOf(actorId),
      this.lastPvpOf(actorId),
      this.lastHiddenOf(actorId),
    ]);
    return { at, carrying, tagged, earned, statuses, hp, pvp, hidden };
  }

  private async deleteCheckpointedBoard() {
    const keys = await this.ctx.storage.listKeys(CHUNK_KEY_PREFIX);
    await this.ctx.storage.delete([...keys, RESIDENCY_KEY]);
  }

  private positionKey(actorId: string): string {
    return `${POSITION_KEY_PREFIX}${actorId}`;
  }

  private spawnKey(actorId: string): string {
    return `${SPAWN_KEY_PREFIX}${actorId}`;
  }

  /**
   * A mark counts only while a `setSpawn` tile still stands on its cell: the
   * editor can take the point away and `replaceWorld` can swap the whole map,
   * and either leaves the row naming a cell that is no longer a respawn point.
   * Such a row is deleted, and the character comes back at the world's spawn.
   */
  private async spawnMarkOf(actorId: string): Promise<Coord | null> {
    const known = this.spawns.get(actorId);
    const mark = known ?? (await this.storedSpawnOf(actorId));
    if (!mark) return null;
    await this.loadChunks([chunkKeyFor(mark.x, mark.y)], { now: true });
    if (setSpawnTileAt(this.session!.getMap(), tilesByIdFromList(this.tiles), mark)) {
      this.spawns.set(actorId, mark);
      return mark;
    }
    this.spawns.delete(actorId);
    this.ctx.storage
      .delete(this.spawnKey(actorId))
      .catch(GameServer.reportWriteFailure("spawn clear"));
    return null;
  }

  private async storedSpawnOf(actorId: string): Promise<Coord | null> {
    const saved = await this.ctx.storage.get<SavedSpawn>(this.spawnKey(actorId));
    return saved ? { x: saved.x, y: saved.y, z: saved.z } : null;
  }

  private flushSpawnMarks() {
    const session = this.session;
    if (!session) return;

    for (const { actorId, at } of session.drainSpawnMarks()) {
      const mark = { x: at.x, y: at.y, z: at.z };
      this.spawns.set(actorId, mark);
      this.ctx.storage
        .put(this.spawnKey(actorId), { ...mark, savedAt: this.now() })
        .catch(GameServer.reportWriteFailure("spawn write"));
      this.sendTo(actorId, { type: "spawnPoint", at: { ...mark } });
    }
  }

  private depotKey(accountId: string): string {
    return `${DEPOT_KEY_PREFIX}${accountId}`;
  }

  private equipmentKey(actorId: string): string {
    return `${EQUIPMENT_KEY_PREFIX}${actorId}`;
  }

  private tagsKey(actorId: string): string {
    return `${TAGS_KEY_PREFIX}${actorId}`;
  }

  private statusesKey(actorId: string): string {
    return `${STATUSES_KEY_PREFIX}${actorId}`;
  }

  private hpKey(actorId: string): string {
    return `${HP_KEY_PREFIX}${actorId}`;
  }

  private pvpKey(actorId: string): string {
    return `${PVP_KEY_PREFIX}${actorId}`;
  }

  private async lastPvpOf(actorId: string): Promise<boolean | undefined> {
    const saved = await this.ctx.storage.get<SavedPvp>(this.pvpKey(actorId));
    return saved?.on;
  }

  /**
   * Written whatever `writtenActors` holds, because a player seated from storage
   * has no entry there and `saveActors` would compare "off" against its default
   * of off and leave a stored "on" in place.
   */
  private savePvp(actorId: string, on: boolean) {
    const written = this.writtenActors.get(actorId);
    if (written) written.pvp = on;
    this.ctx.storage
      .put(this.pvpKey(actorId), { on, savedAt: this.now() } satisfies SavedPvp, {
        allowUnconfirmed: true,
      })
      .catch(GameServer.reportWriteFailure("pvp write"));
  }

  private hiddenKey(actorId: string): string {
    return `${HIDDEN_KEY_PREFIX}${actorId}`;
  }

  private async lastHiddenOf(actorId: string): Promise<boolean> {
    if (!this.seatedAsAdmin(actorId)) return false;
    const saved = await this.ctx.storage.get<SavedHidden>(this.hiddenKey(actorId));
    return saved?.on === true;
  }

  private seatedAsAdmin(actorId: string): boolean {
    for (const ws of this.socketsOf(actorId)) {
      if ((ws.deserializeAttachment() as Attachment | null)?.admin) return true;
    }
    return false;
  }

  private setHidden(actorId: string, enabled: boolean) {
    const session = this.session!;
    if (session.hiddenOf(actorId) !== enabled && session.setHidden(enabled, actorId)) {
      this.noteHiddenChanged(actorId);
    }
    this.sendToEverySocketOf(actorId, { type: "hidden", on: session.hiddenOf(actorId) });
  }

  /** What the menu's switch and `/invisible` both do once the session has hidden or shown a body. */
  private noteHiddenChanged(actorId: string) {
    const on = this.session!.hiddenOf(actorId);
    this.ctx.storage
      .put(this.hiddenKey(actorId), { on, savedAt: this.now() } satisfies SavedHidden)
      .catch(GameServer.reportWriteFailure("hidden write"));
    this.events.push({ kind: on ? "left" : "joined", actorId });
    this.tellAdminsPlayerCount({});
    this.wake();
  }

  private diedAwayKey(actorId: string): string {
    return `${DIED_AWAY_KEY_PREFIX}${actorId}`;
  }

  /**
   * Cleared as it is read rather than once the client has shown it: a tab that
   * closes before drawing the screen loses the notice, where clearing later
   * would show the same death again on every join until one got through.
   */
  private async takeDiedAway(actorId: string): Promise<DeathCost | undefined> {
    const key = this.diedAwayKey(actorId);
    const saved = await this.ctx.storage.get<SavedDiedAway>(key);
    if (!saved) return undefined;
    this.ctx.storage.delete(key).catch(GameServer.reportWriteFailure("died-away clear"));
    const parsed = v.safeParse(deathCostSchema, saved.cost);
    return parsed.success ? parsed.output : undefined;
  }

  private masteriesKey(actorId: string): string {
    return `${MASTERIES_KEY_PREFIX}${actorId}`;
  }

  private async lastMasteriesOf(actorId: string): Promise<MasteryXp | undefined> {
    const saved = await this.ctx.storage.get<SavedMasteries>(this.masteriesKey(actorId));
    if (!saved?.masteries) return undefined;
    const parsed = v.safeParse(masteryXpBlockSchema, saved.masteries);
    return parsed.success ? parsed.output : undefined;
  }

  /**
   * The saved masteries of everyone the world remembers, overlaid with the live
   * ones of everyone seated, whose newest experience is not written until the
   * next actor flush.
   */
  async ratings(): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    const stored = await this.ctx.storage.list<SavedMasteries>({ prefix: MASTERIES_KEY_PREFIX });
    for (const [key, saved] of stored) {
      const parsed = v.safeParse(masteryXpBlockSchema, saved?.masteries);
      if (!parsed.success) continue;
      out.set(key.slice(MASTERIES_KEY_PREFIX.length), rating(masteriesFromXp(parsed.output)));
    }
    for (const actorId of this.socketsByActor.keys()) {
      const live = this.session?.masteryXpOf(actorId);
      if (live) out.set(actorId, rating(masteriesFromXp(live)));
    }
    return out;
  }

  /**
   * Which chunks and levels the checkpointed board has rows for, read from the
   * keys alone, and where new players start.
   */
  async boardOutline(): Promise<{ chunks: string[]; levels: number[]; spawn: Coord | null }> {
    await this.ensureLoaded();
    const chunks = new Set<string>();
    const levels = new Set<number>();
    for (const key of await this.ctx.storage.listKeys(CHUNK_KEY_PREFIX)) {
      const parsed = parseBoardKey(key);
      if (!parsed) continue;
      chunks.add(parsed.chunkKey);
      levels.add(Number(parsed.levelKey));
    }
    const spawn = this.session?.getSpawnPoint();
    return {
      chunks: [...chunks],
      levels: [...levels].sort((a, b) => a - b),
      spawn: spawn ? { x: spawn.x, y: spawn.y, z: spawn.z } : null,
    };
  }

  /**
   * The row of each chunk asked for on every level from `levels.from` to
   * `levels.to`, as the last checkpoint wrote it. A viewer reads the board
   * this way so that neither side ever holds the whole map for it.
   */
  async readBoardChunks(
    chunkKeys: readonly string[],
    levels: { from: number; to: number },
  ): Promise<ChangedChunk[]> {
    await this.ensureLoaded();
    const wanted = new Set(chunkKeys);
    const reads: Promise<ChangedChunk | null>[] = [];
    for (const key of await this.ctx.storage.listKeys(CHUNK_KEY_PREFIX)) {
      const parsed = parseBoardKey(key);
      if (!parsed || !wanted.has(parsed.chunkKey)) continue;
      const z = Number(parsed.levelKey);
      if (z < levels.from || z > levels.to) continue;
      reads.push(
        this.ctx.storage
          .get<ChunkCells>(key)
          .then((cells) => (cells ? { ...parsed, cells } : null)),
      );
    }
    return (await Promise.all(reads)).filter((chunk) => chunk !== null);
  }

  async characterSheet(actorId: string): Promise<CharacterSheet> {
    const spawn = await this.ctx.storage.get<SavedSpawn>(this.spawnKey(actorId));
    const common = {
      dead: this.dead.has(actorId),
      spawn: spawn ? { x: spawn.x, y: spawn.y, z: spawn.z } : null,
    };
    const session = this.session;
    const at = session?.actorPosition(actorId);
    if (!session || !at) return { ...common, ...(await this.savedSheetOf(actorId)) };
    return {
      ...common,
      live: true,
      position: at,
      equipment: session.equipmentOf(actorId),
      masteryXp: { ...session.masteryXpOf(actorId) },
      statuses: [...(session.statusesOf(actorId) ?? [])],
      hp: session.storedHpOf(actorId),
      tags: [...(session.tagsOf(actorId) ?? [])],
      pvp: session.pvpOf(actorId),
      hidden: session.hiddenOf(actorId),
    };
  }

  /**
   * The saved equipment is returned as stored rather than through
   * `restoredEquipment`, which needs the tile catalogue of a loaded world and
   * would hide an item it no longer accepts.
   */
  private async savedSheetOf(actorId: string): Promise<Omit<CharacterSheet, "dead" | "spawn">> {
    const [position, equipment, tags, masteryXp, statuses, hp, pvp, hidden] = await Promise.all([
      this.lastPositionOf(actorId),
      this.ctx.storage.get<SavedEquipment>(this.equipmentKey(actorId)),
      this.lastTagsOf(actorId),
      this.lastMasteriesOf(actorId),
      this.lastStatusesOf(actorId),
      this.lastHpOf(actorId),
      this.lastPvpOf(actorId),
      this.ctx.storage.get<SavedHidden>(this.hiddenKey(actorId)),
    ]);
    return {
      live: false,
      position: position ?? null,
      equipment: equipment?.equipment ?? null,
      masteryXp: masteryXp ?? {},
      statuses: statuses ?? [],
      hp: hp ?? null,
      tags: tags ?? [],
      pvp: pvp ?? false,
      hidden: hidden?.on === true,
    };
  }

  onlineActorIds(): string[] {
    return [...this.socketsByActor.keys()];
  }

  /** A body stays in the world for a while after its last socket closes in combat. */
  inWorld(actorId: string): boolean {
    return this.socketsByActor.has(actorId) || this.lingering.has(actorId);
  }

  /** Every saved key that names one character. The depot is the account's, so it stays. */
  async forgetActor(actorId: string): Promise<void> {
    await this.ctx.storage.delete([
      this.positionKey(actorId),
      this.spawnKey(actorId),
      this.equipmentKey(actorId),
      this.tagsKey(actorId),
      this.masteriesKey(actorId),
      this.statusesKey(actorId),
      this.hpKey(actorId),
      this.pvpKey(actorId),
      this.hiddenKey(actorId),
      this.diedAwayKey(actorId),
      this.reviewSetupKey(actorId),
    ]);
  }

  /**
   * A deleted character's soulbound items go with it, out of its account's
   * stash. A stash held in memory for another of the account's characters is
   * changed there and saved with its next checkpoint.
   */
  async forgetBoundItems(characterId: string, accountId: string): Promise<void> {
    if (this.depots.holds(accountId)) {
      this.depots.forgetBoundTo(accountId, characterId);
      return;
    }
    const key = this.depotKey(accountId);
    const saved = await this.ctx.storage.get<SavedDepots>(key);
    if (!saved?.depots) return;
    const kept = withoutItemsBoundTo(saved.depots, characterId);
    if (kept === saved.depots) return;
    await this.ctx.storage.put(key, { depots: kept, savedAt: this.now() } satisfies SavedDepots);
  }

  /** Replaces whatever setup was waiting, so a redeploy runs only the newest one. */
  async setUpForReview(actorId: string, commands: readonly string[]): Promise<void> {
    await this.ctx.storage.put(this.reviewSetupKey(actorId), {
      commands: [...commands],
      savedAt: this.now(),
    } satisfies SavedReviewSetup);
  }

  private reviewSetupKey(actorId: string): string {
    return `${REVIEW_SETUP_KEY_PREFIX}${actorId}`;
  }

  /**
   * Runs before the `hello`, so the reviewer's first frame already has the
   * position, kit and masteries the commands gave. Cleared before running, so a
   * command that throws cannot repeat on every join.
   */
  private async runReviewSetup(actorId: string) {
    const key = this.reviewSetupKey(actorId);
    const saved = await this.ctx.storage.get<SavedReviewSetup>(key);
    if (!saved) return;
    await this.ctx.storage.delete(key);
    for (const text of saved.commands) {
      await this.loadDestinationOf(text);
      const reply = this.session!.runCommand(text, actorId);
      if (!reply.ok) console.warn(`[review setup] ${text}: ${reply.notice}`);
    }
    this.collectTransitionEvents(this.session!);
  }

  private async lastStatusesOf(actorId: string): Promise<StatusInstance[] | undefined> {
    const saved = await this.ctx.storage.get<SavedStatuses>(this.statusesKey(actorId));
    if (!saved?.statuses) return undefined;
    const parsed = v.safeParse(savedStatusesSchema, saved.statuses);
    return parsed.success ? parsed.output : undefined;
  }

  private async lastHpOf(actorId: string): Promise<number | undefined> {
    const saved = await this.ctx.storage.get<SavedHp>(this.hpKey(actorId));
    if (saved?.hp == null || !Number.isFinite(saved.hp) || saved.hp < 1) {
      return undefined;
    }
    return Math.floor(saved.hp);
  }

  private async lastTagsOf(actorId: string): Promise<string[] | undefined> {
    const saved = await this.ctx.storage.get<SavedTags>(this.tagsKey(actorId));
    return saved?.tags;
  }

  private async lastEquipmentOf(actorId: string): Promise<Equipment | undefined> {
    const saved = await this.ctx.storage.get<SavedEquipment>(this.equipmentKey(actorId));
    if (!saved?.equipment) return undefined;
    return restoredEquipment(saved.equipment, tilesByIdFromList(this.tiles));
  }

  private async lastPositionOf(actorId: string): Promise<ActorPosition | undefined> {
    const saved = await this.ctx.storage.get<SavedPosition>(this.positionKey(actorId));
    if (!saved) return undefined;
    return { x: saved.x, y: saved.y, z: saved.z, direction: saved.direction };
  }

  private saveActors(
    actorIds: Iterable<string>,
    force = false,
    only: "everything" | "kits" = "everything",
  ) {
    const session = this.session;
    if (!session) return;

    const savedAt = this.now();
    const entries: Record<
      string,
      | SavedPosition
      | SavedEquipment
      | SavedTags
      | SavedMasteries
      | SavedStatuses
      | SavedHp
      | SavedPvp
      | SavedDiedAway
      | SavedDepots
      | Checkpoint
      | ResidencyIndex
      | ChunkCells
    > = {};
    const saving = new Set(actorIds);
    for (const actorId of saving) {
      const written = force ? undefined : this.writtenActors.get(actorId);
      const equipment = session.equipmentOf(actorId);
      const tags = session.tagsOf(actorId);
      const masteries = session.masteryXpOf(actorId);
      if (
        only === "kits" &&
        written !== undefined &&
        equipment === written.equipment &&
        tags === written.tags &&
        masteries === written.masteries
      ) {
        continue;
      }
      const at = session.actorPosition(actorId);
      if (!at) continue;
      const statuses = session.statusesOf(actorId);
      const hp = session.storedHpOf(actorId);
      const pvp = session.pvpOf(actorId);

      if (!session.isResident(actorId)) {
        if (!written?.position || !samePosition(written.position, at)) {
          entries[this.positionKey(actorId)] = { ...at, savedAt };
        }
      }
      if (equipment && !session.isResident(actorId) && equipment !== written?.equipment) {
        entries[this.equipmentKey(actorId)] = { equipment, savedAt };
      }
      if (tags && tags.length > 0 && tags !== written?.tags) {
        entries[this.tagsKey(actorId)] = { tags: [...tags], savedAt };
      }
      if (masteries && masteries !== written?.masteries) {
        entries[this.masteriesKey(actorId)] = {
          masteries: { ...masteries },
          savedAt,
        };
      }
      if (!session.isResident(actorId)) {
        const stored = this.storedVitals.get(actorId);
        const lastStatuses = stored?.statuses ?? null;
        const bothEmpty = (statuses?.length ?? 0) === 0 && (lastStatuses?.length ?? 0) === 0;
        if (!bothEmpty && statuses !== lastStatuses) {
          entries[this.statusesKey(actorId)] = {
            statuses: (statuses ?? []).map((status) => ({ ...status })),
            savedAt,
          };
        }
        if (hp !== (stored?.hp ?? null)) {
          entries[this.hpKey(actorId)] = { hp, savedAt };
        }
        this.storedVitals.set(actorId, { hp, statuses });
        if (pvp !== (written?.pvp ?? false)) {
          entries[this.pvpKey(actorId)] = { on: pvp, savedAt };
        }
      }

      this.writtenActors.set(actorId, {
        position: at,
        equipment,
        tags,
        masteries,
        pvp,
      });
    }

    for (const [owner, depots] of this.depots.drainUnsaved(saving)) {
      entries[this.depotKey(owner)] = { depots, savedAt };
    }

    for (const [actorId, { death, told }] of this.pendingDeathWrites) {
      this.forgetPositionAndPvp(actorId);
      entries[this.equipmentKey(actorId)] = { equipment: death.equipment, savedAt };
      if (death.tags.length > 0) {
        entries[this.tagsKey(actorId)] = { tags: [...death.tags], savedAt };
      }
      if (death.masteryXp) {
        entries[this.masteriesKey(actorId)] = { masteries: { ...death.masteryXp }, savedAt };
      }
      entries[this.hpKey(actorId)] = { hp: null, savedAt };
      entries[this.statusesKey(actorId)] = { statuses: [], savedAt };
      this.storedVitals.set(actorId, { hp: null, statuses: null });
      if (!told) {
        entries[this.diedAwayKey(actorId)] = { cost: death.cost ?? NOTHING_LOST, savedAt };
      }
    }
    this.pendingDeathWrites.clear();

    const map = session.getMap();
    if (map !== this.checkpointedMap) {
      entries[CHECKPOINT_KEY] = {
        spawn: session.getSpawnPoint(),
        seed: session.getSeed(),
        dead: [...this.dead],
      };
      for (const chunk of changedChunks(this.checkpointedMap, map)) {
        entries[boardKey(chunk.levelKey, chunk.chunkKey)] = chunk.cells;
      }
      entries[RESIDENCY_KEY] = session.residencyIndex();
      this.checkpointedMap = map;
    }

    if (Object.keys(entries).length === 0) return;

    this.ctx.storage
      .put(entries, { allowUnconfirmed: true })
      .catch(GameServer.reportWriteFailure("checkpoint write"));
  }

  /**
   * The position is deleted rather than overwritten with the spawn, so a
   * player seated after a death stands on whatever cell the `player` marker
   * names by then, and PvP goes back off. The deletes are tombstones in the
   * same `WorldStore` commit as the board that dropped the bag.
   */
  private forgetPositionAndPvp(actorId: string) {
    this.ctx.storage
      .delete([this.positionKey(actorId), this.pvpKey(actorId)])
      .catch(GameServer.reportWriteFailure("death clear"));
  }

  saveEveryActor() {
    const session = this.session;
    if (session) this.saveActors(session.actorIds(), true);
  }

  private saveActorsIfDue() {
    const session = this.session;
    if (!session) return;
    const now = this.now();
    if (now - this.actorsSavedAt < ACTOR_FLUSH_INTERVAL_MS) return;
    this.actorsSavedAt = now;
    this.saveActors(session.actorIds());
  }

  private async pruneRemembered() {
    await this.pruneOldest(POSITION_KEY_PREFIX);
    await this.pruneOldest(EQUIPMENT_KEY_PREFIX);
    await this.pruneOldest(TAGS_KEY_PREFIX);
    await this.pruneOldest(STATUSES_KEY_PREFIX);
    await this.pruneOldest(HP_KEY_PREFIX);
    await this.pruneOldest(MASTERIES_KEY_PREFIX);
    await this.pruneOldest(DIED_AWAY_KEY_PREFIX);
    await this.pruneOldest(SPAWN_KEY_PREFIX);
  }

  private async pruneOldest(prefix: string) {
    const stored = await this.ctx.storage.list<{ savedAt: number }>({ prefix });
    if (stored.size <= MAX_REMEMBERED_ACTORS) return;

    const oldestFirst = [...stored].sort(([, a], [, b]) => a.savedAt - b.savedAt);
    const doomed = oldestFirst.slice(0, stored.size - MAX_REMEMBERED_ACTORS).map(([key]) => key);
    await this.ctx.storage.delete(doomed);
  }

  /** Without an `accountId` the character is its own account, as in a test. */
  async join(
    socket: GameSocket,
    actorId: string,
    { admin, accountId = actorId }: { admin: boolean; accountId?: string },
  ): Promise<void> {
    const done = await this.joinTurn();
    try {
      if (socket.closed) return;
      if (!admin && !this.hasRoomFor(actorId)) {
        socket.close(CLOSE_WORLD_FULL, "world full");
        return;
      }
      await this.seatJoiner(socket, actorId, { admin, accountId });
    } finally {
      done();
    }
  }

  private async joinTurn(): Promise<() => void> {
    const ahead = this.joining;
    let done!: () => void;
    this.joining = new Promise<void>((resolve) => (done = resolve));
    await ahead;
    /**
     * A macrotask, not a microtask: a join does ~20ms of work without yielding,
     * and only a `setTimeout` lets the tick loop and socket reads run between
     * two joins.
     */
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return done;
  }

  private async seatJoiner(
    socket: GameSocket,
    actorId: string,
    { admin, accountId }: { admin: boolean; accountId: string },
  ): Promise<void> {
    this.displaceSockets(actorId);
    this.queuedIntents.delete(actorId);
    this.stepChains.delete(actorId);
    this.ctx.acceptWebSocket(socket);
    this.seat(socket, { actorId, admin, accountId });

    /**
     * Seated before loading, because loading reaps every checkpointed body with
     * no seated socket and would put this player back at spawn.
     */
    await this.ensureLoaded();

    await this.seatActor(actorId);
    if (admin) await this.runReviewSetup(actorId);
    if (!this.session!.hiddenOf(actorId)) this.events.push({ kind: "joined", actorId });

    this.sendHello(socket, actorId, await this.takeDiedAway(actorId));
    this.tellAdminsPlayerCount({ told: socket });
    this.wake();
  }

  private seated(): ReadonlyArray<readonly [GameSocket, string]> {
    if (this.seatedSockets) return this.seatedSockets;
    const out: Array<readonly [GameSocket, string]> = [];
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (attachment) out.push([ws, attachment.actorId]);
    }
    return (this.seatedSockets = out);
  }

  private socketsOf(actorId: string): ReadonlySet<GameSocket> {
    return this.socketsByActor.get(actorId) ?? NO_SOCKETS;
  }

  private seat(ws: GameSocket, attachment: Attachment) {
    ws.serializeAttachment(attachment satisfies Attachment);
    this.accountOf.set(attachment.actorId, attachment.accountId);
    let sockets = this.socketsByActor.get(attachment.actorId);
    if (!sockets) this.socketsByActor.set(attachment.actorId, (sockets = new Set()));
    sockets.add(ws);
    if (attachment.admin) this.adminSockets.add(ws);
    this.seatedSockets = null;
  }

  private unseat(ws: GameSocket) {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (!attachment) return;
    const sockets = this.socketsByActor.get(attachment.actorId);
    this.adminSockets.delete(ws);
    if (!sockets?.delete(ws)) return;
    if (sockets.size === 0) this.socketsByActor.delete(attachment.actorId);
    this.seatedSockets = null;
  }

  private hasRoomFor(actorId: string): boolean {
    const limit = this.env.maxOnlinePlayers ?? MAX_ONLINE_PLAYERS;
    return this.socketsByActor.has(actorId) || this.socketsByActor.size < limit;
  }

  private displaceSockets(actorId: string) {
    for (const ws of [...this.socketsOf(actorId)]) {
      this.unseat(ws);
      ws.serializeAttachment(null);
      ws.close(CLOSE_REPLACED, "replaced");
    }
  }

  private playerCount(excluding?: GameSocket): number {
    let count = 0;
    for (const [actorId, sockets] of this.socketsByActor) {
      if (excluding && sockets.size === 1 && sockets.has(excluding)) continue;
      if (this.session?.hiddenOf(actorId)) continue;
      count++;
    }
    return count;
  }

  private tellAdminsPlayerCount({ closing, told }: { closing?: GameSocket; told?: GameSocket }) {
    const payload = JSON.stringify({
      type: "players",
      playerCount: this.playerCount(closing),
    } satisfies ServerMessage);
    for (const ws of this.adminSockets) {
      if (ws === closing || ws === told) continue;
      const attachment = ws.deserializeAttachment() as Attachment | null;
      if (!attachment || this.silenced.has(attachment.actorId)) continue;
      try {
        ws.send(payload);
      } catch {}
    }
  }

  private sendHello(ws: GameSocket, actorId: string, diedAway?: DeathCost) {
    const session = this.session!;
    const attachment = ws.deserializeAttachment() as Attachment | null;
    const chunks = this.subscriptionFor(actorId);
    this.handoversInFlight.delete(actorId);
    const actors = actorsInReach(session, session.actorPosition(actorId), actorId);
    const held = new Set(actors.map((actor) => actor.id));
    this.announcedActors.set(actorId, held);
    const rest: Omit<Extract<ServerMessage, { type: "hello" }>, "type" | "selfId" | "map"> = {
      actorIds: actors.map((actor) => actor.id),
      hps: currentHps(actors),
      names: currentNames(actors),
      appearances: currentAppearances(actors),
      carriedLights: currentCarriedLights(actors),
      outfits: currentOutfits(actors),
      statusIds: currentStatusIds(actors),
      pvp: currentPvp(actors),
      extractions: currentExtractions(actors),
      castings: currentCastings(actors),
      aims: currentAims(actors),
      afflicted: session.afflictedPlacements().filter((one) => covers(chunks, one.x, one.y)),
      equipment: session.equipmentOf(actorId) ?? emptyEquipment(),
      depots: this.depots.of(actorId),
      tags: [...(session.tagsOf(actorId) ?? [])],
      spawnAt: this.spawns.get(actorId) ?? null,
      extracting: session.extractionOf(actorId),
      nextBlow: this.rememberNextBlow(actorId),
      masteryXp: { ...session.masteryXpOf(actorId) },
      statuses: session.statusPatchesOf(actorId) ?? [],
      ...(attachment?.admin ? { playerCount: this.playerCount() } : {}),
      minutesOfDay: this.minutesOfDay(),
      weather: this.weather(),
      weatherAreas: this.weatherAreas,
      ...(diedAway ? { diedAway } : {}),
    };
    const map = mapOfInterestJson(session.getMap(), chunks, held);
    ws.send(
      `{"type":"hello","selfId":${JSON.stringify(actorId)},"map":${map},"padding":"${HELLO_PADDING}",${JSON.stringify(rest).slice(1)}`,
      true,
    );
    if (session.hiddenOf(actorId)) {
      ws.send(JSON.stringify({ type: "hidden", on: true } satisfies ServerMessage));
    }
  }

  async webSocketMessage(ws: GameSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return;
    await this.ensureLoaded();

    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (!attachment) return;

    const message = parseClientMessage(raw);
    if (!message) return;

    const { actorId, admin } = attachment;
    if (message.type === "handoverAck") {
      this.ackHandover(actorId, message.handover);
      return;
    }
    if (message.type === "command" && admin) await this.loadDestinationOf(message.text);
    const session = this.session!;

    if (message.type === "rebirth") {
      await this.rebirth(actorId);
      return;
    }

    if (!session.hasActor(actorId)) {
      if (message.type === "command") {
        const reply = session.refuseCommand(actorId, { kind: "nowhereToPlace" });
        this.commandReplies.push({ ws, requestId: message.requestId, reply });
        this.wake();
      }
      return;
    }

    if (message.type === "say") {
      this.say(actorId, message.text);
      this.wake();
      return;
    }

    if (message.type === "step" || message.type === "face") {
      if (message.type === "step") this.queueStep(actorId, message);
      else this.queueAction(actorId, { kind: "face", direction: message.direction });
      this.wake();
      return;
    }

    if (message.type === "target") {
      session.setTarget(message.actorId, actorId);
    } else if (message.type === "cast") {
      this.queueAction(actorId, { kind: "cast", slot: message.slot });
    } else if (message.type === "cancelCast") {
      session.cancelCast(actorId);
    } else if (message.type === "pvp") {
      session.setPvp(message.enabled, actorId);
      this.savePvp(actorId, session.pvpOf(actorId));
    } else if (message.type === "hidden") {
      if (admin) this.setHidden(actorId, message.enabled);
    } else if (message.type === "attackMode") {
      session.setAttackMode(message.enabled, actorId);
    } else if (message.type === "command") {
      const wasHidden = session.hiddenOf(actorId);
      const reply = admin
        ? session.runCommand(message.text, actorId)
        : session.refuseCommand(actorId);
      this.commandReplies.push({ ws, requestId: message.requestId, reply });
      if (session.hiddenOf(actorId) !== wasHidden) {
        this.noteHiddenChanged(actorId);
        this.sendToEverySocketOf(actorId, { type: "hidden", on: session.hiddenOf(actorId) });
      }
    } else {
      this.queueAction(actorId, { kind: "act", message });
    }

    this.flushEquipment();
    this.flushDepots();
    this.flushSounds();
    this.flushBlows();
    this.flushTags();
    this.flushSpawnMarks();
    this.flushConversations();
    this.flushExtracting();
    /**
     * A message can kill on the spot (a consume, `/health 0`). Left for the tick,
     * a close before it skips the death's rows and a rejoin seats the body from
     * the rows the death was about to overwrite.
     */
    this.noteDeaths(session);
    this.flushNextBlow();
    this.flushNotices();
    this.flushClock();
    this.flushWeather();
    this.flushMasteries();
    this.flushStatuses();
    this.wake();
  }

  private flushSounds() {
    const session = this.session;
    if (!session) return;
    const said = session.drainSpeech();
    const made = session.drainNoise();
    if (said.length === 0 && made.length === 0) return;
    const actors = session.actorSnapshots();
    for (const bubble of said) this.broadcastChat(actors, bubble);
    for (const noise of made) {
      const { id, text, style, x, y, z, stackIndex } = noise;
      this.sendToNearby({ x, y, z }, actors, {
        type: "noise",
        id,
        text,
        ...(style ? { style } : {}),
        x,
        y,
        z,
        stackIndex,
      });
    }
  }

  private flushBlows() {
    const session = this.session;
    if (!session) return;
    this.collectDamageEvents(session);
    this.collectProjectileEvents(session);
    this.collectTransitionEvents(session);
  }

  private flushPerActor(
    drain: (session: GameSession) => readonly string[],
    message: (session: GameSession, actorId: string) => ServerMessage | null,
  ) {
    const session = this.session;
    if (!session) return;
    const changed = drain(session);
    if (changed.length === 0) return;

    const wanted = new Set(changed);
    for (const [ws, actorId] of this.seated()) {
      if (!wanted.has(actorId)) continue;
      const out = message(session, actorId);
      if (out) ws.send(JSON.stringify(out));
    }
  }

  private flushEquipment() {
    this.flushPerActor(
      (session) => session.drainEquipmentChanges(),
      (session, actorId) => {
        const equipment = session.equipmentOf(actorId);
        if (!equipment) return null;
        return {
          type: "equipment",
          equipment,
          spellCooldowns: session.spellCooldownsOf(actorId) ?? {},
        };
      },
    );
  }

  private flushDepots() {
    this.flushPerActor(
      () => this.depots.drainChangedActors(),
      (_session, actorId) => ({ type: "depots", depots: this.depots.of(actorId) }),
    );
  }

  private flushExtracting() {
    this.flushPerActor(
      (session) => session.drainExtractionChanges(),
      (session, actorId) => ({
        type: "extracting",
        extracting: session.extractionOf(actorId),
      }),
    );
  }

  private rememberNextBlow(actorId: string): Progress | null {
    const now = this.session?.nextBlowOf(actorId) ?? null;
    this.sentNextBlow.set(actorId, now);
    return now;
  }

  private flushNextBlow() {
    const session = this.session;
    if (!session) return;
    const live = new Set<string>();
    for (const [ws, actorId] of this.seated()) {
      live.add(actorId);
      const now = session.nextBlowOf(actorId);
      if (this.sentNextBlow.has(actorId) && this.sentNextBlow.get(actorId) === now) {
        continue;
      }
      this.sentNextBlow.set(actorId, now);
      ws.send(
        JSON.stringify({
          type: "nextBlow",
          nextBlow: now ? { ...now } : null,
        } satisfies ServerMessage),
      );
    }
    for (const id of this.sentNextBlow.keys()) {
      if (!live.has(id)) this.sentNextBlow.delete(id);
    }
  }

  private flushTags() {
    this.flushPerActor(
      (session) => session.drainTagChanges(),
      (session, actorId) => {
        const tags = session.tagsOf(actorId);
        if (!tags) return null;
        return { type: "tags", tags: [...tags] };
      },
    );
  }

  private flushConversations() {
    this.flushPerActor(
      (session) => session.drainConversationChanges(),
      (session, actorId) => ({
        type: "conversation",
        conversation: session.conversationOf(actorId),
      }),
    );
  }

  private flushNotices() {
    const session = this.session;
    if (!session) return;

    for (const [ws, actorId] of this.seated()) {
      for (const text of session.drainNotices(actorId)) {
        ws.send(JSON.stringify({ type: "notice", text } satisfies ServerMessage));
      }
    }
  }

  /**
   * Sent from the tick, after its patch, rather than as the command runs: a reply
   * then reaches its client after the board change the command made, so whoever
   * awaits it can read the new board straight away.
   */
  private flushCommandReplies() {
    if (this.commandReplies.length === 0) return;
    const replies = this.commandReplies;
    this.commandReplies = [];
    for (const { ws, requestId, reply } of replies) {
      ws.send(JSON.stringify({ type: "commandReply", requestId, reply } satisfies ServerMessage));
    }
  }

  private minutesOfDay(): MinutesOfDay {
    return wrapMinutes(minutesOfDayAt(this.now()) + this.clockOffsetMinutes);
  }

  private flushClock() {
    const minutes = this.session?.drainClockSet();
    if (minutes === null || minutes === undefined) return;
    this.clockOffsetMinutes = minutes - minutesOfDayAt(this.now());
    this.broadcast({ type: "clock", minutesOfDay: minutes });
    this.recheckRespawnHours();
  }

  /** Reads the areas again and tells everybody, without replacing the world as a tile or map save does. */
  async reloadWeatherAreas() {
    this.weatherAreas = await this.store().readWeatherAreas();
    this.broadcast({ type: "weatherAreas", areas: this.weatherAreas });
    this.session?.setSky({ weather: this.weather(), areas: this.weatherAreas });
  }

  private weather(): WeatherKind {
    return this.weatherSetByHand ?? this.env.weather ?? weatherAt(this.now());
  }

  /** Sends the weather when a command set it or `weatherAt` moved on to its next spell. */
  private flushWeather() {
    const before = this.weatherSent ?? this.weather();
    const set = this.session?.drainWeatherSet();
    if (set) this.weatherSetByHand = set.weather;
    const weather = this.weather();
    this.weatherSent = weather;
    this.session?.setSky({ weather, areas: this.weatherAreas });
    if (weather !== before) this.broadcast({ type: "weather", weather });
  }

  private recheckRespawnHours() {
    if (this.waitingForHours.size === 0) return;
    const nowMs = this.now();
    for (const key of this.waitingForHours) {
      if (this.respawnPending.has(key)) this.respawnPending.set(key, nowMs);
    }
    this.waitingForHours.clear();
    this.persistRespawnPending();
    this.scheduleRespawnAlarm();
  }

  private flushMasteries() {
    this.flushPerActor(
      (session) => session.drainMasteryChanges(),
      (session, actorId) => {
        const masteryXp = session.masteryXpOf(actorId);
        if (!masteryXp) return null;
        return { type: "masteries", masteryXp: { ...masteryXp } };
      },
    );
  }

  private flushStatuses() {
    this.flushPerActor(
      (session) => session.drainStatusChanges(),
      (session, actorId) => {
        const statuses = session.statusPatchesOf(actorId);
        if (!statuses) return null;
        return { type: "statuses", statuses };
      },
    );
  }

  /**
   * Each step of a chain starts where the one before it lands. A newer chain means
   * the client gave up on the old one, so whatever is still queued from it goes.
   */
  private queueStep(actorId: string, step: QueuedStep & { chain: number }) {
    const chain = this.stepChains.get(actorId) ?? 0;
    if (step.chain < chain) {
      this.rejectStep(actorId, step.seq);
      return;
    }
    if (step.chain > chain) {
      this.stepChains.set(actorId, step.chain);
      this.dropQueuedSteps(actorId);
    }
    const queue = this.queuedIntents.get(actorId) ?? [];
    const waiting = queue.filter((intent) => intent.kind === "step").length;
    if (waiting >= MAX_QUEUED_STEPS || queue.length >= MAX_QUEUED_INTENTS) {
      this.rejectStep(actorId, step.seq);
      this.closeChain(actorId);
      return;
    }
    queue.push({
      kind: "step",
      seq: step.seq,
      to: step.to,
      preferDescend: step.preferDescend,
    });
    this.queuedIntents.set(actorId, queue);
  }

  /**
   * Every step sent after a refused one was drawn from a cell the body never
   * reached, including the ones still on their way here, so nothing more is walked
   * until the client starts the next chain.
   */
  private closeChain(actorId: string) {
    this.stepChains.set(actorId, (this.stepChains.get(actorId) ?? 0) + 1);
  }

  private dropQueuedSteps(actorId: string) {
    const queue = this.queuedIntents.get(actorId);
    if (!queue) return;
    let kept = 0;
    for (const intent of queue) {
      if (intent.kind === "step") this.rejectStep(actorId, intent.seq);
      else queue[kept++] = intent;
    }
    queue.length = kept;
  }

  private queueAction(actorId: string, action: QueuedAction) {
    const queue = this.queuedIntents.get(actorId);
    if (!queue && !this.mustWait(actorId, action)) {
      this.applyAction(actorId, action);
      return;
    }
    const waiting = queue ?? [];
    if (waiting.length >= MAX_QUEUED_INTENTS) return;
    waiting.push(action);
    this.queuedIntents.set(actorId, waiting);
  }

  private mustWait(actorId: string, action: QueuedAction): boolean {
    return action.kind === "act" && this.session?.isMoving(actorId) === true;
  }

  private applyAction(actorId: string, action: QueuedAction) {
    const session = this.session;
    if (!session) return;
    if (action.kind === "face") session.faceActor(actorId, action.direction);
    else if (action.kind === "cast") session.cast(action.slot, actorId);
    else applyBoardAction(session, actorId, action.message);
  }

  private applyQueuedSteps() {
    const session = this.session;
    if (!session) return;

    for (const [actorId, queue] of this.queuedIntents) {
      /**
       * The owner can have died since queueing, and `noteDeaths`, which clears
       * the queue, runs after this in `tick`.
       */
      if (!session.hasActor(actorId)) {
        this.queuedIntents.delete(actorId);
        continue;
      }

      this.drainIntents(session, actorId, queue);
      if (queue.length === 0) this.queuedIntents.delete(actorId);
    }
  }

  private drainIntents(session: GameSession, actorId: string, queue: QueuedIntent[]) {
    while (queue.length > 0) {
      const intent = queue[0]!;
      if (intent.kind !== "step") {
        if (this.mustWait(actorId, intent)) return;
        queue.shift();
        this.applyAction(actorId, intent);
        continue;
      }

      if (session.teleportPending(actorId)) return;
      const outcome = session.requestStep(actorId, intent.to, {
        preferDescend: intent.preferDescend,
      });
      if (outcome === "later") return;

      queue.shift();
      if (outcome !== "refused") continue;
      this.rejectStep(actorId, intent.seq);
      this.closeChain(actorId);
      this.dropQueuedSteps(actorId);
    }
  }

  private rejectStep(actorId: string, seq: number) {
    this.sendTo(actorId, { type: "stepRejected", seq });
  }

  private sendTo(actorId: string, message: ServerMessage) {
    const payload = JSON.stringify(message);
    for (const ws of this.socketsOf(actorId)) {
      try {
        ws.send(payload);
      } catch {}
      return;
    }
  }

  private sendToEverySocketOf(actorId: string, message: ServerMessage) {
    const payload = JSON.stringify(message);
    for (const ws of this.socketsOf(actorId)) {
      try {
        ws.send(payload);
      } catch {}
    }
  }

  private say(actorId: string, raw: string) {
    const now = this.now();
    const last = this.lastSaidAt.get(actorId);
    if (last !== undefined && now - last < CHAT_MIN_INTERVAL_MS) return;

    const text = sanitizeChatText(raw);
    if (!text) return;

    const actors = this.session!.actorSnapshots();
    const author = actors.find((actor) => actor.id === actorId);
    if (!author) return;

    this.lastSaidAt.set(actorId, now);
    if (author.hidden) {
      const said = {
        actorId,
        tileId: author.tileId,
        name: author.name,
        text,
        x: author.x,
        y: author.y,
        z: author.z,
        stackIndex: author.stackIndex,
      };
      this.sendToEverySocketOf(actorId, { type: "chat", ...said });
      this.logChat(now, actorId, said, text);
      return;
    }
    this.session!.hear(actorId, text);
    this.broadcastChat(actors, {
      actorId,
      tileId: author.tileId,
      name: author.name,
      text,
      x: author.x,
      y: author.y,
      z: author.z,
      stackIndex: author.stackIndex,
    });
  }

  private broadcastSpeech(session: GameSession, actors: ActorSnapshot[]) {
    for (const bubble of session.drainSpeech()) {
      this.broadcastChat(actors, bubble);
    }
  }

  private broadcastNoise(session: GameSession, actors: ActorSnapshot[]) {
    for (const noise of session.drainNoise()) {
      const { id, text, style, x, y, z, stackIndex } = noise;
      this.sendToNearby({ x, y, z }, actors, {
        type: "noise",
        id,
        text,
        ...(style ? { style } : {}),
        x,
        y,
        z,
        stackIndex,
      });
    }
  }

  private broadcastChat(
    actors: ActorSnapshot[],
    at: {
      actorId: string;
      tileId: string;
      name: string | null;
      text: string;
      x: number;
      y: number;
      z: number;
      stackIndex: number;
    },
  ) {
    const message: ServerMessage = { type: "chat", ...at };
    this.sendToNearby(at, actors, message);
    this.logChat(this.now(), at.actorId, at, at.text);
  }

  private sendToNearby(
    at: { x: number; y: number; z: number },
    actors: ActorSnapshot[],
    message: ServerMessage,
  ) {
    const whereById = new Map(actors.map((actor) => [actor.id, actor]));
    const payload = JSON.stringify(message);
    for (const [ws, actorId] of this.seated()) {
      const viewer = whereById.get(actorId);
      if (!viewer || viewer.z !== at.z) continue;
      if (!withinBodyReach(viewer, at.x, at.y, at.z)) continue;
      try {
        ws.send(payload);
      } catch {}
    }
  }

  private logChat(
    atMs: number,
    actorId: string,
    at: { x: number; y: number; z: number },
    text: string,
  ) {
    const sql = this.ctx.storage.sql;
    if (!this.chatLogReady) {
      sql.exec(
        `CREATE TABLE IF NOT EXISTS chat (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          at INTEGER NOT NULL,
          actor TEXT NOT NULL,
          x INTEGER NOT NULL,
          y INTEGER NOT NULL,
          z INTEGER NOT NULL,
          text TEXT NOT NULL
        )`,
      );
      this.chatLogReady = true;
    }
    sql.exec(
      "INSERT INTO chat (at, actor, x, y, z, text) VALUES (?, ?, ?, ?, ?, ?)",
      atMs,
      actorId,
      at.x,
      at.y,
      at.z,
      text,
    );
    sql.exec("DELETE FROM chat WHERE id <= (SELECT MAX(id) FROM chat) - ?", CHAT_LOG_MAX_ROWS);
  }

  async webSocketClose(ws: GameSocket) {
    await this.dropSocket(ws);
  }

  async webSocketError(ws: GameSocket) {
    await this.dropSocket(ws);
  }

  private async dropSocket(ws: GameSocket) {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (!attachment) return;
    this.unseat(ws);
    await this.ensureLoaded();

    if (this.hasSocket(attachment.actorId, ws)) return;

    this.forgetConnection(attachment.actorId);

    if (this.session?.inCombat(attachment.actorId)) {
      this.saveActors([attachment.actorId], true);
      this.session.standIdle(attachment.actorId);
      this.lingering.set(attachment.actorId, this.now() + GameServer.MAX_LINGER_MS);
      this.wake();
      return;
    }

    this.leaveWorld(attachment.actorId, ws);
  }

  private forgetConnection(actorId: string) {
    this.subscribed.delete(actorId);
    this.announcedActors.delete(actorId);
    this.lastCut.delete(actorId);
    this.subscriptionsToCheck.delete(actorId);
    this.handoversInFlight.delete(actorId);
    this.queuedIntents.delete(actorId);
    this.stepChains.delete(actorId);
    this.lastSaidAt.delete(actorId);
    this.silenced.delete(actorId);
    this.forgetDeathNotice(actorId);
  }

  /**
   * The death's rows were written as told when it was queued, so a `died` that
   * will now never be sent leaves its cost as a `diedAway:` row for the next
   * `hello` instead.
   */
  private forgetDeathNotice(actorId: string) {
    const untold = this.justDied.find((death) => death.id === actorId);
    if (!untold) return;
    this.justDied = this.justDied.filter((death) => death !== untold);
    this.ctx.storage
      .put(this.diedAwayKey(actorId), {
        cost: untold.cost ?? NOTHING_LOST,
        savedAt: this.now(),
      } satisfies SavedDiedAway)
      .catch(GameServer.reportWriteFailure("died-away write"));
  }

  private leaveWorld(actorId: string, closing?: GameSocket) {
    this.saveActors([actorId], true);
    this.depots.unseat(actorId);
    this.accountOf.delete(actorId);
    const wasHidden = this.session?.hiddenOf(actorId) ?? false;
    this.session?.despawn(actorId);
    if (this.session) this.collectTransitionEvents(this.session);
    this.writtenActors.delete(actorId);
    this.storedVitals.delete(actorId);
    this.sentMotion.delete(actorId);
    if (!wasHidden) this.events.push({ kind: "left", actorId });
    this.tellAdminsPlayerCount({ closing });
    this.wake();
  }

  private releaseLingerers() {
    const nowMs = this.now();
    for (const [actorId, releaseAtMs] of this.lingering) {
      if (this.hasSocket(actorId)) {
        this.lingering.delete(actorId);
        continue;
      }
      const fighting = this.session?.inCombat(actorId) ?? false;
      if (fighting && nowMs < releaseAtMs) continue;
      this.lingering.delete(actorId);
      this.leaveWorld(actorId);
    }
  }

  private presentActorIds(): Set<string> {
    const ids = new Set(this.lingering.keys());
    for (const [, actorId] of this.seated()) ids.add(actorId);
    return ids;
  }

  /**
   * `source` is a parsed map, or a `StartingWorld` prepared beside a prebuilt
   * one, whose map text the caller stores; the second never has the whole
   * board in memory.
   */
  async replaceWorld(
    source: MapFile | StartingWorld,
    options: { keepPositions?: boolean; text?: string } = {},
  ): Promise<{ removed: RemovedPlacement[] }> {
    const store = this.store();
    const tiles = await store.readTiles();
    const tilesById = tilesByIdFromList(tiles);
    const statusDefs = statusesById(await store.readStatuses());
    const traits = traitsById(await store.readTraits());
    /**
     * A deploy boots the server and then reseeds `data/` through here, so
     * areas read only at boot would be the previous deploy's until a restart.
     */
    this.weatherAreas = await store.readWeatherAreas();

    /** `startingWorldOf` fails on a map without its `player` marker while the running world still stands. */
    const start: StartingWorld & { authored?: MapFile } =
      "levels" in source ? startingWorldOf(source, tiles, traits) : source;
    const { removed } = start;

    const forgetPositions =
      options.keepPositions === true &&
      (await this.ctx.storage.get(FORGET_POSITIONS_KEY)) !== undefined;
    const keepPositions = options.keepPositions === true && !forgetPositions;

    const carried = new Map<string, Equipment>();
    const taken = new Map<string, string[]>();
    const learnt = new Map<string, MasteryXp>();
    const running = new Map<string, readonly StatusInstance[]>();
    const health = new Map<string, number>();
    const standing = new Map<string, ActorPosition>();
    const fighting = new Set<string>();
    const present = this.presentActorIds();
    for (const actorId of present) {
      if (keepPositions) {
        const position = this.session?.actorPosition(actorId);
        if (position) standing.set(actorId, position);
      }
      const kit = this.session?.equipmentOf(actorId);
      if (kit) carried.set(actorId, kit);
      const tags = this.session?.tagsOf(actorId);
      if (tags?.length) taken.set(actorId, [...tags]);
      const masteries = this.session?.masteryXpOf(actorId);
      if (masteries) learnt.set(actorId, { ...masteries });
      const statuses = this.session?.statusesOf(actorId);
      if (statuses?.length) running.set(actorId, statuses);
      const hp = this.session?.storedHpOf(actorId);
      if (hp !== null && hp !== undefined) health.set(actorId, hp);
      if (this.session?.pvpOf(actorId)) fighting.add(actorId);
    }

    /**
     * The running world is let go before the new one is built, so a save never
     * holds two sessions at once; with the whole map in each, that is what
     * took a 512 MB container over its limit. The old board's rows go before
     * the new ones are written, and a session that then fails to build is
     * replaced by whatever the store holds.
     */
    this.stopTicking();
    this.session = null;
    this.broadcastMap = null;
    this.checkpointedMap = null;
    this.forgetResidency();
    if (start.authored) {
      /**
       * `text` is what `source` was parsed from. Storing it as it is skips
       * serializing a whole island again, which costs several times the map.
       */
      if (options.text !== undefined && removed.length === 0) {
        await store.writeMapText(options.text);
      } else {
        await store.writeMap(start.authored);
      }
    }
    await this.ctx.storage.delete(CHECKPOINT_KEY);
    await this.deleteCheckpointedBoard();
    let session: GameSession;
    try {
      session = new GameSession(await this.writeStartingRows(start), tiles, {
        actorIds: [],
        spawnAt: start.spawnAt,
        residency: start.residency,
        seed: this.env.seed,
        statuses: statusDefs,
        traits,
        clock: () => this.minutesOfDay(),
        depots: this.depots,
      });
      session.rateCreatures();
    } catch (error) {
      await this.reloadStoredWorld();
      throw error;
    }

    this.tiles = tiles;
    this.traits = traits;
    this.session = session;
    this.broadcastMap = this.session.getMap();
    if (forgetPositions) {
      const positions = await this.ctx.storage.list({ prefix: POSITION_KEY_PREFIX });
      await this.ctx.storage.delete([...positions.keys(), FORGET_POSITIONS_KEY]);
    }

    this.setRespawnPoints(start.points);
    this.respawnPending.clear();
    this.waitingForHours.clear();
    this.persistRespawnPoints();
    this.persistRespawnPending();
    this.scheduleRespawnAlarm();
    this.sentMotion.clear();
    this.announcedActors.clear();
    this.lastCut.clear();
    this.sentAfflicted.clear();
    this.sentHp.clear();
    this.writtenActors.clear();
    this.dead.clear();
    this.silenced.clear();
    this.lastSaidAt.clear();
    this.queuedIntents.clear();
    this.spawns.clear();
    this.events = [];

    for (const actorId of present) {
      const kit = carried.get(actorId);
      const spawnAt = await this.spawnMarkOf(actorId);
      await this.loadViewAround(standing.get(actorId) ?? spawnAt ?? session.getSpawnPoint());
      this.session.spawn(
        actorId,
        {
          name: (await this.env.nameOf?.(actorId)) ?? null,
          at: standing.get(actorId),
          carrying: kit ? restoredEquipment(kit, tilesById) : await this.lastEquipmentOf(actorId),
          tagged: taken.get(actorId) ?? (await this.lastTagsOf(actorId)),
          earned: learnt.get(actorId) ?? (await this.lastMasteriesOf(actorId)),
          statuses: running.get(actorId) ?? (await this.lastStatusesOf(actorId)),
          hp: health.get(actorId) ?? (await this.lastHpOf(actorId)),
          pvp: fighting.has(actorId) || (await this.lastPvpOf(actorId)),
          hidden: await this.lastHiddenOf(actorId),
          ...(spawnAt ? { spawnAt } : {}),
        },
        { announce: false },
      );
    }
    for (const [ws, actorId] of this.seated()) this.sendHello(ws, actorId);
    this.wake();
    return { removed };
  }

  private async reloadStoredWorld(): Promise<void> {
    await this.ensureLoaded();
    for (const [ws, actorId] of this.seated()) this.sendHello(ws, actorId);
    this.wake();
  }

  async reloadContent(): Promise<void> {
    if (this.loading) await this.ensureLoaded();

    const session = this.session;
    if (!session) return;

    this.stopTicking();
    this.saveActors(session.actorIds(), true);

    this.session = null;
    this.loading = null;
    this.forgetResidency();
    await this.reloadStoredWorld();
  }

  async resetWorld(): Promise<void> {
    /**
     * The tick and the session are dropped before the first await, so no flush
     * can write the live session back between the wipe and the reload.
     */
    this.stopTicking();
    this.session = null;
    this.loading = null;
    this.forgetResidency();

    this.ctx.storage.sql.exec("DROP TABLE IF EXISTS chat");
    this.ctx.storage.sql.exec("DELETE FROM death");
    this.chatLogReady = false;
    await this.ctx.storage.deleteAlarm();

    await this.ctx.storage.deleteAll();

    this.sentMotion.clear();
    this.announcedActors.clear();
    this.lastCut.clear();
    this.sentAfflicted.clear();
    this.sentHp.clear();
    this.sentCarriedLights.clear();
    this.sentOutfits.clear();
    this.sentStatusIds.clear();
    this.sentPvp.clear();
    this.sentAims.clear();
    this.queuedIntents.clear();
    this.lastSaidAt.clear();
    this.lingering.clear();
    this.events = [];
    this.justDied = [];
    this.writtenActors.clear();
    this.storedVitals.clear();
    this.actorsSavedAt = 0;

    await this.ensureLoaded();
    for (const [ws, actorId] of this.seated()) this.sendHello(ws, actorId);
    this.wake();
  }

  /**
   * A world stepped by hand keeps its own time, one `TICK_MS` per step, so a
   * respawn or a night comes after the same number of steps on every run.
   */
  private now(): number {
    const manual = this.env.manualTicks;
    return manual ? manual.startAtMs + this.ticksStepped * TICK_MS : Date.now();
  }

  async step(ticks = 1): Promise<void> {
    if (!this.env.manualTicks) {
      throw new Error("only a GameServer built with manualTicks is stepped by hand");
    }
    await this.ensureLoaded();
    for (let i = 0; i < ticks; i++) {
      this.ticksStepped += 1;
      this.tick();
    }
  }

  private wake() {
    if (this.env.manualTicks || this.timer !== null) return;
    this.catchUpAsleep();
    this.tickDueAt = performance.now() + TICK_MS;
    this.timer = setInterval(() => this.tickIfDue(), TICK_POLL_MS);
  }

  /**
   * Polled every `TICK_POLL_MS` against a timeline instead of `setInterval(…,
   * TICK_MS)`, because Bun's interval never makes up lost time and every long
   * tick would slow the world for good. A per-tick `setTimeout` measured slower
   * under load. If the tick replaced `this.timer`, the timeline is not this one's.
   */
  private tickIfDue() {
    if (performance.now() < this.tickDueAt) return;
    const timer = this.timer;
    this.tickSafely();
    if (this.timer !== timer) return;
    this.tickDueAt += TICK_MS;
    const now = performance.now();
    if (now - this.tickDueAt > MAX_TICK_BACKLOG_MS) this.tickDueAt = now;
  }

  private tickSafely() {
    try {
      this.tick();
      this.consecutiveTickFailures = 0;
    } catch (error) {
      this.consecutiveTickFailures += 1;
      const n = this.consecutiveTickFailures;
      if (n === 1 || n % TICK_FAILURE_LOG_INTERVAL === 0) {
        console.error(`[world] tick failed (${n} in a row, still ticking)`, error);
      }
    }
  }

  private sleepIfIdle() {
    const session = this.session;
    if (!session || !session.isAtRest()) return;
    if (this.queuedIntents.size > 0) return;
    if (this.timer !== null) {
      this.stopTicking();
      this.sleepUntilDecay(session);
    }
    this.saveActors(session.actorIds(), true);
  }

  /**
   * Decay counts simulated time, so a world asleep with something decaying
   * sets a timer for when it is due and, however it is woken, hands the
   * session the time it slept.
   */
  private sleepUntilDecay(session: GameSession) {
    this.asleepAtMs = performance.now();
    const dueInMs = session.msUntilNextDecay();
    if (dueInMs === null) return;
    this.decayWake = setTimeout(() => {
      this.decayWake = null;
      this.wake();
    }, dueInMs);
  }

  private catchUpAsleep() {
    if (this.asleepAtMs === null) return;
    this.session?.passTimeAsleep(performance.now() - this.asleepAtMs);
    this.asleepAtMs = null;
    if (this.decayWake !== null) clearTimeout(this.decayWake);
    this.decayWake = null;
  }

  private stopTicking() {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (this.session && this.chunkWaiters.length > 0) {
      this.putBackChunks(this.session, Number.POSITIVE_INFINITY);
    }
    if (this.decayWake !== null) clearTimeout(this.decayWake);
    this.decayWake = null;
    this.asleepAtMs = null;
  }

  private forgetResidency() {
    this.chunksRead.clear();
    this.chunkWantedAt.clear();
    this.chunksLoading.clear();
    this.respawnsAwaitingLoad.clear();
    this.wakefulChunks = "";
    for (const { done } of this.chunkWaiters) done();
    this.chunkWaiters = [];
  }

  private loadedReach(): number {
    return this.env.residency?.reachChunks ?? LOADED_REACH_CHUNKS;
  }

  /**
   * Loads the chunks a player has come near as soon as their chunk changes,
   * and unloads the rest every `RESIDENCY_EVERY_MS`.
   */
  private followWakeful(session: GameSession) {
    const positions = session.wakefulPositions();
    const centres = positions.map((at) => chunkKeyFor(at.x, at.y)).join(" ");
    if (centres !== this.wakefulChunks) {
      this.wakefulChunks = centres;
      void this.loadChunks(chunksAround(positions, this.loadedReach()));
    }
    this.putBackChunks(session, CHUNKS_LOADED_PER_TICK);
    if (this.now() - this.residencyAt >= RESIDENCY_EVERY_MS) this.settleResidency();
  }

  /**
   * Takes out of memory every chunk that has been away from players and from
   * `GameSession.chunksToKeep` for `UNLOAD_IDLE_MS`, and brings back any
   * kept chunk that is out. Only a chunk the last checkpoint wrote as it is
   * now goes, because that write is all the store will have of it.
   */
  settleResidency() {
    const session = this.session;
    const checkpointed = this.checkpointedMap;
    if (!session || !checkpointed) return;
    const now = this.now();
    this.residencyAt = now;

    const keep = session.chunksToKeep();
    for (const chk of chunksAround(session.wakefulPositions(), this.loadedReach())) {
      keep.add(chk);
    }
    for (const chk of keep) this.chunkWantedAt.set(chk, now);
    void this.loadChunks(keep);

    const before = session.getMap();
    const idleMs = this.env.residency?.idleMs ?? UNLOAD_IDLE_MS;
    const going: string[] = [];
    for (const chk of loadedChunkKeys(before)) {
      if (keep.has(chk) || this.chunksLoading.has(chk)) continue;
      const wantedAt = this.chunkWantedAt.get(chk);
      if (wantedAt === undefined) {
        this.chunkWantedAt.set(chk, now);
        continue;
      }
      if (now - wantedAt < idleMs) continue;
      if (!sameChunkIn(before, checkpointed, chk)) continue;
      going.push(chk);
    }
    if (going.length === 0) return;
    /** A backlog is worked off a pass a tick rather than one every `RESIDENCY_EVERY_MS`. */
    if (going.length > CHUNKS_UNLOADED_PER_PASS) this.residencyAt = now - RESIDENCY_EVERY_MS;
    const unloaded = session.unloadChunks(going.slice(0, CHUNKS_UNLOADED_PER_PASS));
    for (const chk of unloaded) this.chunkWantedAt.delete(chk);
    const after = session.getMap();
    /**
     * Unloading is not a change either baseline has to send or write, so a
     * baseline that was current stays current and stops holding the records.
     */
    if (this.checkpointedMap === before) this.checkpointedMap = after;
    if (this.broadcastMap === before) this.broadcastMap = after;
  }

  /**
   * Reads every chunk asked for that is out. A tick puts them on the board
   * `CHUNKS_LOADED_PER_TICK` at a time. With `now`, the promise holds until
   * they are all on: put on the moment they are read while nothing ticks,
   * and left to the ticks otherwise, so a join far away does not stall
   * everybody else's tick while its chunks go in.
   */
  private async loadChunks(chunkKeys: Iterable<string>, { now = false } = {}): Promise<void> {
    const session = this.session;
    if (!session) return;
    const keys = [...chunkKeys];
    const reads: Promise<void>[] = [];
    const unread: string[] = [];
    for (const chk of keys) {
      const reading = this.chunksLoading.get(chk);
      if (reading) reads.push(reading);
      else if (isUnloadedChunk(session.getMap(), chk)) unread.push(chk);
    }
    if (unread.length > 0) {
      const read = this.readChunks(session, unread);
      for (const chk of unread) this.chunksLoading.set(chk, read);
      reads.push(read);
    }
    await Promise.all(reads);
    if (!now || this.session !== session) return;
    if (this.timer === null) {
      this.putBackChunks(session, Number.POSITIVE_INFINITY);
      return;
    }
    if (keys.every((chk) => !isUnloadedChunk(session.getMap(), chk))) return;
    await new Promise<void>((done) => this.chunkWaiters.push({ keys, done }));
  }

  /** One statement for them all, which is most of what reading a chunk costs the tick that asks. */
  private async readChunks(session: GameSession, chunkKeys: readonly string[]): Promise<void> {
    const levelKeys = Object.keys(session.getMap().levels);
    let rows: Map<string, ChunkCells>;
    try {
      rows = await this.ctx.storage.getMany<ChunkCells>(
        chunkKeys.flatMap((chk) => levelKeys.map((zk) => boardKey(zk, chk))),
      );
    } catch (error) {
      for (const chk of chunkKeys) this.chunksLoading.delete(chk);
      throw error;
    }
    if (this.session !== session) return;
    for (const chk of chunkKeys) {
      const records = new Map<string, ChunkCells>();
      for (const zk of levelKeys) {
        const cells = rows.get(boardKey(zk, chk));
        if (cells) records.set(zk, shareCells(cells, this.reloadPool, true));
      }
      this.chunksRead.set(chk, records);
    }
  }

  private putBackChunks(session: GameSession, most: number) {
    if (this.chunksRead.size === 0) return;
    const map = session.getMap();
    const batch = new Map<string, Map<string, ChunkCells>>();
    for (const [chk, records] of this.chunksRead) {
      if (batch.size >= most) break;
      this.chunksRead.delete(chk);
      this.chunksLoading.delete(chk);
      if (isUnloadedChunk(map, chk)) batch.set(chk, records);
    }
    if (batch.size === 0) return;
    session.loadChunks(batch);
    const now = this.now();
    for (const chk of batch.keys()) this.chunkWantedAt.set(chk, now);
    this.runRespawnsAwaiting(session);
    if (this.chunkWaiters.length === 0) return;
    const after = session.getMap();
    this.chunkWaiters = this.chunkWaiters.filter(({ keys, done }) => {
      if (keys.some((chk) => isUnloadedChunk(after, chk))) return true;
      done();
      return false;
    });
  }

  private runRespawnsAwaiting(session: GameSession) {
    if (this.respawnsAwaitingLoad.size === 0) return;
    let freed = false;
    for (const key of this.respawnsAwaitingLoad) {
      const point = this.respawnPoints.get(key);
      if (point && session.isUnloaded(point.cell)) continue;
      this.respawnsAwaitingLoad.delete(key);
      freed = true;
    }
    if (!freed) return;
    this.processDueRespawns(this.now());
    this.scheduleRespawnAlarm();
  }

  private tick() {
    const session = this.session;
    if (!session) return;

    session.tick(TICK_MS);
    this.applyQueuedSteps();
    this.processDueRespawns(this.now());
    this.followWakeful(session);

    const actors = session.actorSnapshots();
    /**
     * Before the motion events: a client clears a body's motion on
     * `teleported`, and a fall or a knockback strike in this tick's snapshot
     * began after the move that event reports.
     */
    this.collectTeleportEvents(session);
    this.collectMotionEvents(actors);
    this.collectDamageEvents(session);
    this.collectProjectileEvents(session);
    this.collectTransitionEvents(session);
    this.collectSwingEvents(session);
    /**
     * In this order: `releaseLingerers` must not drop a lingering body before
     * `noteDeaths` has recorded its death.
     */
    this.noteDeaths(session);
    this.noteFades(session);
    this.releaseLingerers();
    this.broadcastSpeech(session, actors);
    this.broadcastNoise(session, actors);

    this.burning = afflictionsByCell(session.afflictedPlacements());
    const cells = this.diffCells(session.getMap());
    this.sweepRespawnCells(cells);
    const hps = this.diffHps(actors);
    const carriedLights = this.diffCarriedLights(actors);
    const outfits = this.diffOutfits(actors);
    const statusIds = this.diffStatusIds(actors);
    const pvp = this.diffPvp(actors);
    const extractions = this.diffExtractions(actors);
    const castings = this.diffCastings(actors);
    const aims = this.diffAims(actors);
    const moved = this.broadcastPatch(actors, {
      cells,
      events: this.events,
      hps,
      carriedLights,
      outfits,
      statusIds,
      pvp,
      extractions,
      castings,
      aims,
    });
    /**
     * The shared baseline advances whatever each client was sent. A cell left out
     * of one client's patch reaches it when its chunk comes into reach and is
     * handed over whole, and that handover runs after the patch.
     */
    this.broadcastMap = session.getMap();
    this.events = [];

    this.streamEnteredChunks(moved);

    this.announceDeaths();

    this.flushEquipment();
    this.flushDepots();
    this.flushTags();
    this.flushSpawnMarks();
    this.flushConversations();
    this.flushExtracting();
    this.flushNextBlow();
    this.flushNotices();
    this.flushCommandReplies();
    this.flushWeather();
    this.flushMasteries();
    this.flushStatuses();
    this.saveActorsIfDue();
    this.sleepIfIdle();
  }

  private collectMotionEvents(actors: ActorSnapshot[]) {
    const live = new Set<string>();
    for (const actor of actors) {
      live.add(actor.id);
      const sent = this.sentMotion.get(actor.id);

      if (actor.walk && actor.walk !== sent?.walk) {
        this.events.push({
          kind: "walkStarted",
          actorId: actor.id,
          from: actor.walk.from,
          to: actor.walk.to,
          direction: actor.walk.direction,
          durationMs: actor.walk.durationMs,
        });
      }
      if (actor.fall && actor.fall !== sent?.fall) {
        this.events.push({
          kind: "fallStarted",
          actorId: actor.id,
          feetAbs: actor.fall.feetAbs,
          landingAbs: actor.fall.landingAbs,
        });
      }
      if (actor.slide && actor.slide !== sent?.slide) {
        this.events.push({
          kind: "slideStarted",
          actorId: actor.id,
          object: actor.slide.object,
          from: actor.slide.from,
          count: actor.slide.count,
          dropUnits: actor.slide.dropUnits,
        });
      }
      if (actor.strike && actor.strike !== sent?.strike) {
        this.events.push({
          kind: "strikeStarted",
          actorId: actor.id,
          strike: actor.strike.kind,
          dx: actor.strike.dx,
          dy: actor.strike.dy,
          dElev: actor.strike.dElev,
        });
      }

      this.sentMotion.set(actor.id, {
        walk: actor.walk,
        fall: actor.fall,
        slide: actor.slide,
        strike: actor.strike,
      });
    }
    for (const id of this.sentMotion.keys()) {
      if (!live.has(id)) this.sentMotion.delete(id);
    }
  }

  private noteFades(session: GameSession) {
    for (const actorId of session.drainFades()) {
      this.sentHp.delete(actorId);
      const point = this.respawnPoints.get(actorId);
      if (point) this.armRespawn(point, this.now());
    }
  }

  private noteDeaths(session: GameSession) {
    for (const death of session.drainDeaths()) {
      const actorId = death.id;
      this.dead.add(actorId);
      this.sentMotion.delete(actorId);
      this.sentHp.delete(actorId);
      this.queuedIntents.delete(actorId);
      this.writtenActors.delete(actorId);
      const point = this.respawnPoints.get(actorId);
      if (point) this.armRespawn(point, this.now());

      const connected = this.hasSocket(actorId);
      const character = connected || this.lingering.has(actorId);
      if (!character) continue;
      this.logDeath(death);
      this.pendingDeathWrites.set(actorId, { death, told: connected });
      if (connected) this.justDied.push(death);
    }
    if (this.pendingDeathWrites.size > 0) {
      this.saveActors(session.actorIds(), false, "kits");
    }
  }

  private logDeath(death: Death) {
    this.ctx.storage.sql.exec(
      INSERT_DEATH_SQL,
      this.now(),
      death.id,
      death.name,
      death.at?.x ?? null,
      death.at?.y ?? null,
      death.at?.z ?? null,
      death.blame?.source ?? null,
      death.blame?.by ?? null,
      death.blame?.byId ?? null,
      death.cost && JSON.stringify(death.cost),
    );
  }

  private announceDeaths() {
    if (this.justDied.length === 0) return;
    for (const death of this.justDied) {
      this.sendTo(death.id, {
        type: "died",
        equipment: death.equipment,
        masteryXp: death.masteryXp,
        cost: death.cost ?? NOTHING_LOST,
      });
      this.silenced.add(death.id);
    }
    this.justDied = [];
  }

  private async seatActor(actorId: string) {
    this.dead.delete(actorId);
    this.silenced.delete(actorId);
    this.forgetDeathNotice(actorId);
    const restored = await this.restoredActor(actorId);
    const spawnAt = await this.spawnMarkOf(actorId);
    this.storedVitals.set(actorId, {
      hp: restored.hp ?? null,
      statuses: restored.statuses ?? null,
    });
    await this.seatDepots(actorId);
    await this.loadViewAround(restored.at ?? spawnAt ?? this.session!.getSpawnPoint());
    this.session!.spawn(actorId, {
      name: (await this.env.nameOf?.(actorId)) ?? null,
      appearance: (await this.env.appearanceOf?.(actorId)) ?? null,
      ...restored,
      at: restored.at ?? (spawnAt ? { ...spawnAt } : undefined),
      ...(spawnAt ? { spawnAt } : {}),
    });
    this.collectTransitionEvents(this.session!);
  }

  /**
   * A cell in a chunk nobody is near reads as a wall until it is loaded, so a
   * `/goto` or `/spawn` there would be refused as having no room.
   */
  private async loadDestinationOf(text: string) {
    const parsed = parseCommand(text);
    const at = parsed.ok ? destinationOf(parsed.command) : null;
    if (at) await this.loadViewAround({ x: at.x, y: at.y, z: 0 });
  }

  /** The rest of `loadedReach` follows on ticks, once `followWakeful` sees the body there. */
  private async loadViewAround(cell: Coord) {
    const seen = Math.min(INTEREST_REACH_CHUNKS, this.loadedReach());
    await this.loadChunks(chunksAround([cell], seen), { now: true });
  }

  private async seatDepots(actorId: string) {
    const owner = this.accountOf.get(actorId) ?? actorId;
    const stored = this.depots.holds(owner) ? undefined : await this.lastDepotsOf(owner);
    this.depots.seat(actorId, owner, stored);
  }

  private async lastDepotsOf(owner: string): Promise<Depots> {
    const saved = await this.ctx.storage.get<SavedDepots>(this.depotKey(owner));
    return restoredDepots(saved?.depots, tilesByIdFromList(this.tiles));
  }

  private async rebirth(actorId: string) {
    if (!this.dead.has(actorId)) return;
    await this.seatActor(actorId);
    for (const ws of this.socketsOf(actorId)) this.sendHello(ws, actorId);
    this.wake();
  }

  private hasSocket(actorId: string, excluding?: GameSocket): boolean {
    for (const ws of this.socketsOf(actorId)) {
      if (ws !== excluding) return true;
    }
    return false;
  }

  private collectDamageEvents(session: GameSession) {
    for (const hit of session.drainDamage()) {
      this.events.push({
        kind: "damage",
        id: hit.id,
        targetId: hit.targetId,
        outcome: hit.outcome,
        amount: hit.amount,
        x: hit.x,
        y: hit.y,
        z: hit.z,
        stackIndex: hit.stackIndex,
      });
    }
  }

  private collectProjectileEvents(session: GameSession) {
    for (const flight of session.drainProjectiles()) {
      this.events.push({
        kind: "projectileFired",
        id: flight.id,
        tileId: flight.tileId,
        from: flight.from,
        to: flight.to,
        ...(flight.targetId ? { targetId: flight.targetId } : {}),
        hit: flight.hit,
      });
    }
  }

  private collectTransitionEvents(session: GameSession) {
    for (const note of session.drainTransitions()) {
      this.events.push({ kind: "tileTransition", ...note });
    }
    for (const burst of session.drainAreaBursts()) {
      this.events.push({ kind: "areaBurst", ...burst });
    }
  }

  /**
   * A body moved without walking is no longer where its client's steps start
   * from, so the steps it has queued or still has on their way are refused.
   * The client starts its next chain when it hears `teleported`.
   */
  private collectTeleportEvents(session: GameSession) {
    for (const actorId of session.drainTeleports()) {
      this.events.push({ kind: "teleported", actorId });
      if (!this.socketsByActor.has(actorId)) continue;
      this.closeChain(actorId);
      this.dropQueuedSteps(actorId);
    }
  }

  private collectSwingEvents(session: GameSession) {
    for (const actorId of session.drainSwings()) {
      this.events.push({ kind: "swung", actorId });
    }
  }

  private diffPerActor<S, P>(
    actors: ActorSnapshot[],
    sent: Map<string, S>,
    read: (actor: ActorSnapshot) => S | undefined,
    same: (was: S | undefined, now: S) => boolean,
    patch: (actor: ActorSnapshot, now: S) => P,
  ): P[] {
    const out: P[] = [];
    const live = new Set<string>();
    for (const actor of actors) {
      const now = read(actor);
      if (now === undefined) continue;
      live.add(actor.id);
      if (same(sent.get(actor.id), now)) continue;
      sent.set(actor.id, now);
      out.push(patch(actor, now));
    }
    for (const id of sent.keys()) {
      if (!live.has(id)) sent.delete(id);
    }
    return out;
  }

  private diffHps(actors: ActorSnapshot[]): HpPatch[] {
    return this.diffPerActor(
      actors,
      this.sentHp,
      (actor) =>
        actor.hp === null || actor.maxHp === null
          ? undefined
          : { hp: actor.hp, maxHp: actor.maxHp, rating: actor.rating ?? 0 },
      (was, now) => was?.hp === now.hp && was.rating === now.rating,
      (actor, now) => ({
        actorId: actor.id,
        hp: now.hp,
        maxHp: now.maxHp,
        rating: now.rating,
      }),
    );
  }

  private diffCarriedLights(actors: ActorSnapshot[]): CarriedLightsPatch[] {
    return this.diffPerActor(
      actors,
      this.sentCarriedLights,
      (actor) => actor.carriedLights.join(","),
      (was, now) => (was ?? "") === now,
      (actor) => ({ actorId: actor.id, tileIds: actor.carriedLights }),
    );
  }

  private diffOutfits(actors: ActorSnapshot[]): OutfitPatch[] {
    return this.diffPerActor(
      actors,
      this.sentOutfits,
      (actor) => outfitKey(actor.outfit),
      (was, now) => (was ?? outfitKey(BARE)) === now,
      (actor) => ({ actorId: actor.id, outfit: actor.outfit }),
    );
  }

  private diffStatusIds(actors: ActorSnapshot[]): StatusIdsPatch[] {
    return this.diffPerActor(
      actors,
      this.sentStatusIds,
      (actor) => {
        const defIds = statusIdsOf(actor);
        return { defIds, key: defIds.join(",") };
      },
      (was, now) => (was?.key ?? "") === now.key,
      (actor, now) => ({ actorId: actor.id, defIds: now.defIds }),
    );
  }

  private diffPvp(actors: ActorSnapshot[]): PvpPatch[] {
    return this.diffPerActor(
      actors,
      this.sentPvp,
      (actor) => actor.pvp,
      (was, now) => (was ?? false) === now,
      (actor, now) => ({ actorId: actor.id, on: now }),
    );
  }

  private diffExtractions(actors: ActorSnapshot[]): ExtractionPatch[] {
    return this.diffPerActor(
      actors,
      this.sentExtractions,
      (actor) => actor.extracting,
      (was, now) => (was ?? null) === now,
      (actor, now) => ({
        actorId: actor.id,
        progress: now ? progressOf(now) : null,
      }),
    );
  }

  private diffAims(actors: ActorSnapshot[]): AimPatch[] {
    return this.diffPerActor(
      actors,
      this.sentAims,
      (actor) => actor.aiming,
      (was, now) => (was ?? null) === now,
      (actor, now) => ({ actorId: actor.id, targetId: now }),
    );
  }

  private diffCastings(actors: ActorSnapshot[]): CastingPatch[] {
    return this.diffPerActor(
      actors,
      this.sentCastings,
      (actor) => actor.casting,
      (was, now) => (was ?? null) === now,
      (actor, now) => ({
        actorId: actor.id,
        progress: now ? castProgressOf(now) : null,
      }),
    );
  }

  private diffCells(next: MapFile): ScopedCell[] {
    const prev = this.broadcastMap;
    const burned = this.afflictionChanges();
    if (!prev) return [];

    const out: ScopedCell[] = [];
    if (prev !== next) {
      for (const z of presentInEither(prev, next)) {
        for (const key of changedCellsOnLevel(prev, next, z)) {
          const { x, y } = parseCoordKey(key);
          const before = getStack(prev, x, y, z);
          const stack = getStack(next, x, y, z);
          burned.delete(cellAfflictionKey(x, y, z));
          out.push({
            cell: this.cellPatch(x, y, z, stack),
            terrain: !onlyBodiesMoved(before, stack),
            bodies: bodiesIn(before, stack),
          });
        }
      }
    }
    for (const { x, y, z } of burned.values()) {
      out.push({
        cell: this.cellPatch(x, y, z, getStack(next, x, y, z)),
        terrain: true,
        bodies: [],
      });
    }
    return out;
  }

  private afflictionChanges(): Map<string, { x: number; y: number; z: number }> {
    const changed = new Map<string, { x: number; y: number; z: number }>();
    if (this.burning.size === 0 && this.sentAfflicted.size === 0) return changed;

    for (const [key, entries] of this.burning) {
      const reading = afflictionReading(entries);
      if (this.sentAfflicted.get(key) === reading) continue;
      this.sentAfflicted.set(key, reading);
      changed.set(key, parseCellAfflictionKey(key));
    }
    for (const key of this.sentAfflicted.keys()) {
      if (this.burning.has(key)) continue;
      this.sentAfflicted.delete(key);
      changed.set(key, parseCellAfflictionKey(key));
    }
    return changed;
  }

  private cellPatch(x: number, y: number, z: number, stack: PlacedTile[]): CellPatch {
    const afflicted = this.burning.get(cellAfflictionKey(x, y, z));
    return afflicted ? { x, y, z, stack, afflicted } : { x, y, z, stack };
  }

  private subscriptionFor(actorId: string): Set<string> {
    const at = this.session?.actorPosition(actorId);
    const held = this.subscribed.get(actorId);
    if (!at) return held ?? interestChunks(0, 0);
    const chunks = interestChunks(at.x, at.y);
    this.subscribed.set(actorId, chunks);
    this.subscriptionCentre.set(chunks, chunkKeyFor(at.x, at.y));
    return chunks;
  }

  private streamEnteredChunks(moved: readonly string[]) {
    const session = this.session;
    if (!session) return;
    const map = session.getMap();
    let burningChunks: Set<string> | null = null;
    for (const id of moved) if (this.socketsByActor.has(id)) this.subscriptionsToCheck.add(id);
    for (const actorId of this.subscriptionsToCheck) {
      const before = this.subscribed.get(actorId);
      const at = this.socketsByActor.has(actorId) ? session.actorPosition(actorId) : null;
      if (!at) {
        this.subscriptionsToCheck.delete(actorId);
        continue;
      }
      const centre = chunkKeyFor(at.x, at.y);
      if (before && this.subscriptionCentre.get(before) === centre) {
        this.subscriptionsToCheck.delete(actorId);
        continue;
      }
      const now = interestChunks(at.x, at.y);
      if (sameChunks(before, now)) {
        this.subscriptionCentre.set(before!, centre);
        this.subscriptionsToCheck.delete(actorId);
        continue;
      }

      const take = this.awaitingHandoverAck(actorId)
        ? NO_CHUNKS_TO_TAKE
        : chunksEntered(before, now, at).slice(0, CHUNKS_STREAMED_PER_TICK);
      const reached = new Set<string>();
      for (const chunk of before ?? []) if (now.has(chunk)) reached.add(chunk);
      for (const chunk of take) reached.add(chunk);
      this.subscribed.set(actorId, reached);
      if (sameChunks(reached, now)) {
        this.subscriptionCentre.set(reached, centre);
        this.subscriptionsToCheck.delete(actorId);
      }

      burningChunks ??= this.burningChunks();
      const cells = handoverCellsJson(
        map,
        take,
        this.announcedActors.get(actorId) ?? NO_ACTORS,
        (x, y, z) => this.burning.get(cellAfflictionKey(x, y, z)),
        burningChunks,
      );
      if (cells === "") continue;
      const handover = this.nextHandover++;
      const payload = `${GROUND_ONLY_HEAD}${cells}${HANDOVER_TAIL_HEAD}${handover}}`;
      for (const ws of this.socketsOf(actorId)) {
        try {
          ws.send(payload);
        } catch {}
      }
      this.handoversInFlight.set(actorId, { handover, sentAtMs: this.now() });
    }
  }

  /**
   * One frame of new ground at a time, each sent only once the client has
   * answered the last. Every tick's patch queues behind whatever ground is
   * still on its way, and a step is confirmed in a tick's patch, so a player
   * on a slow link whose ground ran ahead of it could not walk until it drained.
   */
  private awaitingHandoverAck(actorId: string): boolean {
    const inFlight = this.handoversInFlight.get(actorId);
    if (!inFlight) return false;
    if (this.now() - inFlight.sentAtMs < HANDOVER_ACK_TIMEOUT_MS) return true;
    this.handoversInFlight.delete(actorId);
    return false;
  }

  private ackHandover(actorId: string, handover: number) {
    if (this.handoversInFlight.get(actorId)?.handover !== handover) return;
    this.handoversInFlight.delete(actorId);
  }

  private burningChunks(): Set<string> {
    const out = new Set<string>();
    for (const key of this.burning.keys()) {
      const { x, y, z } = parseCellAfflictionKey(key);
      out.add(`${z}:${chunkKeyFor(x, y)}`);
    }
    return out;
  }

  private broadcastPatch(actors: ActorSnapshot[], patch: SharedPatch): readonly string[] {
    const frame = this.frameFor(actors, patch);
    let shared: string | null = null;
    const payloads = new Map<string, string | null>();
    for (const [ws, actorId] of this.seated()) {
      if (this.silenced.has(actorId)) continue;

      let payload = payloads.get(actorId);
      if (payload === undefined) {
        const mine = this.scopedPatchFor(actorId, frame);
        if (mine === null) {
          payload = isEmptyPatch(patch)
            ? null
            : (shared ??= JSON.stringify({
                type: "patch",
                ...wholePatch(patch),
              }));
        } else {
          payload = isEmptyCut(mine) ? null : cutPayload(mine, frame);
        }
        payloads.set(actorId, payload);
      }
      if (payload === null) continue;
      try {
        ws.send(payload);
      } catch {}
    }
    return frame.changed.ids;
  }

  private frameFor(actors: ActorSnapshot[], patch: SharedPatch): TickFrame {
    const cut = ++this.cutCount;
    const chunkOf = new Array<string>(actors.length);
    const indexOf = new Map<string, number>();
    const bodies = columns(actors.length);
    const hidden = new Uint8Array(actors.length);
    let anyHidden = false;
    let concealed: Set<string> | null = null;
    const changedIds: string[] = [];
    const changedIndex: number[] = [];
    const changedWas: Array<Point | null> = [];
    const before = new Map<string, Point | null>();
    for (let i = 0; i < actors.length; i++) {
      const actor = actors[i]!;
      chunkOf[i] = chunkKeyFor(actor.x, actor.y);
      indexOf.set(actor.id, i);
      setColumn(bodies, i, actor);
      const was = this.bodiesAtLastCut.get(actor.id);
      if (actor.hidden) {
        hidden[i] = 1;
        anyHidden = true;
      }
      if (actor.hidden || was?.hidden) (concealed ??= new Set()).add(actor.id);
      if (!was) {
        changedIds.push(actor.id);
        changedIndex.push(i);
        changedWas.push(null);
        before.set(actor.id, null);
        this.bodiesAtLastCut.set(actor.id, {
          x: actor.x,
          y: actor.y,
          z: actor.z,
          cut,
          hidden: actor.hidden,
        });
        continue;
      }
      was.cut = cut;
      const moved = was.x !== actor.x || was.y !== actor.y || was.z !== actor.z;
      if (!moved && was.hidden === actor.hidden) continue;
      const from = { x: was.x, y: was.y, z: was.z };
      changedIds.push(actor.id);
      changedIndex.push(i);
      changedWas.push(was.hidden ? null : from);
      if (moved) before.set(actor.id, from);
      was.x = actor.x;
      was.y = actor.y;
      was.z = actor.z;
      was.hidden = actor.hidden;
    }
    for (const [id, was] of this.bodiesAtLastCut) {
      if (was.cut === cut) continue;
      if (was.hidden) (concealed ??= new Set()).add(id);
      const from = { x: was.x, y: was.y, z: was.z };
      changedIds.push(id);
      changedIndex.push(-1);
      changedWas.push(was.hidden ? null : from);
      before.set(id, from);
      this.bodiesAtLastCut.delete(id);
    }
    const changedWasColumns = columns(changedIds.length);
    changedWas.forEach((was, c) => setColumn(changedWasColumns, c, was));

    const cellCount = patch.cells.length;
    const cells: TickFrame["cells"] = {
      kind: new Uint8Array(cellCount),
      at: columns(cellCount),
      cx: new Int32Array(cellCount),
      cy: new Int32Array(cellCount),
      bodiesHere: new Uint8Array(cellCount),
      anyBody: new Uint8Array(cellCount),
      owner: new Array<string | null>(cellCount).fill(null),
      now: columns(cellCount),
      was: columns(cellCount),
      bodies: new Array<CellBody[] | null>(cellCount).fill(null),
    };
    const bodyIn = (id: string): CellBody => {
      const i = indexOf.get(id);
      const now = i === undefined ? null : { x: actors[i]!.x, y: actors[i]!.y, z: actors[i]!.z };
      return { id, now, was: before.has(id) ? before.get(id)! : now };
    };
    for (let i = 0; i < cellCount; i++) {
      const scoped = patch.cells[i]!;
      const { x, y, z, stack } = scoped.cell;
      setColumn(cells.at, i, scoped.cell);
      cells.cx[i] = chunkIndexOf(x);
      cells.cy[i] = chunkIndexOf(y);
      let here = 1;
      for (const placed of stack) {
        if (!placed.owner) continue;
        cells.anyBody[i] = 1;
        const k = indexOf.get(placed.owner);
        const body = k === undefined ? undefined : actors[k]!;
        if (!body || body.x !== x || body.y !== y || body.z !== z) here = 0;
      }
      if (concealed !== null && here === 1) {
        for (const placed of stack) if (placed.owner && concealed.has(placed.owner)) here = 0;
        for (const id of scoped.bodies) if (concealed.has(id)) here = 0;
      }
      cells.bodiesHere[i] = here;
      if (scoped.terrain) {
        cells.kind[i] = CELL_TERRAIN;
      } else if (scoped.bodies.length === 1) {
        const body = bodyIn(scoped.bodies[0]!);
        cells.kind[i] = CELL_ONE_BODY;
        cells.owner[i] = body.id;
        setColumn(cells.now, i, body.now);
        setColumn(cells.was, i, body.was);
      } else {
        cells.kind[i] = CELL_BODIES;
        cells.bodies[i] = scoped.bodies.map(bodyIn);
      }
    }

    const eventCount = patch.events.length;
    const events: TickFrame["events"] = {
      kind: new Uint8Array(eventCount),
      cx: new Int32Array(eventCount),
      cy: new Int32Array(eventCount),
      chunk: new Array<string | null>(eventCount).fill(null),
      actorId: new Array<string | null>(eventCount).fill(null),
      actor: new Int32Array(eventCount).fill(-1),
      onlyTo: new Array<string | null>(eventCount).fill(null),
      notTo: new Array<string | null>(eventCount).fill(null),
    };
    let concealing = false;
    for (let j = 0; j < eventCount; j++) {
      const audience = audienceOf(patch.events[j]!);
      if (audience.kind === "cell") {
        events.kind[j] = FOR_PLACE;
        events.chunk[j] = chunkKeyFor(audience.x, audience.y);
        events.cx[j] = chunkIndexOf(audience.x);
        events.cy[j] = chunkIndexOf(audience.y);
      } else {
        events.kind[j] = FOR_BODY;
        events.actorId[j] = audience.actorId;
        events.actor[j] = indexOf.get(audience.actorId) ?? -1;
      }
      if (!anyHidden) continue;
      const event = patch.events[j]!;
      if (event.kind === "damage") {
        const k = indexOf.get(event.targetId);
        if (k !== undefined && hidden[k] === 1) {
          events.onlyTo[j] = event.targetId;
          concealing = true;
        }
      } else if (event.kind === "left" || event.kind === "joined") {
        events.notTo[j] = event.actorId;
        concealing = true;
      }
    }

    const actorOf = (entries: ReadonlyArray<{ actorId: string }>) =>
      Int32Array.from(entries, (entry) => indexOf.get(entry.actorId) ?? -1);

    const nearCells = new NearIndex();
    const everywhereCells: number[] = [];
    for (let i = 0; i < cellCount; i++) {
      const cellKind = cells.kind[i]!;
      if (cellKind === CELL_TERRAIN) {
        everywhereCells.push(i);
      } else if (cellKind === CELL_ONE_BODY) {
        if (cells.now.has[i] === 1) {
          nearCells.add(cells.now.x[i]!, cells.now.y[i]!, cells.now.z[i]!, i);
        }
        if (cells.was.has[i] === 1) {
          nearCells.add(cells.was.x[i]!, cells.was.y[i]!, cells.was.z[i]!, i);
        }
      } else {
        for (const body of cells.bodies[i]!) {
          if (body.now !== null) nearCells.add(body.now.x, body.now.y, body.now.z, i);
          if (body.was !== null) nearCells.add(body.was.x, body.was.y, body.was.z, i);
        }
      }
    }
    const nearEvents = new NearIndex();
    const everywhereEvents: number[] = [];
    for (let j = 0; j < eventCount; j++) {
      const k = events.actor[j]!;
      if (events.kind[j] === FOR_BODY && k >= 0) {
        nearEvents.add(bodies.x[k]!, bodies.y[k]!, bodies.z[k]!, j);
      } else {
        everywhereEvents.push(j);
      }
    }
    const nearChanged = new NearIndex();
    for (let c = 0; c < changedIds.length; c++) {
      const i = changedIndex[c]!;
      if (i >= 0) nearChanged.add(bodies.x[i]!, bodies.y[i]!, bodies.z[i]!, c);
      if (changedWasColumns.has[c] === 1) {
        nearChanged.add(
          changedWasColumns.x[c]!,
          changedWasColumns.y[c]!,
          changedWasColumns.z[c]!,
          c,
        );
      }
    }

    return {
      actors,
      patch,
      chunkOf,
      indexOf,
      grid: new BodyGrid(actors),
      bodies,
      hidden,
      changed: { ids: changedIds, index: Int32Array.from(changedIndex), was: changedWasColumns },
      cells,
      events,
      concealing,
      entryActor: {
        hps: actorOf(patch.hps),
        carriedLights: actorOf(patch.carriedLights),
        outfits: actorOf(patch.outfits),
        statusIds: actorOf(patch.statusIds),
        pvp: actorOf(patch.pvp),
        extractions: actorOf(patch.extractions),
        castings: actorOf(patch.castings),
        aims: actorOf(patch.aims),
      },
      near: {
        cells: nearCells.seal(),
        everywhereCells: Int32Array.from(everywhereCells),
        events: nearEvents.seal(),
        everywhereEvents: Int32Array.from(everywhereEvents),
        changed: nearChanged.seal(),
        cellStamp: new Int32Array(cellCount),
        eventStamp: new Int32Array(eventCount),
        changedStamp: new Int32Array(changedIds.length),
        mark: 0,
      },
      json: {
        cells: new Fragments(patch.cells.map((scoped) => scoped.cell)),
        bare: new Fragments(
          patch.cells.map((scoped) => scoped.cell),
          (i) => {
            const cell = patch.cells[i]!.cell;
            return { ...cell, stack: visibleStack(cell.stack, NO_ACTORS) };
          },
        ),
        events: new Fragments(patch.events),
        hps: new Fragments(patch.hps),
        carriedLights: new Fragments(patch.carriedLights),
        outfits: new Fragments(patch.outfits),
        statusIds: new Fragments(patch.statusIds),
        pvp: new Fragments(patch.pvp),
        extractions: new Fragments(patch.extractions),
        castings: new Fragments(patch.castings),
        aims: new Fragments(patch.aims),
      },
      payloads: new TextByLists(),
    };
  }

  private scopedPatchFor(actorId: string, frame: TickFrame): Cut | null {
    const { patch } = frame;
    const chunks = this.subscribed.get(actorId) ?? NO_CHUNKS;
    const known = this.announcedActors.get(actorId) ?? NO_ACTORS;
    const at = this.session?.actorPosition(actorId) ?? null;

    const memo = this.lastCut.get(actorId);
    const last =
      memo !== undefined &&
      memo.cut === this.cutCount - 1 &&
      memo.known === known &&
      known !== NO_ACTORS
        ? memo
        : null;
    const stayed =
      last !== null &&
      at !== null &&
      last.at !== null &&
      samePoint(last.at, at) &&
      last.chunks === chunks;
    const self = stayed ? frame.indexOf.get(actorId) : undefined;
    const square =
      self !== undefined &&
      frame.bodies.x[self] === at!.x &&
      frame.bodies.y[self] === at!.y &&
      frame.bodies.z[self] === at!.z
        ? this.squareOf(chunks, at!)
        : null;
    const mark = square !== null ? ++frame.near.mark : 0;
    const { entered, departed, held, before } = stayed
      ? this.reachSinceLastCut(actorId, frame, at, chunks, known as Set<string>, mark)
      : this.reachFromScratch(actorId, frame, at, chunks, known);
    const lastAt = last === null ? undefined : last.at;
    if (memo) {
      memo.cut = this.cutCount;
      memo.at = at;
      memo.chunks = chunks;
      memo.known = held;
    } else {
      this.lastCut.set(actorId, { cut: this.cutCount, at, chunks, known: held });
    }

    if (square !== null) {
      return this.cutByDistance(
        actorId,
        frame,
        at!,
        square,
        mark,
        { entered, departed, held, before },
        chunks,
      );
    }

    const cut = emptyCut();
    let whole = entered === null && departed === null;

    const { kind, owner, now, was } = frame.cells;
    for (let i = 0; i < patch.cells.length; i++) {
      const cellKind = kind[i]!;
      if (
        (cellKind === CELL_ONE_BODY && owner[i] !== actorId && !mayHold(now, was, i, at, lastAt)) ||
        (cellKind === CELL_BODIES && !this.mayConcern(frame.cells.bodies[i]!, actorId, at, lastAt))
      ) {
        whole = false;
        continue;
      }
      const scoped = patch.cells[i]!;
      const mine = cellInScope(scoped, chunks, held, before);
      if (mine === scoped.cell) {
        cut.cells.push(i);
        continue;
      }
      whole = false;
      if (mine) cut.cells.push(mine);
    }

    const events = frame.events;
    for (let j = 0; j < patch.events.length; j++) {
      const audience = events.kind[j]!;
      const reaches =
        (audience === FOR_PLACE
          ? chunks.has(events.chunk[j]!)
          : holdsBody(frame, events.actorId[j]!, events.actor[j]!, actorId, at, held)) &&
        !(frame.concealing && concealedFrom(frame, j, actorId));
      if (reaches) cut.events.push(j);
      else whole = false;
    }

    for (const list of ENTRY_LISTS) {
      const entries = patch[list];
      const actorIndex = frame.entryActor[list];
      const mine = cut[list] as number[];
      for (let k = 0; k < entries.length; k++) {
        if (holdsBody(frame, entries[k]!.actorId, actorIndex[k]!, actorId, at, held)) {
          mine.push(k);
        } else {
          whole = false;
        }
      }
    }

    if (whole) return null;
    return this.withArrivals(cut, frame, entered, departed, held);
  }

  private withArrivals(
    cut: Cut,
    frame: TickFrame,
    entered: number[] | null,
    departed: string[] | null,
    held: ReadonlySet<string>,
  ): Cut {
    if (entered === null && departed === null) return cut;

    const arrivals = entered === null ? [] : entered.map((i) => frame.actors[i]!);
    cut.cells.push(...this.cellsOfChangedReach(arrivals, departed ?? [], held));
    /**
     * Arrivals first and departures last: a client ignores a `spawned` that
     * follows the same body's `walkStarted`, and an event after a `despawned`
     * undoes it.
     */
    cut.events = [
      ...arrivals.map((actor): MotionEvent => ({
        kind: "spawned",
        actorId: actor.id,
        at: {
          x: actor.x,
          y: actor.y,
          z: actor.z,
          stackIndex: actor.stackIndex,
        },
      })),
      ...cut.events,
      ...(departed ?? []).map((id): MotionEvent => ({ kind: "despawned", actorId: id })),
    ];
    cut.hps = [...currentHps(arrivals), ...cut.hps];
    cut.names = currentNames(arrivals);
    cut.appearances = currentAppearances(arrivals);
    cut.carriedLights = [...currentCarriedLights(arrivals), ...cut.carriedLights];
    cut.outfits = [...currentOutfits(arrivals), ...cut.outfits];
    cut.statusIds = [...currentStatusIds(arrivals), ...cut.statusIds];
    cut.pvp = [...currentPvp(arrivals), ...cut.pvp];
    cut.extractions = [...currentExtractions(arrivals), ...cut.extractions];
    cut.castings = [...currentCastings(arrivals), ...cut.castings];
    cut.aims = [...currentAims(arrivals), ...cut.aims];
    return cut;
  }

  private squareOf(chunks: ReadonlySet<string>, at: Point): { cx: number; cy: number } | null {
    if (this.subscriptionCentre.get(chunks as Set<string>) !== chunkKeyFor(at.x, at.y)) {
      return null;
    }
    return { cx: chunkIndexOf(at.x), cy: chunkIndexOf(at.y) };
  }

  private cutByDistance(
    actorId: string,
    frame: TickFrame,
    at: Point,
    square: { cx: number; cy: number },
    mark: number,
    { entered, departed, held, before }: Reach,
    chunks: ReadonlySet<string>,
  ): Cut | null {
    const { patch, cells, events, bodies, hidden, near } = frame;
    const inSquare = (cx: number, cy: number) =>
      Math.abs(cx - square.cx) <= INTEREST_REACH_CHUNKS &&
      Math.abs(cy - square.cy) <= INTEREST_REACH_CHUNKS;
    const holds = (id: string, index: number) =>
      id === actorId ||
      (index >= 0 &&
        hidden[index] === 0 &&
        withinBodyReachOf(at.x, at.y, at.z, bodies.x[index]!, bodies.y[index]!, bodies.z[index]!));

    const cut = emptyCut();
    let whole = entered === null && departed === null;

    const cellStamp = near.cellStamp;
    let cellsNear = near.cells.markWithinReach(at.x, at.y, at.z, cellStamp, mark);
    const everywhereCells = near.everywhereCells;
    for (let k = 0; k < everywhereCells.length; k++) {
      const i = everywhereCells[k]!;
      if (cellStamp[i] === mark) continue;
      cellStamp[i] = mark;
      cellsNear++;
    }
    if (cellsNear < patch.cells.length) whole = false;

    for (let i = 0; i < patch.cells.length; i++) {
      if (cellStamp[i] !== mark) continue;
      const cellKind = cells.kind[i]!;
      if (
        (cellKind === CELL_ONE_BODY &&
          cells.owner[i] !== actorId &&
          !mayHold(cells.now, cells.was, i, at, at)) ||
        (cellKind === CELL_BODIES && !this.mayConcern(cells.bodies[i]!, actorId, at, at))
      ) {
        whole = false;
        continue;
      }
      if (cells.bodiesHere[i] === 0) {
        const scoped = patch.cells[i]!;
        const mine = cellInScope(scoped, chunks, held, before);
        if (mine === scoped.cell) {
          cut.cells.push(i);
          continue;
        }
        whole = false;
        if (mine) cut.cells.push(mine);
        continue;
      }
      if (!inSquare(cells.cx[i]!, cells.cy[i]!)) {
        whole = false;
        continue;
      }
      if (
        cells.anyBody[i] === 0 ||
        withinBodyReachOf(at.x, at.y, at.z, cells.at.x[i]!, cells.at.y[i]!, cells.at.z[i]!)
      ) {
        cut.cells.push(i);
      } else {
        whole = false;
        cut.cells.push(-i - 1);
      }
    }

    const eventStamp = near.eventStamp;
    let eventsNear = near.events.markWithinReach(at.x, at.y, at.z, eventStamp, mark);
    const everywhereEvents = near.everywhereEvents;
    for (let k = 0; k < everywhereEvents.length; k++) {
      const j = everywhereEvents[k]!;
      if (eventStamp[j] === mark) continue;
      eventStamp[j] = mark;
      eventsNear++;
    }
    if (eventsNear < patch.events.length) whole = false;

    for (let j = 0; j < patch.events.length; j++) {
      if (eventStamp[j] !== mark) continue;
      const audience = events.kind[j]!;
      const reaches =
        (audience === FOR_PLACE
          ? inSquare(events.cx[j]!, events.cy[j]!)
          : holds(events.actorId[j]!, events.actor[j]!)) &&
        !(frame.concealing && concealedFrom(frame, j, actorId));
      if (reaches) cut.events.push(j);
      else whole = false;
    }

    for (const list of ENTRY_LISTS) {
      const entries = patch[list];
      const actorIndex = frame.entryActor[list];
      const mine = cut[list] as number[];
      for (let k = 0; k < entries.length; k++) {
        if (holds(entries[k]!.actorId, actorIndex[k]!)) mine.push(k);
        else whole = false;
      }
    }

    if (whole) return null;
    return this.withArrivals(cut, frame, entered, departed, held);
  }

  private reachSinceLastCut(
    actorId: string,
    frame: TickFrame,
    at: Point,
    chunks: ReadonlySet<string>,
    known: Set<string>,
    mark: number,
  ): Reach {
    const { actors, chunkOf, bodies, hidden } = frame;
    const { ids, index, was } = frame.changed;
    const whole = mark !== 0;
    const stamp = frame.near.changedStamp;
    if (whole) frame.near.changed.markWithinReach(at.x, at.y, at.z, stamp, mark);
    let entered: number[] | null = null;
    let departed: string[] | null = null;
    for (let c = 0; c < ids.length; c++) {
      if (whole && stamp[c] !== mark) continue;
      const id = ids[c]!;
      if (id === actorId) continue;
      const i = index[c]!;
      const isIn =
        i >= 0 &&
        hidden[i] === 0 &&
        withinBodyReachOf(at.x, at.y, at.z, bodies.x[i]!, bodies.y[i]!, bodies.z[i]!) &&
        (whole || chunks.has(chunkOf[i]!));
      const wasIn =
        was.has[c] === 1 &&
        withinBodyReachOf(at.x, at.y, at.z, was.x[c]!, was.y[c]!, was.z[c]!) &&
        (whole || known.has(id));
      if (isIn === wasIn) continue;
      if (isIn) (entered ??= []).push(i);
      else (departed ??= []).push(id);
    }
    if (departed !== null) for (const id of departed) known.delete(id);
    if (entered !== null) for (const i of entered) known.add(actors[i]!.id);
    return {
      entered,
      departed,
      held: known,
      before: departed === null ? NO_ACTORS : new Set(departed),
    };
  }

  private reachFromScratch(
    actorId: string,
    frame: TickFrame,
    at: Point | null,
    chunks: ReadonlySet<string>,
    known: ReadonlySet<string>,
  ): Reach {
    const { actors, chunkOf, bodies, hidden } = frame;
    const self = frame.indexOf.get(actorId);
    const whole = at !== null && this.squareOf(chunks, at) !== null;
    const inReach: number[] = [];
    if (at !== null) {
      for (const i of frame.grid.near(at)) {
        if (i === self) continue;
        if (hidden[i] === 1) continue;
        if (whole || chunks.has(chunkOf[i]!)) inReach.push(i);
      }
    }
    if (self !== undefined) inReach.push(self);

    let entered: number[] | null = null;
    for (const i of inReach) if (!known.has(actors[i]!.id)) (entered ??= []).push(i);
    const heldCount = self !== undefined ? inReach.length : inReach.length + 1;
    /** With no arrivals every held body is already known, so equal sizes mean nobody left. */
    if (entered === null && heldCount === known.size && known.has(actorId)) {
      return { entered: null, departed: null, held: known, before: known };
    }

    let departed: string[] | null = null;
    for (const id of known) {
      if (id === actorId) continue;
      const i = frame.indexOf.get(id);
      if (
        i !== undefined &&
        at !== null &&
        hidden[i] === 0 &&
        withinBodyReachOf(at.x, at.y, at.z, bodies.x[i]!, bodies.y[i]!, bodies.z[i]!) &&
        (whole || chunks.has(chunkOf[i]!))
      ) {
        continue;
      }
      (departed ??= []).push(id);
    }
    entered?.sort((a, b) => a - b);
    const held = known === NO_ACTORS ? new Set<string>() : (known as Set<string>);
    if (departed !== null) for (const id of departed) held.delete(id);
    if (entered !== null) for (const i of entered) held.add(actors[i]!.id);
    held.add(actorId);
    if (held !== known) this.announcedActors.set(actorId, held);
    return {
      entered,
      departed,
      held,
      before: departed === null ? NO_ACTORS : new Set(departed),
    };
  }

  private mayConcern(
    bodies: readonly CellBody[],
    actorId: string,
    at: Point | null,
    lastAt: Point | null | undefined,
  ): boolean {
    for (const body of bodies) {
      if (body.id === actorId) return true;
      const now = body.now;
      if (now !== null && at !== null && withinBodyReach(at, now.x, now.y, now.z)) return true;
      if (lastAt === undefined) return true;
      const was = body.was;
      if (was !== null && lastAt !== null && withinBodyReach(lastAt, was.x, was.y, was.z)) {
        return true;
      }
    }
    return false;
  }

  private cellsOfChangedReach(
    arrivals: ActorSnapshot[],
    departed: string[],
    held: ReadonlySet<string>,
  ): CellPatch[] {
    const session = this.session;
    if (!session) return [];
    const map = session.getMap();
    const out: CellPatch[] = [];
    const at = (x: number, y: number, z: number) => {
      out.push(this.cellPatch(x, y, z, visibleStack(getStack(map, x, y, z), held)));
    };
    for (const actor of arrivals) at(actor.x, actor.y, actor.z);
    for (const id of departed) {
      const where = session.actorPosition(id);
      if (where) at(where.x, where.y, where.z);
    }
    return out;
  }

  private broadcast(message: ServerMessage) {
    const payload = JSON.stringify(message);
    const anySilenced = this.silenced.size > 0;
    for (const ws of this.ctx.getWebSockets()) {
      if (anySilenced && this.isSilenced(ws)) continue;
      try {
        ws.send(payload);
      } catch {}
    }
  }

  private isSilenced(ws: GameSocket): boolean {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    return attachment ? this.silenced.has(attachment.actorId) : false;
  }
}
