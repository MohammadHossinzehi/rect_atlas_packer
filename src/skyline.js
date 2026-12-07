// Skyline bin packing.
//
// The bin is described by its "skyline": a left to right list of horizontal
// segments {x, y, w} giving the current top of the packed material. Items are
// dropped onto the skyline. Space trapped under an item is lost forever, which
// makes Skyline fast (linear in skyline length) but less tight than MaxRects.
//
// Heuristics
//   bl  bottom left: lowest resulting top edge, ties broken by narrowest segment
//   mw  min waste:   least area trapped under the item, ties broken by lowest top

import { orientations, better } from './geometry.js';

export const SKYLINE_HEURISTICS = ['bl', 'mw'];

export class SkylineBin {
  constructor(width, height, { heuristic = 'bl', allowRotation = true } = {}) {
    if (!SKYLINE_HEURISTICS.includes(heuristic)) {
      throw new Error(`unknown skyline heuristic "${heuristic}"`);
    }
    this.width = width;
    this.height = height;
    this.heuristic = heuristic;
    this.allowRotation = allowRotation;
    this.skyline = [{ x: 0, y: 0, w: width }];
    this.used = [];
  }

  /**
   * If an item of width w resting with its left edge at skyline[i].x fits,
   * returns {y, waste}; otherwise null.
   */
  fitAt(i, w, h) {
    const x = this.skyline[i].x;
    if (x + w > this.width) return null;
    let y = 0;
    let remaining = w;
    let j = i;
    while (remaining > 0) {
      y = Math.max(y, this.skyline[j].y);
      if (y + h > this.height) return null;
      remaining -= this.skyline[j].w;
      j++;
    }
    // Waste: area between the item's bottom and the skyline beneath it.
    let waste = 0;
    remaining = w;
    j = i;
    while (remaining > 0) {
      const seg = this.skyline[j];
      const span = Math.min(seg.w, remaining);
      waste += span * (y - seg.y);
      remaining -= span;
      j++;
    }
    return { y, waste };
  }

  findPosition(w, h) {
    let best = null;
    for (const o of orientations(w, h, this.width, this.height, this.allowRotation)) {
      for (let i = 0; i < this.skyline.length; i++) {
        const fit = this.fitAt(i, o.w, o.h);
        if (!fit) continue;
        const s1 = this.heuristic === 'bl' ? fit.y + o.h : fit.waste;
        const s2 = this.heuristic === 'bl' ? this.skyline[i].w : fit.y + o.h;
        if (best === null || better(s1, s2, best.s1, best.s2)) {
          best = { index: i, x: this.skyline[i].x, y: fit.y, w: o.w, h: o.h, rotated: o.rotated, s1, s2 };
        }
      }
    }
    return best;
  }

  insert(w, h, data = undefined) {
    const pos = this.findPosition(w, h);
    if (!pos) return null;
    this.addSegment(pos.index, pos.x, pos.y + pos.h, pos.w);
    const node = { x: pos.x, y: pos.y, w: pos.w, h: pos.h, rotated: pos.rotated, data };
    this.used.push(node);
    return node;
  }

  /** Raises the skyline to `top` over [x, x + w) and merges equal neighbours. */
  addSegment(index, x, top, w) {
    const sky = this.skyline;
    sky.splice(index, 0, { x, y: top, w });
    const end = x + w;
    // Trim or remove the segments now covered by the new one.
    let i = index + 1;
    while (i < sky.length && sky[i].x < end) {
      const segEnd = sky[i].x + sky[i].w;
      if (segEnd <= end) {
        sky.splice(i, 1);
      } else {
        sky[i].w = segEnd - end;
        sky[i].x = end;
        break;
      }
    }
    for (let k = 0; k < sky.length - 1; k++) {
      if (sky[k].y === sky[k + 1].y) {
        sky[k].w += sky[k + 1].w;
        sky.splice(k + 1, 1);
        k--;
      }
    }
  }

  occupancy() {
    let a = 0;
    for (const u of this.used) a += u.w * u.h;
    return a / (this.width * this.height);
  }
}
