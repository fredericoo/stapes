import type { Vec3 } from "./limb-caster";
import type { Beast, Ellipsoid, Pose, Tube } from "./quadruped-caster";

type WispPart = "core" | "flame" | "mote";

const POSES = 8;
const HOVER = 5;
const BOB = 1.1;
const PULSE = 0.1;
const SWAY = 0.8;
const MOTES = 2;
const ORBIT = 3.6;

const NO_LEGS = {
  legs: [] as [number, number][],
  hipUp: 0,
  thigh: 0,
  knee: 0,
  foot: 0,
  footShare: 0,
  stride: 0,
};

const turnOf = (pose: Pose) => (pose.phase ?? 0) * 2 * Math.PI;
const heightAt = (turn: number) => HOVER + BOB * Math.sin(turn);

/** The white heart shows through the flame, and the motes circle it once a loop. */
function heart(pose: Pose): Ellipsoid<WispPart>[] {
  const turn = turnOf(pose);
  const up = heightAt(turn);
  const r = 2.5 * (1 + PULSE * Math.cos(turn));
  return [
    {
      part: "flame",
      at: [0, 0, up],
      radii: [r, r, r],
      core: { at: [0, 0, up], r: 1.5, part: "core" },
    },
    ...Array.from({ length: MOTES }, (_, i): Ellipsoid<WispPart> => {
      const at = turn + (i * 2 * Math.PI) / MOTES;
      return {
        part: "mote",
        at: [ORBIT * Math.cos(at), ORBIT * Math.sin(at), up + 1.2 * Math.sin(at + 1)],
        radii: [0.6, 0.6, 0.6],
      };
    }),
  ];
}

/** The flame's tip streams up and behind it, and its sway runs from the bottom to the top. */
function tip(pose: Pose): Tube<WispPart>[] {
  const turn = turnOf(pose);
  const up = heightAt(turn);
  const sway = (lag: number) => SWAY * Math.sin(turn - lag);
  const points: [Vec3, number][] = [
    [[-0.3, 0, up + 0.8], 2.0],
    [[-1.0, sway(0.6) * 0.5, up + 2.9], 1.3],
    [[-2.0, sway(1.4), up + 4.7], 0.7],
    [[-2.6, sway(2.2) * 1.5, up + 6.2], 0.3],
  ];
  return [
    { points: points.map(([at, r]) => ({ at, r })), part: () => "flame", group: () => "body" },
  ];
}

/** `ramp` is palette indices, lit band first. It has no outline, because it is a light. */
function wisp(id: string, name: string, ramp: [number, number, number]): Beast<WispPart> {
  return {
    id,
    name,
    size: 1,
    topPx: 16,
    bare: true,
    trunk: heart,
    tubes: tip,
    ...NO_LEGS,
    fur: "flame",
    footPart: "flame",
    shade: (part, band) => (part === "core" ? 28 : part === "mote" ? ramp[0] : ramp[band]!),
    marks: [],
    stepMs: 150,
    poses: Array.from({ length: POSES }, (_, i) => ({
      swing: [0, 0, 0, 0],
      dropPx: 0,
      lifts: false,
      phase: i / POSES,
    })),
    walk: Array.from({ length: POSES }, (_, i) => i),
  };
}

export const WISPS = [
  wisp("ember-wisp", "Ember Wisp", [19, 17, 12]),
  wisp("tide-wisp", "Tide Wisp", [29, 30, 24]),
  wisp("moss-wisp", "Moss Wisp", [29, 20, 16]),
];
