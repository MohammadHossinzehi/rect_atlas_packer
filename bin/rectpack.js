#!/usr/bin/env node
// rectpack: pack rectangles from a file into one or more bins.
//
//   node bin/rectpack.js <input> [key=value ...]
//
// Input is either a JSON array of {id, w, h} (also accepts width/height), a
// JSON object mapping id to [w, h], or a text file with one "id w h" or
// "id WxH" per line (# starts a comment).
//
// Options (all key=value):
//   bin=WxH          fixed bin size; omit for automatic sizing
//   max=WxH          largest bin automatic sizing may use (default 4096x4096)
//   pot=true         automatic sizing with power of two sides
//   square=true      automatic sizing with a square bin
//   algo=NAME        maxrects | skyline | guillotine | shelf | best (default best)
//   heuristic=NAME   heuristic for the chosen algorithm
//   sort=NAME        area | perimeter | maxside | height | width | none
//   rotate=false     forbid 90 degree rotation
//   padding=N        pixels between items
//   border=N         pixels between items and the bin edge
//   out=FILE         write the atlas JSON here instead of stdout
//   svg=PREFIX       also write PREFIX0.svg, PREFIX1.svg, ... one per bin

import { readFileSync, writeFileSync } from 'node:fs';
import { pack, packBest, autoSize, ALGORITHMS, toAtlas, binToSvg, validatePacking } from '../src/index.js';

function parseSize(s, name) {
  const m = /^(\d+)x(\d+)$/i.exec(s ?? '');
  if (!m) throw new Error(`${name} must look like 512x512`);
  return [Number(m[1]), Number(m[2])];
}

export function parseInput(text) {
  const trimmed = text.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    const data = JSON.parse(trimmed);
    if (Array.isArray(data)) return data.map((d, i) => ({ id: String(d.id ?? i), w: d.w ?? d.width, h: d.h ?? d.height }));
    return Object.entries(data).map(([id, v]) => ({ id, w: v[0] ?? v.w, h: v[1] ?? v.h }));
  }
  const items = [];
  for (const raw of trimmed.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    let m;
    if (parts.length === 2 && (m = /^(\d+)x(\d+)$/i.exec(parts[1]))) {
      items.push({ id: parts[0], w: Number(m[1]), h: Number(m[2]) });
    } else if (parts.length === 3) {
      items.push({ id: parts[0], w: Number(parts[1]), h: Number(parts[2]) });
    } else {
      throw new Error(`cannot parse line: ${raw}`);
    }
    const last = items[items.length - 1];
    if (!Number.isInteger(last.w) || !Number.isInteger(last.h)) throw new Error(`cannot parse line: ${raw}`);
  }
  return items;
}

function helpText() {
  const lines = readFileSync(new URL(import.meta.url), 'utf8').split('\n').slice(1);
  const end = lines.findIndex((l) => !l.startsWith('//'));
  return lines.slice(0, end).map((l) => l.replace(/^\/\/ ?/, '')).join('\n') + '\n';
}

export function run(argv) {
  const [input, ...rest] = argv;
  if (!input || input === 'help') {
    return { code: input ? 0 : 1, stderr: helpText() };
  }
  const opts = {};
  for (const a of rest) {
    const eq = a.indexOf('=');
    if (eq < 0) throw new Error(`expected key=value, got "${a}"`);
    opts[a.slice(0, eq)] = a.slice(eq + 1);
  }
  const items = parseInput(readFileSync(input, 'utf8'));
  const common = {
    allowRotation: opts.rotate !== 'false',
    padding: Number(opts.padding ?? 0),
    border: Number(opts.border ?? 0),
  };
  const algo = opts.algo ?? 'best';
  if (algo !== 'best' && !ALGORITHMS[algo]) throw new Error(`unknown algo "${algo}"`);
  const fixed = algo === 'best' ? {} : { algorithm: algo, heuristic: opts.heuristic, sort: opts.sort ?? 'area' };
  const configs = algo === 'best' ? undefined : [{ ...fixed, heuristic: fixed.heuristic ?? ALGORITHMS[algo].defaultHeuristic, global: false }];

  let result;
  if (opts.bin) {
    const [width, height] = parseSize(opts.bin, 'bin');
    result = algo === 'best' ? packBest(items, { ...common, width, height }) : pack(items, { ...common, ...fixed, width, height });
  } else {
    const [maxWidth, maxHeight] = parseSize(opts.max ?? '4096x4096', 'max');
    result = autoSize(items, { ...common, maxWidth, maxHeight, pot: opts.pot === 'true', square: opts.square === 'true', configs });
    if (!result) throw new Error('items do not fit in the maximum bin size; raise max= or use bin= for multiple bins');
  }

  const check = validatePacking(items, result, common);
  if (!check.ok) throw new Error(`internal error, invalid packing: ${check.errors[0]}`);

  const atlas = JSON.stringify(toAtlas(result), null, 2);
  if (opts.out) writeFileSync(opts.out, atlas + '\n');
  if (opts.svg) result.bins.forEach((b, i) => writeFileSync(`${opts.svg}${i}.svg`, binToSvg(b)));

  const s = result.stats;
  const c = result.config;
  const summary =
    `${s.placed} placed, ${s.unplaced} unplaced, ${s.bins} bin(s) of ${c.width}x${c.height} ` +
    `(lower bound ${s.lowerBound}), occupancy ${(s.occupancy * 100).toFixed(1)}%, ` +
    `${c.algorithm} ${c.heuristic} sort=${c.sort}${c.global ? ' global' : ''}\n`;
  return { code: s.unplaced ? 2 : 0, stdout: opts.out ? '' : atlas + '\n', stderr: summary };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('rectpack.js')) {
  try {
    const { code, stdout, stderr } = run(process.argv.slice(2));
    if (stdout) process.stdout.write(stdout);
    if (stderr) process.stderr.write(stderr);
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(`rectpack: ${err.message}\n`);
    process.exitCode = 1;
  }
}
