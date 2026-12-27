import * as THREE from "three";
import { OCTANTS, type Octant } from "../../lib/types";
import { bodyGeometry, poseTexture } from "./bodyGeometry";
import { bodyMaterial, PICTURE_PX, writeModel } from "./bodyShader";
import type { BodyModel, BodyModels } from "./format";

const SHEET_COLUMNS = 16;
const SHEET_PX = SHEET_COLUMNS * PICTURE_PX;
const SLOTS = SHEET_COLUMNS * SHEET_COLUMNS;

/** Pictures between one pose and the next. A walk has a few poses, and more in between move it smoothly. */
const BLENDS = 3;

const HEADING_COUNT = OCTANTS.length;

/** A body as it is drawn now. `step` counts pictures through its loop of poses. */
export type BodyPose = { modelId: string; heading: Octant; moving: boolean; step: number };

export type PictureUvs = { u0: number; v0: number; u1: number; v1: number };

type Slot = { index: number; usedAt: number };
type Built = { mesh: THREE.Mesh; points: THREE.DataTexture };

const loopOf = (model: BodyModel, moving: boolean) => (moving ? model.moving : model.standing);

export function stepAt(model: BodyModel, moving: boolean, clockMs: number): number {
  const loop = loopOf(model, moving);
  if (loop.length < 2) return 0;
  const stepMs = (moving ? model.movingStepMs : model.standingStepMs) / BLENDS;
  return Math.floor(clockMs / stepMs) % (loop.length * BLENDS);
}

/**
 * Draws bodies from their 3D models into a sheet of pictures at art
 * resolution, which the world draws like any sprite. Two bodies in the same
 * pose share a picture, and one that has not changed is not drawn again.
 */
export class BodyPictures {
  private readonly target = new THREE.WebGLRenderTarget(SHEET_PX, SHEET_PX, {
    depthBuffer: true,
    magFilter: THREE.NearestFilter,
    minFilter: THREE.NearestFilter,
    generateMipmaps: false,
  });
  private readonly material = bodyMaterial();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly built = new Map<string, Built>();
  private readonly slots = new Map<string, Slot>();
  private readonly free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private readonly wanted = new Map<string, BodyPose>();
  private uses = 0;

  constructor(
    private readonly models: BodyModels,
    private readonly humanModel: (id: string) => BodyModel | undefined,
  ) {
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.scene.matrixWorldAutoUpdate = false;
  }

  get texture(): THREE.Texture {
    return this.target.texture;
  }

  modelFor(modelId: string): BodyModel | undefined {
    return this.models[modelId] ?? this.humanModel(modelId);
  }

  /** Where the picture of `pose` is on the sheet. It is drawn by the next {@link draw}. */
  place(pose: BodyPose): PictureUvs {
    const key = `${pose.modelId}:${pose.heading}:${pose.moving ? 1 : 0}:${pose.step}`;
    let slot = this.slots.get(key);
    if (!slot) {
      slot = { index: this.free.pop() ?? this.takeOldest(), usedAt: 0 };
      this.slots.set(key, slot);
      this.wanted.set(key, pose);
    }
    slot.usedAt = ++this.uses;
    const column = slot.index % SHEET_COLUMNS;
    const row = Math.floor(slot.index / SHEET_COLUMNS);
    return {
      u0: column / SHEET_COLUMNS,
      u1: (column + 1) / SHEET_COLUMNS,
      v0: row / SHEET_COLUMNS,
      v1: (row + 1) / SHEET_COLUMNS,
    };
  }

  private takeOldest(): number {
    let oldest: string | null = null;
    let usedAt = Infinity;
    for (const [key, slot] of this.slots) {
      if (slot.usedAt >= usedAt) continue;
      oldest = key;
      usedAt = slot.usedAt;
    }
    const { index } = this.slots.get(oldest!)!;
    this.slots.delete(oldest!);
    this.wanted.delete(oldest!);
    return index;
  }

  draw(renderer: THREE.WebGLRenderer) {
    if (this.wanted.size === 0) return;
    renderer.setClearColor(0x000000, 0);
    this.target.scissorTest = true;
    for (const [key, pose] of this.wanted) {
      const { index } = this.slots.get(key)!;
      const x = (index % SHEET_COLUMNS) * PICTURE_PX;
      const y = Math.floor(index / SHEET_COLUMNS) * PICTURE_PX;
      this.target.viewport.set(x, y, PICTURE_PX, PICTURE_PX);
      this.target.scissor.set(x, y, PICTURE_PX, PICTURE_PX);
      renderer.setRenderTarget(this.target);
      this.pose(pose);
      renderer.render(this.scene, this.camera);
    }
    this.wanted.clear();
  }

  private pose({ modelId, heading, moving, step }: BodyPose) {
    const model = this.modelFor(modelId)!;
    const { mesh, points } = this.build(modelId, model);
    const loop = loopOf(model, moving);
    const at = Math.floor(step / BLENDS);
    const { uniforms } = this.material;
    writeModel(uniforms, model, points);
    uniforms.uPoses.value.set(loop[at]!, loop[(at + 1) % loop.length]!);
    uniforms.uBlend.value = (step % BLENDS) / BLENDS;
    /** `OCTANTS` runs clockwise from north, and a heading of nothing looks east. */
    const turn = ((OCTANTS.indexOf(heading) - 2) * 2 * Math.PI) / HEADING_COUNT;
    uniforms.uHeading.value.set(Math.cos(turn), Math.sin(turn));
    this.scene.clear();
    this.scene.add(mesh);
  }

  private build(modelId: string, model: BodyModel): Built {
    const known = this.built.get(modelId);
    if (known) return known;
    const mesh = new THREE.Mesh(bodyGeometry(model), this.material);
    mesh.frustumCulled = false;
    const built = { mesh, points: poseTexture(model) };
    this.built.set(modelId, built);
    return built;
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    for (const { mesh, points } of this.built.values()) {
      mesh.geometry.dispose();
      points.dispose();
    }
  }
}
