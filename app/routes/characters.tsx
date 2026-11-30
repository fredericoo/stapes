import { IconTrash } from "@tabler/icons-react";
import { useState } from "react";
import { Link, redirect, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { Door, DoorButton, DoorError, DoorNote, DoorTitle, SYSTEM_MONO } from "../components/door";
import { MAX_CHARACTERS_PER_ACCOUNT } from "../lib/characterName";
import { deleteCharacter, fetchMe, signOut } from "../lib/auth";
import { forgetCharacter, rememberCharacter, rememberedCharacterId } from "../lib/playing";
import type { Character } from "../../server/characters";

export async function clientLoader() {
  const me = await fetchMe();
  if (!me.user) throw redirect("/sign-in");
  return {
    username: me.user.username,
    characters: me.characters,
    maintenance: me.maintenance,
    admin: me.user.role === "ADMIN",
    guest: me.user.guest,
  };
}

export default function CharactersPage() {
  const { username, characters, maintenance, admin, guest } = useLoaderData<typeof clientLoader>();
  const closed = maintenance !== null && !admin;
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const [entering, setEntering] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enter = (character: Character) => {
    setEntering(character.id);
    rememberCharacter(character);
    void navigate("/online");
  };

  const remove = async (character: Character) => {
    setDeleting(character.id);
    setError(null);
    const deleted = await deleteCharacter(character.id);
    setDeleting(null);
    setConfirming(null);
    if (!deleted.ok) {
      setError(deleted.error);
      return;
    }
    if (rememberedCharacterId() === character.id) forgetCharacter();
    await revalidator.revalidate();
  };

  const leave = async () => {
    setLeaving(true);
    setError(null);
    const signedOut = await signOut();
    if (!signedOut.ok) {
      setLeaving(false);
      setError(signedOut.error);
      return;
    }
    forgetCharacter();
    void navigate("/");
  };

  const full = characters.length >= MAX_CHARACTERS_PER_ACCOUNT;

  return (
    <Door>
      <DoorTitle>{guest ? "Playing as a guest" : `Signed in as ${username}`}</DoorTitle>

      {maintenance ? (
        <DoorNote>
          {maintenance.message ?? "The world is closed for maintenance."}
          {admin ? " Only administrators can enter." : ""}
        </DoorNote>
      ) : null}

      {characters.length > 0 ? (
        <ul className="flex w-full max-w-xs flex-col gap-2">
          {characters.map((character) => (
            <CharacterRow
              key={character.id}
              character={character}
              entering={entering === character.id}
              confirming={confirming === character.id}
              deleting={deleting === character.id}
              canEnter={entering === null && deleting === null && !closed}
              canDelete={!guest && entering === null && deleting === null}
              onEnter={() => enter(character)}
              onAskDelete={() => setConfirming(character.id)}
              onCancelDelete={() => setConfirming(null)}
              onDelete={() => void remove(character)}
            />
          ))}
        </ul>
      ) : (
        <DoorNote>This account has no characters yet. One is all it takes to get in.</DoorNote>
      )}

      {guest ? (
        <DoorNote>
          A guest has one character and cannot sign back in. To keep it, save it to an account from
          the menu while you play.
        </DoorNote>
      ) : full ? (
        <DoorNote>
          An account holds {MAX_CHARACTERS_PER_ACCOUNT} characters, and this one is full.
        </DoorNote>
      ) : (
        <DoorLink to="/characters/new" disabled={entering !== null}>
          New character
        </DoorLink>
      )}

      <div className="mt-3 flex flex-col items-center gap-3">
        {guest ? null : (
          <DoorLink to="/account/password" disabled={entering !== null}>
            Change password
          </DoorLink>
        )}
        <button
          type="button"
          className="text-xs uppercase tracking-widest text-paper/50 underline underline-offset-4 hover:text-paper disabled:opacity-50"
          style={{ fontFamily: SYSTEM_MONO }}
          disabled={entering !== null || leaving}
          onClick={() => void leave()}
        >
          {leaving ? "Signing out…" : "Sign out"}
        </button>
      </div>

      {error ? <DoorError>{error}</DoorError> : null}
    </Door>
  );
}

function CharacterRow({
  character,
  entering,
  confirming,
  deleting,
  canEnter,
  canDelete,
  onEnter,
  onAskDelete,
  onCancelDelete,
  onDelete,
}: {
  character: Character;
  entering: boolean;
  confirming: boolean;
  deleting: boolean;
  canEnter: boolean;
  canDelete: boolean;
  onEnter: () => void;
  onAskDelete: () => void;
  onCancelDelete: () => void;
  onDelete: () => void;
}) {
  if (confirming) {
    return (
      <li className="flex flex-col items-center gap-2 border-2 border-danger-on-ink/60 p-3">
        <p className="text-center text-xs leading-relaxed text-paper">
          Delete {character.name}? All their items and equipment will be removed with them. Depot
          items will remain in the depot for this account.
        </p>
        <div className="flex gap-2">
          <DoorButton disabled={deleting} onClick={onCancelDelete}>
            Keep
          </DoorButton>
          <DoorButton
            className="border-danger-on-ink! text-danger-on-ink! hover:bg-danger-on-ink! hover:text-ink!"
            disabled={deleting}
            onClick={onDelete}
          >
            {deleting ? "Deleting…" : "Delete"}
          </DoorButton>
        </div>
      </li>
    );
  }

  return (
    <li className="flex gap-2">
      <DoorButton className="flex-1" disabled={!canEnter} onClick={onEnter}>
        {entering ? "Entering…" : character.name}
      </DoorButton>
      {canDelete ? (
        <button
          type="button"
          aria-label={`Delete ${character.name}`}
          title={`Delete ${character.name}`}
          className="border-2 border-paper/40 px-3 text-paper/50 hover:border-danger-on-ink hover:text-danger-on-ink"
          onClick={onAskDelete}
        >
          <IconTrash size={16} stroke={2} aria-hidden />
        </button>
      ) : null}
    </li>
  );
}

function DoorLink({ to, disabled, children }: { to: string; disabled: boolean; children: string }) {
  return (
    <Link
      to={to}
      aria-disabled={disabled}
      onClick={(event) => {
        if (disabled) event.preventDefault();
      }}
      className={`text-xs uppercase tracking-widest underline underline-offset-4 ${
        disabled ? "text-paper/25" : "text-paper/50 hover:text-paper"
      }`}
      style={{ fontFamily: SYSTEM_MONO }}
    >
      {children}
    </Link>
  );
}
