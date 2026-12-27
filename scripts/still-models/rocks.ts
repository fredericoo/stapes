import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { STONE, WHITE } from "./materials";

const RED_ROCK: Material = [18, 13, 3, 19];
const GREY_ROCK: Material = [25, 22, 4];
const ICE: Material = [29, 30, 23, 28];
const PILLAR: Material = [13, 11, 3];

/** One point of rock: where it stands, how wide its foot is and where its tip is. */
type Spike = { at: readonly [number, number]; r: number; tip: Vec3 };

/** Dripstone by the place it stands: two tall ones, a stump and a cluster. */
const DRIPSTONES: readonly (readonly Spike[])[] = [
  [
    { at: [0, 0], r: 2.6, tip: [-0.3, 0.2, 9] },
    { at: [1.8, 1.6], r: 1.3, tip: [2, 1.8, 3] },
  ],
  [
    { at: [0.3, 0.2], r: 2.3, tip: [0.6, -0.2, 8] },
    { at: [-1.9, 1], r: 1.4, tip: [-2.1, 1.2, 4] },
  ],
  [{ at: [0, 0.2], r: 2.9, tip: [0.2, 0, 5] }],
  [
    { at: [-1.2, -1], r: 1.7, tip: [-1.4, -1.2, 7.4] },
    { at: [1.6, -0.2], r: 1.5, tip: [1.8, -0.4, 5.6] },
    { at: [-0.4, 1.8], r: 1.4, tip: [-0.4, 2, 4] },
  ],
];

/** Tapers in two steps, so its side curves in from a wide foot. */
function spike(model: PropModel, { at: [x, y], r, tip }: Spike, material: Material) {
  const waist: Vec3 = [x + (tip[0] - x) * 0.35, y + (tip[1] - y) * 0.35, tip[2] * 0.35];
  model.cone([x, y, 0], r, waist, r * 0.6, material).cone(waist, r * 0.6, tip, 0.25, material);
}

const dripstones = (tileId: string, material: Material): [string, PropModel][] =>
  DRIPSTONES.map((spikes, i) => {
    const model = new PropModel();
    for (const each of spikes) spike(model, each, material);
    return [`${tileId}#${i}`, model];
  });

type Boulder = { at: Vec3; radii: Vec3 };

/** Boulders with snow lying on top of each. */
function snowyRock(boulders: readonly Boulder[]): PropModel {
  const model = new PropModel();
  for (const { at, radii } of boulders) model.ball(at, radii, STONE);
  for (const { at, radii } of boulders) {
    const [x, y, z] = at;
    const [rx, ry, rz] = radii;
    model.ball([x, y, z + rz * 0.6], [rx * 0.8, ry * 0.8, rz * 0.5], WHITE);
  }
  return model;
}

/** Slabs of rock thrown up round the tallest. */
function rockPillar(): PropModel {
  const model = new PropModel();
  const slabs: readonly Spike[] = [
    { at: [-0.4, -0.6], r: 2.4, tip: [-0.8, -1, 10] },
    { at: [2, 0.4], r: 1.6, tip: [2.9, 0, 6.4] },
    { at: [-2, 1.4], r: 1.5, tip: [-3.1, 1.8, 4.6] },
    { at: [0.8, 2.2], r: 1.4, tip: [1, 3, 3.6] },
  ];
  for (const { at, r, tip } of slabs) {
    const [x, y] = at;
    const shoulder: Vec3 = [x + (tip[0] - x) * 0.7, y + (tip[1] - y) * 0.7, tip[2] * 0.7];
    model.cone([x, y, 0], r, shoulder, r * 0.75, PILLAR).cone(shoulder, r * 0.75, tip, 0.3, PILLAR);
  }
  return model;
}

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = {
  ...Object.fromEntries([
    ...dripstones("stalagmite", RED_ROCK),
    ...dripstones("stalagmite-grey", GREY_ROCK),
    ...dripstones("ice-spike", ICE),
  ]),
  "snowy-rock#0": snowyRock([{ at: [0, 0, 1.4], radii: [3.2, 2.8, 2.6] }]),
  "snowy-rock#1": snowyRock([
    { at: [-1.2, -0.6, 1.3], radii: [2.4, 2.2, 2.4] },
    { at: [1.7, 1, 0.8], radii: [1.7, 1.6, 1.4] },
  ]),
  "rock-pillar": rockPillar(),
  "ice-cube": new PropModel()
    .box([-3.7, -3.7, 0], [3.7, 3.7, 4], ICE)
    .pixel([-2, -1, 4.1], 28)
    .pixel([-1, -2, 4.1], 28)
    .pixel([1.4, 1.8, 4.1], 28)
    .pixel([3.8, -1, 2.6], 24)
    .pixel([-1, 3.8, 2.4], 28),
};
