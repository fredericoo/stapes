import path from "node:path";
import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { beastTile } from "./beast-sheet";
import { catCasts, type Coat } from "./cat-model";
import { FACINGS, type Facing, frameOf, paintBeast, posesOf } from "./quadruped-caster";
import { readJson, writeTileset } from "./tileset-output";

const DATA = path.resolve(import.meta.dirname, "..", "data");
const TILESET = "cats";

/** Each coat and every tile drawn in it: the shared cat, the coat's own tile and the named cats that wear it. */
const COATS: { coat: Coat; tiles: string[] }[] = [
  {
    coat: { fur: [19, 18, 13], stripe: [13, 11, 3], muzzle: [28, 19, 18] },
    tiles: ["cat", "cat-biscuit"],
  },
  {
    coat: { fur: [8, 4, 2], stripe: [2, 0, 0], muzzle: [8, 4, 2] },
    tiles: ["cat-black", "cat-soot"],
  },
  {
    coat: { fur: [27, 25, 22], stripe: [22, 8, 4], muzzle: [28, 27, 25] },
    tiles: ["cat-grey", "cat-captain"],
  },
  {
    coat: { fur: [28, 27, 25], stripe: [27, 25, 22], muzzle: [28, 28, 27] },
    tiles: ["cat-white"],
  },
  {
    coat: { fur: [13, 11, 3], stripe: [3, 2, 0], muzzle: [18, 13, 11] },
    tiles: ["cat-brown"],
  },
  {
    coat: { fur: [28, 19, 18], stripe: [18, 13, 11], muzzle: [28, 28, 19] },
    tiles: ["cat-cream", "cat-ghee"],
  },
  {
    coat: { fur: [8, 4, 2], stripe: [2, 0, 0], muzzle: [28, 28, 27], paw: 28, bib: true },
    tiles: ["cat-tuxedo", "cat-nettle"],
  },
  {
    coat: { fur: [25, 22, 7], stripe: [7, 4, 4], muzzle: [27, 25, 22] },
    tiles: ["cat-blue"],
  },
];

/**
 * One coat's rows in `FACINGS` order: south and east from the south-east
 * cast, north from the north cast, and west as the north frames transposed
 * about their diagonal. The frame's ground cell lies on that diagonal, so the
 * cat still stands where its tile is.
 */
function coatSheet(coat: Coat) {
  const { southEast, north } = catCasts("cat", coat);
  const { px } = frameOf(southEast);
  const poses = posesOf(southEast).length;
  const cast = (beast: typeof southEast) => {
    const sheet = new PNG({ width: poses * px, height: FACINGS.length * px });
    sheet.data.fill(0);
    paintBeast(sheet, beast, 0);
    return sheet;
  };
  const casts = { southEast: cast(southEast), north: cast(north) };
  const sheet = new PNG({ width: poses * px, height: FACINGS.length * px });
  sheet.data.fill(0);
  const rowOf = (facing: Facing) => FACINGS.indexOf(facing);
  const copy = (from: PNG, facing: Facing, to: Facing, transpose: boolean) => {
    for (let pose = 0; pose < poses; pose++) {
      for (let y = 0; y < px; y++) {
        for (let x = 0; x < px; x++) {
          const [u, v] = transpose ? [y, x] : [x, y];
          const i = (from.width * (rowOf(facing) * px + v) + pose * px + u) << 2;
          const o = (sheet.width * (rowOf(to) * px + y) + pose * px + x) << 2;
          from.data.copy(sheet.data, o, i, i + 4);
        }
      }
    }
  };
  copy(casts.southEast, "s", "s", false);
  copy(casts.southEast, "e", "e", false);
  copy(casts.north, "n", "n", false);
  copy(casts.north, "n", "w", true);
  return { sheet, beast: southEast };
}

async function main() {
  const catalogue = await readJson<TileDef[]>(path.join(DATA, "tiles.json"));
  const byId = new Map(catalogue.map((tile) => [tile.id, tile]));
  const shared = byId.get("cat");
  if (!shared) throw new Error("there is no cat tile to draw");
  const drawn = COATS.map(({ coat }) => coatSheet(coat));
  const block = drawn[0]!.sheet;
  const sheet = new PNG({ width: block.width, height: block.height * drawn.length });
  sheet.data.fill(0);
  drawn.forEach(({ sheet: own }, i) =>
    PNG.bitblt(own, sheet, 0, 0, own.width, own.height, 0, i * own.height),
  );
  const tiles = COATS.flatMap(({ tiles: ids }, i) => {
    const topCell = (i * block.height) / CELL_SIZE;
    return ids.map((id) => {
      const existing = byId.get(id) ?? { ...structuredClone(shared), id };
      const art = beastTile(TILESET, drawn[i]!.beast, topCell, {});
      return {
        ...existing,
        type: art.type,
        anchor: art.anchor,
        sprites: art.sprites,
        states: art.states,
      };
    });
  });
  await writeTileset(TILESET, "Cats", sheet, tiles);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
