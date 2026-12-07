// Exact feasibility oracle for tiny instances.
//
// Decides whether a set of integer rectangles fits into one W x H bin by
// filling grid cells in row major order. At each step the first empty cell
// must either be the top left corner of some not yet placed item, or be
// wasted. Following any valid packing cell by cell shows the search is
// complete, and the waste budget (bin area minus item area) prunes hard.
//
// It is exponential, so it is only meant for tests and benchmarks on small
// grids, where it gives ground truth the heuristics can be compared against.

export function canPackExact(items, binW, binH, { allowRotation = true, maxNodes = 5e6 } = {}) {
  let itemArea = 0;
  for (const it of items) itemArea += it.w * it.h;
  if (itemArea > binW * binH) return { feasible: false, placements: null, nodes: 0 };

  // Group identical shapes so permutations of equal items are explored once.
  const groups = new Map();
  for (const it of items) {
    const key = allowRotation ? `${Math.min(it.w, it.h)}x${Math.max(it.w, it.h)}` : `${it.w}x${it.h}`;
    const g = groups.get(key) ?? { w: it.w, h: it.h, count: 0 };
    g.count++;
    groups.set(key, g);
  }
  const kinds = [...groups.values()].map((g) => {
    const shapes = [{ w: g.w, h: g.h, rotated: false }];
    if (allowRotation && g.w !== g.h) shapes.push({ w: g.h, h: g.w, rotated: true });
    return { shapes: shapes.filter((s) => s.w <= binW && s.h <= binH), count: g.count };
  });
  if (kinds.some((k) => k.shapes.length === 0)) return { feasible: false, placements: null, nodes: 0 };

  const grid = new Uint8Array(binW * binH);
  const placements = [];
  let nodes = 0;
  let remaining = items.length;

  const fits = (x, y, w, h) => {
    if (x + w > binW || y + h > binH) return false;
    for (let yy = y; yy < y + h; yy++) {
      const row = yy * binW;
      for (let xx = x; xx < x + w; xx++) if (grid[row + xx]) return false;
    }
    return true;
  };
  const fill = (x, y, w, h, v) => {
    for (let yy = y; yy < y + h; yy++) grid.fill(v, yy * binW + x, yy * binW + x + w);
  };

  const search = (start, waste) => {
    if (remaining === 0) return true;
    if (++nodes > maxNodes) throw new Error('exact search budget exceeded');
    let cell = start;
    while (cell < grid.length && grid[cell]) cell++;
    if (cell >= grid.length) return false;
    const x = cell % binW;
    const y = (cell - x) / binW;
    for (const kind of kinds) {
      if (kind.count === 0) continue;
      for (const s of kind.shapes) {
        if (!fits(x, y, s.w, s.h)) continue;
        fill(x, y, s.w, s.h, 1);
        kind.count--;
        remaining--;
        placements.push({ x, y, w: s.w, h: s.h, rotated: s.rotated });
        if (search(cell + 1, waste)) return true;
        placements.pop();
        remaining++;
        kind.count++;
        fill(x, y, s.w, s.h, 0);
      }
    }
    if (waste > 0) {
      grid[cell] = 2;
      if (search(cell + 1, waste - 1)) return true;
      grid[cell] = 0;
    }
    return false;
  };

  const feasible = search(0, binW * binH - itemArea);
  return { feasible, placements: feasible ? placements : null, nodes };
}

/** Smallest bin area W x H (with W, H <= limit) that holds the items exactly. */
export function minAreaExact(items, limit, options = {}) {
  let best = null;
  let area = 0;
  for (const it of items) area += it.w * it.h;
  for (let w = 1; w <= limit; w++) {
    for (let h = Math.max(1, Math.ceil(area / w)); h <= limit; h++) {
      if (best && w * h >= best.w * best.h) break;
      if (canPackExact(items, w, h, options).feasible) {
        best = { w, h };
        break;
      }
    }
  }
  return best;
}
