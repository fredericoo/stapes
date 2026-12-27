import * as THREE from "three";
import { OCTANTS, type Octant } from "../../lib/types";
import { bodyGeometry, poseTexture } from "./bodyGeometry";
import { type bodyMaterial, writeModel } from "./bodyShader";
import type { BodyModel } from "./format";

type Painted = Pick<BodyModel, "paints" | "parts" | "poses" | "innerLinePx" | "gloss">;

type Built = { mesh: THREE.Mesh; points: THREE.DataTexture };

/** A rectangle of the sheet, and how the model stands in it. `foot` and `scale` are kept from the last picture when absent. */
type Picture = {
  x: number;
  y: number;
  w: number;
  h: number;
  foot?: { x: number; y: number };
  /** Pixels to a unit along the ground, and upwards. */
  scale?: readonly [number, number];
  poses: readonly [number, number];
  blend: number;
  turn: number;
};

/** Clockwise from above, in radians. */
export function turnBetween(from: Octant, to: Octant): number {
  return ((OCTANTS.indexOf(to) - OCTANTS.indexOf(from)) * 2 * Math.PI) / OCTANTS.length;
}

/** Draws 3D models into rectangles of a sheet, and keeps what each model needs on the graphics card. */
export class ModelPainter {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly built = new Map<string, Built>();

  constructor(private readonly material: ReturnType<typeof bodyMaterial>) {
    this.scene.matrixWorldAutoUpdate = false;
  }

  paint(
    renderer: THREE.WebGLRenderer,
    sheet: THREE.WebGLRenderTarget,
    modelId: string,
    model: Painted,
    { x, y, w, h, foot, scale, poses, blend, turn }: Picture,
  ) {
    renderer.setClearColor(0x000000, 0);
    sheet.scissorTest = true;
    sheet.viewport.set(x, y, w, h);
    sheet.scissor.set(x, y, w, h);
    renderer.setRenderTarget(sheet);
    const { mesh, points } = this.build(modelId, model);
    const { uniforms } = this.material;
    writeModel(uniforms, model, points);
    uniforms.uPicture.value.set(w, h);
    if (foot) uniforms.uFoot.value.set(foot.x, foot.y);
    if (scale) uniforms.uScale.value.set(...scale);
    uniforms.uPoses.value.set(poses[0], poses[1]);
    uniforms.uBlend.value = blend;
    uniforms.uHeading.value.set(Math.cos(turn), Math.sin(turn));
    this.scene.clear();
    this.scene.add(mesh);
    renderer.render(this.scene, this.camera);
  }

  private build(modelId: string, model: Painted): Built {
    const known = this.built.get(modelId);
    if (known) return known;
    const mesh = new THREE.Mesh(bodyGeometry(model), this.material);
    mesh.frustumCulled = false;
    const built = { mesh, points: poseTexture(model) };
    this.built.set(modelId, built);
    return built;
  }

  dispose() {
    this.material.dispose();
    for (const { mesh, points } of this.built.values()) {
      mesh.geometry.dispose();
      points.dispose();
    }
  }
}
