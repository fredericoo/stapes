import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import {
  type Beast,
  FACINGS,
  FRAME_PX,
  facingFrames,
  paintBeast,
  posesOf,
  walkOf,
  writePreview,
} from "./quadruped-caster";
import { BOAR, RACCOON, WOLF } from "./forest-beasts-model";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "forest-beasts";

const PREY = { type: "slot", data: { name: "prey" } };

/**
 * The boar roots about its patch and leaves people alone unless they come
 * within a few cells, when it goes for them. A target that backs off past
 * three cells gets charged, as the bear charges, and the charge leaves it
 * winded so it cannot charge again at once.
 */
export const BOAR_BRAIN = {
  initial: "rooting",
  states: {
    rooting: {
      do: [
        { action: "wait", ms: 1500 },
        { action: "walk_n_steps", steps: 2 },
      ],
    },
    goring: {
      onEnter: [{ effect: "noise", text: "GRUNT", style: "shake" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
    charging: {
      band: "danger",
      do: [{ action: "cast", spell: 1 }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  triggers: [
    {
      band: "danger",
      if: {
        combinator: "and",
        rules: [
          { cond: "out_of_range", of: PREY, cells: 3 },
          { cond: "in_los", of: PREY, cells: 8 },
          { combinator: "and", not: true, rules: [{ cond: "status", id: "winded" }] },
        ],
      },
      to: "charging",
    },
  ],
  transitions: [{ from: "charging", if: { cond: "after", ms: 0 }, to: "goring" }],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "goring", target: "prey", calm: 10 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 3, fight: "goring", target: "prey", calm: 10 },
    },
    {
      trait: "eats-when-hungry",
      with: { food: ["apple", "berry", "rotten-apple", "stale-berry"], cry: "snf" },
    },
    { trait: "forages", with: { bush: ["bush"], berry: "berry" } },
    { trait: "returns-home", with: { leash: 12 } },
    { trait: "unsticks", with: {} },
  ],
};

/** Between the rat (Sharp 4, Toughness 3) and the wolf (Sharp 30, Toughness 22), and slower and heavier than either. */
export const BOAR_BATTLER = {
  baseHp: 24,
  masteries: { blunt: 18, arcane: 4, toughness: 22, agility: 10 },
  naturalWeapon: {
    type: "weapon",
    name: "Tusks",
    damage: 3,
    def: 0,
    accuracy: 82,
    variance: 40,
    spd: 42,
    reach: { cells: 1.5, height: 2 },
    mastery: "blunt",
  },
  sight: { up: 0, down: 0 },
  immuneTo: ["food-poisoning"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "boar-tusk", chance: 70 },
        { tileId: "raw-meat", chance: 100 },
        { tileId: "raw-meat", chance: 40 },
        { tileId: "skin", chance: 50 },
      ],
    },
  ],
  spells: [
    {
      type: "stone",
      name: "Charge",
      effect: {
        kind: "bolt",
        on: "caster",
        statuses: [
          { id: "charging", chance: 100 },
          { id: "winded", chance: 100 },
        ],
      },
      cooldownMs: 10000,
      sound: "snort",
    },
  ],
};

/**
 * The raccoon is a thief, not a fighter: it goes for any food it sees lying
 * about, picks bushes, and runs from anybody rated past it. A player weaker
 * than that it turns on when hit, and it gives up a fight once it is hurt.
 */
export const RACCOON_BRAIN = {
  initial: "snuffling",
  states: {
    snuffling: { do: [{ action: "walk_n_steps", steps: 3 }] },
    sniffing: { do: [{ action: "walk_n_steps", steps: 1 }] },
    scratching: {
      onEnter: [{ effect: "noise", text: "hsss" }],
      do: [
        { action: "attack", of: PREY },
        { action: "step_toward", of: PREY, allowDrops: true },
        { action: "hold" },
      ],
    },
  },
  transitions: [
    { from: "snuffling", if: { cond: "stuck" }, to: "sniffing" },
    { from: "sniffing", if: { cond: "after", ms: 900 }, to: "snuffling" },
  ],
  traits: [
    {
      trait: "flees-the-stronger",
      with: { threats: ["player"], sight: 6, below: 16, cry: "chrr!" },
    },
    { trait: "flees-when-hurt", with: { threat: "prey", below: 30, near: 8, cry: "eek" } },
    { trait: "fights-back", with: { fight: "scratching", target: "prey", calm: 8 } },
    { trait: "scavenges", with: { cry: "chitter" } },
    { trait: "forages", with: { bush: ["bush"], berry: "berry" } },
    { trait: "returns-home", with: { leash: 12 } },
  ],
};

/** A step above the rat in every mastery, and quick: hard to hit more than hard-hitting. */
export const RACCOON_BATTLER = {
  baseHp: 10,
  masteries: { sharp: 9, arcane: 3, toughness: 8, agility: 26 },
  naturalWeapon: {
    type: "weapon",
    name: "Claws",
    damage: 2,
    def: 0,
    accuracy: 82,
    variance: 60,
    spd: 56,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
  },
  sight: { up: 1, down: 1 },
  immuneTo: ["food-poisoning"],
  kit: [
    { slot: "offhand", tileId: "bread", chance: 10 },
    { slot: "weapon", tileId: "apple", chance: 10 },
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "raccoon-tail", chance: 70 },
        { tileId: "skin", chance: 20 },
      ],
    },
  ],
};

function tileOf<P extends string>(
  beast: Beast<P>,
  firstRow: number,
  fields: Partial<TileDef>,
): TileDef {
  return {
    id: beast.id,
    name: beast.name,
    type: "directional",
    kind: "battler",
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    lightPassing: true,
    affectedByGravity: true,
    walkable: false,
    sprites: facingFrames(firstRow, [0], beast.stepMs * 2),
    states: { moving: { sprites: facingFrames(firstRow, walkOf(beast), beast.stepMs) } },
    ...fields,
  } as TileDef;
}

const tiles = [
  tileOf(BOAR, 0, {
    height: 2,
    walkDurationMs: 170,
    interactions: {
      brain: BOAR_BRAIN,
      battler: BOAR_BATTLER,
      respawn: { fromMs: 150000, toMs: 300000 },
    },
  } as Partial<TileDef>),
  tileOf(RACCOON, FACINGS.length, {
    height: 1,
    walkDurationMs: 150,
    swims: true,
    interactions: {
      brain: RACCOON_BRAIN,
      battler: RACCOON_BATTLER,
      respawn: { fromMs: 90000, toMs: 180000 },
    },
  } as Partial<TileDef>),
  tileOf(WOLF, 2 * FACINGS.length, { height: 2, walkDurationMs: 140 } as Partial<TileDef>),
];

const BEASTS = [BOAR, RACCOON, WOLF] as Beast<string>[];

const sheet = new PNG({
  width: Math.max(...BEASTS.map((beast) => posesOf(beast).length)) * FRAME_PX,
  height: BEASTS.length * FACINGS.length * FRAME_PX,
});
sheet.data.fill(0);
BEASTS.forEach((beast, b) => paintBeast(sheet, beast, b * FACINGS.length));

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, BEASTS);
} else {
  await writeTileset(TILESET_ID, "Forest beasts", sheet, tiles);
}
