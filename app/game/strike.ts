import { MELEE_REACH } from "../lib/item";
import { withinReach, type ReachPoint } from "./distance";

export const STRIKE_REACH = MELEE_REACH;

export type StrikeState = {
  kind: StrikeKind;
  dx: number;
  dy: number;
  dElev: number;
  elapsedMs: number;
};

/**
 * A `knockback` is drawn the other way round from the other two: `dx`, `dy`
 * and `dElev` are how far the body has already been moved, and it is drawn
 * starting that far back and closing on the cell it is now in.
 */
export type StrikeKind = "swing" | "dodge" | "knockback";

export const STRIKE_KINDS: StrikeKind[] = ["swing", "dodge", "knockback"];

export function swingToward(from: ReachPoint, to: ReachPoint, ranged: boolean): StrikeState | null {
  if (ranged) return null;
  if (!withinReach(from, to, STRIKE_REACH)) return null;
  return leanBetween("swing", from, to);
}

export function dodgeAway(defender: ReachPoint, attacker: ReachPoint): StrikeState | null {
  return leanBetween("dodge", attacker, defender);
}

export function knockedBack(from: ReachPoint, to: ReachPoint): StrikeState | null {
  return leanBetween("knockback", from, to);
}

/**
 * Only a dodge with `elapsedMs` of zero, meaning it started this tick: leans
 * are aged before anything swings, so a dodge from an earlier tick has
 * already been drawn and has no claim on the next blow this body throws. A
 * knockback outranks a swing for as long as it lasts, because replacing it
 * draws the body in its new cell before it has been seen to travel there.
 */
export function outranksSwing(state: StrikeState | null): boolean {
  if (state === null) return false;
  if (state.kind === "knockback") return true;
  return state.kind === "dodge" && state.elapsedMs === 0;
}

function leanBetween(kind: StrikeKind, from: ReachPoint, to: ReachPoint): StrikeState | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dElev = to.elevAbs - from.elevAbs;
  if (dx === 0 && dy === 0 && dElev === 0) return null;

  return { kind, dx, dy, dElev, elapsedMs: 0 };
}
