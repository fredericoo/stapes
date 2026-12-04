import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { CharacterLookField, randomAppearance } from "../components/CharacterLookField";
import { CharacterNameField } from "../components/CharacterNameField";
import { DoorError, DoorNote } from "../components/door";
import spawnPoster from "../components/site/media/spawn.jpg";
import spawnMp4 from "../components/site/media/spawn.mp4";
import spawnWebm from "../components/site/media/spawn.webm";
import { pageMeta, SITE_LINKS, SiteFrame } from "../components/site/SiteFrame";
import { characterNameProblem } from "../lib/characterName";
import { fetchMe, startGuest } from "../lib/auth";
import type { HumanAppearance } from "../lib/humanSprite";
import { rememberCharacter } from "../lib/playing";
import { randomCharacterName } from "../lib/randomCharacterName";
import type { Route } from "./+types/home";

export function meta(): Route.MetaDescriptors {
  return pageMeta({
    title: null,
    description:
      "A hardcore retro MMORPG that runs in your browser. Your ship washes ashore. You wake up.",
    path: "/",
  });
}

export const links: Route.LinksFunction = () => [...SITE_LINKS];

/**
 * The page is prerendered, so the suggested name and look are picked once it
 * is in a tab: picked while prerendering, every visitor would be offered the
 * same one, and the tab's own pick would not match the markup it hydrates.
 */
export default function HomePage() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [suggested, setSuggested] = useState(true);
  const [appearance, setAppearance] = useState<HumanAppearance | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setName(randomCharacterName());
    setAppearance(randomAppearance());
    void fetchMe().then((me) => setSignedIn(me.user !== null));
  }, []);

  const onName = useCallback((next: string, typed: boolean) => {
    setName(next);
    setSuggested(!typed);
  }, []);

  const problem = name ? characterNameProblem(name) : null;

  const create = async () => {
    if (!appearance) return;
    setBusy(true);
    setError(null);
    const started = await startGuest(name, appearance);
    setBusy(false);
    if (!started.ok) {
      setError(started.error);
      return;
    }
    rememberCharacter(started.value);
    void navigate("/online");
  };

  return (
    <SiteFrame>
      <section className="s-start">
        <video
          className="s-start-bg"
          autoPlay
          muted
          loop
          playsInline
          poster={spawnPoster}
          aria-hidden
          tabIndex={-1}
        >
          <source src={spawnWebm} type="video/webm" />
          <source src={spawnMp4} type="video/mp4" />
        </video>
        <h1 className="s-start-line">
          <span>Your ship washes ashore.</span> <span>You wake up.</span>
        </h1>
        {signedIn ? (
          <div className="s-start-actions">
            <Link to="/characters" className="s-btn s-btn--play">
              Play
            </Link>
          </div>
        ) : (
          <form
            className="s-start-form"
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <CharacterNameField
              value={name}
              suggested={suggested}
              disabled={busy}
              onChange={onName}
            />
            {appearance ? (
              <CharacterLookField value={appearance} disabled={busy} onChange={setAppearance} />
            ) : (
              <div className="s-start-look" aria-hidden />
            )}
            {problem ? <DoorNote>{problem}</DoorNote> : null}
            {error ? <DoorError>{error}</DoorError> : null}
            <div className="s-start-actions">
              <button
                type="submit"
                className="s-btn s-btn--play"
                disabled={busy || !name || problem !== null || !appearance}
              >
                {busy ? "Just a moment…" : "Create"}
              </button>
              <Link to="/sign-in" className="s-btn s-btn--ghost">
                I have an account
              </Link>
            </div>
          </form>
        )}
      </section>
    </SiteFrame>
  );
}
