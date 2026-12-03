import {
  leavesFrom,
  type BrainConditionDef,
  type BrainDef,
  type BrainStateDef,
  type Selector,
} from "../lib/brain";
import { SPEAKER_SELECTOR as SPEAKER } from "../lib/brain";
import { withinHours } from "../lib/clock";
import { WEATHER_KINDS, type ShelterFrom, type WeatherKind } from "../lib/weather";
import { conditionLeaves, isConditionGroup, type ConditionNode } from "../lib/conditions";
import { BRAIN_TICK_MS } from "./constants";

/**
 * `every_turn`: the brain goes round the loop, one state change a turn, while
 * nothing around it changes. `threshold`: it goes round while one distance
 * moves back and forth by a single cell, which is what a body stepping does.
 */
export type OscillationKind = "every_turn" | "threshold";

export type OscillationStep = {
  from: string;
  to: string;
  /** Index into `brain.transitions` of the row that takes this step. */
  row: number;
};

export type Oscillation = {
  kind: OscillationKind;
  steps: OscillationStep[];
  /** One world in which the loop runs, as readable facts. */
  witness: string[];
};

export const MAX_LOOP_STATES = 4;

/** Beyond every authored distance, standing for "far away or gone". */
const FAR = 10_000;

/** A loop in which a distance may change by this much between its turns is still a loop. */
const THRESHOLD_SLACK = 1;

type Edge = { from: string; to: string; row: number };

type Value = number | boolean | string;

type Var = { key: string; domain: readonly Value[]; describe(value: Value): string };

type Read = (key: string) => Value;

type Model = {
  vars: Map<string, Var>;
  leafVars(leaf: BrainConditionDef): string[];
  test(leaf: BrainConditionDef, at: Read): boolean;
};

/**
 * Every loop of up to `MAX_LOOP_STATES` states a brain can be driven round,
 * with a world that drives it. The check runs on the table a world runs, after
 * traits are expanded, and knows nothing about any creature: each condition is
 * read as a fact about distances, health, the hour or a yes-or-no, and a loop
 * is reported when one set of facts makes every step of it the row the brain
 * would take first.
 */
export function brainOscillations(brain: BrainDef): Oscillation[] {
  const model = buildModel(brain);
  const found: Oscillation[] = [];
  const live = (path: Edge[]) => drive(brain, model, path, THRESHOLD_SLACK) !== null;
  for (const loop of loopsOf(brain, live)) {
    const steady = drive(brain, model, loop, 0);
    if (steady) {
      found.push({ kind: "every_turn", steps: loop, witness: steady });
      continue;
    }
    const wobbling = drive(brain, model, loop, THRESHOLD_SLACK);
    if (wobbling) found.push({ kind: "threshold", steps: loop, witness: wobbling });
  }
  return found;
}

export function describeOscillation(o: Oscillation): string {
  const path = [...o.steps.map((step) => step.from), o.steps[0]!.from].join(" → ");
  const how =
    o.kind === "every_turn"
      ? "changes state every turn while nothing around it changes"
      : "changes state every time a distance moves by one cell";
  return `${path} ${how}, when ${o.witness.join(", ")}`;
}

/**
 * Loops are built only along `live` paths: steps that no one world can take
 * one after another cannot be taken in any loop that contains them.
 */
function loopsOf(brain: BrainDef, live: (path: Edge[]) => boolean): Edge[][] {
  const names = Object.keys(brain.states);
  const order = new Map(names.map((name, i) => [name, i]));
  const edgesFrom = new Map<string, Edge[]>();
  for (const name of names) {
    const edges: Edge[] = [];
    brain.transitions.forEach((t, row) => {
      if (!leavesFrom(t.from, name) || t.to === name) return;
      if (!Object.hasOwn(brain.states, t.to)) return;
      const edge = { from: name, to: t.to, row };
      if (live([edge])) edges.push(edge);
    });
    edgesFrom.set(name, edges);
  }

  const loops: Edge[][] = [];
  const walk = (start: string, path: Edge[], on: Set<string>) => {
    const at = path.length === 0 ? start : path.at(-1)!.to;
    for (const edge of edgesFrom.get(at) ?? []) {
      if (edge.to === start && path.length + 1 >= 2) {
        loops.push([...path, edge]);
        continue;
      }
      if (on.has(edge.to) || path.length + 1 >= MAX_LOOP_STATES) continue;
      if (order.get(edge.to)! < order.get(start)!) continue;
      const next = [...path, edge];
      if (path.length > 0 && !live(next)) continue;
      on.add(edge.to);
      walk(start, next, on);
      on.delete(edge.to);
    }
  };
  for (const name of names) walk(name, [], new Set([name]));
  return loops;
}

/**
 * One search for a world that drives the whole loop. A step holds when every
 * row the brain would try before its own fails and its own row holds; a row
 * back to the state it leaves counts, because it matches, changes nothing and
 * stops the rows below it.
 *
 * Each variable keeps the set of values still possible for it, and a branch
 * splits a set by whether one condition holds, so a distance compared with
 * ten thresholds costs two branches at a time rather than ten. Under `slack`,
 * each step reads its own copy of every distance to a body, and the copies
 * must fit within `slack` of each other; everything else is one value for the
 * whole loop.
 */
function drive(brain: BrainDef, model: Model, loop: Edge[], slack: number): string[] | null {
  const goals: { node: ConditionNode<BrainConditionDef>; step: number; want: boolean }[] = [];
  const shadows: typeof goals = [];
  loop.forEach((edge, step) => {
    for (let row = 0; row <= edge.row; row++) {
      const t = brain.transitions[row]!;
      if (!leavesFrom(t.from, edge.from)) continue;
      if (row === edge.row) goals.push({ node: t.if, step, want: true });
      else shadows.push({ node: t.if, step, want: false });
    }
  });
  goals.push(...shadows);

  const canStick = loop.map(({ from }) => mayStick(brain.states[from]!));
  /**
   * A loop through a state that casts a spell cannot need that spell ready on
   * another of its turns: the cast starts a cooldown, and a cooldown outlasts
   * a turn.
   */
  const spent = new Set(
    loop.flatMap(({ from }) =>
      brain.states[from]!.do.flatMap((action) =>
        action.action === "cast" ? [`ready:${action.spell}`] : [],
      ),
    ),
  );
  const copied = (key: string) => isLocal(key) || (slack > 0 && isDistance(key));
  const scoped = (key: string, step: number) => (copied(key) ? `${key}@${step}` : key);

  const sets = new Map<string, readonly Value[]>();
  const copies = new Map<string, Set<string>>();

  const allowed = (key: string, step: number): readonly Value[] => {
    const own = sets.get(scoped(key, step));
    if (own) return own;
    if ((key === STUCK && !canStick[step]) || spent.has(key)) return NEVER;
    return model.vars.get(key)!.domain;
  };

  const readLeaf = (leaf: BrainConditionDef, step: number): boolean | undefined => {
    const keys = model.leafVars(leaf);
    const options = keys.map((key) => allowed(key, step));
    const pick = new Map<string, Value>();
    let sawTrue = false;
    let sawFalse = false;
    const each = (i: number) => {
      if (sawTrue && sawFalse) return;
      if (i === keys.length) {
        if (model.test(leaf, (key) => pick.get(key)!)) sawTrue = true;
        else sawFalse = true;
        return;
      }
      for (const value of options[i]!) {
        pick.set(keys[i]!, value);
        each(i + 1);
      }
    };
    each(0);
    return sawTrue && sawFalse ? undefined : sawTrue;
  };

  const read = (node: ConditionNode<BrainConditionDef>, step: number): boolean | undefined => {
    if (!isConditionGroup(node)) return readLeaf(node, step);
    let unknown = false;
    let held: boolean = node.combinator === "and";
    for (const rule of node.rules) {
      const r = read(rule, step);
      if (r === undefined) unknown = true;
      else if (node.combinator === "and" && !r) {
        held = false;
        unknown = false;
        break;
      } else if (node.combinator === "or" && r) {
        held = true;
        unknown = false;
        break;
      }
    }
    if (unknown) return undefined;
    return node.not ? !held : held;
  };

  const windowOf = (sets: readonly (readonly Value[])[]): number | null => {
    const starts = [...new Set(sets.flat() as number[])].sort((a, b) => a - b);
    for (const v of starts) {
      if (sets.every((set) => (set as number[]).some((n) => n >= v && n <= v + slack))) return v;
    }
    return null;
  };

  const restrict = (key: string, step: number, values: readonly Value[]): (() => void) | null => {
    const k = scoped(key, step);
    const before = sets.get(k);
    sets.set(k, values);
    const undo = () => (before ? sets.set(k, before) : sets.delete(k));
    if (!(slack > 0 && isDistance(key))) return undo;
    const group = copies.get(key) ?? new Set<string>();
    const added = !group.has(k);
    group.add(k);
    copies.set(key, group);
    const undoAll = () => {
      undo();
      if (added) group.delete(k);
    };
    if (windowOf([...group].map((c) => sets.get(c)!)) === null) {
      undoAll();
      return null;
    }
    return undoAll;
  };

  const undecided = (
    node: ConditionNode<BrainConditionDef>,
    step: number,
  ): BrainConditionDef | null => {
    for (const leaf of conditionLeaves(node)) if (readLeaf(leaf, step) === undefined) return leaf;
    return null;
  };

  const branches = (leaf: BrainConditionDef, step: number): [string, readonly Value[]][] => {
    const keys = model.leafVars(leaf).filter((key) => allowed(key, step).length > 1);
    if (keys.length === 1) {
      const key = keys[0]!;
      const fixed = (other: string) => allowed(other, step)[0]!;
      const holds = (value: Value) =>
        model.test(leaf, (other) => (other === key ? value : fixed(other)));
      const options = allowed(key, step);
      return [
        [key, options.filter(holds)],
        [key, options.filter((value) => !holds(value))],
      ];
    }
    const key = keys.reduce((a, b) => (allowed(a, step).length <= allowed(b, step).length ? a : b));
    return allowed(key, step).map((value) => [key, [value]]);
  };

  const solve = (g: number): boolean => {
    if (g === goals.length) return true;
    const { node, step, want } = goals[g]!;
    const now = read(node, step);
    if (now === want) return solve(g + 1);
    if (now !== undefined) return false;
    const leaf = undecided(node, step)!;
    for (const [key, values] of branches(leaf, step)) {
      if (values.length === 0) continue;
      const undo = restrict(key, step, values);
      if (!undo) continue;
      if (solve(g)) return true;
      undo();
    }
    return false;
  };
  if (!solve(0)) return null;

  const facts: string[] = [];
  for (const [key, v] of model.vars) {
    if (isLocal(key)) continue;
    if (copied(key)) {
      const group = [...(copies.get(key) ?? [])].map((c) => sets.get(c)!);
      if (group.length === 0) continue;
      const from = windowOf(group)!;
      const picks = group.map((set) =>
        (set as number[]).find((n) => n >= from && n <= from + slack)!,
      );
      const seen = [...new Set(picks)].sort((a, b) => a - b);
      facts.push(seen.map((n) => v.describe(n)).join(" then "));
      continue;
    }
    const set = sets.get(key);
    if (set) facts.push(v.describe(set[0]!));
  }
  return facts;
}

const STUCK = "local:stuck";

const NEVER: readonly Value[] = [false];

/**
 * `stuck` is what the state's own actions left behind on the turn before, and
 * it is set only when every one of them failed: a list ending in `hold`, which
 * cannot fail, never leaves its body stuck.
 */
function mayStick(state: BrainStateDef): boolean {
  return state.do.length > 0 && !state.do.some((action) => action.action === "hold");
}

const isLocal = (key: string) => key.startsWith("local:");
/**
 * Only a distance to another body wobbles on its own: a home, a spot, a thing
 * or a shelter stays put, and the state that walks to it closes the distance.
 */
const isDistance = (key: string) => key.startsWith("distance:") && !FIXED.test(key);

const FIXED = /^distance:(home|spot:|thing:|shelter )/;

/**
 * Slots are filled by `bind`, so a slot and every selector ever bound into it
 * are taken to name the same body: the troll's `prey` is whoever attacked it or
 * whoever it saw nearest, and a distance to one is a distance to the other.
 */
function selectorKeys(brain: BrainDef): (selector: Selector) => string {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    const up = parent.get(key);
    if (up === undefined || up === key) return key;
    const root = find(up);
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (ra.startsWith("slot:") && !rb.startsWith("slot:")) parent.set(ra, rb);
    else parent.set(rb, ra);
  };
  for (const t of brain.transitions) {
    for (const [slot, selector] of Object.entries(t.bind ?? {})) {
      union(rawKey(selector), `slot:${slot}`);
    }
  }
  return (selector) => find(rawKey(selector));
}

function rawKey(selector: Selector): string {
  if (selector.type === "slot") return `slot:${selector.data.name}`;
  if (selector.type === "nearest" || selector.type === "thing") {
    return `${selector.type}:${[...selector.data.tileIds].sort().join(",")}`;
  }
  if (selector.type === "spot") return `spot:${selector.data.name}`;
  return selector.type;
}

function buildModel(brain: BrainDef): Model {
  const rawKeyOf = selectorKeys(brain);
  const selectorKey = new WeakMap<Selector, string>();
  const keyOf = (selector: Selector) => {
    let key = selectorKey.get(selector);
    if (key === undefined) {
      key = rawKeyOf(selector);
      selectorKey.set(selector, key);
    }
    return key;
  };
  const factKeys = new WeakMap<BrainConditionDef, string>();
  const factOf = (leaf: BrainConditionDef) => {
    let key = factKeys.get(leaf);
    if (key === undefined) {
      key = `fact:${factKey(leaf.cond === "heard" || leaf.cond === "heard_noise" ? { ...leaf, cells: 0 } : leaf, keyOf)}`;
      factKeys.set(leaf, key);
    }
    return key;
  };
  const leaves = brain.transitions.flatMap((t) => conditionLeaves(t.if));

  const cuts = new Map<string, Set<number>>();
  const cut = (key: string, ...values: number[]) => {
    const set = cuts.get(key) ?? new Set<number>();
    values.forEach((n) => set.add(n));
    cuts.set(key, set);
  };
  for (const leaf of leaves) {
    switch (leaf.cond) {
      case "in_range":
      case "out_of_range":
      case "in_los":
      case "out_of_los":
        cut(`distance:${keyOf(leaf.of)}`, leaf.cells, leaf.cells + 1);
        break;
      case "health":
        cut("health", leaf.atMostPercent, leaf.atMostPercent + 1);
        break;
      case "status":
        if (leaf.atLeastMs !== undefined && leaf.atLeastMs > 0) {
          cut(`status:${leaf.id}`, leaf.atLeastMs - 1, leaf.atLeastMs);
        }
        break;
      case "attacked":
        if (leaf.withinMs !== undefined) cut("blow", leaf.withinMs, leaf.withinMs + 1);
        break;
      case "shelter_near":
        cut(`distance:shelter from ${leaf.from}`, leaf.cells, leaf.cells + 1);
        break;
      case "heard":
      case "heard_noise":
        cut(`distance:${keyOf(SPEAKER)}`, leaf.cells, leaf.cells + 1);
        break;
      case "time_of_day":
        cut("hour", leaf.fromHour, leaf.toHour, (leaf.toHour + 23) % 24);
        break;
      case "below_level":
        cut("level", leaf.level, leaf.level - 1);
        break;
      default:
        break;
    }
  }

  const vars = new Map<string, Var>();
  const numeric = (key: string, extra: number[], describe: (n: number) => string) => {
    if (vars.has(key)) return;
    const domain = [...new Set([...(cuts.get(key) ?? []), ...extra])].sort((a, b) => a - b);
    vars.set(key, { key, domain, describe: (value) => describe(value as number) });
  };
  const flag = (key: string, describe: (on: boolean) => string) => {
    if (!vars.has(key)) {
      vars.set(key, {
        key,
        domain: [false, true],
        describe: (value) => describe(value as boolean),
      });
    }
  };

  const skyVars = () => {
    if (!vars.has("sky")) {
      vars.set("sky", { key: "sky", domain: WEATHER_KINDS, describe: (k) => `${String(k)} sky` });
    }
    flag("open", (on) => (on ? "under open sky" : "under cover"));
    return ["sky", "open"];
  };

  const varsOf = new WeakMap<BrainConditionDef, string[]>();
  const leafVars = (leaf: BrainConditionDef): string[] => {
    const known = varsOf.get(leaf);
    if (known) return known;
    const found = leafVarsOf(leaf);
    varsOf.set(leaf, found);
    return found;
  };

  const leafVarsOf = (leaf: BrainConditionDef): string[] => {
    switch (leaf.cond) {
      case "after":
        return [];
      case "stuck":
        flag(STUCK, (on) => (on ? "stuck" : "not stuck"));
        return [STUCK];
      case "in_range":
      case "out_of_range": {
        const key = `distance:${keyOf(leaf.of)}`;
        numeric(key, [0, FAR], (n) => distanceFact(keyOf(leaf.of), n));
        return [key];
      }
      case "in_los":
      case "out_of_los": {
        const key = `distance:${keyOf(leaf.of)}`;
        numeric(key, [0, FAR], (n) => distanceFact(keyOf(leaf.of), n));
        const sight = `sight:${keyOf(leaf.of)}`;
        flag(sight, (on) => `${keyOf(leaf.of)} ${on ? "in sight" : "out of sight"}`);
        return [key, sight];
      }
      case "health":
        numeric("health", [100], (n) => `health at ${n}%`);
        return ["health"];
      case "status": {
        const key = `status:${leaf.id}`;
        numeric(key, [-1, 0], (n) => (n < 0 ? `no ${leaf.id}` : `${leaf.id} with ${n}ms left`));
        return [key];
      }
      case "attacked":
        numeric("blow", [0, FAR], (n) =>
          n === 0 ? "struck this turn" : n >= FAR ? "never struck" : `struck ${n}ms ago`,
        );
        return ["blow"];
      case "weather":
      case "under_sky":
        return skyVars();
      case "shelter_near": {
        const key = `distance:shelter from ${leaf.from}`;
        numeric(key, [0, FAR], (n) =>
          n >= FAR ? `no shelter from ${leaf.from}` : `shelter from ${leaf.from} ${n} cells away`,
        );
        return [...skyVars(), key];
      }
      case "time_of_day":
        numeric("hour", [0], (n) => `hour ${n}`);
        return ["hour"];
      case "below_level":
        numeric("level", [], (n) => `on level ${n}`);
        return ["level"];
      case "spell_ready":
        flag(`ready:${leaf.spell}`, (on) => `spell ${leaf.spell} ${on ? "ready" : "cooling"}`);
        return [`ready:${leaf.spell}`];
      case "heard":
      case "heard_noise": {
        const speaker = `distance:${keyOf(SPEAKER)}`;
        numeric(speaker, [0, FAR], (n) => distanceFact(keyOf(SPEAKER), n));
        const key = `fact:${factKey({ ...leaf, cells: 0 }, keyOf)}`;
        flag(key, (on) => `${on ? "" : "not "}${factKey({ ...leaf, cells: 0 }, keyOf)}`);
        return [key, speaker];
      }
      default: {
        const key = `fact:${factKey(leaf, keyOf)}`;
        flag(key, (on) => `${on ? "" : "not "}${factKey(leaf, keyOf)}`);
        return [key];
      }
    }
  };

  for (const leaf of leaves) leafVars(leaf);

  const test = (leaf: BrainConditionDef, at: Read): boolean => {
    switch (leaf.cond) {
      case "after":
        return leaf.ms <= BRAIN_TICK_MS;
      case "stuck":
        return at(STUCK) === true;
      case "in_range":
        return (at(`distance:${keyOf(leaf.of)}`) as number) <= leaf.cells;
      case "out_of_range":
        return (at(`distance:${keyOf(leaf.of)}`) as number) > leaf.cells;
      case "in_los":
      case "out_of_los": {
        const seen =
          (at(`distance:${keyOf(leaf.of)}`) as number) <= leaf.cells &&
          at(`sight:${keyOf(leaf.of)}`) === true;
        return leaf.cond === "in_los" ? seen : !seen;
      }
      case "health":
        return (at("health") as number) <= leaf.atMostPercent;
      case "status": {
        const left = at(`status:${leaf.id}`) as number;
        return left >= 0 && (leaf.atLeastMs === undefined || left >= leaf.atLeastMs);
      }
      case "attacked":
        return leaf.withinMs === undefined
          ? at("blow") === 0
          : (at("blow") as number) <= leaf.withinMs;
      case "weather":
        return (leaf.overhead === true ? at("sky") : onCell(at)) === leaf.is;
      case "under_sky":
        return at("open") === true;
      case "shelter_near":
        return (
          !exposedTo(leaf.from, at) ||
          (at(`distance:shelter from ${leaf.from}`) as number) <= leaf.cells
        );
      case "time_of_day":
        return withinHours((at("hour") as number) * 60, leaf.fromHour, leaf.toHour);
      case "below_level":
        return (at("level") as number) < leaf.level;
      case "spell_ready":
        return at(`ready:${leaf.spell}`) === true;
      case "heard":
      case "heard_noise":
        return (
          at(factOf(leaf)) === true && (at(`distance:${keyOf(SPEAKER)}`) as number) <= leaf.cells
        );
      default:
        return at(factOf(leaf)) === true;
    }
  };

  return { vars, leafVars, test };
}

/** Rain needs open sky to reach a cell, as `weatherOn` decides; fog reaches it either way. */
function onCell(at: Read): WeatherKind {
  const sky = at("sky") as WeatherKind;
  return sky === "rain" && at("open") !== true ? "clear" : sky;
}

function exposedTo(from: ShelterFrom, at: Read): boolean {
  return from === "sky" ? at("open") === true : onCell(at) === from;
}

function distanceFact(who: string, n: number): string {
  return n >= FAR ? `${who} far away or gone` : `${who} ${n} cells away`;
}

function factKey(leaf: BrainConditionDef, keyOf: (s: Selector) => string): string {
  const { cond, ...rest } = leaf;
  const parts = Object.entries(rest)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${isSelectorLike(v) ? keyOf(v) : JSON.stringify(v)}`);
  return parts.length === 0 ? cond : `${cond}(${parts.join(", ")})`;
}

function isSelectorLike(value: unknown): value is Selector {
  return typeof value === "object" && value !== null && "type" in value;
}
