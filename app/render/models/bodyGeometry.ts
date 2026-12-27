import * as THREE from "three";
import {
  BALL_RINGS,
  BALL_SEGMENTS,
  type BodyModel,
  type ModelPart,
  NUMBERS_PER_PART,
  POINTS_PER_PART,
} from "./format";

/** The outline is the body drawn again in the outline colour, one pixel to each side and further away. */
const EDGES = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1];

const LIMB_SEGMENTS = 10;
const LIMB_CAP_RINGS = 3;

const CONE_SEGMENTS = 16;

/** The part of a model its geometry is built from. */
type Shaped = Pick<BodyModel, "parts" | "paints" | "poses">;

type Vertex = readonly [number, number, number];

type Corner = { unit: Vertex; along: number };

class Builder {
  private readonly units: number[] = [];
  private readonly parts: number[] = [];
  private readonly paints: number[] = [];
  private readonly traits: number[] = [];

  constructor(private readonly model: Shaped) {}

  private face(corners: readonly [Corner, Corner, Corner], index: number, paint: number) {
    const part = this.model.parts[index]!;
    const colours = this.model.paints[paint]!;
    for (const { unit, along } of corners) {
      this.units.push(...unit, along);
      this.parts.push(index, part.shape);
      this.paints.push(...colours);
      this.traits.push(part.within ?? 0, part.grounded ? 1 : 0, part.bare ? 1 : 0);
    }
  }

  /** Two rings of corners joined by faces, `paintAt` naming the paint of each. */
  private band(
    lower: readonly Corner[],
    upper: readonly Corner[],
    index: number,
    paintAt: (segment: number) => number,
  ) {
    for (let s = 0; s < lower.length; s++) {
      const next = (s + 1) % lower.length;
      const paint = paintAt(s);
      this.face([lower[s]!, lower[next]!, upper[next]!], index, paint);
      this.face([lower[s]!, upper[next]!, upper[s]!], index, paint);
    }
  }

  private ball(part: ModelPart, index: number) {
    const rings = Array.from({ length: BALL_RINGS + 1 }, (_, r) =>
      ringAt(-Math.PI / 2 + (Math.PI * r) / BALL_RINGS, BALL_SEGMENTS, 0),
    );
    const { paint } = part;
    for (let r = 0; r < BALL_RINGS; r++) {
      this.band(rings[r]!, rings[r + 1]!, index, (s) =>
        typeof paint === "number" ? paint : paint[r * BALL_SEGMENTS + s]!,
      );
    }
  }

  private limb(part: ModelPart, index: number) {
    const [near, far] =
      typeof part.paint === "number" ? [part.paint, part.paint] : [part.paint[0]!, part.paint[1]!];
    const cap = (along: number) => (_: unknown, r: number) => {
      const tilt = (Math.PI / 2) * (r / LIMB_CAP_RINGS);
      return { ring: ringAt(along === 0 ? tilt - Math.PI / 2 : tilt, LIMB_SEGMENTS, along) };
    };
    const split = part.split ?? 1;
    const rings = [
      ...Array.from({ length: LIMB_CAP_RINGS + 1 }, cap(0)),
      ...(split < 1 ? [{ ring: ringAt(0, LIMB_SEGMENTS, split) }] : []),
      ...Array.from({ length: LIMB_CAP_RINGS + 1 }, cap(1)),
    ];
    for (let r = 0; r + 1 < rings.length; r++) {
      const lower = rings[r]!.ring;
      const paint = r > LIMB_CAP_RINGS || lower[0]!.along >= split ? far : near;
      this.band(lower, rings[r + 1]!.ring, index, () => (split < 1 ? paint : near));
    }
  }

  private flat(part: ModelPart, index: number) {
    const corner = (unit: Vertex): Corner => ({ unit, along: 0 });
    this.face(
      [corner([1, 0, 0]), corner([0, 1, 0]), corner([0, 0, 1])],
      index,
      part.paint as number,
    );
  }

  private pixel(part: ModelPart, index: number) {
    const corner = (x: number, y: number): Corner => ({ unit: [x, y, 0], along: 0 });
    const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    this.face([a, b, c], index, part.paint as number);
    this.face([a, c, d], index, part.paint as number);
  }

  /** `along` carries which side a corner belongs to: two for each axis, the far one first. */
  private box(part: ModelPart, index: number) {
    for (let side = 0; side < 6; side++) {
      const axis = side >> 1;
      const at = side % 2 === 0 ? 1 : -1;
      const corner = (p: number, q: number): Corner => {
        const unit: [number, number, number] = [0, 0, 0];
        unit[axis] = at;
        unit[(axis + 1) % 3] = p;
        unit[(axis + 2) % 3] = q;
        return { unit, along: side };
      };
      const [a, b, c, d] = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      this.face([a, b, c], index, part.paint as number);
      this.face([a, c, d], index, part.paint as number);
    }
  }

  /** `unit.z` is 0 on the side and points out of the end a cap closes. */
  private cone(part: ModelPart, index: number) {
    const paint = part.paint as number;
    const rim = (along: number, out: number) =>
      ringAt(0, CONE_SEGMENTS, along).map(({ unit }): Corner => ({
        unit: [unit[0], unit[1], out],
        along,
      }));
    this.band(rim(0, 0), rim(1, 0), index, () => paint);
    for (const along of [0, 1]) {
      const out = along === 0 ? -1 : 1;
      const edge = rim(along, out);
      const middle: Corner = { unit: [0, 0, out], along };
      edge.forEach((corner, s) =>
        this.face([middle, corner, edge[(s + 1) % edge.length]!], index, paint),
      );
    }
  }

  build(): THREE.InstancedBufferGeometry {
    this.model.parts.forEach((part, index) => {
      if (part.shape === 0) this.ball(part, index);
      else if (part.shape === 1) this.limb(part, index);
      else if (part.shape === 2) this.flat(part, index);
      else if (part.shape === 3) this.pixel(part, index);
      else if (part.shape === 4) this.box(part, index);
      else this.cone(part, index);
    });
    const geometry = new THREE.InstancedBufferGeometry();
    const add = (name: string, values: number[], size: number) =>
      geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(values), size));
    add("aUnit", this.units, 4);
    add("aPart", this.parts, 2);
    add("aPaint", this.paints, 4);
    add("aTraits", this.traits, 3);
    geometry.setAttribute("aEdge", new THREE.InstancedBufferAttribute(new Float32Array(EDGES), 2));
    geometry.instanceCount = EDGES.length / 2;
    geometry.setDrawRange(0, this.parts.length / 2);
    return geometry;
  }
}

function ringAt(tilt: number, segments: number, along: number): Corner[] {
  return Array.from({ length: segments }, (_, s) => {
    const turn = (2 * Math.PI * s) / segments;
    const out = Math.cos(tilt);
    return { unit: [out * Math.cos(turn), out * Math.sin(turn), Math.sin(tilt)], along };
  });
}

export function bodyGeometry(model: Shaped): THREE.InstancedBufferGeometry {
  return new Builder(model).build();
}

/** A row for each pose, and a texel for each point of each part. */
export function poseTexture(model: Shaped): THREE.DataTexture {
  const width = model.parts.length * POINTS_PER_PART;
  const data = new Float32Array(model.poses.length * model.parts.length * NUMBERS_PER_PART);
  model.poses.forEach((pose, row) => data.set(pose, row * width * 4));
  const texture = new THREE.DataTexture(
    data,
    width,
    model.poses.length,
    THREE.RGBAFormat,
    THREE.FloatType,
  );
  texture.needsUpdate = true;
  return texture;
}
