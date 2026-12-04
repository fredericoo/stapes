import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { atlas } from "virtual:atlas";
import type { Creature } from "../components/site/bestiary";
import { IslandMap, type MapMark } from "../components/site/IslandMap";
import { pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { loadWorld } from "../components/site/world";
import type { Route } from "./+types/map";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "Map",
    description:
      "The surface of Rune Isle with every town, road and landmark named, drawn from the world itself.",
    path: "/map",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

const KIND_ORDER = { town: 0, landmark: 1, region: 2, water: 3 };

export default function MapPage() {
  const [params, setParams] = useSearchParams();
  const [creatures, setCreatures] = useState<Creature[]>([]);
  const shown = params.get("show");

  useEffect(() => {
    let live = true;
    loadWorld().then(
      (world) => live && setCreatures(world.creatures),
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  const marks = useMemo<MapMark[]>(
    () => (shown ? (atlas.creatures[shown] ?? []).map(([x, y]) => ({ x, y, kind: "dot" })) : []),
    [shown],
  );
  const places = [...atlas.places].sort(
    (a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || a.name.localeCompare(b.name),
  );
  const onSurface = creatures.filter((creature) => atlas.creatures[creature.id]?.length);
  const picked = creatures.find((creature) => creature.id === shown);

  return (
    <SiteFrame bleed>
      <section className="s-mapview">
        <IslandMap
          interactive
          marks={marks}
          maxScale={3}
          className="s-mapview-map"
          label="The surface of Rune Isle with its places named. Drag to move, scroll or pinch to zoom."
        />
        <aside className="s-mapview-side">
          <h1 className="s-title">The island</h1>
          <p className="s-mute s-small">
            Drawn from the world as it stands when the game is built, so a road moved in the game
            moves here too. Drag to look around; scroll, pinch or use the buttons to zoom.
          </p>
          <h2 className="s-h3">Show where it lives</h2>
          <div className="s-filters" role="group" aria-label="Show a creature on the map">
            <select
              className="s-search"
              value={shown ?? ""}
              onChange={(event) =>
                setParams(event.target.value ? { show: event.target.value } : {}, {
                  replace: true,
                  preventScrollReset: true,
                })
              }
              aria-label="Creature"
            >
              <option value="">Nothing</option>
              {onSurface.map((creature) => (
                <option key={creature.id} value={creature.id}>
                  {creature.name}
                </option>
              ))}
            </select>
          </div>
          {picked ? (
            <p className="s-small">
              {marks.length} {marks.length === 1 ? "place" : "places"} where{" "}
              {picked.name.toLowerCase()} {marks.length === 1 ? "stands" : "stand"} as the world
              wakes. <Link to={`/bestiary/${picked.id}`}>Read its entry</Link>
            </p>
          ) : null}
          <h2 className="s-h3">Places</h2>
          <ul className="s-places">
            {places.map((place) => (
              <li key={`${place.name}-${place.x}`} data-kind={place.kind}>
                {place.name}
              </li>
            ))}
          </ul>
        </aside>
      </section>
    </SiteFrame>
  );
}
