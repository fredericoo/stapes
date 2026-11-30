import type { TileDef } from "../app/lib/types";
import { CELL_SIZE } from "../app/lib/types";
import { beastTile, stackBeasts } from "./beast-sheet";
import {
  CINDER_TOAD,
  DUNE_VULTURE,
  FIRE_BEASTS,
  SALAMANDER_HATCHLING,
  SALAMANDER_MATRIARCH,
} from "./fire-beasts-model";
import { normalise, type Vec3 } from "./limb-caster";
import { castModel } from "./model-caster";
import { writePreview } from "./quadruped-caster";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "fire-beasts";
const PREY = { type: "slot", data: { name: "prey" } };
const creature = { kind: "battler", attributes: {}, lightPassing: true, affectedByGravity: true };

const EGG_LIGHT = normalise([-0.5, 0.45, 0.75]);
const EGG_CENTRE: Vec3 = [4, 4, 2.1];
const EGG_RADII: Vec3 = [1.6, 1.6, 2.1];
/** The shadow of what is growing inside, seen through the shell on its lit side. */
const EMBRYO: Vec3 = [3.4, 4.5, 2.6];

/**
 * A salamander egg standing on its end: amber, lit from the south-west like
 * everything else, with the dark curl of the young one showing through the
 * shell, and a dark edge all round as the creatures have.
 */
function castEgg(): Int16Array {
  const size = 2 * CELL_SIZE;
  const pixels = castModel(
    {
      sample: (p: Vec3, scale: number) => {
        const q: Vec3 = [p[0] / scale, p[1] / scale, p[2] / scale];
        const d = q.map((v, i) => (v - EGG_CENTRE[i]!) / EGG_RADII[i]!) as Vec3;
        if (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 > 1) return null;
        const embryo = Math.hypot(...q.map((v, i) => v - EMBRYO[i]!)) < 1.05;
        return { normal: normalise(d.map((v, i) => v / EGG_RADII[i]!) as Vec3), embryo };
      },
      shade: ({ normal, embryo }: { normal: Vec3; embryo: boolean }) => {
        if (embryo) return 12;
        const lit = normal[0] * EGG_LIGHT[0] + normal[1] * EGG_LIGHT[1] + normal[2] * EGG_LIGHT[2];
        return lit > 0.45 ? 19 : lit > -0.4 ? 17 : 12;
      },
    },
    { spritePx: size, groundPx: CELL_SIZE, topPx: 5 },
  );
  const out = pixels.slice();
  const filled = (u: number, v: number) =>
    u >= 0 && v >= 0 && u < size && v < size && pixels[v * size + u]! >= 0;
  for (let n = 0; n < pixels.length; n++) {
    const u = n % size;
    const v = Math.floor(n / size);
    if (filled(u, v)) continue;
    if (filled(u - 1, v) || filled(u + 1, v) || filled(u, v - 1) || filled(u, v + 1)) out[n] = 0;
  }
  return out;
}

const EGG_CELLS = 2;
const { sheet, tops, freeCellRow } = stackBeasts(FIRE_BEASTS, EGG_CELLS);
castEgg().forEach((index, n) => {
  if (index < 0) return;
  const size = EGG_CELLS * CELL_SIZE;
  paint(sheet, n % size, freeCellRow * CELL_SIZE + Math.floor(n / size), index);
});

const topOf = (id: string) => tops[FIRE_BEASTS.findIndex((beast) => beast.id === id)]!;

/**
 * Circles over the waste on the bat's wings and drops on whatever is already
 * weak, eating anything dead it sees lying about between times.
 */
const VULTURE_BRAIN = {
  initial: "circling",
  states: {
    circling: { walkDurationMs: 200, do: [{ action: "walk_n_steps", steps: 5 }] },
    tearing: {
      onEnter: [{ effect: "noise", text: "KRAAK" }],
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
    { trait: "fights-back", with: { fight: "tearing", target: "prey", calm: 12 } },
    {
      trait: "hunts-the-weaker",
      with: { prey: ["player"], within: 10, below: 14, fight: "tearing", target: "prey", calm: 14 },
    },
    { trait: "scavenges", with: { food: ["raw-meat", "rotten-meat"], cry: "krk", pace: 200 } },
    { trait: "returns-home", with: { leash: 16, pace: 200 } },
  ],
};

const VULTURE_BATTLER = {
  baseHp: 26,
  masteries: { sharp: 22, arcane: 10, toughness: 16, agility: 30 },
  naturalWeapon: {
    type: "weapon",
    name: "Hooked beak",
    damage: 4,
    def: 0,
    accuracy: 84,
    variance: 50,
    spd: 46,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
  },
  sight: { up: 1, down: 1 },
  elements: ["fire"],
  immuneTo: ["food-poisoning"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-fire", chance: 2 },
        { tileId: "raw-meat", chance: 60 },
        { tileId: "bone", chance: 40 },
      ],
    },
  ],
};

/** Sits still between hops, and hops at whatever comes close; anything that touches it is burned. */
const TOAD_BRAIN = {
  initial: "squatting",
  states: {
    squatting: {
      do: [
        { action: "wait", ms: 2500 },
        { action: "walk_n_steps", steps: 1 },
      ],
    },
    scorching: {
      onEnter: [{ effect: "noise", text: "BRRUP" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "scorching", target: "prey", calm: 8 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 3, fight: "scorching", target: "prey", calm: 8 },
    },
    { trait: "returns-home", with: { leash: 8, pace: 400 } },
  ],
};

const TOAD_BATTLER = {
  baseHp: 18,
  masteries: { fist: 16, arcane: 14, toughness: 20, agility: 12 },
  naturalWeapon: {
    type: "weapon",
    name: "Searing tongue",
    damage: 3,
    def: 0,
    accuracy: 82,
    variance: 40,
    spd: 44,
    reach: { cells: 1.5, height: 2 },
    mastery: "fist",
    statuses: [{ id: "burned", chance: 25 }],
  },
  sight: { up: 0, down: 0 },
  elements: ["fire"],
  immuneTo: ["burned"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [{ tileId: "essence-fire", chance: 4 }],
    },
  ],
};

/** Lies by her clutch and lets things pass, but fights anyone who comes within a few cells of it or strikes one of her young. */
const MATRIARCH_BRAIN = {
  initial: "basking",
  states: {
    basking: { do: [{ action: "hold" }] },
    biting: {
      onEnter: [{ effect: "noise", text: "HHHAAH" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "biting", target: "prey", calm: 8 } },
    {
      trait: "defends-its-own",
      with: { ward: ["salamander-hatchling"], seen: 8, calm: 8, leash: 6, cry: "HHHAAH" },
    },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 3, fight: "biting", target: "prey", calm: 8 },
    },
    { trait: "returns-home", with: { leash: 6, pace: 400 } },
  ],
};

const MATRIARCH_BATTLER = {
  baseHp: 120,
  masteries: { sharp: 40, arcane: 30, toughness: 46, agility: 16 },
  naturalWeapon: {
    type: "weapon",
    name: "Burning bite",
    damage: 7,
    def: 0,
    accuracy: 86,
    variance: 40,
    spd: 40,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
    statuses: [{ id: "burned", chance: 25 }],
  },
  sight: { up: 0, down: 0 },
  elements: ["fire"],
  immuneTo: ["burned"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-fire", chance: 6 },
        { tileId: "salamander-egg", chance: 30 },
        { tileId: "bone", chance: 100 },
      ],
    },
  ],
};

/** Keeps near where it hatched and runs from anything bigger than itself, biting only when cornered. */
const HATCHLING_BRAIN = {
  initial: "scurrying",
  states: {
    scurrying: { walkDurationMs: 260, do: [{ action: "walk_n_steps", steps: 2 }] },
    nipping: {
      onEnter: [{ effect: "noise", text: "hah!" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "flees-the-stronger", with: { threats: ["player"], sight: 5, cry: "hh!", below: 99 } },
    { trait: "fights-back", with: { fight: "nipping", target: "prey", calm: 6 } },
    { trait: "returns-home", with: { leash: 6, pace: 260 } },
  ],
};

const HATCHLING_BATTLER = {
  baseHp: 10,
  masteries: { sharp: 8, arcane: 8, toughness: 8, agility: 20 },
  naturalWeapon: {
    type: "weapon",
    name: "Nip",
    damage: 1,
    def: 0,
    accuracy: 80,
    variance: 60,
    spd: 54,
    reach: { cells: 1.5, height: 1 },
    mastery: "sharp",
    statuses: [{ id: "burned", chance: 5 }],
  },
  sight: { up: 0, down: 0 },
  elements: ["fire"],
  immuneTo: ["burned"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [{ tileId: "essence-fire", chance: 1 }],
    },
  ],
};

/**
 * The drawings, and what a new tile starts with: each creature's brain,
 * battler and respawn are authored in `tiles.json` once they exist, and a
 * re-run leaves those alone.
 */
const tiles: TileDef[] = [
  beastTile(
    TILESET_ID,
    DUNE_VULTURE,
    topOf(DUNE_VULTURE.id),
    {
      ...creature,
      height: 2,
      affectedByGravity: false,
      walkable: false,
      walkDurationMs: 140,
      interactions: {
        brain: VULTURE_BRAIN,
        battler: VULTURE_BATTLER,
        respawn: { fromMs: 150000, toMs: 300000 },
      },
    } as Partial<TileDef>,
    true,
  ),
  beastTile(TILESET_ID, CINDER_TOAD, topOf(CINDER_TOAD.id), {
    ...creature,
    height: 1,
    walkDurationMs: 300,
    interactions: {
      brain: TOAD_BRAIN,
      battler: TOAD_BATTLER,
      respawn: { fromMs: 90000, toMs: 200000 },
    },
  } as Partial<TileDef>),
  beastTile(TILESET_ID, SALAMANDER_MATRIARCH, topOf(SALAMANDER_MATRIARCH.id), {
    ...creature,
    height: 1,
    walkable: false,
    walkDurationMs: 360,
    interactions: {
      brain: MATRIARCH_BRAIN,
      battler: MATRIARCH_BATTLER,
      respawn: { fromMs: 300000, toMs: 480000 },
    },
  } as Partial<TileDef>),
  beastTile(TILESET_ID, SALAMANDER_HATCHLING, topOf(SALAMANDER_HATCHLING.id), {
    ...creature,
    height: 1,
    walkDurationMs: 200,
    interactions: { brain: HATCHLING_BRAIN, battler: HATCHLING_BATTLER },
  } as Partial<TileDef>),
  /**
   * The egg hatches by decaying into a hatchling. A decay never turns a thing
   * into a body while somebody carries it or it lies in a container, only on
   * the floor, so an egg in a bag waits and hatches some time after it is put
   * down.
   */
  {
    id: "salamander-egg",
    name: "Salamander Egg",
    description: "Warm through the shell, and something inside it moves.",
    height: 1,
    type: "simple",
    kind: "item",
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: 0, y: freeCellRow },
    lightPassing: true,
    intangible: true,
    affectedByGravity: true,
    interactions: {
      item: { type: "artifact", pile: 5 },
      decay: { tileId: "salamander-hatchling", fromMs: 120000, toMs: 240000 },
    },
    sprite: {
      frames: [
        {
          sprite: { rect: { x: 0, y: 0, w: EGG_CELLS, h: EGG_CELLS }, base: { x: 1, y: 1 } },
          durationMs: 200,
        },
      ],
    },
  } as TileDef,
];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, FIRE_BEASTS);
} else {
  await writeTileset(TILESET_ID, "Fire beasts", sheet, tiles);
}
