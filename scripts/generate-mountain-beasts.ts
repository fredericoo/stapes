import type { TileDef } from "../app/lib/types";
import { beastTile, stackBeasts } from "./beast-sheet";
import { RIDGE_GOAT } from "./goat-model";
import { type Beast, writePreview } from "./quadruped-caster";
import { writeTileset } from "./tileset-output";

const TILESET_ID = "mountain-beasts";
const PREY = { type: "slot", data: { name: "prey" } };
const BEASTS = [RIDGE_GOAT] as Beast<string>[];

/**
 * Grazes, and charges anyone who comes close the way the boar does: a rush
 * that leaves it winded, then butting at close range.
 */
const GOAT_BRAIN = {
  initial: "grazing",
  states: {
    grazing: {
      walkDurationMs: 320,
      do: [
        { action: "wait", ms: 2000 },
        { action: "walk_n_steps", steps: 2 },
      ],
    },
    butting: {
      onEnter: [{ effect: "noise", text: "MEHHH", style: "shake" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
    charging: {
      band: "danger",
      walkDurationMs: 110,
      do: [{ action: "cast", spell: 1 }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  triggers: [
    {
      band: "danger",
      if: {
        combinator: "and",
        rules: [
          { cond: "out_of_range", of: PREY, cells: 2 },
          { cond: "in_los", of: PREY, cells: 7 },
          { combinator: "and", not: true, rules: [{ cond: "status", id: "winded" }] },
        ],
      },
      to: "charging",
    },
  ],
  transitions: [{ from: "charging", if: { cond: "after", ms: 0 }, to: "butting" }],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "butting", target: "prey", calm: 10 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 4, fight: "butting", target: "prey", calm: 10 },
    },
    { trait: "returns-home", with: { leash: 12, pace: 320 } },
    { trait: "unsticks", with: { pace: 320 } },
  ],
};

const GOAT_BATTLER = {
  baseHp: 28,
  masteries: { blunt: 22, arcane: 6, toughness: 20, agility: 24 },
  naturalWeapon: {
    type: "weapon",
    name: "Horns",
    damage: 4,
    def: 0,
    accuracy: 82,
    variance: 40,
    spd: 44,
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
        { tileId: "raw-meat", chance: 100 },
        { tileId: "skin", chance: 50 },
        { tileId: "wool", chance: 40 },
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
      cooldownMs: 9000,
      sound: "snort",
    },
  ],
};

const { sheet, tops } = stackBeasts(BEASTS);

/** What a new tile starts with; its brain, battler and respawn are authored in `tiles.json` once it exists. */
const tiles: TileDef[] = [
  beastTile(TILESET_ID, RIDGE_GOAT, tops[0]!, {
    kind: "battler",
    attributes: {},
    lightPassing: true,
    affectedByGravity: true,
    walkable: false,
    height: 2,
    walkDurationMs: 160,
    interactions: {
      brain: GOAT_BRAIN,
      battler: GOAT_BATTLER,
      respawn: { fromMs: 150000, toMs: 300000 },
    },
  } as Partial<TileDef>),
];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, BEASTS);
} else {
  await writeTileset(TILESET_ID, "Mountain beasts", sheet, tiles);
}
