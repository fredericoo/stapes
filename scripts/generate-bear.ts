import type { TileDef } from "../app/lib/types";
import { BEAR } from "./bear-model";
import { beastTile, stackBeasts } from "./beast-sheet";
import { type Beast, writePreview } from "./quadruped-caster";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "bear";

const FED = { cond: "status", id: "fed" };
const HUNGRY = { combinator: "and", not: true, rules: [FED] };
const AT_DEN = { cond: "in_range", of: { type: "home" }, cells: 2 };
const PREY = { type: "slot", data: { name: "prey" } };

/** Fed left at which the bear stops eating what it can see; raw meat gives 90 to 240 seconds. */
const FULL_MS = 240000;

/**
 * The den is where the bear was placed. Fed, it walks back there and sleeps
 * until the status runs out; hungry, it hunts and forages inside its leash.
 * `sleeps` holds at `rest`, above the `need` that food fires at, so a fed
 * bear in its den does not get up for a meal it can see.
 */
const BRAIN = {
  initial: "lumbering",
  states: {
    lumbering: { do: [{ action: "walk_n_steps", steps: 2 }] },
    mauling: {
      onEnter: [{ effect: "noise", text: "*ROAR*" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
    denning: {
      band: "errand",
      do: [
        { action: "step_toward", of: { type: "home" } },
        { action: "step_random" },
        { action: "hold" },
      ],
    },
  },
  triggers: [
    {
      band: "errand",
      if: {
        combinator: "and",
        rules: [FED, { cond: "out_of_range", of: { type: "home" }, cells: 2 }],
      },
      to: "denning",
    },
  ],
  transitions: [
    { from: "denning", if: AT_DEN, to: "lumbering" },
    { from: "denning", if: HUNGRY, to: "lumbering" },
  ],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "mauling", target: "prey", calm: 14 } },
    {
      trait: "hunts-on-sight",
      with: {
        prey: ["player", "deer", "rabbit"],
        within: 8,
        fight: "mauling",
        target: "prey",
        calm: 14,
        when: HUNGRY,
      },
    },
    {
      trait: "eats-when-hungry",
      with: {
        food: ["raw-meat", "cooked-meat", "apple", "berry", "apple-pie", "bread", "cheese"],
        full: FULL_MS,
        urge: "danger",
        cry: "snf",
      },
    },
    { trait: "forages", with: { bush: ["bush"], berry: "berry", when: HUNGRY } },
    {
      trait: "sleeps",
      with: { while: { combinator: "and", rules: [FED, AT_DEN] }, spell: 1 },
    },
    { trait: "returns-home", with: { leash: 24 } },
    { trait: "unsticks", with: {} },
  ],
};

/** A step under the cave troll (100 hit points, Blunt 60, Toughness 66, 9 damage), and nature where it is fire. */
const BATTLER = {
  baseHp: 90,
  masteries: { sharp: 54, arcane: 6, toughness: 58, agility: 10 },
  naturalWeapon: {
    type: "weapon",
    name: "Claws",
    damage: 8,
    def: 0,
    accuracy: 82,
    variance: 30,
    spd: 34,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
  },
  sight: { up: 1, down: 1 },
  elements: ["nature"],
  immuneTo: ["food-poisoning"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "raw-meat", chance: 100 },
        { tileId: "raw-meat", chance: 50 },
        { tileId: "skin", chance: 80 },
      ],
    },
  ],
  spells: [
    {
      type: "stone",
      name: "Curl up",
      effect: { kind: "bolt", on: "caster", statuses: [{ id: "sleep", chance: 100 }] },
      cooldownMs: 1000,
    },
  ],
};

const { sheet } = stackBeasts([BEAR] as Beast<string>[]);
const bear = beastTile(TILESET_ID, BEAR, 0, {
  height: 3,
  kind: "battler",
  attributes: {},
  lightPassing: true,
  affectedByGravity: true,
  walkable: false,
  walkDurationMs: 280,
  interactions: { brain: BRAIN, battler: BATTLER, respawn: { fromMs: 240000, toMs: 420000 } },
} as Partial<TileDef>);

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, [BEAR] as Beast<string>[]);
} else {
  await writeTileset(TILESET_ID, "Bear", sheet, [bear]);
}
