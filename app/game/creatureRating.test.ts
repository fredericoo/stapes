import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import tilesJson from "../../data/tiles.json";
import {
  type BattlerDef,
  battlerRating,
  fightingStats,
  type NaturalSpell,
  PLAYER_BASE_HP,
  resolveBattler,
} from "../lib/battler";
import { resolveItem, type WeaponItem, type WeaponStatus } from "../lib/item";
import { statusesById } from "../lib/status";
import type { BrainDef } from "../lib/brain";
import { emptyMap, replaceStack } from "../lib/mapData";
import { MIN_RATING, rating } from "../lib/mastery";
import { normalizeTiles, type TileDef } from "../lib/types";
import { MIN_HARMFUL_RATING, rateBody, readCreatureRating } from "./creatureRating";
import { GameSession } from "./GameSession";

const tiles = normalizeTiles(tilesJson as unknown[]);
const shipped = Object.fromEntries(tiles.map((tile) => [tile.id, tile]));
const wolf = shipped.wolf!;
const wolfBattler = resolveBattler(wolf)!;
const statusDefs = statusesById(statusesJson as unknown[]);

function weapon(id: string): WeaponItem {
  const item = resolveItem(shipped[id]!);
  if (item?.type !== "weapon") throw new Error(`${id} is not a weapon`);
  return item;
}

const BITE: BrainDef = {
  initial: "hunting",
  states: {
    hunting: {
      do: [{ action: "attack", of: { type: "slot", data: { name: "prey" } } }, { action: "hold" }],
    },
    idle: { do: [{ action: "hold" }] },
  },
  transitions: [
    {
      from: "any",
      if: { cond: "attacked" },
      bind: { prey: { type: "attacker" } },
      to: "hunting",
    },
  ],
};

type Transition = BrainDef["transitions"][number];

const SEES_PLAYER: Transition = {
  from: "idle",
  if: { cond: "in_los", of: { type: "nearest", data: { tileIds: ["player"] } }, cells: 7 },
  bind: { prey: { type: "nearest", data: { tileIds: ["player"] } } },
  to: "hunting",
};

const SEES_RAT: Transition = {
  ...SEES_PLAYER,
  if: { cond: "in_los", of: { type: "nearest", data: { tileIds: ["rat"] } }, cells: 7 },
  bind: { prey: { type: "nearest", data: { tileIds: ["rat"] } } },
};

const FROST: NaturalSpell = {
  type: "stone",
  name: "Frost",
  effect: { kind: "bolt", on: "target", damage: 6 },
  cooldownMs: 3000,
  castTimeMs: 600,
};

type Creature = {
  brain?: BrainDef;
  spells?: NaturalSpell[];
  walkDurationMs?: number;
  flying?: boolean;
  rating?: number;
  damage?: number;
  swims?: boolean;
  immuneTo?: string[];
  knockbackImmune?: boolean;
  statuses?: WeaponStatus[];
};

function creature(id: string, shape: Creature = {}): TileDef {
  return {
    ...wolf,
    id,
    walkDurationMs: shape.walkDurationMs ?? 200,
    affectedByGravity: !shape.flying,
    swims: shape.swims ?? false,
    interactions: {
      brain: shape.brain ?? BITE,
      battler: {
        ...wolfBattler,
        kit: undefined,
        rating: shape.rating,
        spells: shape.spells,
        immuneTo: shape.immuneTo,
        knockbackImmune: shape.knockbackImmune,
        naturalWeapon: {
          ...wolfBattler.naturalWeapon,
          damage: shape.damage ?? wolfBattler.naturalWeapon.damage,
          statuses: shape.statuses,
        },
      },
    },
  };
}

function contextFor(def: TileDef) {
  return { tilesById: { ...shipped, [def.id]: def }, statusDefs };
}

function starOf(def: TileDef): number {
  return readCreatureRating(def, contextFor(def)).rating;
}

function holding(def: TileDef, held: WeaponItem, masteries: BattlerDef["masteries"]): number {
  const body = { ...resolveBattler(def)!, masteries };
  return rateBody(def, body, [fightingStats(body, held)], contextFor(def)).rating;
}

function castsAtPrey(spell: number): BrainDef {
  const hunting = BITE.states.hunting!;
  return {
    ...BITE,
    states: {
      ...BITE.states,
      hunting: {
        ...hunting,
        do: [
          { action: "cast", spell, of: { type: "slot", data: { name: "prey" } } },
          ...hunting.do,
        ],
      },
    },
  };
}

describe("creatureRating", () => {
  it("reads a body with a player's stats and sword at a level as that player's rating", () => {
    const sword = resolveItem(shipped["knights-sword"]!);
    if (sword?.type !== "weapon") throw new Error("knights-sword is not a weapon");
    const level = 20;
    const player = resolveBattler(shipped.player!)!;
    const masteries = { ...player.masteries, sharp: level, toughness: level, agility: level };
    const twin: TileDef = {
      ...creature("twin"),
      interactions: {
        brain: BITE,
        battler: {
          ...wolfBattler,
          kit: undefined,
          baseHp: PLAYER_BASE_HP,
          masteries,
          naturalWeapon: sword,
        },
      },
    };

    expect(starOf(twin)).toBe(rating(masteries));
  });

  it("never reads a body that can hurt somebody as low as a harmless one", () => {
    const base = creature("nibbler", { damage: 1 });
    const nibbler: TileDef = {
      ...base,
      interactions: {
        ...base.interactions,
        battler: { ...base.interactions!.battler!, baseHp: 1, masteries: {} },
      },
    };

    expect(starOf(nibbler)).toBe(MIN_HARMFUL_RATING);
  });

  it("rates a body that cannot hurt anybody at the lowest rating", () => {
    expect(starOf(creature("pacifist", { damage: 0 }))).toBe(MIN_RATING);
  });

  it("shows an authored rating as written", () => {
    expect(starOf(creature("authored", { rating: 40 }))).toBe(40);
  });

  it("counts a harmful spell the brain casts at its prey, and not one it never casts", () => {
    const plain = starOf(creature("plain"));
    const carried = starOf(creature("carried", { spells: [FROST] }));
    const cast = starOf(creature("cast", { spells: [FROST], brain: castsAtPrey(1) }));

    expect(carried).toBe(plain);
    expect(cast).toBeGreaterThan(plain);
  });

  it("rates a body higher the harder it is to walk away from", () => {
    const slow = starOf(creature("slow", { walkDurationMs: 320 }));
    const even = starOf(creature("even"));
    const fast = starOf(creature("fast", { walkDurationMs: 120 }));
    const flying = starOf(creature("flying", { flying: true }));

    expect(slow).toBeLessThan(even);
    expect(fast).toBeGreaterThan(even);
    expect(flying).toBeGreaterThan(even);
  });

  it("rates a body that goes for players unprovoked above one that only fights back", () => {
    const withTransition = (transition: Transition): BrainDef => ({
      ...BITE,
      initial: "idle",
      transitions: [...BITE.transitions, transition],
    });
    const fightsBack = starOf(creature("fights-back"));
    const huntsRats = starOf(creature("hunts-rats", { brain: withTransition(SEES_RAT) }));
    const huntsPlayers = starOf(creature("hunts-players", { brain: withTransition(SEES_PLAYER) }));

    expect(huntsRats).toBe(fightsBack);
    expect(huntsPlayers).toBeGreaterThan(fightsBack);
  });
});

describe("creatureRating reads what a body holds and does to you", () => {
  const archer = creature("archer", { damage: 2 });
  const trained = { ...wolfBattler.masteries, sharp: 33, ranged: 33 };

  const keepsAway: BrainDef = {
    ...BITE,
    states: {
      ...BITE.states,
      hunting: {
        do: [
          { action: "attack", of: { type: "slot", data: { name: "prey" } } },
          { action: "attack_range", of: { type: "slot", data: { name: "prey" } } },
          { action: "hold" },
        ],
      },
    },
  };
  const kiter = creature("kiter", { brain: keepsAway, damage: 2 });

  it("rates a body by the weapon in its hand: a sword above bare claws", () => {
    const bare = holding(archer, resolveBattler(archer)!.naturalWeapon, trained);
    expect(holding(archer, weapon("iron-sword"), trained)).toBeGreaterThan(bare);
  });

  it("rates a bow above bare claws when the brain keeps its distance, and above the same bow on a body that does not", () => {
    const bow = holding(kiter, weapon("simple-bow"), trained);
    expect(bow).toBeGreaterThan(holding(kiter, resolveBattler(kiter)!.naturalWeapon, trained));
    expect(bow).toBeGreaterThan(holding(archer, weapon("simple-bow"), trained));
  });

  it.each([
    ["poisons with its bite", { statuses: [{ id: "poison", chance: 100 }] }],
    ["paralyses its prey", { statuses: [{ id: "paralysed", chance: 100 }] }],
    ["cannot be burned, chilled or poisoned", { immuneTo: ["burned", "chilled", "poison"] }],
    ["cannot be knocked back", { knockbackImmune: true }],
    ["follows you into the water", { swims: true }],
  ] as const)("rates a body that %s above the same body that does not", (_, shape) => {
    expect(starOf(creature("marked", shape as Creature))).toBeGreaterThan(
      starOf(creature("plain")),
    );
  });
});

describe("a creature's star in the world", () => {
  it("is read from its fight, not the battler rating experience is weighed against", () => {
    let map = emptyMap();
    map = replaceStack(map, 0, 0, 0, [{ tileId: "grass" }, { tileId: "player", direction: "e" }]);
    map = replaceStack(map, 3, 0, 0, [{ tileId: "grass" }, { tileId: "wolf" }]);
    const session = new GameSession(map, tiles, { actorIds: ["me"], seed: 1 });
    const shown = session
      .actorSnapshots()
      .find((actor) => actor.id !== "me" && actor.rating !== null)!.rating;

    expect(shown).toBeGreaterThan(MIN_RATING);
    expect(shown).toBeLessThan(battlerRating(wolfBattler));
  });
});
