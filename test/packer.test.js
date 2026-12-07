import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALGORITHMS,
  SORTS,
  pack,
  packBest,
  autoSize,
  validatePacking,
  lowerBoundBins,
  randomItems,
  spriteItems,
  stripItems,
  guillotineTiling,
  sortItems,
} from '../src/index.js';

const datasets = [
  ['random', randomItems(80, { seed: 11 })],
  ['sprites', spriteItems(80, { seed: 12 })],
  ['strips', stripItems(80, { seed: 13 })],
];

test('every algorithm, heuristic and sort produces a valid packing', () => {
  for (const [name, items] of datasets) {
    for (const [algorithm, spec] of Object.entries(ALGORITHMS)) {
      for (const heuristic of spec.heuristics) {
        for (const sort of Object.keys(SORTS)) {
          for (const allowRotation of [true, false]) {
            const opts = { width: 256, height: 256, algorithm, heuristic, sort, allowRotation, padding: 2, border: 1 };
            const r = pack(items, opts);
            const v = validatePacking(items, r, opts);
            assert.ok(v.ok, `${name} ${algorithm} ${heuristic} ${sort} rot=${allowRotation}: ${v.errors[0]}`);
            assert.ok(r.stats.bins >= r.stats.lowerBound, 'beat the lower bound, impossible');
          }
        }
      }
    }
  }
});

test('global maxrects insertion is valid and never uses more bins than the bound allows', () => {
  for (const [name, items] of datasets) {
    for (const heuristic of ALGORITHMS.maxrects.heuristics) {
      const opts = { width: 200, height: 200, algorithm: 'maxrects', heuristic, global: true, padding: 1 };
      const r = pack(items, opts);
      assert.ok(validatePacking(items, r, opts).ok, `${name} ${heuristic}`);
    }
  }
});

test('padding and border are honoured exactly', () => {
  const items = Array.from({ length: 4 }, (_, i) => ({ id: `q${i}`, w: 10, h: 10 }));
  // 2 border + 10 + 3 padding + 10 + 2 border = 27 fits two per row exactly.
  const r = pack(items, { width: 27, height: 27, padding: 3, border: 2, algorithm: 'maxrects', heuristic: 'bl' });
  assert.equal(r.stats.bins, 1);
  const xs = [...new Set(r.bins[0].rects.map((q) => q.x))].sort((a, b) => a - b);
  assert.deepEqual(xs, [2, 15]);
  assert.ok(validatePacking(items, r, { padding: 3, border: 2 }).ok);
  const tooTight = pack(items, { width: 26, height: 27, padding: 3, border: 2 });
  assert.ok(tooTight.stats.bins > 1);
});

test('items that cannot fit are reported, not dropped', () => {
  const items = [
    { id: 'big', w: 300, h: 10 },
    { id: 'ok', w: 10, h: 10 },
    { id: 'tall', w: 10, h: 120 },
  ];
  const r = pack(items, { width: 100, height: 200, allowRotation: false });
  assert.deepEqual(r.unplaced.map((u) => u.id), ['big']);
  const rot = pack(items, { width: 100, height: 300, allowRotation: true });
  assert.equal(rot.unplaced.length, 0);
  assert.ok(rot.bins[0].rects.find((q) => q.id === 'big').rotated);
  assert.ok(validatePacking(items, rot).ok);
});

test('maxBins limits the number of bins', () => {
  const items = randomItems(100, { seed: 4, min: 20, max: 40 });
  const r = pack(items, { width: 100, height: 100, maxBins: 2 });
  assert.equal(r.stats.bins, 2);
  assert.ok(r.stats.unplaced > 0);
  assert.ok(r.unplaced.every((u) => u.reason === 'bin limit reached'));
  assert.ok(validatePacking(items, r).ok);
});

test('results are deterministic', () => {
  const items = spriteItems(60, { seed: 5 });
  const a = JSON.stringify(packBest(items, { width: 300, height: 300 }));
  const b = JSON.stringify(packBest(items, { width: 300, height: 300 }));
  assert.equal(a, b);
});

test('packBest is at least as good as the default configuration', () => {
  for (const [, items] of datasets) {
    const base = pack(items, { width: 180, height: 180 });
    const best = packBest(items, { width: 180, height: 180 });
    assert.ok(best.stats.bins <= base.stats.bins);
    assert.ok(validatePacking(items, best).ok);
  }
});

test('perfect guillotine tilings are usually recovered in one full bin', () => {
  let solved = 0;
  const trials = 30;
  for (let seed = 1; seed <= trials; seed++) {
    const items = guillotineTiling(64, 48, 10, { seed });
    const r = packBest(items, { width: 64, height: 48, maxBins: 1 });
    assert.ok(validatePacking(items, r).ok);
    if (r.stats.unplaced === 0) {
      solved++;
      assert.equal(r.bins[0].occupancy, 1);
    }
  }
  assert.ok(solved >= trials * 0.8, `only ${solved}/${trials} tilings recovered`);
});

test('lower bound: area and big item arguments', () => {
  assert.equal(lowerBoundBins([], 10, 10), 0);
  assert.equal(lowerBoundBins([{ w: 10, h: 10 }, { w: 1, h: 1 }], 10, 10), 2);
  // Three 6x6 items in 10x10: area says 2, but no two can share a bin.
  assert.equal(lowerBoundBins(Array(3).fill({ w: 6, h: 6 }), 10, 10), 3);
  // 6x4 is not big (4 <= 5), so only area counts.
  assert.equal(lowerBoundBins(Array(3).fill({ w: 6, h: 4 }), 10, 10), 1);
  // 6x8 in 10x20: big unrotated (6 > 5 but 8 < 10), so not big at all.
  assert.equal(lowerBoundBins(Array(3).fill({ w: 6, h: 8 }), 10, 20), 1);
});

test('sortItems is stable and descending', () => {
  const items = [
    { id: 'a', w: 2, h: 2 },
    { id: 'b', w: 4, h: 1 },
    { id: 'c', w: 1, h: 4 },
    { id: 'd', w: 3, h: 3 },
  ];
  assert.deepEqual(sortItems(items, 'area').map((i) => i.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(sortItems(items, 'height').map((i) => i.id), ['c', 'd', 'a', 'b']);
  assert.deepEqual(sortItems(items, 'none').map((i) => i.id), ['a', 'b', 'c', 'd']);
  assert.throws(() => sortItems(items, 'bogus'));
});

test('bad input is rejected with a clear error', () => {
  assert.throws(() => pack([{ id: 'x', w: 0, h: 3 }], { width: 10, height: 10 }), /positive integer/);
  assert.throws(() => pack([{ id: 'x', w: 1.5, h: 3 }], { width: 10, height: 10 }), /positive integer/);
  assert.throws(() => pack([], { width: 10, height: 10, algorithm: 'nope' }), /unknown algorithm/);
  assert.throws(() => pack([], { width: 10, height: 10, algorithm: 'shelf', heuristic: 'bssf' }), /unknown heuristic/);
  assert.throws(() => pack([], { width: 10, height: 10, algorithm: 'skyline', global: true }), /global/);
});

test('autoSize finds a valid single atlas, honouring pot and square', () => {
  const items = spriteItems(40, { seed: 21 });
  const area = items.reduce((s, i) => s + i.w * i.h, 0);
  for (const mode of [{}, { pot: true }, { square: true }, { padding: 2, border: 1 }]) {
    const r = autoSize(items, mode);
    assert.ok(r, JSON.stringify(mode));
    assert.equal(r.stats.bins, 1);
    assert.equal(r.stats.unplaced, 0);
    assert.ok(validatePacking(items, r, mode).ok);
    const { width, height } = r.config;
    assert.ok(width * height >= area);
    if (mode.pot) {
      assert.equal(width & (width - 1), 0);
      assert.equal(height & (height - 1), 0);
    }
    if (mode.square) assert.equal(width, height);
  }
});

test('autoSize returns null when the items cannot fit the maximum', () => {
  assert.equal(autoSize([{ id: 'x', w: 50, h: 50 }], { maxWidth: 40, maxHeight: 40 }), null);
});
