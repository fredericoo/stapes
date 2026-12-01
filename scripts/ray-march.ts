/**
 * Every height a ray is tested at, from `topPx` down while `keep` holds, built
 * by the same repeated subtraction the casters always used, so each height is
 * the same float the one-step-at-a-time march would have produced.
 */
export function marchHeights(topPx: number, stepPx: number, keep: (z: number) => boolean) {
  const heights: number[] = [];
  for (let z = topPx; keep(z); z -= stepPx) heights.push(z);
  return Float64Array.from(heights);
}

/** The first answer along a ray of `count` steps, nearest the viewer first. */
export function firstOnRay<H>(count: number, test: (step: number) => H | null): H | null {
  for (let step = 0; step < count; step++) {
    const hit = test(step);
    if (hit !== null) return hit;
  }
  return null;
}

/** The first step whose height passes `below`; heights fall step by step, so a binary search finds it. */
function firstStep(heights: Float64Array, below: (z: number) => boolean): number {
  let lo = 0;
  let hi = heights.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (below(heights[mid]!)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** The steps `[first, end)` whose height lies from `low` to `high`, both included. */
export function stepsWithin(heights: Float64Array, low: number, high: number): [number, number] {
  const first = firstStep(heights, (z) => z <= high);
  const end = firstStep(heights, (z) => z < low);
  return [first, Math.max(first, end)];
}
