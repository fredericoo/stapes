import { type Material, PropModel } from "../prop-model";
import { BONE, flat, IRON, WOOD, WOOD_DARK } from "./materials";

const bare = { bare: true };
const LEAF: Material = [16, 15, 6];

const apple = (skin: Material, leaf: Material) =>
  new PropModel({ gloss: 0.95 })
    .ball([0, 0, 2], [2.2, 2.2, 2], skin)
    .rod(
      [
        [0, 0, 3.8],
        [0.2, 0, 5],
      ],
      0.35,
      WOOD_DARK,
      bare,
    )
    .ball([1, 0, 4.7], [1, 0.6, 0.4], leaf);

function berries(skin: Material, leaf: Material): PropModel {
  return new PropModel({ gloss: 0.95 })
    .ball([-1, 0.6, 1.1], 1.2, skin)
    .ball([1.1, 0.9, 1], 1.1, skin)
    .ball([0.2, -1, 1.1], 1.1, skin)
    .ball([1.2, -1.2, 2.2], [1.3, 0.8, 0.4], leaf);
}

const LIQUID_TOP = 2.9;

/** A round bottle, corked, or empty and see-through. */
function bottle(liquid: Material | null): PropModel {
  const glass: Material = [27, 25, 22, 28];
  return new PropModel({ gloss: 0.93 })
    .lathe(
      [0, 0],
      [
        [0, 1.4],
        [0.7, 2.1],
        [2, 2.1],
        [LIQUID_TOP, 1.3],
      ],
      liquid ?? glass,
    )
    .cone([0, 0, LIQUID_TOP], 1, [0, 0, 4], 0.8, glass)
    .cone([0, 0, 4], 0.9, [0, 0, 5], 0.8, WOOD);
}

/** A joint of meat with the bone sticking out of it. */
const meat = (flesh: Material, fat: Material) =>
  new PropModel()
    .rod(
      [
        [-3.4, 1.6, 1.2],
        [0, 0, 1.4],
      ],
      0.5,
      BONE,
    )
    .ball([-3.5, 1.2, 1.3], 0.7, BONE)
    .ball([-3.3, 2.1, 1.3], 0.7, BONE)
    .ball([1, -0.4, 1.7], [2.6, 2, 1.7], flesh)
    .ball([1.8, 0.4, 2.2], [1.1, 1.1, 1], fat, bare);

function cheese(face: Material, rind: Material, hole: number): PropModel {
  return new PropModel()
    .prism(
      [
        [-3, -1.6, 0],
        [2.6, -2.2, 0],
        [2.6, 2.4, 0],
      ],
      [0, 0, 2.8],
      face,
    )
    .box([2.5, -2.2, 0], [3.1, 2.4, 2.8], rind)
    .pixel([-0.6, 0.5, 1.6], hole)
    .pixel([1.2, 1.6, 0.9], hole)
    .pixel([0.9, -0.6, 2.9], hole);
}

const bread = new PropModel().group({ turn: -20 }, (m) => {
  m.ball([0, 0, 1.4], [3.8, 1.9, 1.8], [18, 13, 11]);
  for (const x of [-1.8, 0, 1.8])
    m.rod(
      [
        [x - 0.3, -0.9, 2.8],
        [x + 0.3, 0.9, 2.8],
      ],
      0.4,
      flat(19),
      bare,
    );
});

const pie = (() => {
  const model = new PropModel()
    .cone([0, 0, 0], 2.8, [0, 0, 1.4], 3.6, IRON)
    .cone([0, 0, 1.4], 3.7, [0, 0, 2], 3.5, [19, 18, 13])
    .cone([0, 0, 2], 2.7, [0, 0, 2.1], 2.7, [17, 12, 11], bare);
  for (const n of [-1.4, 0, 1.4]) {
    const reach = Math.sqrt(2.8 ** 2 - n ** 2);
    model
      .box([-reach, n - 0.3, 2.1], [reach, n + 0.3, 2.3], [19, 18, 13], bare)
      .box([n - 0.3, -reach, 2.1], [n + 0.3, reach, 2.35], [19, 18, 13], bare);
  }
  return model;
})();

const ale = new PropModel()
  .cone([0, 0, 0], 1.9, [0, 0, 3.6], 1.8, WOOD)
  .cone([0, 0, 0.7], 2, [0, 0, 1.2], 2, IRON, bare)
  .cone([0, 0, 2.7], 2, [0, 0, 3.2], 2, IRON, bare)
  .rod(
    [
      [1.6, 0, 3],
      [3.1, 0, 2.7],
      [3.1, 0, 1.2],
      [1.6, 0, 0.9],
    ],
    0.4,
    WOOD,
  )
  .ball([0, 0, 3.8], [1.7, 1.7, 0.9], [28, 28, 27])
  .ball([-0.8, 0.9, 3.9], 0.8, [28, 28, 27]);

const mushroom = (cap: Material) =>
  new PropModel()
    .cone([0, 0, 0], 0.8, [0, 0, 2], 0.7, BONE)
    .lathe(
      [0, 0],
      [
        [1.7, 2.2],
        [2.4, 2.2],
        [3.5, 1.4],
        [3.9, 0.3],
      ],
      cap,
    )
    .pixel([0.9, 1.3, 3.2], 28)
    .pixel([-1, 1, 3.4], 28)
    .pixel([1.4, -0.6, 3.3], 28);

export const FOOD: Record<string, PropModel> = {
  apple: apple([10, 10, 9, 28], LEAF),
  "rotten-apple": apple([11, 3, 2], [11, 3, 2]),
  berry: berries([9, 9, 3, 28], LEAF),
  "stale-berry": berries([8, 3, 2], [19, 18, 13]),
  "red-potion": bottle([10, 9, 3, 28]),
  "green-potion": bottle([16, 15, 6, 28]),
  "luminous-potion": bottle([24, 23, 31, 28]),
  "empty-bottle": bottle(null),
  "raw-meat": meat([10, 9, 3], [14, 14, 9]),
  "cooked-meat": meat([13, 11, 3], [19, 18, 13]),
  "rotten-meat": meat([15, 6, 5], [16, 15, 6]),
  cheese: cheese([19, 19, 18], [17, 17, 13], 13),
  "stale-cheese": cheese([27, 19, 18], [15, 15, 6], 15),
  bread,
  "apple-pie": pie,
  ale,
  mushroom: mushroom([10, 10, 9]),
  "blue-mushroom": mushroom([24, 24, 23]),
};
