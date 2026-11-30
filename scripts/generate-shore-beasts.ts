import path from "node:path";
import { PNG } from "pngjs";
import { PX_PER_HEIGHT } from "../app/lib/geometry";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { beastTile, stackBeasts } from "./beast-sheet";
import { writePreview } from "./quadruped-caster";
import { type BoxArt, paintMimic } from "./mimic-art";
import {
  CRATE_MIMIC,
  DROWNED_SAILOR,
  MIMIC_GNAW,
  SHORE_BEASTS,
  SURF_EEL,
  WRECK_CRAB,
} from "./shore-beasts-model";
import { readJson, writeTileset } from "./tileset-output";

const TILESET_ID = "shore-beasts";
const PREY = { type: "slot", data: { name: "prey" } };
const creature = { kind: "battler", attributes: {}, lightPassing: true, affectedByGravity: true };

/** Scuttles about the tideline, pinches whatever steps on it, and eats anything dead it finds. */
const CRAB_BRAIN = {
  initial: "scuttling",
  states: {
    scuttling: { walkDurationMs: 260, do: [{ action: "walk_n_steps", steps: 2 }] },
    pinching: {
      onEnter: [{ effect: "noise", text: "click click" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "pinching", target: "prey", calm: 8 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 2, fight: "pinching", target: "prey", calm: 8 },
    },
    { trait: "scavenges", with: { food: ["raw-meat", "rotten-meat"], cry: "click", pace: 260 } },
    { trait: "returns-home", with: { leash: 8, pace: 260 } },
  ],
};

const CRAB_BATTLER = {
  baseHp: 14,
  masteries: { blunt: 10, arcane: 4, toughness: 16, agility: 14 },
  naturalWeapon: {
    type: "weapon",
    name: "Pincers",
    damage: 2,
    def: 0,
    accuracy: 80,
    variance: 60,
    spd: 48,
    reach: { cells: 1.5, height: 2 },
    mastery: "blunt",
  },
  sight: { up: 0, down: 0 },
  elements: ["water"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-water", chance: 2 },
        { tileId: "raw-meat", chance: 40 },
      ],
    },
  ],
};

/**
 * Swims about its stretch of water and goes for whoever comes near the edge of
 * it. `movesOn` keeps every step of that in the water, so it bites from the
 * shallows and never follows anybody up the beach.
 */
const EEL_BRAIN = {
  initial: "swimming",
  states: {
    swimming: {
      walkDurationMs: 420,
      do: [
        { action: "wait", ms: 1200 },
        { action: "walk_n_steps", steps: 2 },
      ],
    },
    snapping: {
      onEnter: [{ effect: "noise", text: "SHHK" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "snapping", target: "prey", calm: 6 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 4, fight: "snapping", target: "prey", calm: 6 },
    },
    { trait: "returns-home", with: { leash: 10, pace: 420 } },
    { trait: "unsticks", with: { pace: 420 } },
  ],
};

const EEL_BATTLER = {
  baseHp: 40,
  masteries: { sharp: 30, arcane: 16, toughness: 26, agility: 22 },
  naturalWeapon: {
    type: "weapon",
    name: "Needle teeth",
    damage: 5,
    def: 0,
    accuracy: 88,
    variance: 45,
    spd: 52,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
  },
  sight: { up: 0, down: 0 },
  elements: ["water"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-water", chance: 4 },
        { tileId: "raw-meat", chance: 70 },
      ],
    },
  ],
};

/**
 * Found out, it does not go back to being a box: it prowls, goes for any
 * player it sees, runs them down faster than they walk and gives up only far
 * from where it was opened.
 */
const MIMIC_BRAIN = {
  initial: "prowling",
  states: {
    prowling: {
      walkDurationMs: 260,
      do: [
        { action: "wait", ms: 600 },
        { action: "walk_n_steps", steps: 3 },
      ],
    },
    biting: {
      onEnter: [{ effect: "noise", text: "CHOMP", style: "shake" }],
      do: [{ action: "attack", of: PREY }, { action: "step_toward", of: PREY }, { action: "hold" }],
    },
  },
  transitions: [],
  traits: [
    { trait: "evades-the-unreachable", with: {} },
    { trait: "fights-back", with: { fight: "biting", target: "prey", calm: 14 } },
    {
      trait: "hunts-on-sight",
      with: { prey: ["player"], within: 8, fight: "biting", target: "prey", calm: 14 },
    },
    { trait: "returns-home", with: { leash: 16, pace: 260 } },
    { trait: "unsticks", with: { pace: 260 } },
  ],
};

const MIMIC_BATTLER = {
  baseHp: 45,
  masteries: { blunt: 26, arcane: 10, toughness: 32, agility: 8 },
  naturalWeapon: {
    type: "weapon",
    name: "Lid",
    damage: 6,
    def: 0,
    accuracy: 84,
    variance: 40,
    spd: 36,
    reach: { cells: 1.5, height: 2 },
    mastery: "blunt",
  },
  sight: { up: 0, down: 0 },
  immuneTo: ["poison", "food-poisoning"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "gold", chance: 70 },
        { tileId: "bread", chance: 30 },
        { tileId: "rusty-sword", chance: 10 },
      ],
    },
  ],
};

/** Walks up out of the surf at the pace of the skeleton and grips whoever it reaches with cold hands. */
const SAILOR_BRAIN = {
  initial: "shambling",
  states: {
    shambling: { walkDurationMs: 700, do: [{ action: "walk_n_steps", steps: 2 }] },
    gripping: {
      onEnter: [{ effect: "noise", text: "hhhhuuh" }],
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
        within: 7,
        calm: 12,
        leash: 12,
        target: "prey",
        pace: 700,
      },
    },
  ],
};

const SAILOR_BATTLER = {
  baseHp: 34,
  masteries: { blunt: 24, arcane: 20, toughness: 26, agility: 12 },
  naturalWeapon: {
    type: "weapon",
    name: "Cold grip",
    damage: 4,
    def: 0,
    accuracy: 82,
    variance: 45,
    spd: 40,
    reach: { cells: 1.5, height: 2 },
    mastery: "blunt",
    statuses: [{ id: "chilled", chance: 15 }],
  },
  sight: { up: 0, down: 0 },
  elements: ["water"],
  immuneTo: ["poison", "food-poisoning"],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-water", chance: 3 },
        { tileId: "bone", chance: 60 },
        { tileId: "rusty-sword", chance: 10 },
      ],
    },
  ],
};

const { sheet, tops } = stackBeasts(SHORE_BEASTS);
const topOf = (id: string) => tops[SHORE_BEASTS.findIndex((beast) => beast.id === id)]!;

const DATA = path.resolve(import.meta.dirname, "..", "data");

const WOODEN_BOX = "wooden-box";

/**
 * `wooden-box` and the art it is drawn from. The mimic is painted from that
 * art, and the crate that hides one copies that tile, so neither drifts from
 * the box when the box is redrawn and this is run again.
 */
async function woodenBox(): Promise<{ box: TileDef; art: BoxArt }> {
  const tiles = await readJson<TileDef[]>(path.join(DATA, "tiles.json"));
  const sets = await readJson<{ id: string; file: string }[]>(path.join(DATA, "tilesets.json"));
  const box = tiles.find((tile) => tile.id === WOODEN_BOX)!;
  const { rect, base } = box.sprite!.frames[0]!.sprite;
  const file = sets.find((set) => set.id === box.anchor.tilesetId)!.file;
  const png = PNG.sync.read(
    Buffer.from(await Bun.file(path.join(DATA, "tilesets", file)).arrayBuffer()),
  );
  return {
    box,
    art: {
      art: png,
      x: (box.anchor.x + rect.x) * CELL_SIZE,
      y: (box.anchor.y + rect.y) * CELL_SIZE,
      cells: rect.w,
      base: base.x,
      heightPx: box.height * PX_PER_HEIGHT,
    },
  };
}

const { box, art } = await woodenBox();
paintMimic(sheet, topOf(CRATE_MIMIC.id) * CELL_SIZE, art);

/**
 * A wooden box in every way a player can see, name, art, Open and Push
 * included, except that opening it turns it into the mimic. Its `switch` is
 * thrown by opening (`onOpen`), so the box offers no verb of its own.
 */
const mimicCrate = {
  ...structuredClone(box),
  id: "mimic-crate",
  interactions: {
    ...structuredClone(box.interactions),
    switch: { targetTileId: CRATE_MIMIC.id, actionName: "Open", onOpen: true },
  },
} as TileDef;

/**
 * The drawings, and what a new tile starts with: each creature's brain,
 * battler and respawn are authored in `tiles.json` once they exist, and a
 * re-run leaves those alone.
 */
const tiles: TileDef[] = [
  beastTile(TILESET_ID, WRECK_CRAB, topOf(WRECK_CRAB.id), {
    ...creature,
    height: 1,
    swims: true,
    walkDurationMs: 200,
    interactions: {
      brain: CRAB_BRAIN,
      battler: CRAB_BATTLER,
      respawn: { fromMs: 60000, toMs: 150000 },
    },
  } as Partial<TileDef>),
  beastTile(TILESET_ID, SURF_EEL, topOf(SURF_EEL.id), {
    ...creature,
    height: 1,
    swims: true,
    movesOn: ["water", "deep-water"],
    walkable: false,
    walkDurationMs: 300,
    interactions: {
      brain: EEL_BRAIN,
      battler: EEL_BATTLER,
      respawn: { fromMs: 120000, toMs: 240000 },
    },
  } as Partial<TileDef>),
  beastTile(
    TILESET_ID,
    CRATE_MIMIC,
    topOf(CRATE_MIMIC.id),
    {
      ...creature,
      height: 2,
      walkable: false,
      walkDurationMs: 170,
      interactions: {
        brain: MIMIC_BRAIN,
        battler: MIMIC_BATTLER,
        respawn: { fromMs: 300000, toMs: 600000 },
      },
    } as Partial<TileDef>,
    MIMIC_GNAW,
  ),
  beastTile(TILESET_ID, DROWNED_SAILOR, topOf(DROWNED_SAILOR.id), {
    ...creature,
    height: 3,
    swims: true,
    walkable: false,
    walkDurationMs: 500,
    interactions: {
      brain: SAILOR_BRAIN,
      battler: SAILOR_BATTLER,
      respawn: { fromMs: 180000, toMs: 300000 },
    },
  } as Partial<TileDef>),
  mimicCrate,
];

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, SHORE_BEASTS);
} else {
  await writeTileset(TILESET_ID, "Shore beasts", sheet, tiles);
}
