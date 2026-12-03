import { describe, expect, it } from "vitest";
import statusesJson from "../../data/statuses.json";
import tilesJson from "../../data/tiles.json";
import { resolveAddStatus, resolveEndure } from "../lib/interactions";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { statusesById } from "../lib/status";
import type { Coord, MapFile, TileDef } from "../lib/types";
import { normalizeTileDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { TICK_MS } from "./constants";
import { EndureIndex, FIRE_REACH_CELLS, applyConsumed, neighboursOf } from "./endure";
import { squareSlot } from "./casting";
import { GameSession } from "./GameSession";
import { findSpawnPoints } from "./respawn";
import { Rng } from "./rng";

const frame = {
  sprite: {
    tilesetId: "basic",
    rect: { x: 0, y: 0, w: 1, h: 1 },
    base: { x: 0, y: 0 },
  },
  durationMs: 200,
};

function tile(partial: Record<string, unknown>): TileDef {
  return normalizeTileDef({
    name: partial.id,
    height: 0,
    directional: false,
    variants: { default: [frame] },
    attributes: {},
    kind: "prop",
    ...partial,
  });
}

const BURN_MS = 8_000;
const BURN_PER_SECOND = 4;
const GRASS_DURABILITY = 12;
const TREE_DURABILITY = 40;
const FLAME_LIFETIME_MS = 20_000;
/** Ten times what a flame's lifetime can burn, so only the flame going out can save it. */
const OAK_DURABILITY = (FLAME_LIFETIME_MS / 1_000) * BURN_PER_SECOND * 10;

const catalogue = statusesById([
  {
    id: "burned",
    name: "Burned",
    description: "Searing. Hurts fast, and is over fast.",
    tone: "bad",
    fromMs: BURN_MS,
    toMs: BURN_MS,
    stacks: true,
    maxMs: BURN_MS * 3,
    everyMs: 1_000,
    effects: { hp: `0 - ${BURN_PER_SECOND}` },
  },
]);

const tiles: TileDef[] = [
  tile({ id: "dirt" }),
  tile({
    id: "grass",
    interactions: {
      endure: {
        durability: GRASS_DURABILITY,
        suffers: [{ statusId: "burned", tileId: "dirt" }],
      },
    },
  }),
  tile({
    id: "tree",
    height: 4,
    walkable: false,
    interactions: {
      endure: {
        durability: TREE_DURABILITY,
        suffers: [{ statusId: "burned", tileId: "" }],
      },
    },
  }),
  tile({
    id: "oak",
    height: 4,
    walkable: false,
    interactions: {
      endure: {
        durability: OAK_DURABILITY,
        suffers: [{ statusId: "burned", tileId: "" }],
      },
    },
  }),
  tile({ id: "stone", height: 4, walkable: false }),
  tile({
    id: "kindling",
    interactions: {
      endure: {
        durability: GRASS_DURABILITY,
        suffers: [{ statusId: "burned", tileId: "cinder" }],
      },
    },
  }),
  tile({
    id: "cinder",
    kind: "item",
    interactions: { item: { type: "container", size: 1, equippable: false } },
  }),
  tile({
    id: "flame",
    height: 2,
    intangible: true,
    lightPassing: true,
    interactions: { addStatus: { trigger: "step", statusId: "burned", ground: true } },
  }),
  tile({
    id: "fading-flame",
    height: 2,
    intangible: true,
    lightPassing: true,
    interactions: {
      addStatus: { trigger: "step", statusId: "burned", ground: true },
      decay: { tileId: "", fromMs: FLAME_LIFETIME_MS, toMs: FLAME_LIFETIME_MS },
    },
  }),
  tile({ id: "water", interactions: { removeStatus: { trigger: "step", statusId: "burned" } } }),
  tile({
    id: "haunt",
    height: 2,
    intangible: true,
    interactions: { addStatus: { trigger: "step", statusId: "cursed", ground: true } },
  }),
  tile({
    id: "unlit",
    height: 2,
    intangible: true,
    interactions: { addStatus: { trigger: "step", statusId: "", ground: true } },
  }),
  tile({
    id: "player",
    height: 4,
    kind: "battler",
    directional: true,
    walkable: false,
    variants: { n: [frame], e: [frame], s: [frame], w: [frame] },
    interactions: {
      battler: {
        masteries: { toughness: 40 },
        naturalWeapon: {
          type: "weapon",
          damage: 1,
          def: 0,
          accuracy: 50,
          variance: 0,
          spd: 50,
          mastery: "fist",
        },
      },
    },
  }),
];

const tilesById = tilesByIdFromList(tiles);
const BURNED = catalogue.burned!;
const ORIGIN: Coord = { x: 0, y: 0, z: 0 };

function grassEndure() {
  return resolveEndure(tilesById.grass!)!;
}

function run(session: GameSession, ticks: number) {
  for (let i = 0; i < ticks; i++) session.tick(TICK_MS);
}

function stackIds(map: MapFile, x: number, y: number, z = 0): string[] {
  return getStack(map, x, y, z).map((placed) => placed.tileId);
}

function world(cells: { at: Coord; stack: string[] }[]): MapFile {
  let map = emptyMap();
  for (const { at, stack } of cells) {
    map = replaceStack(
      map,
      at.x,
      at.y,
      at.z,
      stack.map((tileId) => ({ tileId })),
    );
  }
  return replaceStack(map, 9, 9, 0, [{ tileId: "dirt" }, { tileId: "player", direction: "s" }]);
}

describe("resolveEndure", () => {
  it("reads an authored block", () => {
    expect(resolveEndure(tilesById.grass!)).toEqual({
      durability: GRASS_DURABILITY,
      suffers: [{ statusId: "burned", tileId: "dirt" }],
    });
  });

  it("keeps a blank target, because that is how a tile says it vanishes", () => {
    expect(resolveEndure(tilesById.tree!)?.suffers[0]?.tileId).toBe("");
  });

  it("refuses a block with no durability in it", () => {
    const inert = tile({
      id: "inert",
      interactions: {
        endure: { durability: 0, suffers: [{ statusId: "burned", tileId: "" }] },
      },
    });
    expect(resolveEndure(inert)).toBeNull();
  });

  it("refuses a pool nothing can spend", () => {
    const inert = tile({
      id: "sealed",
      interactions: { endure: { durability: 10, suffers: [] } },
    });
    expect(resolveEndure(inert)).toBeNull();
  });

  it("is nothing on a tile with no block at all", () => {
    expect(resolveEndure(tilesById.stone!)).toBeNull();
  });
});

describe("addStatus on the ground", () => {
  it("reads the flag off an authored block", () => {
    expect(resolveAddStatus(tilesById.flame!)).toEqual({
      trigger: "step",
      statusId: "burned",
      ground: true,
    });
  });

  it("refuses a block naming no status, flag or not", () => {
    expect(resolveAddStatus(tilesById.unlit!)).toBeNull();
  });

  it("leaves the ground alone when the flag is off", () => {
    const brazier = tile({
      id: "brazier",
      height: 2,
      intangible: true,
      interactions: { addStatus: { trigger: "step", statusId: "burned" } },
    });
    const play = new GameSession(
      world([{ at: ORIGIN, stack: ["grass", "brazier"] }]),
      [...tiles, brazier],
      { statuses: catalogue },
    );
    run(play, Math.ceil(BURN_MS / TICK_MS));
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["grass", "brazier"]);
  });
});

describe("EndureIndex", () => {
  function index() {
    return new EndureIndex(new Rng(1));
  }

  it("holds nothing until something is actually inflicted", () => {
    expect(index().pending()).toBe(false);
  });

  it("refuses a status the tile does not suffer", () => {
    const endure = index();
    const chill = statusesById([
      {
        id: "chilled",
        name: "Chilled",
        description: "Numbing.",
        tone: "bad",
        fromMs: 1_000,
        toMs: 1_000,
        stacks: false,
        maxMs: 1_000,
        everyMs: 1_000,
        effects: { hp: "0 - 1" },
      },
    ]).chilled!;
    expect(endure.afflict(ORIGIN, "grass", grassEndure(), chill)).toBe(false);
    expect(endure.pending()).toBe(false);
  });

  it("adds to a status already running, so two burning neighbours feed a third", () => {
    const endure = index();
    expect(endure.afflict(ORIGIN, "grass", grassEndure(), BURNED)).toBe(true);
    expect(endure.afflict(ORIGIN, "grass", grassEndure(), BURNED)).toBe(true);
    expect(endure.statusesAt(ORIGIN, "grass")).toHaveLength(1);
    expect(endure.statusesAt(ORIGIN, "grass")[0]?.remainingMs).toBe(BURN_MS * 2);
  });

  describe("a source held on a placement", () => {
    const EVERY_MS = 1_000;
    const hold = (endure: EndureIndex) =>
      endure.hold(ORIGIN, "grass", grassEndure(), BURNED, TICK_MS, EVERY_MS);

    it("catches on contact, then takes one more helping a second", () => {
      const endure = index();
      expect(hold(endure)).toBe(true);
      expect(endure.statusesAt(ORIGIN, "grass")[0]?.remainingMs).toBe(BURN_MS);

      const ticksPerSecond = Math.round(EVERY_MS / TICK_MS);
      for (let i = 1; i < ticksPerSecond; i++) expect(hold(endure)).toBe(false);
      expect(hold(endure)).toBe(true);
      expect(endure.statusesAt(ORIGIN, "grass")[0]?.remainingMs).toBe(BURN_MS * 2);
    });

    it("stops adding at the status's own ceiling", () => {
      const endure = index();
      for (let i = 0; i < Math.round((EVERY_MS * 10) / TICK_MS); i++) hold(endure);
      expect(endure.statusesAt(ORIGIN, "grass")[0]?.remainingMs).toBe(BURNED.maxMs);
    });

    it("renews a burn that ran out on a tile that survived it, on the next tick", () => {
      const endure = index();
      endure.afflict(ORIGIN, "tree", resolveEndure(tilesById.tree!)!, BURNED);
      for (let ms = 0; ms < BURN_MS + TICK_MS; ms += TICK_MS) endure.advance(TICK_MS, catalogue);
      expect(endure.statusesAt(ORIGIN, "tree")).toHaveLength(0);

      expect(
        endure.hold(ORIGIN, "tree", resolveEndure(tilesById.tree!)!, BURNED, TICK_MS, EVERY_MS),
      ).toBe(true);
      expect(endure.statusesAt(ORIGIN, "tree")).toHaveLength(1);
    });
  });

  it("spends the pool at the status's own cadence", () => {
    const endure = index();
    endure.afflict(ORIGIN, "grass", grassEndure(), BURNED);

    for (let i = 0; i < Math.round(2_000 / TICK_MS); i++) {
      expect(endure.advance(TICK_MS, catalogue)).toEqual([]);
    }
    expect([...endure.afflicted()][0]?.hp).toBe(GRASS_DURABILITY - BURN_PER_SECOND * 2);
  });

  it("hands back what the placement becomes", () => {
    const endure = index();
    endure.afflict(ORIGIN, "grass", grassEndure(), BURNED);

    let consumed = endure.advance(TICK_MS, catalogue);
    for (let ms = TICK_MS; consumed.length === 0 && ms < BURN_MS; ms += TICK_MS) {
      consumed = endure.advance(TICK_MS, catalogue);
    }

    expect(consumed).toHaveLength(1);
    expect(consumed[0]?.becomes).toBe("dirt");
    expect(consumed[0]?.statusId).toBe("burned");
    expect(endure.pending()).toBe(false);
  });

  it("carries the caster and the elements onto what it hands back", () => {
    const endure = index();
    endure.afflict(ORIGIN, "grass", grassEndure(), BURNED, undefined, "arcanist", ["fire"]);

    let consumed = endure.advance(TICK_MS, catalogue);
    while (consumed.length === 0) consumed = endure.advance(TICK_MS, catalogue);
    expect(consumed[0]?.causedBy).toBe("arcanist");
    expect(consumed[0]?.elements).toEqual(["fire"]);
  });

  it("keeps the damage when a burn ends without finishing the job", () => {
    const endure = index();
    endure.afflict(ORIGIN, "tree", resolveEndure(tilesById.tree!)!, BURNED);

    for (let ms = 0; ms < BURN_MS + TICK_MS; ms += TICK_MS) {
      endure.advance(TICK_MS, catalogue);
    }
    const pool = [...endure.afflicted()][0];
    expect(pool?.statuses).toHaveLength(0);
    expect(pool?.hp).toBe(TREE_DURABILITY - BURN_PER_SECOND * (BURN_MS / 1_000));
    expect(endure.pending()).toBe(false);
  });
});

describe("what is reported as alight", () => {
  function index() {
    return new EndureIndex(new Rng(1));
  }

  it("names the placement, not the stack index", () => {
    const endure = index();
    endure.afflict(ORIGIN, "grass", grassEndure(), BURNED);

    expect(endure.afflictedPlacements()).toEqual([
      { x: 0, y: 0, z: 0, tileId: "grass", defIds: ["burned"] },
    ]);
  });

  it("says nothing about a world with no fire in it", () => {
    expect(index().afflictedPlacements()).toEqual([]);
  });

  it("drops a tree that is damaged but no longer burning", () => {
    const endure = index();
    endure.afflict(ORIGIN, "tree", resolveEndure(tilesById.tree!)!, BURNED);
    for (let ms = 0; ms < BURN_MS + TICK_MS; ms += TICK_MS) {
      endure.advance(TICK_MS, catalogue);
    }

    expect(endure.pending()).toBe(false);
    expect(endure.afflictedPlacements()).toEqual([]);
  });

  it("reaches the snapshot, and goes quiet when the fire does", () => {
    const play = new GameSession(world([{ at: ORIGIN, stack: ["grass", "flame"] }]), tiles, {
      statuses: catalogue,
    });
    play.tick(TICK_MS);
    expect(play.getSnapshot("local").afflicted).toEqual([
      { x: 0, y: 0, z: 0, tileId: "grass", defIds: ["burned"] },
    ]);

    run(play, Math.ceil(((GRASS_DURABILITY / BURN_PER_SECOND) * 1_000) / TICK_MS) + 2);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "flame"]);
    expect(play.getSnapshot("local").afflicted).toEqual([]);
  });
});

describe("neighboursOf", () => {
  it("never reaches diagonally, so a one-cell firebreak holds", () => {
    expect(neighboursOf(ORIGIN)).toEqual([
      { x: 1, y: 0, z: 0 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: -1, z: 0 },
    ]);
  });
});

describe("applyConsumed", () => {
  it("turns a placement into what it becomes", () => {
    const map = world([{ at: ORIGIN, stack: ["grass"] }]);
    const { map: next, changed } = applyConsumed(
      map,
      [
        {
          cell: ORIGIN,
          tileId: "grass",
          statusId: "burned",
          becomes: "dirt",
        },
      ],
      tilesById,
    );

    expect(stackIds(next, 0, 0)).toEqual(["dirt"]);
    expect(changed).toEqual([ORIGIN]);
  });

  it("removes it entirely when what it becomes is blank", () => {
    const map = world([{ at: ORIGIN, stack: ["dirt", "tree"] }]);
    const { map: next } = applyConsumed(
      map,
      [
        {
          cell: ORIGIN,
          tileId: "tree",
          statusId: "burned",
          becomes: "",
        },
      ],
      tilesById,
    );

    expect(stackIds(next, 0, 0)).toEqual(["dirt"]);
  });

  it("leaves the placement alone when the target has left the catalogue", () => {
    const map = world([{ at: ORIGIN, stack: ["grass"] }]);
    const { map: next, changed } = applyConsumed(
      map,
      [
        {
          cell: ORIGIN,
          tileId: "grass",
          statusId: "burned",
          becomes: "ash",
        },
      ],
      tilesById,
    );

    expect(stackIds(next, 0, 0)).toEqual(["grass"]);
    expect(changed).toEqual([]);
  });
});

describe("a flame in a world", () => {
  function session(map: MapFile) {
    return new GameSession(map, tiles, { statuses: catalogue });
  }

  it("burns the ground it is standing in", () => {
    const play = session(world([{ at: ORIGIN, stack: ["grass", "flame"] }]));
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["grass", "flame"]);

    run(play, Math.ceil(((GRASS_DURABILITY / BURN_PER_SECOND) * 1_000) / TICK_MS) + 2);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "flame"]);
  });

  it("gives an item its id when wear turns a placement into one", () => {
    const play = session(world([{ at: ORIGIN, stack: ["dirt", "kindling", "flame"] }]));

    run(play, Math.ceil(((GRASS_DURABILITY / BURN_PER_SECOND) * 1_000) / TICK_MS) + 2);
    const cinder = getStack(play.getMap(), 0, 0, 0).find((placed) => placed.tileId === "cinder");
    expect(cinder?.itemId).toBeTruthy();
  });

  it("leaves alone what it has nothing to say to", () => {
    const play = session(world([{ at: ORIGIN, stack: ["stone", "flame"] }]));
    run(play, Math.ceil(BURN_MS / TICK_MS) + 2);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["stone", "flame"]);
  });

  it("inflicts nothing when the catalogue has never heard of the status", () => {
    const play = session(world([{ at: ORIGIN, stack: ["grass", "haunt"] }]));
    run(play, Math.ceil(BURN_MS / TICK_MS) + 2);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["grass", "haunt"]);
  });

  it("keeps burning, so an eternal flame eventually gets through a tree", () => {
    const play = session(world([{ at: ORIGIN, stack: ["dirt", "tree", "flame"] }]));
    run(play, Math.ceil((BURN_MS * 3) / TICK_MS));
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "flame"]);
  });

  it("goes out over water before it can burn what stands there", () => {
    const play = session(world([{ at: ORIGIN, stack: ["dirt", "water", "grass", "flame"] }]));
    run(play, Math.ceil(BURN_MS / TICK_MS) + 2);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "water", "grass"]);
  });

  it("does not spread into water", () => {
    const play = session(
      world([
        { at: ORIGIN, stack: ["grass", "fading-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["dirt", "water", "grass"] },
      ]),
    );
    run(play, Math.ceil(FLAME_LIFETIME_MS / 2 / TICK_MS));
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["dirt", "water", "grass"]);
  });

  it("goes out the moment it is in water, even one that would burn forever", () => {
    const play = session(world([{ at: ORIGIN, stack: ["dirt", "water"] }]));
    expect(play.runCommand("/tile flame 0 0 0", "local").ok).toBe(true);
    expect(stackIds(play.getMap(), 0, 0)).toContain("flame");
    play.tick(TICK_MS);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "water"]);
  });

  function grassRow(length: number, flame: string): { at: Coord; stack: string[] }[] {
    return Array.from({ length }, (_, x) => ({
      at: { x, y: 0, z: 0 },
      stack: x === 0 ? ["grass", flame] : ["grass"],
    }));
  }

  it("spreads along the grass while a flame that goes out by itself lasts", () => {
    const play = session(world(grassRow(FIRE_REACH_CELLS + 1, "fading-flame")));
    run(play, Math.ceil(FLAME_LIFETIME_MS / 2 / TICK_MS));
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "fading-flame"]);
    for (let x = 1; x <= FIRE_REACH_CELLS; x++)
      expect(stackIds(play.getMap(), x, 0)).toEqual(["dirt"]);
  });

  it("goes no further than its reach from the flame, however long the flame lasts", () => {
    const lastCaught = FIRE_REACH_CELLS;
    const play = session(world(grassRow(lastCaught + 3, "fading-flame")));
    run(play, Math.ceil(FLAME_LIFETIME_MS / TICK_MS));
    expect(stackIds(play.getMap(), lastCaught, 0)).toEqual(["dirt"]);
    expect(stackIds(play.getMap(), lastCaught + 1, 0)).toEqual(["grass"]);
  });

  it("goes out once that flame is gone, leaving standing what it had not finished", () => {
    const play = session(
      world([
        { at: ORIGIN, stack: ["grass", "fading-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["dirt", "oak"] },
      ]),
    );
    run(play, Math.ceil((FLAME_LIFETIME_MS + BURN_MS * 4) / TICK_MS));
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["dirt", "oak"]);
    expect(play.isAtRest()).toBe(true);
  });

  it("never spreads from a flame that does not go out, so a hearth cannot burn the map", () => {
    const play = session(world(grassRow(2, "flame")));
    run(play, Math.ceil((BURN_MS * 4) / TICK_MS));
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "flame"]);
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["grass"]);
  });

  it("keeps a tree beside it alight until it falls, after the grass under the flame is gone", () => {
    const play = session(
      world([
        { at: ORIGIN, stack: ["grass", "fading-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["dirt", "tree"] },
      ]),
    );
    const grassSeconds = GRASS_DURABILITY / BURN_PER_SECOND;
    const treeSeconds = TREE_DURABILITY / BURN_PER_SECOND;
    run(play, Math.ceil(((grassSeconds + treeSeconds + 2) * 1_000) / TICK_MS));
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["dirt"]);
  });

  describe("up and down a column", () => {
    const ABOVE: Coord = { x: 0, y: 0, z: 1 };
    const BELOW_FLAME = { at: ORIGIN, stack: ["dirt", "tree", "fading-flame"] };
    const burnFor = (cells: { at: Coord; stack: string[] }[]) => {
      const play = session(world(cells));
      run(play, Math.ceil(FLAME_LIFETIME_MS / TICK_MS));
      return play;
    };

    it("climbs into what burns on the level above", () => {
      const play = burnFor([BELOW_FLAME, { at: ABOVE, stack: ["tree"] }]);
      expect(stackIds(play.getMap(), 0, 0, 1)).toEqual([]);
    });

    it("is stopped going up by something between them that does not burn", () => {
      const play = burnFor([BELOW_FLAME, { at: ABOVE, stack: ["stone", "tree"] }]);
      expect(stackIds(play.getMap(), 0, 0, 1)).toEqual(["stone", "tree"]);
    });

    it("is stopped going down by the floor it burns on", () => {
      const play = burnFor([
        { at: ORIGIN, stack: ["dirt", "tree"] },
        { at: ABOVE, stack: ["dirt", "grass", "fading-flame"] },
      ]);
      expect(stackIds(play.getMap(), 0, 0, 0)).toEqual(["dirt", "tree"]);
    });

    it("climbs only from a placement with reach left, so the cell beside a flame burns but does not climb", () => {
      const play = burnFor([
        { at: ORIGIN, stack: ["grass", "fading-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["dirt", "tree"] },
        { at: { x: 1, y: 0, z: 1 }, stack: ["tree"] },
      ]);
      expect(stackIds(play.getMap(), 1, 0, 0)).toEqual(["dirt"]);
      expect(stackIds(play.getMap(), 1, 0, 1)).toEqual(["tree"]);
    });
  });

  it("does not rest while anything is burning", () => {
    const play = session(world([{ at: ORIGIN, stack: ["grass", "flame"] }]));
    play.tick(TICK_MS);
    expect(play.isAtRest()).toBe(false);
  });

  it("rests again once the fire has nothing left to take", () => {
    const play = session(world([{ at: ORIGIN, stack: ["stone", "flame"] }]));
    run(play, Math.ceil(BURN_MS / TICK_MS) + 2);
    expect(play.isAtRest()).toBe(true);
  });
});

describe("the content in data/", () => {
  const authoredTiles = (tilesJson as unknown[]).map((raw) =>
    normalizeTileDef(raw as Record<string, unknown>),
  );
  const authoredStatuses = statusesById(statusesJson as never);

  function board(cells: { at: Coord; stack: string[] }[]): MapFile {
    let map = emptyMap();
    for (const { at, stack } of cells) {
      map = replaceStack(
        map,
        at.x,
        at.y,
        at.z,
        stack.map((tileId) => ({ tileId })),
      );
    }
    return replaceStack(map, 9, 9, 0, [{ tileId: "grass" }, { tileId: "player", direction: "s" }]);
  }

  function burn(cells: { at: Coord; stack: string[] }[], ms: number) {
    const play = new GameSession(board(cells), authoredTiles, {
      statuses: authoredStatuses,
    });
    run(play, Math.ceil(ms / TICK_MS));
    return play;
  }

  it("burns grass off the ground under a flame", () => {
    const play = burn([{ at: ORIGIN, stack: ["sand", "grass", "flame"] }], 30_000);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["sand", "flame"]);
  });

  it("carries an arcane flame into the grass beside it", () => {
    const play = burn(
      [
        { at: ORIGIN, stack: ["sand", "grass", "arcane-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["sand", "grass"] },
      ],
      30_000,
    );
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["sand"]);
  });

  it("fells a tree beside an arcane flame", () => {
    const play = burn(
      [
        { at: ORIGIN, stack: ["grass", "arcane-flame"] },
        { at: { x: 1, y: 0, z: 0 }, stack: ["dirt", "tree"] },
      ],
      30_000,
    );
    expect(stackIds(play.getMap(), 1, 0)).toEqual(["dirt"]);
  });

  it("takes a tree down, given a flame that does not go out", () => {
    const play = burn([{ at: ORIGIN, stack: ["dirt", "tree", "flame"] }], 60_000);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["dirt", "flame"]);
  });

  describe("an old tree, standing over three levels", () => {
    const column = [
      { at: ORIGIN, stack: ["dirt", "arcane-flame", "old-tree"] },
      { at: { x: 0, y: 0, z: 1 }, stack: ["old-tree-trunk", "old-tree-trunk"] },
      { at: { x: 0, y: 0, z: 2 }, stack: ["old-tree-trunk", "old-tree-crown"] },
    ];
    const has = (play: GameSession, z: number, tileId: string) =>
      stackIds(play.getMap(), 0, 0, z).includes(tileId);

    it("catches at the base and burns from the crown down, never leaving a piece in the air", () => {
      const play = new GameSession(board(column), authoredTiles, { statuses: authoredStatuses });
      const goneAt: Record<string, number> = {};
      for (let ms = 0; ms < 30_000; ms += TICK_MS) {
        play.tick(TICK_MS);
        const standing = {
          base: has(play, 0, "old-tree"),
          lowTrunks: has(play, 1, "old-tree-trunk"),
          highTrunk: has(play, 2, "old-tree-trunk"),
          crown: has(play, 2, "old-tree-crown"),
        };
        if (!standing.base) {
          expect(standing.lowTrunks || standing.highTrunk || standing.crown).toBe(false);
        }
        if (!standing.lowTrunks) expect(standing.highTrunk || standing.crown).toBe(false);
        for (const alight of play.afflictedPlacements()) {
          expect(stackIds(play.getMap(), alight.x, alight.y, alight.z)).toContain(alight.tileId);
        }
        for (const [piece, up] of Object.entries(standing)) {
          if (!up) goneAt[piece] ??= ms;
        }
      }
      expect(goneAt.crown).toBeLessThan(goneAt.base!);
      expect(goneAt.lowTrunks).toBeLessThan(goneAt.base!);
      expect(stackIds(play.getMap(), 0, 0, 1)).toEqual([]);
      expect(stackIds(play.getMap(), 0, 0, 2)).toEqual([]);
    });

    it("grows back with the trunks and crown it stood with", () => {
      const authored = board([{ at: ORIGIN, stack: ["dirt", "old-tree"] }, ...column.slice(1)]);
      const point = findSpawnPoints(authored, tilesByIdFromList(authoredTiles)).find(
        (one) => one.placed.tileId === "old-tree",
      )!;
      const play = new GameSession(board([{ at: ORIGIN, stack: ["dirt"] }]), authoredTiles, {
        statuses: authoredStatuses,
      });

      expect(play.respawnAt(point).kind).toBe("done");
      expect(stackIds(play.getMap(), 0, 0, 0)).toEqual(["dirt", "old-tree"]);
      expect(stackIds(play.getMap(), 0, 0, 1)).toEqual(["old-tree-trunk", "old-tree-trunk"]);
      expect(stackIds(play.getMap(), 0, 0, 2)).toEqual(["old-tree-trunk", "old-tree-crown"]);
    });
  });

  describe("the roots that open the Kenaz shrine", () => {
    const ROOTS = { x: 0, y: 0, z: 0 };
    const DOOR = { x: 3, y: 0, z: 0 };
    const CASTER = { x: 0, y: 1, z: 0 };

    /** The shipped player, carrying Kenaz with the arcane it asks for. */
    const kenazCaster = (): TileDef => {
      const player = structuredClone(authoredTiles.find((t) => t.id === "player")!);
      const battler = player.interactions!.battler!;
      battler.masteries = { ...battler.masteries, arcane: 10 };
      battler.kit = [...(battler.kit ?? []), { slot: "rune1", tileId: "rune-flame", chance: 100 }];
      return player;
    };

    function shrine(): GameSession {
      let map = emptyMap();
      map = replaceStack(map, ROOTS.x, ROOTS.y, ROOTS.z, [
        { tileId: "basalt" },
        { tileId: "kenaz-roots", channel: "kenaz-door" },
      ]);
      map = replaceStack(map, DOOR.x, DOOR.y, DOOR.z, [
        { tileId: "basalt" },
        { tileId: "metal-door-closed", direction: "s", channel: "kenaz-door" },
      ]);
      map = replaceStack(map, CASTER.x, CASTER.y, CASTER.z, [
        { tileId: "basalt" },
        { tileId: "player", direction: "n" },
      ]);
      const tiles = authoredTiles.map((t) => (t.id === "player" ? kenazCaster() : t));
      return new GameSession(map, tiles, { statuses: authoredStatuses });
    }

    it("open the door while Kenaz burns them and shut it when they grow back", () => {
      const play = shrine();
      play.tick(TICK_MS);
      expect(stackIds(play.getMap(), DOOR.x, DOOR.y)).toEqual(["basalt", "metal-door-closed"]);

      expect(play.cast(squareSlot("rune1"))).toBe(true);
      run(play, Math.ceil(5_000 / TICK_MS));
      expect(stackIds(play.getMap(), ROOTS.x, ROOTS.y)).toContain("kenaz-roots-burning");
      expect(stackIds(play.getMap(), DOOR.x, DOOR.y)).toEqual(["basalt", "metal-door-open"]);

      /** The flame lasts up to a minute, and roots that grow back under it catch again. */
      run(play, Math.ceil(130_000 / TICK_MS));
      expect(stackIds(play.getMap(), ROOTS.x, ROOTS.y)).toEqual(["basalt", "kenaz-roots"]);
      expect(stackIds(play.getMap(), DOOR.x, DOOR.y)).toEqual(["basalt", "metal-door-closed"]);
    });
  });

  it("leaves cobblestone alone, because nothing in it burns", () => {
    const play = burn([{ at: ORIGIN, stack: ["cobblestone", "flame"] }], 30_000);
    expect(stackIds(play.getMap(), 0, 0)).toEqual(["cobblestone", "flame"]);
    expect(play.isAtRest()).toBe(true);
  });
});
