import { useEffect, useState } from "react";
import { atlas } from "virtual:atlas";
import type { LedgerEntry } from "../../../server/realm";
import { describeBlame } from "../../game/blame";
import type { MapMark } from "./IslandMap";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function ago(at: number, now: number): string {
  const elapsed = Math.max(0, now - at);
  if (elapsed < MINUTE) return "just now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  const days = Math.floor(elapsed / DAY);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** Regions are wide, so a death is placed by the nearest town or landmark first and by a region only when nothing closer is named. */
const NEAR_CELLS = 60;

export function nearestPlace(entry: LedgerEntry): string | null {
  if (!entry.where) return null;
  const { x, y } = entry.where;
  let best: { name: string; distance: number } | null = null;
  for (const place of atlas.places) {
    if (place.kind === "water") continue;
    const distance =
      Math.hypot(place.x - x, place.y - y) + (place.kind === "region" ? NEAR_CELLS : 0);
    if (!best || distance < best.distance) best = { name: place.name, distance };
  }
  return best && best.distance < NEAR_CELLS * 2 ? best.name : null;
}

/** What the remains say killed somebody, in a few words: the creature when there was one, the way they died otherwise. */
export function killerOf(entry: LedgerEntry): string {
  if (!entry.cause) return "Unknown";
  return entry.cause.by ?? entry.cause.source;
}

/** As the remains read in the game: "Fangs by Wolf". */
export function causeLine(entry: LedgerEntry): string {
  return entry.cause ? describeBlame(entry.cause) : "Unknown";
}

export function tally(entries: readonly LedgerEntry[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(killerOf(entry), (counts.get(killerOf(entry)) ?? 0) + 1);
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

const TICK_MS = 30_000;

export function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export function crossesOf(entries: readonly LedgerEntry[]): MapMark[] {
  return entries.flatMap((entry) =>
    entry.where
      ? [{ x: entry.where.x, y: entry.where.y, kind: "cross" as const, title: entry.name }]
      : [],
  );
}
