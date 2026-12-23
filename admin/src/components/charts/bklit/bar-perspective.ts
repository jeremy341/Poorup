// Bar-depth perspective trim. Uses the SHARED geometry (`bar-depth-geometry.ts`)
// so a `<Bar perspective>` front face lines up exactly with `<BarDepthBack>`'s
// lid — the formula lives in one place for both. Split out of `bar.tsx`.
import type { ScaleBand } from "d3-scale";
import { barDepthAndRise, barDepthMaxDepth } from "./bar-depth-geometry";

export interface BarPerspectiveInput {
  barScale: ScaleBand<string>;
  bandWidth: number;
  barXAccessor: (d: Record<string, unknown>) => string;
  innerWidth: number;
  datum: Record<string, unknown>;
  topY: number;
  baselineY: number;
}

/** perspectiveRise for a positive bar whose visual top sits at `topY`.
 * Returns 0 for a dead-center bar or a dense chart (degenerate depth). */
export function barDepthPerspectiveRise({
  barScale,
  bandWidth,
  barXAccessor,
  innerWidth,
  datum,
  topY,
  baselineY,
}: BarPerspectiveInput): number {
  const centerX = innerWidth / 2;
  if (centerX <= 0) {
    return 0;
  }
  const step =
    (barScale as unknown as { step?: () => number }).step?.() ?? bandWidth;
  const maxDepth = barDepthMaxDepth(step, bandWidth);
  const bandX = barScale(barXAccessor(datum)) ?? 0;
  const cx = bandX + bandWidth / 2;
  const absOffset = Math.min(1, Math.abs((cx - centerX) / centerX));
  const naturalHeight = Math.abs(baselineY - topY);
  return barDepthAndRise(absOffset, naturalHeight, maxDepth).perspectiveRise;
}
