import { inside, clipToRegion, centroid } from './geometry.js';
import { voronoi } from './voronoi.js';

// small seeded random generator: the same number always gives the same pattern
export const random = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// relative cell size at a place (u, v in 0..1): 1 everywhere, or smaller and larger by `contrast`
export const sizeAt = (density, contrast, picture) => {
  const pull = (t) => 1 + ((0.25 + 1.5 * t) - 1) * contrast;
  const far = (u, v) => Math.min(1, 2 * Math.hypot(u - 0.5, v - 0.5));
  if (density === 'left') return (u) => pull(u);
  if (density === 'top') return (u, v) => pull(v);
  if (density === 'centre') return (u, v) => pull(far(u, v));
  if (density === 'edge') return (u, v) => pull(1 - far(u, v));
  if (density === 'picture' && picture) {
    const { w, h, data } = picture;
    return (u, v) => pull(data[Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))] / 255);
  }
  return () => 1;
};

const lloyd = (pts, region, w, h) => voronoi(pts, w, h).map((c, i) => {
  const r = c.length > 2 ? clipToRegion(c, region) : [];
  if (!r.length) return pts[i];
  const q = centroid(r); return inside(q, region) ? q : pts[i];
});

/**
 * Place cell centres in a region that fills the box 0..w, 0..h (mm).
 * even 0..10: how regular; relax: extra steps that make cells alike and wash out density.
 * keep: centres that stay where they are; only missing ones are added.
 */
export const scatter = ({ region, w, h, count, even = 6, seed = 1, relax = 0, density = 'even', contrast = 0.8, picture = null, keep = [] }) => {
  const rnd = random(seed * 7919 + keep.length * 131), size = sizeAt(density, contrast, picture), plain = density === 'even' || contrast === 0;
  let least = 1; if (!plain) { least = Infinity; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) least = Math.min(least, size((i + 0.5) / 24, (j + 0.5) / 24)); }
  const tries = Math.max(1, Math.min(1 + even * 3, Math.ceil(16000 / count)));
  const pts = keep.slice(0, count).map((p) => [...p]);
  while (pts.length < count) {
    let best = null, bd = -1;
    for (let t = 0; t < tries; t++) {
      let p = null, k = 1;
      for (let g = 0; g < 400; g++) {
        const q = [rnd() * w, rnd() * h]; k = size(q[0] / w, q[1] / h);
        if (inside(q, region) && (plain || rnd() < (least / k) ** 2)) { p = q; break; }
      }
      if (!p) continue;
      let d = Infinity; for (const q of pts) { const x = q[0] - p[0], y = q[1] - p[1], e = x * x + y * y; if (e < d) d = e; }
      d /= k * k; if (d > bd) { bd = d; best = p; }
    }
    if (!best) break;
    pts.push(best);
  }
  if (keep.length) return pts;
  let out = pts;
  const steps = Math.floor(even / (plain ? 2 : 5)) + relax;
  for (let k = 0; k < steps; k++) out = lloyd(out, region, w, h);
  return out;
};
