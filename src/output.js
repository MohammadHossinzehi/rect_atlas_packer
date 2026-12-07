// Output formats: an atlas manifest (what a game or sprite pipeline reads)
// and an SVG picture of each bin (what a human reads).

/** Frame map keyed by id, in the spirit of common sprite sheet manifests. */
export function toAtlas(result) {
  const frames = {};
  result.bins.forEach((bin, page) => {
    for (const r of bin.rects) {
      frames[r.id] = { page, x: r.x, y: r.y, w: r.w, h: r.h, rotated: r.rotated };
    }
  });
  return {
    meta: {
      generator: 'rect_atlas_packer',
      pages: result.bins.map((b) => ({ width: b.width, height: b.height, occupancy: round(b.occupancy, 4) })),
      config: result.config,
    },
    frames,
    unplaced: result.unplaced,
  };
}

function round(x, d) {
  const k = 10 ** d;
  return Math.round(x * k) / k;
}

/** Stable pleasant colour per id (FNV 1a hash into a hue). */
export function colorFor(id) {
  let h = 0x811c9dc5;
  const s = String(id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `hsl(${h % 360} 62% 62%)`;
}

const escapeXml = (s) =>
  String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]);

/** Renders one bin as a standalone SVG document. */
export function binToSvg(bin, { scale = 1, labels = true } = {}) {
  const W = bin.width * scale;
  const H = bin.height * scale;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${bin.width} ${bin.height}">`,
    `<rect width="${bin.width}" height="${bin.height}" fill="#1d2230"/>`,
  ];
  const stroke = Math.max(0.5, Math.min(bin.width, bin.height) / 400);
  for (const r of bin.rects) {
    parts.push(
      `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${colorFor(r.id)}" stroke="#1d2230" stroke-width="${stroke}"/>`,
    );
    const size = Math.min(r.w / Math.max(3, String(r.id).length) * 1.6, r.h * 0.6);
    if (labels && size >= 4) {
      parts.push(
        `<text x="${r.x + r.w / 2}" y="${r.y + r.h / 2}" font-family="monospace" font-size="${size.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#111">${escapeXml(r.id)}</text>`,
      );
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}
