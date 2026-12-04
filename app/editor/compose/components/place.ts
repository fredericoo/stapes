import * as v from "valibot";
import type { Component } from "../build";
import type { MapNode } from "../doc";
import type { Layout } from "../layout";

export const PLACE_TYPE = "place";

export const PLACE_KINDS = ["town", "landmark", "region", "water"] as const;

export type PlaceKind = (typeof PLACE_KINDS)[number];

const PlaceSchema = v.object({
  name: v.optional(v.string(), ""),
  kind: v.optional(v.picklist(PLACE_KINDS), "landmark"),
});

export type PlaceProps = v.InferOutput<typeof PlaceSchema>;

export type MapPlace = { name: string; kind: PlaceKind; x: number; y: number };

/**
 * Writes nothing to the map. Its name is written on the public map at the
 * middle of its frame (`placesOf`), so the map's labels move when the place
 * they name moves in the tree.
 */
export const place: Component<PlaceProps> = {
  type: PLACE_TYPE,
  label: "Place name",
  starter: { frame: { x: 2, y: 2, w: 16, h: 12 }, props: { name: "", kind: "landmark" } },
  schema: PlaceSchema,
  build: () => ({ ok: true, edits: [] }),
};

/** The named places a tree lays out, in tree order. A hidden node and its descendants name none. */
export function placesOf(layout: Layout): MapPlace[] {
  const places: MapPlace[] = [];
  const rootKey = layout.order[0];
  const root = rootKey === undefined ? undefined : layout.placements.get(rootKey)?.node;
  const visit = (node: MapNode) => {
    if (node.hidden) return;
    const placement = layout.placements.get(node.key);
    if (placement?.node !== node) return;
    if (node.type === PLACE_TYPE) {
      const props = v.safeParse(PlaceSchema, node.props ?? {});
      const { bounds } = placement;
      if (props.success && props.output.name.trim()) {
        places.push({
          name: props.output.name.trim(),
          kind: props.output.kind,
          x: Math.round((bounds.minX + bounds.maxX) / 2),
          y: Math.round((bounds.minY + bounds.maxY) / 2),
        });
      }
    }
    for (const child of node.children ?? []) visit(child);
  };
  if (root) visit(root);
  return places;
}
