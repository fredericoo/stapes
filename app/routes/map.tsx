import { useMemo } from "react";
import { useSearchParams } from "react-router";
import { atlas } from "virtual:atlas";
import { IslandMap, type MapMark } from "../components/site/IslandMap";
import { pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import type { Route } from "./+types/map";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "Map",
    description: "The surface of Rune Isle with every town, landmark, region and water named.",
    path: "/map",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

/** `?show=<creature>` marks its spawn spots; the creature pages link here with it. */
export default function MapPage() {
  const [params] = useSearchParams();
  const shown = params.get("show");
  const marks = useMemo<MapMark[]>(
    () => (shown ? (atlas.creatures[shown] ?? []).map(([x, y]) => ({ x, y, kind: "dot" })) : []),
    [shown],
  );

  return (
    <SiteFrame bleed>
      <section className="s-mapview">
        <h1 className="sr-only">Map</h1>
        <IslandMap
          interactive
          marks={marks}
          maxScale={3}
          className="s-mapview-map"
          label="Map of the Rune Isle surface with place names. Drag to pan, scroll or pinch to zoom."
        />
      </section>
    </SiteFrame>
  );
}
