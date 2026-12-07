// Small rectangle helpers shared by every packing algorithm.
// A rectangle is a plain object {x, y, w, h} with integer coordinates.

/** True when a and b share interior area (touching edges do not count). */
export function intersects(a, b) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** True when inner lies entirely inside outer (edges may coincide). */
export function contains(outer, inner) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  );
}

/** Length of the shared segment of two 1D intervals [a1, a2) and [b1, b2). */
export function overlap1D(a1, a2, b1, b2) {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

/** Returns the orientations an item may use inside a W x H bin. */
export function orientations(w, h, binW, binH, allowRotation) {
  const out = [];
  if (w <= binW && h <= binH) out.push({ w, h, rotated: false });
  if (allowRotation && w !== h && h <= binW && w <= binH) out.push({ w: h, h: w, rotated: true });
  return out;
}

/** Lexicographic comparison of score tuples; smaller is better. */
export function better(s1a, s2a, s1b, s2b) {
  return s1a < s1b || (s1a === s1b && s2a < s2b);
}
