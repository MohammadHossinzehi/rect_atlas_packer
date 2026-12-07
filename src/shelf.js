// Shelf bin packing: the simplest family and the classic baseline.
//
// Items sit in horizontal rows ("shelves"). A shelf's height is fixed by the
// first item placed on it. Variants differ in which open shelf they try:
//   nf  next fit:         only the newest shelf
//   ff  first fit:        the first shelf with room
//   bhf best height fit:  the shelf whose height wastes the least

import { orientations, better } from './geometry.js';

export const SHELF_HEURISTICS = ['nf', 'ff', 'bhf'];

export class ShelfBin {
  constructor(width, height, { heuristic = 'bhf', allowRotation = true } = {}) {
    if (!SHELF_HEURISTICS.includes(heuristic)) throw new Error(`unknown shelf heuristic "${heuristic}"`);
    this.width = width;
    this.height = height;
    this.heuristic = heuristic;
    this.allowRotation = allowRotation;
    this.shelves = [];
    this.nextY = 0;
    this.used = [];
  }

  insert(w, h, data = undefined) {
    const opts = orientations(w, h, this.width, this.height, this.allowRotation);
    if (opts.length === 0) return null;

    const candidates = this.heuristic === 'nf' ? this.shelves.slice(-1) : this.shelves;
    let best = null;
    for (const shelf of candidates) {
      for (const o of opts) {
        if (o.h > shelf.h || shelf.usedW + o.w > this.width) continue;
        const s1 = this.heuristic === 'bhf' ? shelf.h - o.h : 0;
        const s2 = o.w; // prefer the narrower orientation, it leaves more shelf
        if (best === null || better(s1, s2, best.s1, best.s2)) best = { shelf, o, s1, s2 };
      }
      if (this.heuristic === 'ff' && best) break;
    }
    if (best) return this.put(best.shelf, best.o, data);

    // Open a new shelf. Using the shorter side as height keeps shelves thin,
    // which is what you want when the input is sorted by height.
    const o = opts.reduce((a, b) => (b.h < a.h ? b : a));
    if (this.nextY + o.h > this.height) return null;
    const shelf = { y: this.nextY, h: o.h, usedW: 0 };
    this.shelves.push(shelf);
    this.nextY += o.h;
    return this.put(shelf, o, data);
  }

  put(shelf, o, data) {
    const node = { x: shelf.usedW, y: shelf.y, w: o.w, h: o.h, rotated: o.rotated, data };
    shelf.usedW += o.w;
    this.used.push(node);
    return node;
  }

  occupancy() {
    let a = 0;
    for (const u of this.used) a += u.w * u.h;
    return a / (this.width * this.height);
  }
}
