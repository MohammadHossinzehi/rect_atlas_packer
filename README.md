# rect_atlas_packer

Rectangle bin packing and texture atlas building in plain JavaScript with zero dependencies. Four packing families (MaxRects, Skyline, Guillotine, Shelf) with 32 heuristic variants, a search that picks the best configuration for your data, automatic atlas sizing (free, power of two, or square), padding and borders done correctly, lower bounds that tell you how close to optimal you are, an exact solver used as ground truth in the tests, an independent validator, a CLI and a live browser demo.

```
$ node bin/rectpack.js examples/sprites.txt padding=2 out=atlas.json svg=atlas
120 placed, 0 unplaced, 1 bin(s) of 787x794 (lower bound 1), occupancy 95.0%, maxrects cp sort=area global

$ node bin/rectpack.js examples/sprites.txt bin=512x512 algo=skyline heuristic=mw
120 placed, 0 unplaced, 3 bin(s) of 512x512 (lower bound 3), occupancy 75.4%, skyline mw sort=area
```

## Why this exists

Every game engine, sprite sheet tool, CSS sprite generator, font glyph cache and GPU lightmap baker has to solve the same problem: put a pile of rectangles into as few (or as small) rectangles as possible, without overlap. It is NP hard, so everybody uses heuristics, and the heuristics differ a lot in quality. Pick the wrong one and your atlas is 30 percent bigger than it needs to be, or you ship two texture pages where one would do.

Most packing libraries give you one algorithm and no way to tell how good its answer is. This repo puts the standard families side by side behind one API, measures them against provable lower bounds and against an exact solver on small cases, and validates every result with a checker that does not share code with the packers.

## What is inside

| Module | What it does |
| --- | --- |
| `src/maxrects.js` | MaxRects: keeps every *maximal* empty rectangle (they may overlap), splits them on each placement and prunes contained ones. Heuristics: best short side fit, best long side fit, best area fit, bottom left, contact point. Also an offline "global best" mode that picks the best item anywhere at every step. |
| `src/skyline.js` | Skyline: the packed region is a staircase of segments; items drop onto it. Bottom left and min waste heuristics. Very fast, a little less tight. |
| `src/guillotine.js` | Guillotine: disjoint free rectangles, each placement cut in two by one straight cut. 4 choice rules times 6 split rules. Layouts are guaranteed cuttable edge to edge (useful for sheet cutting), with optional free rect merging that trades that guarantee for density. |
| `src/shelf.js` | Shelf: next fit, first fit and best height fit. The classic baseline. |
| `src/packer.js` | `pack`, `packBest`, `autoSize`: sorting, padding, borders, rotation, multiple bins, a bin limit, configuration search and atlas size search. |
| `src/bounds.js` | Lower bound on bins: max of the area bound and the "big item" bound (items wider than W/2 *and* taller than H/2 can never share a bin). |
| `src/exact.js` | Exact feasibility for tiny instances by row major cell filling with a waste budget; complete, and fast enough for grids up to roughly 10x10. |
| `src/validate.js` | Checks a result against the input: every item exactly once, sizes match (swapped only if rotated and rotation is allowed), inside the border, no overlap, padding respected. |
| `src/output.js` | Atlas manifest (`frames` keyed by id with page, x, y, w, h, rotated) and SVG rendering. |
| `bin/rectpack.js` | Command line tool. |
| `demo/index.html` | Live demo: pick a dataset and algorithm, see every bin, occupancy, timing and validator status. |

## Quick start

Requires Node 18 or newer. There is nothing to install.

```bash
npm test                  # 33 tests, about 4 seconds
npm run bench             # comparison tables (about 15 seconds; "node bench/bench.js quick" for a short run)
npm run demo              # then open http://localhost:8080/demo/
```

### CLI

Input is a JSON array of `{id, w, h}`, a JSON object `{"hero": [32, 48]}`, or a text file with one item per line (`examples/sprites.txt` has 120 to play with):

```text
# sprites.txt
hero    32x48
coin    16 16
boss    128x96
```

```bash
# smallest single atlas, any size
node bin/rectpack.js sprites.txt

# power of two atlas with 2px gutters, write the manifest and an SVG preview
node bin/rectpack.js sprites.txt pot=true padding=2 out=atlas.json svg=atlas

# fixed 512x512 pages, as many as needed, a specific algorithm
node bin/rectpack.js sprites.txt bin=512x512 algo=skyline heuristic=mw rotate=false
```

Run `node bin/rectpack.js help` for every option. The exit code is 2 if some item could not be placed.

### Library

```js
import { pack, packBest, autoSize, validatePacking, toAtlas } from './src/index.js';

const items = [
  { id: 'hero', w: 32, h: 48 },
  { id: 'coin', w: 16, h: 16 },
  { id: 'boss', w: 128, h: 96 },
];

// One algorithm, fixed pages.
const a = pack(items, { width: 256, height: 256, algorithm: 'maxrects', heuristic: 'bssf', padding: 2 });

// Try every configuration and keep the best (fewest bins, then emptiest last bin).
const b = packBest(items, { width: 256, height: 256 });

// Smallest power of two atlas that holds everything.
const c = autoSize(items, { pot: true, padding: 2 });

validatePacking(items, c, { padding: 2 }); // { ok: true, errors: [] }
toAtlas(c).frames.hero; // { page: 0, x, y, w, h, rotated }
```

The bin classes can also be used directly for online packing (a glyph cache, say): `new MaxRectsBin(1024, 1024).insert(w, h)` returns a placement or `null`.

## Benchmarks

`npm run bench`, 10 seeds per workload, Node 22. "bins" is summed over the seeds, "bound" is the summed lower bound, so bins equal to bound means provably optimal on every seed.

| Workload | maxrects bssf | skyline bl | guillotine baf/slas | shelf bhf | maxrects global | best of all | bound |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 400 sprites in 512x512 | 78 | 84 | 78 | 82 | 78 | **78** | 78 |
| 500 uniform 8..64 in 256x256 | 108 | 117 | 110 | 117 | 107 | **106** | 105 |
| 400 long strips in 256x256 | 91 | 101 | 99 | 91 | 88 | **88** | 82 |

Time per run is a few milliseconds for every single algorithm on these sizes; the full configuration search costs 5 to 250 ms because it runs over 150 configurations and stops early once it hits the lower bound.

Recovering a perfect tiling (a 64x64 sheet cut into 14 random guillotine pieces and shuffled, so the optimum is one bin at 100 percent):

| maxrects | guillotine | skyline | shelf |
| --- | --- | --- | --- |
| 79 / 100 | 56 / 100 | 12 / 100 | 2 / 100 |

Against the exact solver on 400 tiny random instances (3 to 6 items, bins 5 to 8 wide), the heuristic search agrees on all 400: it found a packing for every one of the 204 feasible instances, and it never claims an infeasible one (that last part is guaranteed anyway, since every packing is validated).

## Design notes

**Padding without waste.** A naive implementation adds padding around every item and loses a gutter along the right and bottom edges. Here each item is inflated by `padding` on its right and bottom only, and the usable bin is enlarged by the same `padding`. The result is exactly `padding` pixels between neighbours, `border` pixels to the edge, and nothing lost on the far edges. A test pins this down: four 10x10 items with padding 3 and border 2 fit in 27x27 and not in 26x27.

**MaxRects maintains real maximal rectangles.** The tests check after every insertion that free rectangles are empty, that none contains another, and that every empty cell (and every empty box tried) lies inside some free rectangle. That last property is the one that guarantees MaxRects never overlooks a corner placement.

**Guillotine really is guillotine.** A recursive cut finder in the tests verifies that layouts from all 24 choice and split combinations can be produced by edge to edge cuts, and that free plus used area always equals the bin area exactly. Free rectangle merging is off by default because a merged rectangle can straddle an older cut; the tests show it keeps the partition invariant but the docs are honest that it gives up the cut guarantee.

**Ground truth, not vibes.** The exact solver fills the grid cell by cell in row major order: the first empty cell must be either the top left corner of an unplaced item or waste, and the waste budget is the bin area minus the item area. Identical shapes are grouped to avoid symmetric permutations. It confirms the textbook cases (two 3x3 squares do not fit in 5x5; the pinwheel of four 2x3 pieces around a 1x1 tiles a 5x5 and is not guillotine cuttable) and gives the oracle for the agreement and auto sizing tests. On tiny cases `autoSize` must stay within 8 percent of the exact minimum area on average; in practice it is far closer.

**Automatic sizing.** Packing feasibility is not strictly monotone in the bin size for heuristics, but it is close enough that a binary search over heights for each candidate width works well. Width candidates are every power of two in `pot` mode, otherwise a geometric ladder plus a band around the square root of the total area, and every height search is capped at the area of the best atlas found so far, so later widths cost very little.

**Determinism.** Sorting breaks ties by input order, and every generator is seeded, so the same input always produces the same atlas. That matters when the atlas is checked into a repository.

## Tests

`npm test` runs four suites with the built in `node:test` runner:

* `bins.test.js` structural invariants of each bin class after every insertion (maximality and coverage for MaxRects, contiguous merged skyline, exact partition and cuttability for Guillotine, shelf discipline).
* `packer.test.js` every algorithm x heuristic x sort x rotation combination on three datasets through the validator, padding and border arithmetic, oversized items, bin limits, determinism, perfect tilings, lower bounds, auto sizing modes and input validation.
* `oracle.test.js` the exact solver on known cases and its agreement with the heuristics on 150 random tiny instances, plus `autoSize` against the exact minimum area.
* `io.test.js` the validator catching each kind of error, manifest and SVG output, and the CLI end to end.

## References

* Jukka Jylanki, *A Thousand Ways to Pack the Bin: A Practical Approach to Two Dimensional Rectangle Bin Packing*, 2010. The source of the MaxRects, Skyline and Guillotine heuristic names used here.
* Silvano Martello and Daniele Vigo, *Exact Solution of the Two Dimensional Finite Bin Packing Problem*, Management Science, 1998, for the flavour of lower bounds used.

## License

MIT
