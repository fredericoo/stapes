import { useMemo } from "react";
import { Link, useLoaderData, useNavigate } from "react-router";
import { atlas } from "virtual:atlas";
import { ItemCard } from "../components/ItemCard";
import { ItemSourcesList } from "../components/ItemSourcesList";
import { IslandMap, type MapMark } from "../components/site/IslandMap";
import { Loading, pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { loadWorld } from "../components/site/world";
import type { Route } from "./+types/item";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const world = await loadWorld();
  const entry = world.items.find((item) => item.tile.id === params.id);
  if (!entry) throw new Response("No such item", { status: 404 });
  return { world, entry };
}

export function meta({ loaderData, params }: Route.MetaArgs): Route.MetaDescriptors {
  const card = loaderData?.entry.card;
  return pageMeta({
    title: card ? `${card.name} · Items` : "Items",
    description: card?.speech ?? "An item on Rune Isle.",
    path: `/items/${params.id}`,
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

export function HydrateFallback() {
  return <Loading what="the item" />;
}

export function ErrorBoundary() {
  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <h1 className="s-title">Nothing by that name</h1>
          <p className="s-lede">No item on the island goes by that name.</p>
          <Link to="/items" className="s-btn">
            Back to the items
          </Link>
        </div>
      </section>
    </SiteFrame>
  );
}

/** Where on the island the creatures that drop it and the people who sell or make it stand. */
function sourcesOnMap(entry: Route.ComponentProps["loaderData"]["entry"]): {
  marks: MapMark[];
  names: Set<string>;
} {
  const at = new Set([
    ...entry.sources.finds.map((find) => find.from),
    ...entry.sources.obtained.map((exchange) => exchange.at),
  ]);
  const marks: MapMark[] = [];
  const names = new Set<string>();
  for (const id of at) {
    const cells = [...(atlas.creatures[id] ?? []), ...(atlas.below[id] ?? [])];
    if (cells.length > 0) names.add(id);
    for (const [x, y] of cells) marks.push({ x, y, kind: "dot" });
  }
  return { marks, names };
}

export default function ItemPage() {
  const { world, entry } = useLoaderData<typeof clientLoader>();
  const navigate = useNavigate();
  const { marks, names } = useMemo(() => sourcesOnMap(entry), [entry]);
  const who = [...names].map((id) => world.tilesById.get(id)?.name ?? id);

  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <p className="s-crumb">
            <Link to="/items">Items</Link> / {entry.card.name}
          </p>
          <h1 className="s-title s-title--big">{entry.card.name}</h1>
          <div className="s-entry">
            <div className="s-paper">
              <p className="sr-only">{entry.card.speech}</p>
              <ItemCard
                card={entry.card}
                tile={entry.tile}
                tilesets={world.tilesets}
                className="w-full"
              />
            </div>
            <div>
              <div className="s-paper">
                <ItemSourcesList
                  sources={entry.sources}
                  context={{
                    tiles: world.tilesById,
                    tilesets: world.tilesets,
                    itemId: entry.tile.id,
                    onPick: (tileId) => {
                      if (world.items.some((item) => item.tile.id === tileId)) {
                        void navigate(`/items/${tileId}`);
                      } else if (world.creatures.some((creature) => creature.id === tileId)) {
                        void navigate(`/bestiary/${tileId}`);
                      }
                    },
                  }}
                />
              </div>
              {marks.length > 0 ? (
                <>
                  <h2 className="s-h3 s-entry-maptitle">Where to find it</h2>
                  <IslandMap
                    marks={marks}
                    className="s-map--mini"
                    label={`Map of the island marking where ${who.join(", ")} can be found.`}
                  />
                  <p className="s-mute s-small">Marked: {who.join(", ")}.</p>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
