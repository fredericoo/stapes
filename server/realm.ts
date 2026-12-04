import type { Coord } from "../app/lib/types";
import type { DeathRecord } from "./deaths";

export const REALM_LEADERS = 3;

export type Contender = {
  characterId: string;
  name: string;
  rating: number;
  createdAt: number;
};

export type Leader = { name: string; rating: number };

/** A character's death as the public ledger shows it: no ids, and the cause only as the remains read it. */
export type LedgerEntry = {
  at: number;
  name: string;
  where: Coord | null;
  cause: { source: string; by?: string } | null;
};

export type RealmState = { leaders: Leader[]; ledger: LedgerEntry[] };

/** On a tie the older character ranks first, so two characters level on rating do not swap places between refreshes. */
export function leadersOf(contenders: readonly Contender[]): Leader[] {
  return [...contenders]
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        a.createdAt - b.createdAt ||
        (a.characterId < b.characterId ? -1 : 1),
    )
    .slice(0, REALM_LEADERS)
    .map(({ name, rating }) => ({ name, rating }));
}

export function ledgerOf(deaths: readonly DeathRecord[]): LedgerEntry[] {
  return deaths.flatMap(({ at, victim, where, cause }) =>
    victim.character && victim.name ? [{ at, name: victim.name, where, cause }] : [],
  );
}
