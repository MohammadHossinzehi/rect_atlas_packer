import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { toAtlas, binToSvg, pack, validatePacking, spriteItems } from '../src/index.js';
import { run, parseInput } from '../bin/rectpack.js';

test('validator catches overlaps, padding violations, missing and duplicate items', () => {
  const items = [
    { id: 'a', w: 4, h: 4 },
    { id: 'b', w: 4, h: 4 },
    { id: 'c', w: 2, h: 2 },
  ];
  const bin = (rects) => ({ bins: [{ width: 10, height: 10, rects }], unplaced: [] });
  const a = { id: 'a', x: 0, y: 0, w: 4, h: 4, rotated: false };
  assert.ok(!validatePacking(items, bin([a, { id: 'b', x: 3, y: 0, w: 4, h: 4, rotated: false }])).ok);
  const touching = bin([a, { id: 'b', x: 4, y: 0, w: 4, h: 4, rotated: false }, { id: 'c', x: 8, y: 8, w: 2, h: 2, rotated: false }]);
  assert.ok(validatePacking(items, touching).ok);
  assert.ok(!validatePacking(items, touching, { padding: 1 }).ok);
  assert.ok(!validatePacking(items, bin([a])).ok, 'missing items');
  assert.ok(!validatePacking(items, bin([a, a, { id: 'c', x: 8, y: 8, w: 2, h: 2, rotated: false }])).ok);
  assert.ok(!validatePacking(items, bin([{ ...a, w: 5 }])).ok, 'wrong size');
  assert.ok(!validatePacking(items, bin([{ id: 'c', x: 9, y: 9, w: 2, h: 2, rotated: false }])).ok, 'outside');
});

test('atlas manifest and svg reflect the packing', () => {
  const items = spriteItems(30, { seed: 3 });
  const r = pack(items, { width: 300, height: 300 });
  const atlas = toAtlas(r);
  assert.equal(Object.keys(atlas.frames).length, r.stats.placed);
  assert.equal(atlas.meta.pages.length, r.stats.bins);
  const svg = binToSvg(r.bins[0]);
  assert.ok(svg.startsWith('<svg'));
  assert.equal((svg.match(/<rect /g) ?? []).length, r.bins[0].rects.length + 1);
  assert.ok(binToSvg({ width: 10, height: 10, rects: [{ id: '<&>', x: 0, y: 0, w: 10, h: 10 }] }).includes('&lt;&amp;&gt;'));
});

test('input parser accepts JSON arrays, JSON maps and text lines', () => {
  assert.deepEqual(parseInput('[{"id":"a","w":3,"h":4},{"width":5,"height":6}]'), [
    { id: 'a', w: 3, h: 4 },
    { id: '1', w: 5, h: 6 },
  ]);
  assert.deepEqual(parseInput('{"hero": [32, 48]}'), [{ id: 'hero', w: 32, h: 48 }]);
  assert.deepEqual(parseInput('# sprites\nhero 32x48\ncoin 16 16  # spinning\n\n'), [
    { id: 'hero', w: 32, h: 48 },
    { id: 'coin', w: 16, h: 16 },
  ]);
  assert.throws(() => parseInput('what is this'), /cannot parse/);
});

test('cli: fixed bins, auto size, svg output and errors', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rectpack-'));
  const input = join(dir, 'in.txt');
  writeFileSync(input, spriteItems(25, { seed: 8 }).map((i) => `${i.id} ${i.w}x${i.h}`).join('\n'));

  const fixed = run([input, 'bin=256x256', 'algo=maxrects', 'heuristic=bl', 'padding=1']);
  assert.equal(fixed.code, 0);
  const atlas = JSON.parse(fixed.stdout);
  assert.equal(Object.keys(atlas.frames).length, 25);
  assert.match(fixed.stderr, /25 placed/);

  const out = join(dir, 'atlas.json');
  const auto = run([input, 'pot=true', `out=${out}`, `svg=${join(dir, 'page')}`]);
  assert.equal(auto.code, 0);
  assert.equal(auto.stdout, '');
  const pages = JSON.parse(readFileSync(out, 'utf8')).meta.pages;
  assert.equal(pages.length, 1);
  assert.equal(pages[0].width & (pages[0].width - 1), 0);
  assert.ok(existsSync(join(dir, 'page0.svg')));

  const tooSmall = run([input, 'bin=64x64', 'maxbins=1']);
  assert.ok(tooSmall.code === 2 || tooSmall.code === 0);
  assert.throws(() => run([input, 'bin=huge']), /512x512/);
  assert.throws(() => run([input, 'algo=magic']), /unknown algo/);
  assert.throws(() => run([input, 'oops']), /key=value/);
  assert.equal(run([]).code, 1);
});
