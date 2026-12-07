// Guillotine bin packing.
//
// Free space is a set of disjoint rectangles. Placing an item in a free
// rectangle leaves an L shaped remainder that is cut into two rectangles by a
// single straight cut, so every layout this produces can be cut out of a sheet
// with edge to edge guillotine cuts (a real constraint for glass, wood and
// sheet metal, and a nice property for texture atlases too).
//
// Choice heuristics (which free rectangle):  baf bssf blsf waf
// Split heuristics (which way to cut):       sas las slas llas minas maxas
//
// merge: true joins neighbouring free rectangles that line up into one
// larger rectangle. That reuses space better, but a merged rectangle can
// straddle an earlier cut, so the result is then no longer guaranteed to be
// guillotine cuttable. It is off by default so the guarantee holds.

import { orientations, better } from './geometry.js';

export const GUILLOTINE_CHOICE = ['baf', 'bssf', 'blsf', 'waf'];
export const GUILLOTINE_SPLIT = ['sas', 'las', 'slas', 'llas', 'minas', 'maxas'];

export class GuillotineBin {
  constructor(width, height, { choice = 'baf', split = 'slas', allowRotation = true, merge = false } = {}) {
    if (!GUILLOTINE_CHOICE.includes(choice)) throw new Error(`unknown guillotine choice "${choice}"`);
    if (!GUILLOTINE_SPLIT.includes(split)) throw new Error(`unknown guillotine split "${split}"`);
    this.width = width;
    this.height = height;
    this.choice = choice;
    this.split = split;
    this.allowRotation = allowRotation;
    this.merge = merge;
    this.free = [{ x: 0, y: 0, w: width, h: height }];
    this.used = [];
  }

  score(fr, w, h) {
    const leftH = fr.w - w;
    const leftV = fr.h - h;
    switch (this.choice) {
      case 'baf':
        return [fr.w * fr.h - w * h, Math.min(leftH, leftV)];
      case 'bssf':
        return [Math.min(leftH, leftV), Math.max(leftH, leftV)];
      case 'blsf':
        return [Math.max(leftH, leftV), Math.min(leftH, leftV)];
      case 'waf':
        return [-(fr.w * fr.h - w * h), 0];
      default:
        throw new Error('unreachable');
    }
  }

  findPosition(w, h) {
    let best = null;
    for (const o of orientations(w, h, this.width, this.height, this.allowRotation)) {
      for (let i = 0; i < this.free.length; i++) {
        const fr = this.free[i];
        if (o.w > fr.w || o.h > fr.h) continue;
        const [s1, s2] = this.score(fr, o.w, o.h);
        if (best === null || better(s1, s2, best.s1, best.s2)) {
          best = { index: i, x: fr.x, y: fr.y, w: o.w, h: o.h, rotated: o.rotated, s1, s2 };
        }
      }
    }
    return best;
  }

  insert(w, h, data = undefined) {
    const pos = this.findPosition(w, h);
    if (!pos) return null;
    const fr = this.free[pos.index];
    this.free.splice(pos.index, 1);
    this.splitFree(fr, pos.w, pos.h);
    if (this.merge) this.mergeFree();
    const node = { x: pos.x, y: pos.y, w: pos.w, h: pos.h, rotated: pos.rotated, data };
    this.used.push(node);
    return node;
  }

  /** Decides whether the cut runs horizontally (full width bottom piece). */
  horizontalCut(fr, w, h) {
    const lw = fr.w - w;
    const lh = fr.h - h;
    switch (this.split) {
      case 'sas':
        return fr.w <= fr.h;
      case 'las':
        return fr.w > fr.h;
      case 'slas':
        return lw <= lh;
      case 'llas':
        return lw > lh;
      case 'minas':
        return w * lh > lw * h;
      case 'maxas':
        return w * lh <= lw * h;
      default:
        throw new Error('unreachable');
    }
  }

  splitFree(fr, w, h) {
    const horizontal = this.horizontalCut(fr, w, h);
    // "top" is the strip above the item (y grows downward in screen terms,
    // but the algebra is symmetric so the naming is only a convention).
    const top = { x: fr.x, y: fr.y + h, w: horizontal ? fr.w : w, h: fr.h - h };
    const side = { x: fr.x + w, y: fr.y, w: fr.w - w, h: horizontal ? h : fr.h };
    if (top.w > 0 && top.h > 0) this.free.push(top);
    if (side.w > 0 && side.h > 0) this.free.push(side);
  }

  /** Joins pairs of free rectangles that together form a rectangle. */
  mergeFree() {
    let merged = true;
    while (merged) {
      merged = false;
      outer: for (let i = 0; i < this.free.length; i++) {
        for (let j = i + 1; j < this.free.length; j++) {
          const a = this.free[i];
          const b = this.free[j];
          let m = null;
          if (a.w === b.w && a.x === b.x) {
            if (a.y + a.h === b.y) m = { x: a.x, y: a.y, w: a.w, h: a.h + b.h };
            else if (b.y + b.h === a.y) m = { x: a.x, y: b.y, w: a.w, h: a.h + b.h };
          } else if (a.h === b.h && a.y === b.y) {
            if (a.x + a.w === b.x) m = { x: a.x, y: a.y, w: a.w + b.w, h: a.h };
            else if (b.x + b.w === a.x) m = { x: b.x, y: a.y, w: a.w + b.w, h: a.h };
          }
          if (m) {
            this.free.splice(j, 1);
            this.free[i] = m;
            merged = true;
            break outer;
          }
        }
      }
    }
  }

  occupancy() {
    let a = 0;
    for (const u of this.used) a += u.w * u.h;
    return a / (this.width * this.height);
  }
}
