import type { Reach } from "../lib/item";

export type ReachPoint = { x: number; y: number; elevAbs: number };

export function planDistanceSq(from: ReachPoint, to: ReachPoint): number {
  const dx = from.x - to.x;
  const dy = from.y - to.y;
  return dx * dx + dy * dy;
}

export function heightApart(from: ReachPoint, to: ReachPoint): number {
  return Math.abs(from.elevAbs - to.elevAbs);
}

export function withinReach(from: ReachPoint, to: ReachPoint, reach: Reach): boolean {
  if (heightApart(from, to) > reach.height) return false;
  const planSq = planDistanceSq(from, to);
  if (planSq > reach.cells * reach.cells) return false;
  const min = reach.min ?? 0;
  return planSq >= min * min;
}

/**
 * The cost of the cheapest walk between two cells on open ground, in straight
 * steps, a diagonal costing √2. No route is cheaper, so a search can use it as
 * its estimate.
 */
export function walkDistance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}
