import { NOISE_STYLES } from "./noiseStyle";
import {
  ATTACKER_SELECTOR,
  MAX_HEALTH_PERCENT,
  MAX_HOUR_OF_DAY,
  MAX_SEARCH_NODES,
  nearest,
  thing,
  type BrainActionDef,
  type BrainConditionDef,
  type BrainEffectDef,
} from "./brain";
import { SHELTER_FROM, WEATHER_KINDS } from "./weather";
import { PLAYER_TILE_ID } from "../game/constants";
import { CHASE_MAX_NODES, REFUGE_MAX_NODES } from "../game/pathfinding";

export type ParamSpec =
  | {
      key: string;
      kind: "number";
      label: string;
      min?: number;
      max?: number;
      optional?: boolean;
    }
  | { key: string; kind: "boolean"; label: string }
  | { key: string; kind: "selector"; label: string }
  | { key: string; kind: "speaker"; label: string }
  | { key: string; kind: "text"; label: string; optional?: boolean }
  | { key: string; kind: "status"; label: string }
  | { key: string; kind: "ground"; label: string }
  | { key: string; kind: "aim"; label: string; spell: string }
  | { key: string; kind: "spell"; label: string }
  | {
      key: string;
      kind: "choice";
      label: string;
      options: readonly string[];
      /** Offered as `auto` first; picking it leaves the key out. */
      optional?: boolean;
    }
  | {
      key: string;
      kind: "tile";
      label: string;
      optional?: boolean;
      tiles: TileFilter;
    };

export type TileFilter = "item" | "consumable";

type CatalogEntry<T> = {
  label: string;
  hint: string;
  params: ParamSpec[];
  make: () => T;
};

export const DEFAULT_SELECTOR = nearest(PLAYER_TILE_ID);

export const DEFAULT_RATED_BELOW = 15;

export const DEFAULT_THING = thing(PLAYER_TILE_ID);

const DEFAULT_SHELTER_CELLS = 12;

const SEARCH_PARAM: ParamSpec = {
  key: "search",
  kind: "number",
  label: "search",
  min: 1,
  max: MAX_SEARCH_NODES,
  optional: true,
};

const CHASE_SEARCH_HINT = `Search is how many cells it may look through for a way, ${CHASE_MAX_NODES} when left empty; more finds longer ways round, such as up a ramp, and costs the server more when there is none.`;

export const CONDITIONS: Record<BrainConditionDef["cond"], CatalogEntry<BrainConditionDef>> = {
  after: {
    label: "after",
    hint: "This long has passed in the current state. With a to ms, the wait is drawn from that range each time the state is entered.",
    params: [
      { key: "ms", kind: "number", label: "ms", min: 0 },
      { key: "toMs", kind: "number", label: "to ms", min: 0, optional: true },
    ],
    make: () => ({ cond: "after", ms: 1000 }),
  },
  in_range: {
    label: "in range",
    hint: "Somebody is within this many cells.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "in_range", of: DEFAULT_SELECTOR, cells: 3 }),
  },
  out_of_range: {
    label: "out of range",
    hint: "Nobody is within this many cells — the exact complement of in range.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "out_of_range", of: DEFAULT_SELECTOR, cells: 3 }),
  },
  in_los: {
    label: "in sight",
    hint: "Within this many cells and in plain view — no full-height wall in between.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "in_los", of: DEFAULT_SELECTOR, cells: 5 }),
  },
  out_of_los: {
    label: "out of sight",
    hint: "Too far, behind something, or gone — the exact complement of in sight.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "out_of_los", of: DEFAULT_SELECTOR, cells: 5 }),
  },
  heard: {
    label: "heard",
    hint: "Somebody within this many cells said something containing these letters. Fires once per thing said. Narrow it by voice to tell the one you are talking to from a passer-by.",
    params: [
      { key: "text", kind: "text", label: "text" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
      { key: "los", kind: "boolean", label: "must see them" },
      { key: "from", kind: "speaker", label: "from" },
    ],
    make: () => ({ cond: "heard", text: "ps", cells: 5, los: true }),
  },
  heard_noise: {
    label: "heard noise",
    hint: "Something within this many cells made a sound. Leave the text empty for any sound at all. Goes round corners — sound always does. Bind the speaker selector to remember what made it.",
    params: [
      { key: "text", kind: "text", label: "text", optional: true },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "heard_noise", cells: 8 }),
  },
  attacked: {
    label: "attacked",
    hint: "Somebody swung at this creature since its last turn, or within this many ms when a time is given. Its `not` with a time is a creature that only breaks off once the blows have stopped. Bind the attacker selector to remember who.",
    params: [{ key: "withinMs", kind: "number", label: "within ms", min: 0, optional: true }],
    make: () => ({ cond: "attacked" }),
  },
  other_attacked: {
    label: "other attacked",
    hint: "Somebody swung at the chosen body since the last round, and it is within this many cells. Bind the attacker selector to remember who.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "other_attacked", of: DEFAULT_SELECTOR, cells: 8 }),
  },
  witnessed: {
    label: "witnessed",
    hint: "Somebody struck a body this names since the last round, in plain view within this many cells. A nearest body counts every body on its tiles, not only the nearest, so it reads as one of the town was hit. Bind the attacker selector to remember who struck.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "witnessed", of: DEFAULT_SELECTOR, cells: 8 }),
  },
  alerted: {
    label: "alerted",
    hint: "Somebody near this body reported a culprit since its last turn. Bind the attacker selector to remember who was reported.",
    params: [],
    make: () => ({ cond: "alerted" }),
  },
  stuck: {
    label: "stuck",
    hint: "Every action in this state failed last turn. A state ending in hold can never be stuck.",
    params: [],
    make: () => ({ cond: "stuck" }),
  },
  talking: {
    label: "talking",
    hint: "This body's dialog has a partner. Use it to stand still for a conversation, and its not to wander off after.",
    params: [],
    make: () => ({ cond: "talking" }),
  },
  in_harm: {
    label: "standing in harm",
    hint: "The tile under this body would give it a bad status it is not immune to, such as a flame's burn. Pair it with a random step, which never lands on a flame it is not immune to, nor on a portal.",
    params: [],
    make: () => ({ cond: "in_harm" }),
  },
  weather: {
    label: "weather",
    hint: "This weather is on the cell this body stands on. Rain is only on a cell with nothing overhead, inside an area rain reaches; fog is on every cell its area reaches from ground level up; clear is neither. With overhead, asks what the sky above is doing whatever stands in between, so rain overhead still holds under a roof: that is how a body knows to stay there.",
    params: [
      { key: "is", kind: "choice", label: "is", options: WEATHER_KINDS },
      { key: "overhead", kind: "boolean", label: "overhead" },
    ],
    make: () => ({ cond: "weather", is: "rain" }),
  },
  under_sky: {
    label: "under the sky",
    hint: "Nothing on any level above this body's cell closes it off from the sky, whatever the weather. Its not is under a roof, a bridge or the ground. A tree covers only its own cell, so the ground beside it is under the sky. Pair it with time of day to keep a body out of the daylight, and with take shelter from sky to walk it under cover.",
    params: [],
    make: () => ({ cond: "under_sky" }),
  },
  shelter_near: {
    label: "shelter near",
    hint: "This body is out of what it shelters from, or it can walk in at most this many steps to a cell that is: under a roof or a bridge, down a hole, into a cave, or for a weather past the edge of the area it reaches. Sky is on every cell under the sky, so shelter from sky is anywhere covered. Pair it with take shelter, given the same from and cells.",
    params: [
      { key: "from", kind: "choice", label: "from", options: SHELTER_FROM },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ cond: "shelter_near", from: "rain", cells: DEFAULT_SHELTER_CELLS }),
  },
  status: {
    label: "status",
    hint: "This body is under a named condition, with at least this long left. Leave the time at zero to ask only whether it is running. Its `not` is how hunger is authored — a wolf with no fed left, or none at all.",
    params: [
      { key: "id", kind: "status", label: "status" },
      { key: "atLeastMs", kind: "number", label: "at least ms", min: 0 },
    ],
    make: () => ({ cond: "status", id: "fed" }),
  },
  health: {
    label: "health",
    hint: "This body is down to this share of its hit points or below. A share rather than a number of points, so half is half on a rat and on a troll. Its `not` is a creature that only fights while it is fresh.",
    params: [
      {
        key: "atMostPercent",
        kind: "number",
        label: "at most %",
        min: 0,
        max: MAX_HEALTH_PERCENT,
      },
    ],
    make: () => ({ cond: "health", atMostPercent: 33 }),
  },
  spell_ready: {
    label: "spell ready",
    hint: "This body has the spell and it is not cooling down. Put it on the way into a state that is there to cast, or the state is entered again every turn the spell cannot be cast.",
    params: [{ key: "spell", kind: "spell", label: "spell" }],
    make: () => ({ cond: "spell_ready", spell: 1 }),
  },
  time_of_day: {
    label: "time of day",
    hint: "The world's clock is at or past the first hour and before the second. A window whose start is later than its end runs through midnight, so 19 to 5 is the night. Equal hours never hold, and their not always does.",
    params: [
      { key: "fromHour", kind: "number", label: "from hour", min: 0, max: MAX_HOUR_OF_DAY },
      { key: "toHour", kind: "number", label: "to hour", min: 0, max: MAX_HOUR_OF_DAY },
    ],
    make: () => ({ cond: "time_of_day", fromHour: 19, toHour: 4 }),
  },
  below_level: {
    label: "below level",
    hint: "This body is standing on a level lower than this one. Level 0 is the surface, so below 0 is underground and its not is under the sky.",
    params: [{ key: "level", kind: "number", label: "level" }],
    make: () => ({ cond: "below_level", level: 0 }),
  },
  rated_below: {
    label: "rated below",
    hint: "The body this names has a rating (its ⭐) under this number. Pair it with in sight of the nearest player to speak to a newcomer and nobody else. A body that is gone, or is a thing, is never rated below anything.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "rating", kind: "number", label: "rating", min: 0 },
    ],
    make: () => ({ cond: "rated_below", of: DEFAULT_SELECTOR, rating: DEFAULT_RATED_BELOW }),
  },
  rated_below_self: {
    label: "rated below me",
    hint: "The body this names has a rating (its ⭐) under this body's own. Pair it with in sight of the nearest player to hunt only those it can beat. A body that is gone, or is a thing, is never rated below anything.",
    params: [{ key: "of", kind: "selector", label: "of" }],
    make: () => ({ cond: "rated_below_self", of: DEFAULT_SELECTOR }),
  },
  rated_at_most_self: {
    label: "rated at most over me",
    hint: "The body this names has a rating (its ⭐) no more than this much above this body's own, so 0 is anything up to its equal. Its not is a body too strong to take on. A body that is gone, or is a thing, is never rated at most anything.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "over", kind: "number", label: "over by at most", min: 0 },
    ],
    make: () => ({ cond: "rated_at_most_self", of: DEFAULT_SELECTOR, over: 0 }),
  },
  wanted_player: {
    label: "wanted player",
    hint: "The body this names is a player on the town's wanted list for a crime somebody reported. A creature on the list does not count, so a guard can stand its ground against a wanted player and still run from a wanted cyclops.",
    params: [{ key: "of", kind: "selector", label: "of" }],
    make: () => ({ cond: "wanted_player", of: DEFAULT_SELECTOR }),
  },
  unreachable: {
    label: "unreachable",
    hint: `The body this names is somewhere this body has no way to walk to and stand beside: across water it will not wade, up a ledge it cannot climb, or further round than a chase goes. Asks the route a step toward them would take, so give it the same search as that step. A body that is gone is never unreachable. ${CHASE_SEARCH_HINT}`,
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "allowDrops", kind: "boolean", label: "allow drops" },
      SEARCH_PARAM,
    ],
    make: () => ({ cond: "unreachable", of: DEFAULT_SELECTOR }),
  },
  carrying: {
    label: "carrying",
    hint: "There is something in this body's bag. Leave the tile empty for anything at all. A body with no bag carries nothing.",
    params: [
      {
        key: "tileId",
        kind: "tile",
        label: "tile",
        optional: true,
        tiles: "item",
      },
    ],
    make: () => ({ cond: "carrying" }),
  },
};

export const ACTIONS: Record<BrainActionDef["action"], CatalogEntry<BrainActionDef>> = {
  hold: {
    label: "hold",
    hint: "Stand still, successfully. The usual last line.",
    params: [],
    make: () => ({ action: "hold" }),
  },
  step_random: {
    label: "step random",
    hint: "Step to a random walkable neighbour, never onto a flame it is not immune to or a portal, nor into water unless the body swims, nor off the tiles it moves on. Fails when hemmed in.",
    params: [{ key: "allowDrops", kind: "boolean", label: "allow drops" }],
    make: () => ({ action: "step_random" }),
  },
  step_toward: {
    label: "step toward",
    hint: `Walk a route to a target, round slow ground when that is quicker and round water unless the body swims, and only over the tiles it moves on. Fails once beside them, or with no way there. ${CHASE_SEARCH_HINT}`,
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "allowDrops", kind: "boolean", label: "allow drops" },
      SEARCH_PARAM,
    ],
    make: () => ({ action: "step_toward", of: DEFAULT_SELECTOR }),
  },
  step_away_from: {
    label: "step away from",
    hint: `Open the distance to a target, keeping out of water unless the body swims, and to the tiles it moves on. Fails when cornered. Search is how many cells it may look through for somewhere to run, ${REFUGE_MAX_NODES} when left empty.`,
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "allowDrops", kind: "boolean", label: "allow drops" },
      SEARCH_PARAM,
    ],
    make: () => ({ action: "step_away_from", of: DEFAULT_SELECTOR }),
  },
  attack_range: {
    label: "attack range",
    hint: `Walk up until the body's weapon can reach the target, and no closer: beside it for a melee weapon, as far out as it shoots for a bow. Backs off inside a bow's minimum range, walks up when out of reach or behind a wall. Fails once in reach, so put the attack on the next line. ${CHASE_SEARCH_HINT}`,
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "allowDrops", kind: "boolean", label: "allow drops" },
      SEARCH_PARAM,
    ],
    make: () => ({ action: "attack_range", of: DEFAULT_SELECTOR }),
  },
  wait: {
    label: "wait",
    hint: "Stand still for a stretch, then hand its turn to the next line.",
    params: [{ key: "ms", kind: "number", label: "ms", min: 0 }],
    make: () => ({ action: "wait", ms: 1000 }),
  },
  walk_n_steps: {
    label: "walk n steps",
    hint: "Wander a bounded distance, then hand its turn to the next line.",
    params: [
      { key: "steps", kind: "number", label: "steps", min: 1 },
      { key: "allowDrops", kind: "boolean", label: "allow drops" },
    ],
    make: () => ({ action: "walk_n_steps", steps: 3 }),
  },
  attack: {
    label: "attack",
    hint: "Swing at a target in an adjacent cell. Fails when out of reach, still recovering, or aimed at something with no hit points.",
    params: [{ key: "of", kind: "selector", label: "of" }],
    make: () => ({ action: "attack", of: DEFAULT_SELECTOR }),
  },
  report: {
    label: "report",
    hint: "Puts the body this names on the town's wanted list for five minutes, and alerts every creature within this many cells to it. The wanted selector finds whoever is on the list. Fails on a body that is gone or on itself.",
    params: [
      { key: "of", kind: "selector", label: "of" },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ action: "report", of: ATTACKER_SELECTOR, cells: 8 }),
  },
  cast: {
    label: "cast",
    hint: "Cast one of this body's own spells, by its position on the Spells tab. Holds the line for as long as the bar takes. Fails on a position it has no spell at, one still cooling, a caster short of what it asks, or a target out of reach. A spell that lands on its caster takes no target. With no target, a spell that needs one fails, except a conjure, which lands in front of the caster, or fills its shape around the caster when it has one.",
    params: [
      { key: "spell", kind: "spell", label: "spell" },
      { key: "of", kind: "aim", label: "at", spell: "spell" },
    ],
    make: () => ({ action: "cast", spell: 1 }),
  },
  extract: {
    label: "extract",
    hint: "Work a thing beside it for what it is made of. Holds the line for as long as the pull takes. Fails on anything that is not a thing, is out of reach, is spent, or will not fit in the bag.",
    params: [{ key: "of", kind: "selector", label: "of" }],
    make: () => ({ action: "extract", of: DEFAULT_THING }),
  },
  switch: {
    label: "switch",
    hint: "Flip a thing next to it to the tile its switch names, as a player opening a door or lighting a lamp does. Fails on anything that is not a thing, has no switch, is not in one of the eight cells around it, or would not fit once flipped.",
    params: [{ key: "of", kind: "selector", label: "of" }],
    make: () => ({ action: "switch", of: DEFAULT_THING }),
  },
  consume: {
    label: "consume",
    hint: "Eat or drink. Out of the bag by default — leave the tile empty for the first consumable in there — or off the ground by naming a thing beside it, which is what a wolf does with a carcass.",
    params: [
      { key: "of", kind: "ground", label: "off the ground" },
      {
        key: "tileId",
        kind: "tile",
        label: "tile",
        optional: true,
        tiles: "consumable",
      },
    ],
    make: () => ({ action: "consume" }),
  },
  take_shelter: {
    label: "take shelter",
    hint: "Walk to the nearest cell out of this weather, or for sky the nearest covered cell, that is at most this many steps away. Succeeds once on such a cell, so nothing below it runs while the body stands there. Fails with no such cell in reach.",
    params: [
      { key: "from", kind: "choice", label: "from", options: SHELTER_FROM },
      { key: "cells", kind: "number", label: "cells", min: 0 },
    ],
    make: () => ({ action: "take_shelter", from: "rain", cells: DEFAULT_SHELTER_CELLS }),
  },
  fade: {
    label: "fade",
    hint: "Leave the board at the end of this turn, as if it was never there: no remains, and nothing it carried is dropped. A body with a respawn point comes back after its respawn delay, inside the point's hours if it has any.",
    params: [],
    make: () => ({ action: "fade" }),
  },
};

export const EFFECTS: Record<BrainEffectDef["effect"], CatalogEntry<BrainEffectDef>> = {
  say: {
    label: "say",
    hint: "A speech bubble over the creature's head, once on entry. Named as its speaker — use noise for anything that is not language. {slot} becomes the name of whoever is in that slot.",
    params: [{ key: "text", kind: "text", label: "text" }],
    make: () => ({ effect: "say", text: "hello" }),
  },
  noise: {
    label: "noise",
    hint: "A sound the room heard, once on entry — hissing, barking, a rustle. Written where it happened, with nobody's name on it. {slot} becomes the name of whoever is in that slot. Style is how the word moves; auto reads it from the text, so ROAR is loud and sss is wavy. Write the noise itself as an onomatopoeia (ROAR, squeak), never an action between asterisks.",
    params: [
      { key: "text", kind: "text", label: "text" },
      { key: "style", kind: "choice", label: "style", options: NOISE_STYLES, optional: true },
    ],
    make: () => ({ effect: "noise", text: "sss" }),
  },
};

export const CONDITION_NAMES = Object.keys(CONDITIONS) as BrainConditionDef["cond"][];
export const ACTION_NAMES = Object.keys(ACTIONS) as BrainActionDef["action"][];
export const EFFECT_NAMES = Object.keys(EFFECTS) as BrainEffectDef["effect"][];
