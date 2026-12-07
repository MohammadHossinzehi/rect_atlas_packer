// MaxRects bin packing (Jylanki, "A Thousand Ways to Pack the Bin", 2010).
//
// The bin keeps a list of maximal free rectangles. Those rectangles may
// overlap each other, which is what makes MaxRects strong: every placement
// candidate is a corner of some maximal empty region. After a placement every
// free rectangle that intersects it is split into up to four maximal pieces,
// and any free rectangle fully contained in another one is pruned.

import { intersects, contains, overlap1D, orientations, better } from './geometry.js';

export const MAXRECTS_HEURISTICS = ['bssf', 'blsf', 'baf', 'bl', 'cp'];

export class MaxRectsBin {
  /**
   * @param {number} width
   * @param {number} height
   * @param {{heuristic?: string, allowRotation?: boolean}} [options]
   */
  constructor(width, height, { heuristic = 'bssf', allowRotation = true } = {}) {
    if (!MAXRECTS_HEURISTICS.includes(heuristic)) {
      throw new Error(`unknown maxrects heuristic "${heuristic}"`);
    }
    this.width = width;
    this.height = height;
    this.heuristic = heuristic;
    this.allowRotation = allowRotation;
    this.free = [{ x: 0, y: 0, w: width, h: height }];
    this.used = [];
  }

  /**
   * Scores every free rectangle for an item of size w x h and returns the best
   * placement or null. Scores are tuples where smaller is better.
   */
  findPosition(w, h) {
    let best = null;
    for (const o of orientations(w, h, this.width, this.height, this.allowRotation)) {
      for (const fr of this.free) {
        if (o.w > fr.w || o.h > fr.h) continue;
        const [s1, s2] = this.score(fr, fr.x, fr.y, o.w, o.h);
        if (best === null || better(s1, s2, best.s1, best.s2)) {
          best = { x: fr.x, y: fr.y, w: o.w, h: o.h, rotated: o.rotated, s1, s2 };
        }
      }
    }
    return best;
  }

  score(fr, x, y, w, h) {
    const leftH = fr.w - w;
    const leftV = fr.h - h;
    const shortSide = Math.min(leftH, leftV);
    const longSide = Math.max(leftH, leftV);
    switch (this.heuristic) {
      case 'bssf':
        return [shortSide, longSide];
      case 'blsf':
        return [longSide, shortSide];
      case 'baf':
        return [fr.w * fr.h - w * h, shortSide];
      case 'bl':
        return [y + h, x];
      case 'cp':
        // Contact point: maximise touching perimeter, so negate it.
        return [-this.contactScore(x, y, w, h), y + h];
      default:
        throw new Error('unreachable');
    }
  }

  /** Total edge length that a rect at (x, y, w, h) shares with walls and placed rects. */
  contactScore(x, y, w, h) {
    let score = 0;
    if (x === 0 || x + w === this.width) score += h;
    if (y === 0 || y + h === this.height) score += w;
    for (const u of this.used) {
      if (u.x === x + w || u.x + u.w === x) score += overlap1D(u.y, u.y + u.h, y, y + h);
      if (u.y === y + h || u.y + u.h === y) score += overlap1D(u.x, u.x + u.w, x, x + w);
    }
    return score;
  }

  /** Places an item and returns its placement, or null when it does not fit. */
  insert(w, h, data = undefined) {
    const pos = this.findPosition(w, h);
    if (!pos) return null;
    const node = { x: pos.x, y: pos.y, w: pos.w, h: pos.h, rotated: pos.rotated, data };
    this.place(node);
    return node;
  }

  /** Commits a placement: splits intersecting free rects and prunes redundant ones. */
  place(node) {
    const next = [];
    for (const fr of this.free) {
      if (!intersects(fr, node)) {
        next.push(fr);
        continue;
      }
      // Up to four maximal pieces of fr that avoid node.
      if (node.y > fr.y) next.push({ x: fr.x, y: fr.y, w: fr.w, h: node.y - fr.y });
      if (node.y + node.h < fr.y + fr.h) {
        next.push({ x: fr.x, y: node.y + node.h, w: fr.w, h: fr.y + fr.h - (node.y + node.h) });
      }
      if (node.x > fr.x) next.push({ x: fr.x, y: fr.y, w: node.x - fr.x, h: fr.h });
      if (node.x + node.w < fr.x + fr.w) {
        next.push({ x: node.x + node.w, y: fr.y, w: fr.x + fr.w - (node.x + node.w), h: fr.h });
      }
    }
    this.free = pruneContained(next);
    this.used.push(node);
  }

  /**
   * Offline "global best" insertion: at each step, place whichever remaining
   * item has the best score anywhere in the bin. Slower (quadratic in items)
   * but usually tighter than inserting in a fixed order.
   * Returns the items that did not fit.
   */
  insertGlobal(items) {
    const pending = items.slice();
    while (pending.length) {
      let bestIdx = -1;
      let best = null;
      for (let i = 0; i < pending.length; i++) {
        const p = this.findPosition(pending[i].w, pending[i].h);
        if (p && (best === null || better(p.s1, p.s2, best.s1, best.s2))) {
          best = p;
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;
      const item = pending.splice(bestIdx, 1)[0];
      this.place({ x: best.x, y: best.y, w: best.w, h: best.h, rotated: best.rotated, data: item });
    }
    return pending;
  }

  occupancy() {
    let a = 0;
    for (const u of this.used) a += u.w * u.h;
    return a / (this.width * this.height);
  }
}

/** Removes every rectangle that is contained in another one (keeps one copy of duplicates). */
export function pruneContained(rects) {
  const keep = new Array(rects.length).fill(true);
  for (let i = 0; i < rects.length; i++) {
    if (!keep[i]) continue;
    for (let j = i + 1; j < rects.length; j++) {
      if (!keep[j]) continue;
      if (contains(rects[j], rects[i])) {
        keep[i] = false;
        break;
      }
      if (contains(rects[i], rects[j])) keep[j] = false;
    }
  }
  return rects.filter((_, i) => keep[i]);
}
