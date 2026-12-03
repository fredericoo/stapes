import { type NoiseStyle, noiseStyleSchema } from "./noiseStyle";
import * as v from "valibot";
import { MAX_HOUR_OF_DAY } from "./clock";
import { SHELTER_FROM, WEATHER_KINDS, type ShelterFrom, type WeatherKind } from "./weather";
import { conditionLeaves, conditionSchema, type ConditionNode } from "./conditions";
import type { TileDef } from "./types";

export const ANY_STATE = "any";

export type Selector =
  /** `untagged` skips bodies that carry that dialog tag, so a greeting stops once a player has been talked to. */
  | { type: "nearest"; data: { tileIds: string[]; untagged?: string } }
  | { type: "thing"; data: { tileIds: string[] } }
  | { type: "slot"; data: { name: string } }
  | { type: "speaker" }
  | { type: "attacker" }
  | { type: "home" }
  | { type: "spot"; data: { name: string } }
  | { type: "wanted" }
  /** The nearest body that is not a player and whose tile carries none of `SPARED_TAGS`. */
  | { type: "foe" };

export const SPEAKER_SELECTOR: Selector = { type: "speaker" };
export const ATTACKER_SELECTOR: Selector = { type: "attacker" };
export const HOME_SELECTOR: Selector = { type: "home" };
export const WANTED_SELECTOR: Selector = { type: "wanted" };
export const FOE_SELECTOR: Selector = { type: "foe" };

export function nearest(...tileIds: string[]): Selector {
  return { type: "nearest", data: { tileIds } };
}

export function thing(...tileIds: string[]): Selector {
  return { type: "thing", data: { tileIds } };
}

export function spot(name: string): Selector {
  return { type: "spot", data: { name } };
}

export function slot(name: string): Selector {
  return { type: "slot", data: { name } };
}

export function tilesNamedBy(selector: Selector): readonly string[] {
  switch (selector.type) {
    case "nearest":
    case "thing":
      return selector.data.tileIds;
    default:
      return NO_TILES;
  }
}

const NO_TILES: readonly string[] = [];

export function slotTiles(brain: BrainDef, name: string): readonly string[] {
  let agreed: readonly string[] | null = null;
  for (const transition of brain.transitions) {
    const source = transition.bind?.[name];
    if (!source) continue;
    const tileIds = tilesNamedBy(source);
    if (tileIds.length === 0) return NO_TILES;
    if (agreed !== null && !sameTiles(agreed, tileIds)) return NO_TILES;
    agreed = tileIds;
  }
  return agreed ?? NO_TILES;
}

function sameTiles(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const inA = new Set(a);
  return b.every((tileId) => inA.has(tileId));
}

export type SpeakerFilter = { match: "is" | "not"; of: Selector };

export type BrainConditionDef =
  | { cond: "after"; ms: number; toMs?: number }
  | { cond: "in_range"; of: Selector; cells: number }
  | { cond: "out_of_range"; of: Selector; cells: number }
  | { cond: "in_los"; of: Selector; cells: number }
  | { cond: "out_of_los"; of: Selector; cells: number }
  | {
      cond: "heard";
      text: string;
      cells: number;
      los?: boolean;
      from?: SpeakerFilter;
    }
  | { cond: "heard_noise"; text?: string; cells: number }
  | { cond: "attacked"; withinMs?: number }
  | { cond: "other_attacked"; of: Selector; cells: number }
  | { cond: "witnessed"; of: Selector; cells: number }
  | { cond: "alerted" }
  | { cond: "stuck" }
  | { cond: "talking" }
  | { cond: "in_harm" }
  | { cond: "weather"; is: WeatherKind; overhead?: boolean }
  | { cond: "under_sky" }
  | { cond: "shelter_near"; from: ShelterFrom; cells: number }
  | { cond: "carrying"; tileId?: string }
  | { cond: "status"; id: string; atLeastMs?: number }
  | { cond: "health"; atMostPercent: number }
  | { cond: "spell_ready"; spell: number }
  | { cond: "time_of_day"; fromHour: number; toHour: number }
  | { cond: "below_level"; level: number }
  | { cond: "rated_below"; of: Selector; rating: number }
  | { cond: "rated_below_self"; of: Selector }
  | { cond: "rated_at_most_self"; of: Selector; over: number }
  | { cond: "wanted_player"; of: Selector }
  | ({ cond: "unreachable" } & Steering);

export type BrainCondition = ConditionNode<BrainConditionDef>;

/** `search` caps the nodes a route search may expand; unset, the walk uses its own default. */
export type Steering = { of: Selector; allowDrops?: boolean; search?: number };

export const MAX_SEARCH_NODES = 4096;

export type BrainActionDef =
  | { action: "step_random"; allowDrops?: boolean }
  | { action: "hold" }
  | ({ action: "step_toward" } & Steering)
  | ({ action: "step_away_from" } & Steering)
  | ({ action: "attack_range" } & Steering)
  | { action: "wait"; ms: number }
  | { action: "walk_n_steps"; steps: number; allowDrops?: boolean }
  | { action: "attack"; of: Selector }
  | { action: "report"; of: Selector; cells: number }
  | { action: "cast"; spell: number; of?: Selector }
  | { action: "extract"; of: Selector }
  | { action: "switch"; of: Selector }
  | { action: "consume"; of?: Selector; tileId?: string }
  | { action: "take_shelter"; from: ShelterFrom; cells: number }
  | { action: "fade" };

export type BrainEffectDef =
  | { effect: "say"; text: string }
  | { effect: "noise"; text: string; style?: NoiseStyle };

export type BrainSignalValue = "on" | "off";

export type BrainEmitDef = { channel: string; value: BrainSignalValue };

/**
 * `walkDurationMs` replaces the body's own step time while it holds this
 * state, so a creature can amble while it wanders and run once it hunts.
 * Statuses and the ground still scale it, as they scale the body's own.
 */
export type BrainStateDef = {
  onEnter?: BrainEffectDef[];
  emit?: BrainEmitDef;
  walkDurationMs?: number;
  do: BrainActionDef[];
};

export type BrainTransitionDef = {
  from: string | string[];
  if: BrainCondition;
  bind?: Record<string, Selector>;
  to: string;
};

export function leavesFrom(from: BrainTransitionDef["from"], state: string): boolean {
  if (typeof from === "string") return from === ANY_STATE || from === state;
  return from.includes(state);
}

export function fromStates(from: BrainTransitionDef["from"]): readonly string[] {
  if (typeof from !== "string") return from;
  return from === ANY_STATE ? NO_STATES : [from];
}

const NO_STATES: readonly string[] = [];

export type BrainDef = {
  initial: string;
  states: Record<string, BrainStateDef>;
  transitions: BrainTransitionDef[];
};

const stateName = v.pipe(v.string(), v.minLength(1));

const selectorSchema = v.variant("type", [
  v.object({
    type: v.literal("nearest"),
    data: v.object({
      tileIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
      untagged: v.optional(v.pipe(v.string(), v.minLength(1))),
    }),
  }),
  v.object({
    type: v.literal("thing"),
    data: v.object({
      tileIds: v.pipe(v.array(v.pipe(v.string(), v.minLength(1))), v.minLength(1)),
    }),
  }),
  v.object({
    type: v.literal("slot"),
    data: v.object({ name: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_]+$/)) }),
  }),
  v.object({ type: v.literal("speaker") }),
  v.object({ type: v.literal("attacker") }),
  v.object({ type: v.literal("home") }),
  v.object({
    type: v.literal("spot"),
    data: v.object({ name: v.pipe(v.string(), v.regex(/^[A-Za-z0-9_]+$/)) }),
  }),
  v.object({ type: v.literal("wanted") }),
  v.object({ type: v.literal("foe") }),
]);

const cells = v.pipe(v.number(), v.integer(), v.minValue(0));

const durationMs = v.pipe(v.number(), v.integer(), v.minValue(0));

const search = v.optional(
  v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_SEARCH_NODES)),
);

export const MAX_HEALTH_PERCENT = 100;

export { MAX_HOUR_OF_DAY };

const hourOfDay = v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_HOUR_OF_DAY));

const speakerFilterSchema = v.object({
  match: v.picklist(["is", "not"]),
  of: selectorSchema,
});

const leafSchema = v.variant("cond", [
  v.pipe(
    v.object({ cond: v.literal("after"), ms: durationMs, toMs: v.optional(durationMs) }),
    v.check((c) => c.toMs === undefined || c.toMs >= c.ms, "after toMs must be at least ms"),
  ),
  v.object({ cond: v.literal("in_range"), of: selectorSchema, cells }),
  v.object({ cond: v.literal("out_of_range"), of: selectorSchema, cells }),
  v.object({ cond: v.literal("in_los"), of: selectorSchema, cells }),
  v.object({ cond: v.literal("out_of_los"), of: selectorSchema, cells }),
  v.object({
    cond: v.literal("heard"),
    text: v.pipe(v.string(), v.minLength(1)),
    cells,
    los: v.optional(v.boolean()),
    from: v.optional(speakerFilterSchema),
  }),
  v.object({
    cond: v.literal("heard_noise"),
    text: v.optional(v.pipe(v.string(), v.minLength(1))),
    cells,
  }),
  v.object({ cond: v.literal("stuck") }),
  v.object({ cond: v.literal("attacked"), withinMs: v.optional(durationMs) }),
  v.object({ cond: v.literal("other_attacked"), of: selectorSchema, cells }),
  v.object({ cond: v.literal("witnessed"), of: selectorSchema, cells }),
  v.object({ cond: v.literal("alerted") }),
  v.object({ cond: v.literal("talking") }),
  v.object({ cond: v.literal("in_harm") }),
  v.object({
    cond: v.literal("weather"),
    is: v.picklist(WEATHER_KINDS),
    overhead: v.optional(v.boolean()),
  }),
  v.object({ cond: v.literal("under_sky") }),
  v.object({ cond: v.literal("shelter_near"), from: v.picklist(SHELTER_FROM), cells }),
  v.object({
    cond: v.literal("carrying"),
    tileId: v.optional(v.pipe(v.string(), v.minLength(1))),
  }),
  v.object({
    cond: v.literal("status"),
    id: v.pipe(v.string(), v.minLength(1)),
    atLeastMs: v.optional(durationMs),
  }),
  v.object({
    cond: v.literal("health"),
    atMostPercent: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_HEALTH_PERCENT)),
  }),
  v.object({
    cond: v.literal("spell_ready"),
    spell: v.pipe(v.number(), v.integer(), v.minValue(1)),
  }),
  v.object({ cond: v.literal("time_of_day"), fromHour: hourOfDay, toHour: hourOfDay }),
  v.object({ cond: v.literal("below_level"), level: v.pipe(v.number(), v.integer()) }),
  v.object({
    cond: v.literal("rated_below"),
    of: selectorSchema,
    rating: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.object({ cond: v.literal("rated_below_self"), of: selectorSchema }),
  v.object({
    cond: v.literal("rated_at_most_self"),
    of: selectorSchema,
    over: v.pipe(v.number(), v.integer(), v.minValue(0)),
  }),
  v.object({ cond: v.literal("wanted_player"), of: selectorSchema }),
  v.object({
    cond: v.literal("unreachable"),
    of: selectorSchema,
    allowDrops: v.optional(v.boolean()),
    search,
  }),
]);

const ifSchema = conditionSchema<BrainConditionDef>(leafSchema);

export function isSelector(value: unknown): value is Selector {
  return v.safeParse(selectorSchema, value).success;
}

export function isSpeakerFilter(value: unknown): value is SpeakerFilter {
  return v.safeParse(speakerFilterSchema, value).success;
}

const allowDrops = v.optional(v.boolean());

const actionSchema = v.variant("action", [
  v.object({ action: v.literal("step_random"), allowDrops }),
  v.object({ action: v.literal("hold") }),
  v.object({
    action: v.literal("step_toward"),
    of: selectorSchema,
    allowDrops,
    search,
  }),
  v.object({
    action: v.literal("step_away_from"),
    of: selectorSchema,
    allowDrops,
    search,
  }),
  v.object({
    action: v.literal("attack_range"),
    of: selectorSchema,
    allowDrops,
    search,
  }),
  v.object({ action: v.literal("wait"), ms: durationMs }),
  v.object({
    action: v.literal("walk_n_steps"),
    steps: v.pipe(v.number(), v.integer(), v.minValue(1)),
    allowDrops,
  }),
  v.object({ action: v.literal("attack"), of: selectorSchema }),
  v.object({ action: v.literal("report"), of: selectorSchema, cells }),
  v.object({
    action: v.literal("cast"),
    spell: v.pipe(v.number(), v.integer(), v.minValue(1)),
    of: v.optional(selectorSchema),
  }),
  v.object({ action: v.literal("extract"), of: selectorSchema }),
  v.object({ action: v.literal("switch"), of: selectorSchema }),
  v.object({
    action: v.literal("consume"),
    of: v.optional(selectorSchema),
    tileId: v.optional(v.pipe(v.string(), v.minLength(1))),
  }),
  v.object({ action: v.literal("take_shelter"), from: v.picklist(SHELTER_FROM), cells }),
  v.object({ action: v.literal("fade") }),
]);

const effectSchema = v.variant("effect", [
  v.object({ effect: v.literal("say"), text: v.pipe(v.string(), v.minLength(1)) }),
  v.object({
    effect: v.literal("noise"),
    text: v.pipe(v.string(), v.minLength(1)),
    style: v.optional(noiseStyleSchema),
  }),
]);

const emitSchema = v.object({
  channel: v.pipe(v.string(), v.minLength(1)),
  value: v.picklist(["on", "off"]),
});

const brainSchema = v.object({
  initial: stateName,
  states: v.record(
    stateName,
    v.object({
      onEnter: v.optional(v.array(effectSchema)),
      emit: v.optional(emitSchema),
      walkDurationMs: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1))),
      do: v.array(actionSchema),
    }),
  ),
  transitions: v.array(
    v.object({
      from: v.union([stateName, v.pipe(v.array(stateName), v.minLength(1))]),
      if: ifSchema,
      bind: v.optional(v.record(v.pipe(v.string(), v.minLength(1)), selectorSchema)),
      to: stateName,
    }),
  ),
});

function isCoherent(brain: BrainDef): boolean {
  return !validateBrain(brain).some((issue) => issue.severity === "error");
}

export function brainShapeProblems(raw: unknown): string[] {
  const parsed = v.safeParse(brainSchema, raw);
  if (parsed.success) return [];
  return parsed.issues.map((issue) => {
    const path = v.getDotPath(issue);
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}

const AUTHORED_ONLY = ["traits", "triggers", "let"] as const;

/**
 * A brain carrying any of these is still in its authored form, which
 * `expandBrain` in `./traits` turns into a `BrainDef`. The schema here would
 * strip them and parse the idle states alone, so `resolveBrain` refuses the
 * brain instead.
 */
export function needsExpansion(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null) return false;
  return AUTHORED_ONLY.some((key) => Object.hasOwn(raw, key));
}

export type BrainIssue = {
  severity: "error" | "warn";
  message: string;
};

export function validateBrain(brain: BrainDef): BrainIssue[] {
  const issues: BrainIssue[] = [];
  const names = Object.keys(brain.states);

  if (Object.hasOwn(brain.states, ANY_STATE)) {
    issues.push({ severity: "error", message: `A state cannot be named "${ANY_STATE}".` });
  }
  if (names.length === 0) {
    issues.push({ severity: "error", message: "Add at least one state." });
  }
  if (!brain.initial) {
    issues.push({ severity: "error", message: "Pick an initial state." });
  } else if (!Object.hasOwn(brain.states, brain.initial)) {
    issues.push({
      severity: "error",
      message: `Initial state "${brain.initial}" does not exist.`,
    });
  }

  brain.transitions.forEach((t, i) => {
    for (const name of fromStates(t.from)) {
      if (Object.hasOwn(brain.states, name)) continue;
      issues.push({
        severity: "error",
        message: `Transition ${i + 1}: from "${name}", which is not a state.`,
      });
    }
    if (!Object.hasOwn(brain.states, t.to)) {
      issues.push({
        severity: "error",
        message: `Transition ${i + 1}: goes to "${t.to}", which is not a state.`,
      });
    }
  });

  for (const name of unreachableStates(brain)) {
    issues.push({ severity: "warn", message: `State "${name}" cannot be reached.` });
  }

  return issues;
}

function unreachableStates(brain: BrainDef): string[] {
  const names = Object.keys(brain.states);
  if (!brain.initial || !Object.hasOwn(brain.states, brain.initial)) return [];

  const reached = new Set<string>([brain.initial]);
  for (let grew = true; grew;) {
    grew = false;
    for (const t of brain.transitions) {
      if (!Object.hasOwn(brain.states, t.to) || reached.has(t.to)) continue;
      const canLeave = t.from === ANY_STATE || fromStates(t.from).some((name) => reached.has(name));
      if (canLeave) {
        reached.add(t.to);
        grew = true;
      }
    }
  }
  return names.filter((name) => !reached.has(name));
}

const reachCache = new WeakMap<BrainDef, number>();

export function brainReach(brain: BrainDef): number {
  const cached = reachCache.get(brain);
  if (cached !== undefined) return cached;

  let reach = 0;
  const leaves = brain.transitions.flatMap((transition) => conditionLeaves(transition.if));
  for (const leaf of leaves) {
    if ("cells" in leaf && leaf.cells > reach) reach = leaf.cells;
  }
  reachCache.set(brain, reach);
  return reach;
}

const brainCache = new WeakMap<TileDef, BrainDef | null>();

export function resolveBrain(def: TileDef): BrainDef | null {
  const cached = brainCache.get(def);
  if (cached !== undefined) return cached;

  const raw = def.interactions?.brain;
  const parsed = raw == null || needsExpansion(raw) ? null : v.safeParse(brainSchema, raw);
  const brain =
    parsed?.success && isCoherent(parsed.output as BrainDef) ? (parsed.output as BrainDef) : null;
  brainCache.set(def, brain);
  return brain;
}
