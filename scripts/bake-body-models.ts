import path from "node:path";
import {
  BALL_RINGS,
  BALL_SEGMENTS,
  type BodyModel,
  type ModelPart,
  NUMBERS_PER_PART,
  type Paint,
} from "../app/render/models/format";
import type { Frame, TileDef } from "../app/lib/types";
import { BAT } from "./bat-model";
import { BEAR } from "./bear-model";
import { BOG_IMP } from "./bog-imp-model";
import { catBeast, COATS } from "./cat-model";
import { CYCLOPS } from "./cyclops-model";
import { DEER } from "./deer-model";
import { FIRE_BEASTS } from "./fire-beasts-model";
import { BOAR, RACCOON, WOLF } from "./forest-beasts-model";
import { RIDGE_GOAT } from "./goat-model";
import { ICICLE } from "./icicle-model";
import type { Vec3 } from "./limb-caster";
import {
  type Beast,
  dropOf,
  type Ellipsoid,
  jointOf,
  type LimbPoint,
  marksOf,
  type Pose,
  posesOf,
  trunkOf,
  walkOf,
} from "./quadruped-caster";
import { SHEEP } from "./sheep-model";
import { SHORE_BEASTS } from "./shore-beasts-model";
import { RABBIT, RAT } from "./small-beasts-model";
import * as slimes from "./slime-model";
import * as snakes from "./snake-model";
import * as spiders from "./spider-model";
import { readJson } from "./tileset-output";
import { TRAINING_DUMMY } from "./training-dummy-model";
import * as trolls from "./troll-model";
import { WILD_BEASTS } from "./wild-beasts-model";
import { WISPS } from "./wisp-model";
import { SNOW_WOLF } from "./wolf-model";
import { COLOURWAYS, paletteOf, WYVERN } from "./wyvern-model";
import { YETI } from "./yeti-model";

const TILES = path.resolve(import.meta.dirname, "..", "data", "tiles.json");
const OUT = path.resolve(import.meta.dirname, "..", "app", "render", "models", "bodies.json");

type AnyBeast = Beast<string>;

const isBeast = (value: unknown): value is AnyBeast =>
  typeof value === "object" && value !== null && "trunk" in value && "legs" in value;

const beastsIn = (module: object) => Object.values(module).filter(isBeast);

const BEASTS = [
  BAT,
  BEAR,
  BOAR,
  BOG_IMP,
  CYCLOPS,
  DEER,
  RACCOON,
  RIDGE_GOAT,
  SHEEP,
  SNOW_WOLF,
  TRAINING_DUMMY,
  WOLF,
  YETI,
  ...FIRE_BEASTS,
  ...SHORE_BEASTS,
  ...WILD_BEASTS,
  ...WISPS,
  ...beastsIn(slimes),
  ...beastsIn(snakes),
  ...beastsIn(spiders),
  ...beastsIn(trolls),
] as unknown as AnyBeast[];

/** Beasts whose tiles have a sheet that was not cast from them, so its frames say nothing about their poses. */
const REDRAWN = [ICICLE, RABBIT, RAT] as unknown as AnyBeast[];

type Placed = { part: ModelPart; group: string; points: readonly number[] };

const NOWHERE = [0, 0, 0, 0];
const MISSING = [0, 0, 0, 1, ...NOWHERE, ...NOWHERE];

const tidy = (n: number) => Math.round(n * 100) / 100 || 0;

/** The unit direction to the middle of a face, as `ballGeometry` lays the faces out. */
function ballFace(ring: number, segment: number): Vec3 {
  const up = Math.cos(Math.PI * (1 - (ring + 0.5) / BALL_RINGS));
  const out = Math.sqrt(1 - up * up);
  const turn = (2 * Math.PI * (segment + 0.5)) / BALL_SEGMENTS;
  return [out * Math.cos(turn), out * Math.sin(turn), up];
}

/** Stroke pixels are placed this close together, so a slanted line has no gaps. */
const STROKE_STEP_PX = 0.5;

class Baker {
  readonly paints: Paint[] = [];
  private readonly paintIndex = new Map<string, number>();

  constructor(
    private readonly beast: AnyBeast,
    private readonly recolour: (index: number) => number,
  ) {}

  private paint(bands: Paint): number {
    const colours = bands.map(this.recolour) as unknown as Paint;
    const key = colours.join();
    const known = this.paintIndex.get(key);
    if (known !== undefined) return known;
    this.paintIndex.set(key, this.paints.length);
    this.paints.push(colours);
    return this.paints.length - 1;
  }

  private paintOf(part: string): number {
    const shiny = this.beast.gloss === undefined ? 0 : 3;
    const { shade } = this.beast;
    return this.paint([shade(part, 0), shade(part, 1), shade(part, 2), shade(part, shiny)]);
  }

  private flat(index: number): number {
    return this.paint([index, index, index, index]);
  }

  private ball(ellipsoid: Ellipsoid<string>, place: (at: Vec3) => Vec3): Placed[] {
    const { part, at, radii, marking, group = "body", core } = ellipsoid;
    const { size } = this.beast;
    const faces: number[] = [];
    if (marking) {
      for (let ring = 0; ring < BALL_RINGS; ring++) {
        for (let segment = 0; segment < BALL_SEGMENTS; segment++) {
          const out = ballFace(ring, segment);
          const on = at.map((n, i) => n + out[i]! * radii[i]!) as Vec3;
          faces.push(this.paintOf(marking(on[0], on[1], on[2]) ?? part));
        }
      }
    }
    const marked = new Set(faces).size > 1;
    const placed: Placed[] = [
      {
        part: { shape: 0, paint: marked ? faces : (faces[0] ?? this.paintOf(part)) },
        group,
        points: [...place(at), 0, ...radii.map((r) => r * size), 0, ...NOWHERE],
      },
    ];
    if (core) {
      const r = core.r * size;
      placed.push({
        part: { shape: 0, paint: this.paintOf(core.part), within: tidy(Math.max(...radii) * size) },
        group,
        points: [...place(core.at), 0, r, r, r, 0, ...NOWHERE],
      });
    }
    return placed;
  }

  private limb(
    a: LimbPoint,
    b: LimbPoint,
    group: string,
    place: (at: Vec3) => Vec3,
    part: Omit<ModelPart, "shape">,
  ): Placed {
    const { size } = this.beast;
    return {
      part: { shape: 1, ...part },
      group,
      points: [...place(a.at), a.r * size, ...place(b.at), b.r * size, ...NOWHERE],
    };
  }

  private legs(pose: Pose): Placed[] {
    const { beast } = this;
    const { size } = beast;
    const place = ([along, across, up]: Vec3): Vec3 => [along * size, across * size, up * size];
    const fur = this.paintOf(beast.fur);
    const foot = this.paintOf(beast.footPart);
    return beast.legs.flatMap((_, leg) => {
      const group = `leg ${leg}`;
      if (beast.limb) {
        const chain = beast.limb(leg, pose, dropOf(beast, pose));
        return chain.slice(1).map((end, i) =>
          this.limb(chain[i]!, end, group, place, {
            paint: end.paw ? [fur, foot] : fur,
            split: end.paw ? 0.5 : undefined,
            grounded: true,
          }),
        );
      }
      const joint = jointOf(beast, leg, pose);
      const hip = { at: joint.hip, r: beast.thigh };
      const knee = { at: joint.knee, r: beast.knee };
      const ankle = { at: joint.foot, r: beast.foot };
      return [
        this.limb(hip, knee, group, place, { paint: fur, grounded: true }),
        this.limb(knee, ankle, group, place, {
          paint: [fur, foot],
          split: 1 - beast.footShare,
          grounded: true,
        }),
      ];
    });
  }

  /** The parts of a pose, a list for each kind. */
  place(pose: Pose, strokeSteps: readonly number[]): Placed[][] {
    const { beast } = this;
    const { size } = beast;
    const drop = dropOf(beast, pose);
    const place = ([along, across, up]: Vec3): Vec3 => [
      along * size,
      across * size,
      (up - drop) * size,
    ];
    const pixel = (at: Vec3, index: number, side: Vec3, bare: boolean): Placed => ({
      part: { shape: 3, paint: this.flat(index), ...(bare ? { bare: true as const } : {}) },
      group: "body",
      points: [...place(at), 0, ...side, 0, ...NOWHERE],
    });
    return [
      trunkOf(beast, pose).flatMap((ellipsoid) => this.ball(ellipsoid, place)),
      (beast.tubes?.(pose) ?? []).flatMap(({ points, part, group }) =>
        points
          .slice(1)
          .map((end, i) =>
            this.limb(points[i]!, end, group(i), place, { paint: this.paintOf(part(i)) }),
          ),
      ),
      (beast.sheets?.(pose) ?? []).flatMap(({ points, part, group }) =>
        points.slice(1, -1).map((corner, i): Placed => ({
          part: { shape: 2, paint: this.paintOf(part) },
          group,
          points: [...place(points[0]!), 0, ...place(corner), 0, ...place(points[i + 2]!), 0],
        })),
      ),
      this.legs(pose),
      marksOf(beast, pose).map(({ at, index, side, free, edged }) =>
        pixel(at, index, side, free === true && edged !== true),
      ),
      (beast.strokes?.(pose) ?? []).flatMap(({ from, to, index }, n) =>
        Array.from({ length: strokeSteps[n]! + 1 }, (_, i) => {
          const t = i / strokeSteps[n]!;
          const at = from.map((v, axis) => v + (to[axis]! - v) * t) as Vec3;
          return pixel(at, index, [0, 0, 0], false);
        }),
      ),
    ];
  }
}

/** Every pose has to have the same parts, so each stroke gets the pixels its longest pose needs. */
function strokeStepsOf(beast: AnyBeast, poses: readonly Pose[]): number[] {
  const steps: number[] = [];
  for (const pose of poses) {
    (beast.strokes?.(pose) ?? []).forEach(({ from, to }, n) => {
      const reach = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * beast.size;
      steps[n] = Math.max(steps[n] ?? 1, Math.ceil(reach / STROKE_STEP_PX));
    });
  }
  return steps;
}

/** Every pose with the same parts: one that a pose lacks, such as a tongue drawn in, is there and marked missing. */
function evened(poses: readonly Placed[][][]): Placed[][] {
  const longest = poses[0]!.map((_, kind) =>
    poses.map((kinds) => kinds[kind]!).reduce((a, b) => (b.length > a.length ? b : a)),
  );
  return poses.map((kinds) =>
    longest.flatMap((all, kind) =>
      all.map((part, i) => kinds[kind]![i] ?? { ...part, points: MISSING }),
    ),
  );
}

/** The poses a tile plays, read back from the columns of the sheet its frames name. */
function played(frames: readonly Frame[] | undefined, id: string) {
  if (!frames?.length) throw new Error(`${id} has no frames facing south`);
  return {
    poses: frames.map(({ sprite }) => sprite.rect.x / sprite.rect.w),
    stepMs: frames[0]!.durationMs,
  };
}

function loopsOf(beast: AnyBeast, tile: TileDef) {
  if (REDRAWN.includes(beast)) {
    const { stepMs } = beast;
    return { standing: { poses: [0], stepMs }, moving: { poses: walkOf(beast), stepMs } };
  }
  const still = tile.sprites?.s?.frames ?? tile.sprite?.frames;
  const walk = tile.states?.moving?.sprites?.s?.frames;
  return { standing: played(still, tile.id), moving: played(walk ?? still, `${tile.id} moving`) };
}

function bake(beast: AnyBeast, tile: TileDef, recolour = (index: number) => index): BodyModel {
  const baker = new Baker(beast, recolour);
  const poses = posesOf(beast);
  const steps = strokeStepsOf(beast, poses);
  const placed = evened(poses.map((pose) => baker.place(pose, steps)));
  const { standing, moving } = loopsOf(beast, tile);
  return {
    paints: baker.paints,
    parts: placed[0]!.map(({ part }) => (beast.bare ? { ...part, bare: true } : part)),
    poses: placed.map((parts) => parts.flatMap(({ points }) => points.map(tidy))),
    standing: standing.poses,
    moving: moving.poses,
    standingStepMs: standing.stepMs,
    movingStepMs: moving.stepMs,
    innerLinePx: beast.lines,
    gloss: beast.gloss,
  };
}

const tiles = new Map((await readJson<TileDef[]>(TILES)).map((tile) => [tile.id, tile]));
const models: Record<string, BodyModel> = {};

function add(id: string, beast: AnyBeast, recolour?: (index: number) => number) {
  const tile = tiles.get(id);
  if (!tile) throw new Error(`there is no tile called ${id}`);
  models[id] = bake(beast, tile, recolour);
}

for (const beast of [...BEASTS, ...REDRAWN]) add(beast.id, beast);
for (const { coat, tiles: ids } of COATS) {
  for (const id of ids) add(id, catBeast(id, coat) as AnyBeast);
}
for (const { id, colours } of COLOURWAYS) add(id, WYVERN as AnyBeast, paletteOf(colours));

const sorted = Object.entries(models).sort(([a], [b]) => (a < b ? -1 : 1));
for (const [id, { poses, parts }] of sorted) {
  if (poses.some((pose) => pose.length !== parts.length * NUMBERS_PER_PART)) {
    throw new Error(`${id} has a pose with the wrong number of points`);
  }
}
const lines = sorted.map(([id, model]) => `${JSON.stringify(id)}:${JSON.stringify(model)}`);
await Bun.write(OUT, `{\n${lines.join(",\n")}\n}\n`);
console.log(`${sorted.length} bodies, ${Math.round(Bun.file(OUT).size / 1024)} KB`);
