import { isRuneSlot } from "../lib/kit";
import type { NoiseStyle } from "../lib/noiseStyle";
import type { ShelterFrom, WeatherKind } from "../lib/weather";
import {
  MAX_HELD_TRANSITIONS,
  transitionOf,
  type CraftOutcome,
  type HeldTransition,
  type TileTransitionNote,
  type Transition,
  type TransitionSide,
} from "../lib/tileTransition";
import type { HumanAppearance, Outfit } from "../lib/humanSprite";
import { absoluteElevation } from "../lib/geometry";
import {
  absoluteStandingElevation,
  appendTile,
  channelNames,
  chunkIndexOf,
  chunkKeyAt,
  chunkKeyFor,
  chunkWritesInPlace,
  elevationAt,
  getStack,
  isPlayerBody,
  isUnloadedAt,
  unloadedChunkKeys,
  loadChunks,
  MapDraft,
  removeTileAt,
  replaceStack,
  tileIdsInChunk,
  setStacks,
  shareMap,
  type StackEdit,
  unloadChunks,
} from "../lib/mapData";
import {
  cellsOf,
  chunkOfCell,
  chunkRecords,
  chunksAround,
  dialogTeleportTargets,
  itemIdsIn,
  ownResidentBodies,
  type ResidencyIndex,
  residencyIndexOf,
  teleportTargetsByChunk,
  UNLOADED_TILE,
} from "./residency";
import {
  type AddStatusInteraction,
  MAX_BREAK_PERCENT,
  resolveRespawn,
  type EndureInteraction,
  type ExtractInteraction,
  type RespawnInteraction,
} from "../lib/interactions";
import {
  craftEffect,
  pullEffect,
  resolveAddStatus,
  resolveRemoveStatus,
  resolveSetSpawn,
  resolveEmit,
  resolveExtract,
  resolveSwitch,
  resolveTeleport,
} from "../lib/interactions";
import {
  type ArcaneStoneItem,
  type CharmItem,
  type ConjureEffect,
  type ConsumableItem,
  isItem,
  isRanged,
  NO_ELEMENTS,
  resolveContainer,
  type PhysicalBlow,
  type SpellArea,
  type StatusGrant,
  type StoneEffect,
  UNNAMED_SPELL,
  UNNAMED_WEAPON,
  type Reach,
  type WeaponStatus,
  consumeVerb,
  resolveConsumable,
  resolveCharm,
} from "../lib/item";
import { affectsBody } from "../lib/area";
import {
  appendItem,
  countOf,
  landingIndex,
  peelOne,
  pourInto,
  stackWithItem,
  stow,
} from "../lib/piles";
import type { ChunkCells, Coord, Direction, MapFile, PlacedTile, TileDef } from "../lib/types";
import {
  DIRECTIONS,
  HEIGHT_PER_LEVEL,
  MAX_STACK_HEIGHT,
  MAX_LEVEL,
  MIN_LEVEL,
  coversCells,
  footprintOf,
  isDirectional,
  levelKey,
  resolveActor,
  type Octant,
} from "../lib/types";
import {
  canPlace,
  canReplaceStack,
  fitsAtElevation,
  fitsTile,
  tilesByIdFromList,
} from "../lib/validation";
import {
  actorDirection,
  adoptAuthoredPlayer,
  DEFAULT_FACING,
  listActorOwners,
  listResidentBodies,
  ResidentIds,
  actorStillAt,
  despawnActor,
  despawnActors,
  findActorAnywhere,
  locateActor,
  removeAuthoredPlayer,
  spawnActor,
  spawnPoint,
  type ActorLocation,
} from "./actors";
import {
  canAddStatusFrom,
  canRemoveStatusFrom,
  canSetSpawnFrom,
  canConsumeFrom,
  canEquipFrom,
  canTalkFrom,
  dropDestinationAt,
  landingFor,
  canPickUpFrom,
  pickUpDestination,
  canPushFrom,
  canClaimRewardFrom,
  canSwitchFrom,
  canTeleportFrom,
  atRuneForge,
  BELT_CLOSED_NOTICE,
  beltOpenFor,
  equipSlotFrom,
  equipSlotsFor,
  interactiveDefAt,
  reachableAddStatusAt,
  reachableRemoveStatusAt,
  reachableSetSpawnAt,
  reachableRewardAt,
  reachableTeleportAt,
  stowReward,
  rewardShortfall,
  teleportFits,
  pushDirectionFrom,
  pushTargetFrom,
  type DropDestination,
  type ObjectRef,
} from "./affordances";
import {
  castRefusalNotice,
  commandRefusalNotice,
  brainNotice,
  craftNotice,
  extractNotice,
  fireNotice,
  giveNotice,
  masteryNotice,
  otherMasteryNotice,
  ratingNotice,
  otherArrivalNotice,
  healthNotice,
  noRoomToLeaveNotice,
  overLimitNotice,
  rewardNotice,
  spawnNotice,
  despawnNotice,
  faceNotice,
  invisibleNotice,
  whereNotice,
  statusAcquiredNotice,
  otherStatusNotice,
  otherStatusRemovedNotice,
  statusRemovedNotice,
  statusesClearedNotice,
  spawnMarkNotice,
  spawnMarkUnchangedNotice,
  tileNotice,
  timeNotice,
  weatherNotice,
} from "./notices";
import { RATING_UP_EFFECT } from "./ratingUp";
import { DEFAULT_PLAY_MINUTES, msUntilHours, type MinutesOfDay } from "../lib/clock";
import { leaveResidue } from "./residue";
import { type Blame, causeOfDeath, possessive } from "./blame";
import { conjuredName, sparesStander } from "./conjured";
import { type Combatant, mayHarm } from "./pvp";
import {
  BRAIN_COMMAND,
  DESPAWN_COMMAND,
  FACE_COMMAND,
  INVISIBLE_COMMAND,
  FIRE_COMMAND,
  GIVE_COMMAND,
  GOTO_COMMAND,
  HEALTH_COMMAND,
  MOVE_COMMAND,
  MASTERY_COMMAND,
  parseCommand,
  resolveCell,
  SPAWN_COMMAND,
  STATUS_COMMAND,
  TILE_COMMAND,
  TIME_COMMAND,
  WEATHER_COMMAND,
  WHERE_COMMAND,
  type WeatherCommand,
  type WhereCommand,
  type BrainCommand,
  type FaceCommand,
  type InvisibleCommand,
  type Command,
  type CommandOutcome,
  type CommandRefusal,
  type CommandReply,
  type DespawnCommand,
  type FireCommand,
  type FlightEnd,
  type GiveCommand,
  type GiveSlot,
  type HealthCommand,
  type MasteryCommand,
  type SpawnCommand,
  type StatusCommand,
  type TileCommand,
  type TimeCommand,
} from "./commands";
import { findEntryCell } from "./entry";
import {
  BRAIN_ATTENTION_FLOOR_CELLS,
  BRAIN_ATTENTIVE_MAX,
  BRAIN_DOZE_BUDGET,
  BRAIN_ROUND_TICKS,
  BRAIN_TURNS_PER_TICK_MIN,
  BRAIN_TICK_MS,
  DAMAGE_NUMBER_LIFETIME_MS,
  FALL_MS_PER_HEIGHT,
  LOOT_LIFETIME_MS,
  NOISE_LIFETIME_MS,
  PLAYER_CORPSE_TILE_ID,
  PLAYER_TILE_ID,
  STRIKE_DURATION_MS,
  TICK_MS,
  WANTED_MS,
} from "./constants";
import {
  type BattlerDef,
  type NaturalSpell,
  DEFAULT_BATTLER,
  isImmune,
  resolveBattler,
  type FightingStats,
  spellPower,
  stoneHitChance,
  aimedBlow,
} from "../lib/battler";
import { foeTileIds } from "../lib/foes";
import {
  experienceMultiplier,
  masteryMultiplier,
  rating,
  hasExperience,
  levelForXp,
  MASTERIES,
  type Mastery,
  type Masteries,
  masteriesFromXp,
  type MasteryXp,
  masteryLevel,
  MIN_RATING,
  spellElements,
  xpForLevel,
  xpFromMasteries,
} from "../lib/mastery";
import { type Element, effectiveness, NEUTRAL } from "../lib/element";
import {
  ASSAILANT_GRACE_MS,
  type AttackOutcome,
  swingIntervalMs,
  swingWindupMs,
  WINDUP_LAPSE_MS,
  canReach,
  reachPointAt,
  damageAfterGuard,
  spellGuard,
  damageFraction,
  inflictedBy,
  cappedToHealth,
  rollAttack,
  rollCastLanding,
  type CastLanding,
  dodgeChanceAgainst,
  strikeRecoveryMs,
  underPressure,
} from "./combat";
import type { Equipment, Hand } from "./equipment";
import {
  bodyElements,
  magicDormant,
  carriedLightTileIds,
  wornOutfit,
  boostedMasteries,
  effectiveBattler,
  emptyEquipment,
  EQUIPMENT_SLOTS,
  HANDS,
  fightsWithAHand,
  handToSwing,
  otherHand,
  packSlots,
  spilled,
  stoneLocked,
  weaponInHand,
  weaponSwungBy,
  wornStopsKnockback,
} from "./equipment";
import {
  CAST_SQUARES,
  castability,
  castableSpells,
  castDurationMs,
  COOLDOWN_STEP_MS,
  type CastContext,
  type CasterPoint,
  type CastPoint,
  castAreaOf,
  type CastProgress,
  type CastSlot,
  type ConjureLanding,
  conjureLandings,
  coolingNotice,
  naturalSlot,
  needsTarget,
  spellIn,
  type SpellButton,
  targetInReach,
} from "./casting";
import { type Progress, windProgress } from "./progress";
import { countDown, reached, TICK_SLACK_MS } from "./ticks";
import { type Attributes, attributesOf } from "./attributes";
import { equipmentForBody, toppedUpKit } from "./battlerKit";
import { type DeathCost, deathCost } from "./deathCost";
import {
  attackerEarnings,
  blowEarnings,
  casterEarnings,
  defenderEarnings,
  defensiveDecay,
  DEFENSIVE_RECOVERY_MS,
  experienceAfterDeath,
  extractEarnings,
  practiceEarnings,
} from "./experience";
import { mintCellItemIds, mintItemIds, stackNeedsItemIds } from "./itemIds";
import { isPooledStack } from "../lib/stackPool";
import { dodgeAway, knockedBack, outranksSwing, swingToward, type StrikeState } from "./strike";
import { planDistanceSq, walkDistance, type ReachPoint } from "./distance";
import { type BodyBoard, nearestOnTiles, TileColumns } from "./nearestBody";
import {
  ageEffects,
  ageFlights,
  beginEffect,
  type FlightEffect,
  flightDurationMs,
  flightElevation,
  type FlightPoint,
  type ProjectileFlight,
} from "./projectile";
import { pushDropUnits, pushedColumn, slideDurationMs, slideStillShoving } from "./push";
import { isSpawnFilled, rollRespawnDelayMs, type RespawnOutcome, type SpawnPoint } from "./respawn";
import {
  capacityOf,
  portionOf,
  takeFromSlot,
  isBodySlot,
  itemInSlot,
  peelSlot,
  placeInSlot,
  slotTakes,
  stashInContainer,
  type ItemMoveResult,
  type SlotRef,
} from "./itemMoves";
import {
  applyDepotMove,
  applyPileSplit,
  bindingRefusal,
  DepotLedger,
  type DepotMoveResult,
  type Depots,
} from "./depot";
import type { ItemInstance } from "../lib/itemInstance";
import { instanceFromPlacement, mintItemId, placementFromInstance } from "../lib/itemInstance";
import {
  cellForFeetAbs,
  stackHasLooseGravity,
  findLooseGravityCells,
  gravityPullOn,
  looseGravityIndex,
  settleGravity,
} from "./gravity";
import {
  moveColumn,
  moveEntity,
  placeEntityOnSurface,
  removeEntity,
  setEntityDirection,
} from "./mapMutations";
import {
  canWalk,
  canWalkDiagonally,
  type CanWalkOpts,
  type WalkCheck,
  DIR_DELTA,
  flies,
  groundWalkSpeedPercent,
  standingSurfacesBetween,
  standingAbs,
  sidesOf,
  stepDirection,
  stepDurationMs,
  surfacesInClimbBand,
  wadesAt,
  walkDurationMsFor,
} from "./movement";
import { walkDurationFrom } from "../lib/walkSpeed";
import {
  CHASE_MAX_NODES,
  detourSlackFor,
  dropLanding,
  failedRouteMemoryMs,
  findPath,
  findRefuge,
  reachableCells,
  HOME_DETOUR_SLACK,
  HOME_PATH_MAX_NODES,
  keepsTo,
  movesOnto,
  PATH_MAX_NODES,
  REFUGE_MAX_NODES,
  type PathStep,
  type Reaching,
  unsafeToStepOn,
  wadesIn,
} from "./pathfinding";
import {
  BRAIN_PLAN_DETOUR_SLACK,
  BRAIN_PLAN_MAX_NODES,
  BRAIN_PLAN_MEMORY_MS,
  BRAIN_PLAN_TICK_NODES,
  cellGoal,
  opensToIntangible,
  RouteSearch,
  type NavLeg,
  type NavOutcome,
} from "./navigation";
import { brainReach, resolveBrain } from "../lib/brain";
import { resolveDialog, type SwitchTo } from "../lib/dialog";
import { openingState, resolveMerchant, type Deal, type MerchantState } from "../lib/merchant";
import { dialogPlainText, pixelFontText } from "../lib/dialogText";
import {
  openConversation,
  respond,
  waitingOn,
  type Conversation,
  type DialogEffectDef,
  type PartnerView,
  type TalkAction,
} from "./dialogRuntime";
import { carriedCount, planDeal, settleDeal, type DealRefusal } from "./trade";
import { bindKit, keptOnDeath, soulboundRefusal } from "./binding";
import { bodyNameFor } from "./displayName";
import {
  enterBrainState,
  forgetBody,
  initialMemory,
  stepBrain,
  within,
  withinSightLevels,
  type BrainMemory,
  type FoundThing,
  type RouteOptions,
  type SightLevels,
  type StandOff,
  type Sound,
  type Strike,
  type Utterance,
  type WalkGoal,
  type WalkOrderState,
} from "./brainRuntime";
import type { ConsumeSource } from "./itemUse";
import { dashLanding } from "./dash";
import { knockbackDirections, knockbackStep } from "./knockback";
import { canCraftFrom, craftableRecipe, runCraft } from "./craft";
import type { Extraction, ExtractionProgress } from "./extract";
import {
  canBeginExtract,
  clearExtractReservations,
  extractDurationMs,
  extractKey,
  placementAfterPull,
  reachableExtractAt,
  rollExtract,
  stowExtracted,
  withReservation,
  withoutReservations,
} from "./extract";
import { hasLineOfSight, openColumn } from "./sight";
import {
  type AreaBurstNote,
  type AreaCentre,
  areaBurstEffects,
  areaFloorCells,
  areaGroundCells,
  reachesInArea,
} from "./area";
import { Rng } from "./rng";
import { rateBody } from "./creatureRating";
import { swingsWith } from "./arena";
import { chooseStep, type StepRequest } from "./stepping";
import { evictionsFor } from "./doorway";
import { cellKey, findPlateCells, plateIndex, settlePlates, stackHasPlate } from "./pressurePlates";
import {
  stackIsWired,
  channelPowered,
  findWiredCells,
  readChannels,
  receiverSwaps,
  settleSignals,
  type ExtraEmitter,
} from "./signals";
import type { DecayEntry, ItemDecay, LootDecay, PlacementDecay, PlacementTurn } from "./decay";
import {
  DecayIndex,
  applyDecay,
  applyItemDecay,
  applyLootDecay,
  applyPlacementTurns,
  findDecayCells,
  stackHasDecay,
} from "./decay";
import { Weathering, findWeatheringCells, stackWeathers } from "./weathering";
import { Shedding, findSheddingCells, shedLanding, stackSheds, type DueShed } from "./shedding";
import { ShelterIndex } from "./shelterIndex";
import { CLEAR_SKY, underOpenSky, weatherOn, weatherOver, type Sky } from "./weatherOn";
import {
  EndureIndex,
  type AfflictedPlacement,
  afflictionsFrom,
  applyConsumed,
  dousedIn,
  stackRemoves,
  stackAfflicts,
  findAfflictCells,
  sufferersIn,
  acrossLevels,
  flameLives,
  neighboursOf,
  type Ember,
  type GroundSource,
  type Kindling,
  FIRE_REACH_CELLS,
} from "./endure";
import { fellOver } from "./pieces";
import { pieceOf } from "../lib/pieces";
import { COMBAT_STATUS, COMBAT_STATUS_ID, type StatusDef } from "../lib/status";
import { settleAllSpans, settleSpans, spanAnchor, spanningTileIds } from "../lib/footprint";
import { awaitsCurrent, settleFlow } from "../lib/waterFlow";
import { withTraits, type TraitCatalogue } from "../lib/traits";
import { projectileEffect, projectileTiles, resolveProjectile } from "../lib/projectile";
import {
  advanceStatuses,
  endInWeather,
  endsInAnyWeather,
  applyStatus,
  overLimitFor,
  landingRange,
  endOnDamage,
  enterCombat,
  incapacitated,
  inCombat,
  NO_STATUSES,
  rooted,
  type StatusInstance,
  statusReading,
  walkSpeedPercentFrom,
  withStatusModifiers,
} from "./statuses";
import { sanitizeChatText } from "../net/chat";

export type { ObjectRef } from "./affordances";

export type WalkState = {
  from: Coord;
  to: Coord;
  direction: Direction;
  elapsedMs: number;
  durationMs: number;
};

export type FallState = {
  feetAbs: number;
  landingAbs: number;
  elapsedMs: number;
};

export type GameInput = {
  directions: Octant[];
  faceOnly?: boolean;
  preferDescend?: boolean;
};

export type SlideSnapshot = {
  object: ObjectRef;
  from: Coord;
  count: number;
  dropUnits: number;
};

export type ActorPosition = Coord & { direction: Direction };

export type ActorSnapshot = {
  id: string;
  name: string | null;
  tileId: string;
  x: number;
  y: number;
  z: number;
  stackIndex: number;
  direction: Direction;
  walk: WalkState | null;
  fall: FallState | null;
  walkProgress: number;
  fallProgress: number;
  slide: SlideSnapshot | null;
  slideProgress: number;
  strike: StrikeState | null;
  strikeProgress: number;
  hp: number | null;
  statuses: readonly StatusInstance[];
  maxHp: number | null;
  rating: number | null;
  carriedLights: string[];
  /** The parts a human actor's worn armour is drawn as; see `wornOutfit`. */
  outfit: Outfit;
  /** A player's chosen skin, hair and head, over their tile's own; null draws the tile's. */
  appearance: HumanAppearance | null;
  extracting: ExtractionProgress | null;
  casting: CastProgress | null;
  /** Whom this body's drawn ranged blow is at, while the shot would go. */
  aiming: string | null;
  pvp: boolean;
  hidden: boolean;
};

export type NoiseEmission = {
  id: string;
  text: string;
  style?: NoiseStyle;
  x: number;
  y: number;
  z: number;
  stackIndex: number;
  elapsedMs: number;
};

export type SwingOutcome = "hit" | "miss" | "heal" | "resisted";

export const SWING_OUTCOMES: SwingOutcome[] = ["hit", "miss", "heal", "resisted"];

export type DamageNumber = {
  id: string;
  targetId: string;
  outcome: SwingOutcome;
  amount: number;
  x: number;
  y: number;
  z: number;
  stackIndex: number;
  elapsedMs: number;
};

export type ChatBubble = {
  id: string;
  actorId: string;
  tileId: string;
  name: string | null;
  text: string;
  x: number;
  y: number;
  z: number;
  stackIndex: number;
};

/** A line still hanging, and how long it has been up, which is how much of it is typed out. */
export type HangingChat = ChatBubble & { elapsedMs: number };

export type GameSnapshot = {
  map: MapFile;
  self: ActorSnapshot;
  actors: ActorSnapshot[];
  targetId: string | null;
  attacking: boolean;
  damage: DamageNumber[];
  projectiles: ProjectileFlight[];
  flightEffects: FlightEffect[];
  equipment: Equipment;
  tags: readonly string[];
  spawnAt: Coord | null;
  conversation: Conversation | null;
  extracting: Extraction | null;
  nextBlow: Progress | null;
  masteryXp: MasteryXp;
  attributes: Attributes | null;
  pvp: { on: boolean; changeable: boolean };
  chats: HangingChat[];
  noises: NoiseEmission[];
  afflicted: readonly AfflictedPlacement[];
  depots: Depots;
};

export type Vitals = {
  hp: number | null;
  maxHp: number | null;
  rating: number | null;
  statuses: readonly StatusInstance[];
  attributes: Attributes | null;
  pvp: { on: boolean; changeable: boolean };
};

export const NO_VITALS: Vitals = {
  hp: null,
  maxHp: null,
  rating: null,
  statuses: [],
  attributes: null,
  pvp: { on: false, changeable: false },
};

export const LOCAL_ACTOR_ID = "local";

const NO_SPELLS: readonly NaturalSpell[] = [];

const EMPTY_ATTACKERS: readonly string[] = [];

const EMPTY_SOUNDS: readonly Sound[] = [];

const NO_TAGS: readonly string[] = [];

const NO_ACTORS: readonly string[] = [];

function soundsHeardBy(sounds: readonly Sound[], actorId: string): readonly Sound[] {
  if (sounds.length === 0) return EMPTY_SOUNDS;
  return sounds.filter((sound) => sound.sourceId !== actorId);
}

function facingToward(from: Coord, to: Coord): Direction | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "e" : "w";
  return dy > 0 ? "s" : "n";
}

const STACK_NEEDS_ITEM_IDS = 1 << 0;
const STACK_DECAYS = 1 << 1;
const STACK_WEATHERS = 1 << 2;
const STACK_SHEDS = 1 << 3;
const STACK_PLATE = 1 << 4;
const STACK_WIRED = 1 << 5;
const STACK_LOOSE_GRAVITY = 1 << 6;
const STACK_AFFLICTS = 1 << 7;
const STACK_UNOWNED_BODY = 1 << 8;

const SHELTER_MAX_NODES = 384;

const SHELTER_MEMORY_MS = 4000;

function walkKey(cell: Coord): string {
  return `${cell.x},${cell.y},${cell.z}`;
}

export interface PlaySession {
  update(dtMs: number): void;
  getSnapshot(): GameSnapshot;
  takeTransitions(): HeldTransition[];
  getMap(): MapFile;
  setTarget(actorId: string | null): void;
  setAttackMode(enabled: boolean): void;
  setPvp(enabled: boolean): boolean;
  spells(): SpellButton[];
  /** Whether the player stands at a rune forge, where the belt can be changed. */
  beltOpen(): boolean;
  cast(slot: CastSlot): boolean;
  cancelCast(): boolean;
  canInteract(ref: ObjectRef): boolean;
  interact(ref: ObjectRef): boolean;
  pickUp(ref: ObjectRef): boolean;
  equip(ref: ObjectRef): boolean;
  consume(from: ConsumeSource): boolean;
  craft(ref: ObjectRef, recipe: number): boolean;
  talk(action: TalkAction): boolean;
  canMoveItem(from: SlotRef, to: SlotRef, count?: number): boolean;
  moveItem(from: SlotRef, to: SlotRef, count?: number): boolean;
  canSplitPile(slot: SlotRef, count: number): boolean;
  splitPile(slot: SlotRef, count: number): boolean;
  canDrop(from: SlotRef, to: Coord, count?: number): boolean;
  drop(from: SlotRef, to: Coord, count?: number): boolean;
  drainNotices(): string[];
}

type SlideState = {
  object: ObjectRef;
  from: Coord;
  count: number;
  dropUnits: number;
  elapsedMs: number;
};

type Eaten = { consumable: ConsumableItem; name: string };

type MidBody = { x: number; y: number; elevAbs: number };

type ExtractionRun = {
  progress: Extraction;
  ref: ObjectRef;
  tileId: string;
  from: Coord;
};

type AreaCast = {
  area: SpellArea;
  requirements: Masteries | undefined;
  physical: PhysicalBlow | undefined;
  masteries: Masteries;
  boosted: Masteries;
};

type GroundCast = { ms: number; statusIds: readonly string[] };

type CastingRun = {
  progress: CastProgress;
  itemId: string | null;
  uninterruptible: boolean;
  aimed: boolean;
};

function castTargetOf(actor: { targetId: string | null }, aimed: boolean): string | undefined {
  return aimed ? (actor.targetId ?? undefined) : undefined;
}

const CAST_INTERRUPTED_NOTICE = "Your cast is broken";

const CAST_OUT_OF_REACH_NOTICE = "Your target is out of reach";

const EXTRACT_INTERRUPTED_NOTICE = "You are interrupted";

type StatusGrantOutcome = "acquired" | "refreshed" | "refused";

/** `potential` is the rolled power before any guard, which is what a defender learns from. */
type HealthMove = { kind: "harm" | "mend"; amount: number; potential: number };

const ENGAGED = 0;
const ON_SCREEN = 1;
const IN_REACH = 2;
type Attention = typeof ENGAGED | typeof ON_SCREEN | typeof IN_REACH;

type BrainRound = {
  turns: { actor: ActorRuntime; tickMs: number }[];
  next: number;
  perTick: number;
  sounds: readonly Sound[];
  heard: readonly Utterance[];
  strikes: readonly Strike[];
  minutesOfDay: MinutesOfDay;
};
type Dropped = { cell: Coord; placements: readonly PlacedTile[] };

type BlowInFlight = {
  remainingMs: number;
  land: () => void;
};

type PlannedRoute = {
  to: string;
  arrive: "beside" | "on";
  start: Coord;
  legs: readonly NavLeg[];
  next: number;
};

type DoorBehind = { door: Coord; openedTileId: string };

type AfflictHold = {
  source: GroundSource;
  def: StatusDef;
  sufferer: { tileId: string; endure: EndureInteraction };
};

type AfflictCell = {
  cell: Coord;
  stack: readonly PlacedTile[] | null;
  holds: AfflictHold[];
};

type PlanSearch = {
  actor: ActorRuntime;
  key: string;
  from: Coord;
  to: Coord;
  arrive: "beside" | "on";
  allowDrops: boolean | undefined;
  board: MapFile;
  keepsDry: boolean;
  keepsTo: readonly string[] | undefined;
  search: RouteSearch;
};

type RouteAsked = {
  from: string;
  to: string;
  allowDrops: boolean | undefined;
  arrive: "beside" | "on" | "corner";
  maxNodes: number;
};

type RouteStepAsk = {
  allowDrops: boolean | undefined;
  arrive: "beside" | "on";
  aroundBody: boolean;
  maxNodes: number;
};

/** Arrives on any of the eight cells round `goal` on its level, a diagonal one being √2 out. */
function cornerOf(goal: Coord): Reaching {
  return {
    within: Math.SQRT2,
    accepts: (at) =>
      at.z === goal.z && Math.max(Math.abs(at.x - goal.x), Math.abs(at.y - goal.y)) === 1,
  };
}

type BattlerMemo = {
  body: BattlerDef;
  equipment: Equipment;
  hand: Hand | null;
  statuses: readonly StatusInstance[];
  hp: number | null;
  tilesById: Record<string, TileDef>;
  statusDefs: Record<string, StatusDef>;
  stats: FightingStats;
};

type ActorRuntime = {
  readonly id: string;
  readonly name: string | null;
  readonly resident: boolean;
  equipment: Equipment;
  carriedLights: string[];
  outfit: Outfit;
  appearance: HumanAppearance | null;
  tags: readonly string[];
  masteryXp: MasteryXp | null;
  extraction: ExtractionRun | null;
  casting: CastingRun | null;
  earnedBody: { authored: BattlerDef; body: BattlerDef } | null;
  /**
   * The last `battlerOf` answer and what it was worked out from. Every input
   * is replaced rather than mutated when it changes, so comparing references
   * is enough to know the answer still holds.
   */
  battler: BattlerMemo | null;
  nextHand: Hand;
  defensiveDecay: Map<string, { payouts: number; idleMs: number }> | null;
  assailants: Map<string, number> | null;
  brain: BrainMemory | null;
  brainOff: boolean;
  charmClock: { itemId: string; elapsedMs: number } | null;
  brainDeferredMs: number;
  walkOrder: {
    goal: WalkGoal;
    allowDrops: boolean | undefined;
    arrive: "beside" | "on";
    maxNodes: number;
  } | null;
  failedRoute: (RouteAsked & { atMs: number }) | null;
  /**
   * A route through doors and up ladders, planned when a walk alone could
   * not reach the goal; it outlives `walkOrder`, which a brain replaces on
   * every call while it walks.
   */
  plan: PlannedRoute | null;
  failedPlan: { key: string; atMs: number } | null;
  /**
   * A door this body opened on a planned route and shuts once it has left the
   * doorway, kept apart from the plan so a walk cut short still shuts it.
   */
  doorBehind: DoorBehind | null;
  attackOrder: string | null;
  refuge: Coord | null;
  shelter: {
    at: Coord | null;
    from: string;
    shelterFrom: ShelterFrom;
    cells: number;
    atMs: number;
  } | null;
  brainAttentive: boolean;
  conversation: Conversation | null;
  home: Coord | null;
  spawnMark: Coord | null;
  hp: number | null;
  statuses: readonly StatusInstance[];
  standingStatusMs: number;
  attackCooldownMs: number;
  windup: {
    targetId: string;
    msLeft: number;
    sinceSeenMs: number;
    inReach: boolean;
    ranged: boolean;
  } | null;
  nextBlow: Progress | null;
  attackRecoveryMs: number;
  spellCooldownMs: Record<string, number>;
  targetId: string | null;
  attacking: boolean;
  pvp: boolean;
  hidden: boolean;
  input: GameInput;
  strideCarryMs: number;
  walk: WalkState | null;
  fall: FallState | null;
  slide: SlideState | null;
  strike: StrikeState | null;
  memo: {
    map: MapFile;
    loc: ActorLocation;
    levelKey: string;
    chunkKey: string;
    chunk: ChunkCells | undefined;
    chunkWrites: number;
  } | null;
};

const STANDING_STATUS_EVERY_MS = 1000;

type StandingGrant = {
  placed: PlacedTile;
  def: TileDef;
  statusId: string;
  addStatus: AddStatusInteraction;
  at: number;
};

/** `castBy` is what makes a placement somebody's: who it spares, and whom it blames. */
function ownedAs(placed: PlacedTile, tileId: string, owner: string | undefined): PlacedTile {
  const { castBy: _was, castElements: _wereElements, ...rest } = placed;
  return { ...rest, tileId, ...(owner ? { castBy: owner } : {}) };
}

function brokeNotice(name: string): string {
  return `The ${name.toLowerCase()} breaks.`;
}
const FIRE_SPREAD_EVERY_MS = 1000;

const SELF_SPELL_MULTIPLIER = 1;

const NOTHING_INFLICTED: readonly WeaponStatus[] = [];

function cooledEquipment(equipment: Equipment, spentMs: number): Equipment {
  let next: Equipment | null = null;
  for (const square of CAST_SQUARES) {
    const held = equipment[square];
    if (!held?.cooldownMs) continue;
    const remaining = held.cooldownMs - spentMs;
    next ??= { ...equipment };
    if (remaining > 0) {
      next[square] = { ...held, cooldownMs: remaining };
    } else {
      const { cooldownMs: _spent, ...ready } = held;
      next[square] = ready;
    }
  }
  return next ?? equipment;
}

export type Death = {
  id: string;
  equipment: Equipment;
  masteryXp: MasteryXp | null;
  tags: readonly string[];
  cost: DeathCost | null;
  at: Coord | null;
  name: string | null;
  blame: Blame | null;
};

type StepChecks = {
  map: MapFile;
  loc: ActorLocation;
  def: TileDef;
  walks: Partial<Record<Octant, WalkCheck>>;
  leaves: Partial<Record<Direction, boolean>>;
};

export class GameSession implements PlaySession {
  private board!: MapFile;
  private readonly tilesById: Record<string, TileDef>;
  private readonly stackIndexes = new WeakMap<readonly PlacedTile[], number>();
  /**
   * Every write settles the multi-cell footprints it touched and gives new
   * water a current, so the value read back can differ from the one assigned.
   * Derive the next edit from `this.map`, never from a value already assigned
   * to it.
   */
  private get map(): MapFile {
    return this.board;
  }
  private set map(next: MapFile) {
    const prev = this.board;
    this.board = settleFlow(prev, settleSpans(prev, next, this.tilesById), this.tilesById);
  }
  /**
   * Steps and turns write through this, so a crowd walking one level copies
   * it once between seals rather than twice a step. Sealed wherever the map
   * leaves the session.
   */
  private readonly draft = new MapDraft();
  private readonly actors = new Map<string, ActorRuntime>();
  /** Kept until the body changes tile or what it holds and wears changes, which is when its star can. */
  private readonly shownRatings = new Map<string, { def: TileDef; held: string; rating: number }>();
  /**
   * Plans still being searched, advanced by `advancePlanSearches` within
   * `BRAIN_PLAN_TICK_NODES` a tick. Its order is the queue the budget is
   * shared in, so it is rotated rather than rebuilt.
   */
  private readonly planSearches = new Map<string, PlanSearch>();
  private readonly residentIds = new ResidentIds(
    (id) => this.actors.has(id) || this.frozenResidents.has(id),
  );
  private readonly residentHomes = new Map<string, Coord>();
  private readonly walkingInto = new Map<string, ActorRuntime[]>();
  private tileIndex: Map<string, string[]> | null = null;
  private foeTiles: string[] | null = null;
  private unclaimedOwners: Set<string> | null = null;
  /** Residents whose bodies are in a chunk that is out of memory, by chunk key. */
  private readonly frozenResidents = new Map<string, string>();
  private readonly parkedDecay = new Map<string, DecayEntry[]>();
  /** Where teleports send a body, by the chunk each stands in, kept while that chunk is out. */
  private readonly teleportTargets = new Map<string, Coord[]>();
  private columns: {
    index: Map<string, string[]>;
    byTile: Map<string, TileColumns>;
    before: Map<string, TileColumns> | null;
  } | null = null;
  private readonly bodyBoard: BodyBoard = {
    chunkAt: (levelKey, chunkKey) => this.map.levels[levelKey]?.[chunkKey],
    writesInPlace: chunkWritesInPlace,
    locate: (id) => {
      const actor = this.actors.get(id);
      const loc = actor ? this.tryLocate(actor) : null;
      const memo = actor?.memo;
      if (!loc || !memo) return null;
      const { levelKey, chunkKey, chunk } = memo;
      return { x: loc.x, y: loc.y, tileId: loc.placed.tileId, levelKey, chunkKey, chunk };
    },
  };
  private readonly spawnAt: Coord & { stackIndex: number };
  private readonly equipmentChanged = new Set<string>();
  readonly depots: DepotLedger;
  private readonly conversationChanged = new Set<string>();
  /**
   * Keyed by the NPC's actor id, which a resident keeps through death and
   * respawn, so killing a merchant does not refill it. Never checkpointed:
   * every start opens each merchant from its authored block.
   */
  private readonly merchants = new Map<string, MerchantState>();
  private readonly tagsChanged = new Set<string>();
  private readonly extractionChanged = new Set<string>();
  private readonly masteriesChanged = new Set<string>();
  private pendingClockSet: MinutesOfDay | null = null;
  private pendingWeatherSet: { weather: WeatherKind | null } | null = null;
  private readonly clock: () => MinutesOfDay;
  private readonly plateCells = plateIndex();
  private readonly wiredCells = new Map<string, Coord>();
  private readonly looseGravityCells = looseGravityIndex();
  private readonly decay: DecayIndex;
  private readonly weathering: Weathering;
  private readonly shedding: Shedding;
  private readonly shelterIndex = new ShelterIndex();
  private sky: Sky = CLEAR_SKY;
  private readonly afflictCells = new Map<string, AfflictCell>();
  private readonly endure: EndureIndex;
  private readonly statusDefs: Record<string, StatusDef>;
  private readonly statusesChanged = new Set<string>();
  private readonly statusReadings = new Map<string, string>();
  private settledMap: MapFile | null = null;
  private accumulatorMs = 0;
  private elapsedMs = 0;
  private stoneClockMs = 0;
  private readonly rng: Rng;
  private brainAccumulatorMs = 0;
  private dozeCursor = 0;
  private pendingSpeech: ChatBubble[] = [];
  private nextSpeechId = 0;
  private pendingHeard: Utterance[] = [];
  private readonly pendingHurt = new Map<string, string[]>();
  /** Who each resident has been told about since its last turn, kept like `pendingHurt`. */
  private readonly pendingAlerts = new Map<string, string[]>();
  /** Ms each wanted body has left on the town's list, in the order they were first reported. */
  private readonly wanted = new Map<string, number>();
  private pendingSound: Sound[] = [];
  private pendingStrikes: Strike[] = [];
  private brainRound: BrainRound | null = null;
  private pendingDamage: DamageNumber[] = [];
  private liveDamage: DamageNumber[] = [];
  private pendingProjectiles: ProjectileFlight[] = [];
  private pendingTransitions: TileTransitionNote[] = [];
  private pendingAreaBursts: AreaBurstNote[] = [];
  private nextAreaId = 0;
  private nextTransitionId = 0;
  private heldForViewer: TileTransitionNote[] = [];
  private liveProjectiles: ProjectileFlight[] = [];
  private liveFlightEffects: FlightEffect[] = [];
  private nextProjectileId = 0;
  private blowsInFlight: BlowInFlight[] = [];
  private readonly pendingNotices: { actorId: string; text: string }[] = [];
  private nextDamageId = 0;
  private pendingNoise: NoiseEmission[] = [];
  private pendingTeleports: string[] = [];
  private pendingSwings: string[] = [];
  private liveNoise: NoiseEmission[] = [];
  private nextNoiseId = 0;
  private pendingDeaths: Death[] = [];
  private pendingSpawnMarks: { actorId: string; at: Coord }[] = [];
  private pendingFades: string[] = [];
  private settledEmitters = "";

  constructor(
    map: MapFile,
    tiles: TileDef[],
    {
      actorIds = [LOCAL_ACTOR_ID],
      names = {},
      spawnAt,
      seed,
      statuses: statusDefs = {},
      traits = {},
      clock = () => DEFAULT_PLAY_MINUTES,
      depots = new DepotLedger(),
      residency,
    }: {
      actorIds?: readonly string[];
      names?: Readonly<Record<string, string>>;
      spawnAt?: Coord & { stackIndex: number };
      seed?: number;
      statuses?: Record<string, StatusDef>;
      traits?: TraitCatalogue;
      clock?: () => MinutesOfDay;
      depots?: DepotLedger;
      residency?: ResidencyIndex;
    } = {},
  ) {
    this.clock = clock;
    this.depots = depots;
    this.tilesById = tilesByIdFromList([...withTraits(tiles, traits), UNLOADED_TILE]);
    this.board = settleAllSpans(shareMap(map), this.tilesById);
    this.statusDefs = { ...statusDefs, [COMBAT_STATUS_ID]: COMBAT_STATUS };
    this.rng = new Rng(seed);
    this.decay = new DecayIndex(this.rng);
    this.weathering = new Weathering(this.rng);
    this.shedding = new Shedding(this.rng);
    this.endure = new EndureIndex(this.rng);
    if (residency) {
      this.residentIds.startAt(residency.residentIdsFrom);
      for (const [chk, targets] of Object.entries(residency.teleports)) {
        this.teleportTargets.set(chk, targets);
      }
    }

    if (spawnAt) {
      this.spawnAt = spawnAt;
      for (const id of actorIds) this.spawn(id, { name: names[id] ?? null });
    } else {
      this.spawnAt = spawnPoint(this.map);
      const [first, ...rest] = actorIds;
      if (first === undefined) {
        this.map = removeAuthoredPlayer(this.map);
      } else {
        this.map = adoptAuthoredPlayer(this.map, first);
        this.addActor(first, {
          bodyTileId: PLAYER_TILE_ID,
          name: names[first] ?? null,
        });
      }
      for (const id of rest) this.spawn(id, { name: names[id] ?? null });
    }

    this.adoptResidents();
    if (residency) {
      const away = unloadedChunkKeys(this.map);
      for (const [owner, chk] of Object.entries(residency.residents)) {
        if (away.has(chk) && !this.actors.has(owner)) this.frozenResidents.set(owner, chk);
      }
    }

    this.map = mintItemIds(this.map, this.tilesById);

    this.map = clearExtractReservations(this.map);

    for (const cell of findPlateCells(this.map, this.tilesById)) {
      this.plateCells.add(cell);
    }
    for (const cell of findWiredCells(this.map)) {
      this.wiredCells.set(cellKey(cell), cell);
    }
    for (const cell of findLooseGravityCells(this.map, this.tilesById)) {
      this.looseGravityCells.add(cell);
    }
    for (const cell of findAfflictCells(this.map, this.tilesById)) {
      this.afflictCells.set(cellKey(cell), { cell, stack: null, holds: [] });
    }
    for (const cell of findDecayCells(this.map, this.tilesById)) {
      this.decay.armCell(this.map, cell, this.tilesById);
    }
    for (const cell of findWeatheringCells(this.map, this.tilesById)) {
      this.weathering.index(this.map, cell, this.tilesById);
    }
    for (const cell of findSheddingCells(this.map, this.tilesById)) {
      this.shedding.index(this.map, cell, this.tilesById);
    }
    this.settleBoardNow();
  }

  /**
   * What the constructor does to a board given no actors, done without a
   * session, so a first start can write the whole board to the store and then
   * hold only `residency.kept` of it. Pass the result's `map` to the store,
   * and its `spawnAt` and `residency` to the constructor.
   */
  static startingBoard(
    map: MapFile,
    tiles: TileDef[],
    traits: TraitCatalogue = {},
  ): { map: MapFile; spawnAt: Coord & { stackIndex: number }; residency: ResidencyIndex } {
    const tilesById = tilesByIdFromList([...withTraits(tiles, traits), UNLOADED_TILE]);
    let board = settleAllSpans(shareMap(map), tilesById);
    const spawnAt = spawnPoint(board);
    board = removeAuthoredPlayer(board);
    const ids = new ResidentIds(() => false);
    board = ownResidentBodies(board, tilesById, ids);
    board = clearExtractReservations(mintItemIds(board, tilesById));
    return {
      map: board,
      spawnAt,
      residency: residencyIndexOf(board, tilesById, spawnAt, ids.count),
    };
  }

  /** Adopts every body in one write, for the reason `mintItemIds` gives. */
  private adoptResidents() {
    const owned = listActorOwners(this.map);
    const bodies = listResidentBodies(this.map, this.tilesById);
    const owners: string[] = [];
    const adopted = new Map<string, StackEdit>();
    for (const body of bodies) {
      let owner = body.placed.owner;
      if (!owner) {
        owner = this.residentIds.mint(owned);
        const key = cellKey(body);
        let edit = adopted.get(key);
        if (!edit) {
          edit = {
            x: body.x,
            y: body.y,
            z: body.z,
            stack: [...getStack(this.map, body.x, body.y, body.z)],
          };
          adopted.set(key, edit);
        }
        edit.stack[body.stackIndex] = { ...body.placed, owner };
        this.residentHomes.set(owner, { x: body.x, y: body.y, z: body.z });
      }
      owners.push(owner);
    }
    this.map = setStacks(this.map, [...adopted.values()]);
    bodies.forEach((body, i) => {
      const owner = owners[i]!;
      if (!this.actors.has(owner)) this.addResident(owner, body.placed.tileId, body);
    });
  }

  /**
   * A resumed board names its residents but not where they belong, so the
   * server hands over the cells its stored spawn points were authored at.
   */
  /** Rates every body on the board now, so no tick pays for the first sight of one. */
  rateCreatures() {
    for (const actor of this.actors.values()) this.ratingOf(actor);
  }

  setResidentHomes(points: readonly Pick<SpawnPoint, "ownerId" | "cell">[]) {
    for (const point of points) {
      if (!point.ownerId) continue;
      this.residentHomes.set(point.ownerId, point.cell);
      const actor = this.actors.get(point.ownerId);
      if (actor) actor.home = point.cell;
    }
  }

  /**
   * An actor with no remembered cell is found by sweeping the whole board, so
   * a world that adopts thousands of creatures would sweep it once for each.
   */
  private addResident(id: string, bodyTileId: string, body: Coord & { stackIndex: number }) {
    this.residentIds.skipPast(id);
    const actor = this.addActor(id, { resident: true, bodyTileId });
    const at = actorStillAt(this.map, id, body);
    if (at) this.remember(actor, at);
  }

  private addActor(
    id: string,
    opts: {
      resident?: boolean;
      name?: string | null;
      appearance?: HumanAppearance | null;
      bodyTileId?: string;
      carrying?: Equipment;
      tagged?: readonly string[];
      earned?: MasteryXp;
      statuses?: readonly StatusInstance[];
      hp?: number;
      pvp?: boolean;
      hidden?: boolean;
      spawnAt?: Coord;
    } = {},
  ): ActorRuntime {
    const resident = opts.resident === true;
    const equipment =
      opts.carrying ?? (opts.bodyTileId ? this.rollKit(opts.bodyTileId) : emptyEquipment());
    if (!resident) this.decay.armEquipment(equipment, this.tilesById);
    const actor: ActorRuntime = {
      id,
      name: opts.name ?? null,
      resident,
      equipment,
      charmClock: null,
      carriedLights: carriedLightTileIds(equipment, this.tilesById),
      outfit: wornOutfit(equipment, this.tilesById),
      appearance: opts.appearance ?? null,
      tags: opts.tagged ?? NO_TAGS,
      masteryXp: resident || !hasExperience(opts.earned) ? null : opts.earned,
      earnedBody: null,
      battler: null,
      defensiveDecay: null,
      assailants: null,
      brain: null,
      brainOff: false,
      brainDeferredMs: 0,
      walkOrder: null,
      failedRoute: null,
      plan: null,
      failedPlan: null,
      doorBehind: null,
      attackOrder: null,
      refuge: null,
      shelter: null,
      brainAttentive: false,
      conversation: null,
      home: this.residentHomes.get(id) ?? null,
      spawnMark: resident ? null : (opts.spawnAt ?? null),
      hp: opts.hp === undefined ? null : Math.max(1, opts.hp),
      statuses: resident ? NO_STATUSES : (opts.statuses ?? NO_STATUSES),
      standingStatusMs: 0,
      attackCooldownMs: 0,
      attackRecoveryMs: 0,
      windup: null,
      nextBlow: null,
      spellCooldownMs: {},
      extraction: null,
      casting: null,
      targetId: null,
      attacking: false,
      pvp: opts.pvp ?? false,
      hidden: !resident && opts.hidden === true,
      input: { directions: [] },
      strideCarryMs: 0,
      walk: null,
      fall: null,
      slide: null,
      strike: null,
      memo: null,
      nextHand: HANDS[0],
    };
    this.actors.set(id, actor);
    this.forgetTileIndex();
    return actor;
  }

  private rollKit(bodyTileId: string): Equipment {
    return equipmentForBody(bodyTileId, this.tilesById, () => this.rng.next());
  }

  private forgetTileIndex() {
    this.tileIndex = null;
  }

  spawn(
    id: string,
    restored: {
      name?: string | null;
      appearance?: HumanAppearance | null;
      at?: Coord & { direction?: Direction };
      carrying?: Equipment;
      tagged?: readonly string[];
      earned?: MasteryXp;
      statuses?: readonly StatusInstance[];
      hp?: number;
      pvp?: boolean;
      hidden?: boolean;
      spawnAt?: Coord;
    } = {},
    { announce = true }: { announce?: boolean } = {},
  ) {
    if (this.actors.has(id)) return;
    const { at } = restored;
    let where: (Coord & { stackIndex: number }) | null = this.claimKeptBody(id);
    if (!where) {
      const cell = at ? findEntryCell(this.map, this.tilesById, at, this.spawnAt) : this.spawnAt;
      const stackIndex = getStack(this.map, cell.x, cell.y, cell.z).length;
      this.map = spawnActor(this.map, id, cell, at?.direction);
      if (announce && !restored.hidden) {
        this.noteTransition("appear", PLAYER_TILE_ID, cell, stackIndex);
      }
      where = { x: cell.x, y: cell.y, z: cell.z, stackIndex };
    }
    this.addActor(id, { ...restored, bodyTileId: PLAYER_TILE_ID });
    const actor = this.actors.get(id)!;
    const placed = actorStillAt(this.map, id, where);
    if (placed) this.remember(actor, placed);
  }

  /**
   * Only the board a session starts from can hold a body nobody is playing:
   * every body placed later gets its actor at once, and a body leaves the
   * board with its actor. So the owners without an actor are read once, and
   * the board is swept for a body only when one of them comes back.
   */
  private claimKeptBody(id: string): (Coord & { stackIndex: number }) | null {
    if (!this.ownersWithoutActor().delete(id)) return null;
    return findActorAnywhere(this.map, id);
  }

  private ownersWithoutActor(): Set<string> {
    this.unclaimedOwners ??= new Set(
      [...listActorOwners(this.map)].filter((owner) => !this.actors.has(owner)),
    );
    return this.unclaimedOwners;
  }

  actorPosition(id: string): ActorPosition | null {
    const actor = this.actors.get(id);
    if (!actor) return null;
    const loc = this.tryLocate(actor);
    if (!loc) return null;
    return {
      x: loc.x,
      y: loc.y,
      z: loc.z,
      direction: actorDirection(loc),
    };
  }

  reapAbsentActors(present: Iterable<string>) {
    const live = new Set(present);
    const residents = new Set(
      listResidentBodies(this.map, this.tilesById)
        .map((body) => body.placed.owner)
        .filter((owner): owner is string => owner != null),
    );
    this.map = despawnActors(this.map, (owner) => !live.has(owner) && !residents.has(owner));
    this.unclaimedOwners = null;
  }

  despawn(id: string) {
    this.statusReadings.delete(id);
    this.statusesChanged.delete(id);
    const leaving = this.actors.get(id);
    if (!leaving) return;
    this.cancelExtraction(leaving);
    this.cancelCasting(leaving);
    this.forgetWalk(leaving);
    this.planSearches.delete(id);
    this.actors.delete(id);
    this.pendingHurt.delete(id);
    this.pendingAlerts.delete(id);
    const loc = this.tryLocate(leaving);
    this.forgetTileIndex();
    if (loc && !leaving.hidden) {
      this.noteTransition("disappear", loc.placed.tileId, loc, loc.stackIndex);
    }
    this.map = loc
      ? removeTileAt(this.map, loc.x, loc.y, loc.z, loc.stackIndex)
      : despawnActor(this.map, id);
  }

  isUnloaded(cell: Coord): boolean {
    return isUnloadedAt(this.map, cell.x, cell.y, cell.z);
  }

  /**
   * Chunks that stay in memory with nobody near: the spawn, anything wired to
   * a channel, anything burning or otherwise afflicted, and wherever a
   * teleport or a dialog can send somebody, so a body is never moved into a
   * chunk that is not there. Each is kept with its neighbours, because the
   * cell it names can be at a chunk's edge.
   */
  chunksToKeep(): Set<string> {
    teleportTargetsByChunk(this.map, this.tilesById, this.teleportTargets);
    const cells: Coord[] = [this.spawnAt, ...this.wiredCells.values()];
    for (const placed of this.endure.afflictedPlacements()) cells.push(placed);
    cells.push(...dialogTeleportTargets(this.tilesById));
    for (const targets of this.teleportTargets.values()) cells.push(...targets);
    return chunksAround(cells, 1);
  }

  residencyIndex(): ResidencyIndex {
    const kept = this.chunksToKeep();
    const residents: Record<string, string> = Object.fromEntries(this.frozenResidents);
    for (const actor of this.actors.values()) {
      if (!actor.resident) continue;
      const loc = this.tryLocate(actor);
      if (loc) residents[actor.id] = chunkOfCell(loc);
    }
    return {
      kept: [...kept],
      teleports: Object.fromEntries(this.teleportTargets),
      residents,
      residentIdsFrom: this.residentIds.count,
    };
  }

  /** Where every actor that is not a resident stands: players, and whatever they conjured. */
  wakefulPositions(): Coord[] {
    const out: Coord[] = [];
    for (const actor of this.actors.values()) {
      if (actor.resident) continue;
      const loc = this.tryLocate(actor);
      if (loc) out.push(loc);
    }
    return out;
  }

  /**
   * Takes these chunks out of memory, leaving `UNLOADED_CHUNK` in their place.
   * The caller has the store hold each one as it is now. Residents standing in
   * them stop being actors until their chunk is back, the decay clocks of
   * what lies there are put aside still running, and the other indexes forget
   * the cells. A chunk holding any other actor is left loaded.
   */
  unloadChunks(chunkKeys: Iterable<string>): string[] {
    const keys = new Set(chunkKeys);
    const leaving: ActorRuntime[] = [];
    for (const actor of this.actors.values()) {
      const loc = this.tryLocate(actor);
      if (!loc || !keys.has(chunkOfCell(loc))) continue;
      if (actor.resident) leaving.push(actor);
      else keys.delete(chunkOfCell(loc));
    }
    if (keys.size === 0) return [];

    const itemChunks = new Map<string, string>();
    const items = new Set<string>();
    for (const chk of keys) {
      for (const cells of chunkRecords(this.map, chk).values()) {
        for (const key in cells) {
          items.clear();
          itemIdsIn(cells[key]!, items);
          for (const id of items) itemChunks.set(id, chk);
        }
      }
    }
    for (const entry of this.decay.park((entry) =>
      entry.kind === "item" ? itemChunks.has(entry.itemId) : keys.has(chunkOfCell(entry.cell)),
    )) {
      const chk = entry.kind === "item" ? itemChunks.get(entry.itemId)! : chunkOfCell(entry.cell);
      let parked = this.parkedDecay.get(chk);
      if (!parked) this.parkedDecay.set(chk, (parked = []));
      parked.push(entry);
    }
    for (const actor of leaving) {
      this.frozenResidents.set(actor.id, chunkOfCell(this.locate(actor)));
      this.freeze(actor);
    }
    for (const walkers of this.walkingInto.values()) {
      for (const walker of [...walkers]) {
        const to = walker.walk?.to;
        if (!to || !keys.has(chunkOfCell(to))) continue;
        this.forgetWalk(walker);
        walker.walk = null;
        walker.walkOrder = null;
      }
    }

    this.draft.seal();
    this.map = unloadChunks(this.map, keys);
    this.forgetIndexedChunks(keys);
    this.forgetTileIndex();
    this.unclaimedOwners = null;
    return [...keys];
  }

  /**
   * Puts chunks back from the store's records, each by level key. Decay
   * clocks that ran out while a chunk was away are due on the next tick; the
   * residents in it are actors again, standing where they were left.
   */
  loadChunks(stored: ReadonlyMap<string, ReadonlyMap<string, ChunkCells>>) {
    if (stored.size === 0) return;
    this.draft.seal();
    this.map = loadChunks(this.map, stored);
    const levels: MapFile["levels"] = {};
    const cells: Coord[] = [];
    const strays: StackEdit[] = [];
    for (const chk of stored.keys()) {
      this.decay.restore(this.parkedDecay.get(chk) ?? []);
      this.parkedDecay.delete(chk);
      const records = chunkRecords(this.map, chk);
      for (const { cell, stack } of cellsOf(records)) {
        cells.push(cell);
        const kept = stack.filter(
          (placed) => !isPlayerBody(placed) || this.actors.has(placed.owner!),
        );
        if (kept.length !== stack.length) strays.push({ ...cell, stack: kept });
      }
    }
    /**
     * A player's body left in a stored chunk by a process that stopped before
     * it was taken off; a restart reaps these from the loaded board alone.
     */
    if (strays.length > 0) this.map = setStacks(this.map, strays);
    for (const chk of stored.keys()) {
      for (const [zk, chunk] of chunkRecords(this.map, chk)) (levels[zk] ??= {})[chk] = chunk;
    }
    this.reindexCells(cells, true);
    const back: MapFile = { version: this.map.version, levels };
    for (const body of listResidentBodies(back, this.tilesById)) {
      const owner = body.placed.owner;
      if (!owner || this.actors.has(owner)) continue;
      this.frozenResidents.delete(owner);
      this.addResident(owner, body.placed.tileId, body);
    }
    this.forgetTileIndex();
    this.unclaimedOwners = null;
  }

  /** What `reindexCells` would find in cells that now read as a wall, without visiting each one. */
  private forgetIndexedChunks(keys: ReadonlySet<string>) {
    this.plateCells.forgetChunks(keys);
    this.looseGravityCells.forgetChunks(keys);
    this.weathering.forgetChunks(keys);
    this.shedding.forgetChunks(keys);
    this.shelterIndex.forgetChunks(keys);
    for (const index of [this.wiredCells, this.afflictCells]) {
      for (const [key, entry] of index) {
        const cell = "cell" in entry ? entry.cell : entry;
        if (keys.has(chunkOfCell(cell))) index.delete(key);
      }
    }
  }

  /** `despawn` without taking the body off the board, which is going out of memory with it. */
  private freeze(actor: ActorRuntime) {
    this.cancelExtraction(actor);
    this.cancelCasting(actor);
    this.forgetWalk(actor);
    this.planSearches.delete(actor.id);
    this.actors.delete(actor.id);
    this.pendingHurt.delete(actor.id);
    this.pendingAlerts.delete(actor.id);
    this.statusReadings.delete(actor.id);
    this.statusesChanged.delete(actor.id);
  }

  /**
   * A creature on the board always has an actor, apart from the bodies the
   * starting board held for nobody, so its point is answered without sweeping
   * the board for a body that a due respawn is not going to find.
   */
  isSpawnFilled(point: SpawnPoint): boolean {
    if (!point.ownerId) return isSpawnFilled(this.map, point);
    if (this.frozenResidents.has(point.ownerId)) return true;
    const actor = this.actors.get(point.ownerId);
    if (actor) return this.tryLocate(actor) !== null;
    return this.ownersWithoutActor().has(point.ownerId);
  }

  respawnAt(point: SpawnPoint): RespawnOutcome {
    if (this.isSpawnFilled(point)) return { kind: "done" };
    const def = this.tilesById[point.placed.tileId];
    if (!def) return { kind: "done" };
    const { x, y, z } = point.cell;
    if (!canPlace(this.map, x, y, z, def, this.tilesById, point.placed.direction).ok) {
      return { kind: "blocked" };
    }

    const itemId = isItem(def) ? mintItemId() : undefined;
    const stackIndex = getStack(this.map, x, y, z).length;
    this.map = appendTile(this.map, x, y, z, {
      ...point.placed,
      ...(itemId ? { itemId } : {}),
      ...(point.ownerId ? { owner: point.ownerId } : {}),
    });
    this.noteTransition("appear", def.id, point.cell, stackIndex);
    const grown = this.regrowPieces(point);
    if (point.ownerId && !this.actors.has(point.ownerId)) {
      this.residentHomes.set(point.ownerId, point.cell);
      this.addResident(point.ownerId, point.placed.tileId, { x, y, z, stackIndex });
    }
    this.reindexCells([point.cell, ...grown]);
    return { kind: "done", ...(itemId ? { itemId } : {}) };
  }

  /** A base grows back with the pieces it stood with, on each level still empty. */
  private regrowPieces(point: SpawnPoint): Coord[] {
    const grown: Coord[] = [];
    const { x, y, z } = point.cell;
    for (const [i, pieces] of (point.pieces ?? []).entries()) {
      const level = z + i + 1;
      if (getStack(this.map, x, y, level).length > 0) break;
      this.map = replaceStack(this.map, x, y, level, pieces);
      pieces.forEach((piece, stackIndex) =>
        this.noteTransition("appear", piece.tileId, { x, y, z: level }, stackIndex),
      );
      grown.push({ x, y, z: level });
    }
    return grown;
  }

  actorIds(): string[] {
    return [...this.actors.keys()];
  }

  hasActor(id: string): boolean {
    return this.actors.has(id);
  }

  isMoving(id: string): boolean {
    const actor = this.actors.get(id);
    return actor !== undefined && !this.idle(actor);
  }

  isResident(id: string): boolean {
    return this.actors.get(id)?.resident === true;
  }

  equipmentOf(id: string): Equipment | null {
    return this.actors.get(id)?.equipment ?? null;
  }

  spellCooldownsOf(id: string): Readonly<Record<string, number>> | null {
    return this.actors.get(id)?.spellCooldownMs ?? null;
  }

  tagsOf(id: string): readonly string[] | null {
    return this.actors.get(id)?.tags ?? null;
  }

  extractionOf(id: string): Extraction | null {
    return this.actors.get(id)?.extraction?.progress ?? null;
  }

  nextBlowOf(id: string): Progress | null {
    return this.actors.get(id)?.nextBlow ?? null;
  }

  masteryXpOf(id: string): MasteryXp | null {
    return this.actors.get(id)?.masteryXp ?? null;
  }

  getSpawnPoint(): Coord & { stackIndex: number } {
    return this.spawnAt;
  }

  getSeed(): number {
    return this.rng.save();
  }

  respawnDelayMs(respawn: RespawnInteraction): number {
    return rollRespawnDelayMs(respawn, () => this.rng.next());
  }

  /**
   * Read from the tile rather than from `point.respawn`, which is a copy stored
   * with the point and keeps whatever the tile said when the world first loaded.
   */
  respawnHoursWaitMs(point: SpawnPoint): number {
    const def = this.tilesById[point.placed.tileId];
    const hours = def ? resolveRespawn(def)?.hours : undefined;
    return hours ? msUntilHours(this.clock(), hours.fromHour, hours.toHour) : 0;
  }

  private actor(id: string): ActorRuntime {
    const actor = this.actors.get(id);
    if (!actor) throw new Error(`No actor "${id}" in this session`);
    return actor;
  }

  /**
   * Every write that changes what a cell holds ends here, so this is where a
   * placement that has just become an item gets its id, before `armCell`
   * would read the missing id as a placement's clock.
   */
  /**
   * `fresh` cells are in chunks just put back, which no index holds a cell of,
   * so only what a cell has is added and nothing is taken out.
   */
  private reindexCells(cells: Iterable<Coord>, fresh = false) {
    const tiles = this.tilesById;
    for (const cell of cells) {
      this.shelterIndex.forgetCell(cell);
      const key = cellKey(cell);
      let stack = getStack(this.map, cell.x, cell.y, cell.z);
      let has = this.indexesOf(stack);
      if (has & STACK_NEEDS_ITEM_IDS) {
        this.map = mintCellItemIds(this.map, cell, tiles);
        stack = getStack(this.map, cell.x, cell.y, cell.z);
        has = this.indexesOf(stack);
      }
      if (fresh && has === 0) continue;
      if (has & STACK_UNOWNED_BODY && !fresh) {
        this.adoptBodiesIn(cell);
        stack = getStack(this.map, cell.x, cell.y, cell.z);
        has = this.indexesOf(stack);
      }
      if (has & STACK_DECAYS) this.decay.armStack(cell, stack, tiles);
      if (has & STACK_WEATHERS || !fresh) this.weathering.mark(cell, (has & STACK_WEATHERS) !== 0);
      if (has & STACK_SHEDS || !fresh) this.shedding.mark(cell, (has & STACK_SHEDS) !== 0);
      if (has & STACK_PLATE) {
        this.plateCells.add(cell);
      } else if (!fresh) {
        this.plateCells.delete(cell);
      }
      if (has & STACK_WIRED) {
        this.wiredCells.set(key, cell);
      } else if (!fresh) {
        this.wiredCells.delete(key);
      }
      if (has & STACK_LOOSE_GRAVITY) {
        this.looseGravityCells.add(cell);
      } else if (!fresh) {
        this.looseGravityCells.delete(cell);
      }
      if (has & STACK_AFFLICTS) {
        if (!this.afflictCells.has(key))
          this.afflictCells.set(key, { cell, stack: null, holds: [] });
      } else if (!fresh) {
        this.afflictCells.delete(key);
      }
    }
  }

  /**
   * Only a pooled stack's answer is kept: it is frozen and holds nothing
   * nested, where any other stack's placements can be edited in place. A chunk
   * read back from the store shares its stacks through one pool, so most of
   * its cells ask about a stack already asked about.
   */
  private indexesOf(stack: readonly PlacedTile[]): number {
    const pooled = isPooledStack(stack);
    const known = pooled ? this.stackIndexes.get(stack) : undefined;
    if (known !== undefined) return known;
    const tiles = this.tilesById;
    const has =
      (stackNeedsItemIds(stack, tiles) ? STACK_NEEDS_ITEM_IDS : 0) |
      (stackHasDecay(stack, tiles) ? STACK_DECAYS : 0) |
      (stackWeathers(stack, tiles) ? STACK_WEATHERS : 0) |
      (stackSheds(stack, tiles) ? STACK_SHEDS : 0) |
      (stackHasPlate(stack, tiles) ? STACK_PLATE : 0) |
      (stackIsWired(stack) ? STACK_WIRED : 0) |
      (stackHasLooseGravity(stack, tiles) ? STACK_LOOSE_GRAVITY : 0) |
      (stackAfflicts(stack, tiles) ? STACK_AFFLICTS : 0) |
      (stack.some((placed) => this.isUnownedBody(placed)) ? STACK_UNOWNED_BODY : 0);
    if (pooled) this.stackIndexes.set(stack, has);
    return has;
  }

  /** The player's tile is left out: an authored player with no owner is the spawn mark, not a body. */
  private isUnownedBody(placed: PlacedTile): boolean {
    if (placed.owner || placed.tileId === PLAYER_TILE_ID) return false;
    const def = this.tilesById[placed.tileId];
    return def !== undefined && resolveActor(def);
  }

  /**
   * A switch or a decay can turn a thing into a body, a mimic's crate or an
   * egg, and a body on the board always has an actor. This gives each new one
   * an actor where it stands, with that cell as its home, and drops what it
   * carried as a thing: its item id, count and contents.
   */
  private adoptBodiesIn(cell: Coord) {
    const stack = getStack(this.map, cell.x, cell.y, cell.z);
    const taken = new Set(stack.flatMap((placed) => (placed.owner ? [placed.owner] : [])));
    const adopted: { owner: string; tileId: string; stackIndex: number }[] = [];
    const next = stack.map((placed, stackIndex) => {
      if (!this.isUnownedBody(placed)) return placed;
      const owner = this.residentIds.mint(taken);
      taken.add(owner);
      adopted.push({ owner, tileId: placed.tileId, stackIndex });
      const { itemId: _itemId, count: _count, contents: _contents, ...body } = placed;
      const def = this.tilesById[placed.tileId]!;
      return {
        ...body,
        ...(isDirectional(def) && !body.direction ? { direction: DEFAULT_FACING } : {}),
        owner,
      };
    });
    this.map = replaceStack(this.map, cell.x, cell.y, cell.z, next);
    for (const { owner, tileId, stackIndex } of adopted) {
      this.residentHomes.set(owner, { x: cell.x, y: cell.y, z: cell.z });
      this.addResident(owner, tileId, { ...cell, stackIndex });
    }
  }

  private settleBoardNow() {
    const before = this.map;
    const emitters = this.actorEmitters();
    const emitterSig = this.emitterSignature(emitters);
    if (before === this.settledMap && emitterSig === this.settledEmitters) return;
    this.settledMap = before;
    this.settledEmitters = emitterSig;

    if (this.looseGravityCells.size > 0) {
      const { map, changed } = this.looseGravityCells.settle(this.map, (map, cells) =>
        settleGravity(map, cells, this.tilesById),
      );
      this.map = map;
      this.reindexCells(changed);
    }

    if (this.plateCells.size > 0) {
      const { map, changed } = this.plateCells.settle(this.map, (map, plates) =>
        settlePlates(map, plates, this.tilesById),
      );
      this.map = map;
      this.reindexCells(changed);
    }

    if (this.wiredCells.size > 0) {
      for (const swap of receiverSwaps(
        this.map,
        this.wiredCells.values(),
        this.tilesById,
        emitters,
      )) {
        this.makeRoom(swap.cell, swap.next);
      }
      const { map, changed } = settleSignals(
        this.map,
        this.wiredCells.values(),
        this.tilesById,
        emitters,
      );
      this.map = map;
      this.reindexCells(changed);
    }
  }

  private tryLocate(actor: ActorRuntime): ActorLocation | null {
    const memo = actor.memo;
    if (memo?.map === this.map) return memo.loc;
    if (
      memo?.chunk &&
      this.map.levels[memo.levelKey]?.[memo.chunkKey] === memo.chunk &&
      chunkWritesInPlace(memo.chunk) === memo.chunkWrites
    ) {
      memo.map = this.map;
      return memo.loc;
    }

    const loc = locateActor(this.map, actor.id, memo?.loc);
    if (loc) this.remember(actor, loc);
    return loc;
  }

  private remember(actor: ActorRuntime, loc: ActorLocation) {
    const zk = levelKey(loc.z);
    const ck = chunkKeyFor(loc.x, loc.y);
    const chunk = this.map.levels[zk]?.[ck];
    actor.memo = {
      map: this.map,
      loc,
      levelKey: zk,
      chunkKey: ck,
      chunk,
      chunkWrites: chunkWritesInPlace(chunk),
    };
  }

  private locate(actor: ActorRuntime): ActorLocation {
    const loc = this.tryLocate(actor);
    if (!loc) throw new Error(`Actor "${actor.id}" is not on the map`);
    return loc;
  }

  private reachPointOf(loc: ActorLocation) {
    return reachPointAt(this.map, this.tilesById, loc);
  }

  /**
   * A cell is measured as a body put on top of its stack would be, at the
   * height used for a body whose tile cannot be found.
   */
  private flightPointOf(end: ActorLocation | Coord): FlightPoint {
    const body = "placed" in end ? this.tilesById[end.placed.tileId] : undefined;
    const point = reachPointAt(
      this.map,
      this.tilesById,
      "placed" in end
        ? end
        : { ...end, stackIndex: getStack(this.map, end.x, end.y, end.z).length },
    );
    return {
      x: point.x,
      y: point.y,
      elevAbs: flightElevation(point.elevAbs, body?.height ?? HEIGHT_PER_LEVEL),
    };
  }

  setInput(input: GameInput, id: string = LOCAL_ACTOR_ID) {
    this.actor(id).input = input;
  }

  update(dtMs: number) {
    this.accumulatorMs += dtMs;
    const maxCatchUp = TICK_MS * 10;
    if (this.accumulatorMs > maxCatchUp) this.accumulatorMs = maxCatchUp;

    while (this.accumulatorMs >= TICK_MS) {
      this.accumulatorMs -= TICK_MS;
      this.tick(TICK_MS);
    }
  }

  /**
   * Actors move in insertion order, and that order is load-bearing: two
   * actors stepping into the same cell on the same tick resolve by it, so a
   * stable order is what makes a tick reproducible rather than dependent on
   * which message happened to arrive first.
   */
  tick(tickMs: number = TICK_MS) {
    this.elapsedMs += tickMs;
    this.pendingSpeech = [];
    this.pendingDamage = [];
    this.pendingNoise = [];
    this.pendingProjectiles = [];
    this.pendingTransitions = [];
    this.pendingAreaBursts = [];
    this.pendingSwings = [];
    this.ageDamageNumbers(tickMs);
    this.ageNoises(tickMs);
    this.ageProjectiles(tickMs);

    this.tickStatuses(tickMs);
    this.endStatusesInWeather();

    this.advanceCooldowns(tickMs);
    this.tickStrikes(tickMs);
    this.landArrivedBlows(tickMs);
    this.recoverDefensiveDecay(tickMs);
    this.forgetSpentAssailants(tickMs);
    this.advanceStoneCooldowns(tickMs);
    this.tickCharms(tickMs);

    this.tickConversations();
    this.tickBrains(tickMs);
    this.advancePlanSearches();

    this.runAutoAttacks();

    for (const actor of this.actors.values()) {
      this.tickSlide(actor, tickMs);
      this.tickMotion(actor, tickMs);
    }
    this.tickStandingStatuses(tickMs);
    this.decay.advance(tickMs);
    this.ageWanted(tickMs);
    this.applyDueDecay();
    this.applyWeathering(tickMs);
    this.applyShedding(tickMs);
    this.tickAfflictions(tickMs);
    this.spreadFire(tickMs);
    this.applyWornThrough(tickMs);

    this.advanceExtractions(tickMs);
    this.advanceCastings(tickMs);

    this.settleBoardNow();
  }

  /** The weather and where it reaches; the server says, as it does the hour through `clock`. */
  setSky(sky: Sky) {
    this.sky = sky;
  }

  private applyWeathering(tickMs: number) {
    const due = this.weathering.advance(tickMs, this.map, this.tilesById, (cell) =>
      weatherOn(this.map, this.sky, cell, this.tilesById),
    );
    if (due.length === 0) return;

    const turned = applyPlacementTurns(this.map, due, this.tilesById);
    this.map = turned.map;
    for (const swap of turned.turned) {
      this.noteTransition("disappear", swap.tileId, swap.cell, swap.fromIndex);
      if (swap.into) {
        this.noteTransition("appear", swap.into.tileId, swap.cell, swap.into.stackIndex);
      }
    }
    this.reindexCells(turned.changed);
  }

  private applyShedding(tickMs: number) {
    const due = this.shedding.advance(tickMs, this.map, this.tilesById);
    if (due.length === 0) return;
    const changed: Coord[] = [];
    for (const one of due) {
      const at = shedLanding(this.map, one.from, one.shed, this.tilesById, this.rng);
      if (!at || !this.tilesById[one.shed.tileId]) continue;
      const placed: PlacedTile = { tileId: one.shed.tileId, itemId: mintItemId() };
      const dropped = this.dropOnFloor(at, [placed], this.crownOf(one));
      if (dropped) changed.push(dropped);
    }
    this.reindexCells(changed);
  }

  /** Three quarters of the way up the shedding tile, so the fruit falls out of the crown rather than the trunk. */
  private crownOf({ from, tileId }: DueShed): MidBody {
    const stack = getStack(this.map, from.x, from.y, from.z);
    const index = stack.findIndex((placed) => placed.tileId === tileId);
    const foot = elevationAt(stack, Math.max(0, index), this.tilesById);
    const height = this.tilesById[tileId]?.height ?? 0;
    return { x: from.x, y: from.y, elevAbs: absoluteElevation(from.z, foot + (height * 3) / 4) };
  }

  private applyDueDecay() {
    const due = this.decay.takeDue();
    if (due.length === 0) return;

    const placements = due.filter((entry): entry is PlacementDecay => entry.kind === "placement");
    const items = due.filter((entry): entry is ItemDecay => entry.kind === "item");
    const loot = due.filter((entry): entry is LootDecay => entry.kind === "loot");

    const turned = applyDecay(this.map, placements, this.tilesById);
    this.map = turned.map;
    const changed = turned.changed;
    for (const swap of turned.turned) {
      this.noteTransition("disappear", swap.tileId, swap.cell, swap.fromIndex);
      if (swap.into) {
        this.noteTransition("appear", swap.into.tileId, swap.cell, swap.into.stackIndex);
      }
    }

    if (items.length > 0) {
      const rotted = applyItemDecay(this.map, this.playerKits(), items, this.tilesById, mintItemId);
      this.map = rotted.map;
      changed.push(...rotted.changed);
      for (const [actorId, equipment] of rotted.equipment) {
        this.setEquipment(this.actor(actorId), equipment);
      }
    }

    if (loot.length > 0) {
      const cleared = applyLootDecay(this.map, loot, this.tilesById);
      this.map = cleared.map;
      changed.push(...cleared.changed);
      for (const gone of cleared.removed) {
        this.noteTransition("disappear", gone.tileId, gone.cell, gone.fromIndex);
      }
    }

    this.reindexCells(changed);
  }

  /**
   * A resident's kit never rots. An item that reaches one already counting
   * down is passed over here, and its clock starts fresh from `reindexCells`
   * once it is dropped.
   */
  private *playerKits(): Iterable<ActorRuntime> {
    for (const actor of this.actors.values()) {
      if (!actor.resident) yield actor;
    }
  }

  private tickAfflictions(tickMs: number) {
    if (this.afflictCells.size === 0) return;
    const doused: PlacementTurn[] = [];
    for (const entry of this.afflictCells.values()) {
      const { cell } = entry;
      const stack = getStack(this.map, cell.x, cell.y, cell.z);
      if (stack !== entry.stack) {
        entry.stack = stack;
        entry.holds = this.afflictionHolds(cell);
        for (const tileId of dousedIn(this.map, cell, this.tilesById)) {
          doused.push({ cell, tileId, into: "" });
        }
      }
      for (const { source, def, sufferer } of entry.holds) {
        this.endure.hold(
          cell,
          sufferer.tileId,
          sufferer.endure,
          def,
          tickMs,
          STANDING_STATUS_EVERY_MS,
          source.causedBy,
          source.elements,
          source.fades ? { flame: cell, hopsLeft: FIRE_REACH_CELLS } : undefined,
        );
      }
    }
    if (doused.length > 0) this.putOut(doused);
  }

  private putOut(doused: PlacementTurn[]) {
    const turned = applyPlacementTurns(this.map, doused, this.tilesById);
    this.map = turned.map;
    for (const swap of turned.turned) {
      this.noteTransition("disappear", swap.tileId, swap.cell, swap.fromIndex);
    }
    this.reindexCells(turned.changed);
  }

  /**
   * What `tickAfflictions` holds in a cell, worked out again only when the
   * cell's stack is a different array: the board is copy-on-write, so an
   * unchanged array is an unchanged stack. Almost every afflicting cell is
   * lava with nothing in it that burns, so most of these lists are empty.
   */
  private afflictionHolds(cell: Coord): AfflictHold[] {
    const holds: AfflictHold[] = [];
    const held = new Set<string>();
    for (const source of afflictionsFrom(this.map, cell, this.tilesById)) {
      if (held.has(source.statusId)) continue;
      held.add(source.statusId);
      const def = this.statusDefs[source.statusId];
      if (!def) continue;
      for (const sufferer of sufferersIn(this.map, cell, source.statusId, this.tilesById)) {
        holds.push({ source, def, sufferer });
      }
    }
    return holds;
  }

  private spreadFire(tickMs: number) {
    for (const ember of this.endure.embers(tickMs, FIRE_SPREAD_EVERY_MS)) {
      if (!flameLives(this.map, ember.kindledBy.flame, ember.statusId, this.tilesById)) continue;
      this.catchFrom(ember);
    }
  }

  /**
   * Reach counts cells across the ground, not levels: a placement with reach
   * left lights the one over or under it at its own reach, so a fire climbs a
   * whole tree and each piece spreads to its own level's neighbours.
   */
  private catchFrom(ember: Ember) {
    const def = this.statusDefs[ember.statusId];
    if (!def) return;
    this.kindle(ember, ember.cell, def, ember.kindledBy);
    const { flame, hopsLeft } = ember.kindledBy;
    if (hopsLeft <= 0) return;
    for (const above of acrossLevels(
      this.map,
      ember.cell,
      ember.tileId,
      ember.statusId,
      this.tilesById,
    )) {
      this.kindle(ember, above.cell, def, ember.kindledBy, above.tileId);
    }
    const onward = { flame, hopsLeft: hopsLeft - 1 };
    for (const cell of neighboursOf(ember.cell)) this.kindle(ember, cell, def, onward);
  }

  private kindle(ember: Ember, cell: Coord, def: StatusDef, kindledBy: Kindling, only?: string) {
    for (const sufferer of sufferersIn(this.map, cell, ember.statusId, this.tilesById)) {
      if (only !== undefined && sufferer.tileId !== only) continue;
      this.endure.afflict(
        cell,
        sufferer.tileId,
        sufferer.endure,
        def,
        undefined,
        ember.causedBy,
        ember.elements,
        kindledBy,
      );
    }
  }

  private applyWornThrough(tickMs: number) {
    const consumed = this.endure.advance(tickMs, this.statusDefs);
    if (consumed.length === 0) return;

    const turned = applyConsumed(this.map, consumed, this.tilesById);
    this.map = turned.map;
    const changed = [...turned.changed];
    for (const swap of turned.turned) {
      this.noteTransition("disappear", swap.tileId, swap.cell, swap.fromIndex);
      if (swap.into) {
        this.noteTransition("appear", swap.into.tileId, swap.cell, swap.into.stackIndex);
      }
      changed.push(...this.fellPiecesOver(swap.cell, swap.tileId, swap.into?.tileId));
    }
    this.reindexCells(changed);
  }

  /** A base or piece that is gone, or has turned into a tile of another base, takes the pieces above it. */
  private fellPiecesOver(cell: Coord, tileId: string, into: string | undefined): Coord[] {
    const part = pieceOf(tileId, this.tilesById);
    if (!part || (into && pieceOf(into, this.tilesById)?.base === part.base)) return [];
    const fell = fellOver(this.map, cell, tileId, this.tilesById);
    this.map = fell.map;
    for (const one of fell.felled) {
      this.noteTransition("disappear", one.tileId, one.cell, one.fromIndex);
      this.endure.forget(one.cell, one.tileId);
    }
    return fell.changed;
  }

  private observed(): boolean {
    for (const actor of this.actors.values()) {
      if (!actor.resident) return true;
    }
    return false;
  }

  private tickBrains(tickMs: number) {
    if (!this.observed()) {
      this.pendingHeard = [];
      this.pendingHurt.clear();
      this.pendingSound = [];
      this.pendingStrikes = [];
      this.pendingAlerts.clear();
      this.brainRound = null;
      return;
    }

    this.brainAccumulatorMs += tickMs;
    if (this.brainAccumulatorMs >= BRAIN_TICK_MS) {
      this.brainAccumulatorMs -= BRAIN_TICK_MS;
      if (this.brainRound) this.takeBrainTurns(this.brainRound, Infinity);
      this.brainRound = this.planBrainRound();
    }
    if (this.brainRound) this.takeBrainTurns(this.brainRound, this.brainRound.perTick);
    /**
     * Here rather than beside the players' swings in `runAutoAttacks`: with
     * nobody connected no brain runs to drop an order, so none may be pressed.
     */
    this.pressAttackOrders();
  }

  private pressAttackOrders() {
    for (const actor of this.actors.values()) {
      const targetId = actor.attackOrder;
      if (targetId === null || !actor.brainAttentive) continue;
      if (!this.actors.has(targetId)) {
        actor.attackOrder = null;
        continue;
      }
      this.tryAttack(actor, targetId);
    }
  }

  private planBrainRound(): BrainRound {
    const round: BrainRound = {
      turns: [],
      next: 0,
      perTick: 0,
      sounds: this.pendingSound,
      heard: this.pendingHeard,
      strikes: this.pendingStrikes,
      minutesOfDay: this.clock(),
    };
    this.pendingSound = [];
    this.pendingHeard = [];
    this.pendingStrikes = [];

    const players = this.playersThisRound();
    const ranked: { actor: ActorRuntime; attention: Attention; order: number }[] = [];
    for (const actor of this.actors.values()) {
      if (!actor.resident) continue;
      const attention = this.attention(actor, players);
      if (attention !== null) ranked.push({ actor, attention, order: ranked.length });
    }
    const awake = this.chooseAwake(ranked);

    const dozing: ActorRuntime[] = [];
    for (const actor of this.actors.values()) {
      if (!actor.resident) continue;
      actor.brainAttentive = awake.has(actor);
      if (actor.brainAttentive) {
        round.turns.push({ actor, tickMs: BRAIN_TICK_MS + actor.brainDeferredMs });
        actor.brainDeferredMs = 0;
      } else {
        dozing.push(actor);
      }
    }
    this.planDozing(dozing, round);

    round.perTick = Math.max(
      BRAIN_TURNS_PER_TICK_MIN,
      Math.ceil(round.turns.length / BRAIN_ROUND_TICKS),
    );
    return round;
  }

  private takeBrainTurns(round: BrainRound, count: number) {
    const stop = Math.min(round.turns.length, round.next + count);
    for (; round.next < stop; round.next++) {
      const { actor, tickMs } = round.turns[round.next]!;
      if (this.actors.get(actor.id) !== actor) continue;
      this.tickOneBrain(actor, round, tickMs);
    }
    if (round.next >= round.turns.length && this.brainRound === round) this.brainRound = null;
  }

  hear(speakerId: string, text: string) {
    if (this.isConcealed(speakerId)) return;
    this.pendingHeard.push({ speakerId, text });
  }

  talk(action: TalkAction, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor) return false;
    if (action.kind !== "close" && this.incapacitated(actor)) return false;
    if (action.kind === "open") return this.openTalk(actor, action.ref);
    if (action.kind === "close") return this.setConversation(actor, null);

    const current = actor.conversation;
    if (!current) return false;
    const dialog = this.dialogOf(current.npcId);
    if (!dialog) return this.setConversation(actor, null);

    const next = respond(dialog, current, action, this.partnerViewFor(actor));
    if (!next) return false;
    return this.settleConversation(actor, next);
  }

  /**
   * A conversation that ran an `exit` is closed, and the lines the NPC said on
   * the way out are spoken over its head, where everybody nearby reads them.
   */
  private settleConversation(actor: ActorRuntime, next: Conversation): boolean {
    if (!next.exited) return this.setConversation(actor, next);
    const npc = this.actors.get(next.npcId);
    const loc = npc && this.tryLocate(npc);
    if (npc && loc) {
      for (const entry of next.transcript) {
        this.recordSpeech(npc, loc, pixelFontText(dialogPlainText(entry.text, this.tilesById)));
      }
    }
    return this.setConversation(actor, null) || next.transcript.length > 0;
  }

  private openTalk(actor: ActorRuntime, ref: ObjectRef): boolean {
    const loc = this.tryLocate(actor);
    if (!loc || !canTalkFrom(this.map, this.tilesById, loc, ref)) return false;
    const npc = this.npcAt(ref);
    const dialog = npc && resolveDialog(this.defFor(npc));
    if (!npc || !dialog || this.incapacitated(npc)) return false;
    const view = this.partnerViewFor(actor);
    const body = { id: npc.id, tileId: this.defFor(npc).id };
    return this.settleConversation(actor, openConversation(dialog, body, view));
  }

  private npcAt(ref: ObjectRef): ActorRuntime | null {
    const placed = getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex];
    if (!placed?.owner) return null;
    return this.actors.get(placed.owner) ?? null;
  }

  private dialogOf(npcId: string) {
    const npc = this.actors.get(npcId);
    return npc ? resolveDialog(this.defFor(npc)) : null;
  }

  private setConversation(actor: ActorRuntime, next: Conversation | null): boolean {
    if (actor.conversation === next) return false;
    actor.conversation = next && this.withMerchantView(next);
    this.conversationChanged.add(actor.id);
    return true;
  }

  private withMerchantView(conversation: Conversation): Conversation {
    const { merchant: _shown, ...rest } = conversation;
    const dialog = this.dialogOf(conversation.npcId);
    if (!dialog || waitingOn(dialog, conversation)?.kind !== "open_trade") return rest;
    const state = this.merchantStateOf(conversation.npcId);
    return state ? { ...rest, merchant: state } : rest;
  }

  private merchantStateOf(npcId: string): MerchantState | null {
    const known = this.merchants.get(npcId);
    if (known) return known;
    const npc = this.actors.get(npcId);
    const merchant = npc && resolveMerchant(this.defFor(npc));
    if (!merchant) return null;
    const opened = openingState(merchant);
    this.merchants.set(npcId, opened);
    return opened;
  }

  private attemptDeal(partner: ActorRuntime, deal: Deal): DealRefusal | null {
    const npcId = partner.conversation?.npcId;
    const npc = npcId ? this.actors.get(npcId) : undefined;
    const merchant = npc && resolveMerchant(this.defFor(npc));
    const state = npcId && this.merchantStateOf(npcId);
    if (!npcId || !merchant || !state) return "not-bought";
    const outcome = settleDeal(
      this.tilesById,
      merchant,
      state,
      partner.equipment,
      deal,
      mintItemId,
    );
    if (!outcome.ok) return outcome.refusal;
    this.setEquipment(partner, outcome.equipment);
    this.merchants.set(npcId, outcome.state);
    for (const actor of this.actors.values()) {
      const shown = actor.conversation;
      if (actor === partner || shown?.npcId !== npcId || !shown.merchant) continue;
      actor.conversation = { ...shown, merchant: outcome.state };
      this.conversationChanged.add(actor.id);
    }
    return null;
  }

  private tickConversations() {
    for (const actor of this.actors.values()) {
      const current = actor.conversation;
      if (!current) continue;
      const npc = this.actors.get(current.npcId);
      const bothAct = !this.incapacitated(actor) && !(npc && this.incapacitated(npc));
      if (bothAct && this.withinTalkReach(actor, current.npcId)) continue;
      this.setConversation(actor, null);
    }
  }

  private withinTalkReach(actor: ActorRuntime, npcId: string): boolean {
    const npc = this.actors.get(npcId);
    if (!npc) return false;
    const mine = this.tryLocate(actor);
    const theirs = this.tryLocate(npc);
    if (!mine || !theirs) return false;
    return canTalkFrom(this.map, this.tilesById, mine, theirs);
  }

  private anyoneTalkingTo(npcId: string): boolean {
    for (const actor of this.actors.values()) {
      if (actor.conversation?.npcId === npcId) return true;
    }
    return false;
  }

  conversationOf(id: string): Conversation | null {
    return this.actors.get(id)?.conversation ?? null;
  }

  drainConversationChanges(): string[] {
    if (this.conversationChanged.size === 0) return [];
    const changed = [...this.conversationChanged];
    this.conversationChanged.clear();
    return changed;
  }

  private partnerViewFor(partner: ActorRuntime): PartnerView {
    return {
      name: () => this.bodyName(partner.id),
      hasTag: (tag) => partner.tags.includes(tag),
      rating: () => this.ratingOf(partner) ?? MIN_RATING,
      carrying: (tileId) => carriedCount(this.tilesById, partner.equipment, tileId),
      channelOn: (channel) => this.channelOn(channel),
      attempt: (effects) => this.attemptDialogEffects(partner.id, effects),
      deal: (deal) => this.attemptDeal(partner, deal),
    };
  }

  private attemptDialogEffects(actorId: string, effects: readonly DialogEffectDef[]): boolean {
    const partner = this.actors.get(actorId);
    if (!partner) return false;

    let kit = partner.equipment;
    for (const effect of effects) {
      if (effect.effect === "add_status" && !this.statusDefs[effect.statusId]) {
        return false;
      }
      if (
        effect.effect === "teleport" &&
        !teleportFits(this.map, this.tilesById, this.defFor(partner), effect.to)
      ) {
        return false;
      }
      if (effect.effect !== "trade") continue;
      const next = planDeal(this.tilesById, kit, effect, mintItemId);
      if (!next) return false;
      kit = next;
    }

    if (kit !== partner.equipment) this.setEquipment(partner, kit);
    for (const effect of effects) this.applyDialogEffect(partner, effect);
    return true;
  }

  private applyDialogEffect(partner: ActorRuntime, effect: DialogEffectDef) {
    if (effect.effect === "add_status") {
      this.grantStatus(partner, { id: effect.statusId });
      return;
    }
    if (effect.effect === "remove_status") {
      this.clearStatus(partner, effect.statusId);
      return;
    }
    if (effect.effect === "tag" && !partner.tags.includes(effect.tag)) {
      this.setTags(partner, [...partner.tags, effect.tag]);
    }
    if (effect.effect === "switch") this.throwSwitches(effect.channel, effect.to);
    if (effect.effect === "teleport") this.moveThrough(partner, effect.to);
  }

  /** Read the way a receiver in `any` mode reads it: on while anything on the channel emits on. */
  private channelOn(channel: string): boolean {
    const state = readChannels(
      this.map,
      this.wiredCells.values(),
      this.tilesById,
      this.actorEmitters(),
    );
    return channelPowered(state, channel, "any");
  }

  /**
   * Throws every switch tile on the channel, wherever it is on the board, as
   * if somebody had used each one. A switch already emitting what `to` asks
   * for is left alone, so "on" twice is still on; one that emits nothing reads
   * as off.
   */
  private throwSwitches(channel: string, to: SwitchTo) {
    const changed: Coord[] = [];
    for (const cell of this.wiredCells.values()) {
      const stack = getStack(this.map, cell.x, cell.y, cell.z);
      let touched = false;
      const next = stack.map((placed) => {
        if (!channelNames(placed.channel).includes(channel)) return placed;
        const def = this.tilesById[placed.tileId];
        const sw = def && resolveSwitch(def);
        if (!sw) return placed;
        if (to !== "toggle" && (resolveEmit(def)?.value ?? "off") === to) return placed;
        touched = true;
        return { ...placed, tileId: sw.targetTileId };
      });
      if (!touched) continue;
      this.map = replaceStack(this.map, cell.x, cell.y, cell.z, next);
      changed.push(cell);
    }
    if (changed.length > 0) this.reindexCells(changed);
  }

  private clearStatus(actor: ActorRuntime, statusId: string) {
    if (!actor.statuses.some((s) => s.defId === statusId)) return;
    actor.statuses = actor.statuses.filter((s) => s.defId !== statusId);
    this.noteStatusReading(actor);
  }

  private endStatusesOnDamage(actor: ActorRuntime) {
    const statuses = endOnDamage(actor.statuses, this.statusDefs);
    if (statuses === actor.statuses) return;
    actor.statuses = statuses;
    this.noteStatusReading(actor);
  }

  private endStatusesInWeather() {
    for (const actor of this.actors.values()) {
      if (!endsInAnyWeather(actor.statuses, this.statusDefs)) continue;
      const loc = this.tryLocate(actor);
      if (!loc) continue;
      const weather = weatherOn(this.map, this.sky, loc, this.tilesById);
      const statuses = endInWeather(actor.statuses, this.statusDefs, weather);
      if (statuses === actor.statuses) continue;
      actor.statuses = statuses;
      this.noteStatusReading(actor);
    }
  }

  private incapacitated(actor: ActorRuntime): boolean {
    return incapacitated(actor.statuses, this.statusDefs);
  }

  private canSeeFrom(actor: ActorRuntime, loc: ActorLocation, at: Coord): boolean {
    return hasLineOfSight(
      this.map,
      this.tilesById,
      { x: loc.x, y: loc.y, z: loc.z },
      at,
      this.defFor(actor).height,
    );
  }

  private planDozing(dozing: readonly ActorRuntime[], round: BrainRound) {
    if (dozing.length === 0) return;
    const turns = Math.min(BRAIN_DOZE_BUDGET, dozing.length);
    const start = this.dozeCursor % dozing.length;
    for (let i = 0; i < dozing.length; i++) {
      const actor = dozing[(start + i) % dozing.length]!;
      if (i < turns) {
        round.turns.push({ actor, tickMs: BRAIN_TICK_MS + actor.brainDeferredMs });
        actor.brainDeferredMs = 0;
      } else {
        actor.brainDeferredMs += BRAIN_TICK_MS;
      }
    }
    this.dozeCursor = start + turns;
  }

  /**
   * Past `BRAIN_ATTENTIVE_MAX`, the creatures fighting, chasing or talking to a
   * player keep their turns first, then those on a player's screen, then the rest,
   * and within each whoever has waited longest. The others join the dozing ones
   * for this round, so nobody stops moving.
   */
  private chooseAwake(
    ranked: { actor: ActorRuntime; attention: Attention; order: number }[],
  ): ReadonlySet<ActorRuntime> {
    if (ranked.length > BRAIN_ATTENTIVE_MAX) {
      ranked.sort(
        (a, b) =>
          a.attention - b.attention ||
          b.actor.brainDeferredMs - a.actor.brainDeferredMs ||
          a.order - b.order,
      );
      ranked.length = BRAIN_ATTENTIVE_MAX;
    }
    return new Set(ranked.map((entry) => entry.actor));
  }

  /**
   * A player within reach on the plan counts only on a level where the creature
   * could notice them or they could see it. Every condition already ignores
   * anybody outside the creature's sight levels (`within`), and a body below a
   * player is off their screen once a floor seals its column (`isHiddenFromCamera`).
   */
  private attention(
    actor: ActorRuntime,
    players: { cells: readonly Coord[]; talkedTo: ReadonlySet<string> },
  ): Attention | null {
    const hitBy = this.pendingHurt.get(actor.id);
    if (players.talkedTo.has(actor.id) || this.fightingAPlayer(actor, hitBy)) return ENGAGED;
    let attention: Attention | null = hitBy || this.pendingAlerts.has(actor.id) ? IN_REACH : null;
    const loc = this.tryLocate(actor);
    if (!loc) return attention;
    const reach = Math.max(BRAIN_ATTENTION_FLOOR_CELLS, this.reachOf(this.defFor(actor)));
    let sight: SightLevels | null = null;
    for (const player of players.cells) {
      const dx = Math.abs(player.x - loc.x);
      const dy = Math.abs(player.y - loc.y);
      if (dx > reach || dy > reach) continue;
      const seen = openColumn(this.map, this.tilesById, loc, player.z);
      const onScreen = dx <= BRAIN_ATTENTION_FLOOR_CELLS && dy <= BRAIN_ATTENTION_FLOOR_CELLS;
      if (seen && onScreen) return ON_SCREEN;
      if (attention !== null) continue;
      sight ??= this.battlerOf(actor)?.sight ?? DEFAULT_BATTLER.sight;
      if (seen || withinSightLevels(loc, player, sight)) attention = IN_REACH;
    }
    return attention;
  }

  private fightingAPlayer(actor: ActorRuntime, hitBy: readonly string[] | undefined): boolean {
    const goal = actor.walkOrder?.goal;
    return (
      this.isPlayer(actor.attackOrder) ||
      (goal?.of === "body" && this.isPlayer(goal.id)) ||
      (hitBy?.some((id) => this.isPlayer(id)) ?? false)
    );
  }

  private isPlayer(id: string | null): boolean {
    return id !== null && this.actors.get(id)?.resident === false;
  }

  private reachOf(def: TileDef): number {
    const brain = resolveBrain(def);
    return brain ? brainReach(brain) : 0;
  }

  private playersThisRound(): { cells: Coord[]; talkedTo: Set<string> } {
    const cells: Coord[] = [];
    const talkedTo = new Set<string>();
    for (const actor of this.actors.values()) {
      if (actor.resident) continue;
      if (actor.conversation) talkedTo.add(actor.conversation.npcId);
      const loc = this.tryLocate(actor);
      if (loc) cells.push({ x: loc.x, y: loc.y, z: loc.z });
    }
    return { cells, talkedTo };
  }

  private tickOneBrain(actor: ActorRuntime, round: BrainRound, tickMs: number) {
    actor.attackOrder = null;
    const loc = this.tryLocate(actor);
    if (!loc) return;
    if (actor.brainOff || this.incapacitated(actor)) {
      actor.walkOrder = null;
      return;
    }
    const hurt = this.takeHurt(actor);
    const alerts = this.pendingAlerts.get(actor.id) ?? EMPTY_ATTACKERS;
    this.pendingAlerts.delete(actor.id);

    const brain = resolveBrain(this.defFor(actor));
    if (!brain) return;

    actor.brain ??= initialMemory(brain);
    actor.walkOrder = null;
    const sight = this.battlerOf(actor)?.sight ?? DEFAULT_BATTLER.sight;
    const thingsFound = new Map<string, FoundThing | null>();
    const reach = brainReach(brain);
    let fading = false;
    stepBrain(brain, actor.brain, tickMs, {
      busy: !this.idle(actor),
      rng: this.rng,
      self: { x: loc.x, y: loc.y, z: loc.z },
      home: actor.home,
      spot: (name) => loc.placed.spots?.[name] ?? null,
      nearestOnTile: (tileIds, untagged) => this.nearestOnTile(actor.id, loc, tileIds, untagged),
      nearestFoe: () =>
        this.nearestOnTile(actor.id, loc, (this.foeTiles ??= foeTileIds(this.tilesById))),
      nearestThing: (tileIds) => {
        const key = tileIds.join("+");
        const known = thingsFound.get(key);
        if (known !== undefined) return known;
        const found = this.nearestThing(loc, new Set(tileIds), reach, sight);
        thingsFound.set(key, found);
        return found;
      },
      thingStillThere: (at, tileId) => this.thingStillThere(at, tileId),
      positionOf: (id) => (this.isConcealed(id) ? null : this.actorCell(id)),
      wouldDrop: (direction) => this.stepLeavesGround(loc, direction, this.defFor(actor)),
      wouldStepIntoHazard: (direction) => this.stepLandsInHazard(actor, loc, direction),
      step: (direction) => this.applyStepRequest(actor, { directions: [direction] }),
      walkTo: (goal, route) => this.setWalkOrder(actor, goal, route),
      fleeFrom: (threat, route) => this.setFleeOrder(actor, loc, threat, route),
      say: (text) => this.recordSpeech(actor, loc, text),
      noise: (text, style) => this.recordNoise(actor.id, loc, text, style),
      canSee: (at) => this.canSeeFrom(actor, loc, at),
      talking: () => this.anyoneTalkingTo(actor.id),
      inHarm: () => this.standsInHarm(actor, loc),
      weather: (overhead) =>
        overhead ? weatherOver(this.sky, loc) : weatherOn(this.map, this.sky, loc, this.tilesById),
      underSky: () => underOpenSky(this.map, loc, this.tilesById),
      nearestShelter: (from, cells) => this.nearestShelter(actor, loc, from, cells),
      sight,
      heard: () => round.heard,
      heardNoise: () => soundsHeardBy(round.sounds, actor.id),
      hurtBy: () => hurt,
      struck: () => round.strikes,
      alerts: () => alerts,
      tileOf: (id) => {
        const body = this.actors.get(id);
        return body ? this.defFor(body).id : null;
      },
      nearestWanted: () => this.nearestWanted(actor.id, loc, sight),
      isWantedPlayer: (id) => {
        const body = this.actors.get(id);
        return body !== undefined && this.wanted.has(id) && this.defFor(body).id === PLAYER_TILE_ID;
      },
      report: (culpritId, cells) => this.reportCrime(actor, loc, culpritId, cells),
      attack: (id) => this.orderAttack(actor, id),
      cast: (spell, targetId) => this.castForBrain(actor, spell, targetId),
      spellReady: (spell) => this.spellReadyFor(actor, spell),
      extract: (at, tileId) => this.extractForBrain(actor, at, tileId),
      switchThing: (at, tileId) => this.switchForBrain(actor, at, tileId),
      consume: (tileId) => this.consumeForBrain(actor, tileId),
      consumeOn: (at, tileId) => this.consumeOnGround(actor, at, tileId),
      carrying: (tileId) => this.carryingInBag(actor, tileId),
      hasStatus: (id, atLeastMs) => this.hasStatus(actor, id, atLeastMs),
      standOff: (id) => this.standOff(actor, id),
      health: () => this.healthShare(actor),
      minutesOfDay: round.minutesOfDay,
      nameOf: (id) => this.bodyName(id),
      ratingOf: (id) => {
        const body = this.actors.get(id);
        return body ? this.ratingOf(body) : null;
      },
      ownRating: () => this.ratingOf(actor),
      reaches: (id, route) => this.reaches(actor, loc, id, route),
      fade: () => {
        fading = true;
      },
    });
    if (fading) this.fadeAway(actor);
  }

  private forgetAlertsAbout(culpritId: string) {
    for (const [listenerId, culprits] of this.pendingAlerts) {
      const kept = culprits.filter((id) => id !== culpritId);
      if (kept.length === 0) this.pendingAlerts.delete(listenerId);
      else if (kept.length < culprits.length) this.pendingAlerts.set(listenerId, kept);
    }
  }

  private ageWanted(ms: number) {
    for (const [id, leftMs] of this.wanted) {
      if (leftMs > ms) this.wanted.set(id, leftMs - ms);
      else this.wanted.delete(id);
    }
  }

  /**
   * Puts `culpritId` on the town's wanted list, or restarts its time there,
   * and tells every resident within `cells` of the reporter on its next turn.
   */
  private reportCrime(
    reporter: ActorRuntime,
    from: Coord,
    culpritId: string,
    cells: number,
  ): boolean {
    if (culpritId === reporter.id || !this.actors.has(culpritId)) return false;
    this.wanted.set(culpritId, WANTED_MS);
    for (const listener of this.actors.values()) {
      if (!listener.resident || listener === reporter || listener.id === culpritId) continue;
      const at = this.actorCell(listener.id);
      if (!at) continue;
      const sight = this.battlerOf(listener)?.sight ?? DEFAULT_BATTLER.sight;
      if (!within(at, from, cells, sight)) continue;
      const told = this.pendingAlerts.get(listener.id);
      if (told) told.push(culpritId);
      else this.pendingAlerts.set(listener.id, [culpritId]);
    }
    return true;
  }

  /** A tie goes to whoever was reported first, so a seeded world picks the same way every run. */
  private nearestWanted(selfId: string, from: Coord, sight: SightLevels): string | null {
    let best: string | null = null;
    let bestSteps = Number.POSITIVE_INFINITY;
    for (const id of this.wanted.keys()) {
      if (id === selfId || this.isConcealed(id)) continue;
      const at = this.actorCell(id);
      if (!at || !withinSightLevels(from, at, sight)) continue;
      const steps = Math.abs(at.x - from.x) + Math.abs(at.y - from.y);
      if (steps < bestSteps) {
        best = id;
        bestSteps = steps;
      }
    }
    return best;
  }

  isWanted(id: string): boolean {
    return this.wanted.has(id);
  }

  /**
   * `despawn` rather than `kill`, so the body leaves no remains and spills
   * nothing; the server is told through `drainFades` so its respawn point is
   * armed as it would be for a death.
   */
  private fadeAway(actor: ActorRuntime) {
    this.despawn(actor.id);
    this.pendingFades.push(actor.id);
  }

  /**
   * Hurt waits in `pendingHurt` for a turn in which its body can act, rather than
   * being copied into one round: a creature asleep when it was struck reads it
   * once it wakes, and one woken mid-round reads it on that round's own turn
   * instead of curling back up first. A name whose body has since left is dropped.
   */
  private takeHurt(actor: ActorRuntime): readonly string[] {
    const attackers = this.pendingHurt.get(actor.id);
    if (!attackers) return EMPTY_ATTACKERS;
    this.pendingHurt.delete(actor.id);
    return this.visibleAttackers(attackers.filter((id) => this.actors.has(id)));
  }

  private bodyName(id: string): string | null {
    const actor = this.actors.get(id);
    if (!actor) return null;
    const loc = this.tryLocate(actor);
    if (!loc) return null;
    return bodyNameFor({ tileId: loc.placed.tileId, name: actor.name }, this.tilesById);
  }

  private recordSpeech(actor: ActorRuntime, loc: ActorLocation, raw: string) {
    const text = sanitizeChatText(raw);
    if (!text) return;
    this.pendingSpeech.push({
      id: `say-${this.nextSpeechId++}`,
      actorId: actor.id,
      tileId: loc.placed.tileId,
      name: actor.name,
      text,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
    });
  }

  private recordNoise(sourceId: string, loc: ActorLocation, raw: string, style?: NoiseStyle) {
    if (this.isConcealed(sourceId)) return;
    const text = sanitizeChatText(raw);
    if (!text) return;
    const noise: NoiseEmission = {
      id: `noise-${this.nextNoiseId++}`,
      text,
      ...(style ? { style } : {}),
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      elapsedMs: 0,
    };
    this.pendingNoise.push(noise);
    this.liveNoise.push(noise);
    this.pendingSound.push({ sourceId, text });
  }

  private ageNoises(tickMs: number) {
    if (this.liveNoise.length === 0) return;
    let expired = false;
    for (const noise of this.liveNoise) {
      noise.elapsedMs += tickMs;
      if (noise.elapsedMs >= NOISE_LIFETIME_MS) expired = true;
    }
    if (expired) {
      this.liveNoise = this.liveNoise.filter((noise) => noise.elapsedMs < NOISE_LIFETIME_MS);
    }
  }

  drainNoise(): NoiseEmission[] {
    const made = this.pendingNoise;
    this.pendingNoise = [];
    return made;
  }

  drainSpeech(): ChatBubble[] {
    const said = this.pendingSpeech;
    this.pendingSpeech = [];
    return said;
  }

  drainDamage(): DamageNumber[] {
    const dealt = this.pendingDamage;
    this.pendingDamage = [];
    return dealt;
  }

  drainProjectiles(): ProjectileFlight[] {
    const loosed = this.pendingProjectiles;
    this.pendingProjectiles = [];
    return loosed;
  }

  drainAreaBursts(): AreaBurstNote[] {
    const burst = this.pendingAreaBursts;
    this.pendingAreaBursts = [];
    return burst;
  }

  drainTransitions(): TileTransitionNote[] {
    const happened = this.pendingTransitions;
    this.pendingTransitions = [];
    return happened;
  }

  takeTransitions(): HeldTransition[] {
    const taken = this.heldForViewer.map((note) => ({ note, ageMs: 0 }));
    this.heldForViewer = [];
    return taken;
  }

  private noteTransition(side: TransitionSide, tileId: string, cell: Coord, stackIndex: number) {
    if (!transitionOf(this.tilesById[tileId], side)) return;
    this.raiseTransition({ side, tileId, x: cell.x, y: cell.y, z: cell.z, stackIndex });
  }

  /**
   * Only a thing that lands as its own placement is tossed: one poured into a
   * pile already there would fly the whole pile. A thing that fell after
   * landing is no longer at `at` and is not tossed either.
   */
  private noteToss(placed: PlacedTile, at: ObjectRef, from: MidBody, order = 0): boolean {
    const stack = getStack(this.map, at.x, at.y, at.z);
    const landed = stack[at.stackIndex];
    if (landed?.itemId !== placed.itemId || landed?.tileId !== placed.tileId) return false;
    const restsAt = absoluteElevation(at.z, elevationAt(stack, at.stackIndex, this.tilesById));
    this.raiseTransition({
      side: "appear",
      tileId: placed.tileId,
      x: at.x,
      y: at.y,
      z: at.z,
      stackIndex: at.stackIndex,
      tossedFrom: { x: from.x, y: from.y, elev: from.elevAbs - restsAt, order },
    });
    return true;
  }

  /** Raised before `at` is taken off the board, while its resting elevation can still be read. */
  private noteTake(at: ObjectRef, by: ActorLocation) {
    const stack = getStack(this.map, at.x, at.y, at.z);
    const placed = stack[at.stackIndex];
    if (!placed) return;
    const restsAt = absoluteElevation(at.z, elevationAt(stack, at.stackIndex, this.tilesById));
    const to = this.midBody(by);
    this.raiseTransition({
      side: "disappear",
      tileId: placed.tileId,
      x: at.x,
      y: at.y,
      z: at.z,
      stackIndex: at.stackIndex,
      takenBy: { x: to.x, y: to.y, elev: to.elevAbs - restsAt },
    });
  }

  /**
   * Halfway up the body, from wherever it stands. Read off the cells below the
   * body, which a dead body's removal leaves where they were.
   */
  private midBody(loc: ActorLocation): MidBody {
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    const foot = elevationAt(stack, loc.stackIndex, this.tilesById);
    const body = this.tilesById[loc.placed.tileId]?.height ?? 0;
    return { x: loc.x, y: loc.y, elevAbs: absoluteElevation(loc.z, foot + body / 2) };
  }

  private strikeBody(targetId: string, projectileTileId: string | null | undefined) {
    if (!projectileTileId) return;
    if (!projectileEffect(this.tilesById[projectileTileId], "hit")) return;
    const target = this.actors.get(targetId);
    const loc = target ? this.tryLocate(target) : null;
    if (!loc) return;

    this.raiseTransition({
      side: "appear",
      tileId: loc.placed.tileId,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      struckBy: projectileTileId,
    });
  }

  private dressCaster(caster: ActorRuntime, casterEffect: Transition | undefined) {
    if (!casterEffect) return;
    const loc = this.tryLocate(caster);
    if (!loc) return;

    this.raiseTransition({
      side: "appear",
      tileId: loc.placed.tileId,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      casterEffect,
    });
  }

  private noteCraft(tileId: string, at: ObjectRef, crafted: CraftOutcome) {
    if (!craftEffect(this.tilesById[tileId], crafted)) return;
    this.raiseTransition({
      side: "appear",
      tileId,
      x: at.x,
      y: at.y,
      z: at.z,
      stackIndex: at.stackIndex,
      crafted,
    });
  }

  private notePull(tileId: string, at: ObjectRef) {
    if (!pullEffect(this.tilesById[tileId])) return;
    this.raiseTransition({
      side: "appear",
      tileId,
      x: at.x,
      y: at.y,
      z: at.z,
      stackIndex: at.stackIndex,
      pulled: true,
    });
  }

  private raiseTransition(unnamed: Omit<TileTransitionNote, "id">) {
    const note: TileTransitionNote = { id: `transition-${this.nextTransitionId++}`, ...unnamed };
    this.pendingTransitions.push(note);
    this.heldForViewer.push(note);
    if (this.heldForViewer.length > MAX_HELD_TRANSITIONS) {
      this.heldForViewer.shift();
    }
  }

  teleportPending(id: string): boolean {
    return this.pendingTeleports.includes(id);
  }

  drainTeleports(): string[] {
    const travelled = this.pendingTeleports;
    this.pendingTeleports = [];
    return travelled;
  }

  drainSwings(): string[] {
    const swung = this.pendingSwings;
    this.pendingSwings = [];
    return swung;
  }

  drainFades(): string[] {
    const faded = this.pendingFades;
    this.pendingFades = [];
    return faded;
  }

  drainDeaths(): Death[] {
    const died = this.pendingDeaths;
    this.pendingDeaths = [];
    return died;
  }

  drainSpawnMarks(): { actorId: string; at: Coord }[] {
    const moved = this.pendingSpawnMarks;
    this.pendingSpawnMarks = [];
    return moved;
  }

  private advanceCooldowns(tickMs: number) {
    for (const actor of this.actors.values()) {
      if (actor.attackCooldownMs > 0) {
        actor.attackCooldownMs = countDown(actor.attackCooldownMs, tickMs);
      }
      if (actor.attackRecoveryMs > 0) {
        actor.attackRecoveryMs = countDown(actor.attackRecoveryMs, tickMs);
      }
      if (actor.nextBlow) windProgress(actor.nextBlow, tickMs);
      const windup = actor.windup;
      if (!windup) continue;
      windup.sinceSeenMs += tickMs;
      if (windup.sinceSeenMs > WINDUP_LAPSE_MS) {
        this.disengage(actor);
        continue;
      }
      if (windup.inReach && windup.msLeft > 0) {
        windup.msLeft = countDown(windup.msLeft, tickMs);
      }
    }
  }

  private advanceExtractions(tickMs: number) {
    for (const actor of this.actors.values()) {
      this.advanceExtraction(actor, tickMs);
    }
  }

  private advanceExtraction(actor: ActorRuntime, tickMs: number) {
    const run = actor.extraction;
    if (!run) return;

    if (!this.holdsExtraction(actor, run)) {
      this.cancelExtraction(actor, EXTRACT_INTERRUPTED_NOTICE);
      return;
    }

    run.progress.remainingMs = countDown(run.progress.remainingMs, tickMs);
    if (run.progress.remainingMs > 0) return;
    this.finishExtraction(actor, run);
  }

  private holdsExtraction(actor: ActorRuntime, run: ExtractionRun): boolean {
    if (!this.readyToAct(actor)) return false;
    const at = this.actorCell(actor.id);
    if (!at || at.x !== run.from.x || at.y !== run.from.y || at.z !== run.from.z) {
      return false;
    }
    const stack = getStack(this.map, run.ref.x, run.ref.y, run.ref.z);
    const placed = stack[run.ref.stackIndex];
    if (!placed || placed.tileId !== run.tileId) return false;
    return reachableExtractAt(this.map, this.tilesById, this.locate(actor), run.ref) != null;
  }

  private cancelExtraction(actor: ActorRuntime, notice?: string) {
    const run = actor.extraction;
    if (!run) return;
    this.releaseReservation(run);
    this.setExtraction(actor, null);
    if (notice) this.say(actor.id, notice);
  }

  private releaseReservation(run: ExtractionRun) {
    const { ref } = run;
    const stack = getStack(this.map, ref.x, ref.y, ref.z);
    const placed = stack[ref.stackIndex];
    if (!placed || placed.tileId !== run.tileId) return;
    const next = stack.map((current, i) =>
      i === ref.stackIndex ? withReservation(current, -1) : current,
    );
    this.map = replaceStack(this.map, ref.x, ref.y, ref.z, next);
  }

  private setExtraction(actor: ActorRuntime, run: ExtractionRun | null) {
    actor.extraction = run;
    this.extractionChanged.add(actor.id);
  }

  private advanceStoneCooldowns(tickMs: number) {
    this.stoneClockMs += tickMs;
    if (!reached(this.stoneClockMs, COOLDOWN_STEP_MS)) return;

    const steps = Math.floor((this.stoneClockMs + TICK_SLACK_MS) / COOLDOWN_STEP_MS);
    this.stoneClockMs -= steps * COOLDOWN_STEP_MS;
    const spent = steps * COOLDOWN_STEP_MS;

    for (const actor of this.actors.values()) {
      this.coolSpells(actor, spent);
      const next = cooledEquipment(actor.equipment, spent);
      if (next === actor.equipment) continue;
      this.setEquipment(actor, next);
    }
  }

  private coolSpells(actor: ActorRuntime, spentMs: number) {
    let changed = false;
    for (const name of Object.keys(actor.spellCooldownMs)) {
      const remaining = (actor.spellCooldownMs[name] ?? 0) - spentMs;
      if (remaining > 0) actor.spellCooldownMs[name] = remaining;
      else delete actor.spellCooldownMs[name];
      changed = true;
    }
    if (changed) this.equipmentChanged.add(actor.id);
  }

  private tickCharms(tickMs: number) {
    for (const actor of this.actors.values()) {
      const charm = this.wornCharm(actor);
      if (!charm) {
        actor.charmClock = null;
        continue;
      }

      const clock =
        actor.charmClock?.itemId === charm.itemId
          ? actor.charmClock
          : { itemId: charm.itemId, elapsedMs: 0 };
      actor.charmClock = clock;

      clock.elapsedMs += tickMs;
      if (clock.elapsedMs < charm.item.everyMs) continue;
      /**
       * Subtracted rather than zeroed, so a long-run cadence stays honest on
       * a tick that does not divide the interval evenly. Bounded by one
       * interval, so a world resumed after an hour does not pay out an
       * hour's worth of healing in one frame.
       */
      clock.elapsedMs = Math.min(charm.item.everyMs, clock.elapsedMs - charm.item.everyMs);
      this.spendCharm(actor, charm.item);
    }
  }

  private wornCharm(actor: ActorRuntime): { itemId: string; item: CharmItem } | null {
    const held = actor.equipment.charm;
    if (!held) return null;
    const def = this.tilesById[held.tileId];
    const item = def ? resolveCharm(def) : null;
    if (!item || magicDormant(def!, this.bodyOf(actor)?.masteries ?? {})) return null;
    return { itemId: held.id, item };
  }

  private spendCharm(actor: ActorRuntime, charm: CharmItem) {
    if (charm.hp) this.applyHealing(actor, charm.hp);
    for (const grant of charm.statuses ?? []) {
      this.grantStatus(actor, grant, undefined, NO_ELEMENTS);
    }
  }

  private tickStrikes(tickMs: number) {
    for (const actor of this.actors.values()) {
      if (!actor.strike) continue;
      actor.strike.elapsedMs += tickMs;
      if (actor.strike.elapsedMs >= STRIKE_DURATION_MS) actor.strike = null;
    }
  }

  private runAutoAttacks() {
    for (const actor of this.actors.values()) {
      const targetId = actor.targetId;
      if (targetId === null) continue;
      if (!this.actors.has(targetId)) {
        actor.targetId = null;
        continue;
      }
      if (!actor.attacking) continue;
      this.tryAttack(actor, targetId);
    }
  }

  private disengage(actor: ActorRuntime) {
    actor.windup = null;
    actor.nextBlow = null;
  }

  private outOfReach(actor: ActorRuntime, targetId: string) {
    const windup = actor.windup;
    if (windup?.targetId !== targetId) {
      this.disengage(actor);
      return;
    }
    windup.inReach = false;
    windup.sinceSeenMs = 0;
    actor.nextBlow = null;
  }

  private orderAttack(attacker: ActorRuntime, targetId: string): boolean {
    attacker.attackOrder = targetId;
    return this.tryAttack(attacker, targetId);
  }

  private tryAttack(attacker: ActorRuntime, targetId: string): boolean {
    if (targetId === attacker.id) return false;
    if (this.incapacitated(attacker) || attacker.casting || attacker.extraction) {
      this.disengage(attacker);
      return false;
    }

    const target = this.actors.get(targetId);
    if (!target) return false;

    if (!this.mayHarm(attacker, target)) {
      this.disengage(attacker);
      return false;
    }

    const from = this.tryLocate(attacker);
    const to = this.tryLocate(target);
    if (!from || !to) return false;
    const fromPoint = this.reachPointOf(from);
    const toPoint = this.reachPointOf(to);

    const masteries = this.bodyOf(attacker)?.masteries ?? {};
    const hand = handToSwing(
      attacker.equipment,
      this.tilesById,
      attacker.nextHand,
      masteries,
      (weapon) => canReach(this.map, this.tilesById, fromPoint, toPoint, weapon.reach),
    );
    if (hand === null && fightsWithAHand(attacker.equipment, this.tilesById, masteries)) {
      this.outOfReach(attacker, targetId);
      return false;
    }

    const attackerStats = this.battlerOf(attacker, hand);
    const targetStats = this.battlerOf(target);
    if (!attackerStats || !targetStats) return false;

    if (
      hand === null &&
      !canReach(this.map, this.tilesById, fromPoint, toPoint, attackerStats.reach)
    ) {
      this.outOfReach(attacker, targetId);
      return false;
    }

    const interval = swingIntervalMs(attackerStats);

    const armed = attacker.windup?.targetId === targetId;
    const returning = armed && !attacker.windup!.inReach;
    if (!armed) {
      attacker.windup = {
        targetId,
        msLeft: swingWindupMs(attackerStats),
        sinceSeenMs: 0,
        inReach: true,
        ranged: false,
      };
    }
    const windup = attacker.windup!;
    windup.inReach = true;
    windup.ranged = isRanged(attackerStats);
    windup.sinceSeenMs = 0;
    if (!armed || returning) {
      /**
       * The longer of the two waits, not the windup alone: a body that turns
       * on the target beside the one it just killed is in reach immediately
       * and still owes the rest of its cooldown, and reading only the windup
       * would promise a blow that is not coming.
       */
      attacker.nextBlow = {
        remainingMs: Math.max(windup.msLeft, attacker.attackCooldownMs),
        durationMs: interval,
      };
    }
    if (windup.msLeft > 0) return false;

    if (attacker.attackCooldownMs > 0) return false;

    attacker.attackCooldownMs = interval;
    windup.msLeft = swingWindupMs(attackerStats);
    attacker.nextBlow = { remainingMs: interval, durationMs: interval };

    const swung = hand;
    attacker.nextHand = swung ? otherHand(swung) : attacker.nextHand;

    attacker.attackRecoveryMs = strikeRecoveryMs(this.defFor(attacker));
    this.pendingSwings.push(attacker.id);
    this.flagCombat(attacker);
    this.flagCombat(target);

    if (!outranksSwing(attacker.strike)) {
      attacker.strike = swingToward(fromPoint, toPoint, isRanged(attackerStats));
    }

    this.turnToward(attacker, from, to);

    const assailants = this.noteAssailant(target, attacker.id, interval);
    const rolled = rollAttack(attackerStats, underPressure(targetStats, assailants), this.rng);
    const flightMs = this.fireProjectile(
      attackerStats.projectile,
      from,
      to,
      !rolled.missed && !rolled.dodged,
    );

    const blame = this.blameForSwing(attacker, swung);
    const attackerId = attacker.id;
    const struckId = target.id;
    const targetMaxHp = targetStats.maxHp;
    const projectile = attackerStats.projectile;
    const knockback = attackerStats.knockback;
    this.queueBlow(flightMs, () =>
      this.landSwing({
        attackerId,
        targetId: struckId,
        rolled,
        swung,
        targetMaxHp,
        blame,
        fromPoint,
        toPoint,
        projectile,
        knockback,
      }),
    );
    return true;
  }

  private landSwing(blow: {
    attackerId: string;
    targetId: string;
    rolled: AttackOutcome;
    swung: Hand | null;
    targetMaxHp: number;
    blame: Blame;
    fromPoint: ReachPoint;
    toPoint: ReachPoint;
    projectile: string | null | undefined;
    knockback: number;
  }): void {
    const target = this.actors.get(blow.targetId);
    if (!target) return;

    if (!blow.rolled.missed && !blow.rolled.dodged) {
      this.strikeBody(blow.targetId, blow.projectile);
    }

    const outcome = cappedToHealth(blow.rolled, this.hpOf(target) ?? 0);

    this.notePendingHurt(target.id, blow.attackerId);

    const attacker = this.actors.get(blow.attackerId);
    if (attacker) {
      this.awardExperience(attacker, target, outcome, blow.swung, blow.targetMaxHp);
    }

    if (outcome.missed) {
      this.floatSwing(target, "miss", 0);
      return;
    }
    if (outcome.dodged) {
      target.strike = dodgeAway(blow.toPoint, blow.fromPoint);
      return;
    }

    this.applyDamage(target, outcome.damage, blow.blame);
    if (outcome.inflicted.length > 0 && this.hpAfterHit(target) > 0) {
      for (const grant of outcome.inflicted) {
        this.grantStatus(target, grant, undefined, undefined, {
          ...blow.blame,
          source: this.statusName(grant.id),
        });
      }
    }
    this.knockBack(target, blow.fromPoint, blow.knockback);
  }

  /**
   * Moves a body up to `cells` away from `origin`, each cell by the rule a
   * step of its own would follow, so it stops at whatever would stop it
   * walking and falls from the first cell that does not hold it up. The move
   * is written at once and reaches a client as `teleported`; the `knockback`
   * strike is what draws the travel.
   */
  private knockBack(target: ActorRuntime, origin: { x: number; y: number }, cells: number) {
    if (cells <= 0 || target.fall) return;
    if (this.actors.get(target.id) !== target || (this.hpOf(target) ?? 0) <= 0) return;
    const start = this.tryLocate(target);
    if (!start) return;
    const def = this.defFor(target);
    if (coversCells(footprintOf(def, start.placed.direction))) return;
    const body = this.bodyOf(target);
    if (body?.knockbackImmune) return;
    if (wornStopsKnockback(target.equipment, this.tilesById, body?.masteries ?? {})) return;
    const away = knockbackDirections(origin, start);
    const startPoint = this.reachPointOf(start);

    let moved = false;
    for (let cell = 0; cell < cells && !target.fall; cell++) {
      const loc = this.locate(target);
      const to = knockbackStep(this.map, loc, away, def, this.tilesById, (taken) =>
        this.destinationTaken(taken, target),
      );
      if (!to) break;
      this.moveThrough(target, to);
      moved = true;
      this.maybeStartFall(target);
    }
    if (!moved) return;

    target.strike = knockedBack(startPoint, this.reachPointOf(this.locate(target)));
    if (!target.fall) this.arriveIn(target);
  }

  /**
   * A knockback its caster gives itself, the way it faces, drawn by the same
   * strike. It is one move rather than one per cell, so it clears a hole that
   * a knockback would drop into. A step under way lands first, because the
   * cast was judged from the cell it was arriving in.
   */
  private dash(actor: ActorRuntime, cells: number) {
    if (actor.walk) this.commitWalk(actor);
    this.maybeStartFall(actor);
    if (actor.fall) return;
    const start = this.locate(actor);
    const startPoint = this.reachPointOf(start);
    const to = dashLanding(
      this.map,
      start,
      actorDirection(start),
      cells,
      this.defFor(actor),
      this.tilesById,
      (taken) => this.destinationTaken(taken, actor),
    );
    if (!to) return;
    this.moveThrough(actor, to);
    this.maybeStartFall(actor);
    actor.strike = knockedBack(startPoint, this.reachPointOf(this.locate(actor)));
    if (!actor.fall) this.arriveIn(actor);
  }

  private fireProjectile(
    tileId: string | null | undefined,
    fromEnd: ActorLocation | Coord,
    toEnd: ActorLocation | Coord,
    connected: boolean,
  ): number {
    if (!tileId) return 0;
    const def = this.tilesById[tileId];
    const flies = resolveProjectile(def);
    if (!flies) return 0;

    const from = this.flightPointOf(fromEnd);
    const to = this.flightPointOf(toEnd);
    const targetId = "placed" in toEnd ? toEnd.placed.owner : undefined;

    const flight: ProjectileFlight = {
      id: `shot-${this.nextProjectileId++}`,
      tileId,
      from: { x: from.x, y: from.y, elevAbs: from.elevAbs },
      to: { x: to.x, y: to.y, elevAbs: to.elevAbs },
      ...(targetId ? { targetId } : {}),
      durationMs: flightDurationMs(from, to, flies),
      elapsedMs: 0,
      hit: connected,
    };
    this.pendingProjectiles.push(flight);
    this.liveProjectiles.push(flight);
    beginEffect(flight, "appear", flight.from, def, this.liveFlightEffects);
    return flight.durationMs;
  }

  private floatSwing(target: ActorRuntime, outcome: SwingOutcome, amount: number) {
    const loc = this.tryLocate(target);
    if (!loc) return;

    const number: DamageNumber = {
      id: `hit-${this.nextDamageId++}`,
      targetId: target.id,
      outcome,
      amount,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      elapsedMs: 0,
    };
    this.pendingDamage.push(number);
    this.liveDamage.push(number);
  }

  private awardExperience(
    attacker: ActorRuntime,
    target: ActorRuntime,
    outcome: AttackOutcome,
    swung: Hand | null,
    targetMaxHp: number,
  ) {
    if (outcome.missed) return;
    if (attacker.resident && target.resident) return;

    const attackerRating = this.ratingOf(attacker);
    const targetRating = this.ratingOf(target);
    if (attackerRating === null || targetRating === null) return;

    if (!attacker.resident) {
      const body = this.bodyOf(attacker);
      if (body) {
        this.grantExperience(
          attacker,
          attackerEarnings(
            outcome,
            weaponInHand(body, attacker.equipment, this.tilesById, swung),
            (mastery) => masteryMultiplier(targetRating, body.masteries, mastery),
          ),
        );
      }
    }

    this.awardDefence(attacker, target, outcome, targetMaxHp);
  }

  private awardDefence(
    attacker: ActorRuntime,
    target: ActorRuntime,
    outcome: AttackOutcome,
    targetMaxHp: number,
  ) {
    if (attacker.resident && target.resident) return;
    const attackerRating = this.ratingOf(attacker);
    const targetRating = this.ratingOf(target);
    if (attackerRating === null || targetRating === null) return;

    const defensive = experienceMultiplier(attackerRating, targetRating);
    if (!target.resident && defensive > 0) {
      this.grantExperience(
        target,
        defenderEarnings(
          outcome,
          defensive,
          this.spendDefensiveDecay(target, attacker.id),
          targetMaxHp,
        ),
      );
    }
  }

  private awardCausedDamage(
    victim: ActorRuntime,
    causedBy: string | undefined,
    damage: number,
    elements: readonly Element[],
  ) {
    if (!causedBy || causedBy === victim.id || damage <= 0) return;
    const caster = this.actors.get(causedBy);
    if (!caster || caster.resident) return;

    const casterRating = this.ratingOf(caster);
    const victimRating = this.ratingOf(victim);
    if (casterRating === null || victimRating === null) return;

    this.grantCasting(caster, damage, elements, (mastery) =>
      masteryMultiplier(victimRating, this.bodyOf(caster)?.masteries ?? {}, mastery),
    );
  }

  private grantCasting(
    caster: ActorRuntime,
    amount: number,
    elements: readonly Element[],
    multiplierFor: (mastery: Mastery) => number,
  ) {
    const body = this.bodyOf(caster);
    if (!body) return;
    this.grantExperience(caster, casterEarnings(amount, elements, multiplierFor));
  }

  private grantExperience(actor: ActorRuntime, earned: MasteryXp) {
    const xp = actor.masteryXp;
    if (!xp) return;

    let moved: MasteryXp | null = null;
    let crossed: Mastery[] | null = null;
    for (const mastery of MASTERIES) {
      const amount = earned[mastery];
      if (!amount) continue;
      moved ??= { ...xp };
      const before = moved[mastery] ?? 0;
      const after = before + amount;
      moved[mastery] = after;
      if (levelForXp(after) > levelForXp(before)) (crossed ??= []).push(mastery);
    }
    if (!moved) return;

    const ratedBefore = this.ratingOf(actor);
    actor.masteryXp = moved;
    actor.earnedBody = null;
    this.masteriesChanged.add(actor.id);
    for (const mastery of crossed ?? []) {
      this.say(actor.id, masteryNotice(mastery, levelForXp(moved[mastery] ?? 0)));
    }
    this.celebrateRatingRise(actor, ratedBefore);
  }

  private celebrateRatingRise(actor: ActorRuntime, before: number | null) {
    const after = this.ratingOf(actor);
    if (before === null || after === null || after <= before) return;
    this.say(actor.id, ratingNotice(after));
    this.dressCaster(actor, RATING_UP_EFFECT);
  }

  private spendDefensiveDecay(target: ActorRuntime, attackerId: string): number {
    const decayed = (target.defensiveDecay ??= new Map());
    const seen = decayed.get(attackerId);
    if (!seen) {
      decayed.set(attackerId, { payouts: 1, idleMs: 0 });
      return defensiveDecay(0);
    }
    seen.idleMs = 0;
    const worth = defensiveDecay(seen.payouts);
    seen.payouts++;
    return worth;
  }

  private recoverDefensiveDecay(tickMs: number) {
    for (const actor of this.actors.values()) {
      const decayed = actor.defensiveDecay;
      if (!decayed) continue;
      for (const [attackerId, seen] of decayed) {
        seen.idleMs += tickMs;
        if (seen.idleMs < DEFENSIVE_RECOVERY_MS) continue;
        seen.idleMs -= DEFENSIVE_RECOVERY_MS;
        seen.payouts--;
        if (seen.payouts <= 0) decayed.delete(attackerId);
      }
      if (decayed.size === 0) actor.defensiveDecay = null;
    }
  }

  private noteAssailant(target: ActorRuntime, attackerId: string, swingMs: number): number {
    const onMe = (target.assailants ??= new Map());
    onMe.set(attackerId, swingMs + ASSAILANT_GRACE_MS);
    return onMe.size;
  }

  private forgetSpentAssailants(tickMs: number) {
    for (const actor of this.actors.values()) {
      const onMe = actor.assailants;
      if (!onMe) continue;
      for (const [attackerId, remainingMs] of onMe) {
        const left = countDown(remainingMs, tickMs);
        if (left > 0) onMe.set(attackerId, left);
        else onMe.delete(attackerId);
      }
      if (onMe.size === 0) actor.assailants = null;
    }
  }

  private flagCombat(actor: ActorRuntime) {
    actor.statuses = enterCombat(actor.statuses);
    this.noteStatusReading(actor);
  }

  inCombat(id: string): boolean {
    const actor = this.actors.get(id);
    return actor ? inCombat(actor.statuses) : false;
  }

  standIdle(id: string) {
    const actor = this.actors.get(id);
    if (!actor) return;
    actor.input = { directions: [] };
    actor.attacking = false;
    this.cancelCasting(actor);
  }

  /**
   * Only a resident takes a brain turn to read its hurt, so a name queued for a
   * player would never leave `pendingHurt` and would keep `isAtRest` false.
   */
  private notePendingHurt(targetId: string, attackerId: string) {
    if (!this.isConcealed(attackerId)) {
      this.pendingStrikes.push({ victimId: targetId, attackerId });
    }
    if (!this.actors.get(targetId)?.resident) return;
    const attackers = this.pendingHurt.get(targetId);
    if (attackers) attackers.push(attackerId);
    else this.pendingHurt.set(targetId, [attackerId]);
  }

  private applyDamage(
    target: ActorRuntime,
    amount: number,
    blame?: Blame,
    { interrupts = true }: { interrupts?: boolean } = {},
  ) {
    const before = this.hpOf(target);
    if (before === null) return;

    if (amount > 0 && interrupts) this.interrupt(target);
    if (amount > 0) this.flagCombat(target);
    if (amount > 0) this.endStatusesOnDamage(target);

    this.floatSwing(target, "hit", amount);

    const after = before - amount;
    target.hp = Math.max(0, after);
    if (target.hp === 0) this.kill(target, blame);
  }

  private interrupt(target: ActorRuntime) {
    this.cancelExtraction(target, EXTRACT_INTERRUPTED_NOTICE);
    if (target.casting && !target.casting.uninterruptible) {
      this.cancelCasting(target, CAST_INTERRUPTED_NOTICE);
    }
  }

  private applyHealing(target: ActorRuntime, amount: number): number {
    if (amount <= 0) return 0;
    const stats = this.battlerOf(target);
    const before = this.hpOf(target);
    if (!stats || before === null) return 0;

    const restored = Math.min(amount, stats.maxHp - before);
    if (restored <= 0) return 0;

    target.hp = before + restored;
    this.floatSwing(target, "heal", restored);
    return restored;
  }

  private kill(target: ActorRuntime, blame?: Blame) {
    const loc = this.tryLocate(target);
    this.cancelExtraction(target);
    this.cancelCasting(target);

    this.forgetWalk(target);
    this.planSearches.delete(target.id);
    this.actors.delete(target.id);
    this.forgetTileIndex();
    if (loc && !target.hidden) {
      this.noteTransition("disappear", loc.placed.tileId, loc, loc.stackIndex);
    }
    this.map = loc
      ? removeTileAt(this.map, loc.x, loc.y, loc.z, loc.stackIndex)
      : despawnActor(this.map, target.id);
    this.pendingHurt.delete(target.id);
    this.pendingAlerts.delete(target.id);
    this.wanted.delete(target.id);
    this.forgetAlertsAbout(target.id);
    for (const actor of this.actors.values()) {
      if (actor.targetId === target.id) actor.targetId = null;
      actor.assailants?.delete(target.id);
      if (actor.brain) forgetBody(actor.brain, target.id);
    }

    if (loc && target.resident) {
      const kit = this.dropKit(spilled(target.equipment, this.tilesById), loc);
      const remains = this.dropRemains(target, loc, blame);
      for (const dropped of [kit, remains]) if (dropped) this.armLoot(dropped);
    } else if (loc) {
      this.dropCorpse(target, loc, blame);
    }

    this.pendingDeaths.push(this.deathOf(target, loc, blame));

    if (loc) this.reindexCells([{ x: loc.x, y: loc.y, z: loc.z }]);
  }

  private deathOf(
    target: ActorRuntime,
    loc: ActorLocation | null,
    blame: Blame | undefined,
  ): Death {
    const before = target.masteryXp ?? {};
    const masteryXp = target.resident ? null : experienceAfterDeath(before);
    return {
      id: target.id,
      equipment: target.resident ? emptyEquipment() : this.rebirthKit(target.equipment),
      masteryXp,
      tags: target.tags,
      cost: masteryXp && deathCost(before, masteryXp, this.packedOf(target.equipment).length > 0),
      at: loc && { x: loc.x, y: loc.y, z: loc.z },
      name: loc
        ? bodyNameFor({ tileId: loc.placed.tileId, name: target.name }, this.tilesById)
        : null,
      blame: blame ?? null,
    };
  }

  /**
   * The kit a player comes back with: everything they died with, their bags
   * emptied into the corpse of all but what is `keptOnDeath`, topped up from
   * the `player` tile's kit. The starter bag is emptied because the kit may
   * author one with things in it, and a death must not mint those again.
   */
  private rebirthKit(died: Equipment): Equipment {
    const kept = { ...died };
    for (const slot of packSlots(died, this.tilesById)) {
      const pack = died[slot];
      if (!pack) continue;
      const contents = (pack.contents ?? []).filter((held) => keptOnDeath(held, this.tilesById));
      kept[slot] = { ...pack, contents };
    }
    const starter = this.rollKit(PLAYER_TILE_ID);
    const bag = starter.bag && { ...starter.bag, contents: [] };
    return toppedUpKit(kept, { ...starter, bag }, this.tilesById);
  }

  /**
   * What a player's bags held that a death takes, a bag moved into a hand
   * included, so holding it as you die does not save what is in it.
   */
  private packedOf(equipment: Equipment): ItemInstance[] {
    return packSlots(equipment, this.tilesById)
      .flatMap((slot) => equipment[slot]?.contents ?? [])
      .filter((held) => !keptOnDeath(held, this.tilesById));
  }

  /**
   * All or nothing: a floor without room for the whole kit takes none of it,
   * and the kit is lost with the body rather than half of it left behind.
   */
  private dropKit(carried: readonly ItemInstance[], at: ActorLocation): Dropped | null {
    if (carried.length === 0) return null;
    const placements = carried.map(placementFromInstance);
    const cell = this.dropOnFloor(at, placements, this.midBody(at));
    return cell && { cell, placements };
  }

  /**
   * An item that poured into a pile already on the floor no longer exists
   * under its own id, so its entry finds nothing and the pile stays.
   */
  private armLoot({ cell, placements }: Dropped) {
    for (const placed of placements) {
      if (placed.itemId) this.decay.armLoot(placed.itemId, cell, LOOT_LIFETIME_MS);
    }
  }

  private dropOnFloor(where: Coord, placements: PlacedTile[], tossedFrom?: MidBody): Coord | null {
    const at = landingFor(this.map, where, placements, this.tilesById);
    if (!at) return null;

    let tossed = 0;
    for (const placed of placements) {
      const stackIndex = landingIndex(getStack(this.map, at.x, at.y, at.z));
      this.map = appendItem(this.map, at.x, at.y, at.z, placed, this.tilesById);
      if (tossedFrom && this.noteToss(placed, { ...at, stackIndex }, tossedFrom, tossed)) {
        tossed++;
      }
    }
    return { x: at.x, y: at.y, z: at.z };
  }

  private dropRemains(target: ActorRuntime, at: ActorLocation, blame?: Blame): Dropped | null {
    const def = this.tilesById[at.placed.tileId];
    const remains = def ? resolveBattler(def)?.remains : undefined;
    if (!remains || !this.tilesById[remains]) return null;

    const placements: PlacedTile[] = [
      {
        tileId: remains,
        itemId: mintItemId(),
        engraved: bodyNameFor({ tileId: at.placed.tileId, name: target.name }, this.tilesById),
        ...(blame ? { description: causeOfDeath(blame) } : {}),
      },
    ];
    const cell = this.dropOnFloor(at, placements);
    return cell && { cell, placements };
  }

  /**
   * A player leaves one container, engraved with who they were and how they
   * died, holding everything their bags held; the bags stay on their back.
   * A catalogue without the corpse tile loses all of it, as a floor with no
   * room does.
   */
  private dropCorpse(target: ActorRuntime, at: ActorLocation, blame?: Blame) {
    if (!this.tilesById[PLAYER_CORPSE_TILE_ID]) return;
    this.dropOnFloor(at, [
      {
        tileId: PLAYER_CORPSE_TILE_ID,
        itemId: mintItemId(),
        engraved: bodyNameFor({ tileId: at.placed.tileId, name: target.name }, this.tilesById),
        ...(blame ? { description: causeOfDeath(blame) } : {}),
        contents: this.packedOf(target.equipment),
      },
    ]);
  }

  private ageProjectiles(tickMs: number) {
    if (this.liveProjectiles.length > 0) {
      this.liveProjectiles = ageFlights(
        this.liveProjectiles,
        tickMs,
        this.tilesById,
        this.liveFlightEffects,
      );
    }
    if (this.liveFlightEffects.length > 0) {
      this.liveFlightEffects = ageEffects(this.liveFlightEffects, tickMs);
    }
  }

  private queueBlow(delayMs: number, land: () => void) {
    if (delayMs <= 0) {
      land();
      return;
    }
    this.blowsInFlight.push({ remainingMs: delayMs, land });
  }

  private landArrivedBlows(tickMs: number) {
    if (this.blowsInFlight.length === 0) return;
    const waiting: BlowInFlight[] = [];
    const arrived: BlowInFlight[] = [];
    for (const blow of this.blowsInFlight) {
      blow.remainingMs = countDown(blow.remainingMs, tickMs);
      (blow.remainingMs <= 0 ? arrived : waiting).push(blow);
    }
    /**
     * Swapped before anything lands rather than after, so a blow that kills
     * somebody cannot be walked over twice by a re-entrant tick.
     */
    this.blowsInFlight = waiting;
    for (const blow of arrived) blow.land();
  }

  private ageDamageNumbers(tickMs: number) {
    if (this.liveDamage.length === 0) return;
    let expired = false;
    for (const number of this.liveDamage) {
      number.elapsedMs += tickMs;
      if (number.elapsedMs >= DAMAGE_NUMBER_LIFETIME_MS) expired = true;
    }
    if (expired) {
      this.liveDamage = this.liveDamage.filter(
        (number) => number.elapsedMs < DAMAGE_NUMBER_LIFETIME_MS,
      );
    }
  }

  private battlerOf(
    actor: ActorRuntime,
    hand: Hand | null = this.handOf(actor),
  ): FightingStats | null {
    const body = this.bodyOf(actor);
    if (!body) return null;
    const memo = actor.battler;
    if (
      memo &&
      memo.body === body &&
      memo.equipment === actor.equipment &&
      memo.hand === hand &&
      memo.statuses === actor.statuses &&
      memo.hp === actor.hp &&
      memo.tilesById === this.tilesById &&
      memo.statusDefs === this.statusDefs
    ) {
      return memo.stats;
    }
    const base = effectiveBattler(body, actor.equipment, this.tilesById, hand);
    /**
     * The stored figure rather than {@link hpOf}, which reads this function
     * and would recurse. Statuses that read HP see the raw number for this
     * reason: the clamp exists so a lowered maximum cannot leave somebody
     * overfull, not to change what they have.
     */
    const stats = withStatusModifiers(
      base,
      actor.statuses,
      this.statusDefs,
      actor.hp ?? base.maxHp,
    );
    actor.battler = {
      body,
      equipment: actor.equipment,
      hand,
      statuses: actor.statuses,
      hp: actor.hp,
      tilesById: this.tilesById,
      statusDefs: this.statusDefs,
      stats,
    };
    return stats;
  }

  private boostedMasteriesOf(actor: ActorRuntime): Masteries {
    return boostedMasteries(this.bodyOf(actor)?.masteries ?? {}, actor.equipment, this.tilesById);
  }

  private baseBattlerOf(
    actor: ActorRuntime,
    hand: Hand | null = this.handOf(actor),
  ): FightingStats | null {
    const body = this.bodyOf(actor);
    if (!body) return null;
    return effectiveBattler(body, actor.equipment, this.tilesById, hand);
  }

  private attributesOf(actor: ActorRuntime): Attributes | null {
    const body = this.bodyOf(actor);
    const loc = this.tryLocate(actor);
    const bodyDef = loc ? this.tilesById[loc.placed.tileId] : undefined;
    if (!body || !bodyDef) return null;
    return attributesOf({
      body,
      bodyDef,
      equipment: actor.equipment,
      tilesById: this.tilesById,
      statuses: actor.statuses,
      statusDefs: this.statusDefs,
      hp: actor.hp,
    });
  }

  private handOf(actor: ActorRuntime): Hand | null {
    return handToSwing(
      actor.equipment,
      this.tilesById,
      actor.nextHand,
      this.bodyOf(actor)?.masteries ?? {},
    );
  }

  private statusName(id: string): string {
    return this.statusDefs[id]?.name ?? id;
  }

  private blameForSwing(attacker: ActorRuntime, hand: Hand | null): Blame {
    const by = this.bodyName(attacker.id) ?? undefined;
    const held = hand ? attacker.equipment[hand] : null;
    if (held) {
      return {
        source: this.tilesById[held.tileId]?.name ?? held.tileId,
        ...(by ? { by } : {}),
        byId: attacker.id,
      };
    }
    const natural = resolveBattler(this.defFor(attacker))?.naturalWeapon;
    return {
      source: natural?.name?.trim() || UNNAMED_WEAPON,
      ...(by ? { by } : {}),
      byId: attacker.id,
    };
  }

  private grantStatus(
    actor: ActorRuntime,
    grant: StatusGrant,
    causedBy?: string,
    elements?: readonly Element[],
    blame?: Blame,
  ): StatusGrantOutcome {
    const def = this.statusDefs[grant.id];
    if (!def) return "refused";
    if (isImmune(resolveBattler(this.defFor(actor)), grant.id)) return "refused";
    if (this.standsInWhatRemoves(actor, grant.id)) return "refused";
    if (def.tone === "bad" && causedBy !== undefined) {
      const causer = this.actors.get(causedBy);
      if (causer && !this.mayHarm(causer, actor)) return "refused";
    }
    const already = actor.statuses.some((instance) => instance.defId === def.id);
    const masteries = this.boostedMasteriesOf(actor);
    const range = landingRange(grant, def, {
      AGILITY: masteryLevel(masteries, "agility"),
      TOUGHNESS: masteryLevel(masteries, "toughness"),
    });
    actor.statuses = applyStatus(actor.statuses, def, this.rng, range, causedBy, elements, blame);
    if (!already) this.say(actor.id, statusAcquiredNotice(def.name));
    this.noteStatusReading(actor);
    return already ? "refreshed" : "acquired";
  }

  private noteStatusReading(actor: ActorRuntime) {
    const reading = statusReading(actor.statuses);
    if (this.statusReadings.get(actor.id) === reading) return;
    this.statusReadings.set(actor.id, reading);
    this.statusesChanged.add(actor.id);
  }

  private tickStatuses(tickMs: number) {
    for (const actor of this.actors.values()) {
      if (actor.statuses.length === 0) continue;

      const base = this.baseBattlerOf(actor);
      if (!base) continue;

      const { statuses, hpChanges } = advanceStatuses(
        actor.statuses,
        tickMs,
        {
          hp:
            this.hpOf(
              actor,
              withStatusModifiers(base, actor.statuses, this.statusDefs, actor.hp ?? base.maxHp),
            ) ?? base.maxHp,
          maxHp: base.maxHp,
          statuses: actor.statuses,
        },
        this.statusDefs,
      );
      actor.statuses = statuses;
      this.noteStatusReading(actor);

      for (const change of hpChanges) {
        if (change.amount < 0) {
          const damage = this.elementalDamage(actor, -change.amount, change.elements);
          /**
           * A burn or a poison ticking is not a blow: it would otherwise break
           * every cast and every gather for as long as it lasts, and a cure
           * could never be cast while the thing it cures is on you.
           */
          this.applyDamage(actor, damage, change.blame, { interrupts: false });
          this.awardCausedDamage(actor, change.causedBy, damage, change.elements ?? NO_ELEMENTS);
          const causer = change.causedBy ? this.actors.get(change.causedBy) : undefined;
          if (causer && damage > 0) this.flagCombat(causer);
          if (actor.hp === 0) break;
          continue;
        }
        if (change.amount === 0) continue;
        this.applyHealing(actor, change.amount);
      }
    }
  }

  private elementalDamage(
    victim: ActorRuntime,
    damage: number,
    elements: readonly Element[] | undefined,
  ): number {
    if (!elements?.length || damage <= 0) return damage;
    const body = this.bodyOf(victim);
    if (!body) return damage;

    const multiplier = effectiveness(
      elements,
      bodyElements(body, victim.equipment, this.tilesById),
    );
    if (multiplier === NEUTRAL) return damage;
    return Math.max(1, Math.round(damage * multiplier));
  }

  private castContextFor(actor: ActorRuntime): CastContext | null {
    const from = this.tryLocate(actor);
    if (!from) return null;

    const targetActor = actor.targetId ? this.actors.get(actor.targetId) : undefined;
    const to = targetActor ? this.tryLocate(targetActor) : null;

    const body = this.bodyOf(actor);
    return {
      map: this.map,
      tilesById: this.tilesById,
      equipment: actor.equipment,
      masteries: body?.masteries ?? {},
      boosted: this.boostedMasteriesOf(actor),
      caster: this.casterPointOf(actor, from),
      casting: actor.casting?.progress ?? null,
      spells: this.spellsOf(actor),
      spellCooldownsMs: actor.spellCooldownMs,
      target: to ? this.castPointOf(to) : null,
      mayHarmTarget: targetActor ? this.mayHarm(actor, targetActor) : true,
      incapacitated: this.incapacitated(actor),
    };
  }

  private spellsOf(actor: ActorRuntime): readonly NaturalSpell[] {
    return resolveBattler(this.defFor(actor))?.spells ?? NO_SPELLS;
  }

  private castPointOf(loc: ActorLocation): CastPoint {
    return { ...this.reachPointOf(loc), stackIndex: loc.stackIndex };
  }

  private casterPointOf(actor: ActorRuntime, from: ActorLocation): CasterPoint {
    const facing = actorDirection(from);
    const tileId = from.placed.tileId;
    const to = actor.walk?.to;
    if (!to) return { ...this.castPointOf(from), facing, tileId };

    const stack = getStack(this.map, to.x, to.y, to.z);
    return {
      x: to.x,
      y: to.y,
      z: to.z,
      stackIndex: stack.length,
      elevAbs: absoluteStandingElevation(to.z, stack, this.tilesById),
      facing,
      tileId,
    };
  }

  spells(id: string = LOCAL_ACTOR_ID): SpellButton[] {
    const actor = this.actors.get(id);
    const context = actor ? this.castContextFor(actor) : null;
    return context ? castableSpells(context) : [];
  }

  beltOpen(id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    const loc = actor ? this.tryLocate(actor) : null;
    return loc != null && atRuneForge(this.map, this.tilesById, loc);
  }

  cast(slot: CastSlot, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor) return false;

    const context = this.castContextFor(actor);
    if (!context) return false;

    const stone = spellIn(context, slot);
    if (!stone) return false;
    const held = slot.from === "square" ? actor.equipment[slot.square] : null;
    if (slot.from === "square" && !held) return false;

    const verdict = castability(context, slot);
    if (!verdict.ok) {
      const notice = castRefusalNotice(verdict.reason);
      if (notice) this.say(id, notice);
      return false;
    }

    const durationMs = castDurationMs(stone, context.masteries, context.boosted);
    if (durationMs <= 0) {
      this.resolveCast(actor, slot, stone, context);
      return true;
    }

    this.cancelExtraction(actor);
    const aimed = needsTarget(stone);
    const targetId = castTargetOf(actor, aimed);
    const area = castAreaOf(stone);
    actor.casting = {
      itemId: held?.id ?? null,
      uninterruptible: stone.uninterruptible === true,
      aimed,
      progress: {
        remainingMs: durationMs,
        durationMs,
        slot,
        ...(targetId ? { targetId } : {}),
        ...(area ? { area } : {}),
      },
    };
    return true;
  }

  cancelCast(id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor?.casting) return false;
    this.cancelCasting(actor);
    return true;
  }

  private advanceCastings(tickMs: number) {
    for (const actor of this.actors.values()) {
      this.advanceCasting(actor, tickMs);
    }
  }

  private advanceCasting(actor: ActorRuntime, tickMs: number) {
    const run = actor.casting;
    if (!run) return;
    if (this.incapacitated(actor)) {
      this.cancelCasting(actor, CAST_INTERRUPTED_NOTICE);
      return;
    }

    const targetId = castTargetOf(actor, run.aimed);
    if (run.progress.targetId !== targetId) {
      const { targetId: _was, ...rest } = run.progress;
      run.progress = targetId ? { ...rest, targetId } : rest;
    }

    if (targetId && !this.castReachesTarget(actor, run)) {
      this.cancelCasting(actor, CAST_OUT_OF_REACH_NOTICE);
      return;
    }

    run.progress.remainingMs = countDown(run.progress.remainingMs, tickMs);
    if (run.progress.remainingMs > 0) return;
    this.finishCasting(actor, run);
  }

  /**
   * True when the square now holds a different item, or the caster or the stone cannot be
   * found: `finishCasting` ends those casts without a notice, so they are not broken here.
   */
  private castReachesTarget(actor: ActorRuntime, run: CastingRun): boolean {
    const slot = run.progress.slot;
    if (slot.from === "square" && actor.equipment[slot.square]?.id !== run.itemId) return true;
    const context = this.castContextFor(actor);
    if (!context) return true;
    const stone = spellIn(context, slot);
    if (!stone) return true;
    return targetInReach(context, stone);
  }

  private finishCasting(actor: ActorRuntime, run: CastingRun) {
    actor.casting = null;

    const slot = run.progress.slot;
    if (slot.from === "square") {
      const held = actor.equipment[slot.square];
      if (!held || held.id !== run.itemId) return;
    }

    const context = this.castContextFor(actor);
    if (!context) return;
    const stone = spellIn(context, slot);
    if (!stone) return;
    if (!castability(context, slot).ok) return;

    this.resolveCast(actor, slot, stone, context);
  }

  private resolveCast(
    actor: ActorRuntime,
    slot: CastSlot,
    stone: ArcaneStoneItem,
    context: CastContext,
  ) {
    const elements = spellElements(stone.requirements);

    this.spendCooldown(actor, slot, stone);
    this.grantExperience(actor, practiceEarnings(elements));
    this.dressCaster(actor, stone.casterEffect);

    const heardAt = this.tryLocate(actor);
    if (stone.effect.kind === "bolt") {
      this.castBolt(actor, slot, stone, stone.effect, elements);
    } else if (stone.effect.kind === "dash") {
      this.dash(actor, stone.effect.cells);
    } else this.castConjure(actor, slot, context, stone.effect, elements);

    if (heardAt) this.recordCastSound(actor, heardAt, stone);
  }

  private spellName(actor: ActorRuntime, slot: CastSlot): string {
    if (slot.from === "natural") return slot.name;
    const held = actor.equipment[slot.square];
    if (!held) return UNNAMED_SPELL;
    return this.tilesById[held.tileId]?.name ?? held.tileId;
  }

  private recordCastSound(actor: ActorRuntime, at: ActorLocation, stone: ArcaneStoneItem) {
    if (!stone.sound?.trim()) return;
    this.recordNoise(actor.id, at, stone.sound, stone.soundStyle);
  }

  private cancelCasting(actor: ActorRuntime, notice?: string) {
    if (!actor.casting) return;
    actor.casting = null;
    if (notice) this.say(actor.id, notice);
  }

  private spendCooldown(actor: ActorRuntime, slot: CastSlot, stone: ArcaneStoneItem) {
    if (slot.from === "natural") {
      actor.spellCooldownMs[slot.name] = stone.cooldownMs;
      this.equipmentChanged.add(actor.id);
      return;
    }
    const held = actor.equipment[slot.square];
    if (!held) return;
    this.setEquipment(actor, {
      ...actor.equipment,
      [slot.square]: { ...held, cooldownMs: stone.cooldownMs },
    });
  }

  private castBolt(
    actor: ActorRuntime,
    slot: CastSlot,
    stone: ArcaneStoneItem,
    effect: Extract<StoneEffect, { kind: "bolt" }>,
    elements: readonly Element[],
  ) {
    const onTarget = effect.on === "target";
    const subject = onTarget
      ? actor.targetId
        ? this.actors.get(actor.targetId)
        : undefined
      : actor;
    if (!subject) return;

    const atSomebodyElse = subject !== actor;

    const stats = this.battlerOf(subject);
    const before = this.hpOf(subject);
    if (!stats || before === null) return;

    const body = this.bodyOf(actor);
    if (!body) return;
    const boosted = this.boostedMasteriesOf(actor);

    const landing = atSomebodyElse ? this.rollStoneLanding(actor, stats, stone, boosted) : "landed";
    const landed = landing === "landed";

    let flightMs = 0;
    if (atSomebodyElse) {
      flightMs = this.fireBolt(effect.projectile, actor, subject, landed);
      const at = this.tryLocate(actor);
      const on = this.tryLocate(subject);
      if (at && on) this.turnToward(actor, at, on);
    }

    const spell = this.spellName(actor, slot);
    const caster = this.bodyName(actor.id);

    /** Rolled even when the blow did not land, so a miss takes the same draws a hit does. */
    const rolledMove = this.rollHealthMove(subject, effect, stone, elements, {
      stats,
      masteries: body.masteries,
      boosted,
    });
    const rolledGrants = this.boltInflicts(effect.statuses);
    const move = landed ? rolledMove : null;
    const grants = landed ? rolledGrants : NOTHING_INFLICTED;

    if (atSomebodyElse && (move?.kind === "harm" || !landed)) {
      this.flagCombat(actor);
      this.flagCombat(subject);
    }

    const casterId = actor.id;
    const subjectId = subject.id;
    const projectile = effect.projectile;
    this.queueBlow(flightMs, () =>
      this.landBolt({
        casterId,
        subjectId,
        atSomebodyElse,
        projectile,
        landing,
        physical: stone.physical,
        potential: rolledMove?.kind === "harm" ? rolledMove.potential : 0,
        move,
        grants,
        cures: effect.cures ?? [],
        knockback: landed && atSomebodyElse ? (effect.knockback ?? 0) : 0,
        casterAt: this.tryLocate(actor),
        elements,
        spell,
        caster,
        blame: { source: spell, ...(caster ? { by: caster } : {}), byId: casterId },
        ...(effect.area
          ? {
              area: {
                area: effect.area,
                requirements: stone.requirements,
                physical: stone.physical,
                masteries: body.masteries,
                boosted,
              },
            }
          : {}),
        ...(effect.groundMs
          ? {
              ground: {
                ms: effect.groundMs,
                statusIds: (effect.statuses ?? []).map((grant) => grant.id),
              },
            }
          : {}),
      }),
    );
  }

  private landBolt(bolt: {
    casterId: string;
    subjectId: string;
    atSomebodyElse: boolean;
    projectile: string | null | undefined;
    landing: CastLanding;
    physical: PhysicalBlow | undefined;
    potential: number;
    move: HealthMove | null;
    grants: readonly StatusGrant[];
    cures: readonly string[];
    knockback: number;
    casterAt: Coord | null;
    elements: readonly Element[];
    spell: string;
    caster: string | null;
    blame: Blame;
    area?: AreaCast;
    ground?: GroundCast;
  }): void {
    const subject = this.actors.get(bolt.subjectId);
    if (!subject) return;
    const actor = this.actors.get(bolt.casterId);

    if (bolt.atSomebodyElse) this.notePendingHurt(subject.id, bolt.casterId);

    if (bolt.landing === "missed") this.floatSwing(subject, "miss", 0);
    else if (bolt.landing === "dodged") this.dodgeCast(subject, actor);
    else this.strikeBody(bolt.subjectId, bolt.projectile);

    /** Read before the hit: a hit that kills takes the subject off the board, and its area still lands. */
    const landedAt = bolt.area || bolt.ground ? this.areaCentreOf(subject) : null;
    const centre = bolt.area ? landedAt : null;

    const harmless = bolt.move?.kind === "harm" && actor && !this.mayHarm(actor, subject);
    if (bolt.physical && bolt.atSomebodyElse && actor && this.mayHarm(actor, subject)) {
      this.awardBlowDefence(actor, subject, bolt.landing, bolt.potential);
    }
    if (bolt.move && !harmless) {
      this.applyHealthMove(bolt.move, subject, actor, bolt);
    }

    if (this.hpAfterHit(subject) > 0) this.afflict(subject, bolt.grants, bolt.cures, bolt);
    const standing = this.actors.get(subject.id) === subject;
    if (bolt.knockback > 0 && bolt.casterAt && actor && standing && this.mayHarm(actor, subject)) {
      this.knockBack(subject, bolt.casterAt, bolt.knockback);
    }
    if (bolt.area && centre) this.landArea(centre, bolt.area, bolt);
    if (bolt.ground && landedAt) this.afflictGround(landedAt, bolt.area?.area, bolt.ground, bolt);
  }

  /**
   * A status takes the ground whatever its chance, and it is put on from the
   * bolt's own cell only, so an area's cells are reached by line of sight from
   * there unless the area goes through walls.
   */
  private afflictGround(
    centre: AreaCentre,
    area: SpellArea | undefined,
    ground: GroundCast,
    from: { casterId: string; elements: readonly Element[] },
  ) {
    const range = { fromMs: ground.ms, toMs: ground.ms };
    const light = (cell: Coord, statusIds: readonly string[]) => {
      for (const statusId of statusIds) {
        const def = this.statusDefs[statusId];
        if (!def) continue;
        for (const sufferer of sufferersIn(this.map, cell, statusId, this.tilesById)) {
          this.endure.afflict(
            cell,
            sufferer.tileId,
            sufferer.endure,
            def,
            range,
            from.casterId,
            from.elements,
          );
        }
      }
    };

    light({ x: centre.x, y: centre.y, z: centre.z }, ground.statusIds);
    const areaIds = area?.statuses?.map((grant) => grant.id) ?? [];
    if (!area || areaIds.length === 0) return;
    for (const at of areaGroundCells(this.map, this.tilesById, centre, area)) {
      if (!reachesInArea(this.map, this.tilesById, centre, at, area)) continue;
      light({ x: at.x, y: at.y, z: at.z }, areaIds);
    }
  }

  /**
   * Taken only for a stone that throws a blow at somebody else, which is
   * fixed by the stone and the target rather than by any roll, so the draw
   * count still never depends on an outcome.
   */
  private rollStoneLanding(
    caster: ActorRuntime,
    subjectStats: FightingStats,
    stone: ArcaneStoneItem,
    masteries: Masteries,
  ): CastLanding {
    if (!aimedBlow(stone)) return "landed";
    const casterStats = this.battlerOf(caster);
    const dodge = casterStats ? dodgeChanceAgainst(subjectStats, casterStats) : 0;
    return rollCastLanding(stoneHitChance(stone, masteries), dodge, this.rng);
  }

  /** A physical cast teaches whoever it was thrown at what a swing of the same power would. */
  private awardBlowDefence(
    caster: ActorRuntime,
    subject: ActorRuntime,
    landing: CastLanding,
    potential: number,
  ) {
    const maxHp = this.battlerOf(subject)?.maxHp;
    if (maxHp === undefined) return;
    this.awardDefence(
      caster,
      subject,
      {
        missed: landing === "missed",
        dodged: landing === "dodged",
        damage: 0,
        potentialDamage: potential,
        inflicted: NOTHING_INFLICTED,
      },
      maxHp,
    );
  }

  private dodgeCast(subject: ActorRuntime, caster: ActorRuntime | undefined) {
    const on = this.tryLocate(subject);
    const from = caster ? this.tryLocate(caster) : null;
    if (!on || !from) return;
    subject.strike = dodgeAway(
      reachPointAt(this.map, this.tilesById, on),
      reachPointAt(this.map, this.tilesById, from),
    );
  }

  private areaCentreOf(actor: ActorRuntime): AreaCentre | null {
    const loc = this.tryLocate(actor);
    return loc ? reachPointAt(this.map, this.tilesById, loc) : null;
  }

  private afflict(
    subject: ActorRuntime,
    grants: readonly StatusGrant[],
    cures: readonly string[],
    from: { casterId: string; caster: string | null; spell: string; elements: readonly Element[] },
  ) {
    for (const statusId of cures) this.clearStatus(subject, statusId);
    for (const grant of grants) {
      this.grantStatus(subject, grant, from.casterId, from.elements, {
        source: this.statusName(grant.id),
        by: possessive(from.caster, from.spell),
        byId: from.casterId,
      });
    }
  }

  /**
   * Centred on where the bolt landed, so the subject is inside its own area
   * and takes both the single hit and the area's share when `affects` lets it.
   * A harmful area whose caster has gone hurts nobody else, because nothing is
   * left to ask whether it may.
   */
  private landArea(
    centre: AreaCentre,
    cast: AreaCast,
    from: {
      casterId: string;
      caster: string | null;
      spell: string;
      elements: readonly Element[];
      blame: Blame;
    },
  ) {
    const { area } = cast;
    const actor = this.actors.get(from.casterId);
    const harmful = this.areaHarms(area);
    const casterAt = actor ? this.tryLocate(actor) : null;

    for (const body of this.actors.values()) {
      const isCaster = body.id === from.casterId;
      if (!affectsBody(area.affects, isCaster)) continue;
      if (harmful && !isCaster && !(actor && this.mayHarm(actor, body))) continue;
      const at = this.tryLocate(body);
      if (!at) continue;
      const point = reachPointAt(this.map, this.tilesById, at);
      if (!reachesInArea(this.map, this.tilesById, centre, point, area)) continue;
      this.strikeInArea(body, actor, isCaster, cast, from);
      if (isCaster || !area.knockback) continue;
      /** A body in the centre cell is no further out one way than another, so it is sent away from the caster. */
      const origin = at.x === centre.x && at.y === centre.y ? casterAt : centre;
      if (!origin) continue;
      if (actor && !area.damage) {
        this.notePendingHurt(body.id, actor.id);
        this.flagCombat(actor);
        this.flagCombat(body);
      }
      this.knockBack(body, origin, area.knockback);
    }

    this.raiseAreaBurst(centre, area);
  }

  private areaHarms(area: SpellArea): boolean {
    if ((area.damage ?? 0) > 0 || (area.knockback ?? 0) > 0) return true;
    return (area.statuses ?? []).some((grant) => this.statusDefs[grant.id]?.tone === "bad");
  }

  private strikeInArea(
    body: ActorRuntime,
    actor: ActorRuntime | undefined,
    isCaster: boolean,
    cast: AreaCast,
    from: {
      casterId: string;
      caster: string | null;
      spell: string;
      elements: readonly Element[];
      blame: Blame;
    },
  ) {
    const stats = this.battlerOf(body);
    if (!stats || (this.hpOf(body) ?? 0) <= 0) return;

    const move = this.rollHealthMove(body, cast.area, cast, from.elements, {
      stats,
      masteries: cast.masteries,
      boosted: cast.boosted,
    });
    if (move) {
      if (move.kind === "harm" && !isCaster && actor) {
        this.notePendingHurt(body.id, actor.id);
        this.flagCombat(actor);
        this.flagCombat(body);
        if (cast.physical) this.awardBlowDefence(actor, body, "landed", move.potential);
      }
      this.applyHealthMove(move, body, actor, {
        ...from,
        atSomebodyElse: !isCaster,
        physical: cast.physical,
      });
    }

    if ((this.hpOf(body) ?? 0) <= 0) return;
    this.afflict(body, this.boltInflicts(cast.area.statuses), cast.area.cures ?? [], from);
  }

  private raiseAreaBurst(centre: AreaCentre, area: SpellArea) {
    if (!area.burst) return;
    const cells = areaFloorCells(this.map, this.tilesById, centre, area);
    if (cells.length === 0) return;
    const burst: AreaBurstNote = {
      id: `area-${this.nextAreaId++}`,
      x: centre.x,
      y: centre.y,
      cells,
      burst: area.burst,
    };
    this.pendingAreaBursts.push(burst);
    this.liveFlightEffects.push(...areaBurstEffects(burst.id, cells, area.burst));
  }

  private rollHealthMove(
    subject: ActorRuntime,
    effect: { damage?: number; variance?: number },
    stone: { requirements?: Masteries | undefined; physical?: PhysicalBlow | undefined },
    elements: readonly Element[],
    context: { stats: FightingStats; masteries: Masteries; boosted: Masteries },
  ): HealthMove | null {
    if (!effect.damage) return null;

    const power = spellPower(
      effect.damage,
      stone.requirements,
      context.masteries,
      stone.physical,
      context.boosted,
    );
    const roll: [number, number] = [this.rng.next(), this.rng.next()];
    const guardRoll = this.rng.next();
    const rolled = Math.round(power * damageFraction(effect.variance ?? 0, roll));

    if (effect.damage < 0) {
      const amount = Math.max(0, -rolled);
      return { kind: "mend", amount, potential: amount };
    }

    const guard = spellGuard(stone.physical, context.stats, this.boostedMasteriesOf(subject));
    const through = damageAfterGuard(rolled, guard, guardRoll);
    return {
      kind: "harm",
      amount: this.elementalDamage(subject, through, elements),
      potential: rolled,
    };
  }

  private applyHealthMove(
    move: HealthMove,
    subject: ActorRuntime,
    actor: ActorRuntime | undefined,
    context: {
      atSomebodyElse: boolean;
      elements: readonly Element[];
      blame: Blame;
      physical?: PhysicalBlow | undefined;
    },
  ) {
    if (move.kind === "harm") {
      if (move.amount <= 0) {
        this.floatSwing(subject, "resisted", 0);
        return;
      }
      /**
       * Trimmed to what the subject has left: a body with three points can
       * only lose three, and this is also what experience is paid on —
       * without the trim, a caster finishing off a nearly-dead body would be
       * paid for hit points that were never there.
       */
      const dealt = Math.min(move.amount, this.hpOf(subject) ?? 0);
      if (dealt <= 0) return;
      this.applyDamage(subject, dealt, context.blame);
      if (context.atSomebodyElse && actor) {
        this.awardCastDamage(actor, subject, dealt, context.elements, context.physical);
      }
      return;
    }

    const restored = this.applyHealing(subject, move.amount);
    if (restored <= 0 || !actor) return;
    this.grantCasting(actor, restored, context.elements, () => SELF_SPELL_MULTIPLIER);
  }

  private boltInflicts(statuses: readonly WeaponStatus[] | undefined): readonly StatusGrant[] {
    if (!statuses?.length) return NOTHING_INFLICTED;
    return inflictedBy(
      statuses,
      statuses.map(() => this.rng.next()),
    );
  }

  private awardCastDamage(
    caster: ActorRuntime,
    victim: ActorRuntime,
    damage: number,
    elements: readonly Element[],
    physical: PhysicalBlow | undefined,
  ) {
    if (caster.resident) return;
    const body = this.bodyOf(caster);
    const victimRating = this.ratingOf(victim);
    if (!body || victimRating === null) return;

    const multiplierFor = (mastery: Mastery) =>
      masteryMultiplier(victimRating, body.masteries, mastery);
    if (physical) this.grantExperience(caster, blowEarnings(damage, physical, multiplierFor));
    else this.grantCasting(caster, damage, elements, multiplierFor);
  }

  private fireBolt(
    projectileTileId: string | undefined,
    from: ActorRuntime,
    to: ActorRuntime,
    connected: boolean,
  ): number {
    if (!projectileTileId) return 0;
    const start = this.tryLocate(from);
    const end = this.tryLocate(to);
    if (!start || !end) return 0;
    return this.fireProjectile(projectileTileId, start, end, connected);
  }

  private castConjure(
    actor: ActorRuntime,
    slot: CastSlot,
    context: CastContext,
    effect: ConjureEffect,
    elements: readonly Element[],
  ) {
    const def = this.tilesById[effect.tileId];
    if (!def) return;

    const landings = conjureLandings(context, effect);
    if (!landings) return;

    if (effect.consumesCaster) {
      this.kill(actor, { source: this.spellName(actor, slot) });
    } else if (!effect.area) {
      const casting = this.tryLocate(actor);
      if (casting) this.turnToward(actor, casting, landings[0]!.at);
    }

    const stoodOn = landings.flatMap((landing) => {
      const stood = this.placeConjured(actor, def, landing, elements);
      return stood ? [stood] : [];
    });
    this.settleBoardNow();
    for (const stood of stoodOn) {
      if (stood !== actor) this.notePendingHurt(stood.id, actor.id);
      this.statusOnArrival(stood);
    }
  }

  /**
   * Checked again because a consumed caster has died between the landing being
   * found and the body arriving, and may have spilled its kit into that cell.
   * Returns whoever it was laid under, for the caller to settle the board
   * once and then hand them the tile's status.
   */
  private placeConjured(
    actor: ActorRuntime,
    def: TileDef,
    where: ConjureLanding,
    elements: readonly Element[],
  ): ActorRuntime | undefined {
    const at = where.at;
    if (!canPlace(this.map, at.x, at.y, at.z, def, this.tilesById).ok) return undefined;

    const stack = getStack(this.map, at.x, at.y, at.z);
    const stoodId = where.under == null ? undefined : stack[where.under]?.owner;
    const next = [...stack];
    const stackIndex = where.under ?? next.length;
    const owner = resolveActor(def) ? this.residentIds.mint() : undefined;
    const placed: PlacedTile = {
      tileId: def.id,
      ...(isDirectional(def) ? { direction: DEFAULT_FACING } : {}),
      ...(isItem(def) ? { itemId: mintItemId() } : {}),
      ...(owner ? { owner } : { castBy: actor.id }),
      ...(!owner && elements.length ? { castElements: [...elements] } : {}),
    };
    next.splice(stackIndex, 0, placed);
    this.map = replaceStack(this.map, at.x, at.y, at.z, next);
    if (owner) {
      this.residentHomes.set(owner, { x: at.x, y: at.y, z: at.z });
      this.addResident(owner, def.id, { ...at, stackIndex });
    }
    this.noteTransition("appear", def.id, at, stackIndex);
    this.reindexCells([at]);
    return stoodId ? this.actors.get(stoodId) : undefined;
  }

  statusesOf(id: string): readonly StatusInstance[] | null {
    return this.actors.get(id)?.statuses ?? null;
  }

  statusPatchesOf(id: string): { defId: string; remainingMs: number; durationMs: number }[] | null {
    const statuses = this.actors.get(id)?.statuses;
    if (!statuses) return null;
    return statuses.map(({ defId, remainingMs, durationMs }) => ({
      defId,
      remainingMs,
      durationMs,
    }));
  }

  storedHpOf(id: string): number | null {
    const actor = this.actors.get(id);
    if (!actor || actor.hp === null) return null;
    const stats = this.battlerOf(actor);
    if (!stats || actor.hp >= stats.maxHp) return null;
    return actor.hp;
  }

  private bodyOf(actor: ActorRuntime): BattlerDef | null {
    const loc = this.tryLocate(actor);
    if (!loc) return null;
    const def = this.tilesById[loc.placed.tileId];
    const authored = def ? resolveBattler(def) : null;
    if (!authored || actor.resident) return authored;

    const memo = actor.earnedBody;
    if (memo?.authored === authored) return memo.body;

    actor.masteryXp ??= xpFromMasteries(authored.masteries);
    const body = { ...authored, masteries: masteriesFromXp(actor.masteryXp) };
    actor.earnedBody = { authored, body };
    return body;
  }

  /**
   * The star over a body, which experience and creature brains weigh too. A
   * player's is what they have trained; every other body's is `rateBody` over
   * what it holds and wears.
   */
  private ratingOf(actor: ActorRuntime): number | null {
    if (!actor.resident) {
      const body = this.bodyOf(actor);
      return body ? rating(body.masteries) : null;
    }
    const loc = this.tryLocate(actor);
    const def = loc ? this.tilesById[loc.placed.tileId] : undefined;
    const body = def ? resolveBattler(def) : null;
    if (!def || !body) return null;

    const held = EQUIPMENT_SLOTS.map((slot) => actor.equipment[slot]?.tileId ?? "").join(",");
    const known = this.shownRatings.get(actor.id);
    if (known?.def === def && known.held === held) return known.rating;
    const braced =
      body.knockbackImmune || wornStopsKnockback(actor.equipment, this.tilesById, body.masteries);
    const worn = { ...body, knockbackImmune: braced };
    const reading = rateBody(def, worn, swingsWith(worn, actor.equipment, this.tilesById), {
      tilesById: this.tilesById,
      statusDefs: this.statusDefs,
    });
    this.shownRatings.set(actor.id, { def, held, rating: reading.rating });
    return reading.rating;
  }

  /**
   * A hit that kills has already taken the body off the board and the actor
   * out of `actors`, and `hpOf` would then sweep the whole board looking for
   * the body before answering null.
   */
  private hpAfterHit(actor: ActorRuntime): number {
    if (this.actors.get(actor.id) !== actor) return 0;
    return this.hpOf(actor) ?? 0;
  }

  private hpOf(
    actor: ActorRuntime,
    stats: FightingStats | null = this.battlerOf(actor),
  ): number | null {
    if (!stats) return null;
    actor.hp ??= stats.maxHp;
    /**
     * Clamped on read rather than on write, so lowering a tile's maximum in
     * the editor cannot leave a creature standing there overfull.
     */
    return Math.min(actor.hp, stats.maxHp);
  }

  setTarget(actorId: string | null, id: string = LOCAL_ACTOR_ID) {
    const actor = this.actors.get(id);
    if (!actor) return;
    actor.targetId = actorId === actor.id ? null : actorId;
  }

  setAttackMode(enabled: boolean, id: string = LOCAL_ACTOR_ID) {
    const actor = this.actors.get(id);
    if (!actor) return;
    actor.attacking = enabled;
  }

  setPvp(enabled: boolean, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor) return false;
    if (!this.canSetPvp(id)) return false;
    actor.pvp = enabled;
    if (!enabled) this.wanted.delete(id);
    return true;
  }

  canSetPvp(id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor) return false;
    if (actor.resident) return false;
    return !inCombat(actor.statuses);
  }

  pvpOf(id: string): boolean {
    return this.actors.get(id)?.pvp ?? false;
  }

  setHidden(enabled: boolean, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor || actor.resident) return false;
    if (actor.hidden === enabled) return true;
    const loc = this.tryLocate(actor);
    if (loc) {
      this.noteTransition(enabled ? "disappear" : "appear", loc.placed.tileId, loc, loc.stackIndex);
    }
    actor.hidden = enabled;
    return true;
  }

  hiddenOf(id: string): boolean {
    return this.actors.get(id)?.hidden ?? false;
  }

  private isConcealed(id: string): boolean {
    return this.actors.get(id)?.hidden === true;
  }

  private visibleAttackers(attackers: readonly string[] | undefined): readonly string[] {
    if (!attackers) return EMPTY_ATTACKERS;
    if (!attackers.some((id) => this.isConcealed(id))) return attackers;
    return attackers.filter((id) => !this.isConcealed(id));
  }

  private combatantOf(actor: ActorRuntime): Combatant {
    const pvp = actor.resident ? resolveBattler(this.defFor(actor))?.pvp === true : actor.pvp;
    return { id: actor.id, resident: actor.resident, pvp };
  }

  private mayHarm(from: ActorRuntime, to: ActorRuntime): boolean {
    return mayHarm(this.combatantOf(from), this.combatantOf(to));
  }

  private actorEmitters(): ExtraEmitter[] {
    const out: ExtraEmitter[] = [];
    for (const actor of this.actors.values()) {
      const state = actor.brain?.state;
      if (state === undefined) continue;
      const emit = resolveBrain(this.defFor(actor))?.states[state]?.emit;
      if (emit) out.push({ channel: emit.channel, value: emit.value });
    }
    return out;
  }

  private emitterSignature(emitters: ExtraEmitter[]): string {
    return emitters.map((e) => `${e.channel}=${e.value}`).join(",");
  }

  /**
   * A random step asks `canWalk` and `stepLeavesGround` of the same cell up to
   * four times per direction before it takes it: the drop check, the hazard
   * check, its landing and `chooseStep`. Both read only the board, so the
   * answers are kept until the board, the body's cell or its tile changes.
   */
  private stepChecks: StepChecks | null = null;

  private stepChecksAt(loc: ActorLocation, def: TileDef): StepChecks {
    const known = this.stepChecks;
    if (
      known !== null &&
      known.map === this.map &&
      known.def === def &&
      known.loc.x === loc.x &&
      known.loc.y === loc.y &&
      known.loc.z === loc.z &&
      known.loc.stackIndex === loc.stackIndex
    ) {
      return known;
    }
    const fresh = { map: this.map, loc, def, walks: {}, leaves: {} };
    this.stepChecks = fresh;
    return fresh;
  }

  private walkCheck(
    loc: ActorLocation,
    direction: Octant,
    def: TileDef,
    opts?: CanWalkOpts,
  ): WalkCheck {
    const from = { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex };
    if (opts?.preferDescend || opts?.flyToLevel !== undefined) {
      return canWalk(this.map, from, direction, def, this.tilesById, opts);
    }
    const checks = this.stepChecksAt(loc, def);
    const sides = flies(def) ? null : sidesOf(direction);
    return (checks.walks[direction] ??= sides
      ? canWalkDiagonally(
          this.map,
          {
            x: loc.x,
            y: loc.y,
            abs: standingAbs(this.map, loc.x, loc.y, loc.z, loc.stackIndex, this.tilesById),
          },
          sides,
          (side) => this.walkCheck(loc, side, def),
          def,
          this.tilesById,
        )
      : canWalk(this.map, from, direction, def, this.tilesById));
  }

  private stepLeavesGround(loc: ActorLocation, direction: Direction, def: TileDef): boolean {
    const checks = this.stepChecksAt(loc, def);
    return (checks.leaves[direction] ??= this.leavesGround(loc, direction, def));
  }

  private leavesGround(loc: ActorLocation, direction: Direction, def: TileDef): boolean {
    if (flies(def)) return false;
    const { dx, dy } = DIR_DELTA[direction];
    const fromAbs = standingAbs(this.map, loc.x, loc.y, loc.z, loc.stackIndex, this.tilesById);
    return (
      surfacesInClimbBand(
        this.map,
        { x: loc.x, y: loc.y, abs: fromAbs },
        loc.x + dx,
        loc.y + dy,
        this.tilesById,
      ).length === 0
    );
  }

  private stepLandsInHazard(
    actor: ActorRuntime,
    loc: ActorLocation,
    direction: Direction,
  ): boolean {
    const def = this.defFor(actor);
    const check = this.walkCheck(loc, direction, def);
    if (!check.ok) return false;

    const landing = this.stepLandingCell(loc, direction, def, check.to);
    if (!landing) return false;
    if (unsafeToStepOn(this.map, landing, this.tilesById, this.statusDefs, def, actor.id)) {
      return true;
    }
    if (keepsTo(this.map, loc, def.movesOn) && !movesOnto(this.map, landing, def.movesOn)) {
      return true;
    }
    if (def.swims) return false;
    return !wadesAt(this.map, loc, this.tilesById) && wadesIn(this.map, landing, this.tilesById);
  }

  private stepLandingCell(
    loc: ActorLocation,
    direction: Direction,
    def: TileDef,
    walkedInto: Coord,
  ): Coord | null {
    if (!this.stepLeavesGround(loc, direction, def)) return walkedInto;
    const { dx, dy } = DIR_DELTA[direction];
    return dropLanding(
      this.map,
      loc.x + dx,
      loc.y + dy,
      standingAbs(this.map, loc.x, loc.y, loc.z, loc.stackIndex, this.tilesById),
      def,
      this.tilesById,
    );
  }

  /**
   * Plans a route to a cell with every leg a player has: doors opened by
   * hand, ladders and portals used. Only asked once `findPath`, which walks,
   * has failed, so the larger search is paid for the routes that need it.
   * True once a search is under way; it runs in `advancePlanSearches`, and
   * the body holds still until it ends.
   */
  private planAround(
    actor: ActorRuntime,
    loc: ActorLocation,
    at: Coord,
    order: { allowDrops: boolean | undefined; arrive: "beside" | "on" },
  ): boolean {
    this.planSearches.delete(actor.id);
    const key = `${walkKey(at)}>${order.arrive}`;
    const from = { x: loc.x, y: loc.y, z: loc.z };
    const failed = actor.failedPlan;
    if (failed?.key === key && !reached(this.elapsedMs - failed.atMs, BRAIN_PLAN_MEMORY_MS))
      return false;
    const occupied =
      order.arrive === "on" &&
      getStack(this.map, at.x, at.y, at.z).some(
        (placed) => placed.owner && placed.owner !== actor.id,
      );
    if (occupied) {
      actor.failedPlan = { key, atMs: this.elapsedMs };
      return false;
    }
    const def = this.defFor(actor);
    const board = removeTileAt(this.map, loc.x, loc.y, loc.z, loc.stackIndex);
    const world = {
      board,
      traveller: def,
      tilesById: this.tilesById,
      statusDefs: this.statusDefs,
      who: actor.id,
    };
    this.planSearches.set(actor.id, {
      actor,
      key,
      from,
      to: at,
      arrive: order.arrive,
      allowDrops: order.allowDrops,
      board,
      keepsDry: !def.swims && !wadesIn(board, from, this.tilesById),
      keepsTo: keepsTo(board, from, def.movesOn),
      search: new RouteSearch(
        world,
        from,
        cellGoal(at, order.arrive),
        BRAIN_PLAN_MAX_NODES,
        BRAIN_PLAN_DETOUR_SLACK,
      ),
    });
    return true;
  }

  private planning(actor: ActorRuntime, loc: Coord, at: Coord, arrive: "beside" | "on"): boolean {
    const running = this.planSearches.get(actor.id);
    return (
      running !== undefined &&
      running.arrive === arrive &&
      sameCoord(running.to, at) &&
      sameCoord(running.from, loc)
    );
  }

  /**
   * Shares `BRAIN_PLAN_TICK_NODES` between the plans being searched, an equal
   * part each. A search whose body has moved, died or stopped walking to that
   * goal is dropped first, so it is not paid for. Every search served goes to
   * the back of the queue, so one a rounded-up part left without nodes goes
   * first next tick.
   */
  private advancePlanSearches() {
    for (const [id, pending] of this.planSearches) {
      if (!this.stillPlanning(pending)) this.planSearches.delete(id);
    }
    let left = BRAIN_PLAN_TICK_NODES;
    const share = Math.ceil(BRAIN_PLAN_TICK_NODES / Math.max(1, this.planSearches.size));
    for (const [id, pending] of [...this.planSearches]) {
      if (left <= 0) break;
      const { search } = pending;
      const spent = search.explored;
      const step = search.step(Math.min(share, left));
      left -= search.explored - spent;
      this.planSearches.delete(id);
      if ("pending" in step) this.planSearches.set(id, pending);
      else this.settlePlan(pending, step);
    }
  }

  private stillPlanning(pending: PlanSearch): boolean {
    const { actor } = pending;
    if (this.actors.get(actor.id) !== actor) return false;
    const order = actor.walkOrder;
    if (order?.goal.of !== "cell" || order.arrive !== pending.arrive) return false;
    if (!sameCoord(order.goal.at, pending.to)) return false;
    const loc = this.tryLocate(actor);
    return loc !== null && sameCoord(loc, pending.from);
  }

  private settlePlan(pending: PlanSearch, outcome: NavOutcome) {
    const { actor, board, keepsDry, keepsTo: movesOn } = pending;
    const usable =
      outcome.ok &&
      outcome.legs.length > 0 &&
      outcome.legs.every(
        (leg) =>
          (leg.kind === "use" || !leg.drop || pending.allowDrops === true) &&
          !(keepsDry && wadesIn(board, leg.to, this.tilesById)) &&
          movesOnto(board, leg.to, movesOn),
      );
    if (!outcome.ok || !usable) {
      actor.failedPlan = { key: pending.key, atMs: this.elapsedMs };
      return;
    }
    actor.failedPlan = null;
    actor.plan = {
      to: walkKey(pending.to),
      arrive: pending.arrive,
      start: pending.from,
      legs: outcome.legs,
      next: 0,
    };
  }

  /**
   * Takes the next leg of the planned route, as the bots' `Pilot` does: a
   * door is pressed before the step through it, and noted in `doorBehind`
   * to be shut once the body has left the doorway. Null when there is no plan for this goal or the
   * body has left it, so the caller routes afresh.
   */
  private followPlan(
    actor: ActorRuntime,
    loc: ActorLocation,
    at: Coord,
    arrive: "beside" | "on",
  ): WalkOrderState | null {
    const plan = actor.plan;
    if (!plan) return null;
    if (plan.to !== walkKey(at) || plan.arrive !== arrive) {
      actor.plan = null;
      return null;
    }
    const here = { x: loc.x, y: loc.y, z: loc.z };
    while (plan.next < plan.legs.length && sameCoord(here, plan.legs[plan.next]!.to)) plan.next++;
    if (plan.next >= plan.legs.length) {
      actor.plan = null;
      return "arrived";
    }
    const from = plan.next === 0 ? plan.start : plan.legs[plan.next - 1]!.to;
    if (!sameCoord(here, from)) {
      actor.plan = null;
      return null;
    }
    const leg = plan.legs[plan.next]!;
    if (leg.kind === "use") {
      if (this.activateTeleport(this.refreshRef(leg.ref, null), actor.id)) return "walking";
      actor.plan = null;
      return null;
    }
    let doorway: DoorBehind | null = null;
    if (leg.opens) {
      const door = this.refreshRef(leg.opens, (placed) => {
        const def = this.tilesById[placed.tileId];
        return def && resolveSwitch(def);
      });
      const shut = getStack(this.map, door.x, door.y, door.z)[door.stackIndex];
      if (shut && opensToIntangible(shut, this.tilesById)) {
        if (this.activateSwitch(door, actor.id)) return "walking";
        actor.plan = null;
        return null;
      }
      if (shut)
        doorway = { door: { x: leg.to.x, y: leg.to.y, z: leg.to.z }, openedTileId: shut.tileId };
    }
    if (!this.applyStepRequest(actor, { directions: [leg.direction], flyToLevel: leg.to.z })) {
      actor.plan = null;
      return null;
    }
    actor.doorBehind = doorway ?? actor.doorBehind;
    return "walking";
  }

  /**
   * The stack index a planned leg named can have moved since, as bodies came
   * and went in that cell, so the thing is found again by what it is.
   */
  private refreshRef(ref: ObjectRef, is: ((placed: PlacedTile) => unknown) | null): ObjectRef {
    if (!is) return ref;
    const stack = getStack(this.map, ref.x, ref.y, ref.z);
    if (stack[ref.stackIndex] && is(stack[ref.stackIndex]!)) return ref;
    const found = stack.findIndex((placed) => is(placed));
    return found < 0 ? ref : { ...ref, stackIndex: found };
  }

  private closeDoorBehind(actor: ActorRuntime, behind: DoorBehind) {
    const { door, openedTileId } = behind;
    for (const z of [door.z, door.z + 1]) {
      const stack = getStack(this.map, door.x, door.y, z);
      const stackIndex = stack.findIndex((placed) => placed.tileId === openedTileId);
      if (stackIndex >= 0) {
        this.activateSwitch({ x: door.x, y: door.y, z, stackIndex }, actor.id);
        return;
      }
    }
  }

  private routeStep(
    actor: ActorRuntime,
    loc: ActorLocation,
    at: Coord,
    ask: RouteStepAsk,
  ): PathStep | "arrived" | null {
    const { allowDrops, arrive, maxNodes } = ask;
    const def = this.defFor(actor);
    const corner = ask.aroundBody && arrive === "beside" && this.hemmedIn(loc, at, def);
    const route: RouteAsked = {
      from: walkKey(loc),
      to: walkKey(at),
      allowDrops,
      arrive: corner ? "corner" : arrive,
      maxNodes,
    };
    if (this.failedJustNow(actor, route)) return null;
    const self = { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex };
    const homeward = actor.home !== null && walkKey(actor.home) === walkKey(at);
    const found = findPath(
      this.map,
      { at: self, self, who: actor.id },
      at,
      def,
      this.tilesById,
      this.statusDefs,
      {
        drops: allowDrops ? "anywhere" : "never",
        arrive: corner ? cornerOf(at) : arrive,
        avoidWade: !def.swims,
        movesOn: def.movesOn,
        ...(homeward
          ? { maxNodes: HOME_PATH_MAX_NODES, detourSlack: HOME_DETOUR_SLACK }
          : { maxNodes, detourSlack: detourSlackFor(maxNodes) }),
      },
    );
    if (!found.ok) {
      actor.failedRoute = { ...route, atMs: this.elapsedMs };
      return null;
    }
    actor.failedRoute = null;
    return found.route[0] ?? "arrived";
  }

  /**
   * True when this body can stand in none of the four cells a step from `at`
   * and a body holds at least one of them. A route "beside" somebody
   * surrounded that way has no cell to end on, though a weapon reaching 1.5
   * cells still strikes from a diagonal one. Four walls do not count: nothing
   * strikes round their corners.
   */
  private hemmedIn(loc: Coord, at: Coord, def: TileDef): boolean {
    let crowded = false;
    for (const direction of DIRECTIONS) {
      const { dx, dy } = DIR_DELTA[direction];
      const x = at.x + dx;
      const y = at.y + dy;
      if (loc.x === x && loc.y === y && loc.z === at.z) return false;
      const held = getStack(this.map, x, y, at.z).some(
        (placed) => placed.owner != null && !(def.id === PLAYER_TILE_ID && isPlayerBody(placed)),
      );
      if (!held && fitsTile(this.map, x, y, at.z, def, this.tilesById).ok) return false;
      crowded ||= held;
    }
    return crowded;
  }

  /**
   * A search that finds no way costs its whole node budget, and a brain asks
   * for the same walk every round. The same walk from the same cell is not
   * searched again for `failedRouteMemoryMs` of its budget, so a way that
   * opens in that time is found that much later.
   */
  private failedJustNow(actor: ActorRuntime, route: RouteAsked): boolean {
    const failed = actor.failedRoute;
    return (
      failed !== null &&
      !reached(this.elapsedMs - failed.atMs, failedRouteMemoryMs(failed.maxNodes)) &&
      failed.from === route.from &&
      failed.to === route.to &&
      failed.allowDrops === route.allowDrops &&
      failed.arrive === route.arrive &&
      failed.maxNodes === route.maxNodes
    );
  }

  private reaches(
    actor: ActorRuntime,
    loc: ActorLocation,
    targetId: string,
    route: RouteOptions,
  ): boolean {
    const at = this.walkGoalCell({ of: "body", id: targetId });
    if (at === null) return false;
    const ask: RouteStepAsk = {
      allowDrops: route.allowDrops,
      arrive: "beside",
      aroundBody: true,
      maxNodes: route.search ?? CHASE_MAX_NODES,
    };
    return this.routeStep(actor, loc, at, ask) !== null;
  }

  private setWalkOrder(actor: ActorRuntime, goal: WalkGoal, route: RouteOptions): WalkOrderState {
    const arrive = goal.of === "cell" && goal.arrive === "on" ? "on" : "beside";
    actor.walkOrder = {
      goal,
      allowDrops: route.allowDrops,
      arrive,
      maxNodes: route.search ?? CHASE_MAX_NODES,
    };
    if (!this.idle(actor)) return "walking";
    return this.driveWalkOrder(actor);
  }

  private driveWalkOrder(actor: ActorRuntime): WalkOrderState {
    const order = actor.walkOrder;
    if (!order) return "blocked";

    const at = this.walkGoalCell(order.goal);
    const loc = this.tryLocate(actor);
    if (!at || !loc) {
      actor.walkOrder = null;
      return "blocked";
    }

    const behind = actor.doorBehind;
    if (behind && !sameCoord(loc, behind.door)) {
      this.closeDoorBehind(actor, behind);
      actor.doorBehind = null;
    }
    if (order.goal.of === "cell") {
      const planned = this.followPlan(actor, loc, at, order.arrive);
      if (planned) return planned;
      if (this.planning(actor, loc, at, order.arrive)) return "walking";
    }
    const step = this.routeStep(actor, loc, at, {
      allowDrops: order.allowDrops,
      arrive: order.arrive,
      aroundBody: order.goal.of === "body",
      maxNodes: order.maxNodes,
    });
    if (step === null && order.goal.of === "cell" && this.planAround(actor, loc, at, order)) {
      return "walking";
    }
    if (step === null || step === "arrived") {
      actor.walkOrder = null;
      return step === "arrived" ? "arrived" : "blocked";
    }

    if (!this.applyStepRequest(actor, { directions: [step.direction], flyToLevel: step.to.z })) {
      actor.walkOrder = null;
      return "blocked";
    }
    return "walking";
  }

  private setFleeOrder(
    actor: ActorRuntime,
    loc: ActorLocation,
    threat: Coord,
    route: RouteOptions,
  ): WalkOrderState {
    const here = { x: loc.x, y: loc.y, z: loc.z };
    if (!this.stillWorthRunningTo(actor.refuge, here, threat)) {
      actor.refuge = this.findRefugeFor(actor, loc, threat, route);
    }
    if (!actor.refuge) return "blocked";

    actor.walkOrder = {
      goal: { of: "cell", at: actor.refuge },
      allowDrops: route.allowDrops,
      arrive: "on",
      maxNodes: PATH_MAX_NODES,
    };
    if (!this.idle(actor)) return "walking";
    const state = this.driveWalkOrder(actor);
    if (state !== "walking") actor.refuge = null;
    return state === "arrived" ? "walking" : state;
  }

  private stillWorthRunningTo(refuge: Coord | null, here: Coord, threat: Coord): boolean {
    if (!refuge) return false;
    if (refuge.x === here.x && refuge.y === here.y && refuge.z === here.z) {
      return false;
    }
    return walkDistance(refuge, threat) > walkDistance(here, threat);
  }

  private findRefugeFor(
    actor: ActorRuntime,
    loc: ActorLocation,
    threat: Coord,
    route: RouteOptions,
  ): Coord | null {
    const self = { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex };
    const def = this.defFor(actor);
    const found = findRefuge(
      this.map,
      { at: self, self, who: actor.id },
      threat,
      def,
      this.tilesById,
      this.statusDefs,
      {
        drops: route.allowDrops ? "anywhere" : "never",
        maxNodes: route.search ?? REFUGE_MAX_NODES,
        seenFrom: (cell) => hasLineOfSight(this.map, this.tilesById, threat, cell, def.height),
        avoidWade: !def.swims,
        movesOn: def.movesOn,
      },
    );
    /**
     * An empty route means the body has nowhere better than where it
     * stands, on the same terms `findRefuge` uses elsewhere for arrived —
     * not a failure, so it is folded into the same null return as one.
     */
    if (!found.ok || found.route.length === 0) return null;
    return found.route[found.route.length - 1]!.to;
  }

  /**
   * The cheapest cell to walk to that is out of `shelterFrom`. A flood, so the
   * answer is a cell the body can reach; it is kept for `SHELTER_MEMORY_MS`
   * from the cell it was asked on because a brain asks every round.
   */
  private nearestShelter(
    actor: ActorRuntime,
    loc: ActorLocation,
    shelterFrom: ShelterFrom,
    cells: number,
  ): Coord | null {
    const from = walkKey(loc);
    const known = actor.shelter;
    if (
      known !== null &&
      known.from === from &&
      known.shelterFrom === shelterFrom &&
      known.cells === cells &&
      !reached(this.elapsedMs - known.atMs, SHELTER_MEMORY_MS)
    ) {
      return known.at;
    }

    if (!this.mayShelterWithin(actor, loc, shelterFrom, cells)) {
      actor.shelter = { at: null, from, shelterFrom, cells, atMs: this.elapsedMs };
      return null;
    }

    const self = { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex };
    const flood = reachableCells(
      this.map,
      { at: self, self, who: actor.id },
      this.defFor(actor),
      this.tilesById,
      this.statusDefs,
      { maxCost: cells, maxNodes: SHELTER_MAX_NODES },
    );
    let best: { at: Coord; cost: number } | null = null;
    for (const cell of flood.values()) {
      if (best !== null && cell.cost >= best.cost) continue;
      if (this.exposedAt(cell.at, shelterFrom)) continue;
      best = cell;
    }
    actor.shelter = { at: best?.at ?? null, from, shelterFrom, cells, atMs: this.elapsedMs };
    return actor.shelter.at;
  }

  private mayShelterWithin(
    actor: ActorRuntime,
    loc: ActorLocation,
    shelterFrom: ShelterFrom,
    cells: number,
  ): boolean {
    const def = this.defFor(actor);
    if (flies(def)) return true;
    const abs = standingAbs(this.map, loc.x, loc.y, loc.z, loc.stackIndex, this.tilesById);
    return this.shelterIndex.mayShelterWithin(
      this.map,
      this.sky,
      { x: loc.x, y: loc.y, abs },
      cells,
      shelterFrom,
      this.tilesById,
    );
  }

  private exposedAt(at: Coord, shelterFrom: ShelterFrom): boolean {
    if (shelterFrom === "sky") return underOpenSky(this.map, at, this.tilesById);
    return weatherOn(this.map, this.sky, at, this.tilesById) === shelterFrom;
  }

  private walkGoalCell(goal: WalkGoal): Coord | null {
    if (goal.of === "cell") return goal.at;
    return this.isConcealed(goal.id) ? null : this.actorCell(goal.id);
  }

  private nearestOnTile(
    selfId: string,
    from: Coord,
    tileIds: readonly string[],
    untagged?: string,
  ): string | null {
    const accept = (id: string) => {
      if (id === selfId) return false;
      const actor = this.actors.get(id);
      if (actor === undefined || actor.hidden) return false;
      return untagged === undefined || !actor.tags.includes(untagged);
    };
    return nearestOnTiles(tileIds, (tileId) => this.columnsOnTile(tileId), from, accept);
  }

  /**
   * Each tile's list is in the index's order, which is inherited from `actors`
   * and is load-bearing: two bodies exactly as far away must resolve the same
   * way on every run, or a seeded world stops being reproducible. Whether a
   * body still exists or is hidden can change without the board changing, so
   * `nearestOnTile` asks that live rather than `TileColumns`.
   */
  private columnsOnTile(tileId: string): TileColumns {
    const index = (this.tileIndex ??= this.buildTileIndex());
    if (this.columns?.index !== index) {
      this.columns = { index, byTile: new Map(), before: this.columns?.byTile ?? null };
    }
    let columns = this.columns.byTile.get(tileId);
    if (!columns) {
      const ids = index.get(tileId) ?? NO_ACTORS;
      const before = this.columns.before?.get(tileId);
      columns = before ? before.relisted(ids) : TileColumns.listing(tileId, ids);
      this.columns.byTile.set(tileId, columns);
    }
    columns.refresh(this.map, this.bodyBoard);
    return columns;
  }

  private nearestThing(
    from: Coord,
    tileIds: ReadonlySet<string>,
    cells: number,
    sight: SightLevels,
  ): FoundThing | null {
    const mayHold = this.chunksHolding(from, tileIds, cells, sight);
    if (!mayHold) return null;
    for (let ring = 0; ring <= cells; ring++) {
      const found = this.thingInRing(from, tileIds, ring, sight, mayHold);
      if (found) return found;
    }
    return null;
  }

  private chunksHolding(
    from: Coord,
    tileIds: ReadonlySet<string>,
    cells: number,
    sight: SightLevels,
  ): ((x: number, y: number, z: number) => boolean) | null {
    const cx0 = chunkIndexOf(from.x - cells);
    const cy0 = chunkIndexOf(from.y - cells);
    const width = chunkIndexOf(from.x + cells) - cx0 + 1;
    const height = chunkIndexOf(from.y + cells) - cy0 + 1;
    const z0 = Math.max(MIN_LEVEL, from.z - sight.down);
    const z1 = Math.min(MAX_LEVEL, from.z + sight.up);
    if (z1 < z0) return null;
    const holds = new Uint8Array((z1 - z0 + 1) * width * height);
    let any = false;
    for (let z = z0; z <= z1; z++) {
      const level = this.map.levels[levelKey(z)];
      if (!level) continue;
      for (let cy = 0; cy < height; cy++) {
        for (let cx = 0; cx < width; cx++) {
          const chunk = level[chunkKeyAt(cx0 + cx, cy0 + cy)];
          if (!chunk) continue;
          const present = tileIdsInChunk(chunk);
          for (const id of tileIds) {
            if (!present.has(id)) continue;
            holds[((z - z0) * height + cy) * width + cx] = 1;
            any = true;
            break;
          }
        }
      }
    }
    if (!any) return null;
    return (x, y, z) =>
      holds[((z - z0) * height + (chunkIndexOf(y) - cy0)) * width + (chunkIndexOf(x) - cx0)] === 1;
  }

  private thingInRing(
    from: Coord,
    tileIds: ReadonlySet<string>,
    ring: number,
    sight: SightLevels,
    mayHold: (x: number, y: number, z: number) => boolean,
  ): FoundThing | null {
    for (let dx = -ring; dx <= ring; dx++) {
      const dy = ring - Math.abs(dx);
      for (const y of dy === 0 ? [from.y] : [from.y - dy, from.y + dy]) {
        const found = this.thingInColumn(from.x + dx, y, from.z, tileIds, sight, mayHold);
        if (found) return found;
      }
    }
    return null;
  }

  private thingInColumn(
    x: number,
    y: number,
    fromZ: number,
    tileIds: ReadonlySet<string>,
    sight: SightLevels,
    mayHold: (x: number, y: number, z: number) => boolean,
  ): FoundThing | null {
    for (let dz = -sight.down; dz <= sight.up; dz++) {
      const z = fromZ + dz;
      if (z < MIN_LEVEL || z > MAX_LEVEL) continue;
      if (!mayHold(x, y, z)) continue;
      for (const placed of getStack(this.map, x, y, z)) {
        if (tileIds.has(placed.tileId)) {
          return { at: { x, y, z }, tileId: placed.tileId };
        }
      }
    }
    return null;
  }

  private extractForBrain(actor: ActorRuntime, at: Coord, tileId: string): boolean {
    const run = actor.extraction;
    if (
      run &&
      run.tileId === tileId &&
      run.ref.x === at.x &&
      run.ref.y === at.y &&
      run.ref.z === at.z
    ) {
      return true;
    }
    const stackIndex = getStack(this.map, at.x, at.y, at.z).findIndex(
      (placed) => placed.tileId === tileId,
    );
    if (stackIndex < 0) return false;
    return this.extract({ ...at, stackIndex }, actor.id);
  }

  private switchForBrain(actor: ActorRuntime, at: Coord, tileId: string): boolean {
    const stackIndex = getStack(this.map, at.x, at.y, at.z).findIndex(
      (placed) => placed.tileId === tileId,
    );
    if (stackIndex < 0) return false;
    return this.activateSwitch({ ...at, stackIndex }, actor.id);
  }

  private consumeForBrain(actor: ActorRuntime, tileId: string | undefined): boolean {
    const index = this.edibleInBag(actor, tileId);
    if (index === null) return false;
    return this.consume({ kind: "slot", slot: { kind: "contents", index } }, actor.id);
  }

  private consumeOnGround(actor: ActorRuntime, at: Coord, tileId: string): boolean {
    const stackIndex = getStack(this.map, at.x, at.y, at.z).findIndex(
      (placed) => placed.tileId === tileId,
    );
    if (stackIndex < 0) return false;
    return this.consume({ kind: "floor", ref: { ...at, stackIndex } }, actor.id);
  }

  private walkDurationOf(actor: ActorRuntime, from: ActorLocation, direction: Octant): number {
    const def = this.defFor(actor);
    const speedPercent =
      walkSpeedPercentFrom(actor.statuses, this.statusDefs) +
      groundWalkSpeedPercent(this.map, from, this.tilesById);
    const stateMs = this.brainStateWalkDurationMs(actor, def);
    const straightMs =
      stateMs === undefined
        ? walkDurationMsFor(def, speedPercent)
        : walkDurationFrom(stateMs, speedPercent);
    return stepDurationMs(straightMs, direction);
  }

  private brainStateWalkDurationMs(actor: ActorRuntime, def: TileDef): number | undefined {
    const state = actor.brain?.state;
    if (state === undefined || actor.brainOff) return undefined;
    return resolveBrain(def)?.states[state]?.walkDurationMs;
  }

  private hasStatus(actor: ActorRuntime, id: string, atLeastMs: number | undefined): boolean {
    return actor.statuses.some(
      (instance) =>
        instance.defId === id && (atLeastMs === undefined || instance.remainingMs >= atLeastMs),
    );
  }

  private spellReadyFor(actor: ActorRuntime, position: number): boolean {
    const stone = this.spellsOf(actor)[position - 1];
    return stone !== undefined && (actor.spellCooldownMs[stone.name] ?? 0) <= 0;
  }

  private castForBrain(
    actor: ActorRuntime,
    position: number,
    targetId?: string | null,
  ): "cast" | "casting" | "no" {
    const stone = this.spellsOf(actor)[position - 1];
    if (stone === undefined) return "no";
    const spell = stone.name;

    const running = actor.casting?.progress.slot;
    if (running?.from === "natural" && running.name === spell) return "casting";

    if (needsTarget(stone)) {
      if (targetId === undefined && stone.effect.kind !== "conjure") return "no";
      actor.targetId = targetId ?? null;
    }
    if (!this.cast(naturalSlot(spell), actor.id)) return "no";
    return actor.casting ? "casting" : "cast";
  }

  private standOff(actor: ActorRuntime, targetId: string): StandOff | null {
    const target = this.actors.get(targetId);
    if (!target) return null;
    const from = this.tryLocate(actor);
    const to = this.tryLocate(target);
    if (!from || !to) return null;
    const reach = this.strikingReach(actor);
    if (!reach) return null;

    const fromPoint = this.reachPointOf(from);
    const toPoint = this.reachPointOf(to);
    const min = reach.min ?? 0;
    if (planDistanceSq(fromPoint, toPoint) < min * min) return "too_close";
    return canReach(this.map, this.tilesById, fromPoint, toPoint, reach)
      ? "in_position"
      : "too_far";
  }

  private strikingReach(actor: ActorRuntime): Reach | null {
    const masteries = this.bodyOf(actor)?.masteries ?? {};
    for (const hand of HANDS) {
      const weapon = weaponSwungBy(actor.equipment, this.tilesById, hand, masteries);
      if (weapon) return weapon.reach;
    }
    return this.battlerOf(actor)?.reach ?? null;
  }

  private healthShare(actor: ActorRuntime): number | null {
    const stats = this.battlerOf(actor);
    const hp = this.hpOf(actor);
    if (!stats || hp === null || stats.maxHp <= 0) return null;
    return Math.min(1, hp / stats.maxHp);
  }

  private edibleInBag(actor: ActorRuntime, tileId: string | undefined): number | null {
    const contents = actor.equipment.bag?.contents ?? [];
    for (const [index, instance] of contents.entries()) {
      if (tileId !== undefined && instance.tileId !== tileId) continue;
      const def = this.tilesById[instance.tileId];
      if (def && resolveConsumable(def)) return index;
    }
    return null;
  }

  private carryingInBag(actor: ActorRuntime, tileId: string | undefined): boolean {
    const contents = actor.equipment.bag?.contents ?? [];
    if (tileId === undefined) return contents.length > 0;
    return contents.some((instance) => instance.tileId === tileId);
  }

  private thingStillThere(at: Coord, tileId: string): boolean {
    return getStack(this.map, at.x, at.y, at.z).some((placed) => placed.tileId === tileId);
  }

  private buildTileIndex(): Map<string, string[]> {
    const index = new Map<string, string[]>();
    for (const actor of this.actors.values()) {
      const loc = this.tryLocate(actor);
      if (!loc) continue;
      const on = index.get(loc.placed.tileId);
      if (on) on.push(actor.id);
      else index.set(loc.placed.tileId, [actor.id]);
    }
    return index;
  }

  private actorCell(id: string): Coord | null {
    const actor = this.actors.get(id);
    if (!actor) return null;
    const loc = this.tryLocate(actor);
    return loc ? { x: loc.x, y: loc.y, z: loc.z } : null;
  }

  private idle(actor: ActorRuntime): boolean {
    return !this.shoving(actor) && !actor.walk && !actor.fall;
  }

  private readyToAct(actor: ActorRuntime): boolean {
    return this.idle(actor) && !this.incapacitated(actor);
  }

  canPush(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canPushFrom(this.map, this.tilesById, this.locate(actor), ref);
  }

  push(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const loc = this.locate(actor);
    const to = pushTargetFrom(this.map, this.tilesById, loc, ref);
    const direction = pushDirectionFrom(loc, ref);
    if (!to || !direction) return false;

    this.map = setEntityDirection(this.map, loc.x, loc.y, loc.z, loc.stackIndex, direction);

    const from = { x: ref.x, y: ref.y, z: ref.z };
    const shovedOwner = getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex]?.owner;
    const column = pushedColumn(this.map, ref);
    const count = column.length;
    const landed = getStack(this.map, to.x, to.y, to.z).length;
    this.map = moveColumn(this.map, ref, count, to, undefined);
    this.decay.carry(from, to, column, getStack(this.map, from.x, from.y, from.z));

    const object = { ...to, stackIndex: landed };
    actor.slide = {
      object,
      from,
      count,
      dropUnits: pushDropUnits(this.map, from, object, this.tilesById),
      elapsedMs: 0,
    };
    this.reindexCells([from, to]);

    const shoved = shovedOwner ? this.actors.get(shovedOwner) : undefined;
    if (shoved) this.arriveIn(shoved);
    return true;
  }

  canPickUp(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canPickUpFrom(this.map, this.tilesById, this.locate(actor), ref, actor.equipment);
  }

  pickUp(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const destination = pickUpDestination(
      this.map,
      this.tilesById,
      this.locate(actor),
      ref,
      actor.equipment,
    );
    if (!destination) return false;

    if (destination.kind === "slot") {
      const instance = this.takeFromBoard(ref, actor);
      if (!instance) return false;
      this.setEquipment(actor, {
        ...actor.equipment,
        [destination.slot]: instance,
      });
      return true;
    }

    const bag = actor.equipment.bag;
    if (!bag) return false;

    const placed = getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex];
    const taking = placed && instanceFromPlacement(placed);
    if (!taking) return false;
    const contents = stow(
      bag.contents ?? [],
      taking,
      capacityOf(bag, this.tilesById),
      this.tilesById,
    );
    if (!contents) return false;

    if (!this.takeFromBoard(ref, actor)) return false;
    this.setEquipment(actor, { ...actor.equipment, bag: { ...bag, contents } });
    return true;
  }

  canEquip(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canEquipFrom(this.map, this.tilesById, this.locate(actor), ref, actor.equipment);
  }

  equip(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const slot = equipSlotFrom(this.map, this.tilesById, this.locate(actor), ref, actor.equipment);
    if (!slot) return false;

    const instance = this.takeFromBoard(ref, actor);
    if (!instance) return false;

    this.setEquipment(actor, { ...actor.equipment, [slot]: instance });
    return true;
  }

  private takeFromBoard(ref: ObjectRef, by: ActorRuntime): ItemInstance | null {
    const placed = getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex];
    const instance = placed && instanceFromPlacement(placed);
    if (!instance) return null;

    this.noteTake(ref, this.locate(by));
    this.map = removeTileAt(this.map, ref.x, ref.y, ref.z, ref.stackIndex);
    this.reindexCells([{ x: ref.x, y: ref.y, z: ref.z }]);
    return instance;
  }

  consume(from: ConsumeSource, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor || this.incapacitated(actor)) return false;
    if (this.hpOf(actor) === null) return false;

    const eaten =
      from.kind === "floor"
        ? this.consumeFromFloor(actor, from.ref)
        : this.consumeFromSlot(actor, from.slot);
    if (!eaten) return false;
    const { consumable } = eaten;

    this.recordConsumeSound(actor, consumable);

    const grants = consumable.statuses ?? [];
    const rolls = grants.map(() => this.rng.next());
    for (const grant of inflictedBy(grants, rolls)) {
      this.grantStatus(actor, grant, undefined, undefined, {
        source: this.statusName(grant.id),
        by: eaten.name,
      });
    }

    if (consumable.hp < 0) {
      this.applyDamage(actor, -consumable.hp, { source: eaten.name });
    } else if (consumable.hp > 0) {
      this.applyHealing(actor, consumable.hp);
    }
    return true;
  }

  private tooFullFor(actor: ActorRuntime, consumable: ConsumableItem, name: string): boolean {
    const overLimit = overLimitFor(actor.statuses, consumable.statuses, this.statusDefs);
    if (overLimit === null) return false;
    this.say(actor.id, overLimitNotice(consumeVerb(consumable), name, overLimit));
    return true;
  }

  private recordConsumeSound(actor: ActorRuntime, consumable: ConsumableItem) {
    if (!consumable.sound?.trim()) return;
    const loc = this.tryLocate(actor);
    if (!loc) return;
    this.recordNoise(actor.id, loc, consumable.sound, consumable.soundStyle);
  }

  private consumeFromFloor(actor: ActorRuntime, ref: ObjectRef): Eaten | null {
    if (!this.readyToAct(actor)) return null;
    const loc = this.tryLocate(actor);
    if (!loc) return null;
    if (!canConsumeFrom(this.map, this.tilesById, loc, ref)) return null;

    const stack = getStack(this.map, ref.x, ref.y, ref.z);
    const placed = stack[ref.stackIndex];
    const def = placed && this.tilesById[placed.tileId];
    const consumable = def ? resolveConsumable(def) : null;
    if (!consumable || !placed || !def) return null;
    if (this.tooFullFor(actor, consumable, def.name)) return null;

    const left = peelOne(placed);
    const spent = left
      ? stack.map((held, i) => (i === ref.stackIndex ? left : held))
      : stack.filter((_, i) => i !== ref.stackIndex);
    const next = this.cellAfterLeaving(actor, ref, spent, consumable);
    if (!next) return null;
    this.noteTake(ref, loc);
    this.map = replaceStack(this.map, ref.x, ref.y, ref.z, next);
    this.reindexCells([{ x: ref.x, y: ref.y, z: ref.z }]);
    return { consumable, name: def.name };
  }

  private cellAfterLeaving(
    actor: ActorRuntime,
    ref: ObjectRef,
    spent: PlacedTile[],
    consumable: ConsumableItem,
  ): PlacedTile[] | null {
    const residue = this.residueOf(consumable);
    if (!residue) return spent;
    const next = stackWithItem(spent, placementFromInstance(residue), this.tilesById);
    const room = canReplaceStack(this.map, ref.x, ref.y, ref.z, next, this.tilesById);
    if (room.ok) return next;
    this.say(actor.id, noRoomToLeaveNotice(this.tilesById[residue.tileId]!.name));
    return null;
  }

  private leaveBehind(
    actor: ActorRuntime,
    loc: ActorLocation,
    emptied: ItemMoveResult,
    from: SlotRef,
    consumable: ConsumableItem,
  ): ItemMoveResult | null {
    const residue = this.residueOf(consumable);
    if (!residue) return emptied;
    const landed = leaveResidue(emptied.map, this.tilesById, loc, emptied.equipment, from, residue);
    if (landed) return landed;
    this.say(actor.id, noRoomToLeaveNotice(this.tilesById[residue.tileId]!.name));
    return null;
  }

  private residueOf(consumable: ConsumableItem): ItemInstance | null {
    const tileId = consumable.leaves;
    if (!tileId || !this.tilesById[tileId]) return null;
    return { id: mintItemId(), tileId };
  }

  private consumeFromSlot(actor: ActorRuntime, slot: SlotRef): Eaten | null {
    const loc = this.tryLocate(actor);
    if (!loc) return null;

    const instance = itemInSlot(this.map, this.tilesById, loc, actor.equipment, slot);
    const def = instance && this.tilesById[instance.tileId];
    const consumable = def ? resolveConsumable(def) : null;
    if (!consumable || !def) return null;
    if (this.tooFullFor(actor, consumable, def.name)) return null;

    const emptied = peelSlot(this.map, this.tilesById, loc, actor.equipment, slot);
    if (!emptied) return null;
    const landed = this.leaveBehind(actor, loc, emptied, slot, consumable);
    if (!landed) return null;

    this.map = landed.map;
    if (landed.equipment !== actor.equipment) {
      this.setEquipment(actor, landed.equipment);
    }
    return { consumable, name: def.name };
  }

  canMoveItem(from: SlotRef, to: SlotRef, count?: number, id: string = LOCAL_ACTOR_ID): boolean {
    return (
      this.planKitChange(id, (loc, equipment, depots) =>
        applyDepotMove(this.map, this.tilesById, loc, equipment, depots, id, from, to, count),
      ) != null
    );
  }

  moveItem(from: SlotRef, to: SlotRef, count?: number, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actors.get(id);
    if (!actor || this.incapacitated(actor)) return false;
    const loc = this.tryLocate(actor);
    if (!loc) return false;

    if (this.noteCoolingRefusal(actor, loc, from)) return false;
    if (isBodySlot(to) && this.noteCoolingRefusal(actor, loc, to)) return false;
    if (this.noteBeltRefusal(actor, loc, from, to)) return false;
    const refusal = bindingRefusal(
      this.map,
      this.tilesById,
      loc,
      actor.equipment,
      this.depots.of(actor.id),
      actor.id,
      from,
      to,
    );
    if (refusal) {
      this.say(actor.id, refusal);
      return false;
    }

    return this.applyKitChange(id, (at, equipment, depots) =>
      applyDepotMove(this.map, this.tilesById, at, equipment, depots, id, from, to, count),
    );
  }

  canSplitPile(slot: SlotRef, count: number, id: string = LOCAL_ACTOR_ID): boolean {
    return (
      this.planKitChange(id, (loc, equipment, depots) =>
        applyPileSplit(this.map, this.tilesById, loc, equipment, depots, slot, count),
      ) != null
    );
  }

  splitPile(slot: SlotRef, count: number, id: string = LOCAL_ACTOR_ID): boolean {
    return this.applyKitChange(id, (loc, equipment, depots) =>
      applyPileSplit(this.map, this.tilesById, loc, equipment, depots, slot, count),
    );
  }

  private planKitChange(
    id: string,
    change: (loc: ActorLocation, equipment: Equipment, depots: Depots) => DepotMoveResult | null,
  ): DepotMoveResult | null {
    const actor = this.actors.get(id);
    if (!actor || this.incapacitated(actor)) return null;
    const loc = this.tryLocate(actor);
    if (!loc) return null;
    return change(loc, actor.equipment, this.depots.of(actor.id));
  }

  private applyKitChange(
    id: string,
    change: (loc: ActorLocation, equipment: Equipment, depots: Depots) => DepotMoveResult | null,
  ): boolean {
    const actor = this.actors.get(id);
    const depots = actor && this.depots.of(actor.id);
    const moved = this.planKitChange(id, change);
    if (!actor || !moved) return false;

    this.map = moved.map;
    if (moved.equipment !== actor.equipment) {
      this.setEquipment(actor, moved.equipment);
    }
    if (moved.depots !== depots) this.depots.write(actor.id, moved.depots);
    return true;
  }

  canDrop(from: SlotRef, to: Coord, count?: number, id: string = LOCAL_ACTOR_ID): boolean {
    return this.dropCandidate(from, to, id, count) != null;
  }

  private noteBeltRefusal(
    actor: ActorRuntime,
    loc: ActorLocation,
    ...slots: readonly SlotRef[]
  ): boolean {
    if (slots.every((slot) => beltOpenFor(slot.kind, this.map, this.tilesById, loc))) return false;
    this.say(actor.id, BELT_CLOSED_NOTICE);
    return true;
  }

  private noteCoolingRefusal(actor: ActorRuntime, loc: ActorLocation, from: SlotRef): boolean {
    const instance = itemInSlot(this.map, this.tilesById, loc, actor.equipment, from);
    if (!instance || !stoneLocked(instance, this.tilesById)) return false;
    const def = this.tilesById[instance.tileId];
    this.say(actor.id, coolingNotice(instance.inscription?.trim() || def?.name || instance.tileId));
    return true;
  }

  private dropCandidate(
    from: SlotRef,
    to: Coord,
    id: string,
    count?: number,
  ): {
    actor: ActorRuntime;
    instance: ItemInstance;
    destination: DropDestination;
  } | null {
    const actor = this.actors.get(id);
    if (!actor || this.incapacitated(actor)) return null;
    const loc = this.tryLocate(actor);
    if (!loc) return null;

    const held = itemInSlot(this.map, this.tilesById, loc, actor.equipment, from);
    const instance = held && portionOf(held, count);
    if (!held || !instance) return null;

    const def = this.tilesById[instance.tileId];
    if (!def) return null;
    if (stoneLocked(held, this.tilesById)) return null;
    if (soulboundRefusal(held, this.tilesById)) return null;
    if (!beltOpenFor(from.kind, this.map, this.tilesById, loc)) return null;
    const destination = dropDestinationAt(this.map, this.tilesById, loc, to, def);
    if (!destination) return null;
    return { actor, instance, destination };
  }

  drop(from: SlotRef, to: Coord, count?: number, id: string = LOCAL_ACTOR_ID): boolean {
    const thrower = this.actors.get(id);
    const at = thrower ? this.tryLocate(thrower) : null;
    if (thrower && at && this.noteCoolingRefusal(thrower, at, from)) return false;
    if (thrower && at && this.noteBeltRefusal(thrower, at, from)) return false;
    if (thrower && at) {
      const held = itemInSlot(this.map, this.tilesById, at, thrower.equipment, from);
      const refusal = soulboundRefusal(held, this.tilesById);
      if (refusal) {
        this.say(thrower.id, refusal);
        return false;
      }
    }

    const candidate = this.dropCandidate(from, to, id, count);
    if (!candidate) return false;
    const { actor, instance, destination } = candidate;
    const thrownFrom = this.locate(actor);
    const origin = this.midBody(thrownFrom);

    const emptied = takeFromSlot(
      this.map,
      this.tilesById,
      thrownFrom,
      actor.equipment,
      from,
      countOf(instance),
    );
    if (!emptied) return false;

    const landed =
      destination.kind === "contents"
        ? stashInContainer(emptied.map, this.tilesById, destination.ref, instance)
        : appendItem(
            emptied.map,
            destination.at.x,
            destination.at.y,
            destination.at.z,
            placementFromInstance(instance),
            this.tilesById,
          );
    if (!landed) return false;

    this.map = landed;
    if (emptied.equipment !== actor.equipment) {
      this.setEquipment(actor, emptied.equipment);
    }

    if (destination.kind === "contents") return true;

    const rest = destination.at;
    const stackIndex = landingIndex(getStack(emptied.map, rest.x, rest.y, rest.z));
    this.reindexCells([rest]);
    this.settleBoardNow();
    this.noteToss(placementFromInstance(instance), { ...rest, stackIndex }, origin);
    return true;
  }

  private setEquipment(actor: ActorRuntime, changed: Equipment) {
    const next = actor.resident ? changed : bindKit(changed, this.tilesById, actor.id);
    actor.equipment = next;
    actor.carriedLights = carriedLightTileIds(next, this.tilesById);
    actor.outfit = wornOutfit(next, this.tilesById);
    if (!actor.resident) this.decay.armEquipment(next, this.tilesById);
    this.equipmentChanged.add(actor.id);
  }

  drainEquipmentChanges(): string[] {
    if (this.equipmentChanged.size === 0) return [];
    const changed = [...this.equipmentChanged];
    this.equipmentChanged.clear();
    return changed;
  }

  drainTagChanges(): string[] {
    if (this.tagsChanged.size === 0) return [];
    const changed = [...this.tagsChanged];
    this.tagsChanged.clear();
    return changed;
  }

  drainExtractionChanges(): string[] {
    if (this.extractionChanged.size === 0) return [];
    const changed = [...this.extractionChanged];
    this.extractionChanged.clear();
    return changed;
  }

  drainMasteryChanges(): string[] {
    if (this.masteriesChanged.size === 0) return [];
    const changed = [...this.masteriesChanged];
    this.masteriesChanged.clear();
    return changed;
  }

  drainStatusChanges(): string[] {
    if (this.statusesChanged.size === 0) return [];
    const changed = [...this.statusesChanged];
    this.statusesChanged.clear();
    return changed;
  }

  drainClockSet(): MinutesOfDay | null {
    const minutes = this.pendingClockSet;
    this.pendingClockSet = null;
    return minutes;
  }

  /** Null when no command set the weather; `weather: null` when one handed it back to `weatherAt`. */
  drainWeatherSet(): { weather: WeatherKind | null } | null {
    const set = this.pendingWeatherSet;
    this.pendingWeatherSet = null;
    return set;
  }

  canTakeReward(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canClaimRewardFrom(
      this.map,
      this.tilesById,
      this.locate(actor),
      ref,
      actor.equipment,
      actor.tags,
      this.ratingOf(actor),
    );
  }

  takeReward(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const loc = this.locate(actor);
    const reward = reachableRewardAt(this.map, this.tilesById, loc, ref);
    if (!reward) return false;
    if (actor.tags.includes(reward.tag)) return false;
    if (rewardShortfall(reward, this.ratingOf(actor))) return false;

    const giverDef = this.tilesById[getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex].tileId];
    if (!giverDef) return false;

    const bag = actor.equipment.bag!;
    const contents = stowReward(bag, reward, this.tilesById, mintItemId);
    if (!contents) return false;
    this.setEquipment(actor, { ...actor.equipment, bag: { ...bag, contents } });
    this.setTags(actor, [...actor.tags, reward.tag]);
    this.say(actor.id, rewardNotice(reward, giverDef, this.tilesById));
    if (reward.sound?.trim()) this.recordNoise(actor.id, loc, reward.sound, reward.soundStyle);
    return true;
  }

  canCraft(ref: ObjectRef, recipe: number, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canCraftFrom(this.map, this.tilesById, this.locate(actor), actor.equipment, ref, recipe);
  }

  craft(ref: ObjectRef, recipe: number, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const at = this.locate(actor);
    const chosen = craftableRecipe(this.map, this.tilesById, at, actor.equipment, ref, recipe);
    if (!chosen) return false;

    const random = () => this.rng.next();
    const result = runCraft(this.tilesById, actor.equipment, chosen.recipe, random, mintItemId);
    if (!result) return false;

    this.setEquipment(actor, result.equipment);
    const crafterTileId = getStack(this.map, ref.x, ref.y, ref.z)[ref.stackIndex]?.tileId;
    const crafterDef = crafterTileId ? this.tilesById[crafterTileId] : undefined;
    if (crafterTileId && crafterDef) {
      this.say(actor.id, craftNotice(chosen.craft, crafterDef, result.made, this.tilesById));
      this.noteCraft(crafterTileId, ref, result.made.length > 0 ? "succeeded" : "failed");
    }
    return true;
  }

  canExtract(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canBeginExtract(
      this.map,
      this.tilesById,
      this.locate(actor),
      actor.equipment,
      ref,
      actor.extraction?.progress ?? null,
    );
  }

  extract(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.canExtract(ref, id)) return false;

    const stack = getStack(this.map, ref.x, ref.y, ref.z);
    const placed = stack[ref.stackIndex];
    if (!placed) return false;
    const def = this.tilesById[placed.tileId];
    const extract = def && resolveExtract(def);
    if (!def || !extract) return false;

    const at = this.actorCell(actor.id);
    if (!at) return false;

    this.cancelExtraction(actor);
    this.cancelCasting(actor);

    const durationMs = extractDurationMs(extract, this.boostedMasteriesOf(actor));
    const run: ExtractionRun = {
      ref,
      tileId: placed.tileId,
      from: at,
      progress: {
        key: extractKey(ref, placed.tileId),
        remainingMs: durationMs,
        durationMs,
      },
    };

    if (durationMs <= 0) return this.finishExtraction(actor, run);

    this.reserve(run);
    this.setExtraction(actor, run);
    return true;
  }

  private reserve(run: ExtractionRun) {
    const { ref } = run;
    const stack = getStack(this.map, ref.x, ref.y, ref.z);
    const next = stack.map((current, i) =>
      i === ref.stackIndex ? withReservation(current, 1) : current,
    );
    this.map = replaceStack(this.map, ref.x, ref.y, ref.z, next);
  }

  private finishExtraction(actor: ActorRuntime, run: ExtractionRun): boolean {
    const stack = getStack(this.map, run.ref.x, run.ref.y, run.ref.z);
    const placed = stack[run.ref.stackIndex];
    if (!placed || placed.tileId !== run.tileId) return false;
    const def = this.tilesById[placed.tileId];
    const extract = def && resolveExtract(def);
    if (!def || !extract) return false;

    const yielded = rollExtract(extract, () => this.rng.next());
    if (!this.spendPull(run.ref, stack, placed, extract)) return false;
    this.notePull(placed.tileId, run.ref);
    if (yielded.length > 0) this.giveExtracted(actor, yielded);
    if (actor.extraction === run) this.setExtraction(actor, null);
    this.grantExperience(actor, extractEarnings(extract));

    this.say(actor.id, extractNotice(extract, def, yielded, this.tilesById));
    return true;
  }

  private spendPull(
    ref: ObjectRef,
    stack: readonly PlacedTile[],
    placed: PlacedTile,
    extract: ExtractInteraction,
  ): boolean {
    const after = placementAfterPull(placed, extract);
    if (!after && extract.tileId && !this.tilesById[extract.tileId]) return false;

    const next: PlacedTile[] = [];
    for (let i = 0; i < stack.length; i++) {
      const current = stack[i]!;
      if (i !== ref.stackIndex) {
        next.push(current);
        continue;
      }
      if (after) {
        next.push(after);
        continue;
      }
      if (!extract.tileId) continue;
      const { extractsLeft: _spent, ...rest } = withoutReservations(current);
      next.push({ ...rest, tileId: extract.tileId });
    }

    if (!canReplaceStack(this.map, ref.x, ref.y, ref.z, next, this.tilesById).ok) {
      return false;
    }
    this.map = replaceStack(this.map, ref.x, ref.y, ref.z, next);
    this.reindexCells([{ x: ref.x, y: ref.y, z: ref.z }]);
    if (!after) {
      this.noteTransition("disappear", placed.tileId, ref, ref.stackIndex);
      if (extract.tileId) this.noteTransition("appear", extract.tileId, ref, ref.stackIndex);
    }
    return true;
  }

  private giveExtracted(actor: ActorRuntime, tileIds: readonly string[]) {
    const bag = actor.equipment.bag;
    if (!bag) return;
    const contents = stowExtracted(bag, tileIds, this.tilesById, mintItemId);
    if (!contents) return;
    this.setEquipment(actor, {
      ...actor.equipment,
      bag: { ...bag, contents },
    });
  }

  runCommand(raw: string, id: string = LOCAL_ACTOR_ID): CommandReply {
    const parsed = parseCommand(raw);
    if (!parsed.ok) return this.refuse(id, parsed.refusal);

    const told = this.pendingNotices.length;
    const outcome = this.runParsedCommand(parsed.command, id);
    if (!outcome.ok) return this.refuse(id, outcome.refusal);

    const notice = this.pendingNotices.slice(told).find((pending) => pending.actorId === id);
    return {
      ok: true,
      notice: notice?.text ?? null,
      ids: [...(outcome.ids ?? [])],
      data: outcome.data,
    };
  }

  refuseCommand(
    id: string = LOCAL_ACTOR_ID,
    refusal: CommandRefusal = { kind: "notAdmin" },
  ): CommandReply {
    return this.refuse(id, refusal);
  }

  private refuse(id: string, refusal: CommandRefusal): CommandReply {
    const notice = commandRefusalNotice(refusal);
    this.say(id, notice);
    return { ok: false, notice, refusal };
  }

  private runParsedCommand(command: Command, id: string): CommandOutcome {
    switch (command.name) {
      case MASTERY_COMMAND:
        return this.runMasteryCommand(command, id);
      case TILE_COMMAND:
        return this.runTileCommand(command, id);
      case STATUS_COMMAND:
        return this.runStatusCommand(command, id);
      case HEALTH_COMMAND:
        return this.runHealthCommand(command, id);
      case GOTO_COMMAND:
        return this.runGotoCommand(command, id);
      case MOVE_COMMAND:
        return this.runMoveCommand(command, id);
      case TIME_COMMAND:
        return this.runTimeCommand(command, id);
      case WEATHER_COMMAND:
        return this.runWeatherCommand(command, id);
      case SPAWN_COMMAND:
        return this.runSpawnCommand(command, id);
      case DESPAWN_COMMAND:
        return this.runDespawnCommand(command, id);
      case GIVE_COMMAND:
        return this.runGiveCommand(command, id);
      case BRAIN_COMMAND:
        return this.runBrainCommand(command, id);
      case FIRE_COMMAND:
        return this.runFireCommand(command, id);
      case FACE_COMMAND:
        return this.runFaceCommand(command, id);
      case INVISIBLE_COMMAND:
        return this.runInvisibleCommand(command, id);
      case WHERE_COMMAND:
        return this.runWhereCommand(command, id);
    }
  }

  private runWhereCommand(command: WhereCommand, id: string): CommandOutcome {
    const targetId = command.target ?? id;
    const actor = this.actors.get(targetId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) {
      const refusal: CommandRefusal =
        command.target === null
          ? { kind: "nowhereToPlace" }
          : { kind: "noSuchTarget", typed: targetId };
      return { ok: false, refusal };
    }

    const at = { x: loc.x, y: loc.y, z: loc.z };
    const name = actor.id === id ? null : (this.bodyName(actor.id) ?? actor.id);
    this.say(id, whereNotice(name, at));
    return { ok: true, data: { command: WHERE_COMMAND, target: actor.id, at } };
  }

  private runInvisibleCommand(command: InvisibleCommand, id: string): CommandOutcome {
    if (!this.setHidden(command.on, id)) {
      return { ok: false, refusal: { kind: "noSuchTarget", typed: id } };
    }
    this.say(id, invisibleNotice(command.on));
    return { ok: true, data: { command: INVISIBLE_COMMAND, on: command.on } };
  }

  private runFaceCommand(command: FaceCommand, id: string): CommandOutcome {
    const targetId = command.target ?? id;
    const actor = this.actors.get(targetId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };

    this.turnActor(actor, loc, command.direction);
    const name = this.bodyName(actor.id) ?? actor.id;
    this.say(id, faceNotice(name, command.direction));
    return {
      ok: true,
      data: { command: FACE_COMMAND, target: actor.id, direction: command.direction },
    };
  }

  private runTimeCommand(command: TimeCommand, id: string): CommandOutcome {
    this.pendingClockSet = command.minutes;
    this.say(id, timeNotice(command.minutes));
    return { ok: true, data: { command: TIME_COMMAND, minutes: command.minutes } };
  }

  private runWeatherCommand(command: WeatherCommand, id: string): CommandOutcome {
    this.pendingWeatherSet = { weather: command.weather };
    this.say(id, weatherNotice(command.weather));
    return { ok: true, data: { command: WEATHER_COMMAND, weather: command.weather } };
  }

  private canStandIn(def: TileDef, to: Coord): boolean {
    const floorAbs = to.z * HEIGHT_PER_LEVEL;
    const surface = standingSurfacesBetween(
      this.map,
      to.x,
      to.y,
      floorAbs,
      floorAbs + MAX_STACK_HEIGHT,
      this.tilesById,
    ).find((candidate) => candidate.z === to.z);
    if (!surface) return false;
    return fitsAtElevation(this.map, to.x, to.y, surface.abs, def, this.tilesById).ok;
  }

  private runGotoCommand(
    command: Extract<Command, { name: typeof GOTO_COMMAND }>,
    id: string,
  ): CommandOutcome {
    const bodyId = command.target ?? id;
    const actor = this.actors.get(bodyId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) {
      const refusal: CommandRefusal =
        command.target === null
          ? { kind: "nowhereToPlace" }
          : { kind: "noSuchTarget", typed: bodyId };
      return { ok: false, refusal };
    }

    const level = command.at.z ?? this.levelOf(id);
    if (level === null) return { ok: false, refusal: { kind: "nowhereToPlace" } };
    const to = { x: command.at.x, y: command.at.y, z: level };
    const moved = this.putBodyAt(GOTO_COMMAND, actor, loc, to);
    if (moved.ok && actor.id !== id) {
      this.say(id, otherArrivalNotice(this.bodyName(actor.id) ?? actor.id, to));
    }
    return moved;
  }

  private runMoveCommand(
    command: Extract<Command, { name: typeof MOVE_COMMAND }>,
    id: string,
  ): CommandOutcome {
    const actor = this.actors.get(id);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "nowhereToPlace" } };

    return this.putBodyAt(MOVE_COMMAND, actor, loc, {
      x: loc.x + command.by.x,
      y: loc.y + command.by.y,
      z: loc.z + command.by.z,
    });
  }

  private putBodyAt(
    name: typeof GOTO_COMMAND | typeof MOVE_COMMAND,
    actor: ActorRuntime,
    loc: ActorLocation,
    to: Coord,
  ): CommandOutcome {
    const arrived: CommandOutcome = {
      ok: true,
      data: { command: name, target: actor.id, at: { x: to.x, y: to.y, z: to.z } },
    };
    if (to.x === loc.x && to.y === loc.y && to.z === loc.z) return arrived;
    if (!this.canStandIn(this.defFor(actor), to)) {
      return { ok: false, refusal: { kind: "noRoom", at: to } };
    }

    this.moveThrough(actor, to);
    this.statusOnArrival(actor);
    this.settleBoardNow();
    return arrived;
  }

  private runMasteryCommand(command: MasteryCommand, id: string): CommandOutcome {
    const { mastery, level, target } = command;
    const targetId = target ?? id;
    const actor = this.actors.get(targetId);
    if (!actor) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };

    const ratedBefore = this.ratingOf(actor);
    if (!this.setMastery(actor, mastery, level)) {
      return {
        ok: false,
        refusal: { kind: "unteachableTarget", name: this.bodyName(targetId) ?? targetId },
      };
    }

    this.say(actor.id, masteryNotice(mastery, level));
    if (actor.id !== id) {
      this.say(id, otherMasteryNotice(this.bodyName(actor.id) ?? actor.id, mastery, level));
    }
    this.celebrateRatingRise(actor, ratedBefore);
    return { ok: true, data: { command: MASTERY_COMMAND, target: actor.id, mastery, level } };
  }

  private runTileCommand(command: TileCommand, id: string): CommandOutcome {
    const actor = this.actors.get(id);
    const from = actor ? this.tryLocate(actor) : null;
    if (!from) return { ok: false, refusal: { kind: "nowhereToPlace" } };

    const found = this.summonableTile(command.tileId);
    if (!found.ok) return found;
    const { def } = found;

    const at = resolveCell(command.at, from);
    const underfoot = at.x === from.x && at.y === from.y && at.z === from.z;
    const placed = this.placeTiles(def, at, command.count, underfoot ? from.stackIndex : null);
    if (!placed.ok) return placed;

    this.say(id, tileNotice(def.name, at, command.count));
    return {
      ok: true,
      data: { command: TILE_COMMAND, tileId: def.id, at, count: command.count },
      ids: placed.owners,
    };
  }

  private runSpawnCommand(command: SpawnCommand, id: string): CommandOutcome {
    const found = this.summonableTile(command.tileId);
    if (!found.ok) return found;
    const { def } = found;
    if (!resolveActor(def)) {
      return { ok: false, refusal: { kind: "notABody", typed: command.tileId } };
    }

    const level = command.at.z ?? this.levelOf(id);
    if (level === null) return { ok: false, refusal: { kind: "nowhereToPlace" } };
    const at = { x: command.at.x, y: command.at.y, z: level };
    if (!this.canStandIn(def, at)) return { ok: false, refusal: { kind: "noRoom", at } };

    const placed = this.placeTiles(def, at, 1, null);
    if (!placed.ok) return placed;

    this.say(id, spawnNotice(def.name, at, placed.owners[0]!));
    return {
      ok: true,
      data: { command: SPAWN_COMMAND, tileId: def.id, at },
      ids: placed.owners,
    };
  }

  private runDespawnCommand(command: DespawnCommand, id: string): CommandOutcome {
    const targetId = command.target ?? id;
    const actor = this.actors.get(targetId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };

    const name = this.bodyName(actor.id) ?? actor.id;
    if (!actor.resident) return { ok: false, refusal: { kind: "playerBody", name } };

    const at = { x: loc.x, y: loc.y, z: loc.z };
    this.despawn(actor.id);
    this.reindexCells([at]);
    this.settleBoardNow();
    this.say(id, despawnNotice(name, at));
    return { ok: true, data: { command: DESPAWN_COMMAND, target: actor.id, at } };
  }

  private runGiveCommand(command: GiveCommand, id: string): CommandOutcome {
    const targetId = command.target ?? id;
    const actor = this.actors.get(targetId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };
    const name = this.bodyName(actor.id) ?? actor.id;
    const body = this.tilesById[loc.placed.tileId];
    if (!body || !resolveBattler(body)) {
      return { ok: false, refusal: { kind: "noEquipment", name } };
    }

    const def = this.tilesById[command.tileId];
    if (!def) return { ok: false, refusal: { kind: "unknownTile", typed: command.tileId } };
    if (!isItem(def)) return { ok: false, refusal: { kind: "notAnItem", typed: command.tileId } };

    const { equipment } = actor;
    const slot = giveSlot(def, command.square, equipment);
    const instance: ItemInstance = { id: mintItemId(), tileId: def.id };
    const into: SlotRef = slot === "contents" ? { kind: "contents", index: 0 } : { kind: slot };
    const placed = placeInSlot(this.map, this.tilesById, loc, equipment, into, instance);
    if (!placed) return { ok: false, refusal: this.refusedGift(equipment, name, def, slot) };

    /**
     * An item that piles onto one of its own kind becomes part of that pile, as
     * one picked up does. Either way it is what the square now holds, or the one
     * bag entry the placement added or replaced, and that is the id handed back.
     */
    const landed =
      slot === "contents"
        ? placed.equipment.bag?.contents?.find((held) => !equipment.bag?.contents?.includes(held))
        : placed.equipment[slot];
    this.setEquipment(actor, placed.equipment);
    this.say(actor.id, giveNotice(def.name, slot, null));
    if (actor.id !== id) this.say(id, giveNotice(def.name, slot, name));
    return {
      ok: true,
      data: {
        command: GIVE_COMMAND,
        target: actor.id,
        tileId: def.id,
        itemId: (landed ?? instance).id,
        slot,
      },
    };
  }

  private refusedGift(
    equipment: Equipment,
    name: string,
    def: TileDef,
    slot: GiveSlot,
  ): CommandRefusal {
    if (!slotTakes(slot, def)) return { kind: "wrongSquare", item: def.name, slot };
    if (slot === "contents") {
      return equipment.bag ? { kind: "bagFull", name } : { kind: "noBag", name };
    }

    /**
     * An empty hand is refused only when the other hand is in the way: it holds
     * a two-handed weapon, or the item is one and needs both.
     */
    const square =
      !equipment[slot] && (slot === "weapon" || slot === "offhand") ? otherHand(slot) : slot;
    const holding = equipment[square];
    if (!holding) return { kind: "wrongSquare", item: def.name, slot };
    return {
      kind: "squareTaken",
      name,
      square,
      holding: this.tilesById[holding.tileId]?.name ?? holding.tileId,
    };
  }

  private runBrainCommand(command: BrainCommand, id: string): CommandOutcome {
    const targetId = command.target ?? id;
    const actor = this.actors.get(targetId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };
    const name = this.bodyName(actor.id) ?? actor.id;
    const def = this.tilesById[loc.placed.tileId];
    const brain = def ? resolveBrain(def) : null;
    if (!brain) return { ok: false, refusal: { kind: "brainless", name } };

    const { change } = command;
    if (change.kind === "state") {
      if (!Object.hasOwn(brain.states, change.state)) {
        return {
          ok: false,
          refusal: {
            kind: "unknownState",
            typed: change.state,
            name,
            known: Object.keys(brain.states),
          },
        };
      }
      actor.brain ??= initialMemory(brain);
      enterBrainState(actor.brain, change.state);
      /** A state can `emit` a signal, and wired tiles read it when the board settles. */
      this.settleBoardNow();
    }

    actor.brainOff = change.kind === "off";
    if (actor.brainOff) {
      /**
       * Dropped now rather than on the brain's next turn, which can be most of
       * a round away: `pressAttackOrders` swings every tick until then.
       */
      actor.walkOrder = null;
      actor.attackOrder = null;
      this.cancelCasting(actor);
      this.cancelExtraction(actor);
    }

    const on = !actor.brainOff;
    const state = actor.brain?.state ?? brain.initial;
    this.say(id, brainNotice(name, on, state));
    return { ok: true, data: { command: BRAIN_COMMAND, target: actor.id, on, state } };
  }

  private runFireCommand(command: FireCommand, id: string): CommandOutcome {
    const def = this.tilesById[command.tileId];
    if (!def) return { ok: false, refusal: { kind: "unknownTile", typed: command.tileId } };
    if (!resolveProjectile(def)) {
      const known = projectileTiles(Object.values(this.tilesById)).map((tile) => tile.id);
      return { ok: false, refusal: { kind: "notAProjectile", typed: command.tileId, known } };
    }

    const from = this.flightEnd(command.from, id);
    if (!from.ok) return from;
    const to = this.flightEnd(command.to, id);
    if (!to.ok) return to;

    /** `connected` says whether a blow landed, and no blow travels with this flight. */
    const flightMs = this.fireProjectile(def.id, from.end, to.end, false);
    this.say(id, fireNotice(def.name, from.name, to.name));
    return {
      ok: true,
      data: {
        command: FIRE_COMMAND,
        tileId: def.id,
        from: from.at,
        to: to.at,
        target: to.target,
        flightMs,
      },
    };
  }

  private flightEnd(
    end: FlightEnd,
    authorId: string,
  ):
    | {
        ok: true;
        end: ActorLocation | Coord;
        at: Coord;
        name: string | Coord;
        target: string | null;
      }
    | { ok: false; refusal: CommandRefusal } {
    if (end.kind === "cell") {
      const level = end.at.z ?? this.levelOf(authorId);
      if (level === null) return { ok: false, refusal: { kind: "nowhereToPlace" } };
      const at = { x: end.at.x, y: end.at.y, z: level };
      return { ok: true, end: at, at, name: at, target: null };
    }

    const bodyId = end.target ?? authorId;
    const actor = this.actors.get(bodyId);
    const loc = actor ? this.tryLocate(actor) : null;
    if (!actor || !loc) return { ok: false, refusal: { kind: "noSuchTarget", typed: bodyId } };
    return {
      ok: true,
      end: loc,
      at: { x: loc.x, y: loc.y, z: loc.z },
      name: this.bodyName(actor.id) ?? actor.id,
      target: actor.id,
    };
  }

  private levelOf(id: string): number | null {
    const actor = this.actors.get(id);
    const loc = actor ? this.tryLocate(actor) : null;
    return loc ? loc.z : null;
  }

  private summonableTile(
    tileId: string,
  ): { ok: true; def: TileDef } | { ok: false; refusal: CommandRefusal } {
    const def = this.tilesById[tileId];
    if (!def) return { ok: false, refusal: { kind: "unknownTile", typed: tileId } };
    if (def.id === PLAYER_TILE_ID) {
      return { ok: false, refusal: { kind: "spawnMarkerTile", typed: tileId } };
    }
    return { ok: true, def };
  }

  private placeTiles(
    def: TileDef,
    at: Coord,
    count: number,
    insertAt: number | null,
  ): { ok: true; owners: string[] } | { ok: false; refusal: CommandRefusal } {
    let candidate = this.map;
    const owners: string[] = [];
    let formed: number[] = [];
    for (let placement = 0; placement < count; placement++) {
      if (!canPlace(candidate, at.x, at.y, at.z, def, this.tilesById).ok) {
        return { ok: false, refusal: { kind: "noRoom", at } };
      }

      const stack = getStack(candidate, at.x, at.y, at.z);
      const stackIndex = insertAt ?? stack.length;
      const placed: PlacedTile = {
        tileId: def.id,
        ...(isDirectional(def) ? { direction: DEFAULT_FACING } : {}),
        ...(isItem(def) ? { itemId: mintItemId() } : {}),
        ...(resolveActor(def) ? { owner: this.residentIds.mint(new Set(owners)) } : {}),
      };

      const poured = pourInto(stack, placed, this.tilesById);
      const next = poured ?? [...stack];
      if (!poured) {
        next.splice(stackIndex, 0, placed);
        formed = slotsAfterInsert(formed, stackIndex);
      }
      candidate = replaceStack(candidate, at.x, at.y, at.z, next);

      if (placed.owner) owners.push(placed.owner);
    }

    this.map = candidate;
    const summoned = getStack(this.map, at.x, at.y, at.z);
    for (const owner of owners) {
      const stackIndex = summoned.findIndex((placed) => placed.owner === owner);
      this.residentHomes.set(owner, { x: at.x, y: at.y, z: at.z });
      this.addResident(owner, def.id, { ...at, stackIndex });
    }
    for (const stackIndex of formed) {
      this.noteTransition("appear", def.id, at, stackIndex);
    }
    this.reindexCells([at]);
    this.settleBoardNow();
    return { ok: true, owners };
  }

  private runStatusCommand(command: StatusCommand, authorId: string): CommandOutcome {
    const targetId = command.target ?? authorId;
    const actor = this.actors.get(targetId);
    if (!actor) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };

    const { statusId } = command;
    if (statusId === null) {
      actor.statuses = [];
      this.noteStatusReading(actor);
      this.say(authorId, statusesClearedNotice());
      return {
        ok: true,
        data: { command: STATUS_COMMAND, target: actor.id, statusId: null, outcome: "cleared" },
      };
    }

    const def = this.statusDefs[statusId];
    if (!def) {
      return {
        ok: false,
        refusal: { kind: "unknownStatus", typed: statusId, known: Object.keys(this.statusDefs) },
      };
    }
    if (command.off) return this.takeStatusOff(actor, def, authorId);

    const outcome = this.grantStatus(actor, { id: def.id });
    if (outcome === "refused") {
      return {
        ok: false,
        refusal: {
          kind: "immuneTarget",
          name: this.bodyName(targetId) ?? targetId,
          status: def.name,
        },
      };
    }
    if (targetId !== authorId) {
      this.say(authorId, otherStatusNotice(this.bodyName(targetId) ?? targetId, def.name));
    } else if (outcome === "refreshed") {
      this.say(authorId, statusAcquiredNotice(def.name));
    }
    return {
      ok: true,
      data: { command: STATUS_COMMAND, target: actor.id, statusId: def.id, outcome },
    };
  }

  private takeStatusOff(actor: ActorRuntime, def: StatusDef, authorId: string): CommandOutcome {
    const name = this.bodyName(actor.id) ?? actor.id;
    if (!actor.statuses.some((instance) => instance.defId === def.id)) {
      return { ok: false, refusal: { kind: "statusAbsent", name, status: def.name } };
    }

    this.clearStatus(actor, def.id);
    this.say(
      authorId,
      actor.id === authorId
        ? statusRemovedNotice(def.name)
        : otherStatusRemovedNotice(name, def.name),
    );
    return {
      ok: true,
      data: { command: STATUS_COMMAND, target: actor.id, statusId: def.id, outcome: "removed" },
    };
  }

  private runHealthCommand(command: HealthCommand, authorId: string): CommandOutcome {
    const targetId = command.target ?? authorId;
    const actor = this.actors.get(targetId);
    if (!actor) return { ok: false, refusal: { kind: "noSuchTarget", typed: targetId } };

    const change = command.health;
    const stats = this.battlerOf(actor);
    const before = this.hpOf(actor);
    if (!stats || before === null) {
      return {
        ok: false,
        refusal: { kind: "unharmableTarget", name: this.bodyName(actor.id) ?? actor.id },
      };
    }

    const target =
      change.kind === "set"
        ? Math.min(stats.maxHp, Math.max(0, change.hp))
        : Math.min(stats.maxHp, Math.max(0, before + change.by));
    const delta = target - before;

    if (delta < 0) {
      this.applyDamage(actor, -delta);
    } else if (delta > 0) {
      this.applyHealing(actor, delta);
    }

    const hp = this.hpOf(actor) ?? 0;
    this.say(authorId, healthNotice(hp, stats.maxHp));
    return {
      ok: true,
      data: { command: HEALTH_COMMAND, target: actor.id, hp, maxHp: stats.maxHp },
    };
  }

  private setMastery(actor: ActorRuntime, mastery: Mastery, level: number): boolean {
    this.bodyOf(actor);
    const xp = actor.masteryXp;
    if (!xp) return false;

    actor.masteryXp = { ...xp, [mastery]: xpForLevel(level) };
    actor.earnedBody = null;
    this.masteriesChanged.add(actor.id);
    return true;
  }

  private say(actorId: string, text: string) {
    if (this.actors.get(actorId)?.resident) return;
    this.pendingNotices.push({ actorId, text });
  }

  drainNotices(id: string = LOCAL_ACTOR_ID): string[] {
    if (this.pendingNotices.length === 0) return [];
    const mine: string[] = [];
    for (let i = this.pendingNotices.length - 1; i >= 0; i--) {
      if (this.pendingNotices[i].actorId !== id) continue;
      mine.unshift(this.pendingNotices[i].text);
      this.pendingNotices.splice(i, 1);
    }
    return mine;
  }

  private setTags(actor: ActorRuntime, next: readonly string[]) {
    actor.tags = next;
    this.tagsChanged.add(actor.id);
  }

  canSwitch(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canSwitchFrom(this.map, this.tilesById, this.locate(actor), ref);
  }

  activateSwitch(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    if (!this.canSwitch(ref, id)) return false;
    const loc = this.locate(this.actor(id));
    const def = interactiveDefAt(this.map, this.tilesById, loc, ref);
    const sw = def && resolveSwitch(def);
    if (!def || !sw) return false;

    const before = getStack(this.map, ref.x, ref.y, ref.z);
    const owner = sw.owner === "claim" ? id : undefined;
    const swap = (stack: PlacedTile[], at: number) =>
      stack.map((placed, i) => {
        if (i !== at) return placed;
        if (sw.owner === undefined) return { ...placed, tileId: sw.targetTileId };
        return ownedAs(placed, sw.targetTileId, owner);
      });
    const evicted = this.makeRoom(ref, swap(before, ref.stackIndex), loc);
    if (evicted === null) return false;

    const under = before.slice(0, ref.stackIndex);
    const stackIndex =
      ref.stackIndex -
      under.filter((placed) => placed.owner != null && evicted.has(placed.owner)).length;
    const next = swap(getStack(this.map, ref.x, ref.y, ref.z), stackIndex);
    this.map = replaceStack(this.map, ref.x, ref.y, ref.z, next);
    this.reindexCells([{ x: ref.x, y: ref.y, z: ref.z }]);
    return true;
  }

  /**
   * Clears a cell for a stack that is about to grow into its bodies: each body
   * in it steps out, and each body walking into it stops where it set off
   * from, because `commitWalk` does not ask again whether its step still fits.
   * Answers with the owners it moved out, or null when one had nowhere to go.
   */
  private makeRoom(cell: Coord, next: PlacedTile[], awayFrom?: Coord): Set<string> | null {
    const evictions = evictionsFor(this.map, this.tilesById, cell, next, awayFrom, (to, owner) => {
      const body = this.actors.get(owner);
      return body === undefined || this.destinationTaken(to, body);
    });
    if (evictions === null) return null;

    const walkers = (this.walkingInto.get(walkKey(cell)) ?? []).filter(
      (walker) => this.actors.get(walker.id) === walker,
    );
    const arriving = walkers.map((walker) => this.locate(walker).placed);
    const closesOnWalkers =
      evictions.length > 0 ||
      !canReplaceStack(this.map, cell.x, cell.y, cell.z, [...next, ...arriving], this.tilesById).ok;
    if (closesOnWalkers) {
      for (const walker of walkers) {
        this.forgetWalk(walker);
        walker.walk = null;
        walker.walkOrder = null;
        this.pendingTeleports.push(walker.id);
      }
    }

    for (const { owner, to } of evictions) {
      const body = this.actors.get(owner);
      if (!body) continue;
      this.moveThrough(body, to);
      this.arriveIn(body);
    }
    return new Set(evictions.map((eviction) => eviction.owner));
  }

  canTeleport(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    return canTeleportFrom(this.map, this.tilesById, this.locate(actor), ref, this.defFor(actor));
  }

  activateTeleport(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;

    const loc = this.locate(actor);
    const teleport = reachableTeleportAt(this.map, this.tilesById, loc, ref);
    if (!teleport) return false;
    const def = this.defFor(actor);
    if (!teleportFits(this.map, this.tilesById, def, teleport.to)) return false;

    this.moveThrough(actor, teleport.to);
    return true;
  }

  canAddStatus(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (this.hpOf(actor) === null) return false;
    return canAddStatusFrom(this.map, this.tilesById, this.locate(actor), ref);
  }

  activateAddStatus(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (this.hpOf(actor) === null) return false;

    const loc = this.locate(actor);
    const addStatus = reachableAddStatusAt(this.map, this.tilesById, loc, ref);
    if (!addStatus) return false;

    this.grantStatus(actor, { id: addStatus.statusId });
    return true;
  }

  canRemoveStatus(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (this.hpOf(actor) === null) return false;
    return canRemoveStatusFrom(this.map, this.tilesById, this.locate(actor), ref);
  }

  activateRemoveStatus(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (this.hpOf(actor) === null) return false;

    const loc = this.locate(actor);
    const removeStatus = reachableRemoveStatusAt(this.map, this.tilesById, loc, ref);
    if (!removeStatus) return false;

    this.clearStatus(actor, removeStatus.statusId);
    return true;
  }

  canSetSpawn(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (actor.resident) return false;
    return canSetSpawnFrom(this.map, this.tilesById, this.locate(actor), ref);
  }

  activateSetSpawn(ref: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const actor = this.actor(id);
    if (!this.readyToAct(actor)) return false;
    if (actor.resident) return false;

    const loc = this.locate(actor);
    if (!reachableSetSpawnAt(this.map, this.tilesById, loc, ref)) return false;

    if (!this.markSpawn(actor, ref)) {
      this.say(actor.id, spawnMarkUnchangedNotice());
    }
    return true;
  }

  private markSpawn(actor: ActorRuntime, at: Coord): boolean {
    const cell = { x: at.x, y: at.y, z: at.z };
    const mark = actor.spawnMark;
    if (mark && mark.x === cell.x && mark.y === cell.y && mark.z === cell.z) {
      return false;
    }
    actor.spawnMark = cell;
    this.pendingSpawnMarks.push({ actorId: actor.id, at: cell });
    this.say(actor.id, spawnMarkNotice());
    return true;
  }

  private spawnMarkOnArrival(actor: ActorRuntime) {
    if (actor.resident) return;

    const loc = this.locate(actor);
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    for (let i = Math.min(loc.stackIndex, stack.length) - 1; i >= 0; i--) {
      const def = this.tilesById[stack[i]!.tileId];
      if (def && resolveSetSpawn(def)?.trigger === "step") {
        this.markSpawn(actor, loc);
        return;
      }
    }
  }

  private statusOnArrival(actor: ActorRuntime) {
    actor.standingStatusMs = 0;
    this.clearStandingStatus(actor);
    this.grantStandingStatus(actor);
  }

  private standsInWhatRemoves(actor: ActorRuntime, statusId: string): boolean {
    const loc = this.tryLocate(actor);
    if (!loc) return false;
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    return stackRemoves(stack, statusId, this.tilesById, loc.stackIndex);
  }

  private clearStandingStatus(actor: ActorRuntime) {
    if (actor.statuses.length === 0) return;

    const loc = this.locate(actor);
    const stack = getStack(this.map, loc.x, loc.y, loc.z);

    for (let i = 0; i < loc.stackIndex && i < stack.length; i++) {
      const def = this.tilesById[stack[i]!.tileId];
      const removeStatus = def ? resolveRemoveStatus(def) : null;
      if (!removeStatus || removeStatus.trigger !== "step") continue;
      this.clearStatus(actor, removeStatus.statusId);
    }
  }

  private grantStandingStatus(actor: ActorRuntime) {
    if (this.hpOf(actor) === null) return;

    const loc = this.locate(actor);
    const grant = this.standingGrant(actor, loc);
    if (!grant) return;
    const { placed, def, statusId } = grant;
    const outcome = this.grantStatus(actor, { id: statusId }, placed.castBy, placed.castElements, {
      source: this.statusName(statusId),
      by: conjuredName(def.name, placed, (id) => this.bodyName(id)),
      ...(placed.castBy ? { byId: placed.castBy } : {}),
    });
    if (outcome !== "refused") this.spring(actor, loc, grant);
  }

  /**
   * A tile that gives its status once, a trap, turns into its `becomes` tile
   * with nobody owning it, or breaks and is gone. Without this the standing
   * status would be given again every second to a body it holds in place.
   */
  private spring(actor: ActorRuntime, loc: ActorLocation, grant: StandingGrant) {
    const { addStatus, placed, at } = grant;
    if (addStatus.becomes === undefined && addStatus.breakPercent === undefined) return;
    const breaks = this.rng.int(MAX_BREAK_PERCENT) < (addStatus.breakPercent ?? 0);
    const becomes = addStatus.becomes;
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    const next =
      breaks || becomes === undefined
        ? stack.filter((_, i) => i !== at)
        : stack.map((one, i) => (i === at ? ownedAs(one, becomes, undefined) : one));
    this.map = replaceStack(this.map, loc.x, loc.y, loc.z, next);
    this.reindexCells([{ x: loc.x, y: loc.y, z: loc.z }]);
    if (!breaks) return;
    const name = (becomes && this.tilesById[becomes]?.name) || grant.def.name;
    const notice = brokeNotice(name);
    this.say(actor.id, notice);
    if (placed.castBy && placed.castBy !== actor.id) this.say(placed.castBy, notice);
  }

  private standingGrant(actor: ActorRuntime, loc: ActorLocation): StandingGrant | null {
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    for (let i = Math.min(loc.stackIndex, stack.length) - 1; i >= 0; i--) {
      const placed = stack[i]!;
      const def = this.tilesById[placed.tileId];
      const addStatus = def ? resolveAddStatus(def) : null;
      if (!def || !addStatus || addStatus.trigger !== "step") continue;
      const status = this.statusDefs[addStatus.statusId];
      const spared = sparesStander(placed, status, actor.id, (castBy) => {
        const caster = this.actors.get(castBy);
        return caster ? this.mayHarm(caster, actor) : true;
      });
      if (!spared) return { placed, def, statusId: addStatus.statusId, addStatus, at: i };
    }
    return null;
  }

  private standsInHarm(actor: ActorRuntime, loc: ActorLocation): boolean {
    if (this.hpOf(actor) === null) return false;
    const grant = this.standingGrant(actor, loc);
    if (!grant || grant.addStatus.hidden) return false;
    if (this.statusDefs[grant.statusId]?.tone !== "bad") return false;
    return !isImmune(resolveBattler(this.defFor(actor)), grant.statusId);
  }

  private tickStandingStatuses(tickMs: number) {
    for (const actor of this.actors.values()) {
      if (actor.fall) continue;
      actor.standingStatusMs += tickMs;
      if (!reached(actor.standingStatusMs, STANDING_STATUS_EVERY_MS)) continue;
      actor.standingStatusMs -= STANDING_STATUS_EVERY_MS;
      this.clearStandingStatus(actor);
      this.grantStandingStatus(actor);
    }
  }

  private moveThrough(actor: ActorRuntime, to: Coord) {
    const loc = this.locate(actor);
    this.forgetWalk(actor);
    actor.walk = null;
    actor.fall = null;
    actor.slide = null;

    this.map = moveEntity(
      this.map,
      { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex },
      to,
      undefined,
      this.tilesById,
    );
    this.reindexCells([{ x: loc.x, y: loc.y, z: loc.z }, to]);
    this.pendingTeleports.push(actor.id);
  }

  private teleportOnArrival(actor: ActorRuntime) {
    const loc = this.locate(actor);
    const stack = getStack(this.map, loc.x, loc.y, loc.z);
    const def = this.defFor(actor);

    for (let i = stack.length - 1; i >= 0; i--) {
      if (i >= loc.stackIndex) continue;
      const placed = stack[i]!;
      const teleport = resolveTeleport(placed, this.tilesById[placed.tileId], loc);
      if (!teleport || teleport.trigger !== "step") continue;
      if (!teleportFits(this.map, this.tilesById, def, teleport.to)) return;
      this.moveThrough(actor, teleport.to);
      return;
    }
  }

  interact(target: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const ref = spanAnchor(this.map, target);
    if (!ref) return false;
    const acted =
      this.takeReward(ref, id) ||
      this.activateTeleport(ref, id) ||
      this.activateSwitch(ref, id) ||
      this.activateAddStatus(ref, id) ||
      this.activateRemoveStatus(ref, id) ||
      this.activateSetSpawn(ref, id) ||
      this.extract(ref, id) ||
      this.equip(ref, id) ||
      this.pickUp(ref, id) ||
      this.push(ref, id);
    if (acted) this.settleBoardNow();
    return acted;
  }

  canInteract(target: ObjectRef, id: string = LOCAL_ACTOR_ID): boolean {
    const ref = spanAnchor(this.map, target);
    if (!ref) return false;
    return (
      this.canTakeReward(ref, id) ||
      this.canTeleport(ref, id) ||
      this.canSwitch(ref, id) ||
      this.canAddStatus(ref, id) ||
      this.canRemoveStatus(ref, id) ||
      this.canSetSpawn(ref, id) ||
      this.canExtract(ref, id) ||
      this.canEquip(ref, id) ||
      this.canPickUp(ref, id) ||
      this.canPush(ref, id)
    );
  }

  private tickSlide(actor: ActorRuntime, tickMs: number) {
    if (!actor.slide) return;
    actor.slide.elapsedMs += tickMs;
    if (actor.slide.elapsedMs >= slideDurationMs(actor.slide.dropUnits)) actor.slide = null;
  }

  private shoving(actor: ActorRuntime): boolean {
    return actor.slide != null && slideStillShoving(actor.slide.elapsedMs);
  }

  private tickMotion(actor: ActorRuntime, tickMs: number) {
    const from = this.locate(actor);
    actor.strideCarryMs = 0;
    this.advanceMotion(actor, tickMs);
    if (actor.fall) return;

    const to = this.locate(actor);
    if (to.x === from.x && to.y === from.y && to.z === from.z) return;
    this.arriveIn(actor);
  }

  private arriveIn(actor: ActorRuntime) {
    this.statusOnArrival(actor);
    this.spawnMarkOnArrival(actor);
    this.teleportOnArrival(actor);
  }

  private advanceMotion(actor: ActorRuntime, tickMs: number) {
    if (actor.fall) {
      this.tickFall(actor, tickMs);
      return;
    }

    if (actor.walk) {
      actor.walk.elapsedMs += tickMs;
      if (reached(actor.walk.elapsedMs, actor.walk.durationMs)) {
        this.commitWalk(actor);
      } else {
        return;
      }
    }

    this.maybeStartFall(actor);
    if (actor.fall) return;

    this.maybeStartWalk(actor);
  }

  private actorSnapshot(actor: ActorRuntime): ActorSnapshot {
    const loc = this.locate(actor);
    const visualExtra = this.accumulatorMs;
    const hpUnset = actor.hp == null;
    const stats = this.battlerOf(actor);
    return {
      id: actor.id,
      name: actor.name,
      tileId: loc.placed.tileId,
      x: loc.x,
      y: loc.y,
      z: loc.z,
      stackIndex: loc.stackIndex,
      direction: actorDirection(loc),
      walk: actor.walk,
      fall: actor.fall,
      walkProgress: actor.walk
        ? Math.min(1, (actor.walk.elapsedMs + visualExtra) / actor.walk.durationMs)
        : 0,
      /**
       * Unclamped, unlike the walk above: a fall is a run of height units
       * rather than one lerp, and the tick that commits a unit lands after
       * the unit's time is up, so a value past 1 is exactly what the next
       * step will confirm. Clamping here froze the sprite for a tick at
       * every boundary and then made it lurch.
       */
      fallProgress: actor.fall ? (actor.fall.elapsedMs + visualExtra) / FALL_MS_PER_HEIGHT : 0,
      slide: actor.slide,
      slideProgress: actor.slide
        ? Math.min(
            1,
            (actor.slide.elapsedMs + visualExtra) / slideDurationMs(actor.slide.dropUnits),
          )
        : 0,
      strike: actor.strike,
      strikeProgress: actor.strike
        ? Math.min(1, (actor.strike.elapsedMs + visualExtra) / STRIKE_DURATION_MS)
        : 0,
      hp: this.hpOf(actor, stats),
      maxHp: (hpUnset ? this.battlerOf(actor) : stats)?.maxHp ?? null,
      rating: this.ratingOf(actor),
      statuses: actor.statuses,
      carriedLights: actor.carriedLights,
      outfit: actor.outfit,
      appearance: actor.appearance,
      extracting: actor.extraction?.progress ?? null,
      casting: actor.casting?.progress ?? null,
      aiming: this.aimingOf(actor),
      pvp: actor.pvp,
      hidden: actor.hidden,
    };
  }

  private aimingOf(actor: ActorRuntime): string | null {
    const windup = actor.windup;
    if (!windup?.ranged || !windup.inReach || !actor.nextBlow) return null;
    return windup.targetId;
  }

  actorSnapshots(): ActorSnapshot[] {
    return [...this.actors.values()].map((a) => this.actorSnapshot(a));
  }

  actorSnapshotsWhere(keep: (id: string, at: Coord) => boolean): ActorSnapshot[] {
    const out: ActorSnapshot[] = [];
    for (const actor of this.actors.values()) {
      const loc = this.tryLocate(actor);
      if (loc && keep(actor.id, loc)) out.push(this.actorSnapshot(actor));
    }
    return out;
  }

  afflictedPlacements(): AfflictedPlacement[] {
    return this.endure.afflictedPlacements();
  }

  getSnapshot(id: string = LOCAL_ACTOR_ID): GameSnapshot {
    this.draft.seal();
    const self = this.actor(id);
    const actors = this.actorSnapshots();
    const mine = actors.find((a) => a.id === self.id)!;
    return {
      map: this.map,
      self: mine,
      actors,
      targetId: self.targetId,
      attacking: self.attacking,
      equipment: self.equipment,
      tags: self.tags,
      spawnAt: self.spawnMark,
      conversation: self.conversation,
      extracting: this.extractionOf(self.id),
      nextBlow: this.nextBlowOf(self.id),
      masteryXp: self.masteryXp ?? {},
      attributes: this.attributesOf(self),
      pvp: { on: self.pvp, changeable: this.canSetPvp(self.id) },
      chats: [],
      noises: this.liveNoise,
      afflicted: this.afflictedPlacements(),
      depots: this.depots.of(self.id),
      damage: this.liveDamage,
      projectiles: this.liveProjectiles,
      flightEffects: this.liveFlightEffects,
    };
  }

  /**
   * Simulated ms until something decays, or null. Decay does not keep the
   * world awake: a resting world sleeps until then and is handed the time it
   * slept through `passTimeAsleep`.
   */
  msUntilNextDecay(): number | null {
    return this.decay.msUntilDue();
  }

  passTimeAsleep(ms: number) {
    this.decay.advance(ms);
    this.ageWanted(ms);
  }

  isAtRest(): boolean {
    if (this.pendingHeard.length > 0) return false;
    if (this.pendingHurt.size > 0) return false;
    if (this.pendingAlerts.size > 0) return false;
    if (this.pendingSound.length > 0) return false;
    if (this.pendingStrikes.length > 0) return false;
    if (this.brainRound) return false;
    if (this.endure.pending()) return false;
    if (this.liveProjectiles.length > 0) return false;
    if (this.liveFlightEffects.length > 0) return false;
    if (this.blowsInFlight.length > 0) return false;
    if (this.anyStoneCooling()) return false;

    let observed = false;
    let thinking = false;
    for (const actor of this.actors.values()) {
      if (actor.walk || actor.fall || actor.slide || actor.strike) return false;
      if (actor.attackRecoveryMs > 0) return false;
      if (actor.extraction) return false;
      if (actor.casting) return false;
      if (actor.input.directions.length > 0) return false;
      if (actor.attacking && actor.targetId !== null) return false;
      if (!actor.resident && inCombat(actor.statuses)) return false;

      if (!actor.resident) {
        observed = true;
      } else if (!thinking) {
        thinking = this.thinks(actor);
      }
    }

    if (observed && thinking) return false;

    return this.map === this.settledMap;
  }

  private anyStoneCooling(): boolean {
    for (const actor of this.actors.values()) {
      for (const square of CAST_SQUARES) {
        if (actor.equipment[square]?.cooldownMs) return true;
      }
      for (const name in actor.spellCooldownMs) {
        if (actor.spellCooldownMs[name]) return true;
      }
    }
    return false;
  }

  private thinks(actor: ActorRuntime): boolean {
    const loc = this.tryLocate(actor);
    if (!loc) return false;
    const def = this.tilesById[loc.placed.tileId];
    return def != null && resolveBrain(def) !== null;
  }

  getMap(): MapFile {
    this.draft.seal();
    return this.map;
  }

  private defFor(actor: ActorRuntime): TileDef {
    const { placed } = this.locate(actor);
    const def = this.tilesById[placed.tileId];
    if (!def) throw new Error(`Missing tile def "${placed.tileId}"`);
    return def;
  }

  private commitWalk(actor: ActorRuntime) {
    const w = actor.walk;
    if (!w) return;
    const loc = this.locate(actor);
    this.writeBodyEdit([loc, w.to], (draft) =>
      moveEntity(
        this.map,
        { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex },
        w.to,
        w.direction,
        this.tilesById,
        draft,
      ),
    );
    this.forgetWalk(actor);
    actor.walk = null;
    /**
     * A diagonal does not last a whole number of ticks. The time it ran over is
     * given to the step that follows in the same tick, or every diagonal would
     * be up to a tick slower here than in the browser's prediction.
     */
    const diagonal = w.from.x !== w.to.x && w.from.y !== w.to.y;
    actor.strideCarryMs = diagonal ? Math.max(0, w.elapsedMs - w.durationMs) : 0;
  }

  private destinationTaken(cell: Coord, except: ActorRuntime): boolean {
    const walkers = this.walkingInto.get(walkKey(cell));
    if (walkers === undefined) return false;
    const throughPlayers = this.defFor(except).id === PLAYER_TILE_ID;
    for (const other of walkers) {
      if (other === except) continue;
      const to = other.walk?.to;
      if (!to || to.x !== cell.x || to.y !== cell.y || to.z !== cell.z) continue;
      if (this.actors.get(other.id) !== other) continue;
      if (throughPlayers && isPlayerBody(this.locate(other).placed)) continue;
      return true;
    }
    return false;
  }

  private forgetWalk(actor: ActorRuntime) {
    const to = actor.walk?.to;
    if (!to) return;
    const key = walkKey(to);
    const walkers = this.walkingInto.get(key);
    if (walkers === undefined) return;
    const at = walkers.indexOf(actor);
    if (at >= 0) walkers.splice(at, 1);
    if (walkers.length === 0) this.walkingInto.delete(key);
  }

  private maybeStartWalk(actor: ActorRuntime) {
    this.applyStepRequest(actor, actor.input);
    if (actor.walk || !actor.walkOrder || !actor.brainAttentive) return;
    this.driveWalkOrder(actor);
  }

  private applyStepRequest(
    actor: ActorRuntime,
    request: StepRequest,
    landing: Coord | null = null,
  ): boolean {
    if (request.directions.length === 0) return false;
    if (this.incapacitated(actor)) return false;
    const loc = this.locate(actor);
    const def = this.defFor(actor);
    const choice = chooseStep(
      this.map,
      { x: loc.x, y: loc.y, z: loc.z, stackIndex: loc.stackIndex },
      request,
      def,
      this.tilesById,
      (to) => this.destinationTaken(to, actor),
      (direction, opts) => this.walkCheck(loc, direction, def, opts),
    );
    if (!choice) return false;

    if (actor.attackRecoveryMs > 0) return false;

    this.turnActor(actor, loc, choice.facing);

    if (!choice.step) return false;
    if (actor.casting) return false;
    if (rooted(actor.statuses, this.statusDefs)) return false;
    if (landing && walkKey(choice.step.to) !== walkKey(landing)) return false;

    this.forgetWalk(actor);
    actor.walk = {
      from: { x: loc.x, y: loc.y, z: loc.z },
      to: choice.step.to,
      direction: choice.facing,
      elapsedMs: actor.strideCarryMs,
      durationMs: this.walkDurationOf(actor, loc, choice.step.direction),
    };
    const key = walkKey(choice.step.to);
    const walkers = this.walkingInto.get(key);
    if (walkers === undefined) this.walkingInto.set(key, [actor]);
    else walkers.push(actor);
    return true;
  }

  /**
   * A cell is a client's prediction, so the step is refused unless it lands exactly
   * there. The direction is read off the body only after the walk check, because a
   * walking body is still in the cell it set off from.
   */
  requestStep(
    id: string,
    toward: Octant | Coord,
    opts?: { preferDescend?: boolean },
  ): "started" | "later" | "refused" {
    const actor = this.actor(id);
    if (actor.fall || this.shoving(actor)) return "refused";
    if (actor.walk) return "later";
    if (actor.attackRecoveryMs > 0) return "later";

    const direction =
      typeof toward === "string" ? toward : stepDirection(this.locate(actor), toward);
    if (!direction) return "refused";
    const landing = typeof toward === "string" ? null : toward;
    const started = this.applyStepRequest(
      actor,
      { directions: [direction], preferDescend: opts?.preferDescend },
      landing,
    );
    return started ? "started" : "refused";
  }

  faceActor(id: string, direction: Direction) {
    const actor = this.actor(id);
    if (actor.attackRecoveryMs > 0) return;
    if (this.incapacitated(actor)) return;
    this.turnActor(actor, this.locate(actor), direction);
  }

  private turnToward(actor: ActorRuntime, from: ActorLocation, to: Coord) {
    const facing = facingToward(from, to);
    if (facing) this.turnActor(actor, from, facing);
  }

  private turnActor(actor: ActorRuntime, loc: ActorLocation, direction: Direction) {
    if (actor.walk) actor.walk.direction = direction;
    this.writeBodyEdit([loc], (draft) =>
      setEntityDirection(this.map, loc.x, loc.y, loc.z, loc.stackIndex, direction, draft),
    );
  }

  /**
   * `settleSpans` reads what a cell held before the edit, which an edit in
   * place overwrites. It only looks at chunks holding a multi-cell tile, and a
   * body edit changes only the body's own placement, so the settling can change
   * something only where one of the cells holds a footprint part or water with
   * no current. Anywhere else the edit is written through the draft.
   */
  private writeBodyEdit(cells: readonly Coord[], edit: (draft?: MapDraft) => MapFile) {
    if (
      cells.some((cell) => this.chunkHoldsSpanning(cell)) &&
      cells.some((cell) => this.cellSettlesOnWrite(cell))
    ) {
      this.map = edit();
      return;
    }
    this.board = edit(this.draft);
  }

  private cellSettlesOnWrite(cell: Coord): boolean {
    const spanning = spanningTileIds(this.tilesById);
    return getStack(this.map, cell.x, cell.y, cell.z).some(
      (placed) =>
        placed.span !== undefined ||
        spanning.has(placed.tileId) ||
        awaitsCurrent(placed, this.tilesById),
    );
  }

  private chunkHoldsSpanning(cell: Coord): boolean {
    const chunk = this.map.levels[levelKey(cell.z)]?.[chunkKeyFor(cell.x, cell.y)];
    if (!chunk) return false;
    const present = tileIdsInChunk(chunk);
    for (const id of spanningTileIds(this.tilesById)) if (present.has(id)) return true;
    return false;
  }

  private maybeStartFall(actor: ActorRuntime) {
    const loc = this.locate(actor);
    const pull = gravityPullOn(this.map, loc, this.defFor(actor), this.tilesById);
    if (pull.kind === "stand") return;
    if (pull.kind === "settle") {
      this.land(actor, pull.landingAbs);
      return;
    }
    actor.fall = {
      feetAbs: pull.feetAbs,
      landingAbs: pull.landingAbs,
      elapsedMs: 0,
    };
  }

  private tickFall(actor: ActorRuntime, tickMs: number) {
    if (!actor.fall) return;
    actor.fall.elapsedMs += tickMs;

    while (actor.fall && actor.fall.elapsedMs >= FALL_MS_PER_HEIGHT) {
      actor.fall.elapsedMs -= FALL_MS_PER_HEIGHT;
      this.stepFallOneHeight(actor);
    }
  }

  private stepFallOneHeight(actor: ActorRuntime) {
    if (!actor.fall) return;

    const nextFeet = actor.fall.feetAbs - 1;
    if (nextFeet <= actor.fall.landingAbs) {
      this.land(actor, actor.fall.landingAbs);
      return;
    }

    actor.fall.feetAbs = nextFeet;
    this.relocateActorToFeet(actor, nextFeet);
  }

  private land(actor: ActorRuntime, landingAbs: number) {
    actor.fall = null;
    this.commitLandAt(actor, landingAbs);
  }

  private commitLandAt(actor: ActorRuntime, landingAbs: number) {
    const loc = this.locate(actor);
    const { z: targetZ } = cellForFeetAbs(landingAbs);
    const placed = { ...loc.placed };

    const next = removeEntity(this.map, loc.x, loc.y, loc.z, loc.stackIndex);

    /**
     * A landing on the top of a full-height stack is also the floor plane of
     * the level above, and that level owns it (see `listStandingSurfaces`).
     * The loop below would find that top in `targetZ - 1` and put a body that
     * falls onto a sunk crate into the crate's level, where walking never does.
     */
    if (getStack(next, loc.x, loc.y, targetZ).length === 0) {
      this.map = appendTile(next, loc.x, loc.y, targetZ, placed);
      return;
    }

    for (const zTry of [targetZ, targetZ - 1, loc.z]) {
      if (zTry < MIN_LEVEL) continue;
      const stack = getStack(next, loc.x, loc.y, zTry);
      if (stack.length === 0) continue;
      const top = absoluteStandingElevation(zTry, stack, this.tilesById);
      if (top === landingAbs) {
        this.map = placeEntityOnSurface(next, loc.x, loc.y, zTry, placed, this.tilesById);
        return;
      }
    }

    this.map = appendTile(next, loc.x, loc.y, targetZ, placed);
  }

  private relocateActorToFeet(actor: ActorRuntime, feetAbs: number) {
    const loc = this.locate(actor);
    const { z: newZ } = cellForFeetAbs(feetAbs);
    if (newZ === loc.z) return;

    const placed = { ...loc.placed };
    let next = removeEntity(this.map, loc.x, loc.y, loc.z, loc.stackIndex);

    const destStack = getStack(next, loc.x, loc.y, newZ);
    const destTop = absoluteStandingElevation(newZ, destStack, this.tilesById);
    if (destStack.length > 0 && destTop === feetAbs) {
      next = placeEntityOnSurface(next, loc.x, loc.y, newZ, placed, this.tilesById);
    } else {
      next = appendTile(next, loc.x, loc.y, newZ, placed);
    }
    this.map = next;
  }
}

/**
 * Named `bag`, a bag goes on the back and anything else goes into the bag.
 * Named nothing, an item goes where `equipSlotsFor` wears it first, or into the bag.
 */
function giveSlot(def: TileDef, square: GiveCommand["square"], equipment: Equipment): GiveSlot {
  if (square === null) {
    const homes = equipSlotsFor(def);
    if (!homes.every(isRuneSlot)) return homes[0] ?? "contents";
    return homes.find((home) => equipment[home] == null) ?? "contents";
  }
  if (square === "bag" && !resolveContainer(def)) return "contents";
  return square;
}

function slotsAfterInsert(slots: readonly number[], at: number): number[] {
  return [...slots.map((slot) => (slot >= at ? slot + 1 : slot)), at];
}

function sameCoord(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}
