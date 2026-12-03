import { type NoiseStyle, noiseStyleSchema } from "../lib/noiseStyle";
import { weatherAreasSchema, type WeatherArea } from "../lib/weatherAreas";
import { WEATHER_KINDS, type WeatherKind } from "../lib/weather";
import * as v from "valibot";
import type { WornLayer } from "../lib/humanParts";
import { CAST_SQUARES, type CastProgress, type CastSlot } from "../game/casting";
import { MAX_SPELL_NAME_LENGTH } from "../lib/battler";
import { type DeathCost, deathCostSchema, NOTHING_LOST } from "../game/deathCost";
import type { Depots } from "../game/depot";
import type { Equipment } from "../game/equipment";
import type { SlotRef } from "../game/itemMoves";
import { SWING_OUTCOMES, type SwingOutcome } from "../game/GameSession";
import { STRIKE_KINDS, type StrikeKind } from "../game/strike";
import type { ConsumeSource } from "../game/itemUse";
import type { Conversation, TalkAction } from "../game/dialogRuntime";
import { masteryXpBlockSchema, type MasteryXp } from "../lib/mastery";
import type { Extraction, ExtractionProgress } from "../game/extract";
import type { Progress } from "../game/progress";
import type { Coord, PlacedTile } from "../lib/types";
import {
  CRAFT_OUTCOMES,
  TRANSITION_SIDES,
  type TileTransitionNote,
  transitionSchema,
} from "../lib/tileTransition";
import { AREA_SHAPES, MAX_AREA_RADIUS, MIN_AREA_RADIUS } from "../lib/area";
import { MAX_REACH_HEIGHT, MAX_WORTH, STONE_SUBJECTS, type AreaBurst } from "../lib/item";
import { particleEmitterSchema } from "../lib/particleVfx";
import { MAX_CHAT_RAW_LENGTH } from "./chat";
import { MAX_COMMAND_LENGTH, type CommandReply } from "../game/commands";
import { MAX_DEAL_LINES, MAX_STOCK_COUNT } from "../lib/merchant";

const dealCount = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_STOCK_COUNT));

const dealCash = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_WORTH));

const coordSchema = v.object({
  x: v.number(),
  y: v.number(),
  z: v.number(),
});

const flightPointSchema = v.object({
  x: v.number(),
  y: v.number(),
  elevAbs: v.number(),
});

const objectRefSchema = v.object({
  x: v.number(),
  y: v.number(),
  z: v.number(),
  stackIndex: v.number(),
});

const directionSchema = v.picklist(["n", "e", "s", "w"] as const);

const MAX_ACTOR_ID_LENGTH = 128;

const hpPatchSchema = v.object({
  actorId: v.string(),
  hp: v.number(),
  maxHp: v.number(),
  rating: v.number(),
});

const namePatchSchema = v.object({
  actorId: v.string(),
  name: v.string(),
});

const statusPatchSchema = v.object({
  defId: v.string(),
  remainingMs: v.number(),
  durationMs: v.number(),
});

const extractionSchema = v.object({
  key: v.string(),
  remainingMs: v.number(),
  durationMs: v.number(),
});

const nextBlowSchema = v.object({
  remainingMs: v.number(),
  durationMs: v.number(),
});

const carriedLightsPatchSchema = v.object({
  actorId: v.string(),
  tileIds: v.array(v.string()),
});

/** Loose, checked by `readAppearance`, so a look the client cannot draw never drops the frame. */
const appearancePatchSchema = v.object({
  actorId: v.string(),
  appearance: v.object({ skin: v.string(), hair: v.string(), head: v.string() }),
});

/** Loose strings, checked per layer by `readOutfit`, so an unknown part never drops the frame. */
const outfitPatchSchema = v.object({
  actorId: v.string(),
  outfit: v.object({
    hat: v.optional(v.string()),
    clothes: v.optional(v.string()),
    shoes: v.optional(v.string()),
    weaponHand: v.optional(v.string()),
    offHand: v.optional(v.string()),
  }),
});

const castSlotSchema = v.variant("from", [
  v.object({ from: v.literal("square"), square: v.picklist(CAST_SQUARES) }),
  v.object({
    from: v.literal("natural"),
    name: v.pipe(v.string(), v.minLength(1), v.maxLength(MAX_SPELL_NAME_LENGTH)),
  }),
]);

const statusIdsPatchSchema = v.object({
  actorId: v.string(),
  defIds: v.array(v.string()),
});

const pvpPatchSchema = v.object({
  actorId: v.string(),
  on: v.boolean(),
});

const aimPatchSchema = v.object({
  actorId: v.string(),
  targetId: v.nullable(v.string()),
});

const extractionPatchSchema = v.object({
  actorId: v.string(),
  progress: v.nullable(v.object({ remainingMs: v.number(), durationMs: v.number() })),
});

const castingPatchSchema = v.object({
  actorId: v.string(),
  progress: v.nullable(
    v.object({
      remainingMs: v.number(),
      durationMs: v.number(),
      slot: castSlotSchema,
      targetId: v.optional(v.string()),
      area: v.optional(
        v.object({
          shape: v.picklist(AREA_SHAPES),
          radius: v.pipe(
            v.number(),
            v.integer(),
            v.minValue(MIN_AREA_RADIUS),
            v.maxValue(MAX_AREA_RADIUS),
          ),
          height: v.pipe(v.number(), v.minValue(0), v.maxValue(MAX_REACH_HEIGHT)),
          on: v.picklist(STONE_SUBJECTS),
        }),
      ),
    }),
  ),
});

const afflictedPatchSchema = v.object({
  x: v.number(),
  y: v.number(),
  z: v.number(),
  tileId: v.string(),
  defIds: v.array(v.string()),
});

const itemInstanceSchema = v.object({
  id: v.string(),
  tileId: v.string(),
  direction: v.optional(directionSchema),
  channel: v.optional(v.string()),
  inscription: v.optional(v.string()),
  description: v.optional(v.string()),
  engraved: v.optional(v.string()),
  cooldownMs: v.optional(v.number()),
  count: v.optional(v.number()),
  boundTo: v.optional(v.string()),
  contents: v.optional(
    v.array(
      v.object({
        id: v.string(),
        tileId: v.string(),
        direction: v.optional(directionSchema),
        channel: v.optional(v.string()),
        inscription: v.optional(v.string()),
        description: v.optional(v.string()),
        engraved: v.optional(v.string()),
        count: v.optional(v.number()),
        boundTo: v.optional(v.string()),
      }),
    ),
  ),
});

const equipmentSchema = v.object({
  weapon: v.nullable(itemInstanceSchema),
  offhand: v.optional(v.nullable(itemInstanceSchema), null),
  armor: v.optional(v.nullable(itemInstanceSchema), null),
  head: v.optional(v.nullable(itemInstanceSchema), null),
  charm: v.optional(v.nullable(itemInstanceSchema), null),
  footwear: v.optional(v.nullable(itemInstanceSchema), null),
  bag: v.nullable(itemInstanceSchema),
  rune1: v.optional(v.nullable(itemInstanceSchema), null),
  rune2: v.optional(v.nullable(itemInstanceSchema), null),
  rune3: v.optional(v.nullable(itemInstanceSchema), null),
});

const depotsSchema = v.record(v.string(), v.array(itemInstanceSchema));

const tolerantEquipmentSchema = v.fallback(equipmentSchema, {
  weapon: null,
  offhand: null,
  armor: null,
  head: null,
  charm: null,
  footwear: null,
  bag: null,
  rune1: null,
  rune2: null,
  rune3: null,
});

const tolerantMasteryXpSchema = v.fallback(masteryXpBlockSchema, {});

export type CellPatch = {
  x: number;
  y: number;
  z: number;
  stack: PlacedTile[];
  afflicted?: CellAffliction[];
};

export type CellAffliction = {
  tileId: string;
  defIds: string[];
};

export type NamePatch = {
  actorId: string;
  name: string;
};

export type HpPatch = {
  actorId: string;
  hp: number;
  maxHp: number;
  rating: number;
};

export type StatusPatch = {
  defId: string;
  remainingMs: number;
  durationMs: number;
};

export type CarriedLightsPatch = {
  actorId: string;
  tileIds: string[];
};

export type AppearancePatch = {
  actorId: string;
  appearance: { skin: string; hair: string; head: string };
};

export type OutfitPatch = {
  actorId: string;
  outfit: Partial<Record<WornLayer, string>>;
};

export type StatusIdsPatch = {
  actorId: string;
  defIds: string[];
};

export type PvpPatch = {
  actorId: string;
  on: boolean;
};

export type AimPatch = {
  actorId: string;
  targetId: string | null;
};

export type ExtractionPatch = {
  actorId: string;
  progress: ExtractionProgress | null;
};

export type CastingPatch = {
  actorId: string;
  progress: CastProgress | null;
};

export type AfflictedPatch = {
  x: number;
  y: number;
  z: number;
  tileId: string;
  defIds: string[];
};

export type MotionEvent =
  | {
      kind: "walkStarted";
      actorId: string;
      from: { x: number; y: number; z: number };
      to: { x: number; y: number; z: number };
      direction: "n" | "e" | "s" | "w";
      durationMs: number;
    }
  | {
      kind: "fallStarted";
      actorId: string;
      feetAbs: number;
      landingAbs: number;
    }
  | {
      kind: "slideStarted";
      actorId: string;
      object: { x: number; y: number; z: number; stackIndex: number };
      from: { x: number; y: number; z: number };
      count: number;
      dropUnits: number;
    }
  | {
      kind: "strikeStarted";
      actorId: string;
      strike: StrikeKind;
      dx: number;
      dy: number;
      dElev: number;
    }
  | { kind: "teleported"; actorId: string }
  | { kind: "swung"; actorId: string }
  | { kind: "joined"; actorId: string }
  | { kind: "left"; actorId: string }
  | {
      kind: "spawned";
      actorId: string;
      at: { x: number; y: number; z: number; stackIndex: number };
    }
  | { kind: "despawned"; actorId: string }
  | {
      kind: "projectileFired";
      id: string;
      tileId: string;
      from: { x: number; y: number; elevAbs: number };
      to: { x: number; y: number; elevAbs: number };
      targetId?: string;
      hit: boolean;
    }
  | ({ kind: "tileTransition" } & TileTransitionNote)
  | {
      kind: "areaBurst";
      id: string;
      x: number;
      y: number;
      cells: { x: number; y: number; elevAbs: number }[];
      burst: AreaBurst;
    }
  | {
      kind: "damage";
      id: string;
      targetId: string;
      outcome: SwingOutcome;
      amount: number;
      x: number;
      y: number;
      z: number;
      stackIndex: number;
    };

export type ServerMessage =
  | {
      type: "players";
      playerCount: number;
    }
  | {
      type: "clock";
      minutesOfDay: number;
    }
  | {
      type: "weather";
      weather: WeatherKind;
    }
  | {
      type: "weatherAreas";
      areas: WeatherArea[];
    }
  | {
      type: "hidden";
      on: boolean;
    }
  | {
      type: "hello";
      selfId: string;
      map: unknown;
      padding?: string;
      actorIds: string[];
      playerCount?: number;
      minutesOfDay: number;
      weather: WeatherKind;
      weatherAreas: WeatherArea[];
      hps: HpPatch[];
      names: NamePatch[];
      appearances: AppearancePatch[];
      carriedLights: CarriedLightsPatch[];
      outfits: OutfitPatch[];
      statusIds: StatusIdsPatch[];
      pvp: PvpPatch[];
      extractions: ExtractionPatch[];
      castings: CastingPatch[];
      aims: AimPatch[];
      afflicted: AfflictedPatch[];
      equipment: Equipment;
      tags: string[];
      spawnAt: Coord | null;
      extracting: Extraction | null;
      nextBlow: Progress | null;
      masteryXp: MasteryXp;
      statuses: StatusPatch[];
      depots: Depots;
      diedAway?: DeathCost;
    }
  | { type: "depots"; depots: Depots }
  | {
      type: "equipment";
      equipment: Equipment;
      spellCooldowns: Record<string, number>;
    }
  | { type: "tags"; tags: string[] }
  | { type: "spawnPoint"; at: Coord }
  | { type: "conversation"; conversation: Conversation | null }
  | { type: "extracting"; extracting: Extraction | null }
  | { type: "nextBlow"; nextBlow: Progress | null }
  | { type: "notice"; text: string }
  | { type: "commandReply"; requestId: number; reply: CommandReply }
  | { type: "statuses"; statuses: StatusPatch[] }
  | { type: "masteries"; masteryXp: MasteryXp }
  | {
      type: "patch";
      cells: CellPatch[];
      events: MotionEvent[];
      hps: HpPatch[];
      names: NamePatch[];
      appearances: AppearancePatch[];
      carriedLights: CarriedLightsPatch[];
      outfits: OutfitPatch[];
      statusIds: StatusIdsPatch[];
      pvp: PvpPatch[];
      extractions: ExtractionPatch[];
      castings: CastingPatch[];
      aims: AimPatch[];
      /** Set on a frame of newly subscribed ground; the client answers it with `handoverAck`. */
      handover?: number;
    }
  | {
      type: "chat";
      actorId: string;
      tileId: string;
      name: string | null;
      text: string;
      x: number;
      y: number;
      z: number;
      stackIndex: number;
    }
  | {
      type: "noise";
      id: string;
      text: string;
      style?: NoiseStyle;
      x: number;
      y: number;
      z: number;
      stackIndex: number;
    }
  | { type: "stepRejected"; seq: number }
  | {
      type: "died";
      equipment: Equipment;
      masteryXp: MasteryXp | null;
      cost: DeathCost;
    }
  | { type: "keepalive" }
  | { type: "serverRestarting"; inMs?: number }
  | { type: "outdated"; serverVersion: number };

export type ClientMessage =
  | {
      type: "step";
      seq: number;
      to: { x: number; y: number; z: number };
      chain: number;
      preferDescend: boolean;
    }
  | { type: "face"; direction: "n" | "e" | "s" | "w" }
  | { type: "handoverAck"; handover: number }
  | { type: "interact"; ref: { x: number; y: number; z: number; stackIndex: number } }
  | { type: "pickUp"; ref: { x: number; y: number; z: number; stackIndex: number } }
  | { type: "equip"; ref: { x: number; y: number; z: number; stackIndex: number } }
  | { type: "moveItem"; from: SlotRef; to: SlotRef; count?: number }
  | { type: "splitPile"; slot: SlotRef; count: number }
  | { type: "drop"; from: SlotRef; to: { x: number; y: number; z: number }; count?: number }
  | { type: "consume"; from: ConsumeSource }
  | { type: "talk"; action: TalkAction }
  | {
      type: "craft";
      ref: { x: number; y: number; z: number; stackIndex: number };
      recipe: number;
    }
  | { type: "say"; text: string }
  | { type: "command"; text: string; requestId: number }
  | { type: "target"; actorId: string | null }
  | { type: "attackMode"; enabled: boolean }
  | { type: "pvp"; enabled: boolean }
  | { type: "hidden"; enabled: boolean }
  | { type: "cast"; slot: CastSlot }
  | { type: "cancelCast" }
  | { type: "rebirth" };

const inboundRefSchema = v.object({
  x: v.pipe(v.number(), v.integer()),
  y: v.pipe(v.number(), v.integer()),
  z: v.pipe(v.number(), v.integer()),
  stackIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
});

const inboundSlotRefSchema = v.variant("kind", [
  v.object({ kind: v.literal("weapon") }),
  v.object({ kind: v.literal("offhand") }),
  v.object({ kind: v.literal("armor") }),
  v.object({ kind: v.literal("head") }),
  v.object({ kind: v.literal("charm") }),
  v.object({ kind: v.literal("footwear") }),
  v.object({ kind: v.literal("bag") }),
  v.object({ kind: v.literal("rune1") }),
  v.object({ kind: v.literal("rune2") }),
  v.object({ kind: v.literal("rune3") }),
  v.object({
    kind: v.literal("contents"),
    index: v.pipe(v.number(), v.integer(), v.minValue(0)),
    of: v.optional(v.picklist(["weapon", "offhand"])),
  }),
  v.object({
    kind: v.literal("ground"),
    ref: inboundRefSchema,
    index: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.object({
    kind: v.literal("depot"),
    ref: inboundRefSchema,
    index: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
]);

const pileCountSchema = v.pipe(v.number(), v.integer(), v.minValue(1));

const clientMessageSchema = v.variant("type", [
  v.object({
    type: v.literal("step"),
    seq: v.pipe(v.number(), v.integer(), v.minValue(0)),
    to: v.object({
      x: v.pipe(v.number(), v.integer()),
      y: v.pipe(v.number(), v.integer()),
      z: v.pipe(v.number(), v.integer()),
    }),
    chain: v.pipe(v.number(), v.integer(), v.minValue(0)),
    preferDescend: v.boolean(),
  }),
  v.object({
    type: v.literal("face"),
    direction: directionSchema,
  }),
  v.object({
    type: v.literal("interact"),
    ref: inboundRefSchema,
  }),
  v.object({
    type: v.literal("pickUp"),
    ref: inboundRefSchema,
  }),
  v.object({
    type: v.literal("equip"),
    ref: inboundRefSchema,
  }),
  v.object({
    type: v.literal("moveItem"),
    from: inboundSlotRefSchema,
    to: inboundSlotRefSchema,
    count: v.optional(pileCountSchema),
  }),
  v.object({
    type: v.literal("splitPile"),
    slot: inboundSlotRefSchema,
    count: pileCountSchema,
  }),
  v.object({
    type: v.literal("drop"),
    from: inboundSlotRefSchema,
    to: v.object({
      x: v.pipe(v.number(), v.integer()),
      y: v.pipe(v.number(), v.integer()),
      z: v.pipe(v.number(), v.integer()),
    }),
    count: v.optional(pileCountSchema),
  }),
  v.object({
    type: v.literal("consume"),
    from: v.variant("kind", [
      v.object({ kind: v.literal("slot"), slot: inboundSlotRefSchema }),
      v.object({ kind: v.literal("floor"), ref: inboundRefSchema }),
    ]),
  }),
  v.object({
    type: v.literal("talk"),
    action: v.variant("kind", [
      v.object({ kind: v.literal("open"), ref: inboundRefSchema }),
      v.object({
        kind: v.literal("choose"),
        index: v.pipe(v.number(), v.integer(), v.minValue(0)),
      }),
      v.object({
        kind: v.literal("trade"),
        amount: v.pipe(v.number(), v.integer(), v.minValue(1)),
      }),
      v.object({
        kind: v.literal("deal"),
        deal: v.object({
          mine: v.object({
            items: v.pipe(
              v.array(v.object({ itemId: v.pipe(v.string(), v.minLength(1)), count: dealCount })),
              v.maxLength(MAX_DEAL_LINES),
            ),
            cash: dealCash,
          }),
          theirs: v.object({
            items: v.pipe(
              v.array(v.object({ tileId: v.pipe(v.string(), v.minLength(1)), count: dealCount })),
              v.maxLength(MAX_DEAL_LINES),
            ),
            cash: dealCash,
          }),
        }),
      }),
      v.object({ kind: v.literal("cancel") }),
      v.object({ kind: v.literal("close") }),
    ]),
  }),
  v.object({
    type: v.literal("craft"),
    ref: inboundRefSchema,
    recipe: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.object({
    type: v.literal("say"),
    text: v.pipe(v.string(), v.maxLength(MAX_CHAT_RAW_LENGTH)),
  }),
  v.object({
    type: v.literal("command"),
    text: v.pipe(v.string(), v.maxLength(MAX_COMMAND_LENGTH)),
    requestId: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.object({
    type: v.literal("target"),
    actorId: v.nullable(v.pipe(v.string(), v.maxLength(MAX_ACTOR_ID_LENGTH))),
  }),
  v.object({
    type: v.literal("attackMode"),
    enabled: v.boolean(),
  }),
  v.object({
    type: v.literal("pvp"),
    enabled: v.boolean(),
  }),
  v.object({
    type: v.literal("hidden"),
    enabled: v.boolean(),
  }),
  v.object({
    type: v.literal("cast"),
    slot: castSlotSchema,
  }),
  v.object({
    type: v.literal("cancelCast"),
  }),
  v.object({
    type: v.literal("rebirth"),
  }),
  v.object({
    type: v.literal("handoverAck"),
    handover: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
]);

export function parseClientMessage(raw: string): ClientMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = v.safeParse(clientMessageSchema, json);
  return parsed.success ? (parsed.output as ClientMessage) : null;
}

const serverMessageSchema = v.variant("type", [
  v.object({
    type: v.literal("hello"),
    selfId: v.string(),
    map: v.unknown(),
    /** Random text that keeps a compressed `hello` from being sealed; see `HELLO_PADDING`. */
    padding: v.optional(v.string()),
    actorIds: v.array(v.string()),
    playerCount: v.optional(v.number()),
    minutesOfDay: v.number(),
    weather: v.optional(v.picklist(WEATHER_KINDS), "clear"),
    weatherAreas: v.optional(weatherAreasSchema, () => []),
    hps: v.array(hpPatchSchema),
    names: v.optional(v.array(namePatchSchema), () => []),
    appearances: v.optional(v.array(appearancePatchSchema), () => []),
    carriedLights: v.array(carriedLightsPatchSchema),
    outfits: v.optional(v.array(outfitPatchSchema), () => []),
    statusIds: v.optional(v.array(statusIdsPatchSchema), () => []),
    pvp: v.optional(v.array(pvpPatchSchema), () => []),
    extractions: v.optional(v.array(extractionPatchSchema), () => []),
    castings: v.optional(v.array(castingPatchSchema), () => []),
    aims: v.optional(v.array(aimPatchSchema), () => []),
    afflicted: v.optional(v.array(afflictedPatchSchema), () => []),
    equipment: tolerantEquipmentSchema,
    tags: v.array(v.string()),
    spawnAt: v.optional(v.nullable(coordSchema), () => null),
    extracting: v.optional(v.nullable(extractionSchema), () => null),
    nextBlow: v.optional(v.nullable(nextBlowSchema), () => null),
    masteryXp: tolerantMasteryXpSchema,
    statuses: v.array(statusPatchSchema),
    depots: v.optional(depotsSchema, () => ({})),
    diedAway: v.fallback(v.optional(deathCostSchema), undefined),
  }),
  v.object({
    type: v.literal("depots"),
    depots: depotsSchema,
  }),
  v.object({
    type: v.literal("equipment"),
    spellCooldowns: v.optional(v.record(v.string(), v.number()), () => ({})),
    equipment: tolerantEquipmentSchema,
  }),
  v.object({
    type: v.literal("tags"),
    tags: v.array(v.string()),
  }),
  v.object({
    type: v.literal("spawnPoint"),
    at: coordSchema,
  }),
  v.object({
    type: v.literal("conversation"),
    conversation: v.nullable(
      v.object({
        npcId: v.string(),
        tileId: v.string(),
        pc: v.array(v.pipe(v.number(), v.integer(), v.minValue(0))),
        transcript: v.array(v.object({ who: v.picklist(["npc", "note"]), text: v.string() })),
        merchant: v.optional(
          v.object({
            cash: v.pipe(v.number(), v.integer(), v.minValue(0)),
            stock: v.array(v.object({ tileId: v.string(), count: dealCount })),
          }),
        ),
      }),
    ),
  }),
  v.object({
    type: v.literal("extracting"),
    extracting: v.nullable(extractionSchema),
  }),
  v.object({
    type: v.literal("nextBlow"),
    nextBlow: v.nullable(nextBlowSchema),
  }),
  v.object({
    type: v.literal("notice"),
    text: v.string(),
  }),
  v.object({
    type: v.literal("commandReply"),
    requestId: v.number(),
    reply: v.variant("ok", [
      v.object({
        ok: v.literal(true),
        notice: v.nullable(v.string()),
        ids: v.array(v.string()),
        data: v.looseObject({ command: v.string() }),
      }),
      v.object({
        ok: v.literal(false),
        notice: v.string(),
        refusal: v.looseObject({ kind: v.string() }),
      }),
    ]),
  }),
  v.object({
    type: v.literal("clock"),
    minutesOfDay: v.number(),
  }),
  v.object({
    type: v.literal("weather"),
    weather: v.picklist(WEATHER_KINDS),
  }),
  v.object({
    type: v.literal("weatherAreas"),
    areas: weatherAreasSchema,
  }),
  v.object({
    type: v.literal("hidden"),
    on: v.boolean(),
  }),
  v.object({
    type: v.literal("players"),
    playerCount: v.number(),
  }),
  v.object({
    type: v.literal("statuses"),
    statuses: v.array(statusPatchSchema),
  }),
  v.object({
    type: v.literal("masteries"),
    masteryXp: tolerantMasteryXpSchema,
  }),
  v.object({
    type: v.literal("patch"),
    cells: v.array(
      v.object({
        x: v.number(),
        y: v.number(),
        z: v.number(),
        stack: v.array(v.looseObject({ tileId: v.string() })),
        afflicted: v.optional(
          v.array(v.object({ tileId: v.string(), defIds: v.array(v.string()) })),
        ),
      }),
    ),
    events: v.array(
      v.variant("kind", [
        v.object({
          kind: v.literal("walkStarted"),
          actorId: v.string(),
          from: coordSchema,
          to: coordSchema,
          direction: directionSchema,
          durationMs: v.number(),
        }),
        v.object({
          kind: v.literal("fallStarted"),
          actorId: v.string(),
          feetAbs: v.number(),
          landingAbs: v.number(),
        }),
        v.object({
          kind: v.literal("slideStarted"),
          actorId: v.string(),
          object: objectRefSchema,
          from: coordSchema,
          count: v.number(),
          dropUnits: v.number(),
        }),
        v.object({
          kind: v.literal("teleported"),
          actorId: v.string(),
        }),
        v.object({
          kind: v.literal("swung"),
          actorId: v.string(),
        }),
        v.object({
          kind: v.literal("strikeStarted"),
          actorId: v.string(),
          strike: v.picklist(STRIKE_KINDS),
          dx: v.number(),
          dy: v.number(),
          dElev: v.number(),
        }),
        v.object({
          kind: v.literal("projectileFired"),
          id: v.string(),
          tileId: v.string(),
          from: flightPointSchema,
          to: flightPointSchema,
          targetId: v.optional(v.string()),
          hit: v.boolean(),
        }),
        v.object({
          kind: v.literal("areaBurst"),
          id: v.string(),
          x: v.pipe(v.number(), v.integer()),
          y: v.pipe(v.number(), v.integer()),
          cells: v.array(flightPointSchema),
          burst: v.object({ durationMs: v.number(), particles: particleEmitterSchema }),
        }),
        v.object({
          kind: v.literal("tileTransition"),
          id: v.string(),
          side: v.picklist(TRANSITION_SIDES),
          tileId: v.string(),
          struckBy: v.optional(v.string()),
          casterEffect: v.optional(transitionSchema),
          pulled: v.optional(v.literal(true)),
          crafted: v.optional(v.picklist(CRAFT_OUTCOMES)),
          tossedFrom: v.optional(
            v.object({
              x: v.pipe(v.number(), v.integer()),
              y: v.pipe(v.number(), v.integer()),
              elev: v.number(),
              order: v.pipe(v.number(), v.integer(), v.minValue(0)),
            }),
          ),
          takenBy: v.optional(
            v.object({
              x: v.pipe(v.number(), v.integer()),
              y: v.pipe(v.number(), v.integer()),
              elev: v.number(),
            }),
          ),
          x: v.pipe(v.number(), v.integer()),
          y: v.pipe(v.number(), v.integer()),
          z: v.pipe(v.number(), v.integer()),
          stackIndex: v.pipe(v.number(), v.integer(), v.minValue(0)),
        }),
        v.object({
          kind: v.literal("joined"),
          actorId: v.string(),
        }),
        v.object({
          kind: v.literal("left"),
          actorId: v.string(),
        }),
        v.object({
          kind: v.literal("spawned"),
          actorId: v.string(),
          at: objectRefSchema,
        }),
        v.object({
          kind: v.literal("despawned"),
          actorId: v.string(),
        }),
        v.object({
          kind: v.literal("damage"),
          id: v.string(),
          targetId: v.string(),
          outcome: v.picklist(SWING_OUTCOMES),
          amount: v.number(),
          x: v.number(),
          y: v.number(),
          z: v.number(),
          stackIndex: v.number(),
        }),
      ]),
    ),
    hps: v.array(hpPatchSchema),
    names: v.optional(v.array(namePatchSchema), () => []),
    appearances: v.optional(v.array(appearancePatchSchema), () => []),
    carriedLights: v.array(carriedLightsPatchSchema),
    outfits: v.optional(v.array(outfitPatchSchema), () => []),
    statusIds: v.optional(v.array(statusIdsPatchSchema), () => []),
    pvp: v.optional(v.array(pvpPatchSchema), () => []),
    extractions: v.optional(v.array(extractionPatchSchema), () => []),
    castings: v.optional(v.array(castingPatchSchema), () => []),
    aims: v.optional(v.array(aimPatchSchema), () => []),
    handover: v.optional(v.number()),
  }),
  v.object({
    type: v.literal("chat"),
    actorId: v.string(),
    tileId: v.string(),
    name: v.optional(v.nullable(v.string()), () => null),
    text: v.string(),
    x: v.number(),
    y: v.number(),
    z: v.number(),
    stackIndex: v.number(),
  }),
  v.object({
    type: v.literal("noise"),
    id: v.string(),
    text: v.string(),
    style: v.optional(noiseStyleSchema),
    x: v.number(),
    y: v.number(),
    z: v.number(),
    stackIndex: v.number(),
  }),
  v.object({
    type: v.literal("stepRejected"),
    seq: v.number(),
  }),
  v.object({
    type: v.literal("died"),
    equipment: tolerantEquipmentSchema,
    masteryXp: v.fallback(v.nullable(masteryXpBlockSchema), null),
    cost: v.fallback(deathCostSchema, NOTHING_LOST),
  }),
  v.object({
    type: v.literal("keepalive"),
  }),
  v.object({
    type: v.literal("keepalive"),
  }),
  v.object({
    type: v.literal("serverRestarting"),
    inMs: v.optional(v.number()),
  }),
  v.object({
    type: v.literal("outdated"),
    serverVersion: v.number(),
  }),
]);

export function parseServerMessage(raw: string): ServerMessage | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = v.safeParse(serverMessageSchema, json);
  return parsed.success ? (parsed.output as ServerMessage) : null;
}

export const GAME_SOCKET_PATH = "/online/ws";

export const PROTOCOL_VERSION = 45;

export const MAX_STEPS_AHEAD = 5;

export const KEEPALIVE_INTERVAL_MS = 30_000;

export const PROTOCOL_VERSION_PARAM = "v";

export const CHARACTER_PARAM = "character";

export const CLOSE_OUTDATED_CLIENT = 4001;

export const CLOSE_REPLACED = 4002;

export const CLOSE_SIGNED_OUT = 4003;

export const CLOSE_MAINTENANCE = 4004;

export const CLOSE_WORLD_FULL = 4005;
