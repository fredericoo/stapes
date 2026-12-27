import * as THREE from "three";
import { CELL_SIZE, type Frame, type Octant, type TileDef } from "../../lib/types";
import { bodyMaterial, LEVEL_STRETCH } from "./bodyShader";
import type { StillModel, StillModels } from "./format";
import { ModelPainter, turnBetween } from "./modelPainter";
import { stillBounds } from "./stillBounds";

export const PAGE_PX = 2048;

const DEFAULT_STEP_MS = 200;

type Page = {
  target: THREE.WebGLRenderTarget;
  /** Where the next picture of a height goes, one shelf for each height. */
  shelves: Map<number, { x: number; y: number }>;
  freeY: number;
};

/** A picture is laid out as a tileset's sprite is, so the world's batches and frame table take it as one. */
export type StillPicture = {
  key: string;
  frames: Frame[];
  sheet: { width: number; height: number };
  texture: THREE.Texture;
  w: number;
  h: number;
  /** Where the middle of the cell is in the picture. */
  foot: { x: number; y: number };
};

type Wanted = { modelId: string; turn: number; picture: StillPicture; page: Page };

const SHEET = { width: PAGE_PX, height: PAGE_PX };

/** A still thing is drawn at the scale of the ground, because it has to meet the cells and levels around it. */
const upScale = (model: StillModel) => (model.loose ? 1 : LEVEL_STRETCH);

const wholeCells = (px: number) => Math.ceil(px / CELL_SIZE) * CELL_SIZE;

/**
 * Pictures of the 3D models of things that stay put. Unlike a body's, a picture
 * keeps its place for good, because the merged geometry of a chunk names it.
 */
export class StillPictures {
  private readonly pages: Page[] = [];
  private readonly pictures = new Map<string, StillPicture>();
  private readonly painter = new ModelPainter(bodyMaterial());
  private wanted: Wanted[] = [];

  constructor(private readonly models: StillModels) {}

  /** `faces` are the tile's faces, the most exact first. */
  pictureOf(
    def: TileDef,
    faces: readonly string[],
    facing: Octant | undefined,
  ): StillPicture | undefined {
    const modelId = faces.map((face) => `${def.id}#${face}`).find((id) => id in this.models);
    if (modelId) return this.picture(modelId, facing ?? "s");
    return def.id in this.models ? this.picture(def.id, facing ?? "s") : undefined;
  }

  private picture(modelId: string, facing: Octant): StillPicture {
    const key = `${modelId}:${facing}`;
    const known = this.pictures.get(key);
    if (known) return known;

    const model = this.models[modelId]!;
    const turn = turnBetween("s", facing);
    const bounds = stillBounds(model, turn, upScale(model));
    const w = wholeCells(bounds.right - bounds.left);
    const h = wholeCells(bounds.bottom - bounds.top);
    const { page, x, y } = this.room(w * model.poses.length, h, modelId);
    const picture: StillPicture = {
      key,
      frames: model.poses.map((_, i) => frameAt(model, x + i * w, y, w, h)),
      sheet: SHEET,
      texture: page.target.texture,
      w,
      h,
      foot: { x: -bounds.left, y: -bounds.top },
    };
    this.pictures.set(key, picture);
    this.wanted.push({ modelId, turn, picture, page });
    return picture;
  }

  private room(w: number, h: number, modelId: string): { page: Page; x: number; y: number } {
    if (w > PAGE_PX || h > PAGE_PX) throw new Error(`${modelId} is too large for a page of models`);
    for (const page of this.pages) {
      const at = roomOn(page, w, h);
      if (at) return { page, ...at };
    }
    const page = newPage();
    this.pages.push(page);
    return { page, ...roomOn(page, w, h)! };
  }

  draw(renderer: THREE.WebGLRenderer) {
    if (this.wanted.length === 0) return;
    for (const { modelId, turn, picture, page } of this.wanted) {
      const model = this.models[modelId]!;
      picture.frames.forEach(({ sprite: { rect } }, pose) => {
        this.painter.paint(renderer, page.target, modelId, model, {
          x: rect.x * CELL_SIZE,
          /** A target's rows count from the bottom, and a sprite's from the top. */
          y: PAGE_PX - rect.y * CELL_SIZE - picture.h,
          w: picture.w,
          h: picture.h,
          foot: picture.foot,
          scale: [1, upScale(model)],
          poses: [pose, pose],
          blend: 0,
          turn,
        });
      });
    }
    this.wanted = [];
  }

  dispose() {
    for (const { target } of this.pages) target.dispose();
    this.painter.dispose();
  }
}

function frameAt(model: StillModel, x: number, y: number, w: number, h: number): Frame {
  return {
    sprite: {
      rect: { x: x / CELL_SIZE, y: y / CELL_SIZE, w: w / CELL_SIZE, h: h / CELL_SIZE },
      base: { x: 0, y: 0 },
    },
    durationMs: model.stepMs ?? DEFAULT_STEP_MS,
  };
}

function newPage(): Page {
  const target = new THREE.WebGLRenderTarget(PAGE_PX, PAGE_PX, {
    depthBuffer: true,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  target.texture.colorSpace = THREE.SRGBColorSpace;
  return { target, shelves: new Map(), freeY: 0 };
}

function roomOn(page: Page, w: number, h: number): { x: number; y: number } | null {
  let shelf = page.shelves.get(h);
  if (!shelf || shelf.x + w > PAGE_PX) {
    if (page.freeY + h > PAGE_PX) return null;
    shelf = { x: 0, y: page.freeY };
    page.shelves.set(h, shelf);
    page.freeY += h;
  }
  const at = { x: shelf.x, y: shelf.y };
  shelf.x += w;
  return at;
}
