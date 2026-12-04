import { useMemo } from "react";
import { Link, useLoaderData } from "react-router";
import { atlas } from "virtual:atlas";
import { percent, sayingsAbout, seconds } from "../components/site/bestiary";
import { Diorama } from "../components/site/Diorama";
import { IslandMap, type MapMark } from "../components/site/IslandMap";
import { Loading, pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { loadWorld } from "../components/site/world";
import { ItemCard } from "../components/ItemCard";
import { TilePreview } from "../components/TilePreview";
import type { Route } from "./+types/creature";

export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const world = await loadWorld();
  const index = world.creatures.findIndex((creature) => creature.id === params.id);
  if (index < 0) throw new Response("No such creature", { status: 404 });
  return {
    world,
    creature: world.creatures[index]!,
    previous: world.creatures[index - 1] ?? null,
    next: world.creatures[index + 1] ?? null,
  };
}

export function meta({ loaderData, params }: Route.MetaArgs): Route.MetaDescriptors {
  const creature = loaderData?.creature;
  return pageMeta({
    title: creature ? `${creature.name} · Bestiary` : "Bestiary",
    description: creature?.lore ?? "A creature of Rune Isle.",
    path: `/bestiary/${params.id}`,
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

export function HydrateFallback() {
  return <Loading />;
}

export function ErrorBoundary() {
  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <h1 className="s-title">Creature not found</h1>
          <p className="s-lede">No creature has this id.</p>
          <Link to="/bestiary" className="s-btn">
            Back to the bestiary
          </Link>
        </div>
      </section>
    </SiteFrame>
  );
}

export default function CreaturePage() {
  const { world, creature, previous, next } = useLoaderData<typeof clientLoader>();
  const ground = atlas.grounds[creature.id];
  const surface = atlas.creatures[creature.id] ?? [];
  const underground = atlas.below[creature.id]?.length ?? 0;
  const marks = useMemo<MapMark[]>(
    () => surface.map(([x, y]) => ({ x, y, kind: "dot" })),
    [surface],
  );
  const sayings = useMemo(() => sayingsAbout(creature, world.tiles), [creature, world.tiles]);

  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <p className="s-crumb">
            <Link to="/bestiary">Bestiary</Link> / {creature.name}
          </p>
          <div className="s-entry">
            <div className="s-entry-art">
              <Diorama
                tile={creature.tile}
                ground={ground ? (world.tilesById.get(ground) ?? null) : null}
                tilesets={world.tilesets}
                size={320}
                cells={4}
                animate
                className="s-diorama--big"
              />
              <h2 className="s-h3 s-entry-maptitle">Spawn spots</h2>
              {surface.length > 0 ? (
                <IslandMap
                  marks={marks}
                  className="s-map--mini"
                  label={`Map of the island with ${surface.length} ${creature.name} spawn spots.`}
                />
              ) : null}
              <p className="s-mute s-small">
                {surface.length > 0
                  ? `${surface.length} ${spots(surface.length)}`
                  : "None on the surface"}
                {underground > 0 ? `, ${underground} underground` : ""}
                {surface.length > 0 ? (
                  <>
                    {" · "}
                    <Link to={`/map?show=${creature.id}`}>Open in map</Link>
                  </>
                ) : null}
              </p>
            </div>
            <div className="s-entry-body">
              <h1 className="s-title s-title--big">{creature.name}</h1>
              {creature.elements.map((name) => (
                <span key={name} className={`s-tag s-tag--${name}`}>
                  {name}
                </span>
              ))}
              <dl className="s-stats">
                <div>
                  <dt>Rating</dt>
                  <dd className="s-px s-gold">{creature.rating}</dd>
                </div>
                <div>
                  <dt>Health</dt>
                  <dd className="s-px">{creature.hp}</dd>
                </div>
                <div>
                  <dt>Attack damage</dt>
                  <dd className="s-px">
                    {creature.hit[0] === creature.hit[1]
                      ? creature.hit[0]
                      : `${creature.hit[0]}–${creature.hit[1]}`}
                  </dd>
                </div>
                <div>
                  <dt>Attack delay</dt>
                  <dd className="s-px">{seconds(creature.swingMs)}</dd>
                </div>
              </dl>
              <p className="s-book">{creature.lore}</p>
              {creature.spells.length > 0 ? (
                <>
                  <h2 className="s-h3">Spells</h2>
                  <ul className="s-spells">
                    {creature.spells.map((spell) => (
                      <li key={spell.tile.id} className="s-paper">
                        <p className="sr-only">{spell.card.speech}</p>
                        <ItemCard
                          card={spell.card}
                          tile={spell.tile}
                          tilesets={world.tilesets}
                          className="w-full"
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
              {sayings.length > 0 ? (
                <>
                  <h2 className="s-h3">Mentioned by</h2>
                  {sayings.map((saying) => (
                    <blockquote key={saying.speaker} className="s-quote">
                      <p>“{saying.text}”</p>
                      <cite>{saying.speaker}</cite>
                    </blockquote>
                  ))}
                </>
              ) : null}
              <h2 className="s-h3">Drops</h2>
              {creature.drops.length === 0 ? (
                <p className="s-mute">No drops.</p>
              ) : (
                <ul className="s-drops">
                  {creature.drops.map((drop) => {
                    const tile = world.tilesById.get(drop.tileId);
                    const listed = world.items.some((entry) => entry.tile.id === drop.tileId);
                    const name = (
                      <>
                        {tile ? (
                          <TilePreview
                            tile={tile}
                            tilesets={world.tilesets}
                            size={24}
                            still
                            chrome={false}
                            background={null}
                          />
                        ) : null}
                        <span>{drop.name}</span>
                      </>
                    );
                    return (
                      <li key={drop.tileId}>
                        {listed ? (
                          <Link to={`/items/${drop.tileId}`}>{name}</Link>
                        ) : (
                          <span>{name}</span>
                        )}
                        <span className="s-num">{percent(drop.chance)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
          <nav className="s-pager" aria-label="More creatures">
            {previous ? (
              <Link to={`/bestiary/${previous.id}`} rel="prev">
                ← {previous.name}
              </Link>
            ) : (
              <span />
            )}
            {next ? (
              <Link to={`/bestiary/${next.id}`} rel="next">
                {next.name} →
              </Link>
            ) : null}
          </nav>
        </div>
      </section>
    </SiteFrame>
  );
}

function spots(count: number): string {
  return count === 1 ? "spot" : "spots";
}
