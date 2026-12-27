import * as THREE from "three";
import { describe, expect, it } from "vitest";
import tiles from "../../../data/tiles.json";
import { faceKeysOf } from "../../lib/tileResolve";
import { CELL_SIZE, type TileDef } from "../../lib/types";
import { setStandingPoint, standUpright } from "../projectionMatrix";
import {
  buildMergedQuadGeometry,
  buildSingleQuadGeometry,
  buildSpreadQuadGeometry,
  type Quad,
} from "../worldQuads";
import { NUMBERS_PER_PART, type StillModel, type StillModels } from "./format";
import { StillPictures } from "./stillPictures";
import { loadStillModels } from "./stills";

const TILES = tiles as unknown as TileDef[];
const simple = (id: string) => ({ id, type: "simple" }) as TileDef;

/** A box a cell wide and a level tall. */
const cube = (poses = 1): StillModel => ({
  paints: [[1, 2, 3, 1]],
  parts: [{ shape: 4, paint: 0 }],
  poses: Array.from({ length: poses }, () => [0, 0, 4, 0, 4, 0, 0, 0, 0, 4, 0, 4]),
});

describe("the baked still models", () => {
  it("each belong to a tile, on a face it can draw, with every part in every pose", async () => {
    for (const [id, model] of Object.entries(await loadStillModels())) {
      const [tileId, face] = id.split("#");
      const tile = TILES.find((def) => def.id === tileId);
      expect(tile, id).toBeDefined();
      if (face !== undefined) expect(faceKeysOf(tile!), id).not.toEqual([]);
      expect(model.poses.length, id).toBeGreaterThan(0);
      for (const pose of model.poses) {
        expect(pose, id).toHaveLength(model.parts.length * NUMBERS_PER_PART);
      }
    }
  });
});

describe("StillPictures", () => {
  it("gives a cube its whole outline and keeps the picture it handed out", () => {
    const pictures = new StillPictures({ cube: cube() });
    const picture = pictures.pictureOf(simple("cube"), [], undefined)!;
    /** The diamond of a cell is 16 by 8, and a level adds 8 to its height. */
    expect(picture.foot.x).toBeGreaterThanOrEqual(8 + 1);
    expect(picture.w - picture.foot.x).toBeGreaterThanOrEqual(8 + 1);
    expect(picture.foot.y).toBeGreaterThanOrEqual(4 + 8 + 1);
    expect(picture.h - picture.foot.y).toBeGreaterThanOrEqual(4 + 1);
    expect(pictures.pictureOf(simple("cube"), [], "s")).toBe(picture);
  });

  it("never lays two pictures over each other, and starts a page when one is full", () => {
    const models: StillModels = Object.fromEntries(
      Array.from({ length: 2000 }, (_, i) => [`cube-${i}`, cube(1 + (i % 9))]),
    );
    const pictures = new StillPictures(models);
    const taken = new Map<THREE.Texture, Set<string>>();
    for (const id of Object.keys(models)) {
      const { frames, texture, sheet } = pictures.pictureOf(simple(id), [], "s")!;
      const cells = taken.get(texture) ?? new Set<string>();
      taken.set(texture, cells);
      for (const { sprite } of frames) {
        const { x, y, w, h } = sprite.rect;
        expect((x + w) * CELL_SIZE).toBeLessThanOrEqual(sheet.width);
        expect((y + h) * CELL_SIZE).toBeLessThanOrEqual(sheet.height);
        for (let i = x; i < x + w; i++) {
          for (let j = y; j < y + h; j++) {
            if (cells.has(`${i},${j}`)) throw new Error(`${id} is drawn over another`);
            cells.add(`${i},${j}`);
          }
        }
      }
    }
    expect(taken.size).toBeGreaterThan(1);
  });

  it("prefers the model of the most exact face, and falls back to the tile's own", () => {
    const pictures = new StillPictures({ wall: cube(), "wall#3": cube(2), "wall#3.1": cube(3) });
    const posesFor = (faces: string[]) =>
      pictures.pictureOf(simple("wall"), faces, undefined)?.frames.length;
    expect(posesFor(["3.1", "3"])).toBe(3);
    expect(posesFor(["3.0", "3"])).toBe(2);
    expect(posesFor(["4.0", "4"])).toBe(1);
    expect(pictures.pictureOf(simple("other"), ["3"], undefined)).toBeUndefined();
  });
});

describe("an upright quad of a merged geometry", () => {
  const foot = { x: 37, y: 84 };
  const quad = {
    x: foot.x - 11,
    y: foot.y - 20,
    w: 24,
    h: 32,
    u0: 0,
    v0: 0,
    u1: 1,
    v1: 1,
    box: { eastPx: 0, southPx: 0, foot: 0, top: 0 },
    stackBias: 0,
    lightX0: 0,
    lightY0: 0,
    lightX1: 1,
    lightY1: 1,
    unlit: false,
  } satisfies Quad;

  it("stands where the same quad stands as a mesh of its own", () => {
    const merged = buildMergedQuadGeometry([{ ...quad, upright: foot }]);
    const mesh = new THREE.Mesh(buildSingleQuadGeometry(quad));
    mesh.position.set(quad.x + quad.w / 2, quad.y + quad.h / 2, 0);
    mesh.updateMatrix();
    setStandingPoint(mesh, foot.x - mesh.position.x, foot.y - mesh.position.y);
    standUpright(mesh);
    const alone = mesh.geometry.getAttribute("position").applyMatrix4(mesh.matrix);
    for (let i = 0; i < 4; i++) {
      const corner = merged.getAttribute("position");
      expect(corner.getX(i)).toBeCloseTo(alone.getX(i));
      expect(corner.getY(i)).toBeCloseTo(alone.getY(i));
    }
  });

  it("is left to its mesh when it is one of a pile that can fall", () => {
    const pile = buildSpreadQuadGeometry({ ...quad, upright: foot }, [
      { dx: 3, dy: -2, stackNudge: 0 },
    ]);
    const corner = pile.getAttribute("position");
    expect([corner.getX(0), corner.getY(0)]).toEqual([3 - quad.w / 2, -2 + quad.h / 2]);
  });
});
