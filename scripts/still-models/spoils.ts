import { LEGENDARY_RUNES, RUNE_KINDS } from "../../app/lib/runes";
import type { Vec3 } from "../limb-caster";
import { type Material, PropModel } from "../prop-model";
import { burn, trap } from "./camp";
import { cutOut, standing } from "./flat-art";
import { flat, GOLD, IRON, PLANK, WHITE, WOOD, WOOD_DARK } from "./materials";
import { longBone, skull } from "./stone";

const bare = { bare: true };

/** A horn, tooth or claw on its side, thick at the root and bent on the way to its point. */
function curved(long: number, r: number, bend: number, body: Material, root?: Material): PropModel {
  const at = (t: number): Vec3 => [
    long * (t - 0.5),
    bend * (4 * t * (1 - t)) - bend / 2,
    r * (1 - t) + 0.4,
  ];
  const steps = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const model = new PropModel().group({ turn: -25 }, (m) => {
    m.rod(
      steps.map(at),
      steps.map((t) => Math.max(0.3, r * (1 - t * 0.85))),
      body,
    );
    if (root) m.ball(at(0), r * 1.2, root);
  });
  return model;
}

const jelly = (body: Material) =>
  new PropModel({ gloss: 0.94 })
    .cone([0, 0, 0], 3, [0, 0, 0.7], 2.9, body)
    .ball([0, 0, 0.8], [2.7, 2.7, 2.6], body);

/** What a wisp leaves: a heap with sparks still rising off it. */
function remains(heap: Material, spark: number): PropModel {
  return new PropModel()
    .lathe(
      [0, 0],
      [
        [0, 3],
        [0.8, 2.6],
        [2, 1.2],
        [2.6, 0.2],
      ],
      heap,
    )
    .animate(4, 240, (m, pose) => {
      for (let i = 0; i < 3; i++) {
        const angle = i * 2.1;
        const up = 3 + ((pose + i * 1.4) % 4) * 0.9;
        m.pixel([1.8 * Math.cos(angle), 1.8 * Math.sin(angle), up], spark);
      }
    });
}

/** A mote of an element, hanging just off the ground and pulsing. */
function essence([core, mid, outer]: Material): PropModel {
  return new PropModel().animate(8, 110, (m, pose) => {
    const pulse = 0.5 + 0.5 * Math.cos((Math.PI * pose) / 4);
    const reach = 2.2 + pulse * 1.4;
    const middle: Vec3 = [0, 0, 3];
    for (const [x, y, z] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -0.8],
    ] as const) {
      m.cone(middle, 0.9, [x * reach, y * reach, 3 + z * reach], 0.2, flat(outer), bare);
    }
    m.ball(middle, 1.2 + pulse * 0.4, flat(mid), bare);
    m.ball([0.7, 0.7, 3.7], 0.7, flat(core), bare);
  });
}

const scale = (body: Material) =>
  new PropModel({ gloss: 0.95 }).group({ turn: 30 }, (m) => {
    m.ball([0, 0, 0.8], [2.4, 3, 1], body).rod(
      [
        [0, -2.4, 1.2],
        [0, 0, 1.9],
        [0, 2.4, 1.2],
      ],
      0.35,
      [body[2], body[2], body[2]],
      bare,
    );
  });

const bag = new PropModel()
  .ball([0, 0, 1.6], [2.4, 2.1, 1.9], PLANK)
  .cone([0, 0, 3], 0.9, [0, 0, 3.6], 0.9, WOOD_DARK)
  .cone([0, 0, 3.6], 0.8, [0, 0, 4.6], 1.4, PLANK);

const backpack = new PropModel()
  .box([-2.6, -1.6, 0], [2.6, 1.6, 4.4], WOOD)
  .cone([-2.6, -0.2, 4.2], 1.7, [2.6, -0.2, 4.2], 1.7, WOOD_DARK)
  .box([-1.6, 1.6, 0.6], [1.6, 2.4, 2.4], WOOD)
  .box([-0.3, 1.6, 2.4], [0.3, 1.9, 3.6], GOLD, bare);

const book = new PropModel().group({ turn: -15 }, (m) =>
  m
    .box([-2.4, -3, 0], [2.4, 3, 0.4], [9, 9, 3])
    .box([-2, -2.7, 0.4], [2.1, 2.7, 1.4], WHITE)
    .box([-2.4, -3, 0.4], [-1.9, 3, 1.4], [9, 9, 3])
    .box([-2.4, -3, 1.4], [2.4, 3, 1.9], [9, 9, 3])
    .box([-0.8, -1, 1.9], [1.2, 1, 2], GOLD, bare),
);

const wool = new PropModel()
  .ball([-1.6, 0.2, 1.7], [1.9, 2, 1.7], WHITE)
  .ball([1.6, -0.2, 1.7], [1.9, 2, 1.7], WHITE)
  .ball([0, 0.9, 1.9], [1.7, 1.6, 1.6], WHITE)
  .box([-0.5, -2.2, 0], [0.5, 2.6, 3.7], WOOD, bare);

const fur = (() => {
  const model = new PropModel();
  for (const [x, y, z] of [
    [0, 0, 1.8],
    [-1.6, 0.4, 1.3],
    [1.6, 0.2, 1.3],
    [0, 1.6, 1.2],
    [0.2, -1.5, 1.4],
  ] as const) {
    model.ball([x, y, z], [1.6, 1.6, 1.3], WHITE);
  }
  return model;
})();

const TAIL: Vec3[] = [
  [-3.6, 1.4, 0.8],
  [-1.8, 0.2, 0.9],
  [0, -0.4, 0.9],
  [1.8, -0.8, 0.9],
  [3.4, -2, 0.8],
];

const raccoonTail = (() => {
  const model = new PropModel();
  TAIL.slice(1).forEach((to, i) =>
    model.rod([TAIL[i]!, to], i === 3 ? [1.1, 0.6] : 1.1, i % 2 ? [8, 4, 0] : [27, 25, 22]),
  );
  return model;
})();

/** Without a black outline, which in a heap would cover the coins behind each one. */
const coin = new PropModel()
  .cone([0, 0, 0], 3.2, [0, 0, 0.4], 3.2, flat(3), bare)
  .cone([0, 0, 0.4], 2.9, [0, 0, 1.4], 2.9, [19, 17, 11], bare)
  .cone([0, 0, 1.4], 1.8, [0, 0, 1.5], 1.8, flat(17), bare)
  .box([-0.4, -1.1, 1.5], [0.4, 1.1, 1.6], flat(28), bare);

const goldBar = new PropModel().group({ turn: -20 }, (m) =>
  m.prism(
    [
      [-3.2, -1.7, 0],
      [-3.2, 1.7, 0],
      [-3.2, 1.1, 2],
      [-3.2, -1.1, 2],
    ],
    [6.4, 0, 0],
    [19, 17, 13],
  ),
);

/** Somebody face up on the ground, with their head to the west. */
const corpse = new PropModel().group({ turn: -80 }, (m) => {
  m.ball([0, -5, 1.2], [1.4, 1.5, 1.3], [19, 18, 13])
    .ball([0, -5.9, 1.3], [1.5, 1, 1.4], WOOD_DARK)
    .box([-1.7, -3.6, 0.2], [1.7, 0.8, 2], [10, 9, 3])
    .rod(
      [
        [-1.9, -3, 0.9],
        [-3, -1, 0.7],
        [-2.6, 0.8, 0.6],
      ],
      0.6,
      [19, 18, 13],
    )
    .rod(
      [
        [1.9, -3, 0.9],
        [3.6, -2.4, 0.7],
        [4.4, -4, 0.6],
      ],
      0.6,
      [19, 18, 13],
    )
    .rod(
      [
        [-0.8, 1, 1],
        [-1.2, 5, 0.8],
      ],
      0.8,
      WOOD_DARK,
    )
    .rod(
      [
        [0.8, 1, 1],
        [1.8, 4.6, 0.8],
      ],
      0.8,
      WOOD_DARK,
    );
});

const RUNE_SIDES: Record<string, Material> = {
  bone: [27, 25, 22],
  crystal: [26, 23, 32],
  obsidian: [7, 4, 0],
};

const RUNES = Object.fromEntries(
  ["bone", "crystal", "obsidian"].map((material) => [
    `rune-blank-${material}`,
    standing(`rune-blank-${material}`, RUNE_SIDES[material]!),
  ]),
);
for (const id of [...Object.keys(RUNE_KINDS), ...Object.keys(LEGENDARY_RUNES)])
  RUNES[id] = standing(id, [25, 22, 4]);

export const SPOILS: Record<string, PropModel> = {
  ...RUNES,
  "human-corpse": corpse,
  "essence-fire": essence([28, 12, 9]),
  "essence-water": essence([28, 30, 31]),
  "essence-nature": essence([28, 20, 15]),
  "salamander-egg": new PropModel({ gloss: 0.95 })
    .ball([0, 0, 1.9], [1.8, 1.8, 2.3], [17, 12, 11, 28])
    .pixel([1.2, 1, 2.6], 19)
    .pixel([0.4, 1.7, 1.4], 3)
    .pixel([1.7, 0.2, 1.4], 3),
  gold: coin,
  "gold-bar": goldBar,
  bone: new PropModel().group({ turn: -10 }, (m) =>
    longBone(m, [-2.6, 1, 0.8], [2.6, -1, 0.8], 0.7),
  ),
  "obsidian-shard": new PropModel({ gloss: 0.9 })
    .cone([-2, 0.6, 1], 1.4, [0.6, -0.2, 1.2], 1.5, [7, 5, 0, 28])
    .cone([0.6, -0.2, 1.2], 1.5, [3, -1, 0.8], 0.1, [7, 5, 0, 28]),
  "arcane-shard": new PropModel()
    .cone([0, 0, 0], 0.2, [0, 0, 2.6], 1.9, [30, 31, 32])
    .cone([0, 0, 2.6], 1.9, [0, 0, 6], 0.1, [29, 30, 31]),
  "rat-tail": new PropModel().rod(
    [
      [-3.4, 1.8, 0.7],
      [-1.4, 1.8, 0.6],
      [0, 0, 0.6],
      [1.4, -1.6, 0.5],
      [3.2, -1, 0.5],
    ],
    [0.9, 0.7, 0.6, 0.45, 0.3],
    [14, 14, 9],
  ),
  "bat-wing": cutOut("bat-wing", 0.5, [8, 4, 0]),
  "rabbit-foot": new PropModel()
    .rod(
      [
        [-2.4, 1, 1],
        [0.6, 0, 1.2],
        [2.4, -0.4, 1.1],
      ],
      [1, 1.1, 1.4],
      WHITE,
    )
    .ball([-2.8, 1.2, 1], 0.8, [14, 14, 9]),
  "snake-fang": curved(5.4, 0.9, 1.6, WHITE, [16, 15, 6]),
  "imp-horn": curved(6, 1.3, 1.8, [13, 11, 3]),
  "bear-claw": curved(5.6, 1.2, 2.4, [22, 8, 4], WOOD),
  "troll-tusk": curved(6.8, 1.3, 2.6, [27, 27, 25], WOOD),
  "boar-tusk": curved(5.4, 1, 2.8, WHITE, [13, 11, 3]),
  "wyvern-horn": curved(8.4, 1.5, 1.2, WHITE, IRON),
  "yeti-fur": fur,
  "cyclops-eye": new PropModel({ gloss: 0.96 })
    .ball([0, 0, 2.3], 2.3, WHITE)
    .ball([0.8, 0.8, 2.9], 1.55, flat(24), bare)
    .ball([1.2, 1.2, 3.3], 1.05, flat(0), bare)
    .rod(
      [
        [-1.6, -1.6, 1],
        [-3, -2, 0.5],
      ],
      [0.7, 0.4],
      [14, 14, 9],
    ),
  "nature-slime-jelly": jelly([20, 16, 15, 28]),
  "water-slime-jelly": jelly([24, 23, 31, 28]),
  "fire-slime-jelly": jelly([10, 9, 3, 28]),
  "wisp-ash": remains([19, 12, 11], 19),
  "wisp-dew": remains([30, 24, 31], 28),
  "wisp-spore": remains([20, 15, 6], 21),
  "raccoon-tail": raccoonTail,
  "green-wyvern-scale": scale([16, 15, 6, 20]),
  "red-wyvern-scale": scale([10, 9, 3, 14]),
  "grey-wyvern-scale": scale([25, 22, 4, 27]),
  wool,
  "hand-lantern": burn(
    new PropModel()
      .rod(
        [
          [-3, 1.8, 0.6],
          [0.8, 0, 1.4],
        ],
        0.6,
        WOOD_DARK,
      )
      .cone([0.8, 0, 1.4], 0.8, [1.8, -0.4, 1.8], 1, IRON),
    { at: [1.8, -0.4], up: 1.6, size: 0.6, spread: 0.7 },
  ),
  "basic-bag": bag,
  "leather-backpack": backpack,
  "skull-player": new PropModel().group({ turn: -45 }, (m) => skull(m, 1.25)),
  "skull-troll": new PropModel().group({ turn: -45 }, (m) => {
    skull(m, 1.5, [27, 25, 22]);
    for (const x of [-1, 1]) m.cone([x, 2, 0.4], 0.5, [x * 1.2, 2.5, 2.4], 0, flat(28));
  }),
  book,
  skin: cutOut("skin", 0.6, [13, 11, 3]),
  "wolf-skin": cutOut("wolf-skin", 0.6, [22, 8, 4]),
  trap: trap(false),
  "spider-web": cutOut("spider-web", 0.05, [27, 27, 25]),
};
