import type { HeldPartId, PartOn } from "../../lib/humanParts";
import { HAIR_COLOURS, type HumanLook, SKIN_TONES } from "../../lib/humanSprite";
import { STAPES_PALETTE } from "../../lib/palette";
import type { BodyModel, ModelPart, Paint } from "./format";

/** Along the body, across it to its right, and up, in art pixels. */
type At = readonly [number, number, number];

/** Light, middle and dark, and the shade it shines in where that is not the light one. */
type Ramp = readonly [string, string, string];

type Side = 1 | -1;
const SIDES: readonly Side[] = [1, -1];

const HEAD_R = 1.5;

type Joints = {
  head: At;
  chest: At;
  hips: At;
  shoulder: Record<Side, At>;
  elbow: Record<Side, At>;
  hand: Record<Side, At>;
  hip: Record<Side, At>;
  knee: Record<Side, At>;
  foot: Record<Side, At>;
};

/** Which leg is forward, from -1 to 1 for the right one, and how far each foot is off the ground. */
type Stride = { swing: number; lift: Record<Side, number> };

const STAND: Stride = { swing: 0, lift: { 1: 0, [-1]: 0 } };
const WALK: readonly Stride[] = [
  { swing: 1, lift: { 1: 0, [-1]: 0 } },
  { swing: 0, lift: { 1: 0, [-1]: 0.7 } },
  { swing: -1, lift: { 1: 0, [-1]: 0 } },
  { swing: 0, lift: { 1: 0.7, [-1]: 0 } },
];
const WALK_STEP_MS = 200;

const STEP_REACH = 1.35;
const ARM_REACH = 1;
/** A stride lowers the hips, because both legs slant. */
const STRIDE_DROP = 0.3;

const both = (place: (side: Side) => At): Record<Side, At> => ({ 1: place(1), [-1]: place(-1) });

function jointsAt({ swing, lift }: Stride): Joints {
  const drop = Math.abs(swing) * STRIDE_DROP;
  const legForward = (side: Side) => swing * side * STEP_REACH;
  const armForward = (side: Side) => 0.25 - swing * side * ARM_REACH;
  return {
    head: [0.15, 0, 5.95 - drop],
    chest: [0, 0, 3.95 - drop],
    hips: [0, 0, 2.8 - drop],
    shoulder: both((side) => [0, side * 1.3, 4.5 - drop]),
    elbow: both((side) => [armForward(side) * 0.3 - 0.1, side * 1.65, 3.55 - drop]),
    hand: both((side) => [armForward(side), side * 1.7, 2.65 - drop]),
    hip: both((side) => [0, side * 0.6, 2.6 - drop]),
    knee: both((side) => [
      legForward(side) * 0.55 + 0.15 + lift[side] * 0.6,
      side * 0.65,
      1.5 - drop * 0.5 + lift[side] * 0.6,
    ]),
    foot: both((side) => [legForward(side), side * 0.7, 0.45 + lift[side]]),
  };
}

type Placed = { part: ModelPart; points: readonly number[] };

/** Collects a figure's parts. Every pose adds the same ones in the same order. */
class Figure {
  readonly paints: Paint[] = [];
  private readonly known = new Map<string, number>();
  placed: Placed[] = [];

  paint([light, middle, dark]: Ramp, shine = light): number {
    const key = `${light}${middle}${dark}${shine}`;
    const known = this.known.get(key);
    if (known !== undefined) return known;
    const index = (hex: string) => STAPES_PALETTE.indexOf(hex);
    this.known.set(key, this.paints.length);
    return this.paints.push([index(light), index(middle), index(dark), index(shine)]) - 1;
  }

  ball(at: At, radii: At | number, ramp: Ramp) {
    const [along, across, up] = typeof radii === "number" ? [radii, radii, radii] : radii;
    this.placed.push({
      part: { shape: 0, paint: this.paint(ramp) },
      points: [...at, 0, along, across, up, 0, 0, 0, 0, 0],
    });
  }

  limb(from: At, fromR: number, to: At, toR: number, ramp: Ramp, end?: { ramp: Ramp; at: number }) {
    const paint = this.paint(ramp);
    this.placed.push({
      part: end
        ? { shape: 1, paint: [paint, this.paint(end.ramp)], split: end.at }
        : { shape: 1, paint },
      points: [...from, fromR, ...to, toR, 0, 0, 0, 0],
    });
  }

  face(corners: readonly At[], ramp: Ramp) {
    const paint = this.paint(ramp);
    corners.slice(1, -1).forEach((corner, i) => {
      this.placed.push({
        part: { shape: 2, paint },
        points: [...corners[0]!, 0, ...corner, 0, ...corners[i + 2]!, 0],
      });
    });
  }

  /** One pixel, seen only from the side it faces. */
  dot(at: At, faces: At, colour: string) {
    this.placed.push({
      part: { shape: 3, paint: this.paint([colour, colour, colour]) },
      points: [...at, 0, ...faces, 0, 0, 0, 0, 0],
    });
  }
}

const off = (at: At, along: number, across: number, up: number): At => [
  at[0] + along,
  at[1] + across,
  at[2] + up,
];

const INK = "#2e222f";
const STEEL: Ramp = ["#ffffff", "#c7dcd0", "#9babb2"];
const IRON: Ramp = ["#c7dcd0", "#9babb2", "#7f708a"];
const WOOD: Ramp = ["#9e4539", "#6e2727", "#45293f"];
const PLANK: Ramp = ["#e6904e", "#cd683d", "#9e4539"];
const PELT: Ramp = ["#9babb2", "#7f708a", "#694f62"];
const BONE: Ramp = ["#ffffff", "#c7dcd0", "#9babb2"];

type Clothes = {
  top: Ramp;
  /** Cloth to the knees over bare legs, cloth to the ankles, or a second colour on the legs. */
  cut: "tunic" | "robe" | "trousers";
  legs?: Ramp;
  belt: Ramp;
  shoulders?: Ramp;
};

const flat = (colour: string): Ramp => [colour, colour, colour];

const CLOTHES: Record<PartOn<"clothes">, Clothes> = {
  "white-tunic": { top: ["#ffffff", "#c7dcd0", "#9babb2"], cut: "tunic", belt: flat("#ae2334") },
  "brown-tunic": { top: ["#9e4539", "#6e2727", "#45293f"], cut: "tunic", belt: flat("#3e3546") },
  "green-tunic": { top: ["#91db69", "#1ebc73", "#239063"], cut: "tunic", belt: flat("#9e4539") },
  "blue-tunic": { top: ["#4d9be6", "#4d65b4", "#484a77"], cut: "tunic", belt: flat("#fbb954") },
  "grey-tunic": { top: ["#7f708a", "#694f62", "#3e3546"], cut: "tunic", belt: flat("#ae2334") },
  "brown-robe": { top: ["#9e4539", "#6e2727", "#45293f"], cut: "robe", belt: flat("#3e3546") },
  "purple-robe": { top: ["#a884f3", "#694f62", "#484a77"], cut: "robe", belt: flat("#fbb954") },
  "druid-robe": { top: ["#1ebc73", "#239063", "#165a4c"], cut: "robe", belt: flat("#3e3546") },
  "green-top-tan-trousers": {
    top: ["#91db69", "#1ebc73", "#239063"],
    cut: "trousers",
    legs: ["#cd683d", "#9e4539", "#6e2727"],
    belt: flat("#3e3546"),
  },
  "white-shirt-blue-trousers": {
    top: ["#ffffff", "#c7dcd0", "#9babb2"],
    cut: "trousers",
    legs: ["#4d9be6", "#4d65b4", "#484a77"],
    belt: flat("#3e3546"),
  },
  "red-top-grey-trousers": {
    top: ["#e83b3b", "#ae2334", "#6e2727"],
    cut: "trousers",
    legs: ["#7f708a", "#694f62", "#3e3546"],
    belt: flat("#3e3546"),
  },
  "tan-top-green-trousers": {
    top: ["#cd683d", "#9e4539", "#6e2727"],
    cut: "trousers",
    legs: ["#91db69", "#1ebc73", "#239063"],
    belt: flat("#3e3546"),
  },
  "steel-mail": {
    top: ["#c7dcd0", "#9babb2", "#7f708a"],
    cut: "trousers",
    legs: ["#7f708a", "#694f62", "#3e3546"],
    belt: flat("#3e3546"),
    shoulders: STEEL,
  },
  "wolfskin-coat": {
    top: ["#e6904e", "#9e4539", "#6e2727"],
    cut: "tunic",
    belt: flat("#45293f"),
    shoulders: PELT,
  },
};

const BOOTS: Record<PartOn<"shoes">, Ramp> = {
  "dark-boots": ["#694f62", "#3e3546", "#3e3546"],
  "brown-boots": ["#cd683d", "#9e4539", "#6e2727"],
  "red-boots": ["#e83b3b", "#ae2334", "#6e2727"],
  "grey-boots": ["#9babb2", "#7f708a", "#3e3546"],
  "wolfskin-boots": ["#c7dcd0", "#9babb2", "#694f62"],
};

function drawLegs(f: Figure, j: Joints, skin: Ramp, clothes: Clothes | null, boots: Ramp | null) {
  const cloth = clothes?.legs ?? (clothes?.cut === "robe" ? clothes.top : skin);
  for (const side of SIDES) {
    f.limb(j.hip[side], 0.75, j.knee[side], 0.6, cloth);
    f.limb(j.knee[side], 0.6, j.foot[side], 0.5, cloth, { ramp: boots ?? skin, at: 0.35 });
    f.ball(off(j.foot[side], 0.4, 0, -0.05), [0.85, 0.55, 0.45], boots ?? skin);
  }
}

function drawTrunk(f: Figure, j: Joints, skin: Ramp, clothes: Clothes | null) {
  f.ball(j.chest, [0.95, 1.3, 1.35], clothes?.top ?? skin);
  f.ball(j.hips, [0.9, 1.1, 0.8], clothes?.legs ?? clothes?.top ?? skin);
  if (!clothes) return;
  if (clothes.cut !== "trousers") {
    const hem = clothes.cut === "robe" ? 0.95 : 2.3;
    const lean = (j.foot[1][0] + j.foot[-1][0]) / 4;
    f.limb(off(j.hips, 0, 0, 0.3), 1.05, [lean, 0, hem], 1.45, clothes.top);
  }
  f.limb(off(j.hips, 0, 0, 0.45), 1.12, off(j.hips, 0, 0, 0.5), 1.12, clothes.belt);
  if (clothes.shoulders) f.ball(off(j.chest, -0.1, 0, 0.75), [1.2, 1.75, 0.7], clothes.shoulders);
}

function drawArms(f: Figure, j: Joints, skin: Ramp, clothes: Clothes | null) {
  const sleeve = clothes?.top ?? skin;
  for (const side of SIDES) {
    f.limb(j.shoulder[side], 0.6, j.elbow[side], 0.52, sleeve);
    f.limb(j.elbow[side], 0.52, j.hand[side], 0.5, sleeve, { ramp: skin, at: 0.45 });
  }
}

function drawBones(f: Figure, j: Joints) {
  f.limb(j.hips, 0.5, off(j.chest, 0, 0, 1), 0.5, BONE);
  f.ball(j.hips, [0.6, 0.9, 0.5], BONE);
  for (const up of [-0.35, 0.45]) f.ball(off(j.chest, 0.1, 0, up), [0.85, 1.25, 0.32], BONE);
  for (const side of SIDES) {
    f.limb(j.shoulder[side], 0.45, j.elbow[side], 0.35, BONE);
    f.limb(j.elbow[side], 0.35, j.hand[side], 0.4, BONE);
    f.limb(j.hip[side], 0.4, j.knee[side], 0.35, BONE);
    f.limb(j.knee[side], 0.35, j.foot[side], 0.35, BONE);
    f.ball(off(j.foot[side], 0.4, 0, -0.1), [0.8, 0.4, 0.35], BONE);
  }
}

function drawEyes(f: Figure, head: At, colour: string) {
  for (const side of SIDES) {
    f.dot(off(head, HEAD_R * 0.85, side * 0.75, 0.35), [1, side * 0.8, -0.2], colour);
  }
}

function drawHead(f: Figure, { head }: Joints, look: HumanLook, skin: Ramp) {
  if (look.parts.head === "skull") {
    f.ball(head, HEAD_R, BONE);
    f.ball(off(head, 0.45, 0, -0.95), [0.8, 0.85, 0.6], BONE);
    drawEyes(f, head, INK);
    return;
  }
  const [dark, light] = HAIR_COLOURS[look.hair];
  const hair: Ramp = [light, dark, dark];
  f.ball(head, HEAD_R, skin);
  drawEyes(f, head, INK);
  const { head: style, hat } = look.parts;
  if (style === "beard" || style === "bald-beard") {
    f.ball(off(head, 0.75, 0, -0.95), [0.85, 1.1, 0.8], hair);
  }
  if (style === "bald" || style === "bald-beard") return;
  if (!hat) f.ball(off(head, -0.4, 0, 0.45), [1.5, 1.65, 1.35], hair);
  f.ball(off(head, -0.65, 0, -0.1), [1.1, 1.6, 1.2], hair);
  if (style === "long-hair")
    f.limb(off(head, -0.9, 0, -0.2), 1.15, off(head, -1.1, 0, -2), 0.9, hair);
}

const HATS: Record<PartOn<"hat">, (f: Figure, head: At) => void> = {
  "leather-cap": (f, head) => {
    const leather: Ramp = ["#9e4539", "#6e2727", "#45293f"];
    f.ball(off(head, -0.25, 0, 0.75), [1.65, 1.7, 1.15], leather);
    f.ball(off(head, 1.35, 0, 0.75), [0.8, 1.1, 0.3], leather);
  },
  "iron-helmet": (f, head) => {
    f.ball(off(head, -0.2, 0, 0.65), [1.75, 1.8, 1.4], IRON);
    f.ball(off(head, -0.5, 0, -0.2), [1.35, 1.75, 1.1], IRON);
    f.limb(off(head, 1.6, 0, 0.8), 0.3, off(head, 1.6, 0, -0.2), 0.3, STEEL);
  },
  "robin-hood-hat": (f, head) => {
    const felt: Ramp = ["#91db69", "#1ebc73", "#239063"];
    f.ball(off(head, -0.1, 0, 1.05), [1.75, 1.45, 1.05], felt);
    f.ball(off(head, 0.4, 0, 0.6), [2.3, 1.8, 0.35], felt);
    f.limb(off(head, -0.4, 1.2, 1), 0.4, off(head, -1.9, 1.5, 2.7), 0.3, [
      "#e83b3b",
      "#ae2334",
      "#ae2334",
    ]);
  },
  "wolfskin-hood": (f, head) => {
    f.ball(off(head, -0.3, 0, 0.6), [1.75, 1.8, 1.4], PELT);
    f.ball(off(head, -0.7, 0, -0.5), [1.3, 1.75, 1.3], PELT);
    f.ball(off(head, 1.3, 0, 1.15), [1.15, 0.8, 0.6], ["#ffffff", "#c7dcd0", "#9babb2"]);
    f.dot(off(head, 2.4, 0, 1.4), [1, 0, 0.3], INK);
    for (const side of SIDES) {
      f.limb(off(head, -0.3, side * 1.1, 1.5), 0.6, off(head, -0.4, side * 1.4, 2.6), 0.2, PELT);
    }
  },
  "druid-hood": (f, head) => {
    const moss: Ramp = ["#1ebc73", "#239063", "#165a4c"];
    f.ball(off(head, -0.3, 0, 0.45), [1.75, 1.85, 1.6], moss);
    f.ball(off(head, -0.6, 0, -0.9), [1.4, 1.75, 1.1], moss);
    f.limb(off(head, -1.2, 0, 1), 0.9, off(head, -2.5, 0, 1.3), 0.3, moss);
  },
};

/** `out` is the side of the body the hand is on. */
type Held = (f: Figure, grip: At, out: Side) => void;

const HELD: Record<HeldPartId, Held> = {
  sword: (f, grip) => {
    const guard = off(grip, 0.35, 0, 0.5);
    f.limb(off(guard, 0, -0.7, 0), 0.3, off(guard, 0, 0.7, 0), 0.3, [
      "#7f708a",
      "#7f708a",
      "#3e3546",
    ]);
    f.limb(guard, 0.45, off(guard, 1.5, 0, 4), 0.35, STEEL);
  },
  axe: (f, grip) => {
    const top = off(grip, 1.1, 0, 3.6);
    f.limb(off(grip, -0.4, 0, -1.1), 0.35, top, 0.35, WOOD);
    f.face(
      [off(top, 0, 0, -0.1), off(top, 1.7, 0, 0.3), off(top, 2, 0, -1.6), off(top, -0.3, 0, -1)],
      STEEL,
    );
  },
  mace: (f, grip) => {
    const top = off(grip, 1, 0, 3.2);
    f.limb(off(grip, -0.3, 0, -0.9), 0.35, top, 0.35, WOOD);
    f.ball(top, 1, IRON);
  },
  bow: (f, grip) => {
    const bend = (k: number) => off(grip, 1.7 * Math.cos(k) - 1.3, 0, 3.4 * Math.sin(k));
    const bends = [-1.3, -0.65, 0, 0.65, 1.3];
    bends.slice(1).forEach((k, i) => f.limb(bend(bends[i]!), 0.35, bend(k), 0.35, WOOD));
  },
  staff: (f, grip) => {
    const top = off(grip, 0.4, 0, 4.4);
    f.limb(off(grip, -0.2, 0, -2.5), 0.35, top, 0.35, WOOD);
    f.ball(off(top, 0, 0, 0.5), 0.85, ["#ffffff", "#a884f3", "#a884f3"]);
  },
  "wooden-shield": (f, grip, out) => {
    const face = off(grip, 0.7, out * 0.35, 0.5);
    f.ball(face, [0.55, 1.75, 1.95], PLANK);
    f.ball(off(face, 0.45, 0, 0), 0.6, IRON);
  },
  "metal-shield": (f, grip, out) => {
    const face = off(grip, 0.9, out * 0.35, 0.6);
    const rim: At[] = [
      off(face, 0, -1.5, 1.7),
      off(face, 0, 1.5, 1.7),
      off(face, 0, 1.5, -0.6),
      off(face, 0, 0, -2.2),
      off(face, 0, -1.5, -0.6),
    ];
    f.face(rim, IRON);
    f.limb(off(face, 0.1, 0, 1.4), 0.4, off(face, 0.1, 0, -1.5), 0.3, STEEL);
  },
};

function drawFigure(f: Figure, j: Joints, look: HumanLook) {
  const { base, clothes, shoes, hat, weaponHand, offHand } = look.parts;
  const [shadow, middle, light] = SKIN_TONES[look.skin];
  const skin: Ramp = [light, middle, shadow];
  const face: Ramp = [light, light, middle];
  const worn = clothes ? CLOTHES[clothes] : null;
  if (base === "bones") drawBones(f, j);
  if (base === "body" || worn) {
    drawLegs(f, j, base === "bones" ? BONE : skin, worn, shoes ? BOOTS[shoes] : null);
    drawTrunk(f, j, skin, worn);
    drawArms(f, j, base === "bones" ? BONE : skin, worn);
  }
  drawHead(f, j, look, face);
  if (hat) HATS[hat](f, j.head);
  if (weaponHand) HELD[weaponHand](f, j.hand[1], 1);
  if (offHand) HELD[offHand](f, j.hand[-1], -1);
}

/** A person in a look: one skeleton, with everything they wear and hold fitted to its joints. */
export function humanModel(look: HumanLook): BodyModel {
  const figure = new Figure();
  const poses = [STAND, ...WALK].map((stride) => {
    figure.placed = [];
    drawFigure(figure, jointsAt(stride), look);
    return figure.placed;
  });
  return {
    paints: figure.paints,
    parts: poses[0]!.map(({ part }) => part),
    poses: poses.map((placed) => placed.flatMap(({ points }) => points)),
    standing: [0],
    moving: WALK.map((_, i) => i + 1),
    standingStepMs: WALK_STEP_MS,
    movingStepMs: WALK_STEP_MS,
  };
}
