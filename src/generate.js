// Seeded instance generators used by the tests, the benchmark and the demo.

/** mulberry32: tiny, fast, good enough for reproducible test data. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

/** Uniform random rectangles with sides in [min, max]. */
export function randomItems(n, { min = 8, max = 64, seed = 1 } = {}) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) => ({ id: `r${i}`, w: int(r, min, max), h: int(r, min, max) }));
}

/** Sprite like mix: many small icons, some medium frames, a few large panels. */
export function spriteItems(n, { seed = 1 } = {}) {
  const r = rng(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = r();
    let w;
    let h;
    if (p < 0.6) {
      w = int(r, 12, 40);
      h = int(r, 12, 40);
    } else if (p < 0.9) {
      w = int(r, 40, 120);
      h = int(r, 30, 100);
    } else {
      w = int(r, 120, 260);
      h = int(r, 60, 200);
    }
    out.push({ id: `s${i}`, w, h });
  }
  return out;
}

/** Long thin strips, the case that punishes shelf packers. */
export function stripItems(n, { seed = 1 } = {}) {
  const r = rng(seed);
  return Array.from({ length: n }, (_, i) =>
    r() < 0.5 ? { id: `t${i}`, w: int(r, 60, 200), h: int(r, 4, 16) } : { id: `t${i}`, w: int(r, 4, 16), h: int(r, 60, 200) },
  );
}

/**
 * Cuts a W x H sheet into `pieces` rectangles with random guillotine cuts and
 * shuffles them. The pieces tile the sheet exactly, so the optimum is known:
 * one bin at 100 percent occupancy.
 */
export function guillotineTiling(W, H, pieces, { seed = 1, minSide = 2 } = {}) {
  const r = rng(seed);
  let rects = [{ w: W, h: H }];
  let guard = 0;
  while (rects.length < pieces && guard++ < pieces * 50) {
    const i = Math.floor(r() * rects.length);
    const p = rects[i];
    const vertical = p.w >= p.h ? r() < 0.75 : r() < 0.25;
    if (vertical && p.w >= 2 * minSide) {
      const c = int(r, minSide, p.w - minSide);
      rects.splice(i, 1, { w: c, h: p.h }, { w: p.w - c, h: p.h });
    } else if (!vertical && p.h >= 2 * minSide) {
      const c = int(r, minSide, p.h - minSide);
      rects.splice(i, 1, { w: p.w, h: c }, { w: p.w, h: p.h - c });
    }
  }
  for (let i = rects.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [rects[i], rects[j]] = [rects[j], rects[i]];
  }
  return rects.map((p, i) => ({ id: `g${i}`, w: p.w, h: p.h }));
}
