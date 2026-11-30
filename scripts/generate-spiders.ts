import { PNG } from "pngjs";
import type { TileDef } from "../app/lib/types";
import { CELL_SIZE } from "../app/lib/types";
import {
  type Beast,
  FACINGS,
  type Frame,
  frameOf,
  facingFrames,
  paintBeast,
  posesOf,
  walkOf,
  writePreview,
} from "./quadruped-caster";
import { GIANT_SPIDER, SPIDER } from "./spider-model";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "spiders";

const PREY = { type: "slot", data: { name: "prey" } };
const PREY_IDS = ["player", "rat", "rabbit"];

const SPIT_WEB = 1;
const SPIN_WEB = 2;
const WEB_NEST = 3;

/**
 * Wanders its patch spinning a web in front of it whenever the spell is ready,
 * so the ground around a spider fills with traps. Once it sees prey it spits
 * web to slow it, then closes to bite. The giant also rings itself in web when
 * prey comes within a couple of cells, so the way out is through a web.
 */
function spiderBrain(fightDo: object[], pace: number) {
  return {
    initial: "lurking",
    states: {
      lurking: {
        walkDurationMs: pace,
        do: [
          { action: "cast", spell: SPIN_WEB },
          { action: "walk_n_steps", steps: 2 },
        ],
      },
      hunting: {
        onEnter: [{ effect: "noise", text: "skrrr" }],
        do: [
          ...fightDo,
          { action: "attack", of: PREY },
          { action: "step_toward", of: PREY },
          { action: "hold" },
        ],
      },
    },
    transitions: [],
    traits: [
      { trait: "evades-the-unreachable", with: {} },
      {
        trait: "predator",
        with: {
          fight: "hunting",
          prey: PREY_IDS,
          within: 6,
          calm: 12,
          leash: 12,
          target: "prey",
          pace,
        },
      },
    ],
  };
}

const castAtPrey = (spell: number) => ({ action: "cast", spell, of: PREY });

function spitWeb(damage: number, reachCells: number, cooldownMs: number) {
  return {
    type: "stone",
    name: "Spit web",
    physical: "ranged",
    accuracy: 70,
    effect: {
      kind: "bolt",
      on: "target",
      damage,
      variance: 30,
      projectile: "web-shot",
      statuses: [{ id: "paralysed", chance: 100, fromMs: 2000, toMs: 3000 }],
    },
    cooldownMs,
    castTimeMs: 500,
    reach: { cells: reachCells, height: 3 },
    sound: "pthk",
  };
}

const SPIN_WEB_SPELL = {
  type: "stone",
  name: "Spin web",
  effect: { kind: "conjure", tileId: "spider-web" },
  cooldownMs: 40000,
  castTimeMs: 1500,
};

const WEB_NEST_SPELL = {
  type: "stone",
  name: "Web nest",
  effect: { kind: "conjure", tileId: "spider-web", area: { shape: "ring", radius: 2 } },
  cooldownMs: 30000,
  castTimeMs: 1500,
  reach: { cells: 2.5, height: 2 },
  sound: "sssk",
};

function bite(damage: number, poisonChance: number) {
  return {
    type: "weapon",
    name: "Bite",
    damage,
    def: 0,
    accuracy: 86,
    variance: 40,
    spd: 55,
    reach: { cells: 1.5, height: 2 },
    mastery: "sharp",
    statuses: [{ id: "poison", chance: poisonChance, fromMs: 10000, toMs: 30000 }],
  };
}

/** A nature slime has 8 hp and 22 toughness; a spider is a step up from one, and a giant one outlasts two trolls. */
const SPIDER_BATTLER = {
  baseHp: 18,
  masteries: { sharp: 22, ranged: 18, arcane: 10, toughness: 24, agility: 24 },
  naturalWeapon: bite(4, 15),
  sight: { up: 0, down: 0 },
  elements: ["nature"],
  immuneTo: ["paralysed"],
  spells: [spitWeb(3, 6, 9000), SPIN_WEB_SPELL],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [{ tileId: "essence-nature", chance: 2 }],
    },
    { slot: "offhand", tileId: "green-potion", chance: 5 },
  ],
};

const GIANT_SPIDER_BATTLER = {
  baseHp: 180,
  masteries: { sharp: 40, ranged: 30, arcane: 14, toughness: 44, agility: 22 },
  naturalWeapon: bite(7, 30),
  sight: { up: 1, down: 1 },
  elements: ["nature"],
  immuneTo: ["paralysed", "poison"],
  spells: [spitWeb(6, 7, 7000), SPIN_WEB_SPELL, WEB_NEST_SPELL],
  kit: [
    {
      slot: "bag",
      tileId: "basic-bag",
      chance: 100,
      contents: [
        { tileId: "essence-nature", chance: 5 },
        { tileId: "green-potion", chance: 25 },
      ],
    },
  ],
};

const creature = { kind: "battler", attributes: {}, lightPassing: true, affectedByGravity: true };

function beastTile<P extends string>(beast: Beast<P>, topCell: number, fields: object) {
  const frame: Frame = beast.frame!;
  return {
    id: beast.id,
    name: beast.name,
    type: "directional",
    anchor: { tilesetId: TILESET_ID, x: 0, y: topCell },
    sprites: facingFrames(0, [0], beast.stepMs * 2, frame),
    states: { moving: { sprites: facingFrames(0, walkOf(beast), beast.stepMs, frame) } },
    ...fields,
  } as TileDef;
}

const spiderPx = frameOf(SPIDER).px;
const giantPx = frameOf(GIANT_SPIDER).px;
const spiderRows = FACINGS.length;
const giantTopPx = spiderRows * spiderPx;
const giantTopCell = giantTopPx / CELL_SIZE;
const smallTopCell = (giantTopPx + FACINGS.length * giantPx) / CELL_SIZE;

/**
 * Drawn from above, since it lies flat: eight pale threads out from the
 * middle, white where a ring of web crosses them.
 */
const WEB_ART = [
  "-..-..-.",
  ".#.#.#..",
  "..---...",
  "-#-#-#-.",
  "..---...",
  ".#.#.#..",
  "-..-..-.",
  "........",
];

/** A clot of web flying through the air: white, with a strand trailing behind. */
const SHOT_ART = [
  "........",
  "........",
  "...-#...",
  "..-##-..",
  "..###-..",
  "...-....",
  "..-.....",
  "........",
];

const ART_INDEX: Record<string, number> = { "#": 28, "-": 27 };

function paintArt(sheet: PNG, art: string[], cellX: number, cellY: number) {
  art.forEach((row, y) =>
    [...row].forEach((char, x) => {
      const index = ART_INDEX[char];
      if (index === undefined) return;
      paint(sheet, cellX * CELL_SIZE + x, cellY * CELL_SIZE + y, index);
    }),
  );
}

const ONE_CELL = { rect: { x: 0, y: 0, w: 1, h: 1 }, base: { x: 0, y: 0 } };
const WEB_COLUMN = 0;
const SHOT_COLUMN = 1;

/**
 * Walking into one holds you as a trap does, with `paralysed` in place of
 * `trapped`, and tears it; the spider that spun it walks through its own web.
 * Like a trap it is `hidden`, so a creature or a clicked walk steps into it.
 * Left alone it falls apart in a few minutes, so a spider's patch never fills.
 */
const WEB_TILE = {
  id: "spider-web",
  name: "Spider Web",
  height: 0,
  type: "simple",
  kind: "prop",
  attributes: {},
  anchor: { tilesetId: TILESET_ID, x: WEB_COLUMN, y: smallTopCell },
  sprite: { frames: [{ sprite: ONE_CELL, durationMs: 200 }] },
  lightPassing: true,
  interactions: {
    addStatus: { trigger: "step", statusId: "paralysed", hidden: true, breakPercent: 100 },
    decay: { tileId: "", fromMs: 120000, toMs: 240000 },
  },
} as unknown as TileDef;

const SHOT_TILE = {
  id: "web-shot",
  name: "Web",
  height: 0,
  type: "simple",
  kind: "projectile",
  attributes: {},
  anchor: { tilesetId: TILESET_ID, x: SHOT_COLUMN, y: smallTopCell },
  sprite: { frames: [{ sprite: ONE_CELL, durationMs: 200 }] },
  lightPassing: true,
  intangible: true,
  interactions: {
    projectile: {
      cellsPerSecond: 10,
      hit: {
        durationMs: 160,
        particles: {
          ratePerSecond: 60,
          ttlFromMs: 200,
          ttlToMs: 400,
          spawnRadiusCells: 0.2,
          spawnElevFrom: 1,
          spawnElevTo: 2,
          riseFrom: 0.5,
          riseTo: 2,
          driftCellsPerSecond: 0.6,
          lit: true,
          gravity: -6,
          offsetX: "",
          offsetY: "",
          offsetElev: "",
          radiusFromPx: 1,
          radiusToPx: 1,
          alphaFrom: 1,
          alphaTo: 0,
          ramp: [
            { at: 0, color: "#ffffff" },
            { at: 1, color: "#9babb2" },
          ],
        },
      },
    },
  },
} as unknown as TileDef;

/**
 * The brains and battlers here are what a new tile starts with; a re-run
 * leaves those already in `tiles.json` alone and redraws only the sprites.
 */
const tiles = [
  beastTile(SPIDER, 0, {
    ...creature,
    height: 1,
    walkable: false,
    walkDurationMs: 300,
    interactions: {
      brain: spiderBrain([castAtPrey(SPIT_WEB)], 600),
      battler: SPIDER_BATTLER,
      respawn: { fromMs: 60000, toMs: 180000 },
    },
  }),
  beastTile(GIANT_SPIDER, giantTopCell, {
    ...creature,
    height: 2,
    walkable: false,
    walkDurationMs: 260,
    interactions: {
      brain: spiderBrain([castAtPrey(WEB_NEST), castAtPrey(SPIT_WEB)], 700),
      battler: GIANT_SPIDER_BATTLER,
      respawn: { fromMs: 240000, toMs: 420000 },
    },
  }),
  WEB_TILE,
  SHOT_TILE,
];

const BEASTS = [SPIDER, GIANT_SPIDER] as Beast<string>[];

/** Frames of two sizes do not share a row grid, so the giant is painted on its own sheet and copied in under the spider. */
function paintBelow<P extends string>(sheet: PNG, beast: Beast<P>, topPx: number) {
  const { px } = frameOf(beast);
  const own = new PNG({ width: posesOf(beast).length * px, height: FACINGS.length * px });
  own.data.fill(0);
  paintBeast(own, beast, 0);
  PNG.bitblt(own, sheet, 0, 0, own.width, own.height, 0, topPx);
}

const sheet = new PNG({
  width: Math.max(...BEASTS.map((beast) => posesOf(beast).length * frameOf(beast).px)),
  height: (smallTopCell + 1) * CELL_SIZE,
});
sheet.data.fill(0);
paintBeast(sheet, SPIDER, 0);
paintBelow(sheet, GIANT_SPIDER, giantTopPx);
paintArt(sheet, WEB_ART, WEB_COLUMN, smallTopCell);
paintArt(sheet, SHOT_ART, SHOT_COLUMN, smallTopCell);

if (process.env.PREVIEW) {
  await writePreview(process.env.PREVIEW, TILESET_ID, sheet, BEASTS);
} else {
  await writeTileset(TILESET_ID, "Spiders", sheet, tiles);
}
