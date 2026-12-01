import { normalizeTileDef } from "./types";
import type { TraitCall } from "./traits";
import type { TileDef } from "./types";

export const FRAME = {
  sprite: {
    tilesetId: "basic",
    rect: { x: 0, y: 0, w: 1, h: 1 },
    base: { x: 0, y: 0 },
  },
  durationMs: 200,
};

export function tile(partial: Record<string, unknown> & Pick<TileDef, "id">): TileDef {
  return normalizeTileDef({
    name: partial.id,
    height: 0,
    directional: false,
    variants: { default: [FRAME] },
    attributes: {},
    ...partial,
  });
}

/** Puts `calls` ahead of the tile's own traits, so they win every tie at the same priority. */
export function withTraitsFirst(def: TileDef, ...calls: TraitCall[]): TileDef {
  const brain = def.interactions?.brain;
  if (!brain) throw new Error(`${def.id} has no brain`);
  const traits = [...calls, ...(brain.traits ?? [])];
  return { ...def, interactions: { ...def.interactions, brain: { ...brain, traits } } };
}
