// Patterns: rules that place the cells of any outline, and choose which colour of a palette a cell gets.
// They use the shapes of the cells themselves. They never change the outline.
import { inside, regionArea, clipToRegion, centroid } from './geometry.js';
import { voronoi } from './voronoi.js';
import { random } from './seeds.js';
import { field } from './follow.js';

const TAU = Math.PI * 2, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
// what every pattern works with: s is the size of an average cell, dist the distance to the edge
// around: the left side meets the right side, as on a vase. Then only the upper and the lower side are edges, and distances go the short way around
const ground = (region, w, h, count, seed, around = false) => {
  const s = Math.sqrt(regionArea(region) / count), rnd = random(seed * 7919 + 13);
  if (around) { const dist = (x, y) => Math.min(y, h - y), near = (x, y, r) => y > -r && y < h + r; return { region, w, h, s, around, deep: h / 2, rnd, dist, near, ins: (x, y) => y > 0 && y < h, dx: (a, b) => { const d = Math.abs(a - b) % w; return Math.min(d, w - d); } }; }
  const f = field(region); let deep = 1e-9; for (const n of f.nodes) deep = Math.max(deep, n[0]);
  return { region, w, h, s, deep, rnd, dx: (a, b) => a - b, dist: f.dist, ins: (x, y) => inside([x, y], region), near: (x, y, r) => f.dist(x, y) > -r && x > -r && y > -r && x < w + r && y < h + r };
};
// rows that go around: a whole number of cells of about the size p fits in every row
const whole = (g, p) => Math.max(3, Math.round(g.w / p));
// free places, the best of several tries. size(x, y) is the wanted relative size, sx stretches the cells sideways, steps even them out
const free = (g, count, { size = () => 1, tries = 8, steps = 1, sx = 1 } = {}) => {
  const { rnd, w, h, ins } = g, pts = []; let least = Infinity;
  for (let i = 0; i < 400; i++) { const x = rnd() * w, y = rnd() * h; if (ins(x, y)) least = Math.min(least, size(x, y)); }
  const one = () => { for (let k = 0; k < 600; k++) { const x = rnd() * w, y = rnd() * h; if (ins(x, y) && rnd() < (least / size(x, y)) ** 2) return [x, y]; } return null; };
  const most = Math.max(1, Math.min(tries, Math.ceil(4000 / count)));
  while (pts.length < count) {
    let best = null, bd = -1;
    for (let t = 0; t < most; t++) { const p = one(); if (!p) continue; let d = Infinity; for (const q of pts) d = Math.min(d, (g.dx(q[0], p[0]) / sx) ** 2 + ((q[1] - p[1]) * sx) ** 2); d /= size(p[0], p[1]) ** 2; if (d > bd) { bd = d; best = p; } }
    if (!best) break; pts.push(best);
  }
  let out = pts;
  if (g.around) { // evened out with the same cells again on both sides
    const wide = [[[0, 0], [3 * w / sx, 0], [3 * w / sx, h * sx], [0, h * sx]]];
    for (let k = 0; k < steps; k++) { const n = out.length, all = [1, 0, 2].flatMap((t) => out.map(([x, y]) => [(x + t * w) / sx, y * sx])), v = voronoi(all, 3 * w / sx, h * sx); out = out.map((p, i) => { const c = v[i].length > 2 ? clipToRegion(v[i], wide) : []; if (!c.length || i >= n) return p; const q = centroid(c), x = (q[0] * sx - w) * 0.7 + p[0] * 0.3; return [(x % w + w) % w, q[1] / sx * 0.7 + p[1] * 0.3]; }); }
    return out;
  }
  const flat = g.region.map((r) => r.map(([x, y]) => [x / sx, y * sx]));
  for (let k = 0; k < steps; k++) out = voronoi(out.map(([x, y]) => [x / sx, y * sx]), w / sx, h * sx).map((v, i) => {
    const p = out[i], c = v.length > 2 ? clipToRegion(v, flat) : []; if (!c.length) return p;
    const q = centroid(c), z = [q[0] * sx * 0.7 + p[0] * 0.3, q[1] / sx * 0.7 + p[1] * 0.3]; return ins(...z) ? z : p;
  });
  return out;
};
// soft hills of random height, for sizes that vary from place to place
const hills = (g, n) => { const k = Array.from({ length: n }, () => [g.rnd() * g.w, g.rnd() * g.h, 0.3 + g.rnd()]), r = Math.hypot(g.w, g.h) / 5; return (x, y) => { let v = 0; for (const [a, b, m] of k) v = Math.max(v, m * Math.exp(-(g.dx(x, a) ** 2 + (y - b) ** 2) / (r * r))); return clamp(v); }; };
const EDGE = 0.62; // size of a plate at the edge of the turtle, in average cells

// n: cells at the start; gap, rim: in average cells; col: the palette
export const SKINS = [
  { id: 'giraffe', t: 'Giraffe', how: 'Large, sharp patches in the middle, smaller ones towards the edge.', n: 62, gap: 0.15, rim: 0, round: 16, col: ['#8d4a1f', '#a65a2a', '#b86c33', '#7b3f1b'],
    go: (g, n) => free(g, n, { size: (x, y) => 0.55 + 0.75 * clamp(g.dist(x, y) / g.deep), tries: 6 }) },
  { id: 'turtle', t: 'Sea turtle', how: 'Big plates in the middle, one row of small plates all around the edge.', n: 60, gap: 0.09, rim: 0.05, round: 14, col: ['#3f7d5c', '#4f9470', '#64a87f', '#a08f3e', '#8c7c33'],
    go: (g) => {
      const a = g.s * EDGE, ring = [];
      if (g.around) { // a row of small plates above and below, the big ones between them
        const n = whole(g, a), m = whole(g, g.s * 1.75), dx = g.w / m, dy = dx * 0.88, mid = []; for (const y of [a * 0.42, g.h - a * 0.42]) for (let i = 0; i < n; i++) ring.push([(i + 0.5) * g.w / n, y]);
        const k = Math.ceil(g.h / dy / 2) + 1; for (let j = -k; j <= k; j++) for (let i = 0; i < m; i++) { const p = [(i + (j % 2 ? 0.5 : 0)) * dx, g.h / 2 + j * dy]; if (g.dist(...p) > a * 1.15) mid.push(p); } return [...mid, ...ring];
      }
      for (const r of g.region) { // evenly along each outline, holes too, a little inside of it
        const len = r.map((p, i) => Math.hypot(r[(i + 1) % r.length][0] - p[0], r[(i + 1) % r.length][1] - p[1])), L = len.reduce((x, y) => x + y, 0), m = Math.max(3, Math.round(L / a)); let k = 0, at = 0;
        for (let i = 0; i < m; i++) {
          const t = (i + 0.5) * L / m; while (k < r.length - 1 && at + len[k] < t) at += len[k++];
          const p = r[k], q = r[(k + 1) % r.length], l = len[k] || 1, u = (t - at) / l, dx = (q[0] - p[0]) / l, dy = (q[1] - p[1]) / l;
          for (const s of [1, -1]) { const z = [p[0] + (q[0] - p[0]) * u - dy * s * a * 0.42, p[1] + (q[1] - p[1]) * u + dx * s * a * 0.42]; if (g.ins(...z) && g.dist(...z) > a * 0.25 && !ring.some((o) => Math.hypot(o[0] - z[0], o[1] - z[1]) < a * 0.5)) ring.push(z); }
        }
      }
      const wide = g.w >= g.h, L = wide ? g.w : g.h, H = wide ? g.h : g.w, m = Math.max(1, Math.round((L - 2 * a) / (g.s * 1.75))), dx = Math.max(a, (L - 2 * a) / m), dy = dx * 0.88, mid = [];
      for (let j = -Math.ceil(H / dy / 2) - 1; j <= H / dy / 2 + 1; j++) for (let i = -Math.ceil(L / dx / 2) - 1; i <= L / dx / 2 + 1; i++) { const u = L / 2 + (i + (j % 2 ? 0.5 : 0)) * dx, v = H / 2 + j * dy, p = wide ? [u, v] : [v, u]; if (g.dist(...p) > a * 1.15) mid.push(p); }
      return [...mid, ...ring];
    },
    tone: (g) => (x, y, r) => g.dist(x, y) > g.s * EDGE * 0.85 ? r * 0.6 : 0.6 + r * 0.4 },
  { id: 'crocodile', t: 'Crocodile', how: 'Square plates in straight rows along the back, small pebbles at both sides.', n: 220, gap: 0.12, rim: 0.05, round: 34, col: ['#46532c', '#566535', '#6f7d43', '#8f9a5b', '#b3b47d'],
    go: (g) => {
      const wide = g.around || g.w >= g.h, L = wide ? g.w : g.h, H = (wide ? g.h : g.w) / 2, out = [], size = (v) => g.s * (1.75 - 1.25 * clamp(v * 1.25) ** 0.8);
      for (const side of [1, -1]) {
        let y = size(0) / 2, r = 0;
        while (y < H + g.s) {
          const p = size(clamp(y / H)), back = r < 2, k = back ? 0 : 0.5 * (r % 2), jit = back ? 0.05 : 0.3, m = Math.round(L / p) + 2;
          if (g.around) { const n = whole(g, p * (back ? 1 : 1.05)); for (let i = 0; i < n; i++) { const q = [(i + k) * L / n + (g.rnd() - 0.5) * p * jit, H + side * (y + (g.rnd() - 0.5) * p * jit)]; if (g.near(...q, p * 0.5)) out.push(q); } y += (p + size(clamp((y + p) / H))) / 2; r++; continue; }
          for (let i = -1; i < m; i++) { const u = L / 2 + (i - Math.floor(m / 2) + k) * p * (back ? 1 : 1.05) + (g.rnd() - 0.5) * p * jit, v = H + side * (y + (g.rnd() - 0.5) * p * jit), q = wide ? [u, v] : [v, u]; if (g.near(...q, p * 0.5)) out.push(q); }
          y += (p + size(clamp((y + p) / H))) / 2; r++;
        }
      }
      return out;
    },
    tone: (g) => (x, y, r) => Math.abs(g.w >= g.h ? y / g.h - 0.5 : x / g.w - 0.5) * 1.6 + r * 0.22 },
  { id: 'fish', t: 'Fish scales', how: 'Shifted rows of scales. They get smaller to one side and lighter below.', n: 220, gap: 0.07, rim: 0.03, round: 62, col: ['#1f6f8b', '#2b8ea6', '#53b0b8', '#93cfc8', '#d3e9dc'],
    go: (g) => { const out = []; if (g.around) { let y = g.h + g.s * 0.3, j = 0; while (y > -g.s) { const n = whole(g, g.s * (0.55 + 0.8 * clamp(y / g.h))), p = g.w / n; for (let i = 0; i < n; i++) if (g.near(0, y, p * 0.5)) out.push([(i + (j % 2 ? 0.5 : 0)) * p, y]); y -= p * 0.84; j++; } return out; } let x = -g.s, j = 0; while (x < g.w + g.s) { const p = g.s * (1.35 - 0.8 * clamp(x / g.w)), m = Math.ceil(g.h / p) + 3; for (let i = -1; i < m; i++) { const y = g.h / 2 + (i - Math.floor(m / 2) + (j % 2 ? 0.5 : 0)) * p; if (g.near(x, y, p * 0.5)) out.push([x, y]); } x += p * 0.84; j++; } return out; },
    tone: (g) => (x, y, r) => y / g.h * 0.84 + r * 0.18 },
  { id: 'dragonfly', t: 'Dragonfly wing', how: 'Large cells above, a fine net below, with thin veins.', n: 170, gap: 0.05, rim: 0.05, round: 26, col: ['#9fd8da', '#b9e4e0', '#84c8d2', '#d4efe6'],
    go: (g, n) => free(g, n, { size: (x, y) => 1.7 - 1.25 * clamp(y / g.h) ** 0.7, sx: 1.35, steps: 2 }) },
  { id: 'mud', t: 'Dry earth', how: 'Uneven plates of all sizes with thin cracks and sharp corners.', n: 75, gap: 0.06, rim: 0.03, round: 5, col: ['#c79a6b', '#b98a5b', '#d3a97b', '#a87a4e'],
    go: (g, n) => { const m = hills(g, 8); return free(g, n, { size: (x, y) => 1.5 - 1.1 * m(x, y), tries: 2, steps: 0 }); } },
  { id: 'honey', t: 'Honeycomb', how: 'Exact six-sided cells in shades of honey.', n: 130, gap: 0.13, rim: 0.06, round: 8, col: ['#f2b632', '#f7ca57', '#d98a17', '#fbe09a'],
    go: (g) => { if (g.around) { const m = whole(g, g.s * 1.075), dx = g.w / m, dy = dx * Math.sqrt(3) / 2, b = Math.ceil(g.h / dy / 2) + 1, out = []; for (let j = -b; j <= b; j++) for (let i = 0; i < m; i++) { const p = [(i + (j % 2 ? 0.5 : 0)) * dx, g.h / 2 + j * dy]; if (g.near(...p, dx * 0.6)) out.push(p); } return out; } const dx = g.s * 1.075, dy = dx * Math.sqrt(3) / 2, out = [], a = Math.ceil(g.w / dx / 2) + 1, b = Math.ceil(g.h / dy / 2) + 1; for (let j = -b; j <= b; j++) for (let i = -a; i <= a; i++) { const p = [g.w / 2 + (i + (j % 2 ? 0.5 : 0)) * dx, g.h / 2 + j * dy]; if (g.near(...p, dx * 0.6)) out.push(p); } return out; } },
  { id: 'pebbles', t: 'Pebbles', how: 'Round stones, large and small mixed.', n: 95, gap: 0.09, rim: 0.05, round: 92, col: ['#8b9296', '#a9aca8', '#6e777d', '#c9c4b8', '#b39f8b'],
    go: (g, n) => { const m = hills(g, 10); return free(g, n, { size: (x, y) => 0.6 + 1.1 * m(x, y), tries: 5 }); } },
  { id: 'basalt', t: 'Basalt columns', how: 'Even cells, tightly packed, with very thin gaps.', n: 90, gap: 0.045, rim: 0.02, round: 4, col: ['#4b5258', '#5a6268', '#3f464c', '#6b7378'],
    go: (g, n) => free(g, n, { tries: 14, steps: 6 }) },
  { id: 'foam', t: 'Sea foam', how: 'A few huge bubbles with crowds of tiny ones between them.', n: 170, gap: 0.08, rim: 0.03, round: 100, col: ['#7cc3d6', '#a5d8e4', '#5aaac4', '#c6e8ee'],
    go: (g, n) => { const m = hills(g, 6); return free(g, n, { size: (x, y) => 0.28 + 1.9 * m(x, y) ** 3 }); } },
  { id: 'glass', t: 'Stained glass', how: 'Free cells in strong colours, with sharp corners.', n: 70, gap: 0.08, rim: 0.08, round: 0, col: ['#c8202f', '#f2a81d', '#1f6fb2', '#2f9e5b', '#6b3fa0', '#f3e3b0'],
    go: (g, n) => free(g, n, { tries: 5 }) },
  { id: 'shatter', t: 'Broken glass', how: 'Splinters around one point: tiny there, large at the edge.', n: 110, gap: 0.035, rim: 0, round: 0, col: ['#a9cbd8', '#8fb8c8', '#c4dde5', '#7aa7b9'],
    go: (g, n) => { let c = [g.w * 0.42, g.h * 0.45], k = 0; while (g.dist(...c) < g.deep * 0.4 && k++ < 300) c = [g.w * g.rnd(), g.h * g.rnd()]; const out = [c], far = Math.hypot(g.w, g.h), m = Math.max(5, Math.round(Math.sqrt(n * 1.5))), grow = 1 + 5.5 / m; for (let r = g.s * 0.28, j = 0; r < far; r *= grow, j++) for (let i = 0; i < m; i++) { const t = (i + (j % 2 ? 0.5 : 0) + (g.rnd() - 0.5) * 0.55) / m * TAU, q = r * (1 + (g.rnd() - 0.5) * 0.22), p = [c[0] + Math.cos(t) * q, c[1] + Math.sin(t) * q]; if (g.near(...p, r * 0.2) && (!g.around || (Math.abs(p[0] - c[0]) <= g.w / 2 && !out.some((o) => Math.hypot(g.dx(o[0], p[0]), o[1] - p[1]) < r * grow * 0.13)))) out.push(p); } return out; } },
  { id: 'terrazzo', t: 'Terrazzo', how: 'Loose chips in many colours, far apart.', n: 110, gap: 0.32, rim: 0.05, round: 6, col: ['#d9776a', '#e8b04b', '#3f6f6a', '#8fa9b8', '#4a4744'],
    go: (g, n) => { const m = hills(g, 9); return free(g, n, { size: (x, y) => 0.7 + 0.8 * m(x, y), tries: 2, steps: 0 }); } }
];
export const skinOf = (id) => SKINS.find((x) => x.id === id);

/** Place the cells of a pattern: about `count` of them inside the region. Some patterns also need centres just outside of it. around: the region is a rectangle whose left side meets its right side, and the cells fit together there */
export const placeSkin = ({ skin, region, w, h, count, seed = 1, around = false }) => {
  const rule = skinOf(skin); let ask = count, best = null, off = Infinity;
  for (let k = 0; k < 5; k++) { // rows and rings give their own number, so ask again for more or fewer
    const pts = rule.go(ground(region, w, h, ask, seed, around), Math.round(ask)), n = pts.reduce((a, p) => a + (around ? p[1] >= 0 && p[1] < h : inside(p, region)), 0), miss = Math.abs(n - count);
    if (n > 1 && pts.length <= 1000 && miss < off) { off = miss; best = pts; } if (best && off <= count * 0.02) break;
    ask = clamp(ask * count / Math.max(1, n), 1, 4000);
  }
  return around ? best.map(([x, y]) => [(x % w + w) % w, y]) : best;
};
/** Which place in the palette the cell at x, y gets, 0..1. r is a random number of that cell. */
export const toneOf = ({ mix, region, w, h, count, around = false }) => { const rule = skinOf(mix); return rule && rule.tone ? rule.tone(ground(region, w, h, count, 1, around)) : (x, y, r) => r; };
