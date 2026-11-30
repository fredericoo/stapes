import { describe, expect, it } from "vitest";
import { emptyMap, replaceStack } from "../lib/mapData";
import { FRAME, tile } from "../lib/testTile";
import type { Coord, MapFile, TileDef } from "../lib/types";
import { squareSlot } from "./casting";
import { TICK_MS } from "./constants";
import { GameSession } from "./GameSession";

const FIELD_SIZE = 11;
const CASTER: Coord = { x: 5, y: 5, z: 0 };
const BODY_HEIGHT = 4;
const BLOCK_HEIGHT = 4;
const FALL_WATCH_MS = 2_000;
const SWING_WATCH_MS = 5_000;
const REACH = { cells: 8, height: 8 };

function body(
  id: string,
  weapon: Record<string, unknown> = {},
  kit: string[] = [],
  battler: Record<string, unknown> = {},
): TileDef {
  return tile({
    id,
    height: BODY_HEIGHT,
    kind: "battler",
    actor: true,
    directional: true,
    walkable: false,
    affectedByGravity: true,
    variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
    interactions: {
      battler: {
        baseHp: 8,
        masteries: { toughness: 40 },
        naturalWeapon: {
          type: "weapon",
          damage: 1,
          def: 0,
          accuracy: 100,
          variance: 0,
          spd: 100,
          mastery: "fist",
          ...weapon,
        },
        ...(kit.length
          ? { kit: kit.map((tileId) => ({ slot: "weapon", tileId, chance: 100 })) }
          : {}),
        ...battler,
      },
    },
  });
}

function worn(id: string, item: Record<string, unknown>): TileDef {
  return tile({
    id,
    kind: "item",
    lightPassing: true,
    intangible: true,
    affectedByGravity: true,
    interactions: { item },
  });
}

function stone(id: string, effect: Record<string, unknown>): TileDef {
  return tile({
    id,
    kind: "item",
    lightPassing: true,
    intangible: true,
    affectedByGravity: true,
    interactions: {
      item: {
        type: "stone",
        cooldownMs: 10_000,
        reach: REACH,
        effect: { kind: "bolt", ...effect },
      },
    },
  });
}

const STONES: TileDef[] = [
  stone("shove-stone", { on: "target", knockback: 1 }),
  stone("hurl-stone", { on: "target", knockback: 3 }),
  stone("blast-stone", {
    on: "caster",
    area: {
      shape: "circle",
      radius: 2,
      height: 2,
      affects: "others",
      throughWalls: true,
      knockback: 1,
    },
  }),
];

function field(): MapFile {
  let map = emptyMap();
  for (let y = 0; y < FIELD_SIZE; y++) {
    for (let x = 0; x < FIELD_SIZE; x++) map = replaceStack(map, x, y, 0, [{ tileId: "grass" }]);
  }
  return map;
}

function withCaster(map: MapFile, at: Coord = CASTER): MapFile {
  return standing(map, at, { tileId: "player", direction: "e" as const });
}

function withRat(map: MapFile, at: Coord, tileId = "rat"): MapFile {
  return standing(map, at, { tileId, direction: "w" as const, owner: ratId(at) });
}

function standing(
  map: MapFile,
  at: Coord,
  placed: { tileId: string; direction: "e" | "w"; owner?: string },
): MapFile {
  const under = at.z === 0 ? [{ tileId: "grass" }] : [];
  return replaceStack(map, at.x, at.y, at.z, [...under, placed]);
}

function withWall(map: MapFile, at: Coord): MapFile {
  return replaceStack(map, at.x, at.y, at.z, [{ tileId: "grass" }, { tileId: "wall" }]);
}

/** A walkable block on the ground: its top is the floor of the level above. */
function withPlateau(map: MapFile, cells: readonly Coord[]): MapFile {
  let next = map;
  for (const at of cells) {
    next = replaceStack(next, at.x, at.y, 0, [{ tileId: "grass" }, { tileId: "block" }]);
  }
  return next;
}

function ratId(at: Coord): string {
  return `npc:${at.x},${at.y},${at.z}`;
}

function session(map: MapFile, playerKit: string, playerWeapon: Record<string, unknown> = {}) {
  const tiles = [
    tile({ id: "grass" }),
    tile({ id: "wall", height: BLOCK_HEIGHT, lightPassing: false }),
    tile({ id: "block", height: BLOCK_HEIGHT, walkable: true }),
    body("rat"),
    body("rooted-rat", {}, [], { knockbackImmune: true }),
    body("mailed-rat", {}, [], { kit: [{ slot: "armor", tileId: "anchor-mail", chance: 100 }] }),
    body("shielded-rat", {}, [], {
      kit: [{ slot: "offhand", tileId: "tower-shield", chance: 100 }],
    }),
    worn("anchor-mail", { type: "armor", def: 0, knockbackImmune: true }),
    worn("tower-shield", { type: "shield", def: 0, knockbackImmune: true }),
    body("player", playerWeapon, playerKit ? [playerKit] : []),
    ...STONES,
  ];
  return new GameSession(map, tiles);
}

function cellOf(play: GameSession, id: string): Coord | null {
  const at = play.actorPosition(id);
  return at ? { x: at.x, y: at.y, z: at.z } : null;
}

function castAt(play: GameSession, at: Coord) {
  play.setTarget(ratId(at));
  expect(play.cast(squareSlot("weapon"))).toBe(true);
}

function east(of: Coord, cells = 1): Coord {
  return { ...of, x: of.x + cells };
}

function south(of: Coord): Coord {
  return { ...of, y: of.y + 1 };
}

describe("a bolt that knocks back", () => {
  it("sends its target straight away from the caster", () => {
    const rat = east(CASTER, 2);
    const play = session(withRat(withCaster(field()), rat), "shove-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(east(rat));
  });

  it("leaves its target facing the way it was", () => {
    const rat = east(CASTER, 2);
    const play = session(withRat(withCaster(field()), rat), "hurl-stone");

    castAt(play, rat);

    expect(play.actorPosition(ratId(rat))?.direction).toBe("w");
  });

  it("is drawn as travel over the distance it moved", () => {
    const rat = east(CASTER, 2);
    const play = session(withRat(withCaster(field()), rat), "hurl-stone");

    castAt(play, rat);

    const knocked = play.actorSnapshots().find((actor) => actor.id === ratId(rat));
    expect(knocked?.strike).toMatchObject({ kind: "knockback", dx: 3, dy: 0, dElev: 0 });
  });

  it("sends a target on an exact diagonal east or west, not through the corner", () => {
    const rat = south(east(CASTER));
    const play = session(withRat(withCaster(field()), rat), "shove-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(east(rat));
  });

  it("sends a diagonal target north or south when east or west is closed", () => {
    const rat = south(east(CASTER));
    const play = session(withWall(withRat(withCaster(field()), rat), east(rat)), "shove-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(south(rat));
  });

  it("does not turn a target that is not on a diagonal", () => {
    const rat = south(east(CASTER, 2));
    const play = session(withWall(withRat(withCaster(field()), rat), east(rat)), "shove-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(rat);
  });

  it("stops at the first cell its target could not have walked into", () => {
    const rat = east(CASTER, 2);
    const play = session(withWall(withRat(withCaster(field()), rat), east(rat, 3)), "hurl-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(east(rat, 2));
  });

  it("stops at another body", () => {
    const rat = east(CASTER, 2);
    const behind = east(rat);
    const play = session(withRat(withRat(withCaster(field()), rat), behind), "hurl-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(rat);
    expect(cellOf(play, ratId(behind))).toEqual(behind);
  });

  it("drops a target sent over a ledge, and carries it no further", () => {
    const up = (at: Coord): Coord => ({ ...at, z: 1 });
    const plateau = [CASTER, east(CASTER), east(CASTER, 2)];
    const rat = up(east(CASTER, 2));
    const play = session(
      withRat(withCaster(withPlateau(field(), plateau), up(CASTER)), rat),
      "hurl-stone",
    );

    castAt(play, rat);
    for (let ms = 0; ms < FALL_WATCH_MS; ms += TICK_MS) play.tick();

    expect(cellOf(play, ratId(rat))).toEqual(east(CASTER, 3));
  });
});

describe("a body that cannot be knocked back", () => {
  it.each([
    ["is one authored immune", "rooted-rat"],
    ["wears armour that makes it immune", "mailed-rat"],
    ["holds a shield that makes it immune", "shielded-rat"],
  ])("%s", (_why, tileId) => {
    const rat = east(CASTER, 2);
    const play = session(withRat(withCaster(field()), rat, tileId), "hurl-stone");

    castAt(play, rat);

    expect(cellOf(play, ratId(rat))).toEqual(rat);
  });
});

describe("an area that knocks back", () => {
  it("sends every body away from its centre and leaves the caster where it is", () => {
    const eastRat = east(CASTER);
    const northRat: Coord = { ...CASTER, y: CASTER.y - 2 };
    const play = session(withRat(withRat(withCaster(field()), eastRat), northRat), "blast-stone");

    expect(play.cast(squareSlot("weapon"))).toBe(true);

    expect(cellOf(play, ratId(eastRat))).toEqual(east(eastRat));
    expect(cellOf(play, ratId(northRat))).toEqual({ ...northRat, y: northRat.y - 1 });
    expect(cellOf(play, "local")).toEqual(CASTER);
  });
});

describe("a weapon that knocks back", () => {
  it("moves its target when a blow lands", () => {
    const rat = east(CASTER);
    const play = session(withRat(withCaster(field()), rat), "", { knockback: 2 });
    play.setTarget(ratId(rat));
    play.setAttackMode(true);

    const there = () => cellOf(play, ratId(rat))?.x === rat.x;
    for (let ms = 0; ms < SWING_WATCH_MS && there(); ms += TICK_MS) play.tick();

    expect(cellOf(play, ratId(rat))).toEqual(east(rat, 2));
  });
});
