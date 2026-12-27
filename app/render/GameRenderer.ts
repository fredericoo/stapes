import { noiseStyleOf } from "../lib/noiseStyle";
import { bubbleClosingMs } from "./speechBubble";
import type { TalkAnchor } from "./talkBubble";
import type { WeatherArea } from "../lib/weatherAreas";
import {
  absoluteElevation,
  baseCellWorldOrigin,
  CELL_CENTRE,
  depthBox,
  depthStackBias,
  drawOrder,
  elevationScreenOffset,
} from "../lib/geometry";
import type {
  ActorSnapshot,
  DamageNumber,
  GameSnapshot,
  HangingChat,
  ObjectRef,
  PlaySession,
} from "../game/GameSession";
import { PLAYER_TILE_ID } from "../game/constants";
import { bodyNameFor, bodyNameIn, fightingName } from "../game/displayName";
import type { Equipment } from "../game/equipment";
import type { Conversation } from "../game/dialogRuntime";
import { masteriesFromXp, type MasteryXp } from "../lib/mastery";
import { weaponDemandFor } from "../lib/weaponDemand";
import { sameAttributes } from "../game/attributes";
import type { Vitals } from "../game/GameSession";
import type { AfflictedPlacement } from "../game/endure";
import { statusReading } from "../game/statuses";
import { type CastSlot, sameSlot, type SpellButton, spellReading } from "../game/casting";
import { type CastAim, castReaching } from "../game/castApproach";
import type { OpenedContainer, SlotRef } from "../game/itemMoves";
import { readOpenedContainer } from "../game/openedContainer";
import type { Depots } from "../game/depot";
import { offeredRecipes, type CraftingWindow } from "../game/craft";
import { blockedNotice, castRefusalNotice } from "../game/notices";
import {
  applyInteraction,
  blockReason,
  interactionText,
  pointerHint,
  listInteractionOptions,
  rankedInteractionsAt,
  refOptionsFrom,
  topInteractionAt,
  type InteractionOption,
  type RefContext,
} from "../game/interactionOptions";
import { TALK_REACH_CELLS } from "../game/affordances";
import type { Reaching } from "../game/pathfinding";
import type { Extraction } from "../game/extract";
import type { Reach as CastReach } from "../lib/item";
import { type Progress, progressFraction } from "../game/progress";
import { inscribedNearby, type NearbyInscription } from "./nearbyInscriptions";
import { BLOCKED_INK, INTERACTION_COLORS } from "./interactionColors";
import {
  type LabelLine,
  labelScreenPosition,
  WorldLabelLayer,
  type WorldLabel,
} from "./textLabels";
import { FrameProfiler, type FrameStats } from "./frameProfile";
import { fallDropPx, fallFootAbs, standingFootAbs } from "./fallAnchor";
import { slideTileMotions } from "./slideMotion";
import {
  type AimAt,
  flightEmitter,
  flightLight,
  flightTrail,
  projectileViews,
} from "./projectileMotion";
import { strikeOffset } from "./strikeMotion";
import { wadingFor } from "./wadeDepth";
import { type FlightShadow, flightShadowFor } from "./flightShadows";
import { isBodyBehindSomething, isCellVisible } from "./cameraSight";
import { labelHeadroomPx } from "./labelHeadroom";
import { sceneryStack, stepDirection } from "../game/movement";
import {
  bindAttackKey,
  bindLookKey,
  isTypingTarget,
  type HeldDirections,
} from "../game/heldDirections";
import { approachStand, WalkTo, type WalkView } from "../game/walkTo";
import { WalkBadge } from "./walkBadge";
import { listFarOptions } from "../game/farInteractions";
import { resolveDialog } from "../lib/dialog";
import type { EmitterOverride } from "../lib/lighting";
import type { WeatherKind } from "../lib/weather";
import { DEFAULT_PLAY_MINUTES, clockAfter, wrapMinutes, type MinutesOfDay } from "../lib/clock";
import { emitterCenter } from "../lib/lighting";
import { resolveSetSpawn } from "../lib/interactions";
import { DWELL_MS } from "../lib/useDwell";
import { elevationAt, footingOfStack, getStack, removeTileAt, stackHeight } from "../lib/mapData";
import { conjuredName } from "../game/conjured";
import { engravedName } from "../lib/engraving";
import { pileTally } from "../lib/piles";
import {
  type RoofCut,
  type ViewAnchor,
  roofCutFor,
  cutProbeChunks,
  sameProbeChunks,
  viewAnchorFor,
} from "../lib/levelVisibility";
import type { Coord, LightDef, MapFile, PlacedTile, TileDef, TilesetDef } from "../lib/types";
import {
  GAME_PROJECTION,
  raisedOnScreen,
  screenToWorld,
  type ViewCamera,
  wholePixel,
  worldToScreen,
} from "../lib/projection";
import { CELL_SIZE, HEIGHT_PER_LEVEL, tileCanEmitLight } from "../lib/types";
import { clumpExtentAt, steppingClumpHeight } from "./depthClump";
import { resolveLight } from "../lib/tileResolve";
import { tilesByIdFromList } from "../lib/validation";
import {
  type DebugReading,
  type OverlaySpec,
  type TileMotion,
  tileInstanceKey,
  WorldRenderer,
} from "./WorldRenderer";
import type { ParticleEmitterSpec } from "./particles";
import { plumeScale } from "./plumeScale";
import type { StatusDef } from "../lib/status";
import { taperAt, taperedGlow, taperedTint, type StatusTint } from "../lib/statusVfx";
import { SmoothedRemaining, taperKey } from "./statusTaper";
import { spriteStatesFor } from "./spriteState";
import { type Reach, pickBodyAt, pickInteractiveAt, pickTileAt } from "./pick";
import { areaFloorCells } from "../game/area";
import { heldWeaponReaches, rangedWeaponReaches, reachPointAt } from "../game/combat";
import { CastLineLayer, type CastLineView } from "./castLines";
import { type ShotEnd, shotShadow } from "./shotShadow";
import { DamageNumberLayer, type DamageNumberView } from "./damageNumbers";
import { ScreenShake, SHAKE_DURATION_MS, shakeAmplitude } from "./screenShake";
import { HitFlash, HIT_FLASH_TINT } from "./hitFlash";
import { NoticeQueue, NotificationLayer } from "./notifications";
import { healthBarColor, healthFraction } from "./healthBar";
import { fitViewport, VIEW_PX, type ViewportFit } from "./viewport";
import { clampZoomOut, debugSpanPx, DEBUG_ZOOM_OUT, playSquareOrigin } from "./debugView";
import { DebugPanel } from "./debugPanel";
import { withClaimedRewards } from "./claimedRewards";
import { WornLooks } from "./wornLooks";

const NO_OFFSET = { ox: 0, oy: 0 };

function sameRef(a: ObjectRef | null, b: ObjectRef | null): boolean {
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y && a.z === b.z && a.stackIndex === b.stackIndex;
}

function sameCell(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function cellText(cell: Coord): string {
  return `${cell.x},${cell.y},${cell.z}`;
}

function castAimOf(snap: GameSnapshot): CastAim {
  const target = snap.targetId ? snap.actors.find((actor) => actor.id === snap.targetId) : null;
  return { map: snap.map, self: snap.self, target: target ?? null };
}

function currentFit(canvas: HTMLCanvasElement, spanPx: number): ViewportFit {
  return fitViewport(Math.min(canvas.clientWidth, canvas.clientHeight), spanPx);
}

const DROP_GHOST_ALPHA = 0.55;

/**
 * A respawn point is authored with a dim light that everybody sees; the one
 * this player is anchored to adds this much more of its own light on top, for
 * them alone, so an activated point reads bright and every other one dim.
 */
const ACTIVE_SPAWN_INTENSITY_SCALE = 2.5;
const ACTIVE_SPAWN_EXTRA_RADIUS = 2;

const TARGET_COLOR = 0xffffff;

const LOOK_COLOR = 0x3fa9ff;

const WALK_HOVER_COLOR = 0xffffff;

const AREA_WINDUP_COLOR = 0xe83b3b;

const LOOK_HOLD_MS = DWELL_MS;

const LOOK_HOLD_SLOP_PX = 10;

const PICK_LEVEL_SLACK = 1;

const APPROACH_PATIENCE_MS = 1000;

const FAR_REFRESH_MS = 250;

/**
 * How long a spell's "a walk reaches range" answer stands while neither body
 * moves. Doors and other bodies change it too, and map identity changes on any
 * commit anywhere, so it is not what the answer is keyed on.
 */
const WALKABLE_RECHECK_MS = 500;

/**
 * The furthest walk away a cell can be from a thing it still acts
 * on: the corner of talking reach. The corner of the 3×3 object window is nearer.
 */
const APPROACH_WITHIN_CELLS = TALK_REACH_CELLS * Math.SQRT2;

const REACHES: readonly Reach[] = ["foot", "sprite"];

function interactionColor(option: InteractionOption): number {
  return INTERACTION_COLORS[option.action].outline;
}

function interactionInk(option: InteractionOption): string {
  return INTERACTION_COLORS[option.action].ink;
}

function hintInk(option: InteractionOption): string {
  return option.blocked ? BLOCKED_INK : interactionInk(option);
}

function buttonLine(first: InteractionOption, second: InteractionOption | null): LabelLine {
  const left = { button: "left", ...pointerHint(first), color: hintInk(first) } as const;
  if (!second) return { id: "buttons", hints: [left] };
  return {
    id: "buttons",
    hints: [left, { button: "right", ...pointerHint(second), color: hintInk(second) }],
  };
}

function touchHintText(option: InteractionOption): string {
  const reason = option.blocked ? blockReason(option.blocked) : null;
  return reason ? `${interactionText(option)}, ${reason}` : interactionText(option);
}

const POINTER_NAME_ID = "look:name";

function nameLabelId(actorId: string): string {
  return `name:${actorId}`;
}

type PointerLabel = {
  ref: ObjectRef;
  actorId?: string | null;
  height: number;
  lines: LabelLine[];
  color?: string;
  /**
   * A name drawn where a body's name tag sits, for a thing that has none
   * (`pushNameLabels` only tags bodies with health).
   */
  nameTag?: string;
  nameColor?: string;
};

/**
 * A rolling hash rather than a sum: a sum would miss two creatures trading a
 * point between them, since the total is unchanged. `| 0` keeps it a plain
 * int32 so this stays cheap to compare every frame.
 */
function withDrawnTile(
  option: InteractionOption,
  looks: ReadonlyMap<string, TileDef>,
): InteractionOption {
  const drawnTile = option.actorId ? looks.get(option.actorId) : undefined;
  return drawnTile ? { ...option, drawnTile } : option;
}

function healthSignature(actors: readonly ActorSnapshot[]): number {
  let signature = 0;
  for (const actor of actors) {
    if (actor.hp === null) continue;
    signature = (signature * 31 + actor.hp) | 0;
  }
  return signature;
}

/** Rounds a moving sprite to whole pixels of the screen so its texels line up with the static scenery. */
function snapToWholePixels(p: { x: number; y: number }): {
  x: number;
  y: number;
} {
  const at = worldToScreen(GAME_PROJECTION, p.x, p.y);
  return screenToWorld(GAME_PROJECTION, wholePixel(at.x), wholePixel(at.y));
}

export class GameRenderer {
  private world: WorldRenderer;
  private session: PlaySession;
  private canvas: HTMLCanvasElement;
  private tilesById: Record<string, TileDef>;
  private bodyEmitsCache = new WeakMap<TileDef, boolean>();
  private statusDefs: Record<string, StatusDef> = {};
  private readonly remaining = new SmoothedRemaining();
  private minutesOfDay: number = DEFAULT_PLAY_MINUTES;
  private weather: WeatherKind = "clear";
  private weatherAreas: readonly WeatherArea[] = [];
  private clockAnchorMinutes: MinutesOfDay = DEFAULT_PLAY_MINUTES;
  private clockAnchorAtMs = 0;
  private clockPaused = false;
  private onStats: ((stats: FrameStats) => void) | null = null;
  private onEquipment: ((equipment: Equipment) => void) | null = null;
  private equipmentSent: Equipment | null = null;
  private onConversation: ((conversation: Conversation | null) => void) | null = null;
  private onTalkAnchor: ((anchor: TalkAnchor | null) => void) | null = null;
  private conversationSent: Conversation | null | undefined = undefined;
  private onVitals: ((vitals: Vitals) => void) | null = null;
  private vitalsSent: Vitals | null = null;
  private onMasteries: ((masteryXp: MasteryXp) => void) | null = null;
  private onSpells: ((spells: SpellButton[]) => void) | null = null;
  private onBeltOpen: ((open: boolean) => void) | null = null;
  private beltOpenSent: boolean | null = null;
  private spellsSent: string | null = null;
  private masteriesSent: MasteryXp | null = null;
  private interactionsEquipment: Equipment | null = null;
  private interactionsTags: readonly string[] | null = null;
  private interactionsSpawnAt: Coord | null = null;
  private interactionsExtracting: Extraction | null = null;
  private interactionsNextBlow: Progress | null = null;
  private onOpenedContainer: ((container: OpenedContainer | null) => void) | null = null;
  private openedRef: ObjectRef | null = null;
  private openedIdentity: string | null = null;
  private openedPlacement: PlacedTile | null = null;
  private openedFrom = "";
  private openedDepots: Depots | null = null;
  private openedSent: OpenedContainer | null | undefined = undefined;
  private onCrafting: ((window: CraftingWindow | null) => void) | null = null;
  private craftingRef: ObjectRef | null = null;
  private craftingMap: MapFile | null = null;
  private craftingFrom = "";
  private craftingEquipment: Equipment | null = null;
  private craftingSent: string | null | undefined = undefined;
  private onInteractions: ((options: InteractionOption[]) => void) | null = null;
  private interactionsMap: MapFile | null = null;
  private unseenFrom: { map: MapFile; at: string; drawn: MapFile } | null = null;
  private readonly wornLooks = new WornLooks();
  private claimedFrom: {
    map: MapFile;
    tilesById: Record<string, TileDef>;
    tags: readonly string[];
    drawn: MapFile;
  } | null = null;
  private interactionsAt = "";
  private interactionsHealth = 0;
  private interactionsKey = "";
  private interactionsLooks = "";
  private interactionsSent: InteractionOption[] = [];
  private interactionsActors: ActorSnapshot[] = [];
  private farSent: InteractionOption[] = [];
  private farFrom = "";
  private farDirty = false;
  private farAtMs = -Infinity;
  private afarSent: InteractionOption[] | null = null;
  private readonly afarByRef = new Map<string, InteractionOption[]>();
  private approaching: { id: string; label: string; stillSinceMs: number | null } | null = null;
  private castApproach: { slot: CastSlot; targetId: string; wasFollowing: boolean } | null = null;
  private castAim: CastAim | null = null;
  private spellsShown: SpellButton[] = [];
  private walkableFrom = "";
  private readonly walkableByReach = new Map<string, { atMs: number; walkable: boolean }>();
  private explained: string[] = [];
  private listHoverId: string | null = null;
  private dropDrag: { from: SlotRef; tileId: string; point: { x: number; y: number } } | null =
    null;
  private profiler = new FrameProfiler();
  private disposed = false;
  private raf = 0;
  private lastTime = 0;
  private running = false;
  private pointerRef: ObjectRef | null = null;
  private walkHover: (Coord & { elevAbs: number }) | null = null;
  private walkBadge: WalkBadge | null = null;
  private pointerPickKey = "";
  private pointerPickMap: MapFile | null = null;
  private damageLayer: DamageNumberLayer | null = null;
  private readonly shake = new ScreenShake();
  private readonly shakenBy = new Set<string>();
  private readonly hitFlash = new HitFlash();
  private readonly shakeEnabled =
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function" ||
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private castLineLayer: CastLineLayer | null = null;
  private notificationLayer: NotificationLayer | null = null;
  private readonly notices = new NoticeQueue();
  private walkTo: WalkTo | null = null;
  private directions: HeldDirections | null = null;
  private lookMode = false;
  private lookKeyHeld = false;
  private touchLooking = false;
  private lookHold: ReturnType<typeof setTimeout> | null = null;
  private touchDownAt: { x: number; y: number } | null = null;
  private touchId: number | null = null;
  private unbindLookKey: (() => void) | null = null;
  private unbindAttackKey: (() => void) | null = null;
  private lookedAt: ObjectRef | null = null;
  private lastPointer: { x: number; y: number } | null = null;
  private pointerIsMouse = false;
  private lookPickKey = "";
  private lookPickMap: MapFile | null = null;
  private lightingEnabled = true;
  private labelLayer: WorldLabelLayer | null = null;
  private debugZoomOut: number | null = null;
  private debugPanel: DebugPanel | null = null;
  private readonly speechAnchors = new Map<string, { x: number; y: number }>();
  private readonly damageAnchors = new Map<string, { x: number; y: number }>();

  constructor(
    canvas: HTMLCanvasElement,
    session: PlaySession,
    tilesets: TilesetDef[],
    tiles: TileDef[],
    labelContainer?: HTMLElement | null,
  ) {
    this.session = session;
    this.canvas = canvas;
    this.tilesById = tilesByIdFromList(tiles);
    this.world = new WorldRenderer(canvas);
    this.world.setAssets(tilesets, this.tilesById);
    if (labelContainer) {
      this.labelLayer = new WorldLabelLayer(labelContainer);
      this.castLineLayer = new CastLineLayer(labelContainer);
      this.damageLayer = new DamageNumberLayer(labelContainer);
      this.notificationLayer = new NotificationLayer(labelContainer);
    }
    this.attachPointer();
    this.attachKeys();
  }

  setStatuses(defs: Record<string, StatusDef>) {
    this.statusDefs = defs;
  }

  setDirections(directions: HeldDirections) {
    this.directions = directions;
    this.walkTo = new WalkTo(directions);
  }

  setWeather(weather: WeatherKind) {
    this.weather = weather;
  }

  setWeatherAreas(areas: readonly WeatherArea[]) {
    this.weatherAreas = areas;
  }

  setMinutesOfDay(m: MinutesOfDay) {
    this.minutesOfDay = wrapMinutes(m);
    this.reanchorClock(this.minutesOfDay);
  }

  setClockPaused(paused: boolean) {
    if (paused === this.clockPaused) return;
    this.reanchorClock(this.clockNow(performance.now()));
    this.clockPaused = paused;
  }

  private reanchorClock(minutes: MinutesOfDay) {
    this.clockAnchorMinutes = minutes;
    this.clockAnchorAtMs = performance.now();
  }

  private clockNow(nowMs: number): MinutesOfDay {
    if (this.clockPaused) return this.clockAnchorMinutes;
    return clockAfter(this.clockAnchorMinutes, nowMs - this.clockAnchorAtMs);
  }

  setOnNextFrame(cb: (() => void) | null) {
    this.world.setOnNextFrame(cb);
  }

  isSettled(): boolean {
    return this.world.isSettled();
  }

  debugReading(): DebugReading | null {
    return this.world.debugReading();
  }

  setOnStats(cb: ((stats: FrameStats) => void) | null) {
    this.onStats = cb;
    this.world.setProfiler(cb ? this.profiler : null);
  }

  setOnEquipment(cb: ((equipment: Equipment) => void) | null) {
    this.onEquipment = cb;
    this.equipmentSent = null;
  }

  private pushEquipment(snap: GameSnapshot) {
    if (!this.onEquipment) return;
    if (snap.equipment === this.equipmentSent) return;
    this.equipmentSent = snap.equipment;
    this.onEquipment(snap.equipment);
  }

  setOnConversation(cb: ((conversation: Conversation | null) => void) | null) {
    this.onConversation = cb;
    this.conversationSent = undefined;
  }

  private pushConversation(snap: GameSnapshot) {
    if (!this.onConversation) return;
    if (snap.conversation === this.conversationSent) return;
    this.conversationSent = snap.conversation;
    this.onConversation(snap.conversation);
  }

  setOnTalkAnchor(cb: ((anchor: TalkAnchor | null) => void) | null) {
    this.onTalkAnchor = cb;
  }

  /**
   * Where the body being talked to is drawn, in the canvas's CSS pixels, each
   * frame the conversation is open. Null while that body is not drawn.
   */
  private pushTalkAnchor(
    snap: GameSnapshot,
    camera: ViewCamera,
    drawn: ViewCamera,
    cut: RoofCut | undefined,
    cssScale: number,
  ) {
    /**
     * Nothing is published once the conversation is gone: the bubble is still
     * mounted until React renders the close, and a null here would move it to
     * the middle of the frame for that one frame.
     */
    if (!this.onTalkAnchor || !snap.conversation) return;
    const npcId = snap.conversation.npcId;
    const body = snap.actors.find((actor) => actor.id === npcId);
    if (!body || body.hidden || !this.showsBody(snap, body, camera, cut)) {
      this.onTalkAnchor(null);
      return;
    }
    const visual = this.actorVisualWorld(snap.map, body);
    const head = elevationScreenOffset(this.bodyOwnHeight(snap.map, body, body.stackIndex));
    const top = labelScreenPosition(visual.x + head.x, visual.y + head.y, drawn, cssScale);
    const below = raisedOnScreen(GAME_PROJECTION, visual, -CELL_SIZE / 2);
    const feet = labelScreenPosition(below.x, below.y, drawn, cssScale);
    this.onTalkAnchor({ x: top.left, headY: top.top, feetY: feet.top });
  }

  setOnVitals(cb: ((vitals: Vitals) => void) | null) {
    this.onVitals = cb;
    this.vitalsSent = null;
  }

  private pushVitals(snap: GameSnapshot) {
    if (!this.onVitals) return;
    const next: Vitals = {
      hp: snap.self.hp,
      maxHp: snap.self.maxHp,
      rating: snap.self.rating,
      statuses: snap.self.statuses,
      attributes: snap.attributes,
      pvp: snap.pvp,
    };
    const sent = this.vitalsSent;
    if (
      sent &&
      sent.hp === next.hp &&
      sent.maxHp === next.maxHp &&
      sent.rating === next.rating &&
      sameAttributes(sent.attributes, next.attributes) &&
      sent.pvp.on === next.pvp.on &&
      sent.pvp.changeable === next.pvp.changeable &&
      statusReading(sent.statuses) === statusReading(next.statuses)
    ) {
      return;
    }
    this.vitalsSent = next;
    this.onVitals(next);
  }

  setOnMasteries(cb: ((masteryXp: MasteryXp) => void) | null) {
    this.onMasteries = cb;
    this.masteriesSent = null;
  }

  private pushMasteries(snap: GameSnapshot) {
    if (!this.onMasteries) return;
    if (snap.masteryXp === this.masteriesSent) return;
    this.masteriesSent = snap.masteryXp;
    this.onMasteries(snap.masteryXp);
  }

  setOnSpells(cb: ((spells: SpellButton[]) => void) | null) {
    this.onSpells = cb;
    this.spellsSent = null;
  }

  setOnBeltOpen(cb: ((open: boolean) => void) | null) {
    this.onBeltOpen = cb;
    this.beltOpenSent = null;
  }

  private pushBeltOpen() {
    if (!this.onBeltOpen) return;
    const open = this.session.beltOpen();
    if (open === this.beltOpenSent) return;
    this.beltOpenSent = open;
    this.onBeltOpen(open);
  }

  private pushSpells(snap: GameSnapshot, nowMs: number) {
    if (!this.onSpells && !this.castApproach) return;
    this.castAim = castAimOf(snap);
    const spells = this.session.spells().map((spell) => this.withApproach(spell, snap, nowMs));
    this.spellsShown = spells;
    const reading = spellReading(spells);
    if (!this.onSpells || reading === this.spellsSent) return;
    this.spellsSent = reading;
    this.onSpells(spells);
  }

  private withApproach(spell: SpellButton, snap: GameSnapshot, nowMs: number): SpellButton {
    const verdict = spell.castability;
    if (verdict.ok || verdict.reason !== "outOfRange" || !spell.reach) return spell;
    return { ...spell, approach: this.walksIntoRange(snap, spell.reach, nowMs) };
  }

  private walksIntoRange(snap: GameSnapshot, reach: CastReach, nowMs: number): boolean {
    const target = this.castAim?.target;
    if (!target) return false;
    const stepping = snap.self.walk ? cellText(snap.self.walk.to) : "";
    const from = `${cellText(snap.self)}|${stepping}|${cellText(target)}`;
    if (from !== this.walkableFrom) {
      this.walkableFrom = from;
      this.walkableByReach.clear();
    }
    const key = `${reach.cells}/${reach.height}/${reach.min ?? 0}`;
    const known = this.walkableByReach.get(key);
    if (known && nowMs - known.atMs < WALKABLE_RECHECK_MS) return known.walkable;
    const view = this.walkView(snap, this.cameraFor(snap));
    const walkable =
      view !== null && approachStand(view, target, this.castReaching(reach)) !== null;
    this.walkableByReach.set(key, { atMs: nowMs, walkable });
    return walkable;
  }

  private castReaching(reach: CastReach): Reaching {
    return castReaching(
      this.tilesById,
      reach,
      () => this.castAim ?? castAimOf(this.session.getSnapshot()),
    );
  }

  /**
   * Casts `slot`, or, when the spell bar offered it as out of range but a walk
   * away, follows the target until `castReachesFromHere` stops the follow and
   * `stepCastApproach` casts.
   */
  cast(slot: CastSlot): boolean {
    this.endCastApproach();
    const spell = this.spellsShown.find((shown) => sameSlot(shown.slot, slot));
    if (spell?.approach) return this.approachCast(slot);
    return this.session.cast(slot);
  }

  private approachCast(slot: CastSlot): boolean {
    const walkTo = this.walkTo;
    const snap = this.session.getSnapshot();
    const targetId = snap.targetId;
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!walkTo || !targetId || !view) return false;
    const wasFollowing = walkTo.followingId === targetId;
    this.approaching = null;
    this.castApproach = { slot, targetId, wasFollowing };
    walkTo.follow(targetId, view);
    return true;
  }

  /**
   * The cast waits for the body to stop, because the server measures range from
   * where it has the caster standing, which is behind the client's prediction
   * mid-step. A held key ends it rather than pausing it as it pauses a follow,
   * so walking away is how a player calls a queued cast off.
   */
  private stepCastApproach(snap: GameSnapshot) {
    const pending = this.castApproach;
    if (!pending) return;
    if (this.walkTo?.followingId !== pending.targetId) {
      this.castApproach = null;
      return;
    }
    const spell = this.spellsShown.find((shown) => sameSlot(shown.slot, pending.slot));
    if (!spell || snap.targetId !== pending.targetId || this.directions?.pressed) {
      this.endCastApproach();
      return;
    }
    if (spell.castability.ok) {
      if (snap.self.walk === null && this.session.cast(pending.slot)) this.endCastApproach();
      return;
    }
    if (spell.approach) return;
    const notice = castRefusalNotice(spell.castability.reason);
    if (notice) this.explained.push(notice);
    this.endCastApproach();
  }

  private castReachesFromHere(actorId: string): boolean {
    const pending = this.castApproach;
    if (pending?.targetId !== actorId) return false;
    const spell = this.spellsShown.find((shown) => sameSlot(shown.slot, pending.slot));
    return spell?.castability.ok ?? false;
  }

  /** Leaves a follow the player had already asked for running after the cast. */
  private endCastApproach() {
    const pending = this.castApproach;
    if (!pending) return;
    this.castApproach = null;
    if (pending.wasFollowing || this.walkTo?.followingId !== pending.targetId) return;
    this.walkTo.cancel();
  }

  private pushNotices(nowMs: number) {
    for (const text of this.session.drainNotices()) {
      this.notices.push(text, nowMs);
    }
    for (const text of this.walkTo?.drainNotices() ?? []) {
      this.notices.push(text, nowMs);
    }
    for (const text of this.explained.splice(0)) {
      this.notices.push(text, nowMs);
    }
    this.notificationLayer?.set(this.notices.live(nowMs));
  }

  private stepWalkTo(snap: GameSnapshot, camera: ViewCamera) {
    const walkTo = this.walkTo;
    if (!walkTo?.walking) return;
    const view = this.walkView(snap, camera);
    if (!view) {
      walkTo.cancel();
      return;
    }
    walkTo.tick(view);
  }

  setFollow(actorId: string | null) {
    const walkTo = this.walkTo;
    if (!walkTo) return;
    const snap = this.session.getSnapshot();
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!view) return;
    walkTo.follow(actorId, view);
  }

  setOpenedContainer(ref: ObjectRef | null) {
    this.openedRef = ref;
    this.openedIdentity = null;
    this.openedPlacement = null;
    this.openedFrom = "";
    this.openedDepots = null;
    this.openedSent = undefined;
  }

  setCrafting(ref: ObjectRef | null) {
    this.craftingRef = ref;
    this.craftingMap = null;
    this.craftingSent = undefined;
  }

  setOnCrafting(cb: ((window: CraftingWindow | null) => void) | null) {
    this.onCrafting = cb;
    this.craftingMap = null;
    this.craftingSent = undefined;
  }

  private pushCrafting(snap: GameSnapshot) {
    if (!this.onCrafting) return;

    const ref = this.craftingRef;
    if (!ref) {
      if (this.craftingSent === null) return;
      this.craftingSent = null;
      this.onCrafting(null);
      return;
    }

    const from = `${snap.self.x},${snap.self.y},${snap.self.z}`;
    if (
      snap.map === this.craftingMap &&
      from === this.craftingFrom &&
      snap.equipment === this.craftingEquipment
    ) {
      return;
    }
    this.craftingMap = snap.map;
    this.craftingFrom = from;
    this.craftingEquipment = snap.equipment;

    const offered = offeredRecipes(snap.map, this.tilesById, snap.self, snap.equipment, ref);
    const tileId = getStack(snap.map, ref.x, ref.y, ref.z)[ref.stackIndex]?.tileId;
    if (!offered || !tileId) {
      this.craftingRef = null;
      this.craftingSent = null;
      this.onCrafting(null);
      return;
    }

    const key = `${ref.x},${ref.y},${ref.z},${ref.stackIndex}:${offered.recipes.map((r) => `${r.index}${r.block ?? ""}`).join(",")}`;
    if (key === this.craftingSent) return;
    this.craftingSent = key;
    this.onCrafting({ ref, tileId, craft: offered.craft, recipes: offered.recipes });
  }

  setOnOpenedContainer(cb: ((container: OpenedContainer | null) => void) | null) {
    this.onOpenedContainer = cb;
    this.openedPlacement = null;
    this.openedFrom = "";
    this.openedDepots = null;
    this.openedSent = undefined;
  }

  private pushOpenedContainer(snap: GameSnapshot) {
    if (!this.onOpenedContainer) return;

    const ref = this.openedRef;
    if (!ref) {
      if (this.openedSent === null) return;
      this.openedSent = null;
      this.onOpenedContainer(null);
      return;
    }

    const placed = getStack(snap.map, ref.x, ref.y, ref.z)[ref.stackIndex];
    const from = `${snap.self.x},${snap.self.y},${snap.self.z}`;
    if (
      placed === this.openedPlacement &&
      from === this.openedFrom &&
      snap.depots === this.openedDepots
    ) {
      return;
    }
    this.openedPlacement = placed ?? null;
    this.openedFrom = from;
    this.openedDepots = snap.depots;

    const read = readOpenedContainer(
      snap.map,
      this.tilesById,
      snap.self,
      snap.depots,
      ref,
      this.openedIdentity,
    );
    if (read.kind === "closed") {
      this.openedRef = null;
      this.openedIdentity = null;
    } else {
      this.openedIdentity = read.identity;
    }

    const container = read.kind === "open" ? read.container : null;
    if (container === null && this.openedSent === null) return;
    this.openedSent = container;
    this.onOpenedContainer(container);
  }

  setOnInteractions(cb: ((options: InteractionOption[]) => void) | null) {
    this.onInteractions = cb;
    this.interactionsMap = null;
    this.interactionsAt = "";
    this.interactionsHealth = 0;
    this.interactionsKey = "";
    this.interactionsEquipment = null;
    this.interactionsTags = null;
    this.interactionsExtracting = null;
    this.interactionsNextBlow = null;
    this.interactionsSent = [];
    this.farSent = [];
    this.farFrom = "";
    this.farDirty = false;
    this.farAtMs = -Infinity;
  }

  setListHover(optionId: string | null) {
    this.listHoverId = optionId;
  }

  private listHoverOption(): InteractionOption | null {
    if (this.listHoverId === null) return null;
    return this.listOption(this.listHoverId) ?? this.farOption(this.listHoverId);
  }

  listOption(optionId: string): InteractionOption | null {
    return this.interactionsSent.find((o) => o.id === optionId) ?? null;
  }

  private farOption(optionId: string): InteractionOption | null {
    return this.farSent.find((o) => o.id === optionId) ?? null;
  }

  /** Runs a listed row, walking there first when it was listed from afar. */
  pressListed(optionId: string) {
    const near = this.listOption(optionId);
    if (near) {
      this.runOption(near);
      return;
    }
    const far = this.farOption(optionId);
    if (far) this.approach(far);
  }

  start() {
    if (this.running || this.disposed) return;
    this.running = true;
    this.lastTime = performance.now();
    this.reanchorClock(this.minutesOfDay);
    const loop = () => {
      if (!this.running || this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(100, now - this.lastTime);
      this.lastTime = now;
      this.minutesOfDay = this.clockNow(now);
      const frameStart = performance.now();
      this.profiler.measure("sim", () => this.session.update(dt));
      this.profiler.measure("view", () => this.pushView(now, dt));
      this.profiler.measure("anim", () => this.world.tick(dt));
      this.profiler.measure("draw", () => this.world.renderOnce());
      this.profiler.frame(performance.now() - frameStart);

      const stats = this.profiler.report(now);
      if (stats) this.onStats?.(stats);
    };
    this.raf = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  dispose() {
    this.disposed = true;
    this.onStats = null;
    this.world.setProfiler(null);
    this.onEquipment = null;
    this.onSpells = null;
    this.onBeltOpen = null;
    this.onOpenedContainer = null;
    this.onCrafting = null;
    this.onInteractions = null;
    this.stop();
    this.detachPointer();
    this.detachKeys();
    this.walkTo?.cancel();
    this.walkTo = null;
    this.cancelLookHold();
    this.labelLayer?.dispose();
    this.labelLayer = null;
    this.damageLayer?.dispose();
    this.damageLayer = null;
    this.castLineLayer?.dispose();
    this.castLineLayer = null;
    this.notificationLayer?.dispose();
    this.notificationLayer = null;
    this.debugPanel?.dispose();
    this.debugPanel = null;
    this.walkBadge?.dispose();
    this.walkBadge = null;
    this.world.dispose();
  }

  private attachKeys() {
    if (typeof window === "undefined") return;
    window.addEventListener("keydown", this.onKeyDown);
    this.unbindLookKey = bindLookKey((held) => {
      this.lookKeyHeld = held;
      this.applyLooking();
    });
    this.unbindAttackKey = bindAttackKey(() => this.toggleSwing());
  }

  private detachKeys() {
    if (typeof window === "undefined") return;
    window.removeEventListener("keydown", this.onKeyDown);
    this.unbindLookKey?.();
    this.unbindLookKey = null;
    this.unbindAttackKey?.();
    this.unbindAttackKey = null;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if ((e.key === "[" || e.key === "]") && !isTypingTarget(e.target)) {
      this.stepDebugZoom(e.key === "]" ? 1 : -1);
      return;
    }
    if (e.key !== "Escape") return;
    if (this.session.getSnapshot().targetId === null) return;
    this.session.setTarget(null);
    this.session.setAttackMode(false);
  };

  private toggleSwing() {
    const snap = this.session.getSnapshot();
    if (snap.targetId === null) return;
    this.session.setAttackMode(!snap.attacking);
  }

  private attachPointer() {
    this.canvas.addEventListener("contextmenu", this.onContextMenu);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerCancel);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
  }

  private detachPointer() {
    this.canvas.removeEventListener("contextmenu", this.onContextMenu);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerCancel);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
  }

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private localPoint(e: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  private onPointerMove = (e: PointerEvent) => {
    this.lastPointer = this.localPoint(e);
    this.pointerIsMouse = e.pointerType === "mouse";
    if (this.lookHold !== null && this.touchDownAt && e.pointerId === this.touchId) {
      const dx = this.lastPointer.x - this.touchDownAt.x;
      const dy = this.lastPointer.y - this.touchDownAt.y;
      if (dx * dx + dy * dy > LOOK_HOLD_SLOP_PX * LOOK_HOLD_SLOP_PX) {
        this.cancelLookHold();
      }
    }
    const snap = this.session.getSnapshot();
    if (this.lookMode) {
      this.lookedAt = this.lookAt(this.lastPointer, snap);
    } else {
      this.pointAt(this.lastPointer, snap);
    }
    this.applyCursor();
  };

  private pointAt(point: { x: number; y: number }, snap: GameSnapshot) {
    this.pointerRef = this.pickRefAt(point, snap);
    this.walkHover = this.pointerOption() ? null : this.walkHoverAt(point, snap);
  }

  /**
   * Only a mouse hovers, so a touch never asks. `WalkTo` keeps the search, and
   * a click here before the map changes walks along it without searching again.
   */
  private walkHoverAt(
    point: { x: number; y: number },
    snap: GameSnapshot,
  ): (Coord & { elevAbs: number }) | null {
    if (!this.pointerIsMouse || !this.walkTo) return null;
    const on = this.lookAt(point, snap);
    if (!on) return null;
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!view) return null;
    const stand = this.walkTo.standFor(on, view);
    if (!stand) return null;
    const footing = footingOfStack(getStack(snap.map, stand.x, stand.y, stand.z), this.tilesById);
    return { ...stand, elevAbs: stand.z * HEIGHT_PER_LEVEL + (footing?.elev ?? 0) };
  }

  private actSecondAt(point: { x: number; y: number }, snap: GameSnapshot) {
    this.pointerRef = this.pickRefAt(point, snap);
    const second = this.pointerOptions()[1];
    if (second) this.runPointerOption(second);
  }

  private pickAt(
    point: { x: number; y: number },
    snap: GameSnapshot,
    reach: Reach,
  ): ObjectRef | null {
    return pickInteractiveAt(
      {
        map: snap.map,
        tilesById: this.tilesById,
        camera: this.cameraFor(snap),
        zoom: currentFit(this.canvas, this.spanPx()).cssScale,
      },
      point.x,
      point.y,
      snap.self.z,
      PICK_LEVEL_SLACK,
      reach,
      (ref) => topInteractionAt(this.interactionsSent, ref) !== null,
    );
  }

  private onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.button !== 2) return;

    const point = this.localPoint(e);
    this.lastPointer = point;
    this.pointerIsMouse = e.pointerType === "mouse";

    if (e.pointerType === "touch") {
      if (this.touchId !== null) return;
      this.touchId = e.pointerId;
      this.touchDownAt = point;
      this.canvas.setPointerCapture(e.pointerId);
      this.lookHold = setTimeout(() => {
        this.lookHold = null;
        this.touchLooking = true;
        this.applyLooking();
      }, LOOK_HOLD_MS);
      return;
    }

    if (e.button === 2) {
      e.preventDefault();
      if (!this.lookMode) this.actSecondAt(point, this.session.getSnapshot());
      return;
    }

    this.act(point, e);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.pointerType !== "touch") return;
    if (e.pointerId !== this.touchId) return;
    this.touchId = null;
    this.touchDownAt = null;
    if (this.endLookHold()) return;
    if (e.button !== 0) return;
    const point = this.localPoint(e);
    this.lastPointer = point;
    this.act(point, e);
  };

  private onPointerCancel = (e: PointerEvent) => {
    if (e.pointerId !== this.touchId) return;
    this.touchId = null;
    this.touchDownAt = null;
    this.endLookHold();
  };

  private act(point: { x: number; y: number }, e: PointerEvent) {
    const snap = this.session.getSnapshot();

    if (this.lookMode) {
      e.preventDefault();
      this.lookedAt = this.lookAt(point, snap);
      return;
    }

    this.pointerRef = this.pickRefAt(point, snap);
    const option = this.pointerOption();
    if (option) {
      e.preventDefault();
      this.runPointerOption(option);
      return;
    }

    /**
     * Deliberately without `preventDefault`, unlike the branches above: in
     * Chrome, cancelling a pointerdown suppresses the compatibility mousedown
     * it would otherwise fire, which would take focus off a chat field the
     * player just typed into.
     */
    this.walkToPointer(point, snap);
  }

  private cancelLookHold() {
    if (this.lookHold === null) return;
    clearTimeout(this.lookHold);
    this.lookHold = null;
  }

  private endLookHold(): boolean {
    this.cancelLookHold();
    if (!this.touchLooking) return false;
    this.touchLooking = false;
    this.applyLooking();
    return true;
  }

  private walkToPointer(point: { x: number; y: number }, snap: GameSnapshot) {
    const walkTo = this.walkTo;
    if (!walkTo) return;
    const ref = this.lookAt(point, snap);
    if (!ref) return;
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!view) return;
    walkTo.start(ref, view);
  }

  private walkView(snap: GameSnapshot, camera: ViewCamera): WalkView | null {
    const def = this.tilesById[PLAYER_TILE_ID];
    if (!def) return null;
    const self = snap.self;
    const standing = getStack(snap.map, self.x, self.y, self.z)[self.stackIndex];
    if (standing?.tileId !== PLAYER_TILE_ID) return null;
    return {
      map: snap.map,
      who: self.id,
      at: { x: self.x, y: self.y, z: self.z, stackIndex: self.stackIndex },
      stepping: self.walk ? self.walk.to : null,
      def,
      tilesById: this.tilesById,
      statusDefs: this.statusDefs,
      bodyAt: (actorId) => {
        const actor = snap.actors.find((a) => a.id === actorId);
        if (!actor) return null;
        if (!this.isWithinView(snap.map, actor, camera)) return null;
        return { x: actor.x, y: actor.y, z: actor.z };
      },
      strikes: (actorId) => this.reachesFromHere(snap, actorId),
    };
  }

  /**
   * A queued cast's reach alone stops a follow toward its target: a bow that
   * outranges the spell would otherwise park the player where the cast is
   * still refused as out of range, and the cast would wait there forever.
   */
  private reachesFromHere(snap: GameSnapshot, actorId: string): boolean {
    if (this.castApproach?.targetId === actorId) return this.castReachesFromHere(actorId);
    return this.strikesFromHere(snap, actorId);
  }

  private strikesFromHere(snap: GameSnapshot, actorId: string): boolean {
    if (!snap.attacking || snap.targetId !== actorId) return false;
    const target = snap.actors.find((a) => a.id === actorId);
    if (!target) return false;
    const masteries = masteriesFromXp(snap.masteryXp);
    return heldWeaponReaches(
      snap.map,
      this.tilesById,
      snap.equipment,
      masteries,
      snap.self,
      target,
    );
  }

  private runPointerOption(option: InteractionOption) {
    const near = this.listOption(option.id);
    if (near?.blocked) {
      this.explain(near);
      return;
    }
    if (near) {
      this.runOption(option);
      return;
    }
    this.approach(option);
  }

  private explain(option: InteractionOption) {
    const text = blockedNotice(option);
    if (text) this.explained.push(text);
  }

  private approach(option: InteractionOption) {
    const walkTo = this.walkTo;
    if (!walkTo) return;
    const snap = this.session.getSnapshot();
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!view) return;
    const offered = (options: readonly InteractionOption[]) =>
      options.some((o) => o.id === option.id && o.label === option.label);
    this.castApproach = null;
    walkTo.approach(option.ref, this.reaching(option.ref, offered), view);
    this.approaching = walkTo.approaching
      ? { id: option.id, label: option.label, stillSinceMs: null }
      : null;
  }

  /**
   * Runs the option `approach` walked for once it is in reach. The label is
   * compared too, so a door somebody else opened on the way is not closed. A
   * session refuses to act mid-step, so the walk is held and the run retried
   * until it is taken or `APPROACH_PATIENCE_MS` runs out.
   */
  private stepApproach(snap: GameSnapshot, nowMs: number) {
    const pending = this.approaching;
    if (!pending) return;
    const walkTo = this.walkTo;
    if (!walkTo?.approaching) {
      this.approaching = null;
      return;
    }
    const ready = this.listOption(pending.id);
    const runnable = ready && !ready.blocked && ready.label === pending.label ? ready : null;
    if (runnable && !walkTo.arrived) walkTo.hold();
    if (!walkTo.arrived || snap.self.walk !== null) return;
    pending.stillSinceMs ??= nowMs;
    if (runnable && this.runOption(runnable)) {
      this.endApproach();
      return;
    }
    if (ready?.blocked && ready.label === pending.label) {
      this.explain(ready);
      this.endApproach();
      return;
    }
    if (!runnable || nowMs - pending.stillSinceMs > APPROACH_PATIENCE_MS) this.endApproach();
  }

  private endApproach() {
    this.approaching = null;
    this.walkTo?.cancel();
  }

  private runOption(option: InteractionOption): boolean {
    if (option.action === "open") {
      this.setOpenedContainer(option.active ? null : option.ref);
      return true;
    }
    return applyInteraction(this.session, option, this);
  }

  private onPointerLeave = () => {
    this.lastPointer = null;
    this.lookedAt = null;
    this.pointerRef = null;
    this.walkHover = null;
    this.applyCursor();
  };

  private bodyAt(
    point: { x: number; y: number },
    snap: GameSnapshot,
    reach: Reach,
  ): ObjectRef | null {
    const found = pickBodyAt(
      {
        map: snap.map,
        tilesById: this.tilesById,
        camera: this.cameraFor(snap),
        zoom: currentFit(this.canvas, this.spanPx()).cssScale,
      },
      point.x,
      point.y,
      snap.self.z,
      PICK_LEVEL_SLACK,
      reach,
    );
    if (!found) return null;
    return this.actorIdAt(found, snap) === snap.self.id ? null : found;
  }

  private actorIdAt(ref: ObjectRef, snap: GameSnapshot): string | null {
    for (const actor of snap.actors) {
      if (
        actor.x === ref.x &&
        actor.y === ref.y &&
        actor.z === ref.z &&
        actor.stackIndex === ref.stackIndex
      ) {
        return actor.id;
      }
    }
    return null;
  }

  private applyLooking() {
    const enabled = this.lookKeyHeld || this.touchLooking;
    if (enabled === this.lookMode) return;
    this.lookMode = enabled;
    if (!enabled) {
      this.lookedAt = null;
      return;
    }
    this.pointerRef = null;
    this.walkHover = null;
    if (this.lastPointer) {
      this.lookedAt = this.lookAt(this.lastPointer, this.session.getSnapshot());
    }
  }

  setDropGhost(drag: { from: SlotRef; tileId: string; clientX: number; clientY: number } | null) {
    if (!drag) {
      this.dropDrag = null;
      return;
    }
    const point = this.canvasPoint(drag.clientX, drag.clientY);
    this.dropDrag = point ? { from: drag.from, tileId: drag.tileId, point } : null;
  }

  dropCellAt(clientX: number, clientY: number): Coord | null {
    const point = this.canvasPoint(clientX, clientY);
    if (!point) return null;
    const ref = this.lookAt(point, this.session.getSnapshot());
    return ref ? { x: ref.x, y: ref.y, z: ref.z } : null;
  }

  private canvasPoint(clientX: number, clientY: number): { x: number; y: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) return null;
    return { x, y };
  }

  private lookAt(point: { x: number; y: number }, snap: GameSnapshot): ObjectRef | null {
    return pickTileAt(
      {
        map: snap.map,
        tilesById: this.tilesById,
        camera: this.cameraFor(snap),
        zoom: currentFit(this.canvas, this.spanPx()).cssScale,
      },
      point.x,
      point.y,
      snap.self.z,
      PICK_LEVEL_SLACK,
      this.roofCutFor(snap),
    );
  }

  private dropGhostSpec(snap: GameSnapshot): OverlaySpec | null {
    const drag = this.dropDrag;
    if (!drag) return null;
    const ref = this.lookAt(drag.point, snap);
    if (!ref) return null;
    const at = { x: ref.x, y: ref.y, z: ref.z };
    if (!this.session.canDrop(drag.from, at)) return null;
    return { kind: "ghost", tileId: drag.tileId, ...at, alpha: DROP_GHOST_ALPHA };
  }

  private overlaysFor(snap: GameSnapshot): OverlaySpec[] {
    const outline = (ref: ObjectRef, color: number, pulse = false): OverlaySpec => ({
      kind: "objectOutline",
      ...ref,
      color,
      pulse,
    });

    const listed = this.listHoverOption();

    if (this.lookMode) {
      const looked = this.lookTarget(snap);
      const specs = looked ? [outline(looked.ref, LOOK_COLOR)] : [];
      if (listed) specs.push(outline(listed.ref, interactionColor(listed)));
      return specs;
    }

    const specs: OverlaySpec[] = this.areaWindupsFor(snap);
    const ghost = this.dropGhostSpec(snap);
    if (ghost) specs.push(ghost);
    const target = this.targetOutline(snap);
    if (target) {
      specs.push(
        outline(target, snap.attacking ? INTERACTION_COLORS.attack.outline : TARGET_COLOR, true),
      );
    }
    const pointed = this.pointerOption();
    if (pointed && !sameRef(pointed.ref, target)) {
      specs.push(outline(pointed.ref, interactionColor(pointed)));
    }
    if (!pointed && this.walkHover) {
      specs.push({ kind: "cellFrame", ...this.walkHover, color: WALK_HOVER_COLOR });
    }
    if (listed && !sameRef(listed.ref, target)) {
      specs.push(outline(listed.ref, interactionColor(listed)));
    }
    return specs;
  }

  /** The windup shows the whole shape and leaves walls out: the burst on landing shows what it reached. */
  private areaWindupsFor(snap: GameSnapshot): OverlaySpec[] {
    const out: OverlaySpec[] = [];
    for (const caster of snap.actors) {
      const area = caster.casting?.area;
      if (!area) continue;
      const centredOn =
        area.on === "caster" ? caster : snap.actors.find((a) => a.id === caster.casting?.targetId);
      if (!centredOn) continue;
      const centre = reachPointAt(snap.map, this.tilesById, centredOn);
      const cells = areaFloorCells(snap.map, this.tilesById, centre, area);
      out.push({ kind: "areaCells", cells, color: AREA_WINDUP_COLOR });
    }
    return out;
  }

  private isVisibleCell(
    snap: GameSnapshot,
    at: { x: number; y: number; z: number },
    cut: RoofCut | undefined,
  ): boolean {
    return isCellVisible(snap.map, this.tilesById, at, snap.self.z, cut);
  }

  private isVisibleBody(
    snap: GameSnapshot,
    actor: ActorSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): boolean {
    if (!this.isVisibleCell(snap, actor, cut)) return false;
    return this.isWithinView(snap.map, actor, camera);
  }

  /**
   * The body you have targeted keeps its outline wherever it walks, so its name,
   * bar and lines are shown through a pillar, a roof or the dark as well:
   * hiding them made a body in reach look out of reach.
   */
  private isTargeted(snap: GameSnapshot, id: string): boolean {
    return snap.targetId !== null && id === snap.targetId;
  }

  private showsBody(
    snap: GameSnapshot,
    actor: ActorSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): boolean {
    if (this.isTargeted(snap, actor.id)) return this.isWithinView(snap.map, actor, camera);
    return this.isVisibleBody(snap, actor, camera, cut) && !this.isOutOfSight(snap, actor);
  }

  private showsLineEnd(
    snap: GameSnapshot,
    actor: ActorSnapshot,
    cut: RoofCut | undefined,
  ): boolean {
    return this.isTargeted(snap, actor.id) || this.isVisibleCell(snap, actor, cut);
  }

  /**
   * A hidden body is still in the session's map, where the rules need it, so it is
   * cut from a copy that only the world renderer sees. The copy is kept until the
   * map or the body moves, because a new map every frame re-diffs every level.
   */
  private withoutHiddenBodies(snap: GameSnapshot): GameSnapshot {
    const hidden = snap.actors.filter((actor) => actor.hidden);
    if (hidden.length === 0) {
      this.unseenFrom = null;
      return snap;
    }
    const at = hidden.map((a) => `${a.x},${a.y},${a.z},${a.stackIndex}`).join("|");
    const kept = this.unseenFrom;
    const map =
      kept && kept.map === snap.map && kept.at === at
        ? kept.drawn
        : hidden.reduce((drawn, a) => removeTileAt(drawn, a.x, a.y, a.z, a.stackIndex), snap.map);
    this.unseenFrom = { map: snap.map, at, drawn: map };
    return { ...snap, map, actors: snap.actors.filter((actor) => !actor.hidden) };
  }

  private withClaimedLooks(snap: GameSnapshot): GameSnapshot {
    const kept = this.claimedFrom;
    if (
      kept &&
      kept.map === snap.map &&
      kept.tilesById === this.tilesById &&
      kept.tags === snap.tags
    ) {
      return { ...snap, map: kept.drawn };
    }
    const drawn = withClaimedRewards(snap.map, this.tilesById, snap.tags);
    this.claimedFrom = { map: snap.map, tilesById: this.tilesById, tags: snap.tags, drawn };
    return drawn === snap.map ? snap : { ...snap, map: drawn };
  }

  private isOutOfSight(snap: GameSnapshot, actor: ActorSnapshot): boolean {
    if (actor.id === snap.self.id) return false;
    return (
      this.world.isCellPitchBlack(actor.x, actor.y, actor.z) ||
      this.world.fogHides(actor.x, actor.y, actor.z)
    );
  }

  private targetOutline(snap: GameSnapshot): ObjectRef | null {
    if (snap.targetId === null) return null;
    const actor = snap.actors.find((a) => a.id === snap.targetId);
    if (!actor) return null;
    return {
      x: actor.x,
      y: actor.y,
      z: actor.z,
      stackIndex: actor.stackIndex,
    };
  }

  private lookTarget(
    snap: GameSnapshot,
  ): { ref: ObjectRef; placed: PlacedTile; def: TileDef } | null {
    if (!this.lookedAt) return null;
    const stack = getStack(snap.map, this.lookedAt.x, this.lookedAt.y, this.lookedAt.z);
    const placed = stack[this.lookedAt.stackIndex];
    const def = placed && this.tilesById[placed.tileId];
    if (!placed || !def) {
      this.lookedAt = null;
      return null;
    }
    return { ref: this.lookedAt, placed, def };
  }

  private repickPointer(snap: GameSnapshot, camera: ViewCamera) {
    if (this.lookMode || !this.lastPointer) return;
    const key = `${camera.x},${camera.y}`;
    if (key === this.pointerPickKey && snap.map === this.pointerPickMap) return;
    this.pointerPickKey = key;
    this.pointerPickMap = snap.map;
    this.pointAt(this.lastPointer, snap);
  }

  private pickRefAt(point: { x: number; y: number }, snap: GameSnapshot): ObjectRef | null {
    for (const reach of REACHES) {
      const body = this.bodyAt(point, snap, reach);
      if (body && topInteractionAt(this.interactionsSent, body)) return body;
      if (body && this.afarAt(body).length > 0) return body;
      const found = this.pickAt(point, snap, reach);
      if (found) return found;
    }
    return null;
  }

  /**
   * What the pointed thing offers in reach, merged with what it would offer
   * from beside it. The merged list is ranked as one, so a far verb can take
   * the left button from a near one, as Talk does from Attack.
   */
  private pointerOptions(): InteractionOption[] {
    const ref = this.pointerRef;
    if (!ref) return [];
    const near = rankedInteractionsAt(this.interactionsSent, ref);
    const afar = this.afarAt(ref).filter((option) => !this.listOption(option.id));
    if (afar.length === 0) return near;
    return rankedInteractionsAt([...near, ...afar], ref);
  }

  private pointerOption(): InteractionOption | null {
    return this.pointerOptions()[0] ?? null;
  }

  private afarAt(ref: ObjectRef): InteractionOption[] {
    if (this.afarSent !== this.interactionsSent) {
      this.afarSent = this.interactionsSent;
      this.afarByRef.clear();
    }
    const key = `${ref.x},${ref.y},${ref.z},${ref.stackIndex}`;
    const cached = this.afarByRef.get(key);
    if (cached) return cached;
    const options = this.optionsFromAfar(ref);
    this.afarByRef.set(key, options);
    return options;
  }

  /**
   * Asks what `ref` offers from the nearest cell a route reaches that offers
   * anything, so talking reach, a ladder you stand on and a counter between
   * you and a shopkeeper are the rules the walk will meet on arrival. That
   * cell can be a corner, where a push or a switch is not offered, so the cell
   * a walk beside `ref` ends on is asked as well.
   */
  private optionsFromAfar(ref: ObjectRef): InteractionOption[] {
    const snap = this.session.getSnapshot();
    if (!this.offersFromAfar(snap, ref)) return [];
    const view = this.walkView(snap, this.cameraFor(snap));
    if (!view) return [];
    const nearest = approachStand(
      view,
      ref,
      this.reaching(ref, (options) => options.length > 0),
    );
    if (!nearest) return [];
    const beside = approachStand(view, ref, "beside");
    const found = this.optionsStandingAt(snap, nearest, ref);
    if (beside && !sameCell(beside, nearest)) {
      const seen = new Set(found.map((option) => option.id));
      for (const option of this.optionsStandingAt(snap, beside, ref)) {
        if (!seen.has(option.id)) found.push(option);
      }
    }
    return rankedInteractionsAt(found, ref);
  }

  /** Reads the board afresh on each call, since a walk asks it at every leg. */
  private reaching(
    ref: ObjectRef,
    offers: (options: readonly InteractionOption[]) => boolean,
  ): Reaching {
    return {
      within: APPROACH_WITHIN_CELLS,
      accepts: (cell) => {
        const snap = this.session.getSnapshot();
        return offers(rankedInteractionsAt(this.optionsStandingAt(snap, cell, ref), ref));
      },
    };
  }

  private optionsStandingAt(snap: GameSnapshot, cell: Coord, ref: ObjectRef): InteractionOption[] {
    const standsStill = sameCell(cell, snap.self);
    const stackIndex = standsStill
      ? snap.self.stackIndex
      : getStack(snap.map, cell.x, cell.y, cell.z).length;
    const self = { ...snap.self, x: cell.x, y: cell.y, z: cell.z, stackIndex };
    return refOptionsFrom(
      snap.map,
      this.tilesById,
      self,
      this.interactionsActors,
      ref,
      this.refContext(snap),
    );
  }

  private refContext(snap: GameSnapshot): RefContext {
    return {
      equipment: snap.equipment,
      openedRef: this.openedRef,
      tags: snap.tags,
      extracting: snap.extracting,
      conversation: snap.conversation,
      craftingRef: this.craftingRef,
      statusDefs: this.statusDefs,
      spawnAt: snap.spawnAt,
    };
  }

  /** A body only offers Talk from afar: Attack, Target and Follow already reach it. */
  private offersFromAfar(snap: GameSnapshot, ref: ObjectRef): boolean {
    const placed = getStack(snap.map, ref.x, ref.y, ref.z)[ref.stackIndex];
    const def = placed && this.tilesById[placed.tileId];
    if (!def) return false;
    if (placed.owner && !resolveDialog(def)) return false;
    if (!isCellVisible(snap.map, this.tilesById, ref, snap.self.z, this.roofCutFor(snap))) {
      return false;
    }
    return (
      !this.world.isCellPitchBlack(ref.x, ref.y, ref.z) && !this.world.fogHides(ref.x, ref.y, ref.z)
    );
  }

  private enforceTargetVisibility(snap: GameSnapshot, camera: ViewCamera) {
    if (snap.targetId === null) return;
    const actor = snap.actors.find((a) => a.id === snap.targetId);
    if (!actor) {
      this.session.setTarget(null);
      return;
    }
    if (!this.isWithinView(snap.map, actor, camera)) this.session.setTarget(null);
  }

  private isWithinView(map: MapFile, actor: ActorSnapshot, camera: ViewCamera): boolean {
    const visual = this.actorVisualWorld(map, actor);
    const at = worldToScreen(GAME_PROJECTION, visual.x, visual.y);
    const square = this.playSquareFor(camera);
    return (
      at.x >= square.x &&
      at.y >= square.y &&
      at.x <= square.x + VIEW_PX &&
      at.y <= square.y + VIEW_PX
    );
  }

  private repickLook(snap: GameSnapshot, camera: ViewCamera) {
    if (!this.lookMode || !this.lastPointer) return;
    const key = `${camera.x},${camera.y}`;
    if (key === this.lookPickKey && snap.map === this.lookPickMap) return;
    this.lookPickKey = key;
    this.lookPickMap = snap.map;
    this.lookedAt = this.lookAt(this.lastPointer, snap);
  }

  setDebugView(on: boolean) {
    const zoomOut = on ? DEBUG_ZOOM_OUT : null;
    if (zoomOut === this.debugZoomOut) return;
    this.debugZoomOut = zoomOut;
    this.world.setDebugView(on);
    if (on) {
      this.debugPanel ??= new DebugPanel(this.canvas);
    } else {
      this.debugPanel?.dispose();
      this.debugPanel = null;
    }
  }

  private spanPx(): number {
    return this.debugZoomOut === null ? VIEW_PX : debugSpanPx(this.debugZoomOut);
  }

  private stepDebugZoom(by: number) {
    if (this.debugZoomOut === null) return;
    const next = clampZoomOut(this.debugZoomOut + by);
    if (next === this.debugZoomOut) return;
    this.debugZoomOut = next;
  }

  setLightingEnabled(enabled: boolean) {
    if (enabled === this.lightingEnabled) return;
    this.lightingEnabled = enabled;
    this.world.setLightingEnabled(enabled);
  }

  private labelsFor(
    snap: GameSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): WorldLabel[] {
    const labels: WorldLabel[] = [];
    this.pushNameLabels(snap, labels, camera, cut);
    this.pushSpeechLabels(snap, labels, camera, cut);
    this.pushNoiseLabels(snap, labels);
    this.forgetStaleAnchors(snap);
    const nearby = inscribedNearby(snap.map, this.tilesById, snap.self);
    const pointed = this.pushPointerLabel(snap, labels, nearby);
    this.pushNearbyInscriptionLabels(snap, nearby, labels, pointed);
    return labels;
  }

  private pushNearbyInscriptionLabels(
    snap: GameSnapshot,
    nearby: NearbyInscription[],
    into: WorldLabel[],
    pointed: ObjectRef | null,
  ) {
    for (const near of nearby) {
      if (this.lookMode && sameRef(near.ref, this.lookedAt)) continue;
      if (sameRef(near.ref, pointed)) continue;

      const { x, y, z, stackIndex } = near.ref;
      const ground = this.cellWorldCenter(x, y, z, snap.map, stackIndex);
      const head = elevationScreenOffset(near.height);

      into.push({
        id: `described:${x},${y},${z},${stackIndex}`,
        kind: "look",
        x: ground.x + head.x,
        y: ground.y + head.y,
        lines: [{ id: "description", text: near.text }],
      });
    }
  }

  /**
   * Returns the ref whose nearby inscription this label already carries, so
   * that inscription is not drawn a second time at the tile's head, where it
   * would cover the name tag.
   */
  private pushPointerLabel(
    snap: GameSnapshot,
    into: WorldLabel[],
    nearby: NearbyInscription[],
  ): ObjectRef | null {
    const said = this.lookMode ? this.lookLines(snap) : this.pointerLines(snap);
    if (!said) return null;

    const { ref, height, color, nameTag, nameColor } = said;
    const inscribed =
      nameTag === undefined ? undefined : nearby.find((near) => sameRef(near.ref, ref));
    const lines = inscribed
      ? [{ id: "inscription", text: inscribed.text }, ...said.lines]
      : said.lines;
    const body = this.lookMode ? undefined : snap.actors.find((a) => a.id === said.actorId);
    const ground = body
      ? this.actorVisualWorld(snap.map, body)
      : this.cellWorldCenter(ref.x, ref.y, ref.z, snap.map, ref.stackIndex);
    const head = elevationScreenOffset(height);
    const top = { x: ground.x + head.x, y: ground.y + head.y };
    /**
     * Where a name tag sits on a thing this tall; the pointer label clears it
     * from there, so a short thing's actions stay above its name rather than
     * under it.
     */
    const nameAt = raisedOnScreen(GAME_PROJECTION, top, labelHeadroomPx(height));
    const at = this.lookMode ? top : nameAt;

    into.push({
      id: "look",
      kind: "look",
      x: at.x,
      y: at.y,
      lines,
      ...(color ? { color } : {}),
      ...this.pointerNameId(nameTag, body),
    });
    if (nameTag === undefined) return null;
    into.push({
      id: POINTER_NAME_ID,
      kind: "name",
      x: nameAt.x,
      y: nameAt.y,
      lines: [{ id: "name", text: nameTag }],
      reserveBar: true,
      ...(nameColor ? { color: nameColor } : {}),
    });
    return inscribed ? ref : null;
  }

  private pointerNameId(
    nameTag: string | undefined,
    body: ActorSnapshot | undefined,
  ): { above: string } | null {
    if (this.lookMode) return null;
    if (nameTag !== undefined) return { above: POINTER_NAME_ID };
    if (body && body.hp !== null) return { above: nameLabelId(body.id) };
    return null;
  }

  private lookLines(snap: GameSnapshot): PointerLabel | null {
    const target = this.lookTarget(snap);
    if (!target) return null;
    const { ref, placed, def } = target;
    const tally = pileTally(placed);
    const name = conjuredName(
      engravedName(def.name, placed.engraved),
      placed,
      bodyNameIn(snap.actors, this.tilesById),
    );
    const lines = [{ id: "name", text: tally ? `${name} ${tally}` : name }];
    if (placed.inscription) {
      lines.push({ id: "inscription", text: placed.inscription });
    }
    if (placed.description) {
      lines.push({ id: "description", text: placed.description });
    }
    for (const [index, text] of weaponDemandFor(def, snap.masteryXp).entries()) {
      lines.push({ id: `demand-${index}`, text });
    }
    return { ref, height: def.height, lines };
  }

  private pointerLines(snap: GameSnapshot): PointerLabel | null {
    const option = this.pointerOption();
    if (!option) return null;
    if (option.actorId !== null && option.actorId === snap.targetId) return null;
    const def = this.tilesById[option.tileId];
    const height = def?.height ?? 0;
    if (!this.pointerIsMouse) {
      return {
        ref: option.ref,
        actorId: option.actorId,
        height,
        lines: [{ id: "action", text: touchHintText(option) }],
        color: hintInk(option),
      };
    }
    const second = this.pointerOptions()[1] ?? null;
    return {
      ref: option.ref,
      actorId: option.actorId,
      height,
      lines: [buttonLine(option, second)],
      ...(option.health === null
        ? { nameTag: option.name, nameColor: interactionInk(option) }
        : {}),
    };
  }

  private pushNameLabels(
    snap: GameSnapshot,
    into: WorldLabel[],
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ) {
    for (const actor of snap.actors) {
      if (actor.hidden || actor.hp === null || actor.maxHp === null) continue;
      if (!this.showsBody(snap, actor, camera, cut)) continue;

      const visual = this.actorVisualWorld(snap.map, actor);
      const height = this.bodyOwnHeight(snap.map, actor, actor.stackIndex);
      const head = elevationScreenOffset(height);
      const name = fightingName(bodyNameFor(actor, this.tilesById), actor.pvp);
      const fraction = healthFraction(actor.hp, actor.maxHp);
      into.push({
        id: nameLabelId(actor.id),
        kind: "name",
        ...raisedOnScreen(
          GAME_PROJECTION,
          { x: visual.x + head.x, y: visual.y + head.y },
          labelHeadroomPx(height),
        ),
        lines: [
          {
            id: actor.id,
            text: name,
            ...(actor.rating === null ? {} : { rating: actor.rating }),
          },
        ],
        order: drawOrder(
          actor.x,
          actor.y,
          standingFootAbs(snap.map, this.tilesById, actor, actor.stackIndex),
          actor.stackIndex,
        ),
        color: healthBarColor(fraction),
        bar: { fraction },
        progress: actor.casting
          ? { fraction: progressFraction(actor.casting) }
          : actor.extracting
            ? { fraction: progressFraction(actor.extracting) }
            : undefined,
      });
    }
  }

  /**
   * One bubble per speaker, its lines oldest first. It hangs over the body
   * wherever it walks while the body is drawn, and over the cell the line was
   * said in otherwise, so a speaker out of sight leaves the bubble where it was.
   */
  private pushSpeechLabels(
    snap: GameSnapshot,
    into: WorldLabel[],
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ) {
    if (snap.chats.length === 0) return;

    const bySpeaker = new Map<string, WorldLabel>();
    for (const chat of snap.chats) {
      const line = { id: chat.id, text: chat.text, typedMs: chat.elapsedMs };
      const bubble = bySpeaker.get(chat.actorId);
      if (bubble) {
        bubble.lines.push(line);
        continue;
      }
      const at = this.speakerAnchor(snap, chat, camera, cut);
      bySpeaker.set(chat.actorId, {
        id: `speech:${chat.actorId}`,
        kind: "speech",
        x: at.x,
        y: at.y,
        lines: [line],
      });
    }

    for (const bubble of bySpeaker.values()) {
      const newestMs = Math.min(
        ...bubble.lines.map((line) => ("typedMs" in line ? (line.typedMs ?? 0) : 0)),
      );
      const closingMs = bubbleClosingMs(newestMs);
      into.push(closingMs === undefined ? bubble : { ...bubble, closingMs });
    }
  }

  private speakerAnchor(
    snap: GameSnapshot,
    chat: HangingChat,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): { x: number; y: number } {
    const body = snap.actors.find((actor) => actor.id === chat.actorId);
    if (!body || body.hidden || !this.showsBody(snap, body, camera, cut)) {
      return this.speechAnchor(chat, snap.map);
    }
    const visual = this.actorVisualWorld(snap.map, body);
    const head = elevationScreenOffset(this.bodyOwnHeight(snap.map, body, body.stackIndex));
    return { x: visual.x + head.x, y: visual.y + head.y };
  }

  /** One label per noise, so a second sound in the same cell does not restart the first one's motion. */
  private pushNoiseLabels(snap: GameSnapshot, into: WorldLabel[]) {
    for (const noise of snap.noises) {
      const at = this.speechAnchor(noise, snap.map);
      into.push({
        id: `noise:${noise.id}`,
        kind: "noise",
        x: at.x,
        y: at.y,
        lines: [
          {
            id: noise.id,
            text: noise.text,
            noise: { style: noiseStyleOf(noise), elapsedMs: noise.elapsedMs },
          },
        ],
      });
    }
  }

  private speechAnchor(
    chat: { id: string; x: number; y: number; z: number; stackIndex: number },
    map: MapFile,
  ): { x: number; y: number } {
    const held = this.speechAnchors.get(chat.id);
    if (held) return held;

    const ground = this.cellWorldCenter(chat.x, chat.y, chat.z, map, chat.stackIndex);
    const head = elevationScreenOffset(this.tilesById[PLAYER_TILE_ID]?.height ?? 0);
    const at = { x: ground.x + head.x, y: ground.y + head.y };
    this.speechAnchors.set(chat.id, at);
    return at;
  }

  private forgetStaleAnchors(snap: GameSnapshot) {
    if (this.speechAnchors.size === 0) return;
    const live = new Set<string>();
    for (const chat of snap.chats) live.add(chat.id);
    for (const noise of snap.noises) live.add(noise.id);
    for (const id of this.speechAnchors.keys()) {
      if (!live.has(id)) this.speechAnchors.delete(id);
    }
  }

  private applyCursor() {
    if (this.lookMode) {
      this.setCursor(this.lookedAt ? "help" : "");
      this.walkBadge?.place(null);
      return;
    }
    const pointed = this.pointerOption() !== null;
    this.setCursor(pointed ? "pointer" : "");
    this.placeWalkBadge(pointed || !this.walkHover ? null : this.lastPointer);
  }

  /** Made on first use, so a touch screen, which never hovers, never gets one. */
  private placeWalkBadge(point: { x: number; y: number } | null) {
    if (point && !this.walkBadge) this.walkBadge = new WalkBadge(this.canvas);
    this.walkBadge?.place(point);
  }

  private setCursor(cursor: string) {
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  }

  private cutCache: {
    map: MapFile;
    anchor: ViewAnchor;
    cut: RoofCut | undefined;
    probe: readonly unknown[];
  } | null = null;

  private roofCutFor(snap: GameSnapshot): RoofCut | undefined {
    const anchor = viewAnchorFor(snap.self);
    const cached = this.cutCache;
    const sameAnchor =
      cached !== null &&
      cached.anchor.x === anchor.x &&
      cached.anchor.y === anchor.y &&
      cached.anchor.z === anchor.z;
    if (sameAnchor && cached.map === snap.map) return cached.cut;

    const probe = cutProbeChunks(snap.map, anchor);
    if (sameAnchor && sameProbeChunks(cached.probe, probe)) {
      this.cutCache = { ...cached, map: snap.map };
      return cached.cut;
    }

    const cut = roofCutFor(snap.map, this.tilesById, anchor);
    this.cutCache = { map: snap.map, anchor, cut, probe };
    return cut;
  }

  private cameraFor(snap: GameSnapshot): ViewCamera {
    const visual = this.actorVisualWorld(snap.map, snap.self);
    const at = worldToScreen(GAME_PROJECTION, visual.x, visual.y);
    const half = this.spanPx() / 2;
    return {
      x: wholePixel(at.x) - half,
      y: wholePixel(at.y) - half,
      projection: GAME_PROJECTION,
    };
  }

  private shakenCamera(snap: GameSnapshot, camera: ViewCamera, nowMs: number): ViewCamera {
    if (!this.shakeEnabled) return camera;

    for (const hit of snap.damage) {
      if (hit.outcome !== "hit" || hit.targetId !== snap.self.id) continue;
      if (this.shakenBy.has(hit.id)) continue;
      this.shakenBy.add(hit.id);
      if (hit.elapsedMs < SHAKE_DURATION_MS) {
        this.shake.hit(shakeAmplitude(hit.amount, snap.self.maxHp), nowMs);
      }
    }
    if (this.shakenBy.size > 0) {
      const live = new Set(snap.damage.map((hit) => hit.id));
      for (const id of this.shakenBy) if (!live.has(id)) this.shakenBy.delete(id);
    }

    const offset = this.shake.offset(nowMs);
    if (offset.x === 0 && offset.y === 0) return camera;
    return { ...camera, x: camera.x + offset.x, y: camera.y + offset.y };
  }

  private playSquareFor(camera: ViewCamera): {
    x: number;
    y: number;
  } {
    if (this.debugZoomOut === null) return camera;
    return playSquareOrigin(camera, this.debugZoomOut);
  }

  private pushView(nowMs: number, dtMs: number) {
    const snap = this.session.getSnapshot();
    const fit = currentFit(this.canvas, this.spanPx());
    this.world.setBufferSize(fit.bufferPx);
    const zoom = fit.renderScale;
    const camera = this.cameraFor(snap);
    const drawn = this.shakenCamera(snap, camera, nowMs);
    this.repickLook(snap, camera);
    this.enforceTargetVisibility(snap, camera);

    const cut = this.roofCutFor(snap);

    this.pushInteractionOptions(snap, camera, cut, nowMs);
    this.repickPointer(snap, camera);

    const seen = this.withClaimedLooks(this.withoutHiddenBodies(snap));
    const worn = this.wornLooks.apply(seen.map, seen.actors, this.tilesById);
    const motions = this.tileMotionsFor(seen);
    const vfx = this.statusVfxFor(seen, dtMs);
    const transitions = this.session.takeTransitions();

    this.world.setView({
      map: worn.map,
      tilesById: worn.tilesById,
      camera: drawn,
      zoom,
      minutesOfDay: this.minutesOfDay,
      weather: this.weather,
      weatherAreas: this.weatherAreas,
      viewerCell: { x: snap.self.x, y: snap.self.y },
      viewerPx: this.actorVisualWorld(snap.map, snap.self),
      tileMotions: motions.length > 0 ? motions : undefined,
      projectiles:
        snap.projectiles.length > 0
          ? projectileViews(snap.projectiles, this.tilesById, this.aimAt(snap))
          : undefined,
      spriteStates: spriteStatesFor(seen.actors),
      emitterOverrides: this.withFlightLights(snap, this.emitterOverridesFor(seen)),
      spriteTints: this.withHitFlash(snap, seen.actors, vfx.tints),
      wading: wadingFor(worn.map, seen.actors, worn.tilesById),
      flightShadows: this.flightShadowsFor(worn.map, seen.actors, worn.tilesById),
      particleEmitters: this.withFlightEffects(snap, vfx.emitters),
      roofCut: cut,
      viewerZ: snap.self.z,
      shownThrough: isBodyBehindSomething(worn.map, worn.tilesById, viewAnchorFor(snap.self), cut)
        ? snap.self
        : undefined,
      transitions: transitions.length > 0 ? transitions : undefined,
      playSquare:
        this.debugZoomOut === null ? undefined : { ...this.playSquareFor(camera), sizePx: VIEW_PX },
    });

    this.world.setOverlays(this.overlaysFor(snap));
    this.pushEquipment(snap);
    this.pushConversation(snap);
    this.pushTalkAnchor(snap, camera, drawn, cut, fit.cssScale);
    this.pushMasteries(snap);
    this.pushSpells(snap, nowMs);
    this.pushBeltOpen();
    this.stepWalkTo(snap, camera);
    this.stepApproach(snap, nowMs);
    this.stepCastApproach(snap);
    this.pushNotices(nowMs);
    this.pushVitals(snap);
    this.pushOpenedContainer(snap);
    this.pushCrafting(snap);
    this.labelLayer?.set(this.labelsFor(snap, camera, cut), drawn, fit.cssScale);
    this.damageLayer?.set(this.damageFor(snap, cut), drawn, fit.cssScale);
    this.castLineLayer?.set(this.castLinesFor(snap, cut), drawn, fit.cssScale, nowMs);
    this.applyCursor();
    this.debugPanel?.update(nowMs, this.debugZoomOut ?? 1, this.world.debugReading());
  }

  private pushInteractionOptions(
    snap: GameSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
    nowMs: number,
  ) {
    if (!this.onInteractions) return;
    const near = this.refreshNearOptions(snap, camera, cut);
    const far = this.refreshFarOptions(snap, camera, nowMs, near !== "unchanged");
    const looks = this.subjectLooks(snap);
    const looksKey = [...looks.values()].map((def) => def.id).join("|");
    if (near === "unchanged" && !far && looksKey === this.interactionsLooks) return;
    this.interactionsLooks = looksKey;

    const nearIds = new Set(this.interactionsSent.map((option) => option.id));
    const options = [
      ...this.interactionsSent,
      ...this.farSent.filter((option) => !nearIds.has(option.id)),
    ].map((option) => withDrawnTile(option, looks));
    const key = options
      .map(
        (o) =>
          `${o.id}/${o.label}/${o.active}/${o.far}/${o.health?.hp ?? ""}/${o.blocked?.kind ?? ""}/${o.drawnTile?.id ?? ""}`,
      )
      .join("|");
    if (key === this.interactionsKey && near !== "waitChanged") return;
    this.interactionsKey = key;
    this.onInteractions(options);
  }

  /**
   * What each listed body is drawn as, read every frame because another body
   * changing its armour does not refresh the options themselves.
   */
  private subjectLooks(snap: GameSnapshot): Map<string, TileDef> {
    const looks = new Map<string, TileDef>();
    const subjects = new Set<string>();
    for (const option of this.interactionsSent) if (option.actorId) subjects.add(option.actorId);
    for (const option of this.farSent) if (option.actorId) subjects.add(option.actorId);
    if (subjects.size === 0) return looks;
    for (const actor of snap.actors) {
      if (!subjects.has(actor.id)) continue;
      const def = this.wornLooks.drawnTile(actor, this.tilesById);
      if (def) looks.set(actor.id, def);
    }
    return looks;
  }

  private refreshNearOptions(
    snap: GameSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): "unchanged" | "changed" | "waitChanged" {
    const box = this.openedRef;
    const opened = box ? `${box.x},${box.y},${box.z},${box.stackIndex}` : "";
    const talking = snap.conversation?.npcId ?? "";
    const following = this.walkTo?.followingId ?? "";
    const craftingAt = this.craftingRef;
    const crafting = craftingAt
      ? `${craftingAt.x},${craftingAt.y},${craftingAt.z},${craftingAt.stackIndex}`
      : "";
    const unlisted = this.unlistedInDarkness(snap);
    const dark = unlisted.map((a) => a.id).join(" ");
    const at = `${snap.self.x},${snap.self.y},${snap.self.z},${snap.targetId},${opened},${snap.attacking},${talking},${following},${crafting},${dark},${snap.self.rating}`;
    const health = healthSignature(snap.actors);
    if (
      snap.map === this.interactionsMap &&
      at === this.interactionsAt &&
      health === this.interactionsHealth &&
      snap.equipment === this.interactionsEquipment &&
      snap.tags === this.interactionsTags &&
      snap.spawnAt === this.interactionsSpawnAt &&
      snap.extracting === this.interactionsExtracting &&
      snap.nextBlow === this.interactionsNextBlow
    ) {
      return "unchanged";
    }
    const waitChanged = snap.nextBlow !== this.interactionsNextBlow;
    this.interactionsNextBlow = snap.nextBlow;
    this.interactionsEquipment = snap.equipment;
    this.interactionsTags = snap.tags;
    this.interactionsSpawnAt = snap.spawnAt;
    this.interactionsExtracting = snap.extracting;
    this.interactionsMap = snap.map;
    this.interactionsAt = at;
    this.interactionsHealth = health;

    const actors = this.targetableActors(snap, camera, cut);
    this.interactionsActors = actors;
    const options = this.optionsFrom(snap, snap.self, actors).filter(
      (option) => !unlisted.some((a) => sameRef(option.ref, a)),
    );
    this.interactionsSent = options;
    return waitChanged ? "waitChanged" : "changed";
  }

  /**
   * A step always rescans, since what is a short walk away is exactly what a
   * step changes. Anything else is held to `FAR_REFRESH_MS`: the map is a new
   * object on any commit anywhere, so in a busy world it changes every frame.
   */
  private refreshFarOptions(
    snap: GameSnapshot,
    camera: ViewCamera,
    nowMs: number,
    nearChanged: boolean,
  ): boolean {
    this.farDirty ||= nearChanged;
    const view = this.walkView(snap, camera);
    const from = view ? `${cellText(view.at)}>${view.stepping ? cellText(view.stepping) : ""}` : "";
    const moved = from !== this.farFrom;
    if (!moved && !(this.farDirty && nowMs - this.farAtMs >= FAR_REFRESH_MS)) return false;
    this.farFrom = from;
    this.farAtMs = nowMs;
    this.farDirty = false;
    this.farSent = view
      ? listFarOptions({
          map: snap.map,
          tilesById: this.tilesById,
          statusDefs: this.statusDefs,
          self: snap.self,
          from: view.stepping ?? view.at,
          def: view.def,
          actors: this.interactionsActors,
          context: this.refContext(snap),
          near: this.interactionsSent,
          shown: (ref) => this.offersFromAfar(snap, ref),
        })
      : [];
    return true;
  }

  private optionsFrom(
    snap: GameSnapshot,
    self: ActorSnapshot,
    actors: readonly ActorSnapshot[],
  ): InteractionOption[] {
    return listInteractionOptions(
      snap.map,
      this.tilesById,
      self,
      actors,
      snap.targetId,
      snap.equipment,
      this.openedRef,
      snap.tags,
      snap.attacking,
      snap.extracting,
      snap.conversation,
      this.walkTo?.followingId ?? null,
      this.interactionsSent,
      snap.nextBlow,
      this.craftingRef,
      this.statusDefs,
      snap.spawnAt,
    );
  }

  private targetableActors(
    snap: GameSnapshot,
    camera: ViewCamera,
    cut: RoofCut | undefined,
  ): ActorSnapshot[] {
    const following = this.walkTo?.followingId;
    return snap.actors.filter(
      (actor) =>
        actor.id === snap.targetId ||
        actor.id === following ||
        (this.isVisibleBody(snap, actor, camera, cut) && !this.isOutOfSight(snap, actor)),
    );
  }

  private unlistedInDarkness(snap: GameSnapshot): ActorSnapshot[] {
    const following = this.walkTo?.followingId;
    return snap.actors.filter(
      (actor) =>
        actor.id !== snap.targetId && actor.id !== following && this.isOutOfSight(snap, actor),
    );
  }

  private damageFor(snap: GameSnapshot, cut: RoofCut | undefined): DamageNumberView[] {
    if (snap.damage.length === 0) return [];

    const out: DamageNumberView[] = [];
    for (const hit of snap.damage) {
      if (!this.isTargeted(snap, hit.targetId) && !this.isVisibleCell(snap, hit, cut)) continue;

      const at = this.damageAnchor(hit, snap.map);
      out.push({
        id: hit.id,
        x: at.x,
        y: at.y,
        outcome: hit.outcome,
        amount: hit.amount,
        own: hit.targetId === snap.self.id,
        elapsedMs: hit.elapsedMs,
      });
    }
    this.forgetStaleDamageAnchors(snap);
    return out;
  }

  private castLinesFor(snap: GameSnapshot, cut: RoofCut | undefined): CastLineView[] {
    const out: CastLineView[] = [];
    for (const actor of snap.actors) {
      const cast = this.lineFrom(snap, cut, actor, actor.casting?.targetId, `cast:${actor.id}`);
      if (cast) {
        out.push(cast);
        continue;
      }
      if (actor.id === snap.self.id) continue;
      const aim = this.lineFrom(snap, cut, actor, actor.aiming, `aim:${actor.id}`);
      if (aim) out.push({ ...aim, attack: !aim.atYou });
    }
    const attack = this.attackLineFor(snap, cut);
    if (attack) out.push(attack);
    return out;
  }

  private lineFrom(
    snap: GameSnapshot,
    cut: RoofCut | undefined,
    from: ActorSnapshot,
    targetId: string | null | undefined,
    id: string,
  ): CastLineView | null {
    if (!targetId || targetId === from.id) return null;
    const target = snap.actors.find((a) => a.id === targetId);
    if (!target) return null;
    if (!this.showsLineEnd(snap, from, cut) || !this.showsLineEnd(snap, target, cut)) return null;
    return this.lineBetween(snap.map, id, from, target, target.id === snap.self.id);
  }

  private lineBetween(
    map: MapFile,
    id: string,
    from: ActorSnapshot,
    to: ActorSnapshot,
    atYou: boolean,
  ): CastLineView {
    return {
      id,
      from: this.bodyMiddle(map, from),
      to: this.bodyMiddle(map, to),
      shadowAt: shotShadow(map, this.tilesById, this.shotEnd(map, from), this.shotEnd(map, to)),
      atYou,
    };
  }

  private attackLineFor(snap: GameSnapshot, cut: RoofCut | undefined): CastLineView | null {
    const self = snap.self;
    if (!snap.attacking || !snap.nextBlow || !snap.targetId || snap.targetId === self.id) {
      return null;
    }
    if (self.casting?.targetId) return null;
    const target = snap.actors.find((a) => a.id === snap.targetId);
    if (!target) return null;
    const masteries = masteriesFromXp(snap.masteryXp);
    if (!rangedWeaponReaches(snap.map, this.tilesById, snap.equipment, masteries, self, target)) {
      return null;
    }
    if (!this.isVisibleCell(snap, self, cut) || !this.showsLineEnd(snap, target, cut)) {
      return null;
    }
    return {
      ...this.lineBetween(snap.map, `attack:${self.id}`, self, target, false),
      attack: true,
    };
  }

  private flightShadowsFor(
    map: MapFile,
    actors: readonly ActorSnapshot[],
    tilesById: Record<string, TileDef>,
  ): FlightShadow[] {
    const shadows: FlightShadow[] = [];
    for (const actor of actors) {
      const placed = {
        tileId: actor.tileId,
        feet: this.actorVisualWorld(map, actor),
        footAbs: this.visualFootAbs(map, actor),
      };
      const shadow = flightShadowFor(map, tilesById, placed);
      if (shadow) shadows.push(shadow);
    }
    return shadows;
  }

  /** The height of the feet `actorVisualWorld` draws, mid-step included. */
  private visualFootAbs(map: MapFile, actor: ActorSnapshot): number {
    if (actor.fall) return fallFootAbs(actor);
    if (!actor.walk) return this.standingFootAbs(map, actor, actor.stackIndex);
    const { from, to } = actor.walk;
    const a = this.standingFootAbs(map, from, actor.stackIndex);
    const b = this.surfaceFootAbs(map, to.x, to.y, to.z);
    return a + (b - a) * actor.walkProgress;
  }

  private shotEnd(map: MapFile, actor: ActorSnapshot): ShotEnd {
    const footAbs = this.standingFootAbs(map, actor, actor.stackIndex);
    return {
      ground: this.actorVisualWorld(map, actor),
      footAbs,
      shotAbs: footAbs + this.bodyOwnHeight(map, actor, actor.stackIndex) / 2,
    };
  }

  private bodyMiddle(map: MapFile, actor: ActorSnapshot): { x: number; y: number } {
    const visual = this.actorVisualWorld(map, actor);
    const lift = elevationScreenOffset(this.bodyOwnHeight(map, actor, actor.stackIndex) / 2);
    return { x: visual.x + lift.x, y: visual.y + lift.y };
  }

  private damageAnchor(hit: DamageNumber, map: MapFile): { x: number; y: number } {
    const held = this.damageAnchors.get(hit.id);
    if (held) return held;

    const ground = this.cellWorldCenter(hit.x, hit.y, hit.z, map, hit.stackIndex);
    const head = elevationScreenOffset(this.bodyOwnHeight(map, hit, hit.stackIndex));
    const at = { x: ground.x + head.x, y: ground.y + head.y };
    this.damageAnchors.set(hit.id, at);
    return at;
  }

  private forgetStaleDamageAnchors(snap: GameSnapshot) {
    if (this.damageAnchors.size === 0) return;
    const live = new Set(snap.damage.map((hit) => hit.id));
    for (const id of this.damageAnchors.keys()) {
      if (!live.has(id)) this.damageAnchors.delete(id);
    }
  }

  /** A flash outranks any status tint on the same body for its few frames. */
  private withHitFlash(
    snap: GameSnapshot,
    actors: GameSnapshot["actors"],
    tints: ReadonlyMap<string, StatusTint> | undefined,
  ): ReadonlyMap<string, StatusTint> | undefined {
    const flashing = this.hitFlash.frame(snap.damage);
    if (flashing.size === 0) return tints;
    const out = new Map(tints);
    for (const actor of actors) {
      if (!flashing.has(actor.id)) continue;
      out.set(
        tileInstanceKey({ x: actor.x, y: actor.y, z: actor.z, stackIndex: actor.stackIndex }),
        HIT_FLASH_TINT,
      );
    }
    return out;
  }

  private statusVfxFor(
    snap: GameSnapshot,
    dtMs: number,
  ): {
    tints: ReadonlyMap<string, StatusTint> | undefined;
    emitters: ParticleEmitterSpec[] | undefined;
  } {
    let tints: Map<string, StatusTint> | undefined;
    let emitters: ParticleEmitterSpec[] | undefined;
    this.remaining.beginFrame(dtMs);

    for (const actor of snap.actors) {
      if (actor.statuses.length === 0) continue;

      let strongest: StatusTint | null = null;

      for (const instance of actor.statuses) {
        const vfx = this.statusDefs[instance.defId]?.vfx;
        if (!vfx) continue;

        const taper = taperAt(
          this.remaining.read(taperKey(actor.id, instance.defId), instance.remainingMs),
          vfx.taperMs,
        );

        if (vfx.tint) {
          const worn = taperedTint(vfx.tint, taper);
          if (!strongest || worn.strength > strongest.strength) strongest = worn;
        }
        if (!vfx.particles) continue;
        (emitters ??= []).push(this.emitterFor(snap, actor, instance.defId, vfx.particles, taper));
      }

      if (strongest) {
        (tints ??= new Map()).set(
          tileInstanceKey({
            x: actor.x,
            y: actor.y,
            z: actor.z,
            stackIndex: actor.stackIndex,
          }),
          strongest,
        );
      }
    }

    for (const placement of snap.afflicted) {
      for (const defId of placement.defIds) {
        const particles = this.statusDefs[defId]?.vfx?.particles;
        if (!particles) continue;
        const spec = this.groundEmitterFor(snap, placement, defId, particles);
        if (spec) (emitters ??= []).push(spec);
      }
    }

    this.remaining.endFrame();
    return { tints, emitters };
  }

  private groundEmitterFor(
    snap: GameSnapshot,
    placement: AfflictedPlacement,
    defId: string,
    particles: NonNullable<StatusDef["vfx"]["particles"]>,
  ): ParticleEmitterSpec | null {
    const { x, y, z, tileId } = placement;
    const stack = getStack(snap.map, x, y, z);
    const stackIndex = stack.findIndex((placed) => placed.tileId === tileId);
    if (stackIndex < 0) return null;

    const foot = absoluteElevation(z, elevationAt(stack, stackIndex, this.tilesById));
    const burning = this.tilesById[tileId];
    const top = foot + (burning?.height ?? 0);
    return {
      id: `${x},${y},${z}:${tileId}:${defId}`,
      config: particles,
      cx: x + CELL_CENTRE,
      cy: y + CELL_CENTRE,
      footElev: top,
      z,
      box: depthBox(x, y, top, top + HEIGHT_PER_LEVEL),
      stackBias: depthStackBias(z, stackIndex + 1),
      taper: 1,
      scale: plumeScale(burning),
    };
  }

  private emitterFor(
    snap: GameSnapshot,
    actor: ActorSnapshot,
    defId: string,
    particles: NonNullable<StatusDef["vfx"]["particles"]>,
    taper: number,
  ): ParticleEmitterSpec {
    const stack = getStack(snap.map, actor.x, actor.y, actor.z);
    const foot = absoluteElevation(actor.z, elevationAt(stack, actor.stackIndex, this.tilesById));
    const body = this.tilesById[actor.tileId];
    const top = foot + (body?.height ?? HEIGHT_PER_LEVEL);
    return {
      id: `${actor.id}:${defId}`,
      config: particles,
      cx: actor.x + CELL_CENTRE,
      cy: actor.y + CELL_CENTRE,
      footElev: foot,
      z: actor.z,
      box: depthBox(actor.x, actor.y, top, top + HEIGHT_PER_LEVEL),
      stackBias: depthStackBias(actor.z, actor.stackIndex + 1),
      taper,
      scale: plumeScale(body),
    };
  }

  private withFlightEffects(
    snap: GameSnapshot,
    emitters: ParticleEmitterSpec[] | undefined,
  ): ParticleEmitterSpec[] | undefined {
    if (snap.flightEffects.length === 0 && snap.projectiles.length === 0) return emitters;
    let out = emitters;
    for (const effect of snap.flightEffects) {
      const spec = flightEmitter(effect);
      if (spec) (out ??= []).push(spec);
    }
    const aimAt = this.aimAt(snap);
    for (const flight of snap.projectiles) {
      const spec = flightTrail(flight, this.tilesById[flight.tileId], aimAt);
      if (spec) (out ??= []).push(spec);
    }
    return out;
  }

  private emitterOverridesFor(snap: GameSnapshot): EmitterOverride[] | undefined {
    if (!this.lightingEnabled) return undefined;

    const overrides: EmitterOverride[] = [];
    for (const actor of snap.actors) {
      const body = this.tilesById[actor.tileId];
      if (!body) continue;
      const bodyEmits = this.bodyEmitsLight(body);
      const carried = this.carriedLightsFor(actor);
      const fromStatuses = this.statusLightsFor(actor);
      if (!bodyEmits && !carried && !fromStatuses) continue;
      const at = this.actorEmitter(snap.map, actor, body.height ?? 0);
      if (bodyEmits) overrides.push(at);
      if (carried) overrides.push({ ...at, lights: carried });
      if (fromStatuses) overrides.push({ ...at, lights: fromStatuses });
    }
    const spawnGlow = this.activeSpawnGlow(snap);
    if (spawnGlow) overrides.push(spawnGlow);
    return overrides.length > 0 ? overrides : undefined;
  }

  private activeSpawnGlow(snap: GameSnapshot): EmitterOverride | null {
    const at = snap.spawnAt;
    if (!at) return null;
    const stack = getStack(snap.map, at.x, at.y, at.z);
    for (let stackIndex = 0; stackIndex < stack.length; stackIndex++) {
      const def = this.tilesById[stack[stackIndex]!.tileId];
      if (!def || !resolveSetSpawn(def)) continue;
      const light = resolveLight(def, { map: snap.map, ...at }, 0);
      if (!light) continue;
      return {
        ...at,
        ...emitterCenter(at.x, at.y, at.z, stack, stackIndex, this.tilesById),
        lights: [
          {
            ...light,
            radius: light.radius + ACTIVE_SPAWN_EXTRA_RADIUS,
            intensity: light.intensity * ACTIVE_SPAWN_INTENSITY_SCALE,
          },
        ],
      };
    }
    return null;
  }

  private withFlightLights(
    snap: GameSnapshot,
    base: EmitterOverride[] | undefined,
  ): EmitterOverride[] | undefined {
    if (!this.lightingEnabled || snap.projectiles.length === 0) return base;
    const aimAt = this.aimAt(snap);
    let out: EmitterOverride[] | undefined;
    for (const flight of snap.projectiles) {
      const light = flightLight(flight, this.tilesById[flight.tileId], aimAt);
      if (!light) continue;
      out ??= [...(base ?? [])];
      out.push(light);
    }
    return out ?? base;
  }

  private statusLightsFor(actor: ActorSnapshot): LightDef[] | undefined {
    if (actor.statuses.length === 0) return undefined;
    let lights: LightDef[] | undefined;
    for (const instance of actor.statuses) {
      const vfx = this.statusDefs[instance.defId]?.vfx;
      if (!vfx?.light) continue;
      const taper = taperAt(
        this.remaining.read(taperKey(actor.id, instance.defId), instance.remainingMs),
        vfx.taperMs,
      );
      (lights ??= []).push(taperedGlow(vfx.light, taper));
    }
    return lights;
  }

  private bodyEmitsLight(body: TileDef): boolean {
    let emits = this.bodyEmitsCache.get(body);
    if (emits === undefined) {
      emits = tileCanEmitLight(body);
      this.bodyEmitsCache.set(body, emits);
    }
    return emits;
  }

  private carriedLightsFor(actor: ActorSnapshot): LightDef[] | undefined {
    if (actor.carriedLights.length === 0) return undefined;
    const lights: LightDef[] = [];
    for (const tileId of actor.carriedLights) {
      const def = this.tilesById[tileId];
      if (!def) continue;
      const light = resolveLight(def, { direction: actor.direction }, this.world.animTimeMs);
      if (light) lights.push(light);
    }
    return lights.length > 0 ? lights : undefined;
  }

  private aimAt(snap: GameSnapshot): AimAt {
    return (targetId) => {
      const actor = snap.actors.find((a) => a.id === targetId);
      if (!actor) return undefined;
      const height = this.tilesById[actor.tileId]?.height ?? HEIGHT_PER_LEVEL;
      const at = this.actorEmitter(snap.map, actor, height);
      return {
        x: at.fx - CELL_CENTRE,
        y: at.fy - CELL_CENTRE,
        elevAbs: at.fz * HEIGHT_PER_LEVEL,
      };
    };
  }

  private actorEmitter(map: MapFile, actor: ActorSnapshot, actorHeight: number): EmitterOverride {
    if (actor.walk) {
      const { from, to } = actor.walk;
      const t = actor.walkProgress;
      const a = emitterCenter(
        from.x,
        from.y,
        from.z,
        getStack(map, from.x, from.y, from.z),
        actor.stackIndex,
        this.tilesById,
      );
      const destAbs = this.surfaceFootAbs(map, to.x, to.y, to.z);
      const b = {
        fx: to.x + 0.5,
        fy: to.y + 0.5,
        fz: (destAbs + actorHeight / 2) / HEIGHT_PER_LEVEL,
      };
      return {
        x: from.x,
        y: from.y,
        z: from.z,
        fx: a.fx + (b.fx - a.fx) * t,
        fy: a.fy + (b.fy - a.fy) * t,
        fz: a.fz + (b.fz - a.fz) * t,
        castFrom: [
          { ...from, ...a, weight: 1 - t },
          { ...to, ...b, weight: t },
        ],
      };
    }

    if (actor.fall) {
      const visualFeet = actor.fall.feetAbs - actor.fallProgress;
      return {
        x: actor.x,
        y: actor.y,
        z: actor.z,
        fx: actor.x + 0.5,
        fy: actor.y + 0.5,
        fz: (visualFeet + actorHeight / 2) / HEIGHT_PER_LEVEL,
      };
    }

    const { x, y, z, stackIndex } = actor;
    const center = emitterCenter(x, y, z, getStack(map, x, y, z), stackIndex, this.tilesById);
    return { x, y, z, fx: center.fx, fy: center.fy, fz: center.fz };
  }

  private tileMotionsFor(snap: GameSnapshot): TileMotion[] {
    const motions: TileMotion[] = [];
    for (const actor of snap.actors) {
      motions.push(...this.slideMotions(snap.map, actor));

      const own = this.actorMotion(snap.map, actor);
      if (own) motions.push(own);
    }

    return motions;
  }

  private actorMotion(map: MapFile, actor: ActorSnapshot): TileMotion | null {
    const lean = actor.strike ? strikeOffset(actor.strike, actor.strikeProgress) : null;

    if (actor.walk) {
      const onWalk = actor.strike?.kind === "knockback" ? null : lean;
      const { from, to } = actor.walk;
      const stackIndex = actor.stackIndex;
      const visual = this.actorVisualWorld(map, actor);
      const fromCenter = this.cellWorldCenter(from.x, from.y, from.z, map, stackIndex);
      const originFoot = this.standingFootAbs(map, from, stackIndex);
      const destFoot = this.surfaceFootAbs(map, to.x, to.y, to.z);
      const destStack = getStack(map, to.x, to.y, to.z);
      const destStackLen = destStack.length;
      const def = this.tilesById[actor.tileId];
      const t = actor.walkProgress;
      const foot = originFoot + (destFoot - originFoot) * t;

      return {
        x: from.x,
        y: from.y,
        z: from.z,
        stackIndex,
        ox: visual.x - fromCenter.x + (onWalk?.ox ?? 0),
        oy: visual.y - fromCenter.y + (onWalk?.oy ?? 0),
        alsoDrawAtZ: to.z < from.z ? to.z : undefined,
        heading:
          actor.strike?.kind === "knockback" ? undefined : (stepDirection(from, to) ?? undefined),
        box: {
          x: from.x + (to.x - from.x) * t,
          y: from.y + (to.y - from.y) * t,
          foot,
          top:
            foot +
            steppingClumpHeight(
              { stack: getStack(map, from.x, from.y, from.z), stackIndex },
              { stack: destStack, arriving: def },
              t,
              this.tilesById,
            ),
          stackBias: Math.max(
            depthStackBias(from.z, stackIndex),
            depthStackBias(to.z, destStackLen),
          ),
        },
      };
    }

    if (actor.fall) {
      const drop = fallDropPx(map, this.tilesById, actor);
      const foot = fallFootAbs(actor);
      const landingZ = viewAnchorFor(actor).z;
      return {
        x: actor.x,
        y: actor.y,
        z: actor.z,
        stackIndex: actor.stackIndex,
        ox: drop + (lean?.ox ?? 0),
        oy: drop + (lean?.oy ?? 0),
        alsoDrawAtZ: landingZ < actor.z ? landingZ : undefined,
        box: {
          x: actor.x,
          y: actor.y,
          foot,
          top: foot + this.clumpHeight(map, actor, actor.stackIndex),
          stackBias: depthStackBias(actor.z, actor.stackIndex),
        },
      };
    }

    if (lean) {
      const foot = this.standingFootAbs(map, actor, actor.stackIndex);
      return {
        x: actor.x,
        y: actor.y,
        z: actor.z,
        stackIndex: actor.stackIndex,
        ox: lean.ox,
        oy: lean.oy,
        box: {
          x: actor.x,
          y: actor.y,
          foot,
          top: foot + this.clumpHeight(map, actor, actor.stackIndex),
          stackBias: depthStackBias(actor.z, actor.stackIndex),
        },
      };
    }

    return null;
  }

  private slideMotions(map: MapFile, actor: ActorSnapshot): TileMotion[] {
    if (!actor.slide) return [];
    return slideTileMotions(map, this.tilesById, actor.slide, actor.slideProgress);
  }

  private clumpHeight(
    map: MapFile,
    cell: { x: number; y: number; z: number },
    stackIndex: number,
  ): number {
    const stack = getStack(map, cell.x, cell.y, cell.z);
    if (!stack[stackIndex]) return 0;
    const extent = clumpExtentAt(stack, stackIndex, this.tilesById);
    return extent.top - extent.foot;
  }

  private bodyOwnHeight(
    map: MapFile,
    cell: { x: number; y: number; z: number },
    stackIndex: number,
  ): number {
    const placed = getStack(map, cell.x, cell.y, cell.z)[stackIndex];
    if (!placed) return 0;
    return this.tilesById[placed.tileId]?.height ?? 0;
  }

  private standingFootAbs(
    map: MapFile,
    cell: { x: number; y: number; z: number },
    stackIndex: number,
  ): number {
    return standingFootAbs(map, this.tilesById, cell, stackIndex);
  }

  private surfaceFootAbs(map: MapFile, x: number, y: number, z: number): number {
    return z * HEIGHT_PER_LEVEL + stackHeight(getStack(map, x, y, z), this.tilesById);
  }

  /**
   * A knockback is part of where the body is, so the camera, its name and its
   * bar travel with it. A swing or a dodge is a lean from a place the body has
   * not left, and moves the sprite alone.
   */
  private actorVisualWorld(map: MapFile, actor: ActorSnapshot): { x: number; y: number } {
    const knock =
      actor.strike?.kind === "knockback"
        ? strikeOffset(actor.strike, actor.strikeProgress)
        : NO_OFFSET;
    if (actor.walk) {
      const a = this.cellWorldCenter(
        actor.walk.from.x,
        actor.walk.from.y,
        actor.walk.from.z,
        map,
        actor.stackIndex,
      );
      const b = this.surfaceWorldCenter(actor.walk.to.x, actor.walk.to.y, actor.walk.to.z, map);
      const t = actor.walkProgress;
      return snapToWholePixels({
        x: a.x + (b.x - a.x) * t + knock.ox,
        y: a.y + (b.y - a.y) * t + knock.oy,
      });
    }

    const base = this.cellWorldCenter(actor.x, actor.y, actor.z, map, actor.stackIndex);
    if (actor.fall) {
      const drop = fallDropPx(map, this.tilesById, actor);
      return snapToWholePixels({ x: base.x + drop + knock.ox, y: base.y + drop + knock.oy });
    }
    return { x: base.x + knock.ox, y: base.y + knock.oy };
  }

  private surfaceWorldCenter(
    x: number,
    y: number,
    z: number,
    map: MapFile,
  ): { x: number; y: number } {
    const elev = stackHeight(getStack(map, x, y, z), this.tilesById);
    const origin = baseCellWorldOrigin(x, y, z, elev);
    return { x: origin.x + 4, y: origin.y + 4 };
  }

  private cellWorldCenter(
    x: number,
    y: number,
    z: number,
    map: MapFile,
    stackIndex: number,
  ): { x: number; y: number } {
    const elev = stackHeight(sceneryStack(map, x, y, z, stackIndex), this.tilesById);
    const origin = baseCellWorldOrigin(x, y, z, elev);
    return { x: origin.x + 4, y: origin.y + 4 };
  }
}
