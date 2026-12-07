// Independent checker for packing results. It knows nothing about how the
// packing was produced; it only checks the geometry against the input.

/**
 * Returns {ok, errors}. Checks that
 *   every input item appears exactly once (placed or unplaced),
 *   placed sizes match the input (swapped iff rotated, and only if allowed),
 *   every rect sits inside its bin minus the border,
 *   no two rects in a bin come closer than `padding` pixels.
 */
export function validatePacking(items, result, { allowRotation = true, padding = 0, border = 0 } = {}) {
  const errors = [];
  const byId = new Map();
  for (const it of items) {
    const id = it.id;
    if (byId.has(id)) errors.push(`duplicate input id ${id}`);
    byId.set(id, { w: it.w ?? it.width, h: it.h ?? it.height, seen: 0 });
  }

  result.bins.forEach((bin, b) => {
    for (const r of bin.rects) {
      const src = byId.get(r.id);
      if (!src) {
        errors.push(`bin ${b}: unknown id ${r.id}`);
        continue;
      }
      src.seen++;
      const expectW = r.rotated ? src.h : src.w;
      const expectH = r.rotated ? src.w : src.h;
      if (r.w !== expectW || r.h !== expectH) errors.push(`bin ${b}: ${r.id} has wrong size`);
      if (r.rotated && !allowRotation) errors.push(`bin ${b}: ${r.id} rotated but rotation is off`);
      if (r.x < border || r.y < border || r.x + r.w > bin.width - border || r.y + r.h > bin.height - border) {
        errors.push(`bin ${b}: ${r.id} outside the bin`);
      }
    }
    // Sweep over x: only rects whose padded x ranges overlap are compared.
    const sorted = bin.rects.slice().sort((p, q) => p.x - q.x);
    const active = [];
    for (const r of sorted) {
      for (let i = active.length - 1; i >= 0; i--) {
        if (active[i].x + active[i].w + padding <= r.x) active.splice(i, 1);
      }
      for (const a of active) {
        const sepX = a.x + a.w + padding <= r.x || r.x + r.w + padding <= a.x;
        const sepY = a.y + a.h + padding <= r.y || r.y + r.h + padding <= a.y;
        if (!sepX && !sepY) errors.push(`bin ${b}: ${a.id} and ${r.id} overlap or violate padding`);
      }
      active.push(r);
    }
  });

  for (const u of result.unplaced ?? []) {
    const src = byId.get(u.id);
    if (src) src.seen++;
    else errors.push(`unplaced list has unknown id ${u.id}`);
  }
  for (const [id, src] of byId) {
    if (src.seen !== 1) errors.push(`item ${id} appears ${src.seen} times`);
  }
  return { ok: errors.length === 0, errors };
}
