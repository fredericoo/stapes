import { useMemo } from "react";
import { IslandMap } from "../components/site/IslandMap";
import { ago, causeLine, crossesOf, nearestPlace, tally, useNow } from "../components/site/ledger";
import { pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { useRealm } from "../components/site/world";
import type { Route } from "./+types/ledger";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "Ledger",
    description:
      "Every character who died on Rune Isle lately, where they fell and what killed them, as it happens.",
    path: "/ledger",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

export default function LedgerPage() {
  const realm = useRealm();
  const now = useNow();
  const ledger = realm?.ledger ?? null;
  const marks = useMemo(() => crossesOf(ledger ?? []), [ledger]);
  const killers = tally(ledger ?? []);
  const most = killers[0]?.count ?? 1;

  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <h1 className="s-title s-title--big">The ledger</h1>
          <p className="s-lede">
            Death on Rune Isle costs something. Your bag stays on your corpse where you fell, for
            anybody to open, and every mastery loses a tenth of its experience. These are the last
            fifty characters to pay it.
          </p>
          <div className="s-grid2">
            <div>
              {ledger === null ? (
                <p className="s-mute" role="status">
                  Reading the ledger…
                </p>
              ) : ledger.length === 0 ? (
                <p className="s-mute">Nobody has died yet. It will not last.</p>
              ) : (
                <ol className="s-deaths">
                  {ledger.map((entry) => {
                    const place = nearestPlace(entry);
                    return (
                      <li key={`${entry.at}-${entry.name}`}>
                        <span className="s-x" aria-hidden>
                          ✝
                        </span>
                        <span>
                          <strong>{entry.name}</strong>{" "}
                          <span className="s-mute">
                            {causeLine(entry)}
                            {place ? `, near ${place}` : ""}
                          </span>
                        </span>
                        <time dateTime={new Date(entry.at).toISOString()}>
                          {ago(entry.at, now)}
                        </time>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
            <div className="s-ledger-side">
              <IslandMap
                marks={marks}
                labels
                maxScale={2}
                className="s-map--ledger"
                label={`Map of the island with a red cross where each of the last ${marks.length} characters died.`}
              />
              {killers.length > 0 ? (
                <>
                  <h2 className="s-h3">What does the killing</h2>
                  <ul className="s-bars">
                    {killers.slice(0, 8).map((killer) => (
                      <li key={killer.name}>
                        <span>{killer.name}</span>
                        <span
                          className="s-bar"
                          style={{ width: `${(killer.count / most) * 100}%` }}
                          aria-hidden
                        />
                        <span className="s-num">{killer.count}</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
