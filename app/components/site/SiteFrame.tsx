import type { ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router";
import "./site.css";

/**
 * Link previews are fetched by crawlers that need an absolute image URL, and
 * the public pages are prerendered, so the origin is written down rather than
 * read. @see docs/deploy.md
 */
export const CANONICAL_ORIGIN = "https://runeisle.com";

/**
 * The share image is in `public/` under a name with a version in it, not
 * imported: a card keeps pointing at the URL it was scraped with, and a build's
 * hashed files stop being served a few deploys later. A new picture gets a new
 * name.
 */
const SHARE_IMAGE = {
  src: `${CANONICAL_ORIGIN}/share/landing-2.jpg`,
  width: 1200,
  height: 630,
  alt: "The Rune Isle wordmark over a village street in pixel art.",
};

export function pageMeta({
  title,
  description,
  path,
}: {
  title: string | null;
  description: string;
  path: string;
}) {
  const full = title ? `${title} · Rune Isle` : "Rune Isle";
  const url = `${CANONICAL_ORIGIN}${path}`;
  return [
    { title: full },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: "Rune Isle" },
    { property: "og:title", content: full },
    { property: "og:description", content: description },
    { property: "og:url", content: url },
    { property: "og:image", content: SHARE_IMAGE.src },
    { property: "og:image:width", content: String(SHARE_IMAGE.width) },
    { property: "og:image:height", content: String(SHARE_IMAGE.height) },
    { property: "og:image:alt", content: SHARE_IMAGE.alt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: full },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: SHARE_IMAGE.src },
  ];
}

/**
 * NF Pixels is `font-display: block`, so every heading is invisible until it
 * arrives. Preloading it keeps that gap short.
 */
export const SITE_LINKS = [
  {
    rel: "preload",
    href: "/fonts/nf-pixels-ascii.woff2",
    as: "font",
    type: "font/woff2",
    crossOrigin: "anonymous",
  },
] as const;

const SECTIONS = [
  { to: "/map", label: "Map" },
  { to: "/bestiary", label: "Bestiary" },
  { to: "/items", label: "Items" },
  { to: "/ledger", label: "Ledger" },
];

export function PlayButton({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={`s-btn s-btn--play ${compact ? "s-btn--compact" : ""}`}>
      Play now
    </Link>
  );
}

/** Every public page sits in this frame: the name, the four sections and the way in, then the footer. */
export function SiteFrame({ children, bleed = false }: { children: ReactNode; bleed?: boolean }) {
  const home = useLocation().pathname === "/";
  return (
    <div className="s-site">
      <header className="s-head">
        <Link to="/" className="s-head-home">
          Rune Isle
        </Link>
        <nav aria-label="Sections" className="s-head-nav">
          {SECTIONS.map((section) => (
            <NavLink key={section.to} to={section.to} className="s-head-link" prefetch="intent">
              {section.label}
            </NavLink>
          ))}
        </nav>
        <div className="s-head-play">
          {home ? null : (
            <>
              <Link to="/sign-in" className="s-head-link">
                Sign in
              </Link>
              <PlayButton compact />
            </>
          )}
        </div>
      </header>
      <main className={bleed ? "s-main s-main--bleed" : "s-main"}>{children}</main>
      <SiteFooter />
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap">
          <p className="s-mute" role="status">
            Loading {what}…
          </p>
        </div>
      </section>
    </SiteFrame>
  );
}

export function SiteFooter() {
  return (
    <footer className="s-foot">
      <p>
        <Link to="/changelog">What's new</Link> · Made by Freddie ·{" "}
        <a href="https://x.com/frederic_ooo" rel="me noreferrer" target="_blank">
          X
        </a>
      </p>
    </footer>
  );
}
