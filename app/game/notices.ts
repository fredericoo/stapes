import { WEATHER_KINDS, type WeatherKind } from "../lib/weather";
import { formatClock, type MinutesOfDay } from "../lib/clock";
import type {
  CraftInteraction,
  ExtractInteraction,
  PlacedReward,
  RewardItem,
} from "../lib/interactions";
import { DEFAULT_CRAFT_VERB, DEFAULT_EXTRACT_VERB } from "../lib/interactions";
import { EQUIP_SLOTS } from "../lib/kit";
import { MASTERIES, MAX_MASTERY, MIN_EARNED_MASTERY, type Mastery } from "../lib/mastery";
import type { Coord, Direction, TileDef } from "../lib/types";
import type { CastRefusal } from "./casting";
import type { InteractionOption } from "./interactionOptions";
import {
  COMMAND_PREFIX,
  COMMAND_USAGE,
  MAX_TILE_COUNT,
  TILE_COMMAND,
  type CommandRefusal,
  type GiveSlot,
} from "./commands";
import type { PathRefusal } from "./pathfinding";

export function masteryNotice(mastery: Mastery, level: number): string {
  return `Your ${mastery} mastery is now ${level}`;
}

export function ratingNotice(rating: number): string {
  return `Your rating is now ${rating}`;
}

export function rewardNotice(
  reward: PlacedReward,
  giver: TileDef,
  tilesById: Record<string, TileDef>,
): string {
  const opening = `You ${verbOf(reward)} ${giver.name}`;
  const items = countedItems(reward.items, tilesById);
  return items.length === 0 ? opening : `${opening} and receive ${items}`;
}

const DEFAULT_REWARD_VERB = "take";

function sentenceVerb(authored: string | undefined, fallback: string): string {
  const verb = authored?.trim();
  if (!verb) return fallback;
  return verb[0].toLowerCase() + verb.slice(1);
}

const DEFAULT_BLOCKED_VERB = "use";

/**
 * Why a click on a blocked thing did nothing. A pull already under way says
 * nothing: its progress is already on screen.
 */
export function blockedNotice(
  option: Pick<InteractionOption, "label" | "name" | "blocked">,
): string | null {
  const blocked = option.blocked;
  if (!blocked || blocked.kind === "working") return null;
  const doing = `${sentenceVerb(option.label, DEFAULT_BLOCKED_VERB)} ${option.name}`;
  if (blocked.kind === "needs") return `You need a rating of ${blocked.rating} to ${doing}`;
  if (blocked.kind === "taken") return `${option.name} is in use`;
  if (blocked.kind === "here") return spawnMarkUnchangedNotice();
  return `You have no room to ${doing}`;
}

function verbOf(reward: PlacedReward): string {
  return sentenceVerb(reward.actionName, DEFAULT_REWARD_VERB);
}

function oneEach(tileIds: readonly string[]): RewardItem[] {
  return tileIds.map((tileId) => ({ tileId, count: 1 }));
}

function countedItems(items: readonly RewardItem[], tilesById: Record<string, TileDef>): string {
  const counted = new Map<string, number>();
  for (const { tileId, count } of items) {
    counted.set(tileId, (counted.get(tileId) ?? 0) + count);
  }
  return [...counted]
    .map(([tileId, count]) => `${count} ${tilesById[tileId]?.name ?? tileId}`)
    .join(", ");
}

export function extractNotice(
  extract: ExtractInteraction,
  worked: TileDef,
  tileIds: readonly string[],
  tilesById: Record<string, TileDef>,
): string {
  const opening = `You ${sentenceVerb(extract.actionName, DEFAULT_EXTRACT_SENTENCE_VERB)} ${worked.name}`;
  if (tileIds.length === 0) return `${opening} and find nothing`;
  return `${opening} and take ${countedItems(oneEach(tileIds), tilesById)}`;
}

export function craftNotice(
  craft: CraftInteraction,
  crafter: TileDef,
  tileIds: readonly string[],
  tilesById: Record<string, TileDef>,
): string {
  const opening = `You ${sentenceVerb(craft.actionName, DEFAULT_CRAFT_SENTENCE_VERB)} at ${crafter.name}`;
  if (tileIds.length === 0) return `${opening} and it comes to nothing`;
  return `${opening} and make ${countedItems(oneEach(tileIds), tilesById)}`;
}

const DEFAULT_CRAFT_SENTENCE_VERB = DEFAULT_CRAFT_VERB.toLowerCase();

const DEFAULT_EXTRACT_SENTENCE_VERB = DEFAULT_EXTRACT_VERB.toLowerCase();

export function otherMasteryNotice(name: string, mastery: Mastery, level: number): string {
  return `${name}'s ${mastery} mastery is now ${level}`;
}

export function castRefusalNotice(refusal: CastRefusal): string | null {
  return refusal === "noTarget" ? "Select a target first" : null;
}

export function commandRefusalNotice(refusal: CommandRefusal): string {
  switch (refusal.kind) {
    case "notAdmin":
      return "Only an administrator can run commands";
    case "unknownCommand":
      return `There is no ${refusal.typed} command`;
    case "badArguments":
      return `Say ${COMMAND_USAGE[refusal.command]}`;
    case "unknownMastery":
      return `No mastery called "${refusal.typed}". Try ${MASTERIES.join(", ")}`;
    case "badLevel":
      return `"${refusal.typed}" is not a mastery between ${MIN_EARNED_MASTERY} and ${MAX_MASTERY}`;
    case "noSuchTarget":
      return `Nobody here answers to "${refusal.typed}"`;
    case "unteachableTarget":
      return `${refusal.name} does not learn`;
    case "badCoordinate":
      return `"${refusal.typed}" is not a coordinate. A number is a cell of the map, +1 and -1 are steps from where you stand`;
    case "badCount":
      return `"${refusal.typed}" is not a count. Write x1 to x${MAX_TILE_COUNT}, and write it before the coordinates`;
    case "unknownTile":
      return `No tile called "${refusal.typed}"`;
    case "spawnMarkerTile":
      return `"${refusal.typed}" marks where the world starts, and there is only ever one`;
    case "nowhereToPlace":
      return "You are not standing anywhere";
    case "noRoom":
      return `Nothing will fit at ${cellName(refusal.at)}`;
    case "badHealth":
      return `"${refusal.typed}" is not a number of hit points. Say a figure, or one with a + or - in front of it`;
    case "badWeather":
      return `"${refusal.typed}" is not a kind of weather. Say ${WEATHER_KINDS.join(", ")} or auto`;
    case "badTime":
      return `"${refusal.typed}" is not a time. Write it like 18:00, from 00:00 to 23:59`;
    case "unharmableTarget":
      return `${refusal.name} has no health to change`;
    case "immuneTarget":
      return `${refusal.name} cannot be ${statusInSentence(refusal.status)}`;
    case "unknownStatus":
      return refusal.known.length === 0
        ? `No status called "${refusal.typed}", and this world authored none`
        : `No status called "${refusal.typed}". Try ${refusal.known.join(", ")}`;
    case "notABody":
      return `"${refusal.typed}" is not a body. Put it down with ${COMMAND_PREFIX}${TILE_COMMAND}`;
    case "playerBody":
      return `${refusal.name} is a player, and leaves the board only by leaving the world`;
    case "notAnItem":
      return `"${refusal.typed}" is not an item. Put it down with ${COMMAND_PREFIX}${TILE_COMMAND}`;
    case "unknownSquare":
      return `"${refusal.typed}" is not a square. Try ${EQUIP_SLOTS.join(", ")}`;
    case "noEquipment":
      return `${refusal.name} has no equipment`;
    case "wrongSquare":
      return refusal.slot === "contents"
        ? `${refusal.item} does not go in a bag`
        : `${refusal.item} does not go in the ${refusal.slot} square`;
    case "squareTaken":
      return `${refusal.name}'s ${refusal.square} square holds ${refusal.holding}`;
    case "noBag":
      return `${refusal.name} has no bag`;
    case "bagFull":
      return `${refusal.name}'s bag is full`;
    case "statusAbsent":
      return `${refusal.name} is not ${statusInSentence(refusal.status)}`;
    case "brainless":
      return `${refusal.name} is not driven by a brain`;
    case "unknownState":
      return `No state called "${refusal.typed}" in ${refusal.name}'s brain. Try ${refusal.known.join(", ")}`;
    case "notADirection":
      return `"${refusal.typed}" is not a direction. Try n, e, s or w`;
    case "notAProjectile":
      return refusal.known.length === 0
        ? `"${refusal.typed}" is not a projectile, and this world authored none`
        : `"${refusal.typed}" is not a projectile. Try ${refusal.known.join(", ")}`;
  }
}

function cellName(at: Coord): string {
  return `${at.x}, ${at.y}, ${at.z}`;
}

export function tileNotice(name: string, at: Coord, count = 1): string {
  const many = count > 1 ? ` ×${count}` : "";
  return `${name}${many} appears at ${cellName(at)}`;
}

export function spawnNotice(name: string, at: Coord, id: string): string {
  return `${tileNotice(name, at)} as ${id}`;
}

export function giveNotice(item: string, slot: GiveSlot, owner: string | null): string {
  const whose = owner === null ? "your" : `${owner}'s`;
  const into = slot === "contents" ? "bag" : `${slot} square`;
  return `${item} appears in ${whose} ${into}`;
}

export function brainNotice(name: string, on: boolean, state: string): string {
  return `${name}'s brain is ${on ? "on" : "off"}, in the ${state} state`;
}

export function fireNotice(projectile: string, from: string | Coord, to: string | Coord): string {
  const named = (end: string | Coord) => (typeof end === "string" ? end : cellName(end));
  return `${projectile} flies from ${named(from)} to ${named(to)}`;
}

export function otherArrivalNotice(name: string, at: Coord): string {
  return `${name} is now at ${cellName(at)}`;
}

/** `name` is null when the author asked where they themselves are. */
export function whereNotice(name: string | null, at: Coord): string {
  return name === null ? `You are at ${cellName(at)}` : `${name} is at ${cellName(at)}`;
}

export function invisibleNotice(on: boolean): string {
  return on
    ? "You are invisible: nobody sees you and no creature notices you"
    : "You are visible again";
}

export function faceNotice(name: string, direction: Direction): string {
  return `${name} turns to face ${DIRECTION_NAMES[direction]}`;
}

const DIRECTION_NAMES: Record<Direction, string> = {
  n: "north",
  e: "east",
  s: "south",
  w: "west",
};

export function despawnNotice(name: string, at: Coord): string {
  return `${name} disappears from ${cellName(at)}`;
}

export function noRoomToLeaveNotice(name: string): string {
  return `There is nowhere to put ${name}`;
}

export function overLimitNotice(verb: string, item: string, overLimit: string): string {
  return `You cannot ${verb.toLowerCase()} ${item} because you are ${overLimit}`;
}

export function noRouteNotice(why: PathRefusal): string {
  switch (why) {
    case "unreachable":
      return "There is no way there from here";
    case "detour":
      return "There is no short way there";
    case "budget":
      return "There is no short way there";
  }
}

const WEATHER_NOTICES: Record<WeatherKind, string> = {
  clear: "The sky is now clear",
  rain: "It is now raining",
  fog: "It is now foggy",
};

export function weatherNotice(weather: WeatherKind | null): string {
  return weather ? WEATHER_NOTICES[weather] : "The weather is now left to itself";
}

export function timeNotice(minutes: MinutesOfDay): string {
  return `It is now ${formatClock(minutes)}`;
}

export function statusAcquiredNotice(name: string): string {
  return `You are ${statusInSentence(name)}`;
}

export function statusInSentence(name: string): string {
  return name.toLowerCase();
}

export function otherStatusNotice(name: string, status: string): string {
  return `${name} is ${statusInSentence(status)}`;
}

export function statusRemovedNotice(status: string): string {
  return `You are no longer ${statusInSentence(status)}`;
}

export function otherStatusRemovedNotice(name: string, status: string): string {
  return `${name} is no longer ${statusInSentence(status)}`;
}

export function spawnMarkNotice(): string {
  return "You will respawn here.";
}

export function spawnMarkUnchangedNotice(): string {
  return "You already respawn here.";
}

export function statusesClearedNotice(): string {
  return "Nothing is on you now.";
}

export function healthNotice(hp: number, maxHp: number): string {
  return `${hp}/${maxHp} health.`;
}
