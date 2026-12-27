/**
 * The ground and rock a terrain surface is painted with. Colours are palette
 * indices from the light side to the shadow.
 */
export type Shades = readonly [lit: number, plain: number, dim: number, dark: number];

export const ROCK_PATTERNS = { specks: 0, strata: 1, columns: 2, frost: 3, falls: 4 } as const;

/** `top` is the flat rock seen when a roof is cut away, and `fleck` the odd pixel in it. */
type Rock = { shades: Shades; top: number; fleck: number; pattern: number };

const RED: Rock = { shades: [18, 13, 11, 3], top: 3, fleck: 11, pattern: ROCK_PATTERNS.specks };
const GREY: Rock = { shades: [25, 22, 8, 4], top: 1, fleck: 8, pattern: ROCK_PATTERNS.specks };
const FROST: Rock = { shades: [27, 25, 22, 7], top: 27, fleck: 28, pattern: ROCK_PATTERNS.frost };
const SANDSTONE: Rock = {
  shades: [19, 18, 13, 11],
  top: 18,
  fleck: 19,
  pattern: ROCK_PATTERNS.strata,
};
const BASALT: Rock = { shades: [8, 4, 1, 0], top: 4, fleck: 8, pattern: ROCK_PATTERNS.columns };

/** Falling water and lava stand as rock does, and run down it. `top` and `fleck` are the flat of the lip. */
const WATERFALL: Rock = {
  shades: [28, 24, 23, 7],
  top: 7,
  fleck: 24,
  pattern: ROCK_PATTERNS.falls,
};
const LAVAFALL: Rock = {
  shades: [19, 17, 12, 10],
  top: 10,
  fleck: 17,
  pattern: ROCK_PATTERNS.falls,
};

export const ROCKS: readonly Rock[] = [RED, GREY, FROST, SANDSTONE, BASALT, WATERFALL, LAVAFALL];

/** Grounds that run over the edge of a cliff and up its foot. `plain` is the tile's own flat colour. */
export const GROUNDS: readonly Shades[] = [
  [16, 15, 15, 6],
  [28, 27, 25, 22],
  [19, 19, 18, 13],
  [22, 4, 4, 1],
];
const [GRASS, SNOW, SAND, ASH] = [0, 1, 2, 3];

/** A ramp's top, the odd pixel in it, its sides and the line along its edges, by its ground. */
export const RAMP_SHADES: readonly Shades[] = GROUNDS.map((_, ground) =>
  ground === SNOW ? [28, 27, 7, 5] : [19, 18, 11, 3],
);

export const NO_GROUND = -1;

const ROCK_OF: Readonly<Record<string, number>> = {
  "hill-wall": 0,
  "cave-wall": 0,
  "cave-wall-sloped": 0,
  "hill-cave-mouth": 0,
  "cave-wall-grey": 1,
  "cave-wall-sloped-grey": 1,
  "hill-wall-frost": 2,
  "hill-cave-mouth-frost": 2,
  "hill-wall-sandstone": 3,
  "hill-cave-mouth-sandstone": 3,
  "hill-wall-basalt": 4,
  "hill-cave-mouth-basalt": 4,
};

const GROUND_OF: Readonly<Record<string, number>> = {
  "grass-brink": GRASS,
  "grass-2": GRASS,
  grass: GRASS,
  "snow-brink": SNOW,
  snow: SNOW,
  "sand-brink": SAND,
  sand: SAND,
  "beach-sand": SAND,
  "basalt-brink": ASH,
  basalt: ASH,
  dirt: SAND,
};

const allParts = (fall: string, rock: number): Record<string, number> =>
  Object.fromEntries(
    ["top", "middle", "base"].flatMap((part) => [
      [`${fall}-${part}`, rock],
      [`${fall}-east-${part}`, rock],
    ]),
  );

/** Half-height blocks: two in a cell are the top of a climb, and stand as rock. */
const HALF_BLOCK_ROCK: Readonly<Record<string, number>> = {
  "half-stone": 0,
  "frosted-half-stone": 2,
  ...allParts("waterfall", 5),
  ...allParts("lavafall", 6),
};
/** What a ramp is topped with instead of the ground beside it, and the rock of its sides. */
const RAMPS: Readonly<Record<string, { ground: number; rock: number }>> = {
  ramp: { ground: SAND, rock: 0 },
  "snowy-ramp": { ground: SNOW, rock: 2 },
};

export const isFall = (rock: number): boolean => ROCKS[rock]!.pattern === ROCK_PATTERNS.falls;
export const rockOf = (tileId: string): number | undefined => ROCK_OF[tileId];
export const groundOf = (tileId: string): number | undefined => GROUND_OF[tileId];
export const halfBlockRock = (tileId: string): number | undefined => HALF_BLOCK_ROCK[tileId];
export const rampOf = (tileId: string) => RAMPS[tileId];
export const isCaveMouth = (tileId: string): boolean => tileId.startsWith("hill-cave-mouth");
