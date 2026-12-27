import { Matrix4, Vector3 } from "three";
import type { ModelPart, Paint, PartShape, StillModel } from "../app/render/models/format";
import type { Vec3 } from "./limb-caster";

/** Palette entries in the light, side on, in shadow, and where it shines. Without the last it is as in the light. */
export type Material = readonly [number, number, number, number?];

/** `bare` leaves a part without an outline, for a side that meets a neighbour. */
export type PartOptions = { bare?: boolean };

type Placing = {
  at?: Vec3;
  /** Degrees clockwise from above, about the group's own origin. */
  turn?: number;
  /** Degrees about the east axis, the top going south, then about the south axis, the top going east. */
  tip?: number;
  roll?: number;
};

/** Where a shape's points hold a height, as `add` is given them. */
const HEIGHTS: Record<PartShape, readonly number[]> = {
  0: [2, 6],
  1: [2, 6],
  2: [2, 6, 10],
  3: [2],
  4: [2, 6, 10, 11],
  5: [2, 6],
};

const POINTS_PER_PART = 12;

const RADIANS = Math.PI / 180;

const tidy = (n: number) => Math.round(n * 100) / 100 || 0;

type Pose = { parts: ModelPart[]; points: number[] };

/**
 * Builds the model of a thing that stays put, out of simple solids.
 *
 * Lengths are art pixels from the middle of the floor it covers, which is one
 * cell or the tile's footprint: x east, y south, z up. A cell is 8 across, so it
 * runs from -4 to 4, and a level is 8 tall, which makes one unit of a tile's
 * `height` 2. Model a thing that can be turned
 * facing south. Parts may leave the cell and go below its floor.
 */
export class PropModel {
  private readonly paints: Paint[] = [];
  private readonly paintIndex = new Map<string, number>();
  private poses: Pose[] = [{ parts: [], points: [] }];
  private matrix = new Matrix4();
  private stepMs: number | undefined;
  private loose = false;

  constructor(private readonly look: Pick<StillModel, "innerLinePx" | "gloss"> = {}) {}

  /** A box between two opposite corners. */
  box(from: Vec3, to: Vec3, material: Material, options?: PartOptions): this {
    const middle = from.map((n, i) => (n + to[i]!) / 2) as Vec3;
    const half = from.map((n, i) => Math.abs(to[i]! - n) / 2) as Vec3;
    const centre = this.point(middle);
    const edges = half.map((n, axis) => {
      const edge: Vec3 = [0, 0, 0];
      edge[axis] = n;
      return this.direction(edge);
    });
    const [u, v, w] = edges as [Vec3, Vec3, Vec3];
    return this.add(4, material, [...centre, w[0], ...u, w[1], ...v, w[2]], options);
  }

  /** A cylinder or a cone with flat ends, from one point to another. */
  cone(
    from: Vec3,
    fromRadius: number,
    to: Vec3,
    toRadius: number,
    material: Material,
    options?: PartOptions,
  ): this {
    return this.add(
      5,
      material,
      [...this.point(from), fromRadius, ...this.point(to), toRadius, 0, 0, 0, 0],
      options,
    );
  }

  /** An upright round shape, such as a pot, from its radius at each height: `[z, radius]`, from the bottom up. */
  lathe(
    [x, y]: readonly [number, number],
    profile: readonly (readonly [number, number])[],
    material: Material,
    options?: PartOptions,
  ): this {
    profile.slice(1).forEach(([z, radius], i) => {
      const [below, belowRadius] = profile[i]!;
      this.cone([x, y, below], belowRadius, [x, y, z], radius, material, options);
    });
    return this;
  }

  /** An ellipsoid. In a turned group its radii are kept to the axes nearest to them. */
  ball(at: Vec3, radii: number | Vec3, material: Material, options?: PartOptions): this {
    const [rx, ry, rz] = typeof radii === "number" ? [radii, radii, radii] : radii;
    const axes = (
      [
        [rx, 0, 0],
        [0, ry, 0],
        [0, 0, rz],
      ] as Vec3[]
    ).map((edge) => this.direction(edge));
    const turned = [0, 1, 2].map((i) => Math.hypot(...axes.map((axis) => axis[i]!)));
    return this.add(0, material, [...this.point(at), 0, ...turned, 0, 0, 0, 0, 0], options);
  }

  /** A round-ended rod through points, as thick as `radius` or as each point's own radius. */
  rod(
    points: readonly Vec3[],
    radius: number | readonly number[],
    material: Material,
    options?: PartOptions,
  ): this {
    const at = (i: number) => (typeof radius === "number" ? radius : radius[i]!);
    points.slice(1).forEach((to, i) => {
      this.add(
        1,
        material,
        [...this.point(points[i]!), at(i), ...this.point(to), at(i + 1), 0, 0, 0, 0],
        options,
      );
    });
    return this;
  }

  /** A flat shape with straight edges and no dents, from its corners in order. It is seen from both sides. */
  sheet(corners: readonly Vec3[], material: Material, options?: PartOptions): this {
    const [first, ...rest] = corners.map((corner) => this.point(corner));
    rest.slice(1).forEach((corner, i) => {
      this.add(2, material, [...first!, 0, ...rest[i]!, 0, ...corner, 0], options);
    });
    return this;
  }

  /** A solid with the same outline at both ends, given as its corners at one end and the way to the other. */
  prism(corners: readonly Vec3[], along: Vec3, material: Material, options?: PartOptions): this {
    const far = corners.map((corner) => corner.map((n, i) => n + along[i]!) as Vec3);
    this.sheet(corners, material, options).sheet(far, material, options);
    corners.forEach((corner, i) => {
      const next = (i + 1) % corners.length;
      this.sheet([corner, corners[next]!, far[next]!, far[i]!], material, options);
    });
    return this;
  }

  /** One art pixel of a palette entry on a surface that faces `side`; seen from every side by default. */
  pixel(at: Vec3, index: number, side: Vec3 = [0, 0, 0]): this {
    return this.add(
      3,
      [index, index, index],
      [...this.point(at), 0, ...this.direction(side), 0, 0, 0, 0, 0],
      { bare: true },
    );
  }

  /** Draws what `draw` adds in a frame of its own, moved and turned. */
  group({ at = [0, 0, 0], turn = 0, tip = 0, roll = 0 }: Placing, draw: (m: this) => void): this {
    const outer = this.matrix;
    this.matrix = outer
      .clone()
      .multiply(new Matrix4().makeTranslation(...at))
      .multiply(new Matrix4().makeRotationZ(turn * RADIANS))
      .multiply(new Matrix4().makeRotationY(roll * RADIANS))
      .multiply(new Matrix4().makeRotationX(-tip * RADIANS));
    draw(this);
    this.matrix = outer;
    return this;
  }

  /**
   * Plays `count` poses in a loop. `draw` adds the parts that change, which have
   * to be the same parts in every pose. What was added before stays in all.
   */
  animate(count: number, stepMs: number, draw: (m: this, pose: number) => void): this {
    const still = this.poses[0]!;
    if (this.poses.length > 1)
      throw new Error("a model can be animated once, after its still parts");
    const poses = Array.from({ length: count }, (_, i) => {
      this.poses = [{ parts: [...still.parts], points: [...still.points] }];
      draw(this, i);
      return this.poses[0]!;
    });
    const parts = JSON.stringify(poses[0]!.parts);
    if (poses.some((pose) => JSON.stringify(pose.parts) !== parts)) {
      throw new Error("every pose has to add the same parts in the same paints");
    }
    this.poses = poses;
    this.stepMs = stepMs;
    return this;
  }

  /**
   * Draws the model without the stretch of a level, so that a round thing stays
   * round, and `times` as tall as it was built. For what is measured against a
   * person and not against the floor above.
   */
  unstretched(times = 1): this {
    this.loose = true;
    for (const { parts, points } of this.poses) {
      parts.forEach(({ shape }, i) => {
        for (const at of HEIGHTS[shape]) {
          points[i * POINTS_PER_PART + at] = tidy(points[i * POINTS_PER_PART + at]! * times);
        }
      });
    }
    return this;
  }

  build(): StillModel {
    return {
      paints: this.paints,
      parts: this.poses[0]!.parts,
      poses: this.poses.map(({ points }) => points),
      stepMs: this.stepMs,
      ...this.look,
      ...(this.loose && { loose: true }),
    };
  }

  private add(
    shape: PartShape,
    [light, side, shadow, shine = light]: Material,
    points: readonly number[],
    { bare }: PartOptions = {},
  ): this {
    if (this.poses.length > 1) throw new Error("add the still parts before animating");
    const paint: Paint = [light, side, shadow, shine];
    const key = paint.join();
    let index = this.paintIndex.get(key);
    if (index === undefined) {
      index = this.paints.push(paint) - 1;
      this.paintIndex.set(key, index);
    }
    const pose = this.poses[0]!;
    pose.parts.push(bare ? { shape, paint: index, bare: true } : { shape, paint: index });
    pose.points.push(...points.map(tidy));
    return this;
  }

  private point(at: Vec3): Vec3 {
    return new Vector3(...at).applyMatrix4(this.matrix).toArray();
  }

  private direction(way: Vec3): Vec3 {
    const moved = this.point(way);
    const origin = this.point([0, 0, 0]);
    return moved.map((n, i) => n - origin[i]!) as Vec3;
  }
}
