import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { flat, GOLD, IRON, PLANK, STEEL, WHITE, WOOD, WOOD_DARK } from "./materials";

const NAVY: Material = [7, 5, 0, 25];
const RUST: Material = [25, 22, 11];
const LEATHER: Material = [13, 11, 3];
const FUR: Material = [25, 22, 8];
const bare = { bare: true };

/** Gear lies across the cell from its south-west side, where it is held, to its north-east. */
const lying = (draw: (m: PropModel) => void) => new PropModel().group({ turn: -20 }, draw);

function sword(blade: Material, hilt: Material, long: number, wide: number): PropModel {
  return lying((m) => {
    const tip = long / 2;
    const guard = -long / 2 + 2.2;
    m.box([guard, -wide / 2, 0.3], [tip - 1, wide / 2, 0.9], blade)
      .prism(
        [
          [tip - 1, -wide / 2, 0.3],
          [tip - 1, wide / 2, 0.3],
          [tip + 0.4, 0, 0.3],
        ],
        [0, 0, 0.6],
        blade,
      )
      .box([guard - 0.7, -wide / 2 - 1.1, 0], [guard + 0.2, wide / 2 + 1.1, 1.2], hilt)
      .rod(
        [
          [guard - 0.6, 0, 0.6],
          [-tip, 0, 0.6],
        ],
        0.5,
        WOOD_DARK,
      )
      .ball([-tip - 0.2, 0, 0.6], 0.7, hilt);
  });
}

const haft = (m: PropModel, from: number, to: number, wood: Material, r = 0.5) =>
  m.rod(
    [
      [from, 0, 0.6],
      [to, 0, 0.6],
    ],
    r,
    wood,
  );

/** The head of an axe at `x`, its edge to one side, or to both. */
function axeHead(m: PropModel, x: number, reach: number, metal: Material, both = false) {
  for (const side of both ? [-1, 1] : [1]) {
    m.prism(
      [
        [x - 0.7, 0, 0.3],
        [x + 0.7, 0, 0.3],
        [x + 1.7, side * reach, 0.3],
        [x - 1.7, side * reach, 0.3],
      ],
      [0, 0, 0.8],
      metal,
    );
  }
  m.box([x - 0.8, -0.8, 0], [x + 0.8, 0.8, 1.4], metal);
}

function bow(wood: Material, long: number, deep: number): PropModel {
  return lying((m) => {
    const half = long / 2;
    const at = (t: number): Vec3 => [half * t, deep * (1 - t * t) - deep / 2, 0.6];
    m.rod([-1, -0.6, -0.2, 0.2, 0.6, 1].map(at), [0.35, 0.5, 0.65, 0.65, 0.5, 0.35], wood)
      .rod([at(-1), at(1)], 0.2, WHITE, bare)
      .rod([at(-0.18), at(0.18)], 0.75, WOOD_DARK);
  });
}

/** Turns what faces south towards the viewer, so a face or a front can be made out. */
const TO_VIEWER = -45;

type Garment = { cloth: Material; trim: Material; long?: number; sleeve?: number; thick?: number };

/** Spread on the ground with its neck away from the viewer, and long, because the ground is seen at a slant. */
function garment({ cloth, trim, long = 8, sleeve = 2.2, thick = 1.1 }: Garment): PropModel {
  const top = -long / 2;
  return new PropModel().group({ turn: TO_VIEWER }, (model) => {
    model.box([-1.9, top, 0], [1.9, top + long, thick], cloth);
    for (const side of [-1, 1]) {
      model.group({ at: [side * 1.6, top + 1.3, 0], turn: side * 40 }, (m) =>
        m.box([0, -1.2, 0], [side * sleeve, 1.2, thick * 0.8], cloth),
      );
    }
    model
      .box([-0.8, top - 0.05, thick], [0.8, top + 1.2, thick + 0.1], [2, 0, 0], bare)
      .box([-0.4, top + 1.2, thick], [0.4, top + long, thick + 0.15], trim, bare)
      .box([-1.95, 0.6, thick], [1.95, 1.9, thick + 0.15], trim, bare);
  });
}

const DOME = 2.7;

type Helmet = { face?: "open" | "slit"; plume?: boolean; ears?: boolean };

function helmet(shell: Material, trim: Material, { face, plume, ears }: Helmet = {}): PropModel {
  return new PropModel().group({ turn: TO_VIEWER }, (model) => {
    model
      .cone([0, 0, 0], DOME, [0, 0, 2], DOME, shell)
      .ball([0, 0, 2], [DOME, DOME, 2.4], shell)
      .cone([0, 0, 0], DOME + 0.2, [0, 0, 0.8], DOME + 0.2, trim, bare);
    if (face === "open") model.box([-1.3, 2.2, 0], [1.3, 3, 2.4], flat(0), bare);
    if (face === "slit") {
      model
        .box([-1.7, 2, 1.8], [1.7, 3, 2.8], flat(0), bare)
        .box([-0.4, 2.2, 0], [0.4, 3, 2], flat(0), bare);
    }
    if (plume) {
      model.rod(
        [
          [0, 1.2, 4.4],
          [0, -1.4, 4.9],
          [0, -3, 3],
        ],
        [0.5, 0.8, 0.4],
        [10, 9, 3],
      );
    }
    for (const side of ears ? [-1, 1] : []) {
      model.cone([side * 1.6, 0, 3.4], 0.9, [side * 2.1, 0, 5.8], 0, shell);
    }
  });
}

function boots(leather: Material, trim: Material, tall = 3): PropModel {
  const model = new PropModel();
  for (const [x, y] of [
    [-1.7, -0.4],
    [1.7, 0.4],
  ] as const) {
    model
      .cone([x, y - 0.8, 0.4], 1.05, [x, y - 0.8, tall], 1.2, leather)
      .ball([x, y + 0.7, 0.8], [1.05, 1.7, 0.9], leather)
      .cone([x, y - 0.8, tall - 0.6], 1.3, [x, y - 0.8, tall + 0.1], 1.35, trim)
      .cone([x, y - 0.8, tall + 0.1], 0.8, [x, y - 0.8, tall + 0.2], 0.8, flat(0), bare);
  }
  return model;
}

function loop(rx: number, ry: number, y: number, z: number): Vec3[] {
  return Array.from({ length: 13 }, (_, i) => {
    const angle = (Math.PI * i) / 6;
    return [rx * Math.cos(angle), y + ry * Math.sin(angle), z];
  });
}

/** Its cord lies in a loop with the stone to the south. */
function necklace(cord: Material, stone: Material, setting?: Material): PropModel {
  const model = new PropModel().rod(loop(2.6, 2.2, -1, 0.4), 0.35, cord);
  if (setting) model.cone([0, 2, 0], 1.7, [0, 2, 0.6], 1.7, setting);
  return model.ball([0, 2, 0.9], [1.1, 1.2, 0.9], stone);
}

type Shield = { r: number; face: Material; rim: Material; boss: Material };

const shield = ({ r, face, rim, boss }: Shield) =>
  new PropModel()
    .cone([0, 0, 0], r, [0, 0, 0.8], r, rim)
    .cone([0, 0, 0.8], r - 0.8, [0, 0, 1.3], r - 1.3, face, bare)
    .ball([0, 0, 1.2], [r * 0.35, r * 0.35, 0.9], boss, bare);

export const GEAR: Record<string, PropModel> = {
  "rusty-sword": sword(RUST, WOOD, 9, 1.1),
  "iron-sword": sword(STEEL, GOLD, 9, 1.1),
  "knights-sword": sword([28, 27, 25], GOLD, 10, 1.3),
  "tempered-longsword": sword(NAVY, IRON, 11, 1.2),
  greatsword: sword([27, 25, 22], [9, 9, 3], 12.5, 1.8),
  "simple-axe": lying((m) => axeHead(haft(m, -4, 3.6, WOOD), 2.6, 2.4, STEEL)),
  "broad-axe": lying((m) => axeHead(haft(m, -4.4, 4, WOOD), 2.8, 3.2, NAVY)),
  battleaxe: lying((m) => axeHead(haft(m, -5, 4.4, WOOD_DARK, 0.6), 3, 3, STEEL, true)),
  "simple-hammer": lying((m) =>
    haft(m, -3.8, 2.6, WOOD).box([1.8, -1.7, 0], [3.4, 1.7, 1.6], IRON),
  ),
  "iron-mace": lying((m) => {
    haft(m, -4, 2.4, IRON).ball([3, 0, 1.2], 1.4, STEEL);
    for (const [y, z] of [
      [1.4, 1.2],
      [-1.4, 1.2],
      [0, 2.6],
    ] as const) {
      m.cone([3, y, z], 0.5, [3, y * 1.6, 1.2 + (z - 1.2) * 1.6], 0, STEEL);
    }
  }),
  "war-maul": lying((m) =>
    haft(m, -5.4, 3, WOOD_DARK, 0.6)
      .box([1.6, -2.4, 0], [4.4, 2.4, 2.6], [22, 8, 4])
      .box([1.5, -1.6, 0], [4.5, -0.9, 2.7], GOLD, bare)
      .box([1.5, 0.9, 0], [4.5, 1.6, 2.7], GOLD, bare),
  ),
  "basic-staff": lying((m) => haft(m, -5.4, 4.4, WOOD).ball([4.8, 0, 0.9], 1, PLANK)),
  "simple-bow": bow(WOOD, 8, 2.8),
  "hunting-bow": bow([14, 9, 2], 9, 3),
  "war-bow": bow(NAVY, 11, 3.4),
  "cloth-tunic": garment({ cloth: [18, 13, 11], trim: WOOD_DARK }),
  "padded-gambeson": garment({ cloth: [9, 3, 2], trim: GOLD, thick: 1.5 }),
  "leather-jerkin": garment({ cloth: LEATHER, trim: IRON, sleeve: 1.4 }),
  "wolfskin-coat": garment({ cloth: FUR, trim: WOOD_DARK, long: 9, thick: 1.6 }),
  "warded-robe": garment({ cloth: [24, 23, 5], trim: WHITE, long: 10.5, sleeve: 2.8 }),
  "chain-mail": garment({ cloth: [22, 8, 1], trim: STEEL, long: 8.6 }),
  "steel-plate": garment({ cloth: [27, 25, 22, 28], trim: GOLD, sleeve: 1.6, thick: 1.8 }),
  "tunic-of-flames": garment({ cloth: [10, 9, 3], trim: [19, 17, 12] }),
  "mantle-of-brambles": garment({ cloth: [16, 15, 6], trim: PLANK, long: 9.6 }),
  "leather-cap": helmet(LEATHER, WOOD_DARK),
  "wolfskin-hood": helmet(FUR, [22, 8, 4], { face: "open", ears: true }),
  "iron-helm": helmet([25, 22, 8], IRON, { face: "open" }),
  "knights-helm": helmet([27, 25, 22, 28], GOLD, { face: "slit", plume: true }),
  "worn-boots": boots(LEATHER, WOOD_DARK, 2.4),
  "wolfskin-boots": boots([22, 8, 4], [27, 25, 22]),
  "hobnailed-boots": boots([13, 11, 3], IRON),
  "steel-sabatons": boots([27, 25, 22], IRON, 3.4),
  "heavy-boots": boots(IRON, [25, 22, 8], 3.4),
  "copper-ring": new PropModel()
    .rod(loop(1.8, 1.8, 0, 0.7), 0.6, [19, 13, 11, 28])
    .ball([0, 1.8, 1.4], 0.6, [28, 19, 17]),
  "jade-amulet": necklace(LEATHER, [20, 16, 15]),
  "amulet-of-tides": necklace(NAVY, [24, 31, 32], GOLD),
  "bone-charm": necklace(IRON, WHITE),
  "arcane-necklace-of-life": necklace(GOLD, [29, 16, 15], GOLD),
  buckler: shield({ r: 2.6, face: [25, 22, 8], rim: IRON, boss: STEEL }),
  "wooden-shield": shield({ r: 3.7, face: PLANK, rim: WOOD_DARK, boss: GOLD }),
  "iron-shield": shield({ r: 3.7, face: STEEL, rim: [22, 8, 5], boss: NAVY }),
};
