import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLoaderData, useNavigate, useSearchParams } from "react-router";
import { Loading, pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { loadWorld } from "../components/site/world";
import { TilePreview } from "../components/TilePreview";
import { isTypingTarget } from "../game/heldDirections";
import { ELEMENTS } from "../lib/element";
import {
  type CatalogueEntry,
  type CatalogueQuery,
  EMPTY_QUERY,
  ITEM_CATEGORIES,
  ITEM_ORIGINS,
  type ItemCategory,
  type ItemElement,
  type ItemOrigin,
  matchesQuery,
} from "../lib/itemCatalogue";
import { MASTERY_LABELS } from "../lib/mastery";
import { itemPrice } from "../lib/price";
import { termLabel } from "../lib/terms";
import type { Route } from "./+types/items";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "Items",
    description:
      "Every weapon, armour, stone and potion on Rune Isle: what it does, what it asks of you and where to get it.",
    path: "/items",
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
  return <Loading what="the items" />;
}

const SEARCH_KEY = "/";

const ELEMENT_OPTIONS: { value: ItemElement; label: string }[] = [
  { value: "any", label: "Any element" },
  ...ELEMENTS.map((element) => ({
    value: element,
    label: element.charAt(0).toUpperCase() + element.slice(1),
  })),
];

const ORIGIN_LABELS: Record<Exclude<ItemOrigin, "any">, string> = {
  shop: "Shop",
  craft: "Craft",
  gather: "Gather",
  drop: "Drop",
};

type SortKey = "name" | "kind" | "needs" | "price";

function pick<T extends string>(raw: string | null, options: { value: T }[], fallback: T): T {
  return options.find((option) => option.value === raw)?.value ?? fallback;
}

function queryFrom(params: URLSearchParams): CatalogueQuery {
  return {
    text: params.get("q") ?? "",
    category: pick<ItemCategory>(params.get("type"), ITEM_CATEGORIES, "all"),
    element: pick<ItemElement>(params.get("element"), ELEMENT_OPTIONS, "any"),
    origin: pick<ItemOrigin>(params.get("from"), ITEM_ORIGINS, "any"),
  };
}

function paramsFrom(query: CatalogueQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.text) params.set("q", query.text);
  if (query.category !== EMPTY_QUERY.category) params.set("type", query.category);
  if (query.element !== EMPTY_QUERY.element) params.set("element", query.element);
  if (query.origin !== EMPTY_QUERY.origin) params.set("from", query.origin);
  return params;
}

function needsOf(entry: CatalogueEntry): number {
  return entry.card.requirements.reduce((most, row) => Math.max(most, row.required), 0);
}

function compare(key: SortKey): (a: CatalogueEntry, b: CatalogueEntry) => number {
  switch (key) {
    case "name":
      return (a, b) => a.card.name.localeCompare(b.card.name);
    case "kind":
      return (a, b) => (a.card.kind ?? "").localeCompare(b.card.kind ?? "");
    case "needs":
      return (a, b) => needsOf(a) - needsOf(b);
    case "price":
      return (a, b) => itemPrice(a.tile) - itemPrice(b.tile);
  }
}

export default function ItemsPage() {
  const { items, tilesets } = useLoaderData<typeof clientLoader>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [query, setQueryState] = useState(() => queryFrom(searchParams));
  const [sort, setSort] = useState<{ key: SortKey; up: boolean } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const setQuery = (next: Partial<CatalogueQuery>) =>
    setQueryState((current) => ({ ...current, ...next }));

  /** The catalogue used to be one long page of cards, each at `/items#<id>`; those links still land on the item. */
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id && items.some((entry) => entry.tile.id === id)) {
      void navigate(`/items/${id}`, { replace: true });
    }
  }, [items, navigate]);

  /** Written past the router so that typing does not queue a navigation per keystroke. */
  useEffect(() => {
    const search = paramsFrom(query).toString();
    history.replaceState(
      history.state,
      "",
      `${window.location.pathname}${search ? `?${search}` : ""}`,
    );
  }, [query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== SEARCH_KEY || event.repeat) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      event.preventDefault();
      searchRef.current?.focus();
      searchRef.current?.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visible = useMemo(() => {
    const matching = items.filter((entry) => matchesQuery(entry, query));
    if (!sort) return matching;
    const by = compare(sort.key);
    return matching.sort((a, b) => (sort.up ? by(a, b) : by(b, a)));
  }, [items, query, sort]);

  const header = (key: SortKey, label: string, numeric = false) => {
    const active = sort?.key === key;
    return (
      <th
        className={numeric ? "s-num" : undefined}
        aria-sort={active ? (sort.up ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          aria-pressed={active}
          onClick={() =>
            setSort(active && sort.up ? { key, up: false } : active ? null : { key, up: true })
          }
        >
          {label}
          {active ? (sort.up ? " ▲" : " ▼") : ""}
        </button>
      </th>
    );
  };

  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <h1 className="s-title s-title--big">Items</h1>
          <p className="s-lede">
            Every item in the world, what it asks of you, and where it comes from. The figures are
            for somebody who has just met its requirements.
          </p>
          <div className="s-filters" role="search">
            <input
              ref={searchRef}
              type="search"
              className="s-search"
              placeholder="Search items, shops and creatures (press /)"
              aria-label="Search items"
              autoComplete="off"
              value={query.text}
              onChange={(event) => setQuery({ text: event.target.value })}
              onKeyDown={(event) => {
                if (event.key !== "Escape") return;
                if (query.text) setQuery({ text: "" });
                else event.currentTarget.blur();
              }}
            />
            <select
              className="s-search s-select"
              value={query.element}
              aria-label="Element"
              onChange={(event) =>
                setQuery({ element: pick(event.target.value, ELEMENT_OPTIONS, "any") })
              }
            >
              {ELEMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <select
              className="s-search s-select"
              value={query.origin}
              aria-label="Comes from"
              onChange={(event) =>
                setQuery({ origin: pick(event.target.value, ITEM_ORIGINS, "any") })
              }
            >
              {ITEM_ORIGINS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.value === "any" ? "From anywhere" : option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="s-filters" role="group" aria-label="Type">
            {ITEM_CATEGORIES.map((option) => (
              <button
                key={option.value}
                type="button"
                className="s-chip"
                aria-pressed={query.category === option.value}
                onClick={() => setQuery({ category: option.value })}
              >
                {option.label}
              </button>
            ))}
            <span role="status" className="s-mute s-small s-filters-count">
              {visible.length === items.length
                ? `${items.length} items`
                : `${visible.length} of ${items.length}`}
            </span>
          </div>
          {visible.length === 0 ? (
            <div className="s-panel s-empty">
              <p>No item matches all of that.</p>
              <button
                type="button"
                className="s-btn s-btn--compact"
                onClick={() => {
                  setQuery(EMPTY_QUERY);
                  searchRef.current?.focus();
                }}
              >
                Clear search and filters
              </button>
            </div>
          ) : (
            <div className="s-table-wrap">
              <table className="s-table">
                <thead>
                  <tr>
                    {header("name", "Item")}
                    {header("kind", "Kind")}
                    <th>Does</th>
                    {header("needs", "Needs")}
                    {header("price", "Worth", true)}
                    <th>From</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((entry) => {
                    const stat = entry.card.stats[0];
                    const price = itemPrice(entry.tile);
                    return (
                      <tr key={entry.tile.id}>
                        <td>
                          <Link
                            to={`/items/${entry.tile.id}`}
                            className="s-namecell"
                            prefetch="intent"
                          >
                            <span className="s-sprite">
                              <TilePreview
                                tile={entry.tile}
                                tilesets={tilesets}
                                size={32}
                                direction="s"
                                still
                                chrome={false}
                                background={null}
                              />
                            </span>
                            <span>{entry.card.name}</span>
                          </Link>
                        </td>
                        <td className="s-mute">{entry.card.kind}</td>
                        <td>
                          {stat ? (
                            <>
                              <span className="s-mute">{termLabel(stat.term)} </span>
                              {stat.value}
                            </>
                          ) : (
                            (entry.card.effects[0]?.name ?? "")
                          )}
                        </td>
                        <td>
                          {entry.card.requirements
                            .map((row) => `${MASTERY_LABELS[row.mastery]} ${row.required}`)
                            .join(", ")}
                        </td>
                        <td className="s-num">{price > 0 ? price : "–"}</td>
                        <td className="s-mute">
                          {[...entry.origins]
                            .filter((origin) => origin !== "any")
                            .map((origin) => ORIGIN_LABELS[origin as Exclude<ItemOrigin, "any">])
                            .join(", ")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </SiteFrame>
  );
}
