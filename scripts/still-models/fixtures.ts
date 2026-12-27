import { AUTOTILE_SLICE_MASKS, E, N, S, W } from "../../app/lib/autotile";
import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { burn } from "./camp";
import { flat, IRON, LINE, PLANK, STONE, WHITE, WOOD, WOOD_DARK } from "./materials";

const COUNTER_TOP: Material = [13, 11, 3];
const COUNTER_BODY: Material = [11, 11, 3];
const COUNTER_UP = 4;
const EDGE = 0.7;

/**
 * One slab across every counter that touches this one. An outline all round
 * would draw a line between two of them, so each open side has its own.
 */
function counter(mask: number): PropModel {
  const west = mask & W ? -4 : -3.4;
  const east = mask & E ? 4 : 3.4;
  const north = mask & N ? -4 : -3.4;
  const south = mask & S ? 4 : 3.4;
  const bare = { bare: true };
  const model = new PropModel()
    .box([west, north, 3], [east, south, COUNTER_UP], COUNTER_TOP, bare)
    .box(
      [mask & W ? -4 : -3.1, mask & N ? -4 : -3.1, 0],
      [mask & E ? 4 : 3.1, mask & S ? 4 : 3.1, 3],
      COUNTER_BODY,
      bare,
    );
  if (!(mask & N)) model.box([west, north - EDGE, 3], [east, north, COUNTER_UP], LINE, bare);
  if (!(mask & W)) model.box([west - EDGE, north, 3], [west, south, COUNTER_UP], LINE, bare);
  if (!(mask & S)) {
    model.box([west, south - 0.4, 2.6], [east, south, 3], LINE, bare);
    model.box([mask & W ? -4 : -3.1, 3.1, 0], [mask & E ? 4 : 3.1, 3.3, 0.6], LINE, bare);
  }
  if (!(mask & E)) {
    model.box([east - 0.4, north, 2.6], [east, south, 3], LINE, bare);
    model.box([3.1, mask & N ? -4 : -3.1, 0], [3.3, mask & S ? 4 : 3.1, 0.6], LINE, bare);
  }
  return model;
}

const COUNTERS = Object.fromEntries(
  AUTOTILE_SLICE_MASKS.map((mask, slice) => [`counter-top#${slice}`, counter(mask)]),
);

const candle = (lit: boolean) =>
  new PropModel()
    .cone([0, 0, 0], 1.8, [0, 0, 0.5], 1.9, [19, 17, 13])
    .cone([0, 0, 0.5], 0.8, [0, 0, 2.8], 0.75, WHITE)
    .rod(
      [
        [0, 0, 2.8],
        [0, 0, 3.3],
      ],
      0.3,
      flat(lit ? 12 : 0),
      { bare: true },
    );

/** Turned to the viewer, so that the writing can be seen. */
const sign = new PropModel().group({ turn: -45 }, (m) => {
  m.box([-0.6, -0.5, 0], [0.6, 0.3, 7.6], WOOD_DARK)
    .box([-3.6, 0.3, 2.8], [3.6, 1, 6.8], [18, 13, 11])
    .box([-3.6, 0.3, 6.8], [3.6, 1.1, 7.3], flat(19), { bare: true })
    .box([-3.6, 0.9, 2.8], [3.6, 1.1, 3.4], flat(11), { bare: true });
  for (const [z, words] of [
    [5.9, "## ### #"],
    [4.4, "### ##"],
  ] as const) {
    [...words].forEach((mark, i) => {
      if (mark === "#") m.pixel([-2.8 + i * 0.71, 1.2, z], 3);
    });
  }
});

const RUNG_GAP = 1.7;

const ladderUp = (() => {
  const model = new PropModel();
  const at = (x: number, t: number): Vec3 => [x, 1.6 - 4.4 * t, 9 * t];
  for (const x of [-2.2, 2.2]) model.rod([at(x, 0), at(x, 1)], 0.55, PLANK);
  for (let z = 1; z < 9; z += RUNG_GAP) model.rod([at(-2.2, z / 9), at(2.2, z / 9)], 0.45, WOOD);
  return model;
})();

/** The hatch in the floor, with the top of the ladder standing in it. */
const ladderTop = (() => {
  const model = new PropModel().box([-3.2, -3.2, 0.05], [3.2, 3.2, 0.1], LINE, { bare: true });
  for (const side of [-1, 1]) {
    model
      .box([-4, side * 4, 0], [4, side * 3.1, 0.8], PLANK)
      .box([side * 4, -4, 0], [side * 3.1, 4, 0.8], PLANK);
  }
  for (const x of [-1.8, 1.8])
    model.rod(
      [
        [x, -2.4, 0],
        [x, -2.4, 4.6],
      ],
      0.5,
      PLANK,
    );
  for (const z of [1.2, 3.2])
    model.rod(
      [
        [-1.8, -2.4, z],
        [1.8, -2.4, z],
      ],
      0.4,
      WOOD,
    );
  return model;
})();

/** Grey where the light falls and blue in the shade. */
const LAMP_IRON: Material = [25, 22, 7];
const LAMP_POST: Material = [22, 22, 7];

/**
 * A slim post with a big glazed head. The panes lean out to a pitched cap, which
 * has one grey side, one blue and a bright ridge between them.
 */
function lamppost(lit: boolean): PropModel {
  const bare = { bare: true };
  const [low, high, peak] = [15.2, 20.4, 22.8];
  const ring = (z: number, half: number): Vec3[] => [
    [-half, half, z],
    [half, half, z],
    [half, -half, z],
    [-half, -half, z],
  ];
  const [foot, brim, eave] = [ring(low, 1.4), ring(high, 2.4), ring(high, 2.9)];
  /** The corner that faces the viewer falls between two columns of pixels. This moves a line on it into one. */
  const beside = ([x, y, z]: Vec3): Vec3 => [x - 0.2, y + 0.2, z];
  const [ember, warm, hot] = lit ? [12, 19, 28] : [5, 5, 4];
  const model = new PropModel()
    .box([-1.5, -1.5, 0], [1.5, 1.5, 0.7], LAMP_IRON)
    .box([-0.9, -0.9, 0.7], [0.9, 0.9, 1.8], LAMP_IRON)
    .box([-0.5, -0.5, 1.8], [0.5, 0.5, 14.4], LAMP_POST)
    .box([-0.9, -0.9, 12], [0.9, 0.9, 12.5], LAMP_IRON)
    .box([-1.5, -1.5, 14.4], [1.5, 1.5, low], LAMP_IRON);
  foot.forEach((corner, i) => {
    const next = (i + 1) % 4;
    const at = (t: number, up: number): Vec3 => {
      const [a, b] = [corner, foot[next]!].map((c, end) =>
        c.map((n, axis) => n + (brim[end ? next : i]![axis]! - n) * up),
      );
      return a!.map((n, axis) => n + (b![axis]! - n) * t) as Vec3;
    };
    model
      .sheet([at(0, 0), at(1, 0), at(1, 0.3), at(0, 0.3)], flat(ember!))
      .sheet([at(0, 0.3), at(1, 0.3), at(1, 0.65), at(0, 0.65)], flat(hot!))
      .sheet([at(0, 0.65), at(1, 0.65), at(1, 1), at(0, 1)], flat(warm!))
      .rod([beside(corner), beside(brim[i]!)], 0.05, flat(i === 1 ? 22 : 7), bare)
      .sheet([eave[i]!, eave[next]!, [0, 0, peak]], flat(i % 2 ? 7 : 22));
  });
  return model
    .rod([beside(eave[1]!), beside([0, 0, peak])], 0.05, flat(25), bare)
    .cone([0, 0, peak - 0.2], 0.5, [0, 0, peak + 0.8], 0.5, LAMP_IRON);
}

/** On the wall behind it, leaning out into the room. */
const torch = burn(
  new PropModel()
    .box([-0.7, -4, 3.4], [0.7, -3.4, 5.2], IRON)
    .rod(
      [
        [0, -3.5, 4],
        [0, -2.4, 6],
      ],
      0.5,
      WOOD_DARK,
    )
    .cone([0, -2.4, 5.8], 0.7, [0, -2.2, 6.4], 0.9, IRON),
  { at: [0, -2.2], up: 6.4, size: 0.5, spread: 0.6 },
);

const plate = (up: number) =>
  new PropModel()
    .box([-3.6, -3.6, 0], [3.6, 3.6, 0.2], [22, 8, 8])
    .box([-2.8, -2.8, 0.2], [2.8, 2.8, up], [25, 22, 8], up > 0.5 ? {} : { bare: true });

const anvil = new PropModel()
  .box([-1.9, -2.4, 0], [1.9, 2.4, 1], IRON)
  .box([-0.9, -1.2, 1], [0.9, 1.2, 3], IRON)
  .box([-1.8, -3.4, 3], [1.8, 1.4, 5.4], [28, 27, 22])
  .cone([0, 1.2, 4.6], 1.5, [0, 5, 5.2], 0.3, [28, 27, 22])
  .box([-1.8, 0.9, 5.4], [1.8, 1.4, 5.5], flat(25), { bare: true })
  .pixel([0.8, -2.4, 5.5], 4);

const GLOW = [9, 12, 17, 19];

/** A stone hearth with coals in a trough on top and a mouth on its south side. */
function smithyForge(): PropModel {
  const model = new PropModel()
    .box([-3.4, -3.2, 0], [3.4, 3, 4.4], STONE)
    .box([-3.8, -3.6, 4.4], [3.8, -2, 6], STONE)
    .box([-3.8, 2, 4.4], [3.8, 3.4, 5.2], STONE)
    .box([-3.8, -2, 4.4], [-2.4, 2, 5.2], STONE)
    .box([2.4, -2, 4.4], [3.8, 2, 5.2], STONE)
    .box([-1.8, 3, 0], [1.8, 3.1, 2.8], flat(3), { bare: true })
    .pixel([-2.6, 3.1, 3.4], 8)
    .pixel([2.5, 3.1, 1.4], 8)
    .pixel([3.5, -1, 2.4], 4)
    .pixel([3.5, 1.4, 1.2], 4);
  return model.animate(4, 220, (m, pose) => {
    for (let x = 0; x < 5; x++) {
      for (let y = 0; y < 4; y++) {
        const heat =
          1.4 + 1.3 * Math.sin(x * 2.4 + y * 4.1 + (pose * Math.PI) / 2) + (x % 2 ? 0.4 : 0);
        emberBox(m, [x - 2.4, y - 2, 4.4], heat);
      }
    }
    emberBox(m, [-1.2, 2.5, 0], 1.6 + Math.sin((pose * Math.PI) / 2), 2.4);
  });
}

/** Every pose has to use the same paints, so a coal is one box of each colour with only the shown one raised. */
function emberBox(m: PropModel, [x, y, z]: Vec3, heat: number, width = 1) {
  const shown = Math.max(0, Math.min(GLOW.length - 1, Math.round(heat)));
  GLOW.forEach((index, i) => {
    const up = i === shown ? 0.5 : 0;
    m.box(
      [x, y, z - 0.4],
      [x + width, y + (width > 1 ? 0.7 : 1), z + up + (width > 1 ? up : 0)],
      flat(index),
      { bare: true },
    );
  });
}

/** A basin of runelight on a stone foot. */
function runeForge(): PropModel {
  const model = new PropModel()
    .lathe(
      [0, 0],
      [
        [0, 2.8],
        [0.8, 2.6],
        [1.6, 1.6],
        [3, 1.7],
        [4.6, 3.4],
        [5.6, 3.8],
      ],
      [22, 8, 4],
    )
    .cone([0, 0, 5.6], 3.9, [0, 0, 6.2], 3.9, [25, 22, 8])
    .cone([0, 0, 6.2], 3.1, [0, 0, 6.3], 3.1, flat(27), { bare: true });
  return model.animate(8, 150, (m, pose) => {
    for (let i = 0; i < 6; i++) {
      const angle = i * 0.75 + (pose * Math.PI) / 4;
      const r = 0.5 + i * 0.42;
      const at: Vec3 = [r * Math.cos(angle), r * Math.sin(angle), 6.4];
      m.pixel(at, i % 2 ? 29 : 28).pixel([-at[0], -at[1], at[2]], i % 2 ? 30 : 28);
    }
  });
}

/** A ring standing on the ground that faces the viewer, its rim running round. */
function portal(): PropModel {
  const point = (angle: number, r: number): Vec3 => [
    r * 3.6 * Math.cos(angle),
    0,
    6 + r * 5.6 * Math.sin(angle),
  ];
  const around = Array.from({ length: 16 }, (_, i) => (Math.PI * i) / 8);
  const model = new PropModel();
  model.group({ turn: -45 }, (m) =>
    m.sheet(
      around.map((a) => point(a, 1)),
      flat(5),
      { bare: true },
    ),
  );
  return model.animate(4, 120, (m, pose) =>
    m.group({ turn: -45 }, (g) => {
      g.rod(
        [...around, 0].map((a) => point(a, 1)),
        0.7,
        flat(24),
        { bare: true },
      );
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * (i * 2 + pose / 2)) / 8;
        const [x, , z] = point(a, 1);
        const [ix, , iz] = point(a + pose * 0.4, 0.3 + (i % 3) * 0.2);
        g.ball([x, 0.6, z], 0.6, flat(28), { bare: true });
        g.pixel([ix, 0.3, iz], i % 2 ? 23 : 32);
      }
    }),
  );
}

/** Two rings on the ground that swap their light. */
function respawnPoint(): PropModel {
  const model = new PropModel()
    .cone([0, 0, 0], 3.9, [0, 0, 0.3], 3.9, flat(23), { bare: true })
    .cone([0, 0, 0.3], 2.9, [0, 0, 0.4], 2.9, flat(1), { bare: true });
  return model.animate(4, 260, (m, pose) => {
    const pulse = [1, 1.4, 1.8, 1.4][pose]!;
    m.cone([0, 0, 0.4], pulse, [0, 0, 0.6], pulse, flat(24), { bare: true });
    for (let i = 0; i < 4; i++) {
      const angle = (Math.PI * (i + pose / 4)) / 2;
      m.pixel([3.4 * Math.cos(angle), 3.4 * Math.sin(angle), 0.6], 29);
    }
  });
}

export const FIXTURES: Record<string, PropModel> = {
  ...COUNTERS,
  candle: candle(true),
  "candle-off": candle(false),
  sign,
  "ladder-up": ladderUp,
  "ladder-top": ladderTop,
  lamppost: lamppost(true),
  "lamppost-off": lamppost(false),
  torch,
  "pressure-plate": plate(1.2),
  "pressure-plate-pressed": plate(0.4),
  anvil,
  "smithy-forge": smithyForge(),
  "rune-forge": runeForge(),
  portal: portal(),
  "respawn-point": respawnPoint(),
};
