import type { TileDef } from "../app/lib/types";
import { beastTile, stackBeasts } from "./beast-sheet";
import { writePreview } from "./quadruped-caster";
import { writeTileset } from "./tileset-output";
import {
  CAVE_OLM,
  FROST_MOTH,
  GLASS_SCORPION,
  PEAT_MAN,
  REED_HERON,
  WILD_BEASTS,
} from "./wild-beasts-model";

const TILESET_ID = "wild-beasts";
const PREY = { type: "slot", data: { name: "prey" } };
const creature = { kind: "battler", attributes: {}, lightPassing: true, affectedByGravity: true };

const bite = (name: string, mastery: string, damage: number, statuses: object[] = []) => ({
  type: "weapon",
  name,
  damage,
  def: 0,
  accuracy: 84,
  variance: 45,
  spd: 46,
  reach: { cells: 1.5, height: 2 },
  mastery,
  ...(statuses.length ? { statuses } : {}),
});

const bag = (contents: object[]) => [{ slot: "bag", tileId: "basic-bag", chance: 100, contents }];

/**
 * Stands in the shallows without moving, and stabs whatever comes to the
 * water's edge beside it. It keeps to water (`movesOn`), so it never follows
 * anybody up the bank.
 */
const HERON_BRAIN = {
  initial: "standing",
  states: {
    standing: {
      do: [
        { action: "wait", ms: 4000 },
        { action: "walk_n_steps", steps: 1 },
      ],
    },
    stabbing: {
      onEnter: [{ effect: "noise", text: "KRANK" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "stabbing", target: "prey", calm: 5 } },
    {
      trait: "hunts-on-sight",
      with: {
        prey: ["player", "rat", "rabbit"],
        within: 2,
        fight: "stabbing",
        target: "prey",
        calm: 5,
      },
    },
    { trait: "returns-home", with: { leash: 8, pace: 400 } },
  ],
};

const HERON_BATTLER = {
  baseHp: 18,
  masteries: { sharp: 16, arcane: 8, toughness: 10, agility: 22 },
  naturalWeapon: bite("Dagger beak", "sharp", 4),
  sight: { up: 0, down: 0 },
  elements: ["water"],
  kit: bag([
    { tileId: "essence-water", chance: 2 },
    { tileId: "raw-meat", chance: 50 },
  ]),
};

/** Lies still under the sun and goes for anybody who comes within a few cells, stinging to poison and hold them. */
const SCORPION_BRAIN = {
  initial: "basking",
  states: {
    basking: {
      do: [
        { action: "wait", ms: 3000 },
        { action: "walk_n_steps", steps: 2 },
      ],
    },
    stinging: {
      onEnter: [{ effect: "noise", text: "tik tik" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "stinging", target: "prey", calm: 8 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 3, fight: "stinging", target: "prey", calm: 8 },
    },
    { trait: "returns-home", with: { leash: 10, pace: 300 } },
  ],
};

const SCORPION_BATTLER = {
  baseHp: 34,
  masteries: { sharp: 26, arcane: 12, toughness: 30, agility: 14 },
  naturalWeapon: bite("Sting", "sharp", 5, [
    { id: "poison", chance: 40, fromMs: 20000, toMs: 60000 },
    { id: "paralysed", chance: 12, fromMs: 1500, toMs: 2500 },
  ]),
  sight: { up: 0, down: 0 },
  elements: ["fire"],
  immuneTo: ["poison", "burned"],
  kit: bag([{ tileId: "essence-fire", chance: 3 }]),
};

/** Flits about the snow as the bat does, and dives at whoever it sees, chilling them. */
const MOTH_BRAIN = {
  initial: "flitting",
  states: {
    flitting: { walkDurationMs: 160, do: [{ action: "walk_n_steps", steps: 4 }] },
    diving: {
      onEnter: [{ effect: "noise", text: "fff" }],
      do: [
        { action: "attack", of: PREY },
        { action: "step_toward", of: PREY, allowDrops: true },
        { action: "hold" },
      ],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: { drops: true } },
    {
      trait: "predator",
      with: {
        fight: "diving",
        prey: ["player"],
        within: 7,
        calm: 12,
        leash: 14,
        drops: true,
        target: "prey",
        pace: 160,
      },
    },
    { trait: "unsticks", with: { pace: 160 } },
  ],
};

const MOTH_BATTLER = {
  baseHp: 12,
  masteries: { sharp: 10, arcane: 16, toughness: 8, agility: 30 },
  naturalWeapon: bite("Frost dust", "sharp", 2, [{ id: "chilled", chance: 30 }]),
  sight: { up: 1, down: 1 },
  elements: ["water"],
  kit: bag([{ tileId: "essence-water", chance: 3 }]),
};

/** Wades slowly through the bog and grips whoever it reaches, as the drowned sailor walks the shore. */
const PEAT_BRAIN = {
  initial: "wading",
  states: {
    wading: { walkDurationMs: 800, do: [{ action: "walk_n_steps", steps: 2 }] },
    gripping: {
      onEnter: [{ effect: "noise", text: "hhhrrr" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    {
      trait: "predator",
      with: {
        fight: "gripping",
        prey: ["player"],
        within: 6,
        calm: 12,
        leash: 12,
        target: "prey",
        pace: 800,
      },
    },
  ],
};

const PEAT_BATTLER = {
  baseHp: 40,
  masteries: { blunt: 24, arcane: 18, toughness: 32, agility: 10 },
  naturalWeapon: bite("Peat grip", "blunt", 5, [
    { id: "dazed", chance: 10, fromMs: 1500, toMs: 2500 },
  ]),
  sight: { up: 0, down: 0 },
  elements: ["nature"],
  immuneTo: ["poison", "food-poisoning"],
  kit: bag([
    { tileId: "essence-nature", chance: 3 },
    { tileId: "bone", chance: 60 },
  ]),
};

/**
 * Blind: it sees nobody, comes to any sound it hears and bites whatever it
 * touches when it gets there.
 */
const OLM_BRAIN = {
  initial: "drifting",
  states: {
    drifting: {
      walkDurationMs: 500,
      do: [
        { action: "wait", ms: 2000 },
        { action: "walk_n_steps", steps: 2 },
      ],
    },
    biting: {
      onEnter: [{ effect: "noise", text: "snap" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "fights-back", with: { fight: "biting", target: "prey", calm: 6 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 1, fight: "biting", target: "prey", calm: 6 },
    },
    {
      trait: "investigates-noises",
      with: { within: 10, lose: 14, patience: 12000, wander: 2, pace: 300 },
    },
    { trait: "returns-home", with: { leash: 12, pace: 500 } },
  ],
};

const OLM_BATTLER = {
  baseHp: 24,
  masteries: { sharp: 18, arcane: 12, toughness: 16, agility: 14 },
  naturalWeapon: bite("Bite", "sharp", 4),
  sight: { up: 0, down: 0 },
  elements: ["water"],
  kit: bag([
    { tileId: "essence-water", chance: 3 },
    { tileId: "raw-meat", chance: 40 },
  ]),
};

const { sheet, tops } = stackBeasts(WILD_BEASTS);
const topOf = (id: string) => tops[WILD_BEASTS.findIndex((beast) => beast.id === id)]!;

/** The frost moth's cold light, on every frame it is drawn with. */
const MOTH_LIGHT = { radius: 3, intensity: 0.8, color: "#affcdb" };

function lit(tile: TileDef): TileDef {
  const light = (sprites: Record<string, { frames: { light?: object }[] }> | undefined) => {
    for (const facing of Object.values(sprites ?? {})) {
      for (const frame of facing.frames) frame.light = MOTH_LIGHT;
    }
  };
  light(tile.sprites as never);
  light(tile.states?.moving?.sprites as never);
  return tile;
}

/**
 * The drawings, and what a new tile starts with: each creature's brain,
 * battler and respawn are authored in `tiles.json` once they exist, and a
 * re-run leaves those alone.
 */
const tiles: TileDef[] = [
  beastTile(TILESET_ID, REED_HERON, topOf(REED_HERON.id), {
    ...creature,
    height: 3,
    swims: true,
    movesOn: ["water"],
    walkable: false,
    walkDurationMs: 300,
    interactions: {
      brain: HERON_BRAIN,
      battler: HERON_BATTLER,
      respawn: { fromMs: 90000, toMs: 200000 },
    },
  } as Partial<TileDef>),
  beastTile(TILESET_ID, GLASS_SCORPION, topOf(GLASS_SCORPION.id), {
    ...creature,
    height: 1,
    walkDurationMs: 220,
    interactions: {
      brain: SCORPION_BRAIN,
      battler: SCORPION_BATTLER,
      respawn: { fromMs: 120000, toMs: 240000 },
    },
  } as Partial<TileDef>),
  lit(
    beastTile(
      TILESET_ID,
      FROST_MOTH,
      topOf(FROST_MOTH.id),
      {
        ...creature,
        height: 2,
        affectedByGravity: false,
        walkable: false,
        walkDurationMs: 120,
        interactions: {
          brain: MOTH_BRAIN,
          battler: MOTH_BATTLER,
          respawn: { fromMs: 120000, toMs: 240000 },
        },
      } as Partial<TileDef>,
      true,
    ),
  ),
  beastTile(TILESET_ID, PEAT_MAN, topOf(PEAT_MAN.id), {
    ...creature,
    height: 3,
    swims: true,
    walkable: false,
    walkDurationMs: 550,
    interactions: {
      brain: PEAT_BRAIN,
      battler: PEAT_BATTLER,
      respawn: { fromMs: 180000, toMs: 300000 },
    },
  } as Partial<TileDef>),
  beastTile(TILESET_ID, CAVE_OLM, topOf(CAVE_OLM.id), {
    ...creature,
    height: 1,
    swims: true,

    walkDurationMs: 260,
    interactions: {
      brain: OLM_BRAIN,
      battler: OLM_BATTLER,
      respawn: { fromMs: 120000, toMs: 240000 },
    },
  } as Partial<TileDef>),
];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, WILD_BEASTS);
} else {
  await writeTileset(TILESET_ID, "Wild beasts", sheet, tiles);
}
