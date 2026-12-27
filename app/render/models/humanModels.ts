import { dressHuman, humanSheetTileset } from "../../lib/humanSprite";
import type { TileDef, TilesetDef } from "../../lib/types";
import type { BodyModel } from "./format";
import { humanModel } from "./human";

/**
 * Gives a renderer a catalogue in which every human tile is anchored on a
 * sheet named after its look, and the 3D model of each of those looks. No such
 * sheet is drawn: the name is what tells two looks apart.
 */
export class HumanModels {
  private readonly dressedFor = new WeakMap<Record<string, TileDef>, Record<string, TileDef>>();
  private readonly models = new Map<string, BodyModel>();

  constructor(private readonly onLook: (tileset: TilesetDef) => void) {}

  modelOf(sheetId: string): BodyModel | undefined {
    return this.models.get(sheetId);
  }

  /** The same catalogue in gives the same copy out, so a view handing it over every frame costs one lookup. */
  dress(tilesById: Record<string, TileDef>): Record<string, TileDef> {
    const cached = this.dressedFor.get(tilesById);
    if (cached) return cached;
    let dressed: Record<string, TileDef> | null = null;
    for (const [id, def] of Object.entries(tilesById)) {
      const human = dressHuman(def);
      if (!human) continue;
      dressed ??= { ...tilesById };
      dressed[id] = human.def;
      if (!this.models.has(human.sheetId)) this.models.set(human.sheetId, humanModel(human.look));
      this.onLook(humanSheetTileset(human.sheetId));
    }
    const out = dressed ?? tilesById;
    this.dressedFor.set(tilesById, out);
    return out;
  }

  /** The looks met so far, for a renderer to put back after replacing its tilesets. */
  tilesets(): TilesetDef[] {
    return [...this.models.keys()].map(humanSheetTileset);
  }
}
