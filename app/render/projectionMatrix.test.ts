import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { screenMatrix, setStandingPoint, standUpright } from "./projectionMatrix";

const FOOT = { x: 4, y: 4 };

function drawnCorner(mesh: THREE.Mesh, x: number, y: number) {
  const at = new THREE.Vector3(x, y, 0)
    .applyMatrix4(mesh.matrix)
    .applyMatrix4(screenMatrix("isometric"));
  return { x: at.x, y: at.y };
}

describe("a body in the isometric view", () => {
  it("keeps its art square to the screen and its foot where it stood", () => {
    const mesh = new THREE.Mesh();
    mesh.position.set(100, 60, 0);
    setStandingPoint(mesh, FOOT.x, FOOT.y);
    mesh.updateMatrix();
    const stoodAt = drawnCorner(mesh, FOOT.x, FOOT.y);

    standUpright(mesh);

    const foot = drawnCorner(mesh, FOOT.x, FOOT.y);
    const head = drawnCorner(mesh, FOOT.x - 12, FOOT.y - 12);
    const besideHead = drawnCorner(mesh, FOOT.x - 11, FOOT.y - 12);
    expect(foot).toEqual(stoodAt);
    expect(head).toEqual({ x: foot.x - 12, y: foot.y - 12 });
    expect(besideHead).toEqual({ x: head.x + 1, y: head.y });
  });

  it("leaves a mesh that has no standing point turned with the ground", () => {
    const mesh = new THREE.Mesh();
    mesh.position.set(100, 60, 0);
    mesh.updateMatrix();
    const before = mesh.matrix.clone();
    standUpright(mesh);
    expect(mesh.matrix.equals(before)).toBe(true);
  });
});
