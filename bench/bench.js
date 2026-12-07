// Compares the packers on reproducible workloads.
//
//   node bench/bench.js            full run
//   node bench/bench.js quick      fewer seeds
//
// For each workload and algorithm it reports bins used (summed over seeds),
// the lower bound, mean occupancy and mean time. A final section measures how
// often each algorithm recovers a perfect guillotine tiling and how often the
// heuristics agree with the exact oracle on tiny instances.

import {
  ALGORITHMS,
  pack,
  packBest,
  fitsInOne,
  canPackExact,
  validatePacking,
  randomItems,
  spriteItems,
  stripItems,
  guillotineTiling,
  rng,
} from '../src/index.js';

const quick = process.argv.includes('quick');
const seeds = quick ? 3 : 10;

const workloads = [
  { name: 'sprites 400 in 512x512', bin: [512, 512], make: (s) => spriteItems(400, { seed: s }) },
  { name: 'uniform 500 (8..64) in 256x256', bin: [256, 256], make: (s) => randomItems(500, { seed: s }) },
  { name: 'strips 400 in 256x256', bin: [256, 256], make: (s) => stripItems(400, { seed: s }) },
];

const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

function row(cells, widths) {
  return cells.map((c, i) => (i === 0 ? pad(c, widths[i]) : lpad(c, widths[i]))).join('  ');
}

for (const wl of workloads) {
  console.log(`\n${wl.name}, ${seeds} seeds`);
  const widths = [26, 6, 6, 10, 10];
  console.log(row(['algorithm', 'bins', 'bound', 'occupancy', 'ms/run'], widths));
  const variants = [
    ...Object.keys(ALGORITHMS).map((a) => ({ label: `${a} ${ALGORITHMS[a].defaultHeuristic}`, run: (items, W, H) => pack(items, { width: W, height: H, algorithm: a }) })),
    { label: 'maxrects bssf global', run: (items, W, H) => pack(items, { width: W, height: H, global: true }) },
    { label: 'best of all configs', run: (items, W, H) => packBest(items, { width: W, height: H }) },
  ];
  for (const v of variants) {
    let bins = 0;
    let bound = 0;
    let occ = 0;
    let ms = 0;
    for (let s = 1; s <= seeds; s++) {
      const items = wl.make(s);
      const t = performance.now();
      const r = v.run(items, ...wl.bin);
      ms += performance.now() - t;
      if (!validatePacking(items, r).ok) throw new Error(`invalid packing from ${v.label}`);
      bins += r.stats.bins;
      bound += r.stats.lowerBound;
      occ += r.stats.occupancy;
    }
    console.log(row([v.label, bins, bound, `${((occ / seeds) * 100).toFixed(1)}%`, (ms / seeds).toFixed(1)], widths));
  }
}

console.log('\nperfect guillotine tilings: 64x64 sheet cut into 14 pieces, one bin allowed');
const tilingSeeds = quick ? 20 : 100;
const widths = [26, 10];
console.log(row(['algorithm', 'recovered'], widths));
for (const a of Object.keys(ALGORITHMS)) {
  let ok = 0;
  for (let s = 1; s <= tilingSeeds; s++) {
    const items = guillotineTiling(64, 64, 14, { seed: s });
    const r = packBest(items, { width: 64, height: 64, maxBins: 1, algorithms: [a] });
    if (r.stats.unplaced === 0) ok++;
  }
  console.log(row([a, `${ok}/${tilingSeeds}`], widths));
}

console.log('\nexact oracle agreement on tiny instances (3..6 items, bins 5..8 wide)');
const r = rng(31337);
const trials = quick ? 100 : 400;
let feasible = 0;
let agree = 0;
let missed = 0;
for (let t = 0; t < trials; t++) {
  const n = 3 + Math.floor(r() * 4);
  const items = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, w: 1 + Math.floor(r() * 5), h: 1 + Math.floor(r() * 5) }));
  const W = 5 + Math.floor(r() * 4);
  const H = 5 + Math.floor(r() * 4);
  const exact = canPackExact(items, W, H).feasible;
  const heur = Boolean(fitsInOne(items, W, H));
  if (exact) feasible++;
  if (exact === heur) agree++;
  if (exact && !heur) missed++;
  if (heur && !exact) throw new Error('heuristic packed an infeasible instance');
}
console.log(`${trials} instances, ${feasible} feasible, heuristic agrees on ${agree} (${((agree / trials) * 100).toFixed(1)}%), misses ${missed} feasible ones, never claims an infeasible one`);
