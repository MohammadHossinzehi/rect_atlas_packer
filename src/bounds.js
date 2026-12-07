// Lower bounds on the number of bins. A heuristic can never beat these, so
// they tell you how far from optimal a packing could possibly be.

import { orientations } from './geometry.js';

/**
 * Max of two classic bounds for 2D bin packing:
 *   L_area  ceil(total item area / bin area)
 *   L_big   number of "big" items, i.e. items wider than W/2 AND taller than
 *           H/2 in every orientation they can take. Two such items would need
 *           overlapping x intervals and overlapping y intervals, so no two of
 *           them share a bin.
 */
export function lowerBoundBins(items, binW, binH, allowRotation = true) {
  if (items.length === 0) return 0;
  let area = 0;
  let big = 0;
  for (const it of items) {
    area += it.w * it.h;
    const opts = orientations(it.w, it.h, binW, binH, allowRotation);
    if (opts.length && opts.every((o) => 2 * o.w > binW && 2 * o.h > binH)) big++;
  }
  return Math.max(Math.ceil(area / (binW * binH)), big);
}
