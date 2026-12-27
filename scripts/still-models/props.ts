import { type Material, PropModel } from "../prop-model";

const WOOD: Material = [13, 11, 2];
const PLANK: Material = [18, 13, 11];
const IRON: Material = [22, 7, 4];

const barrel = new PropModel()
  .lathe(
    [0, 0],
    [
      [0, 2.6],
      [2, 3.3],
      [4, 3.3],
      [6, 2.6],
    ],
    WOOD,
  )
  .cone([0, 0, 1], 3.1, [0, 0, 1.8], 3.4, IRON)
  .cone([0, 0, 4.2], 3.4, [0, 0, 5], 3.1, IRON)
  .cone([0, 0, 5.8], 2.1, [0, 0, 6.05], 2.1, PLANK);

const table = new PropModel().box([-4, -3.5, 3], [4, 3.5, 4], PLANK);
for (const x of [-3, 3])
  for (const y of [-2.6, 2.6]) table.box([x - 0.6, y - 0.6, 0], [x + 0.6, y + 0.6, 3], WOOD);

/** By tile id, or by `id#face` where the tile draws a different picture by its place. */
export const MODELS: Record<string, PropModel> = { barrel, table };
