import type { MapPlace } from "../editor/compose/components/place";

/** The public surface map, built from the map tree when the client is built (`scripts/build-atlas.ts`). */
export type Atlas = {
  width: number;
  height: number;
  places: MapPlace[];
  /** Surface cells each battler tile stands on as the world starts, keyed by tile id. */
  creatures: Record<string, [number, number][]>;
  /** Cells where each battler tile stands under the surface: in a cave, a cellar or indoors. */
  below: Record<string, [number, number][]>;
  /** The ground tile each battler tile most often stands on, keyed by tile id. */
  grounds: Record<string, string>;
};
