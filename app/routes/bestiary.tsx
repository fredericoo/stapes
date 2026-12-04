import { useState } from "react";
import { Link, useLoaderData } from "react-router";
import { atlas } from "virtual:atlas";
import { firstSentence } from "../components/site/bestiary";
import { Diorama } from "../components/site/Diorama";
import { Loading, pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { loadWorld } from "../components/site/world";
import { ELEMENTS, type Element } from "../lib/element";
import type { Route } from "./+types/bestiary";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "Bestiary",
    description:
      "Every creature on Rune Isle: where it lives, how hard it hits, what it carries, and what the islanders say about it.",
    path: "/bestiary",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

export async function clientLoader() {
  return await loadWorld();
}

export function shouldRevalidate() {
  return false;
}

export function HydrateFallback() {
  return <Loading what="the bestiary" />;
}

export default function BestiaryPage() {
  const { creatures, tilesById, tilesets } = useLoaderData<typeof clientLoader>();
  const [text, setText] = useState("");
  const [element, setElement] = useState<Element | null>(null);

  const terms = text.toLowerCase().split(/\s+/).filter(Boolean);
  const visible = creatures.filter((creature) => {
    if (element && !creature.elements.includes(element)) return false;
    const haystack = `${creature.name} ${creature.lore}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });

  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <h1 className="s-title s-title--big">Bestiary</h1>
          <p className="s-lede">
            Everything on the island that bites, stings, burns or merely watches you go by, from the
            mildest to the worst. Ordered by rating, the same scale a character climbs.
          </p>
          <div className="s-filters" role="search">
            <input
              type="search"
              className="s-search"
              placeholder="Search by name or by what it does"
              aria-label="Search the bestiary"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </div>
          <div className="s-filters" role="group" aria-label="Element">
            {ELEMENTS.map((option) => (
              <button
                key={option}
                type="button"
                className={`s-chip s-chip--${option}`}
                aria-pressed={element === option}
                onClick={() => setElement(element === option ? null : option)}
              >
                {option.charAt(0).toUpperCase() + option.slice(1)}
              </button>
            ))}
            <span role="status" className="s-mute s-small s-filters-count">
              {visible.length === creatures.length
                ? `${creatures.length} creatures`
                : `${visible.length} of ${creatures.length}`}
            </span>
          </div>
          {visible.length === 0 ? (
            <div className="s-panel s-empty">
              <p>Nothing on the island answers to all of that.</p>
              <button
                type="button"
                className="s-btn s-btn--compact"
                onClick={() => {
                  setText("");
                  setElement(null);
                }}
              >
                Clear the filters
              </button>
            </div>
          ) : (
            <ul className="s-beasts">
              {visible.map((creature) => {
                const ground = atlas.grounds[creature.id];
                return (
                  <li key={creature.id}>
                    <Link to={`/bestiary/${creature.id}`} className="s-beast" prefetch="intent">
                      <Diorama
                        tile={creature.tile}
                        ground={ground ? (tilesById.get(ground) ?? null) : null}
                        tilesets={tilesets}
                        size={96}
                        cells={2}
                      />
                      <span>
                        <span className="s-beast-top">
                          <span className="s-beast-name">{creature.name}</span>
                          <span className="s-rating" aria-label={`Rating ${creature.rating}`}>
                            {creature.rating}
                          </span>
                        </span>
                        {creature.elements.map((name) => (
                          <span key={name} className={`s-tag s-tag--${name}`}>
                            {name}
                          </span>
                        ))}
                        <span className="s-beast-line">{firstSentence(creature.lore)}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </SiteFrame>
  );
}
