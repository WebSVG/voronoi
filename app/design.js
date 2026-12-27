// A design: every setting plus the cell centres. Designs are never changed in place, so undo can keep them.
import { outline, mapRings, regionOf, inset, pattern, scatter, random } from '../engine/index.js';

export const UNIT = { mm: { k: 1, d: 1 }, cm: { k: 10, d: 2 }, in: { k: 25.4, d: 3 } };
export const LIM = { w: [5, 3000], h: [5, 3000], count: [2, 1000], even: [0, 10], contrast: [0, 100], gap: [0, 50], rim: [0, 100], round: [0, 100], tool: [0, 50], relax: [0, 50], seed: [1, 9999], disp: [0, 30], turb: [1, 100], colours: [0, 1e6] };
const ONE_OF = { unit: ['mm', 'cm', 'in'], shape: ['rect', 'round', 'arch', 'leaf', 'custom'], density: ['even', 'left', 'top', 'centre', 'edge', 'picture'], look: ['frame', 'pieces', 'lines'] };
export const WHITE = '#ffffff';
export const FIRST = { w: 200, h: 120, unit: 'mm', lock: false, shape: 'rect', custom: null, count: 60, even: 1, density: 'even', contrast: 80, picture: null, gap: 3, rim: 4, round: 60, tool: 0, look: 'pieces', colours: 0, tint: '#d3cfdd', paper: WHITE, seed: 4, relax: 0, centres: true, borders: false, fx: false, disp: 6, turb: 30, edited: false, pts: null };
const PLACING = ['shape', 'custom', 'count', 'even', 'density', 'contrast', 'picture', 'seed', 'relax'];

const mmPts = (d) => d.pts.map(([u, v]) => [u * d.w, v * d.h]);
export const place = (d, keep = []) => {
  const pts = scatter({ region: region(d), w: d.w, h: d.h, count: d.count, even: d.even, seed: d.seed, relax: d.relax, density: d.density, contrast: d.contrast / 100, picture: d.picture, keep });
  return { ...d, pts: pts.map(([x, y]) => [x / d.w, y / d.h]), edited: keep.length > 0 };
};
// a new design with some settings changed; cells are placed again only when that is needed
export const edit = (d, patch) => {
  const n = { ...d, ...patch };
  if (patch.pts || !PLACING.some((k) => k in patch)) return n;
  const onlyCount = Object.keys(patch).every((k) => k === 'count');
  return place(n, d.edited && onlyCount ? mmPts(d) : []); // cells moved by hand stay when only the number changes
};

// remember the last results, because most changes touch only one step
const memo = (f, size = 1) => { const old = []; return (...k) => { const hit = old.find((o) => o.k.every((v, i) => v === k[i])); if (hit) return hit.v; const v = f(...k); old.unshift({ k, v }); old.length = Math.min(old.length, size); return v; }; };
const regionMemo = memo((shape, custom, w, h) => regionOf({ shape, custom, w, h }), 4);
const innerMemo = memo((r, rim) => inset(r, rim), 4);
export const region = (d) => regionMemo(d.shape, d.shape === 'custom' ? d.custom : null, d.w, d.h);
export const work = memo((d) => pattern(d, region(d), d.look === 'lines' ? null : innerMemo(region(d), d.rim)), 3);

const hex = (h, s, l) => '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
// one colour for all pieces, or a new random set for each number above 0
export const colour = (d) => (i) => { if (!d.colours) return d.tint; const r = random(d.colours * 1009 + i * 17), base = random(d.colours)() * 360; return hex((base + r() * 140) % 360, 0.45 + r() * 0.35, 0.4 + r() * 0.3); };

// is a colour like #1b2932 dark, so that lines on it have to be light?
export const isDark = (c) => [0.299, 0.587, 0.114].reduce((sum, k, i) => sum + k * parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16), 0) < 110;

// ---- reading designs from files and links: nothing is trusted ----
const num = (v, [a, b]) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : undefined;
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
export const check = (raw) => {
  const d = { ...FIRST };
  if (!raw || typeof raw !== 'object') return null;
  for (const k in LIM) { const v = num(raw[k], LIM[k]); if (v !== undefined) d[k] = ['count', 'even', 'relax', 'seed', 'round', 'colours'].includes(k) ? Math.round(v) : v; }
  for (const k in ONE_OF) if (ONE_OF[k].includes(raw[k])) d[k] = raw[k];
  for (const k of ['lock', 'centres', 'borders', 'fx', 'edited']) if (typeof raw[k] === 'boolean') d[k] = raw[k];
  for (const k of ['tint', 'paper']) if (/^#[0-9a-f]{6}$/i.test(raw[k])) d[k] = raw[k].toLowerCase();
  const c = raw.custom; if (c && Array.isArray(c.rings) && c.rings.length && c.rings.every((r) => Array.isArray(r) && r.length > 2 && r.every(point))) d.custom = { name: String(c.name || 'Outline').slice(0, 80), rings: c.rings };
  const p = raw.picture; if (p && p.w > 0 && p.h > 0 && p.w * p.h <= 65536 && Array.isArray(p.data) && p.data.length === p.w * p.h && p.data.every(Number.isFinite)) d.picture = { w: p.w, h: p.h, data: p.data };
  if (d.shape === 'custom' && !d.custom) d.shape = 'rect';
  if (d.density === 'picture' && !d.picture) d.density = 'even';
  if (Array.isArray(raw.pts) && raw.pts.length > 1 && raw.pts.length <= LIM.count[1] && raw.pts.every(point)) { d.pts = raw.pts; d.count = d.pts.length; return d; }
  return place(d);
};

const PX = 96 / 25.4;
// a saved design also holds the size and seeds in the form the classic editor reads
export const toFile = (d) => JSON.stringify({ app: 'voronoi-editor', version: 1, design: { ...d, custom: d.custom && { name: d.custom.name, rings: d.custom.rings } }, window: { width: Math.round(d.w * PX), height: Math.round(d.h * PX) }, seeds: d.pts.map(([u, v], id) => ({ x: u * d.w * PX, y: v * d.h * PX, id })) });
export const fromFile = (text) => {
  const j = JSON.parse(text);
  if (j && j.design) return check(j.design);
  const seeds = Array.isArray(j) ? j : j && j.seeds; // seeds.json of the classic editor, in pixels
  if (!Array.isArray(seeds) || seeds.length < 2 || !seeds.every((s) => s && Number.isFinite(+s.x) && Number.isFinite(+s.y))) return null;
  const W = +(j.window && j.window.width) || Math.max(...seeds.map((s) => +s.x)) * 1.02, H = +(j.window && j.window.height) || Math.max(...seeds.map((s) => +s.y)) * 1.02;
  return check({ ...FIRST, w: W / PX, h: H / PX, pts: seeds.map((s) => [s.x / W, s.y / H]), edited: true });
};
const r4 = (v) => Math.round(v * 1e4) / 1e4;
export const toLink = (d) => { // null when the design is too large for a link
  const o = {}; for (const k in FIRST) if (!['pts', 'custom', 'picture', 'centres', 'borders'].includes(k) && (d[k] !== FIRST[k] || k === 'look' || k === 'even')) o[k] = d[k];
  if (d.density === 'picture') return null;
  if (d.shape === 'custom') o.custom = { name: d.custom.name, rings: mapRings(d.custom.rings, (p) => p.map(r4)) };
  if (d.edited) o.pts = d.pts.map((p) => p.map(r4));
  const t = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)).slice(0, 60000))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return t.length > 8000 ? null : t;
};
export const fromLink = (t) => { try { return check({ look: 'frame', even: 6, ...JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))) }); } // older links left out what was the first setting then
  catch { return null; } };
export { outline };
