import type { WeatherArea } from "../lib/weatherAreas";
import type { WeatherKind } from "../lib/weather";
import { areaBurstEffects } from "../game/area";
import {
  BARE,
  isBare,
  readAppearance,
  readOutfit,
  type HumanAppearance,
  type Outfit,
} from "../lib/humanSprite";
import { slideDurationMs, slideStillShoving } from "../game/push";
import {
  DAMAGE_NUMBER_LIFETIME_MS,
  FALL_MS_PER_HEIGHT,
  NOISE_LIFETIME_MS,
  PLAYER_TILE_ID,
  STRIKE_DURATION_MS,
  WALK_DURATION_MS,
} from "../game/constants";
import {
  incapacitated,
  rooted,
  inCombat,
  UNKNOWN_REMAINING_MS,
  type StatusInstance,
  walkSpeedPercentFrom,
} from "../game/statuses";
import { combatantOf, type Combatant, mayHarm } from "../game/pvp";
import {
  ageEffects,
  ageFlights,
  beginEffect,
  type FlightEffect,
  flightDurationMs,
  type ProjectileFlight,
} from "../game/projectile";
import { resolveProjectile } from "../lib/projectile";

import {
  MAX_HELD_TRANSITIONS,
  MAX_TRANSITION_MS,
  type HeldTransition,
  type TileTransitionNote,
} from "../lib/tileTransition";
import type { StrikeState } from "../game/strike";
import {
  actorDirection,
  actorStillAt,
  findActorAnywhere,
  findActorNear,
  type ActorLocation,
} from "../game/actors";
import type { Conversation, TalkAction } from "../game/dialogRuntime";
import { isRuneSlot } from "../lib/kit";
import {
  atRuneForge,
  BELT_CLOSED_NOTICE,
  canConsumeFrom,
  canTalkFrom,
  canDropAt,
  canEquipFrom,
  canPickUpFrom,
  canPushFrom,
  canClaimRewardFrom,
  canSwitchFrom,
  canAddStatusFrom,
  canRemoveStatusFrom,
  canSetSpawnFrom,
  canTeleportFrom,
  type ObjectRef,
} from "../game/affordances";
import { canBeginExtract, type Extraction, type ExtractionProgress } from "../game/extract";
import { type Progress, windProgress } from "../game/progress";
import { gravityPullOn } from "../game/gravity";
import { boostedMasteries, type Equipment, emptyEquipment } from "../game/equipment";
import type { DeathCost } from "../game/deathCost";
import { type Attributes, attributesOf } from "../game/attributes";
import {
  castability,
  castableSpells,
  type CastContext,
  type CasterPoint,
  type CastPoint,
  type CastProgress,
  type CastSlot,
  type SpellButton,
} from "../game/casting";
import { castRefusalNotice } from "../game/notices";
import { NOTICE_LIFETIME_MS } from "../render/notifications";
import { masteriesFromXp, type MasteryXp } from "../lib/mastery";
import { type NaturalSpell, resolveBattler } from "../lib/battler";
import type { StatusDef } from "../lib/status";
import { itemInSlot, portionOf, type SlotRef } from "../game/itemMoves";
import {
  applyDepotMove,
  applyPileSplit,
  bindingRefusal,
  NO_DEPOTS,
  type Depots,
} from "../game/depot";
import { soulboundRefusal } from "../game/binding";
import type { ConsumeSource } from "../game/itemUse";
import { canCraftFrom } from "../game/craft";
import { resolveConsumable } from "../lib/item";
import { moveEntity, setEntityDirection } from "../game/mapMutations";
import { chooseStep } from "../game/stepping";
import type {
  ActorSnapshot,
  ChatBubble,
  DamageNumber,
  FallState,
  NoiseEmission,
  GameInput,
  GameSnapshot,
  PlaySession,
  WalkState,
} from "../game/GameSession";
import {
  groundWalkSpeedPercent,
  standingAbs,
  stepDurationMs,
  walkDurationMsFor,
} from "../game/movement";
import { STRIKE_RECOVERY_STEPS, strikeRecoveryMs } from "../game/combat";
import { DEFAULT_PLAY_MINUTES, type MinutesOfDay } from "../lib/clock";
import {
  absoluteStandingElevation,
  chunkKeyFor,
  chunkifyMap,
  dropChunks,
  emptyMap,
  getChunk,
  getStack,
  presentLevels,
  isPlayerBody,
  setStacks,
} from "../lib/mapData";
import type { ChunkCells, Coord, Direction, FlatMapFile, MapFile, TileDef } from "../lib/types";
import { parseCoordKey } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import {
  CHAT_ARRIVAL_JITTER_MS,
  CHAT_LIFETIME_MS,
  CHAT_MIN_INTERVAL_MS,
  MAX_CHATS_PER_CELL,
  sanitizeChatText,
} from "./chat";
import { MAX_COMMAND_LENGTH, isCommand, type CommandReply } from "../game/commands";
import { SOCKET_OPEN, type ClientSocket } from "./socket";
import {
  parseServerMessage,
  type CellPatch,
  type ClientMessage,
  type CarriedLightsPatch,
  type OutfitPatch,
  type AppearancePatch,
  type AfflictedPatch,
  type StatusIdsPatch,
  type PvpPatch,
  type AimPatch,
  type CastingPatch,
  type ExtractionPatch,
  type HpPatch,
  type NamePatch,
  type MotionEvent,
  type ServerMessage,
  MAX_STEPS_AHEAD,
} from "./protocol";
import { ActorCells } from "./actorCells";
import { chunksOutOfReach } from "./interest";

type LiveChat = ChatBubble & { elapsedMs: number; heardAtMs: number };

type HeardNoise = NoiseEmission & { heardAtMs: number };

type HeardNotice = { text: string; heardAtMs: number };

/**
 * The render loop stops while the tab is hidden, so frame time alone would start
 * every line heard in the background at zero when the tab comes back. Taking the
 * larger of frame time and time since arrival expires those lines on schedule.
 */
function ageSinceHeard(line: { elapsedMs: number; heardAtMs: number }, dtMs: number, atMs: number) {
  line.elapsedMs = Math.max(line.elapsedMs + dtMs, atMs - line.heardAtMs);
}

/** A line already hung over our own head, waiting for the server's copy of it to swallow. */
type Echo = { text: string; elapsedMs: number };

type RemoteMotion = {
  walk: WalkState | null;
  fall: FallState | null;
  slide: {
    object: ObjectRef;
    from: { x: number; y: number; z: number };
    count: number;
    dropUnits: number;
    elapsedMs: number;
  } | null;
  strike: StrikeState | null;
  lastSeen: (Coord & { stackIndex: number }) | null;
};

type PredictedStep = {
  seq: number;
  to: Coord;
  direction: Direction;
  landed: boolean;
  waitedMs: number;
  durationMs: number;
};

const MAX_PREDICTED_STEPS = MAX_STEPS_AHEAD;

export const STEP_CONFIRM_GRACE_MS = 2_000;

export const COMMAND_REPLY_TIMEOUT_MS = 10_000;

type AwaitedReply = {
  resolve: (reply: CommandReply) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class RemoteSession implements PlaySession {
  private serverMap: MapFile = emptyMap();
  private map: MapFile = emptyMap();
  private actorCells = new ActorCells();
  private readonly tilesById: Record<string, TileDef>;
  private selfId = "";
  private serverMinutesOfDay: MinutesOfDay = DEFAULT_PLAY_MINUTES;
  private readonly motions = new Map<string, RemoteMotion>();
  private pending: PredictedStep[] = [];
  private nextStepSeq = 0;
  private stepChain = 0;
  private held: GameInput = { directions: [] };
  private facing: Direction | null = null;
  private attackRecoveryMs = 0;
  private serverSeen: ActorLocation | null = null;
  private reachCentre: string | null = null;
  private dropsGroundOutOfReach = false;
  private chats: LiveChat[] = [];
  private nextChatId = 0;
  private echoes: Echo[] = [];
  private lastSaidAtMs: number | null = null;
  private noises: HeardNoise[] = [];
  private readonly hps = new Map<string, { hp: number; maxHp: number; rating: number }>();
  private readonly names = new Map<string, string>();
  private readonly carriedLights = new Map<string, string[]>();
  private readonly outfits = new Map<string, Outfit>();
  private readonly appearances = new Map<string, HumanAppearance>();
  private readonly statusesById = new Map<string, StatusInstance[]>();
  private readonly extractionsById = new Map<string, ExtractionProgress>();
  private readonly pvpOn = new Set<string>();
  private readonly castingsById = new Map<string, CastProgress>();
  private readonly aimsById = new Map<string, string>();
  private equipment: Equipment = emptyEquipment();
  private depots: Depots = NO_DEPOTS;
  private spellCooldowns: Readonly<Record<string, number>> = {};
  private pendingNotices: HeardNotice[] = [];
  private tags: readonly string[] = NO_TAGS;
  private spawnAt: Coord | null = null;
  private conversation: Conversation | null = null;
  private extracting: Extraction | null = null;
  private nextBlow: Progress | null = null;
  private masteryXp: MasteryXp = {};
  private damage: DamageNumber[] = [];
  private projectiles: ProjectileFlight[] = [];
  private flightEffects: FlightEffect[] = [];
  private transitions: Array<{ note: TileTransitionNote; heardAtMs: number }> = [];
  private targetId: string | null = null;
  private attacking = false;
  private lastSelf: ActorSnapshot | null = null;
  private ready = false;
  private onReady: (() => void) | null = null;
  private dead = false;
  private death: DeathCost | null = null;
  private diedAway = false;
  private onDead: ((dead: boolean) => void) | null = null;
  private onRestarting: ((inMs: number | null) => void) | null = null;
  private onOutdated: ((serverVersion: number) => void) | null = null;
  private players: number | null = null;
  private onPlayers: ((count: number | null) => void) | null = null;
  private hidden = false;
  private onHidden: ((hidden: boolean) => void) | null = null;
  private onClockSet: ((minutes: MinutesOfDay) => void) | null = null;
  private serverWeather: WeatherKind = "clear";
  private onWeatherSet: ((weather: WeatherKind) => void) | null = null;
  private serverWeatherAreas: WeatherArea[] = [];
  private onWeatherAreasSet: ((areas: WeatherArea[]) => void) | null = null;
  private nextRequestId = 0;
  private readonly awaitingReplies = new Map<number, AwaitedReply>();
  private onServerMessage: ((message: ServerMessage) => void) | null = null;

  constructor(
    private readonly socket: ClientSocket,
    tiles: TileDef[],
    private readonly statusDefs: Record<string, StatusDef> = {},
    private readonly now: () => number = () => performance.now(),
  ) {
    this.tilesById = tilesByIdFromList(tiles);
    socket.addEventListener("message", this.onMessage);
  }

  /**
   * Off by default because a bot routes to places it remembers across the
   * board it holds, and a dropped chunk reads as ground with no floor.
   */
  setDropsGroundOutOfReach(on: boolean) {
    this.dropsGroundOutOfReach = on;
  }

  setOnReady(cb: (() => void) | null) {
    this.onReady = cb;
    if (this.ready) cb?.();
  }

  isReady(): boolean {
    return this.ready;
  }

  setOnRestarting(cb: ((inMs: number | null) => void) | null) {
    this.onRestarting = cb;
  }

  setOnOutdated(cb: ((serverVersion: number) => void) | null) {
    this.onOutdated = cb;
  }

  setOnDead(cb: ((dead: boolean) => void) | null) {
    this.onDead = cb;
    cb?.(this.dead);
  }

  isDead(): boolean {
    return this.dead;
  }

  deathCost(): DeathCost | null {
    return this.death;
  }

  wasAwayForDeath(): boolean {
    return this.diedAway;
  }

  /**
   * Returns whether the server was asked. A death the `hello` reported has
   * already been reborn from, so there is nothing to wait for and the screen
   * comes down here.
   */
  rebirth(): boolean {
    if (!this.dead) return false;
    if (this.diedAway) {
      this.clearDeath();
      return false;
    }
    this.send({ type: "rebirth" });
    return true;
  }

  setOnPlayers(cb: ((count: number | null) => void) | null) {
    this.onPlayers = cb;
    if (this.ready) cb?.(this.players);
  }

  playerCount(): number | null {
    return this.players;
  }

  setOnHidden(cb: ((hidden: boolean) => void) | null) {
    this.onHidden = cb;
    cb?.(this.hidden);
  }

  setHidden(enabled: boolean) {
    this.send({ type: "hidden", enabled });
  }

  private setHiddenState(hidden: boolean) {
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    this.onHidden?.(hidden);
  }

  private clearDeath() {
    this.death = null;
    this.diedAway = false;
    this.setDead(false);
  }

  private setDead(dead: boolean) {
    if (dead === this.dead) return;
    this.dead = dead;
    this.onDead?.(dead);
  }

  private setPlayers(count: number | null) {
    if (count === this.players) return;
    this.players = count;
    this.onPlayers?.(count);
  }

  minutesOfDay(): MinutesOfDay {
    return this.serverMinutesOfDay;
  }

  setOnClockSet(cb: ((minutes: MinutesOfDay) => void) | null) {
    this.onClockSet = cb;
  }

  weather(): WeatherKind {
    return this.serverWeather;
  }

  setOnWeatherSet(cb: ((weather: WeatherKind) => void) | null) {
    this.onWeatherSet = cb;
  }

  weatherAreas(): WeatherArea[] {
    return this.serverWeatherAreas;
  }

  setOnWeatherAreasSet(cb: ((areas: WeatherArea[]) => void) | null) {
    this.onWeatherAreasSet = cb;
  }

  private setWeatherAreas(areas: WeatherArea[]) {
    this.serverWeatherAreas = areas;
    this.onWeatherAreasSet?.(areas);
  }

  private setWeather(weather: WeatherKind) {
    this.serverWeather = weather;
    this.onWeatherSet?.(weather);
  }

  setOnServerMessage(cb: ((message: ServerMessage) => void) | null) {
    this.onServerMessage = cb;
  }

  private setClock(minutes: MinutesOfDay) {
    this.serverMinutesOfDay = minutes;
    this.onClockSet?.(minutes);
  }

  dispose() {
    this.socket.removeEventListener("message", this.onMessage);
    for (const awaited of this.awaitingReplies.values()) {
      clearTimeout(awaited.timer);
      awaited.reject(new Error("the session closed before the command was answered"));
    }
    this.awaitingReplies.clear();
  }

  private onMessage = (event: { data: unknown }) => {
    if (typeof event.data !== "string") return;
    const message = parseServerMessage(event.data);
    if (!message) return;
    this.onServerMessage?.(message);

    if (message.type === "serverRestarting") {
      this.onRestarting?.(message.inMs ?? null);
      return;
    }

    if (message.type === "keepalive") {
      return;
    }

    if (message.type === "outdated") {
      this.onOutdated?.(message.serverVersion);
      return;
    }

    if (message.type === "clock") {
      this.setClock(message.minutesOfDay);
      return;
    }

    if (message.type === "weather") {
      this.setWeather(message.weather);
      return;
    }

    if (message.type === "weatherAreas") {
      this.setWeatherAreas(message.areas);
      return;
    }

    if (message.type === "players") {
      this.setPlayers(message.playerCount);
      return;
    }

    if (message.type === "hello") {
      this.selfId = message.selfId;
      this.setClock(message.minutesOfDay);
      this.setWeather(message.weather);
      this.setWeatherAreas(message.weatherAreas);
      this.serverMap = chunkifyMap(message.map as FlatMapFile);
      this.actorCells = ActorCells.of(this.serverMap);
      this.map = this.serverMap;
      this.discardPending();
      this.attackRecoveryMs = 0;
      this.facing = null;
      this.serverSeen = null;
      this.reachCentre = null;
      this.lastSelf = null;
      this.motions.clear();
      this.chats = [];
      this.echoes = [];
      this.damage = [];
      this.projectiles = [];
      this.flightEffects = [];
      this.transitions = [];
      this.targetId = null;
      if (this.attacking) this.send({ type: "attackMode", enabled: true });
      this.hps.clear();
      this.carriedLights.clear();
      this.outfits.clear();
      this.statusesById.clear();
      this.pvpOn.clear();
      this.extractionsById.clear();
      this.castingsById.clear();
      this.aimsById.clear();
      this.equipment = message.equipment;
      this.depots = message.depots;
      this.spellCooldowns = {};
      this.tags = message.tags;
      this.spawnAt = message.spawnAt;
      this.setExtracting(message.extracting);
      this.nextBlow = message.nextBlow ? { ...message.nextBlow } : null;
      this.masteryXp = message.masteryXp;
      this.statuses = message.statuses.map((patch) => ({
        defId: patch.defId,
        remainingMs: patch.remainingMs,
        durationMs: patch.durationMs,
        sinceEffectMs: 0,
      }));
      for (const id of message.actorIds) this.motions.set(id, emptyMotion());
      this.names.clear();
      this.applyNames(message.names);
      this.appearances.clear();
      this.applyAppearances(message.appearances);
      this.applyHps(message.hps);
      this.applyCarriedLights(message.carriedLights);
      this.applyOutfits(message.outfits);
      this.applyStatusIds(message.statusIds);
      this.applyPvp(message.pvp);
      this.applyExtractions(message.extractions);
      this.applyCastings(message.castings);
      this.applyAims(message.aims);
      this.resetAfflicted(message.afflicted);
      this.setPlayers(message.playerCount ?? null);
      this.death = message.diedAway ?? null;
      this.diedAway = message.diedAway !== undefined;
      this.setDead(this.diedAway);
      this.ready = true;
      this.onReady?.();
      return;
    }

    if (message.type === "chat") {
      if (this.swallowEcho(message)) return;
      this.hangChat(message);
      return;
    }

    if (message.type === "noise") {
      this.noises.push({
        id: message.id,
        text: message.text,
        ...(message.style ? { style: message.style } : {}),
        x: message.x,
        y: message.y,
        z: message.z,
        stackIndex: message.stackIndex,
        elapsedMs: 0,
        heardAtMs: this.now(),
      });
      return;
    }

    if (message.type === "stepRejected") {
      this.rollBackFrom(message.seq);
      return;
    }

    if (message.type === "tags") {
      this.tags = message.tags;
      return;
    }

    if (message.type === "spawnPoint") {
      this.spawnAt = message.at;
      return;
    }

    if (message.type === "conversation") {
      this.conversation = message.conversation;
      return;
    }

    if (message.type === "extracting") {
      this.setExtracting(message.extracting);
      return;
    }

    if (message.type === "nextBlow") {
      this.nextBlow = message.nextBlow ? { ...message.nextBlow } : null;
      return;
    }

    if (message.type === "notice") {
      this.pendingNotices.push({ text: message.text, heardAtMs: this.now() });
      return;
    }

    if (message.type === "commandReply") {
      const awaited = this.awaitingReplies.get(message.requestId);
      if (!awaited) return;
      this.awaitingReplies.delete(message.requestId);
      clearTimeout(awaited.timer);
      awaited.resolve(message.reply);
      return;
    }

    if (message.type === "hidden") {
      this.setHiddenState(message.on);
      return;
    }

    if (message.type === "masteries") {
      this.masteryXp = message.masteryXp;
      return;
    }

    if (message.type === "died") {
      this.death = message.cost;
      this.diedAway = false;
      this.equipment = message.equipment;
      if (message.masteryXp) this.masteryXp = message.masteryXp;
      this.spellCooldowns = {};
      this.held = { directions: [] };
      this.discardPending();
      this.attackRecoveryMs = 0;
      this.statuses = NO_STATUSES;
      this.setDead(true);
      return;
    }

    if (message.type === "equipment") {
      this.equipment = message.equipment;
      this.spellCooldowns = message.spellCooldowns;
      return;
    }

    if (message.type === "depots") {
      this.depots = message.depots;
      return;
    }

    if (message.type === "statuses") {
      this.statuses = message.statuses.map((patch) => ({
        defId: patch.defId,
        remainingMs: patch.remainingMs,
        durationMs: patch.durationMs,
        sinceEffectMs: 0,
      }));
      return;
    }

    const leaving = this.applyCells(message.cells);
    this.applyNames(message.names);
    this.applyAppearances(message.appearances);
    this.applyHps(message.hps);
    this.applyCarriedLights(message.carriedLights);
    this.applyOutfits(message.outfits);
    this.applyStatusIds(message.statusIds);
    this.applyPvp(message.pvp);
    this.applyExtractions(message.extractions);
    this.applyCastings(message.castings);
    this.applyAims(message.aims);
    const back = rejoined(message.events);
    for (const event of message.events) {
      if (event.kind === "left" && back.has(event.actorId)) continue;
      this.applyEvent(event);
    }
    this.forgetDeparted(leaving);
    if (this.dropsGroundOutOfReach && message.cells.length) this.dropOutOfReach();
    this.rebuildPredicted();
    if (message.handover !== undefined)
      this.send({ type: "handoverAck", handover: message.handover });
  };

  private setExtracting(extracting: Extraction | null) {
    this.extracting = extracting ? { ...extracting } : null;
  }

  private statuses: readonly StatusInstance[] = NO_STATUSES;

  private applyNames(patches: NamePatch[]) {
    for (const patch of patches) this.names.set(patch.actorId, patch.name);
  }

  private applyHps(hps: HpPatch[]) {
    for (const patch of hps) {
      this.hps.set(patch.actorId, {
        hp: patch.hp,
        maxHp: patch.maxHp,
        rating: patch.rating,
      });
    }
  }

  private applyCarriedLights(patches: CarriedLightsPatch[]) {
    for (const patch of patches) {
      this.carriedLights.set(patch.actorId, patch.tileIds);
    }
  }

  private applyAppearances(patches: AppearancePatch[]) {
    for (const patch of patches) {
      const appearance = readAppearance(patch.appearance);
      if (appearance) this.appearances.set(patch.actorId, appearance);
      else this.appearances.delete(patch.actorId);
    }
  }

  private applyOutfits(patches: OutfitPatch[]) {
    for (const patch of patches) {
      const outfit = readOutfit(patch.outfit);
      if (isBare(outfit)) this.outfits.delete(patch.actorId);
      else this.outfits.set(patch.actorId, outfit);
    }
  }

  private readonly afflictedByCell = new Map<string, AfflictedPatch[]>();
  private afflicted: AfflictedPatch[] = [];

  private resetAfflicted(burning: AfflictedPatch[]) {
    this.afflictedByCell.clear();
    for (const one of burning) {
      const key = `${one.x},${one.y},${one.z}`;
      const entries = this.afflictedByCell.get(key);
      if (entries) entries.push(one);
      else this.afflictedByCell.set(key, [one]);
    }
    this.afflicted = [...this.afflictedByCell.values()].flat();
  }

  private applyAfflicted(cells: CellPatch[]) {
    let changed = false;
    for (const cell of cells) {
      const key = `${cell.x},${cell.y},${cell.z}`;
      if (cell.afflicted?.length) {
        const { x, y, z } = cell;
        this.afflictedByCell.set(
          key,
          cell.afflicted.map((one) => ({ x, y, z, ...one })),
        );
        changed = true;
      } else if (this.afflictedByCell.delete(key)) {
        changed = true;
      }
    }
    if (changed) this.afflicted = [...this.afflictedByCell.values()].flat();
  }

  private applyStatusIds(patches: StatusIdsPatch[]) {
    for (const patch of patches) {
      this.statusesById.set(
        patch.actorId,
        patch.defIds.map((defId) => ({
          defId,
          remainingMs: UNKNOWN_REMAINING_MS,
          durationMs: UNKNOWN_REMAINING_MS,
          sinceEffectMs: 0,
        })),
      );
    }
  }

  private applyPvp(patches: PvpPatch[]) {
    for (const patch of patches) {
      if (patch.on) this.pvpOn.add(patch.actorId);
      else this.pvpOn.delete(patch.actorId);
    }
  }

  private applyExtractions(patches: ExtractionPatch[]) {
    for (const patch of patches) {
      if (patch.progress) {
        this.extractionsById.set(patch.actorId, { ...patch.progress });
      } else {
        this.extractionsById.delete(patch.actorId);
      }
    }
  }

  private applyAims(patches: AimPatch[]) {
    for (const patch of patches) {
      if (patch.targetId) this.aimsById.set(patch.actorId, patch.targetId);
      else this.aimsById.delete(patch.actorId);
    }
  }

  private applyCastings(patches: CastingPatch[]) {
    for (const patch of patches) {
      if (patch.progress) {
        this.castingsById.set(patch.actorId, { ...patch.progress });
      } else {
        this.castingsById.delete(patch.actorId);
      }
    }
  }

  private attributesOf(self: ActorSnapshot): Attributes | null {
    if (self.maxHp === null) return null;
    const bodyDef = this.tilesById[self.tileId];
    const authored = bodyDef ? resolveBattler(bodyDef) : null;
    if (!bodyDef || !authored) return null;
    return attributesOf({
      body: { ...authored, masteries: masteriesFromXp(this.masteryXp) },
      bodyDef,
      equipment: this.equipment,
      tilesById: this.tilesById,
      statuses: this.statuses,
      statusDefs: this.statusDefs,
      hp: self.hp,
    });
  }

  private incapacitated(): boolean {
    return incapacitated(this.statuses, this.statusDefs);
  }

  private ownWalkSpeedPercent(): number {
    return walkSpeedPercentFrom(this.statuses, this.statusDefs);
  }

  private applyCells(cells: CellPatch[]): readonly string[] {
    if (cells.length === 0) return NO_OWNERS;
    this.applyAfflicted(cells);
    const leaving = this.ownersLeaving(cells);
    this.actorCells.write(this.serverMap, cells);
    this.serverMap = setStacks(this.serverMap, cells);
    return leaving;
  }

  /**
   * The server stops patching a chunk once it leaves the reach, so what the
   * client still held there was a frozen copy that every sweep of the board
   * kept paying for.
   */
  private dropOutOfReach() {
    const at = this.find(this.serverMap, this.selfId, this.serverSeen);
    if (!at) return;
    const centre = chunkKeyFor(at.x, at.y);
    if (centre === this.reachCentre) return;
    this.reachCentre = centre;
    const far = chunksOutOfReach(this.serverMap, at.x, at.y);
    if (far.size === 0) return;
    const emptied = ownedCellsIn(this.serverMap, far);
    const leaving = this.ownersLeaving(emptied);
    this.actorCells.write(this.serverMap, emptied);
    this.serverMap = dropChunks(this.serverMap, far);
    this.forgetDeparted(leaving);
  }

  private ownersLeaving(cells: CellPatch[]): readonly string[] {
    const left = new Set<string>();
    for (const cell of cells) {
      for (const placed of getStack(this.serverMap, cell.x, cell.y, cell.z)) {
        if (placed.owner && placed.owner !== this.selfId) left.add(placed.owner);
      }
    }
    if (left.size === 0) return NO_OWNERS;
    for (const cell of cells) {
      for (const placed of cell.stack) {
        if (placed.owner) left.delete(placed.owner);
      }
    }
    return left.size === 0 ? NO_OWNERS : [...left];
  }

  private forgetDeparted(leaving: readonly string[]) {
    for (const id of leaving) {
      if (!this.motions.has(id)) continue;
      if (this.actorCells.cellsOf(id)) continue;
      this.forgetActor(id);
    }
  }

  private forgetActor(id: string) {
    this.motions.delete(id);
    this.hps.delete(id);
    this.carriedLights.delete(id);
    this.outfits.delete(id);
    this.appearances.delete(id);
    this.statusesById.delete(id);
    this.pvpOn.delete(id);
    this.extractionsById.delete(id);
    this.castingsById.delete(id);
    this.aimsById.delete(id);
    if (this.targetId === id) this.targetId = null;
  }

  private applyEvent(event: MotionEvent) {
    if (event.kind === "joined") return;
    if (event.kind === "left") {
      this.forgetActor(event.actorId);
      return;
    }

    if (event.kind === "spawned") {
      if (!this.motions.has(event.actorId)) {
        const motion = emptyMotion();
        motion.lastSeen = event.at;
        this.motions.set(event.actorId, motion);
      }
      return;
    }

    if (event.kind === "despawned") {
      this.forgetActor(event.actorId);
      return;
    }

    if (event.kind === "damage") {
      this.damage.push({
        id: event.id,
        targetId: event.targetId,
        outcome: event.outcome,
        amount: event.amount,
        x: event.x,
        y: event.y,
        z: event.z,
        stackIndex: event.stackIndex,
        elapsedMs: 0,
      });
      return;
    }

    if (event.kind === "projectileFired") {
      const def = this.tilesById[event.tileId];
      const flies = resolveProjectile(def);
      if (!flies) return;
      const flight: ProjectileFlight = {
        id: event.id,
        tileId: event.tileId,
        from: event.from,
        to: event.to,
        ...(event.targetId ? { targetId: event.targetId } : {}),
        durationMs: flightDurationMs(event.from, event.to, flies),
        elapsedMs: 0,
        hit: event.hit,
      };
      this.projectiles.push(flight);
      beginEffect(flight, "appear", flight.from, def, this.flightEffects);
      return;
    }

    if (event.kind === "teleported") {
      this.motions.set(event.actorId, emptyMotion());
      if (event.actorId === this.selfId) {
        this.abandonPrediction();
        this.stepChain += 1;
      }
      return;
    }

    if (event.kind === "strikeStarted") {
      const striking = this.motions.get(event.actorId) ?? emptyMotion();
      this.motions.set(event.actorId, striking);
      striking.strike = {
        kind: event.strike,
        dx: event.dx,
        dy: event.dy,
        dElev: event.dElev,
        elapsedMs: 0,
      };
      return;
    }

    if (event.kind === "tileTransition") {
      const { kind: _kind, ...note } = event;
      this.holdTransition(note);
      return;
    }

    if (event.kind === "areaBurst") {
      this.flightEffects.push(...areaBurstEffects(event.id, event.cells, event.burst));
      return;
    }

    if (event.kind === "swung") {
      if (event.actorId !== this.selfId) return;
      const def = this.tilesById[PLAYER_TILE_ID];
      this.attackRecoveryMs = def
        ? strikeRecoveryMs(def)
        : WALK_DURATION_MS * STRIKE_RECOVERY_STEPS;
      this.facing = null;
      return;
    }

    if (event.actorId === this.selfId) {
      if (event.kind === "walkStarted" && this.pending.length > 0) return;
      this.abandonPrediction();
    }

    const motion = this.motions.get(event.actorId) ?? emptyMotion();
    this.motions.set(event.actorId, motion);

    if (event.kind === "walkStarted") {
      motion.walk = {
        from: event.from,
        to: event.to,
        direction: event.direction,
        elapsedMs: 0,
        durationMs: event.durationMs,
      };
    } else if (event.kind === "fallStarted") {
      motion.fall = {
        feetAbs: event.feetAbs,
        landingAbs: event.landingAbs,
        elapsedMs: 0,
      };
    } else {
      motion.slide = {
        object: event.object,
        from: event.from,
        count: event.count,
        dropUnits: event.dropUnits,
        elapsedMs: 0,
      };
    }
  }

  update(dtMs: number) {
    for (const [id, motion] of this.motions) {
      if (motion.walk) {
        motion.walk.elapsedMs = this.isPredicting(id)
          ? motion.walk.elapsedMs + dtMs
          : Math.min(motion.walk.durationMs, motion.walk.elapsedMs + dtMs);
      }
      const fall = motion.fall;
      if (fall && fall.feetAbs > fall.landingAbs) {
        fall.elapsedMs += dtMs;
        while (fall.elapsedMs >= FALL_MS_PER_HEIGHT) {
          fall.elapsedMs -= FALL_MS_PER_HEIGHT;
          const nextFeet = fall.feetAbs - 1;
          if (nextFeet <= fall.landingAbs) {
            fall.feetAbs = fall.landingAbs;
            fall.elapsedMs = 0;
            break;
          }
          fall.feetAbs = nextFeet;
        }
      }
      if (motion.slide) {
        motion.slide.elapsedMs += dtMs;
        if (motion.slide.elapsedMs >= slideDurationMs(motion.slide.dropUnits)) motion.slide = null;
      }
      if (motion.strike) {
        motion.strike.elapsedMs += dtMs;
        if (motion.strike.elapsedMs >= STRIKE_DURATION_MS) motion.strike = null;
      }
    }

    if (this.attackRecoveryMs > 0) {
      this.attackRecoveryMs = Math.max(0, this.attackRecoveryMs - dtMs);
    }
    this.windBars(dtMs);
    this.agePendingSteps(dtMs);
    this.advancePrediction();
    this.expireChats(dtMs);
    this.expireNoises(dtMs);
    this.expireDamage(dtMs);
    this.expireProjectiles(dtMs);
  }

  takeTransitions(): HeldTransition[] {
    const at = this.now();
    const taken: HeldTransition[] = [];
    for (const held of this.transitions) {
      const ageMs = at - held.heardAtMs;
      if (ageMs < MAX_TRANSITION_MS) taken.push({ note: held.note, ageMs });
    }
    this.transitions = [];
    return taken;
  }

  private holdTransition(note: TileTransitionNote) {
    const at = this.now();
    this.transitions = this.transitions.filter((held) => at - held.heardAtMs < MAX_TRANSITION_MS);
    this.transitions.push({ note, heardAtMs: at });
    if (this.transitions.length > MAX_HELD_TRANSITIONS) this.transitions.shift();
  }

  private windBars(dtMs: number) {
    if (this.extracting) windProgress(this.extracting, dtMs);
    if (this.nextBlow) windProgress(this.nextBlow, dtMs);
    for (const running of this.extractionsById.values()) {
      windProgress(running, dtMs);
    }
    for (const casting of this.castingsById.values()) {
      windProgress(casting, dtMs);
    }
  }

  private expireProjectiles(dtMs: number) {
    if (this.projectiles.length > 0) {
      this.projectiles = ageFlights(this.projectiles, dtMs, this.tilesById, this.flightEffects);
    }
    if (this.flightEffects.length > 0) {
      this.flightEffects = ageEffects(this.flightEffects, dtMs);
    }
  }

  private expireDamage(dtMs: number) {
    if (this.damage.length === 0) return;
    let expired = false;
    for (const number of this.damage) {
      number.elapsedMs += dtMs;
      if (number.elapsedMs >= DAMAGE_NUMBER_LIFETIME_MS) expired = true;
    }
    if (expired) {
      this.damage = this.damage.filter((number) => number.elapsedMs < DAMAGE_NUMBER_LIFETIME_MS);
    }
  }

  private advancePrediction() {
    for (let taken = 0; taken < MAX_PREDICTED_STEPS; taken++) {
      const carryMs = this.landPredictedStep();
      this.predictStep(carryMs ?? 0);
      if (carryMs === null) return;
    }
  }

  private isPredicting(id: string): boolean {
    if (id !== this.selfId) return false;
    const last = this.pending[this.pending.length - 1];
    return last ? !last.landed : false;
  }

  private agePendingSteps(dtMs: number) {
    const oldest = this.pending[0];
    if (!oldest) return;
    oldest.waitedMs += dtMs;
    if (oldest.waitedMs >= oldest.durationMs + STEP_CONFIRM_GRACE_MS) {
      this.abandonPrediction();
    }
  }

  private landPredictedStep(): number | null {
    const motion = this.motions.get(this.selfId);
    const walk = motion?.walk;
    if (!motion || !walk || walk.elapsedMs < walk.durationMs) return null;

    const step = this.pending.find((pending) => !pending.landed);
    if (!step) return null;

    const at = this.find(this.map, this.selfId, motion.lastSeen);
    if (!at) return null;

    const carryMs = walk.elapsedMs - walk.durationMs;

    this.map = moveEntity(this.map, at, step.to, step.direction, this.tilesById);
    step.landed = true;
    motion.walk = null;
    const stack = getStack(this.map, step.to.x, step.to.y, step.to.z);
    motion.lastSeen = { ...step.to, stackIndex: stack.length - 1 };
    return carryMs;
  }

  private predictStep(elapsedMs = 0) {
    if (this.held.directions.length === 0) return;

    const motion = this.motions.get(this.selfId);
    if (!motion || motion.walk || motion.fall || shoving(motion)) return;
    if (this.pending.length >= MAX_PREDICTED_STEPS) return;

    const def = this.tilesById[PLAYER_TILE_ID];
    if (!def) return;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return;

    if (gravityPullOn(this.map, loc, def, this.tilesById).kind === "fall") {
      return;
    }

    if (this.incapacitated()) return;

    const choice = chooseStep(this.map, loc, this.held, def, this.tilesById, (to) =>
      this.destinationTaken(to),
    );
    if (!choice) return;

    if (this.attackRecoveryMs > 0) return;

    this.face(loc, choice.facing);
    if (!choice.step) return;
    if (this.castingsById.get(this.selfId)) return;
    if (rooted(this.statuses, this.statusDefs)) return;

    const seq = this.nextStepSeq++;
    const durationMs = stepDurationMs(
      walkDurationMsFor(
        def,
        this.ownWalkSpeedPercent() + groundWalkSpeedPercent(this.map, loc, this.tilesById),
      ),
      choice.step.direction,
    );
    motion.walk = {
      from: { x: loc.x, y: loc.y, z: loc.z },
      to: choice.step.to,
      direction: choice.facing,
      elapsedMs,
      durationMs,
    };
    this.pending.push({
      seq,
      to: choice.step.to,
      direction: choice.facing,
      landed: false,
      waitedMs: 0,
      durationMs,
    });
    this.send({
      type: "step",
      seq,
      to: choice.step.to,
      chain: this.stepChain,
      preferDescend: Boolean(this.held.preferDescend),
    });
  }

  private face(loc: Coord & { stackIndex: number }, direction: Direction) {
    this.map = setEntityDirection(this.map, loc.x, loc.y, loc.z, loc.stackIndex, direction);
    if (this.facing === direction) return;
    this.facing = direction;
    this.send({ type: "face", direction });
  }

  private destinationTaken(to: Coord): boolean {
    for (const [id, motion] of this.motions) {
      if (id === this.selfId) continue;
      const other = motion.walk?.to;
      if (!other || other.x !== to.x || other.y !== to.y || other.z !== to.z) {
        continue;
      }
      const loc = this.locate(id, motion);
      if (loc && isPlayerBody(loc.placed)) continue;
      return true;
    }
    return false;
  }

  private rebuildPredicted() {
    const at = this.find(this.serverMap, this.selfId, this.serverSeen);
    this.serverSeen = at;

    if (!at) {
      this.discardPending();
      this.map = this.serverMap;
      return;
    }

    this.dropConfirmedSteps(at);

    let map = this.serverMap;
    let loc: Coord & { stackIndex: number } = at;
    for (const step of this.pending) {
      if (!step.landed) break;
      if (!actorStillAt(map, this.selfId, loc)) {
        this.abandonPrediction();
        return;
      }
      map = moveEntity(map, loc, step.to, step.direction, this.tilesById);
      const stack = getStack(map, step.to.x, step.to.y, step.to.z);
      loc = { ...step.to, stackIndex: stack.length - 1 };
    }

    if (this.facing) {
      map = setEntityDirection(map, loc.x, loc.y, loc.z, loc.stackIndex, this.facing);
    }
    this.map = map;
  }

  private dropConfirmedSteps(at: Coord) {
    while (this.pending.length > 0) {
      const step = this.pending[0]!;
      if (step.to.x !== at.x || step.to.y !== at.y || step.to.z !== at.z) return;
      this.pending.shift();
      if (!step.landed) {
        const motion = this.motions.get(this.selfId);
        if (motion) motion.walk = null;
      }
    }
  }

  private rollBackFrom(seq: number) {
    const at = this.pending.findIndex((step) => step.seq === seq);
    if (at < 0) return;
    this.discardPending(at);
    const motion = this.motions.get(this.selfId);
    if (motion) motion.walk = null;
    this.rebuildPredicted();
  }

  private abandonPrediction() {
    if (this.pending.length === 0) return;
    this.discardPending();
    const motion = this.motions.get(this.selfId);
    if (motion) motion.walk = null;
    this.map = this.serverMap;
  }

  /**
   * The server may still hold the discarded steps, or have them on the way. They
   * belong to the old chain, so the next step starts a new one, and the server
   * drops them rather than walking the body from a cell it is not in.
   */
  private discardPending(keep = 0) {
    if (this.pending.length <= keep) return;
    this.pending.length = keep;
    this.stepChain += 1;
  }

  private hangChat(chat: Omit<ChatBubble, "id">) {
    this.chats.push({
      ...chat,
      id: `chat-${this.nextChatId++}`,
      elapsedMs: 0,
      heardAtMs: this.now(),
    });
    this.evictOldestAtCell(chat);
  }

  /**
   * Matched by text rather than by author alone, because the server also speaks
   * in our own voice — a status taking hold, a mastery rising — and those lines
   * were never echoed.
   */
  private swallowEcho(chat: { actorId: string; text: string }): boolean {
    if (chat.actorId !== this.selfId) return false;
    const at = this.echoes.findIndex((echo) => echo.text === chat.text);
    if (at < 0) return false;
    this.echoes.splice(at, 1);
    return true;
  }

  private evictOldestAtCell(at: { x: number; y: number; z: number }) {
    const here = this.chats.filter((chat) => chat.x === at.x && chat.y === at.y && chat.z === at.z);
    if (here.length <= MAX_CHATS_PER_CELL) return;
    const doomed = new Set(here.slice(0, here.length - MAX_CHATS_PER_CELL));
    this.chats = this.chats.filter((chat) => !doomed.has(chat));
  }

  private expireChats(dtMs: number) {
    this.expireEchoes(dtMs);
    if (this.chats.length === 0) return;
    const atMs = this.now();
    let expired = false;
    for (const chat of this.chats) {
      ageSinceHeard(chat, dtMs, atMs);
      if (chat.elapsedMs >= CHAT_LIFETIME_MS) expired = true;
    }
    if (expired) {
      this.chats = this.chats.filter((chat) => chat.elapsedMs < CHAT_LIFETIME_MS);
    }
  }

  /** An echo the server never answered was dropped on its side; it must not swallow a later line. */
  private expireEchoes(dtMs: number) {
    if (this.echoes.length === 0) return;
    for (const echo of this.echoes) echo.elapsedMs += dtMs;
    this.echoes = this.echoes.filter((echo) => echo.elapsedMs < CHAT_LIFETIME_MS);
  }

  private expireNoises(dtMs: number) {
    if (this.noises.length === 0) return;
    const atMs = this.now();
    let expired = false;
    for (const noise of this.noises) {
      ageSinceHeard(noise, dtMs, atMs);
      if (noise.elapsedMs >= NOISE_LIFETIME_MS) expired = true;
    }
    if (expired) {
      this.noises = this.noises.filter((noise) => noise.elapsedMs < NOISE_LIFETIME_MS);
    }
  }

  say(typed: string) {
    const trimmed = typed.trim();
    if (trimmed.length === 0) return;
    if (isCommand(trimmed)) {
      this.command(trimmed).catch(ignoreUnanswered);
      return;
    }
    const text = sanitizeChatText(trimmed);
    if (!text || this.saidTooRecently()) return;
    if (this.socket.readyState !== SOCKET_OPEN) return;
    this.lastSaidAtMs = this.now();
    this.echoSaid(text);
    this.send({ type: "say", text });
  }

  /**
   * Stricter than the server by the jitter allowance: two lines sent just over
   * the interval apart can arrive just under it, and the server would drop a
   * line this side has already shown.
   */
  private saidTooRecently(): boolean {
    if (this.lastSaidAtMs === null) return false;
    return this.now() - this.lastSaidAtMs < CHAT_MIN_INTERVAL_MS + CHAT_ARRIVAL_JITTER_MS;
  }

  private echoSaid(text: string) {
    const motion = this.motions.get(this.selfId);
    const loc = motion && this.locate(this.selfId, motion);
    if (!loc) return;
    this.echoes.push({ text, elapsedMs: 0 });
    this.hangChat({
      actorId: this.selfId,
      tileId: loc.placed.tileId,
      name: this.names.get(this.selfId) ?? null,
      text,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
    });
  }

  /**
   * Resolves once the reply arrives, which the server sends after the board change
   * the command made, so the session already holds that change.
   */
  command(text: string): Promise<CommandReply> {
    const line = text.trim().slice(0, MAX_COMMAND_LENGTH);
    if (this.socket.readyState !== SOCKET_OPEN) {
      return Promise.reject(new Error(`not connected, so ${line} was not sent`));
    }

    const requestId = this.nextRequestId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.awaitingReplies.delete(requestId);
        reject(new Error(`${line} had no answer after ${COMMAND_REPLY_TIMEOUT_MS} ms`));
      }, COMMAND_REPLY_TIMEOUT_MS);
      this.awaitingReplies.set(requestId, { resolve, reject, timer });
      this.send({ type: "command", text: line, requestId });
    });
  }

  getMap(): MapFile {
    return this.map;
  }

  /**
   * `actorCells` holds the cells of `serverMap`, and the predicted `map` moves
   * only the player's own body, so only that body can be missing from its
   * indexed cell. A body indexed in more than one cell is swept for, which
   * returns the same copy `findActorAnywhere` always has.
   */
  private find(
    map: MapFile,
    id: string,
    lastSeen: (Coord & { stackIndex: number }) | null,
  ): ActorLocation | null {
    if (lastSeen) {
      const near = actorStillAt(map, id, lastSeen) ?? findActorNear(map, id, lastSeen);
      if (near) return near;
    }
    const cells = this.actorCells.cellsOf(id);
    if (!cells) return null;
    if (cells.size > 1) return findActorAnywhere(map, id);
    const [at] = cells.values();
    const stack = getStack(map, at!.x, at!.y, at!.z);
    const stackIndex = stack.findIndex((placed) => placed.owner === id);
    if (stackIndex >= 0) {
      return { x: at!.x, y: at!.y, z: at!.z, stackIndex, placed: stack[stackIndex]! };
    }
    return id === this.selfId && map !== this.serverMap ? findActorAnywhere(map, id) : null;
  }

  private locate(id: string, motion: RemoteMotion): ActorLocation | null {
    const found = this.find(this.map, id, motion.lastSeen);
    motion.lastSeen = found;
    if (found) {
      this.releaseArrivedWalk(motion, found);
      this.releaseLandedFall(motion, found);
    }
    return found;
  }

  private releaseArrivedWalk(motion: RemoteMotion, at: ActorLocation) {
    const from = motion.walk?.from;
    if (!from) return;
    if (at.x !== from.x || at.y !== from.y || at.z !== from.z) {
      motion.walk = null;
    }
  }

  private releaseLandedFall(motion: RemoteMotion, at: ActorLocation) {
    const fall = motion.fall;
    if (!fall || fall.feetAbs > fall.landingAbs) return;
    const footAbs = standingAbs(this.map, at.x, at.y, at.z, at.stackIndex, this.tilesById);
    if (footAbs <= fall.landingAbs) motion.fall = null;
  }

  private actorSnapshot(id: string, motion: RemoteMotion): ActorSnapshot | null {
    const loc = this.locate(id, motion);
    if (!loc) return null;

    const health = this.hps.get(id);

    return {
      id,
      tileId: loc.placed.tileId,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      direction: actorDirection(loc),
      walk: motion.walk,
      fall: motion.fall,
      walkProgress: motion.walk ? Math.min(1, motion.walk.elapsedMs / motion.walk.durationMs) : 0,
      fallProgress: motion.fall ? motion.fall.elapsedMs / FALL_MS_PER_HEIGHT : 0,
      slide: motion.slide,
      slideProgress: motion.slide
        ? Math.min(1, motion.slide.elapsedMs / slideDurationMs(motion.slide.dropUnits))
        : 0,
      strike: motion.strike,
      strikeProgress: motion.strike ? Math.min(1, motion.strike.elapsedMs / STRIKE_DURATION_MS) : 0,
      name: this.names.get(id) ?? null,
      hp: health?.hp ?? null,
      maxHp: health?.maxHp ?? null,
      rating: health?.rating ?? null,
      statuses: id === this.selfId ? this.statuses : (this.statusesById.get(id) ?? NO_STATUSES),
      carriedLights: this.carriedLights.get(id) ?? NO_CARRIED_LIGHTS,
      outfit: this.outfits.get(id) ?? BARE,
      appearance: this.appearances.get(id) ?? null,
      extracting: id === this.selfId ? this.extracting : (this.extractionsById.get(id) ?? null),
      casting: this.castingsById.get(id) ?? null,
      aiming: this.aimsById.get(id) ?? null,
      pvp: this.pvpOn.has(id),
      hidden: id === this.selfId && this.hidden,
    };
  }

  /** The player's own body, without building every other body's snapshot as well. */
  selfSnapshot(): ActorSnapshot | null {
    const motion = this.motions.get(this.selfId);
    return motion ? this.actorSnapshot(this.selfId, motion) : null;
  }

  getSnapshot(): GameSnapshot {
    const actors: ActorSnapshot[] = [];
    let self: ActorSnapshot | null = null;
    for (const [id, motion] of this.motions) {
      const snapshot = this.actorSnapshot(id, motion);
      if (!snapshot) continue;
      actors.push(snapshot);
      if (id === this.selfId) self = snapshot;
    }
    if (self) this.lastSelf = self;
    const mine = self ?? this.lastSelf ?? offscreenActor(this.selfId);

    return {
      map: this.map,
      self: mine,
      actors,
      targetId: this.targetId,
      attacking: this.attacking,
      equipment: this.equipment,
      tags: this.tags,
      spawnAt: this.spawnAt,
      conversation: this.conversation,
      extracting: this.extracting,
      nextBlow: this.nextBlow,
      masteryXp: this.masteryXp,
      attributes: this.attributesOf(mine),
      pvp: { on: mine.pvp, changeable: this.canSetPvp() },
      chats: this.chats,
      noises: this.noises,
      afflicted: this.afflicted,
      depots: this.depots,
      damage: this.damage,
      projectiles: this.projectiles,
      flightEffects: this.flightEffects,
    };
  }

  drainNotices(): string[] {
    if (this.pendingNotices.length === 0) return [];
    const atMs = this.now();
    const said = this.pendingNotices
      .filter((notice) => atMs - notice.heardAtMs < NOTICE_LIFETIME_MS)
      .map((notice) => notice.text);
    this.pendingNotices = [];
    return said;
  }

  setTarget(actorId: string | null) {
    if (actorId === this.targetId) return;
    this.targetId = actorId;
    this.send({ type: "target", actorId });
  }

  setAttackMode(enabled: boolean) {
    if (enabled === this.attacking) return;
    this.attacking = enabled;
    this.send({ type: "attackMode", enabled });
  }

  setPvp(enabled: boolean): boolean {
    if (!this.canSetPvp()) return false;
    this.send({ type: "pvp", enabled });
    return true;
  }

  private canSetPvp(): boolean {
    return !inCombat(this.statuses);
  }

  spells(): SpellButton[] {
    const context = this.castContext();
    return context ? castableSpells(context) : [];
  }

  beltOpen(): boolean {
    const loc = this.kitLocation();
    return loc != null && atRuneForge(this.map, this.tilesById, loc);
  }

  cast(slot: CastSlot): boolean {
    const context = this.castContext();
    if (!context) return false;

    const verdict = castability(context, slot);
    if (!verdict.ok) {
      const notice = castRefusalNotice(verdict.reason);
      if (notice) this.pendingNotices.push({ text: notice, heardAtMs: this.now() });
      return false;
    }

    this.send({ type: "cast", slot });
    return true;
  }

  cancelCast(): boolean {
    if (!this.castingsById.get(this.selfId)) return false;
    this.send({ type: "cancelCast" });
    return true;
  }

  private naturalSpells(tileId: string): readonly NaturalSpell[] {
    const def = this.tilesById[tileId];
    return (def ? resolveBattler(def)?.spells : null) ?? NO_SPELLS;
  }

  private castContext(): CastContext | null {
    const motion = this.motions.get(this.selfId);
    if (!motion) return null;
    const from = this.locate(this.selfId, motion);
    if (!from) return null;

    const targetMotion = this.targetId ? this.motions.get(this.targetId) : undefined;
    const to = this.targetId && targetMotion ? this.locate(this.targetId, targetMotion) : null;

    const masteries = masteriesFromXp(this.masteryXp);
    return {
      map: this.map,
      tilesById: this.tilesById,
      equipment: this.equipment,
      masteries,
      boosted: boostedMasteries(masteries, this.equipment, this.tilesById),
      caster: this.casterPoint(from, motion.walk?.to ?? null),
      casting: this.castingsById.get(this.selfId) ?? null,
      spells: this.naturalSpells(from.placed.tileId),
      spellCooldownsMs: this.spellCooldowns,
      target: to ? this.castPoint(to) : null,
      mayHarmTarget:
        to && this.targetId
          ? mayHarm(this.combatant(this.selfId, from), this.combatant(this.targetId, to))
          : true,
      incapacitated: this.incapacitated(),
    };
  }

  private casterPoint(from: ActorLocation, walkingTo: Coord | null): CasterPoint {
    const facing = actorDirection(from);
    const tileId = from.placed.tileId;
    if (!walkingTo) return { ...this.castPoint(from), facing, tileId };

    const { x, y, z } = walkingTo;
    const stack = getStack(this.map, x, y, z);
    return {
      x,
      y,
      z,
      stackIndex: stack.length,
      elevAbs: absoluteStandingElevation(z, stack, this.tilesById),
      facing,
      tileId,
    };
  }

  private combatant(id: string, loc: ActorLocation): Combatant {
    return combatantOf(
      {
        id,
        tileId: loc.placed.tileId,
        pvp: this.pvpOn.has(id),
      },
      this.tilesById,
    );
  }

  private castPoint(loc: ActorLocation): CastPoint {
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    return {
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      elevAbs: absoluteStandingElevation(loc.z, stack.slice(0, loc.stackIndex), this.tilesById),
    };
  }

  canInteract(ref: ObjectRef): boolean {
    if (this.incapacitated()) return false;
    const motion = this.motions.get(this.selfId);
    if (!motion) return false;
    if (motion.walk || motion.fall || shoving(motion)) return false;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return false;
    return (
      canClaimRewardFrom(
        this.map,
        this.tilesById,
        loc,
        ref,
        this.equipment,
        this.tags,
        this.hps.get(this.selfId)?.rating ?? null,
      ) ||
      this.canTeleport(loc, ref) ||
      canSwitchFrom(this.map, this.tilesById, loc, ref) ||
      canAddStatusFrom(this.map, this.tilesById, loc, ref) ||
      canRemoveStatusFrom(this.map, this.tilesById, loc, ref) ||
      canSetSpawnFrom(this.map, this.tilesById, loc, ref) ||
      canBeginExtract(this.map, this.tilesById, loc, this.equipment, ref, this.extracting) ||
      canEquipFrom(this.map, this.tilesById, loc, ref, this.equipment) ||
      canPickUpFrom(this.map, this.tilesById, loc, ref, this.equipment) ||
      canPushFrom(this.map, this.tilesById, loc, ref)
    );
  }

  private canTeleport(loc: ActorLocation, ref: ObjectRef): boolean {
    const travellerDef = this.tilesById[loc.placed.tileId];
    if (!travellerDef) return false;
    return canTeleportFrom(this.map, this.tilesById, loc, ref, travellerDef);
  }

  interact(ref: ObjectRef): boolean {
    if (!this.canInteract(ref)) return false;
    this.send({ type: "interact", ref });
    return true;
  }

  pickUp(ref: ObjectRef): boolean {
    if (this.incapacitated()) return false;
    const motion = this.motions.get(this.selfId);
    if (!motion) return false;
    if (motion.walk || motion.fall || shoving(motion)) return false;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return false;
    if (!canPickUpFrom(this.map, this.tilesById, loc, ref, this.equipment)) {
      return false;
    }
    this.send({ type: "pickUp", ref });
    return true;
  }

  equip(ref: ObjectRef): boolean {
    if (this.incapacitated()) return false;
    const motion = this.motions.get(this.selfId);
    if (!motion) return false;
    if (motion.walk || motion.fall || shoving(motion)) return false;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return false;
    if (!canEquipFrom(this.map, this.tilesById, loc, ref, this.equipment)) {
      return false;
    }
    this.send({ type: "equip", ref });
    return true;
  }

  consume(from: ConsumeSource): boolean {
    if (this.incapacitated()) return false;
    const motion = this.motions.get(this.selfId);
    if (!motion) return false;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return false;

    if (from.kind === "floor") {
      if (motion.walk || motion.fall || shoving(motion)) return false;
      if (!canConsumeFrom(this.map, this.tilesById, loc, from.ref)) return false;
    } else {
      const instance = itemInSlot(this.map, this.tilesById, loc, this.equipment, from.slot);
      const def = instance && this.tilesById[instance.tileId];
      if (!def || !resolveConsumable(def)) return false;
    }

    this.send({ type: "consume", from });
    return true;
  }

  talk(action: TalkAction): boolean {
    if (action.kind !== "close" && this.incapacitated()) return false;
    if (action.kind === "open") {
      const motion = this.motions.get(this.selfId);
      if (!motion || motion.walk || motion.fall || shoving(motion)) return false;
      const loc = this.locate(this.selfId, motion);
      if (!loc) return false;
      if (!canTalkFrom(this.map, this.tilesById, loc, action.ref)) return false;
    } else if (!this.conversation) {
      return false;
    }
    this.send({ type: "talk", action });
    return true;
  }

  craft(ref: ObjectRef, recipe: number): boolean {
    if (this.incapacitated()) return false;
    const motion = this.motions.get(this.selfId);
    if (!motion) return false;
    if (motion.walk || motion.fall || shoving(motion)) return false;
    const loc = this.locate(this.selfId, motion);
    if (!loc) return false;
    if (!canCraftFrom(this.map, this.tilesById, loc, this.equipment, ref, recipe)) {
      return false;
    }

    this.send({ type: "craft", ref, recipe });
    return true;
  }

  private kitLocation(): ActorLocation | null {
    if (this.incapacitated()) return null;
    const motion = this.motions.get(this.selfId);
    return (motion && this.locate(this.selfId, motion)) || null;
  }

  canMoveItem(from: SlotRef, to: SlotRef, count?: number): boolean {
    const loc = this.kitLocation();
    if (!loc) return false;
    const { map, tilesById, equipment, depots, selfId } = this;
    return applyDepotMove(map, tilesById, loc, equipment, depots, selfId, from, to, count) != null;
  }

  moveItem(from: SlotRef, to: SlotRef, count?: number): boolean {
    if (!this.canMoveItem(from, to, count)) {
      if ((isRuneSlot(from.kind) || isRuneSlot(to.kind)) && !this.beltOpen()) {
        this.pendingNotices.push({ text: BELT_CLOSED_NOTICE, heardAtMs: this.now() });
      }
      const refusal = this.bindingRefusalFor(from, to);
      if (refusal) this.pendingNotices.push({ text: refusal, heardAtMs: this.now() });
      return false;
    }
    this.send(
      count === undefined ? { type: "moveItem", from, to } : { type: "moveItem", from, to, count },
    );
    return true;
  }

  canSplitPile(slot: SlotRef, count: number): boolean {
    const loc = this.kitLocation();
    if (!loc) return false;
    const { map, tilesById, equipment, depots } = this;
    return applyPileSplit(map, tilesById, loc, equipment, depots, slot, count) != null;
  }

  splitPile(slot: SlotRef, count: number): boolean {
    if (!this.canSplitPile(slot, count)) return false;
    this.send({ type: "splitPile", slot, count });
    return true;
  }

  private bindingRefusalFor(from: SlotRef, to: SlotRef): string | null {
    const loc = this.kitLocation();
    if (!loc) return null;
    const { map, tilesById, equipment, depots, selfId } = this;
    return bindingRefusal(map, tilesById, loc, equipment, depots, selfId, from, to);
  }

  canDrop(from: SlotRef, to: Coord, count?: number): boolean {
    const loc = this.kitLocation();
    if (!loc) return false;
    const held = itemInSlot(this.map, this.tilesById, loc, this.equipment, from);
    const def = held && portionOf(held, count) && this.tilesById[held.tileId];
    if (!def) return false;
    if (soulboundRefusal(held, this.tilesById)) return false;
    return canDropAt(this.map, this.tilesById, loc, to, def);
  }

  drop(from: SlotRef, to: Coord, count?: number): boolean {
    const loc = this.kitLocation();
    const held = loc && itemInSlot(this.map, this.tilesById, loc, this.equipment, from);
    const refusal = soulboundRefusal(held ?? null, this.tilesById);
    if (refusal) {
      this.pendingNotices.push({ text: refusal, heardAtMs: this.now() });
      return false;
    }
    if (!this.canDrop(from, to, count)) return false;
    this.send(count === undefined ? { type: "drop", from, to } : { type: "drop", from, to, count });
    return true;
  }

  setInput(input: GameInput) {
    if (this.dead) return;
    this.held = {
      directions: [...input.directions],
      faceOnly: input.faceOnly,
      preferDescend: input.preferDescend,
    };
    this.predictStep();
  }

  private send(message: ClientMessage) {
    this.sendRaw(JSON.stringify(message));
  }

  private sendRaw(payload: string) {
    if (this.socket.readyState !== SOCKET_OPEN) return;
    this.socket.send(payload);
  }
}

/** A command typed in the chat is answered there by its notice; its reply is for callers that await it. */

function shoving(motion: RemoteMotion): boolean {
  return motion.slide != null && slideStillShoving(motion.slide.elapsedMs);
}

function ignoreUnanswered() {}

const NO_CARRIED_LIGHTS: string[] = [];

const NO_TAGS: readonly string[] = [];

const NO_STATUSES: readonly StatusInstance[] = [];

const NO_SPELLS: readonly NaturalSpell[] = [];

const NO_OWNERS: readonly string[] = [];

/**
 * Actors whose last `joined` or `left` in one patch is `joined`. A tab that drops
 * its socket and reconnects inside a tick is sent both, and the cells and hit
 * points in the same patch already describe it back, so its `left` must not
 * forget them.
 */
function rejoined(events: readonly MotionEvent[]): ReadonlySet<string> {
  let back: Set<string> | null = null;
  for (const event of events) {
    if (event.kind === "joined") (back ??= new Set()).add(event.actorId);
    else if (event.kind === "left") back?.delete(event.actorId);
  }
  return back ?? NO_ACTOR_IDS;
}

const NO_ACTOR_IDS: ReadonlySet<string> = new Set();

function emptyMotion(): RemoteMotion {
  return { walk: null, fall: null, slide: null, strike: null, lastSeen: null };
}

function offscreenActor(id: string): ActorSnapshot {
  return {
    id,
    name: null,
    tileId: PLAYER_TILE_ID,
    x: 0,
    y: 0,
    z: 0,
    stackIndex: 0,
    direction: "s",
    walk: null,
    fall: null,
    walkProgress: 0,
    fallProgress: 0,
    slide: null,
    slideProgress: 0,
    strike: null,
    strikeProgress: 0,
    hp: null,
    maxHp: null,
    rating: null,
    statuses: NO_STATUSES,
    carriedLights: NO_CARRIED_LIGHTS,
    outfit: BARE,
    appearance: null,
    extracting: null,
    casting: null,
    aiming: null,
    pvp: false,
    hidden: false,
  };
}

function ownedCellsIn(map: MapFile, chunkKeys: ReadonlySet<string>): CellPatch[] {
  const out: CellPatch[] = [];
  for (const z of presentLevels(map)) {
    for (const chunk of chunkKeys) appendOwnedCells(getChunk(map, z, chunk), z, out);
  }
  return out;
}

function appendOwnedCells(cells: ChunkCells | undefined, z: number, into: CellPatch[]) {
  if (!cells) return;
  for (const key in cells) {
    if (!cells[key]!.some((placed) => placed.owner)) continue;
    const { x, y } = parseCoordKey(key);
    into.push({ x, y, z, stack: [] });
  }
}
