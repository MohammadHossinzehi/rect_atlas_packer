// Structural invariants of each bin implementation, checked after every insert.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MaxRectsBin,
  MAXRECTS_HEURISTICS,
  SkylineBin,
  SKYLINE_HEURISTICS,
  GuillotineBin,
  GUILLOTINE_CHOICE,
  GUILLOTINE_SPLIT,
  ShelfBin,
  SHELF_HEURISTICS,
  pruneContained,
  rng,
} from '../src/index.js';
import { intersects, contains } from '../src/geometry.js';

function assertDisjoint(rects, label) {
  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.ok(!intersects(rects[i], rects[j]), `${label}: ${JSON.stringify(rects[i])} vs ${JSON.stringify(rects[j])}`);
    }
  }
}

function assertInside(rects, W, H) {
  for (const r of rects) assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= W && r.y + r.h <= H, `outside: ${JSON.stringify(r)}`);
}

function randomStream(seed, n, lo, hi) {
  const r = rng(seed);
  return Array.from({ length: n }, () => [lo + Math.floor(r() * (hi - lo + 1)), lo + Math.floor(r() * (hi - lo + 1))]);
}

/** Cell occupancy grid of the used rects. */
function usedGrid(bin) {
  const g = new Uint8Array(bin.width * bin.height);
  for (const u of bin.used) for (let y = u.y; y < u.y + u.h; y++) g.fill(1, y * bin.width + u.x, y * bin.width + u.x + u.w);
  return g;
}

test('maxrects: free rects are empty, maximal, and cover every empty cell', () => {
  for (const heuristic of MAXRECTS_HEURISTICS) {
    for (let seed = 1; seed <= 6; seed++) {
      const bin = new MaxRectsBin(40, 30, { heuristic });
      for (const [w, h] of randomStream(seed, 40, 1, 12)) {
        bin.insert(w, h);
        assertDisjoint(bin.used, `${heuristic} used`);
        assertInside(bin.used, 40, 30);
        for (const f of bin.free) {
          assertInside([f], 40, 30);
          for (const u of bin.used) assert.ok(!intersects(f, u), `${heuristic}: free rect overlaps used`);
        }
        for (let i = 0; i < bin.free.length; i++) {
          for (let j = 0; j < bin.free.length; j++) {
            if (i !== j) assert.ok(!contains(bin.free[j], bin.free[i]), `${heuristic}: free rect not maximal`);
          }
        }
        const g = usedGrid(bin);
        for (let y = 0; y < 30; y++) {
          for (let x = 0; x < 40; x++) {
            if (g[y * 40 + x]) continue;
            assert.ok(
              bin.free.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h),
              `${heuristic}: empty cell ${x},${y} not covered by a free rect`,
            );
          }
        }
      }
    }
  }
});

test('maxrects: a maximal free rect exists for every empty axis aligned box (spot check)', () => {
  // Any empty box must be contained in some maximal free rectangle; this is
  // what guarantees MaxRects never misses a feasible corner placement.
  const bin = new MaxRectsBin(32, 32, { heuristic: 'bl' });
  for (const [w, h] of randomStream(99, 25, 2, 9)) bin.insert(w, h);
  const g = usedGrid(bin);
  const empty = (x, y, w, h) => {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (g[yy * 32 + xx]) return false;
    return true;
  };
  for (let y = 0; y < 32; y += 3) {
    for (let x = 0; x < 32; x += 3) {
      for (const [w, h] of [[1, 1], [2, 3], [4, 2], [3, 3]]) {
        if (x + w > 32 || y + h > 32 || !empty(x, y, w, h)) continue;
        const box = { x, y, w, h };
        assert.ok(bin.free.some((f) => contains(f, box)), `box ${JSON.stringify(box)} not inside any free rect`);
      }
    }
  }
});

test('maxrects: fills a bin exactly when the pieces tile it', () => {
  const bin = new MaxRectsBin(10, 10, { heuristic: 'bl', allowRotation: false });
  for (let i = 0; i < 4; i++) assert.ok(bin.insert(5, 5));
  assert.equal(bin.insert(1, 1), null);
  assert.equal(bin.occupancy(), 1);
  assert.equal(bin.free.length, 0);
});

test('maxrects: contact point heuristic hugs walls and neighbours', () => {
  const bin = new MaxRectsBin(20, 20, { heuristic: 'cp', allowRotation: false });
  const a = bin.insert(5, 5);
  assert.deepEqual([a.x, a.y], [0, 0]);
  assert.ok(bin.contactScore(5, 0, 5, 5) > bin.contactScore(6, 0, 5, 5));
});

test('pruneContained drops contained and duplicate rects only', () => {
  const out = pruneContained([
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 1, y: 1, w: 2, h: 2 },
    { x: 0, y: 0, w: 10, h: 10 },
    { x: 5, y: 5, w: 10, h: 10 },
  ]);
  assert.equal(out.length, 2);
});

test('skyline: skyline stays contiguous, merged, and above every item', () => {
  for (const heuristic of SKYLINE_HEURISTICS) {
    for (let seed = 1; seed <= 8; seed++) {
      const bin = new SkylineBin(50, 50, { heuristic });
      for (const [w, h] of randomStream(seed, 60, 1, 14)) {
        bin.insert(w, h);
        const sky = bin.skyline;
        assert.equal(sky[0].x, 0);
        for (let i = 1; i < sky.length; i++) {
          assert.equal(sky[i].x, sky[i - 1].x + sky[i - 1].w, 'gap in skyline');
          assert.notEqual(sky[i].y, sky[i - 1].y, 'unmerged segments');
        }
        assert.equal(sky.at(-1).x + sky.at(-1).w, 50);
        assertDisjoint(bin.used, heuristic);
        assertInside(bin.used, 50, 50);
        for (const u of bin.used) {
          for (const s of sky) {
            if (s.x < u.x + u.w && u.x < s.x + s.w) assert.ok(s.y >= u.y + u.h, 'item above skyline');
          }
        }
      }
    }
  }
});

test('skyline: fills a bin exactly when the pieces tile it, and reports overflow', () => {
  for (const heuristic of SKYLINE_HEURISTICS) {
    const bin = new SkylineBin(10, 10, { heuristic, allowRotation: false });
    for (const [w, h] of [[6, 4], [4, 4], [10, 3], [3, 3], [7, 3]]) assert.ok(bin.insert(w, h), `${heuristic} ${w}x${h}`);
    assert.equal(bin.occupancy(), 1);
    assert.deepEqual(bin.skyline, [{ x: 0, y: 10, w: 10 }]);
    assert.equal(bin.insert(1, 1), null);
  }
});

/** True if the layout can be produced by recursive edge to edge cuts. */
function isGuillotine(rects, x, y, w, h) {
  const inside = rects.filter((r) => r.x >= x && r.y >= y && r.x + r.w <= x + w && r.y + r.h <= y + h);
  if (inside.length <= 1) return true;
  for (let cx = x + 1; cx < x + w; cx++) {
    if (inside.every((r) => r.x + r.w <= cx || r.x >= cx)) {
      return isGuillotine(inside, x, y, cx - x, h) && isGuillotine(inside, cx, y, x + w - cx, h);
    }
  }
  for (let cy = y + 1; cy < y + h; cy++) {
    if (inside.every((r) => r.y + r.h <= cy || r.y >= cy)) {
      return isGuillotine(inside, x, y, w, cy - y) && isGuillotine(inside, x, cy, w, y + h - cy);
    }
  }
  return false;
}

test('guillotine: free and used rects partition the bin and layouts are guillotine cuttable', () => {
  for (const choice of GUILLOTINE_CHOICE) {
    for (const split of GUILLOTINE_SPLIT) {
      for (let seed = 1; seed <= 3; seed++) {
        const bin = new GuillotineBin(40, 40, { choice, split, merge: false });
        for (const [w, h] of randomStream(seed, 40, 1, 13)) {
          bin.insert(w, h);
          const all = [...bin.free, ...bin.used];
          assertDisjoint(all, `${choice}/${split}`);
          assertInside(all, 40, 40);
          assert.equal(all.reduce((s, r) => s + r.w * r.h, 0), 1600, 'free + used must tile the bin');
        }
        assert.ok(isGuillotine(bin.used, 0, 0, 40, 40), `${choice}/${split} produced a non guillotine layout`);
      }
    }
  }
});

test('guillotine: with merging on, free and used rects still partition the bin', () => {
  for (const choice of GUILLOTINE_CHOICE) {
    for (let seed = 1; seed <= 4; seed++) {
      const bin = new GuillotineBin(40, 40, { choice, split: 'slas', merge: true });
      for (const [w, h] of randomStream(seed, 40, 1, 13)) {
        bin.insert(w, h);
        const all = [...bin.free, ...bin.used];
        assertDisjoint(all, `${choice} merged`);
        assert.equal(all.reduce((s, r) => s + r.w * r.h, 0), 1600);
      }
    }
  }
});

test('guillotine: merging recombines split free space', () => {
  const merged = new GuillotineBin(10, 10, { choice: 'baf', split: 'sas', merge: true, allowRotation: false });
  merged.free = [
    { x: 0, y: 0, w: 5, h: 10 },
    { x: 5, y: 0, w: 5, h: 10 },
  ];
  merged.mergeFree();
  assert.deepEqual(merged.free, [{ x: 0, y: 0, w: 10, h: 10 }]);
});

test('shelf: items sit on shelves and never cross shelf tops', () => {
  for (const heuristic of SHELF_HEURISTICS) {
    for (let seed = 1; seed <= 5; seed++) {
      const bin = new ShelfBin(60, 60, { heuristic });
      for (const [w, h] of randomStream(seed, 50, 2, 15)) bin.insert(w, h);
      assertDisjoint(bin.used, heuristic);
      assertInside(bin.used, 60, 60);
      for (const u of bin.used) {
        const shelf = bin.shelves.find((s) => s.y === u.y);
        assert.ok(shelf, 'item not on a shelf');
        assert.ok(u.h <= shelf.h, 'item taller than its shelf');
      }
    }
  }
});

test('unknown heuristics are rejected', () => {
  assert.throws(() => new MaxRectsBin(10, 10, { heuristic: 'nope' }));
  assert.throws(() => new SkylineBin(10, 10, { heuristic: 'nope' }));
  assert.throws(() => new GuillotineBin(10, 10, { choice: 'nope' }));
  assert.throws(() => new GuillotineBin(10, 10, { split: 'nope' }));
  assert.throws(() => new ShelfBin(10, 10, { heuristic: 'nope' }));
});
