import type * as THREE from "three";
import { OCTANTS, type Octant } from "../../lib/types";
import { type BodyPictures, type PictureUvs, stepAt } from "./bodyPictures";
import type { BodyModel } from "./format";

/** How long a body shows each heading it passes through while it turns. */
const TURN_STEP_MS = 40;

type Turn = { heading: Octant; turnedAtMs: number };

type Body = {
  mesh: THREE.Mesh;
  modelId: string;
  model: BodyModel;
  /** Follows a body from one cell to the next, where it is given a new mesh. */
  identity: string;
  facing: Octant;
  walking: Octant | null;
  shown: string;
};

/** The next heading on the shorter way round to `to`. */
export function turnedTowards(from: Octant, to: Octant): Octant {
  const count = OCTANTS.length;
  const way = (OCTANTS.indexOf(to) - OCTANTS.indexOf(from) + count) % count;
  if (way === 0) return from;
  const step = way <= count / 2 ? 1 : -1;
  return OCTANTS[(OCTANTS.indexOf(from) + step + count) % count]!;
}

function writeUvs(mesh: THREE.Mesh, { u0, v0, u1, v1 }: PictureUvs) {
  const uvs = mesh.geometry.attributes.uv!;
  uvs.setXY(0, u0, v0);
  uvs.setXY(1, u1, v0);
  uvs.setXY(2, u0, v1);
  uvs.setXY(3, u1, v1);
  uvs.needsUpdate = true;
}

/** Which picture each body on the map shows, as it walks and turns. */
export class BodyPoses {
  private readonly bodies = new Map<string, Body>();
  private readonly turns = new Map<string, Turn>();

  constructor(private readonly pictures: BodyPictures) {}

  get size(): number {
    return this.bodies.size;
  }

  add(key: string, body: { mesh: THREE.Mesh; modelId: string; identity: string; facing: Octant }) {
    const model = this.pictures.modelFor(body.modelId);
    if (model) this.bodies.set(key, { ...body, model, walking: null, shown: "" });
  }

  delete(key: string) {
    this.bodies.delete(key);
  }

  clear() {
    this.bodies.clear();
  }

  walk(headings: ReadonlyMap<string, { heading?: Octant }>) {
    for (const [key, body] of this.bodies) body.walking = headings.get(key)?.heading ?? null;
  }

  /** Points every mesh at its picture for this moment, and says whether any changed. */
  update(clockMs: number, isMoving: (key: string) => boolean): boolean {
    let changed = false;
    const kept = new Set<string>();
    for (const [key, body] of this.bodies) {
      kept.add(body.identity);
      const heading = this.turn(body, clockMs);
      const moving = isMoving(key);
      const step = stepAt(body.model, moving, clockMs);
      const uvs = this.pictures.place({ modelId: body.modelId, heading, moving, step });
      const shown = `${uvs.u0},${uvs.v0}`;
      if (shown === body.shown) continue;
      body.shown = shown;
      writeUvs(body.mesh, uvs);
      changed = true;
    }
    for (const identity of this.turns.keys()) {
      if (!kept.has(identity)) this.turns.delete(identity);
    }
    return changed;
  }

  private turn(body: Body, clockMs: number): Octant {
    const wanted = body.walking ?? body.facing;
    const turn = this.turns.get(body.identity);
    if (!turn) {
      this.turns.set(body.identity, { heading: wanted, turnedAtMs: clockMs });
      return wanted;
    }
    if (turn.heading !== wanted && clockMs - turn.turnedAtMs >= TURN_STEP_MS) {
      turn.heading = turnedTowards(turn.heading, wanted);
      turn.turnedAtMs = clockMs;
    }
    return turn.heading;
  }
}
