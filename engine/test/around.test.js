// Patterns that go around a vase or a lamp shade: nothing may show where the strip begins and ends
import test from 'node:test'; import assert from 'node:assert/strict';
import { SKINS, placeSkin } from '../skins.js';
const W = 240, place = (skin, h, count, seed = 1, around = true) => placeSkin({ skin, region: [[[0, 0], [W, 0], [W, h], [0, h]]], w: W, h, count, seed, around });
const apart = (l, off = 0) => l.map((p, i) => Math.min(...l.map((q, k) => { if (k === i) return Infinity; const d = Math.abs(p[0] - q[0]), x = Math.min(d, W - d); return Math.hypot(x, p[1] - q[1]); })));
test('the cells keep their distance across the seam as everywhere else', () => {
  for (const { id } of SKINS) { let seam = [], rest = []; for (const h of [70, 130, 260]) for (const count of [60, 150]) for (const seed of [1, 2, 3]) { const l = place(id, h, count, seed), size = Math.sqrt(W * h / count), d = apart(l); assert.ok(l.every(([x]) => x >= 0 && x < W), id); l.forEach((p, i) => (Math.min(p[0], W - p[0]) < size ? seam : rest).push(d[i] / size)); }
    const at = (l, q) => l.sort((a, b) => a - b)[Math.floor(l.length * q)]; if (id !== 'shatter') for (const q of [0.05, 0.5]) assert.ok(at(seam, q) > at(rest, q) * 0.8, `${id}: ${at(seam, q)} beside ${at(rest, q)}`); }
});
test('rows close with a whole number of cells', () => {
  for (const id of ['honey', 'fish']) for (const h of [70, 130, 260]) { const rows = new Map(); for (const [x, y] of place(id, h, 110)) { const k = y.toFixed(4); rows.set(k, [...(rows.get(k) || []), x]); } for (const l of rows.values()) { l.sort((a, b) => a - b); const step = l.map((x, i) => i ? x - l[i - 1] : x + W - l.at(-1)); assert.ok(Math.max(...step) - Math.min(...step) < 1e-6, id); } }
});
test('about as many cells as asked', () => { for (const { id } of SKINS) for (const count of [40, 110, 200]) { const n = place(id, 130, count).filter((p) => p[1] >= 0 && p[1] < 130).length; assert.ok(Math.abs(n - count) <= Math.max(8, count * 0.15), `${id} ${count}: ${n}`); } });
