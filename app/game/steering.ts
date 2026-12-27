import { OCTANTS, type Octant } from "../lib/types";
import type { Projection } from "../lib/projection";
import { DIR_DELTA, sidesOf } from "./movement";

/**
 * Eighths of a turn, clockwise, from a direction on the screen to the same
 * direction in the world. The isometric camera draws world north-west at the
 * top of the screen, which is -1.
 */
export function cameraTurn(projection: Projection): number {
  return projection === "isometric" ? -1 : 0;
}

export const CAMERA_TURN = cameraTurn("oblique");

export function onScreenToWorld(direction: Octant, turn: number = CAMERA_TURN): Octant {
  const at = OCTANTS.indexOf(direction) + turn;
  return OCTANTS[(at + OCTANTS.length) % OCTANTS.length]!;
}

function between(a: Octant, b: Octant): Octant | null {
  const dx = DIR_DELTA[a].dx + DIR_DELTA[b].dx;
  const dy = DIR_DELTA[a].dy + DIR_DELTA[b].dy;
  return OCTANTS.find((o) => DIR_DELTA[o].dx === dx && DIR_DELTA[o].dy === dy) ?? null;
}

/** The newest key with the newest one held across it: up and right are up-right. */
function heading(held: readonly Octant[]): Octant | null {
  const newest = held.at(-1);
  if (!newest) return null;
  if (sidesOf(newest)) return newest;
  for (let i = held.length - 2; i >= 0; i--) {
    const other = held[i]!;
    if (sidesOf(other)) continue;
    const both = between(newest, other);
    if (both) return both;
  }
  return newest;
}

/**
 * What is held on the screen, as the ways to try in the world, the best one
 * last. After the heading come the keys on their own, then the two sides of a
 * diagonal heading, so a body walking diagonally into a wall slides along it.
 */
export function steer(held: readonly Octant[], turn: number = CAMERA_TURN): Octant[] {
  const onScreen = heading(held);
  if (!onScreen) return [];
  const first = onScreenToWorld(onScreen, turn);
  const keys = held.map((way) => onScreenToWorld(way, turn)).reverse();
  return [...new Set([first, ...keys, ...(sidesOf(first) ?? [])])].reverse();
}
