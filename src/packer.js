// High level packing API: sorting, padding, borders, multiple bins,
// automatic search over algorithms, and automatic atlas sizing.

import { MaxRectsBin, MAXRECTS_HEURISTICS } from './maxrects.js';
import { SkylineBin, SKYLINE_HEURISTICS } from './skyline.js';
import { GuillotineBin, GUILLOTINE_CHOICE, GUILLOTINE_SPLIT } from './guillotine.js';
import { ShelfBin, SHELF_HEURISTICS } from './shelf.js';
import { orientations } from './geometry.js';
import { lowerBoundBins } from './bounds.js';

export const ALGORITHMS = {
  maxrects: {
    heuristics: MAXRECTS_HEURISTICS,
    defaultHeuristic: 'bssf',
    make: (w, h, heuristic, allowRotation) => new MaxRectsBin(w, h, { heuristic, allowRotation }),
  },
  skyline: {
    heuristics: SKYLINE_HEURISTICS,
    defaultHeuristic: 'bl',
    make: (w, h, heuristic, allowRotation) => new SkylineBin(w, h, { heuristic, allowRotation }),
  },
  guillotine: {
    heuristics: GUILLOTINE_CHOICE.flatMap((c) => GUILLOTINE_SPLIT.map((s) => `${c}/${s}`)),
    defaultHeuristic: 'baf/slas',
    make: (w, h, heuristic, allowRotation) => {
      const [choice, split] = heuristic.split('/');
      return new GuillotineBin(w, h, { choice, split, allowRotation });
    },
  },
  shelf: {
    heuristics: SHELF_HEURISTICS,
    defaultHeuristic: 'bhf',
    make: (w, h, heuristic, allowRotation) => new ShelfBin(w, h, { heuristic, allowRotation }),
  },
};

// Every sort is descending; ties fall back to the other side and then to the
// original index so results are deterministic.
export const SORTS = {
  none: null,
  area: (a) => [a.w * a.h, Math.max(a.w, a.h)],
  perimeter: (a) => [a.w + a.h, a.w * a.h],
  maxside: (a) => [Math.max(a.w, a.h), Math.min(a.w, a.h)],
  height: (a) => [a.h, a.w],
  width: (a) => [a.w, a.h],
};

export function sortItems(items, sort) {
  const key = SORTS[sort];
  if (key === undefined) throw new Error(`unknown sort "${sort}"`);
  const indexed = items.map((it, i) => ({ it, i, k: key ? key(it) : null }));
  if (key) {
    indexed.sort((p, q) => q.k[0] - p.k[0] || q.k[1] - p.k[1] || p.i - q.i);
  }
  return indexed.map((p) => p.it);
}

/** Validates and copies user items into {id, w, h}. */
export function normalizeItems(items) {
  return items.map((it, i) => {
    const w = it.w ?? it.width;
    const h = it.h ?? it.height;
    if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
      throw new Error(`item ${it.id ?? i} needs positive integer w and h`);
    }
    return { id: it.id ?? String(i), w, h };
  });
}

/**
 * Packs items into as many width x height bins as needed.
 *
 * Options
 *   algorithm      maxrects | skyline | guillotine | shelf
 *   heuristic      algorithm specific, see ALGORITHMS[a].heuristics
 *   sort           area | perimeter | maxside | height | width | none
 *   global         maxrects only: pick the globally best item at every step
 *   allowRotation  allow 90 degree rotation (default true)
 *   padding        empty pixels between neighbouring items
 *   border         empty pixels between items and the bin edge
 *   maxBins        stop opening bins after this many
 */
export function pack(items, options = {}) {
  const {
    width,
    height,
    algorithm = 'maxrects',
    sort = 'area',
    global = false,
    allowRotation = true,
    padding = 0,
    border = 0,
    maxBins = Infinity,
  } = options;
  const algo = ALGORITHMS[algorithm];
  if (!algo) throw new Error(`unknown algorithm "${algorithm}"`);
  const heuristic = options.heuristic ?? algo.defaultHeuristic;
  if (!algo.heuristics.includes(heuristic)) {
    throw new Error(`unknown heuristic "${heuristic}" for ${algorithm}`);
  }
  if (global && algorithm !== 'maxrects') throw new Error('global insertion is only defined for maxrects');

  // Padding trick: inflate every item by `padding` on its right and bottom and
  // the usable area by the same amount, so the last column or row does not
  // pay for padding it does not need.
  const innerW = width - 2 * border + padding;
  const innerH = height - 2 * border + padding;
  const normalized = normalizeItems(items);
  const unplaced = [];
  const work = [];
  for (const it of sortItems(normalized, sort)) {
    const pw = it.w + padding;
    const ph = it.h + padding;
    if (innerW <= 0 || innerH <= 0 || orientations(pw, ph, innerW, innerH, allowRotation).length === 0) {
      unplaced.push({ id: it.id, w: it.w, h: it.h, reason: 'larger than the bin' });
    } else {
      work.push({ item: it, w: pw, h: ph });
    }
  }

  const bins = [];
  if (global) {
    let remaining = work;
    while (remaining.length && bins.length < maxBins) {
      const bin = algo.make(innerW, innerH, heuristic, allowRotation);
      remaining = bin.insertGlobal(remaining);
      bins.push(bin);
    }
    for (const r of remaining) unplaced.push({ id: r.item.id, w: r.item.w, h: r.item.h, reason: 'bin limit reached' });
  } else {
    for (const entry of work) {
      let placed = false;
      for (const bin of bins) {
        if (bin.insert(entry.w, entry.h, entry)) {
          placed = true;
          break;
        }
      }
      if (placed) continue;
      if (bins.length >= maxBins) {
        unplaced.push({ id: entry.item.id, w: entry.item.w, h: entry.item.h, reason: 'bin limit reached' });
        continue;
      }
      const bin = algo.make(innerW, innerH, heuristic, allowRotation);
      bin.insert(entry.w, entry.h, entry);
      bins.push(bin);
    }
  }

  const outBins = bins.map((bin) => {
    const rects = bin.used.map((u) => {
      const it = u.data.item;
      return {
        id: it.id,
        x: u.x + border,
        y: u.y + border,
        w: u.rotated ? it.h : it.w,
        h: u.rotated ? it.w : it.h,
        rotated: u.rotated,
      };
    });
    const area = rects.reduce((s, r) => s + r.w * r.h, 0);
    return { width, height, rects, occupancy: area / (width * height) };
  });

  const itemArea = outBins.reduce((s, b) => s + b.rects.reduce((t, r) => t + r.w * r.h, 0), 0);
  return {
    bins: outBins,
    unplaced,
    config: { algorithm, heuristic, sort, global, allowRotation, padding, border, width, height },
    stats: {
      bins: outBins.length,
      placed: normalized.length - unplaced.length,
      unplaced: unplaced.length,
      occupancy: outBins.length ? itemArea / (outBins.length * width * height) : 0,
      lowerBound: lowerBoundBins(
        work.map((e) => ({ w: e.w, h: e.h })),
        innerW,
        innerH,
        allowRotation,
      ),
    },
  };
}

/** Orders results: fewer unplaced, fewer bins, then an emptier last bin. */
export function compareResults(a, b) {
  return (
    a.stats.unplaced - b.stats.unplaced ||
    a.stats.bins - b.stats.bins ||
    lastOccupancy(a) - lastOccupancy(b)
  );
}

function lastOccupancy(r) {
  return r.bins.length ? r.bins[r.bins.length - 1].occupancy : 0;
}

/** Every (algorithm, heuristic, sort, global) combination worth trying. */
export function candidateConfigs({ algorithms = Object.keys(ALGORITHMS), sorts } = {}) {
  const useSorts = sorts ?? ['area', 'perimeter', 'maxside', 'height', 'width'];
  const out = [];
  for (const algorithm of algorithms) {
    for (const heuristic of ALGORITHMS[algorithm].heuristics) {
      for (const sort of useSorts) out.push({ algorithm, heuristic, sort, global: false });
      if (algorithm === 'maxrects') out.push({ algorithm, heuristic, sort: 'area', global: true });
    }
  }
  return out;
}

/** Runs every candidate configuration and returns the best result. */
export function packBest(items, options = {}) {
  const configs = options.configs ?? candidateConfigs(options);
  let best = null;
  for (const cfg of configs) {
    const r = pack(items, { ...options, ...cfg });
    if (best === null || compareResults(r, best) < 0) best = r;
    // Nothing can use fewer bins than the lower bound, so stop once we hit it.
    if (best.stats.unplaced === 0 && best.stats.bins === best.stats.lowerBound) break;
  }
  return best;
}

const QUICK_CONFIGS = [
  ...MAXRECTS_HEURISTICS.flatMap((heuristic) => [
    { algorithm: 'maxrects', heuristic, sort: 'area', global: false },
    { algorithm: 'maxrects', heuristic, sort: 'maxside', global: false },
    { algorithm: 'maxrects', heuristic, sort: 'perimeter', global: false },
    { algorithm: 'maxrects', heuristic, sort: 'area', global: true },
  ]),
  { algorithm: 'skyline', heuristic: 'mw', sort: 'height', global: false },
  { algorithm: 'guillotine', heuristic: 'baf/slas', sort: 'area', global: false },
];

/** True when some heuristic fits every item into one width x height bin. */
export function fitsInOne(items, width, height, options = {}) {
  const r = packBest(items, { ...options, width, height, maxBins: 1, configs: options.configs ?? QUICK_CONFIGS });
  return r.stats.unplaced === 0 ? r : null;
}

/**
 * Finds a small single bin that holds every item.
 *
 * Options: maxWidth, maxHeight, pot (power of two sides), square, padding,
 * border, allowRotation, configs. Returns the packing result of the smallest
 * area bin found (ties prefer the squarer bin), or null if nothing fits.
 */
export function autoSize(items, options = {}) {
  const { maxWidth = 4096, maxHeight = 4096, pot = false, square = false, padding = 0, border = 0, allowRotation = true } =
    options;
  const norm = normalizeItems(items);
  if (norm.length === 0) return null;
  const extra = 2 * border - padding;
  const minSide = (it) => Math.min(it.w, it.h);
  let area = 0;
  let minW = 1;
  let minH = 1;
  for (const it of norm) {
    area += (it.w + padding) * (it.h + padding);
    minW = Math.max(minW, (allowRotation ? minSide(it) : it.w) + padding + extra);
    minH = Math.max(minH, (allowRotation ? minSide(it) : it.h) + padding + extra);
  }

  const sizes = (lo, hi) => {
    if (pot) {
      const out = [];
      for (let s = 1; s <= hi; s *= 2) if (s >= lo) out.push(s);
      return out;
    }
    const out = [];
    for (let s = lo; s <= hi; s++) out.push(s);
    return out;
  };
  const tryFit = (w, h) => fitsInOne(norm, w, h, { ...options, padding, border, allowRotation });

  /** Smallest value in the sorted list for which fits(value) holds, assuming monotonicity. */
  const smallest = (list, fits) => {
    let lo = 0;
    let hi = list.length - 1;
    if (hi < 0 || !fits(list[hi])) return null;
    let found = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const r = fits(list[mid]);
      if (r) {
        found = { size: list[mid], result: r };
        hi = mid - 1;
      } else {
        lo = mid + 1;
      }
    }
    return found;
  };

  let best = null;
  const consider = (r) => {
    if (!r) return;
    const a = r.config.width * r.config.height;
    const ba = best ? best.config.width * best.config.height : Infinity;
    const skew = (x) => Math.abs(x.config.width - x.config.height);
    if (a < ba || (a === ba && skew(r) < skew(best))) best = r;
  };

  if (square) {
    const lo = Math.max(minW, minH, Math.ceil(Math.sqrt(area)) + extra);
    const found = smallest(sizes(lo, Math.min(maxWidth, maxHeight)), (s) => tryFit(s, s));
    return found ? found.result : null;
  }

  // Width candidates: every power of two, or a geometric ladder plus a band
  // around the square root of the total area, which is where good atlases live.
  let widths = sizes(minW, maxWidth);
  if (!pot && widths.length > 48) {
    const pick = new Set();
    const root = Math.ceil(Math.sqrt(area)) + extra;
    for (let k = 0; k < 24; k++) {
      pick.add(Math.round(minW * Math.pow(maxWidth / minW, k / 23)));
    }
    for (let d = -8; d <= 8; d++) pick.add(Math.round(root * (1 + d / 32)));
    widths = [...pick].filter((w) => w >= minW && w <= maxWidth).sort((a, b) => a - b);
  }
  for (const w of widths) {
    const innerW = w - extra;
    if (innerW <= 0) continue;
    const hLo = Math.max(minH, Math.ceil(area / innerW) + extra);
    // Only heights that would beat the current best are worth testing.
    const hHi = best ? Math.min(maxHeight, Math.floor((best.config.width * best.config.height) / w)) : maxHeight;
    if (hLo > hHi) continue;
    const found = smallest(sizes(hLo, hHi), (h) => tryFit(w, h));
    if (found) consider(found.result);
  }
  return best;
}
