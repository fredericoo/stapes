import { pageMeta, PlayButton, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { formatReleaseDate, RELEASES } from "../components/releaseNotes";
import type { Route } from "./+types/changelog";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: "What's new",
    description: "Everything that changed in Rune Isle, release by release.",
    path: "/changelog",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

export default function ChangelogPage() {
  return (
    <SiteFrame>
      <section className="s-band">
        <div className="s-wrap s-narrow">
          <h1 className="s-title s-title--big">What's new</h1>
          {RELEASES.length === 0 ? (
            <p className="s-mute">Nothing yet. The first release will be listed here.</p>
          ) : (
            RELEASES.map((release) => (
              <section
                key={release.version}
                className="s-release"
                aria-labelledby={`v${release.version}`}
              >
                <h2 id={`v${release.version}`} className="s-h3">
                  v{release.version}
                  {release.releasedOn ? (
                    <time dateTime={release.releasedOn} className="s-mute s-small">
                      {" "}
                      {formatReleaseDate(release.releasedOn)}
                    </time>
                  ) : null}
                </h2>
                {release.sections.map((section, sectionIndex) => (
                  <div key={sectionIndex}>
                    <h3 className="s-release-kind">{section.title}</h3>
                    <ul className="s-release-entries">
                      {section.entries.map((entry, entryIndex) => (
                        <li key={entryIndex}>{entry}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </section>
            ))
          )}
          <PlayButton />
        </div>
      </section>
    </SiteFrame>
  );
}
