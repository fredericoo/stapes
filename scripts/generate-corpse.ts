import { PNG } from "pngjs";
import { CELL_SIZE, type TileDef } from "../app/lib/types";
import { castSprite, type Capsule, type Hit } from "./limb-caster";
import { paint, writeTileset } from "./tileset-output";

const TILESET_ID = "corpse";
const TILE_ID = "human-corpse";
const FRAME_MS = 200;

const SPRITE_CELLS = 2;
const SPRITE_PX = SPRITE_CELLS * CELL_SIZE;
const GROUND_PX = SPRITE_PX - CELL_SIZE;
const PROJECTION = { spritePx: SPRITE_PX, groundPx: GROUND_PX, topPx: SPRITE_PX - 1 };

/** Palette indices, light to dark: the ramps `human_base.png` and the cloth tunic are painted in. */
const SKIN = [19, 13, 3] as const;
const CLOTH = [27, 25, 22] as const;
const LEGS = [22, 8, 4] as const;
const HAIR = [11, 3, 2] as const;
const OUTLINE = 0;

type Limb = Capsule & { ramp: readonly number[] };

function limb(
  from: Limb["from"],
  to: Limb["to"],
  radiusFrom: number,
  radiusTo: number,
  ramp: readonly number[],
): Limb {
  return { from, to, radiusFrom, radiusTo, ramp };
}

/**
 * A body lying on its back, head to the north-west and limbs splayed, in
 * pixels of its own cell. Everything is under two pixels high, so it reads as
 * lying in the grass rather than standing beside it.
 */
const BODY: Limb[] = [
  limb([-0.1, -0.1, 1.4], [-0.1, -0.1, 1.5], 1.45, 1.45, HAIR),
  limb([0.8, 0.8, 1.2], [0.8, 0.8, 1.3], 1.4, 1.4, SKIN),
  limb([2.5, 2.5, 1.1], [4.4, 4.4, 1.0], 1.6, 1.35, CLOTH),
  limb([2.0, 3.6, 0.6], [-0.2, 5.4, 0.4], 0.5, 0.45, SKIN),
  limb([3.6, 2.0, 0.6], [5.4, -0.2, 0.4], 0.5, 0.45, SKIN),
  limb([4.6, 5.6, 0.6], [4.6, 8.6, 0.4], 0.7, 0.6, LEGS),
  limb([5.6, 4.6, 0.6], [8.6, 4.6, 0.4], 0.7, 0.6, LEGS),
];

/** Lit from the south-west and above, as every other sprite here. */
function shade({ normal, limb }: Hit<Limb>): number {
  const light = normal[2] * 0.7 + (normal[1] - normal[0]) * 0.35;
  const band = light > 0.55 ? 0 : light > 0.1 ? 1 : 2;
  return limb.ramp[Math.min(band, limb.ramp.length - 1)]!;
}

function corpseTile(): TileDef {
  return {
    id: TILE_ID,
    name: "%s's corpse",
    height: 0,
    type: "simple",
    kind: "item",
    attributes: {},
    anchor: { tilesetId: TILESET_ID, x: 0, y: 0 },
    intangible: true,
    affectedByGravity: true,
    lightPassing: true,
    interactions: { item: { type: "container", size: 32, equippable: false } },
    sprite: {
      frames: [
        {
          sprite: {
            rect: { x: 0, y: 0, w: SPRITE_CELLS, h: SPRITE_CELLS },
            base: { x: SPRITE_CELLS - 1, y: SPRITE_CELLS - 1 },
          },
          durationMs: FRAME_MS,
        },
      ],
    },
  };
}

function outlined(pixels: (number | null)[]): (number | null)[] {
  const out = [...pixels];
  for (let v = 0; v < SPRITE_PX; v++) {
    for (let u = 0; u < SPRITE_PX; u++) {
      if (pixels[v * SPRITE_PX + u] !== null) continue;
      const beside = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ].some(([du, dv]) => {
        const x = u + du!;
        const y = v + dv!;
        return (
          x >= 0 && y >= 0 && x < SPRITE_PX && y < SPRITE_PX && pixels[y * SPRITE_PX + x] !== null
        );
      });
      if (beside) out[v * SPRITE_PX + u] = OUTLINE;
    }
  }
  return out;
}

async function main() {
  const pixels: (number | null)[] = Array.from({ length: SPRITE_PX * SPRITE_PX }, () => null);
  castSprite(BODY, PROJECTION, shade, (u, v, index) => {
    pixels[v * SPRITE_PX + u] = index;
  });
  const sheet = new PNG({ width: SPRITE_PX, height: SPRITE_PX });
  sheet.data.fill(0);
  outlined(pixels).forEach((index, at) => {
    if (index !== null) paint(sheet, at % SPRITE_PX, Math.floor(at / SPRITE_PX), index);
  });
  await writeTileset(TILESET_ID, "Corpse", sheet, [corpseTile()]);
}

await main();
