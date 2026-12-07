// Ground truth tests: the exact solver decides feasibility on tiny instances
// and the heuristics are measured against it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPackExact, minAreaExact, fitsInOne, autoSize, validatePacking, rng } from '../src/index.js';
import { intersects } from '../src/geometry.js';

function checkPlacements(items, placements, W, H) {
  assert.equal(placements.length, items.length);
  for (const p of placements) assert.ok(p.x >= 0 && p.y >= 0 && p.x + p.w <= W && p.y + p.h <= H);
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) assert.ok(!intersects(placements[i], placements[j]));
  }
  const want = items.map((i) => [Math.min(i.w, i.h), Math.max(i.w, i.h)].join('x')).sort();
  const got = placements.map((p) => [Math.min(p.w, p.h), Math.max(p.w, p.h)].join('x')).sort();
  assert.deepEqual(got, want);
}

test('exact solver: known feasible and infeasible instances', () => {
  // Two 3x3 squares never fit in 5x5 although the area (18 <= 25) allows it.
  assert.equal(canPackExact([{ w: 3, h: 3 }, { w: 3, h: 3 }], 5, 5).feasible, false);
  // The classic pinwheel: four 2x3 around a 1x1 tile a 5x5 exactly. It is
  // not guillotine cuttable, which is what makes it a good test.
  const pinwheel = [{ w: 2, h: 3 }, { w: 3, h: 2 }, { w: 2, h: 3 }, { w: 3, h: 2 }, { w: 1, h: 1 }];
  const r = canPackExact(pinwheel, 5, 5);
  assert.equal(r.feasible, true);
  checkPlacements(pinwheel, r.placements, 5, 5);
  // Without rotation, four 3x2 pieces and a 1x1 cannot form the pinwheel.
  const fixed = [{ w: 3, h: 2 }, { w: 3, h: 2 }, { w: 3, h: 2 }, { w: 3, h: 2 }, { w: 1, h: 1 }];
  assert.equal(canPackExact(fixed, 5, 5, { allowRotation: false }).feasible, false);
  assert.equal(canPackExact(fixed, 5, 5, { allowRotation: true }).feasible, true);
  // Area overflow and oversize shortcuts.
  assert.equal(canPackExact([{ w: 4, h: 4 }, { w: 4, h: 4 }], 5, 5).feasible, false);
  assert.equal(canPackExact([{ w: 6, h: 1 }], 5, 5).feasible, false);
});

test('heuristics never claim a packing the oracle rejects, and agree most of the time', () => {
  const r = rng(2024);
  let agree = 0;
  let feasibleCount = 0;
  const trials = 150;
  for (let t = 0; t < trials; t++) {
    const n = 3 + Math.floor(r() * 4);
    const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, w: 1 + Math.floor(r() * 5), h: 1 + Math.floor(r() * 5) }));
    const W = 5 + Math.floor(r() * 4);
    const H = 5 + Math.floor(r() * 4);
    const exact = canPackExact(items, W, H);
    const heuristic = fitsInOne(items, W, H);
    if (heuristic) {
      assert.ok(validatePacking(items, heuristic).ok);
      assert.ok(exact.feasible, `heuristic packed an instance the oracle calls infeasible: ${JSON.stringify(items)} in ${W}x${H}`);
    }
    if (exact.feasible) {
      feasibleCount++;
      checkPlacements(items, exact.placements, W, H);
    }
    if (Boolean(heuristic) === exact.feasible) agree++;
  }
  assert.ok(feasibleCount > 30, 'test generator should produce plenty of feasible instances');
  assert.ok(agree / trials >= 0.95, `heuristic agreed with the oracle on ${agree}/${trials}`);
});

test('autoSize stays close to the exact minimum area on tiny instances', () => {
  const r = rng(77);
  let ratioSum = 0;
  const trials = 25;
  for (let t = 0; t < trials; t++) {
    const n = 3 + Math.floor(r() * 3);
    const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, w: 1 + Math.floor(r() * 5), h: 1 + Math.floor(r() * 5) }));
    const exact = minAreaExact(items, 14);
    const auto = autoSize(items, { maxWidth: 14, maxHeight: 14 });
    assert.ok(exact && auto);
    const autoArea = auto.config.width * auto.config.height;
    assert.ok(autoArea >= exact.w * exact.h, 'heuristic beat the exact optimum, impossible');
    ratioSum += autoArea / (exact.w * exact.h);
  }
  const mean = ratioSum / trials;
  assert.ok(mean <= 1.08, `mean area ratio to optimum ${mean.toFixed(3)}`);
});

test('exact solver respects its node budget', () => {
  // Seventeen 2x2 squares fit by area (68 <= 81) but a 9x9 board holds only
  // 16, and with 13 cells of slack the search has to work hard to prove it.
  const items = Array.from({ length: 17 }, () => ({ w: 2, h: 2 }));
  assert.throws(() => canPackExact(items, 9, 9, { maxNodes: 50 }), /budget/);
});
