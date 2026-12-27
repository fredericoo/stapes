import * as THREE from "three";
import { type Projection, screenToWorld, wholePixel, worldToScreen } from "../lib/projection";

function linearMatrix(to: (x: number, y: number) => { x: number; y: number }): THREE.Matrix4 {
  const east = to(1, 0);
  const south = to(0, 1);
  return new THREE.Matrix4().set(
    east.x,
    south.x,
    0,
    0,
    east.y,
    south.y,
    0,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    0,
    1,
  );
}

const TO_SCREEN: Record<Projection, THREE.Matrix4> = {
  oblique: new THREE.Matrix4(),
  isometric: linearMatrix((x, y) => worldToScreen("isometric", x, y)),
};

const UPRIGHT = linearMatrix((x, y) => screenToWorld("isometric", x, y));

/** Goes between the camera's own projection and the world, which stays in world pixels. */
export function screenMatrix(projection: Projection): THREE.Matrix4 {
  return TO_SCREEN[projection];
}

const STANDING_POINT = "standingPoint";

/** Where the art's foot is, measured from the middle of its quad. A mesh without one is never stood up. */
export function setStandingPoint(mesh: THREE.Mesh, dx: number, dy: number) {
  mesh.userData[STANDING_POINT] = new THREE.Vector3(dx, dy, 0);
}

const foot = new THREE.Vector3();
const turned = new THREE.Vector3();

/**
 * Draws one quad's art square to the isometric screen, about its standing point,
 * instead of leaving it turned with the ground. Changes `mesh.matrix` only, so
 * it has to follow every `updateMatrix`.
 */
export function standUpright(mesh: THREE.Mesh) {
  const standing = mesh.userData[STANDING_POINT] as THREE.Vector3 | undefined;
  if (!standing) return;
  foot.copy(standing).multiply(mesh.scale);
  const x = mesh.position.x + foot.x;
  const y = mesh.position.y + foot.y;
  const at = worldToScreen("isometric", x, y);
  const on = screenToWorld("isometric", wholePixel(at.x), wholePixel(at.y));
  turned.copy(foot).applyMatrix4(UPRIGHT);
  mesh.matrix
    .copy(UPRIGHT)
    .scale(mesh.scale)
    .setPosition(on.x - turned.x, on.y - turned.y, mesh.position.z);
}
