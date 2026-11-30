import { describe, expect, it } from "vitest";
import { emptyMap, getStack, replaceStack } from "../lib/mapData";
import { statusesById } from "../lib/status";
import type { MapFile, TileDef } from "../lib/types";
import { tilesByIdFromList } from "../lib/validation";
import { FRAME, tile } from "../lib/testTile";
import { TICK_MS, WALK_DURATION_MS } from "./constants";
import { GameSession } from "./GameSession";
import { listInteractionOptions, rankedInteractionsAt } from "./interactionOptions";
import { unsafeToStepOn } from "./pathfinding";
import { residentAt } from "./testResidents";

const TICKS_PER_STEP = Math.ceil(WALK_DURATION_MS / TICK_MS) + 1;
const TICKS_PER_SECOND = Math.round(1_000 / TICK_MS);

const BASE_HP = 40;
const TRAP_DAMAGE = 10;
const UNTRAINED_HOLD_MS = 6_000;
const MASTERED_HOLD_MS = 1_000;
const MASTERED_AGILITY = 100;

function body(id: string, masteries: Record<string, number> = {}): TileDef {
  return tile({
    id,
    height: 4,
    kind: "battler",
    actor: id !== "player",
    directional: true,
    walkable: false,
    affectedByGravity: true,
    variants: { n: [FRAME], e: [FRAME], s: [FRAME], w: [FRAME] },
    interactions: {
      battler: {
        baseHp: BASE_HP,
        masteries,
        naturalWeapon: {
          type: "weapon",
          damage: 1,
          def: 0,
          accuracy: 100,
          variance: 0,
          spd: 100,
          mastery: "fist",
        },
      },
    },
  });
}

function trapTiles(breakPercent: number): TileDef[] {
  return [
    tile({ id: "grass" }),
    body("player"),
    body("deer"),
    body("hare", { agility: MASTERED_AGILITY }),
    tile({
      id: "trap",
      kind: "item",
      interactions: {
        item: { type: "artifact" },
        switch: { targetTileId: "armed-trap", actionName: "Arm", owner: "claim" },
      },
    }),
    tile({
      id: "armed-trap",
      interactions: {
        addStatus: {
          trigger: "step",
          statusId: "trapped",
          hidden: true,
          becomes: "trap",
          breakPercent,
        },
        switch: { targetTileId: "trap", actionName: "Disarm", owner: "release" },
      },
    }),
  ];
}

const catalogue = statusesById([
  {
    id: "trapped",
    name: "Trapped",
    description: "Caught in a trap.",
    tone: "bad",
    fromMs: UNTRAINED_HOLD_MS,
    toMs: UNTRAINED_HOLD_MS,
    everyMs: 0,
    durationMs: `max(${MASTERED_HOLD_MS}, ${UNTRAINED_HOLD_MS} - 50 * AGILITY)`,
    onset: { hp: `0 - ${TRAP_DAMAGE}` },
    roots: true,
  },
]);

const TRAP_CELL = { x: 1, y: 0, z: 0, stackIndex: 1 };

/** The player stands west of the trap, facing it; the creature stands east of it. */
function world(creature: string): MapFile {
  let map = replaceStack(emptyMap(), 0, 0, 0, [
    { tileId: "grass" },
    { tileId: "player", direction: "e" },
  ]);
  map = replaceStack(map, 1, 0, 0, [{ tileId: "grass" }, { tileId: "trap" }]);
  return replaceStack(map, 2, 0, 0, [{ tileId: "grass" }, { tileId: creature, direction: "w" }]);
}

function run(play: GameSession, ticks: number) {
  for (let i = 0; i < ticks; i++) play.tick(TICK_MS);
}

function armedWorld(creature = "deer", breakPercent = 0) {
  const play = new GameSession(world(creature), trapTiles(breakPercent), { statuses: catalogue });
  expect(play.activateSwitch(TRAP_CELL)).toBe(true);
  return { play, creature: residentAt(play, 2, 0, 0) };
}

function walkOnto(play: GameSession, id: string) {
  expect(play.requestStep(id, "w")).toBe("started");
  run(play, TICKS_PER_STEP);
}

function trapAt(play: GameSession) {
  return getStack(play.getMap(), 1, 0, 0).find((placed) => placed.tileId.endsWith("trap"));
}

function hpOf(play: GameSession, id: string) {
  return play.actorSnapshots().find((actor) => actor.id === id)?.hp;
}

describe("arming a trap", () => {
  it("turns it into the armed trap, owned by whoever armed it", () => {
    const { play } = armedWorld();
    expect(trapAt(play)).toMatchObject({ tileId: "armed-trap", castBy: "local" });
  });

  it("is undone by disarming, which leaves the trap nobody's", () => {
    const { play } = armedWorld();
    expect(play.activateSwitch(TRAP_CELL)).toBe(true);
    expect(trapAt(play)).toMatchObject({ tileId: "trap" });
    expect(trapAt(play)?.castBy).toBeUndefined();
  });
});

describe("walking onto an armed trap", () => {
  it("holds the walker in place, hurts them once, and lets go", () => {
    const { play, creature } = armedWorld();
    const before = hpOf(play, creature)!;
    walkOnto(play, creature);
    run(play, 1);

    expect(hpOf(play, creature)).toBe(before - TRAP_DAMAGE);
    expect(play.requestStep(creature, "e")).toBe("refused");

    run(play, (UNTRAINED_HOLD_MS / 1_000) * TICKS_PER_SECOND);
    expect(hpOf(play, creature)).toBe(before - TRAP_DAMAGE);
    expect(play.requestStep(creature, "e")).toBe("started");
  });

  it("lets a body still turn while it is held", () => {
    const { play, creature } = armedWorld();
    walkOnto(play, creature);
    play.faceActor(creature, "n");
    const facing = play.actorSnapshots().find((actor) => actor.id === creature)?.direction;
    expect(facing).toBe("n");
  });

  it("holds an agile body for less time", () => {
    const { play, creature } = armedWorld("hare");
    walkOnto(play, creature);
    const trapped = play.statusesOf(creature)!.find((status) => status.defId === "trapped");
    expect(trapped?.durationMs).toBe(MASTERED_HOLD_MS);
  });

  it("springs shut into the unarmed trap, which belongs to nobody", () => {
    const { play, creature } = armedWorld();
    walkOnto(play, creature);
    expect(trapAt(play)).toMatchObject({ tileId: "trap" });
    expect(trapAt(play)?.castBy).toBeUndefined();
  });

  it("sometimes breaks, leaving nothing behind and telling its owner", () => {
    const { play, creature } = armedWorld("deer", 100);
    walkOnto(play, creature);
    expect(trapAt(play)).toBeUndefined();
    expect(play.drainNotices()).toContain("The trap breaks.");
  });

  it("is walked onto by creatures that avoid what hurts", () => {
    const { play } = armedWorld();
    const tilesById = tilesByIdFromList(trapTiles(0));
    expect(
      unsafeToStepOn(play.getMap(), TRAP_CELL, tilesById, catalogue, tilesById.deer!, "deer-1"),
    ).toBe(false);
  });
});

describe("the buttons on a disarmed trap", () => {
  /** The player stands at the origin facing east, and the trap is placed at `at`. */
  function buttonsWithTrapAt(at: { x: number; y: number }) {
    let map = replaceStack(emptyMap(), 0, 0, 0, [
      { tileId: "grass" },
      { tileId: "player", direction: "e" },
    ]);
    map = replaceStack(map, at.x, at.y, 0, [{ tileId: "grass" }, { tileId: "trap" }]);
    const play = new GameSession(map, trapTiles(0), { statuses: catalogue });
    const snap = play.getSnapshot();
    const options = listInteractionOptions(
      snap.map,
      tilesByIdFromList(trapTiles(0)),
      snap.self,
      [snap.self],
      null,
      snap.equipment,
    );
    return rankedInteractionsAt(options, { ...at, z: 0, stackIndex: 1 }).map((o) => o.label);
  }

  it("picks it up with the left button and arms it with the right, from beside it", () => {
    expect(buttonsWithTrapAt({ x: 1, y: 0 })).toEqual(["Hold", "Arm"]);
  });

  it("offers the same two from a corner", () => {
    expect(buttonsWithTrapAt({ x: 1, y: 1 })).toEqual(["Hold", "Arm"]);
  });
});
