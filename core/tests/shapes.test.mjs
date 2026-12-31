// The core as WebAssembly with real designs of the editor: every solid has to be closed and to have the right volume.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { check, edit, work } from '../../app/design.js'; import { regionArea, toPoints } from '../../engine/index.js';
import { pack, unpack, wasmCore, solid, LOOKS } from '../../3d/job.js';
const at = (p) => new URL('../../' + p, import.meta.url), core = await wasmCore(readFileSync(at('3d/core.wasm')));
const OPT = { look: 'raised', floor: 2, amount: 8, highest: 'middle', seed: 1 };
const volume = ({ pos: p, idx }) => { let v = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return v / 6; };
const areas = (d) => { const o = work(solid(d)); return { all: regionArea(o.region), cells: o.cells.reduce((s, c) => s + Math.abs(regionArea(c.paths.map((p) => toPoints(p, 0.02)))), 0) }; };
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t * Math.abs(b) + 1e-3, `${m}: ${a} instead of ${b}`);

const base = check({}), designs = { first: base, round: edit(base, { shape: 'round', count: 120 }), many: edit(base, { count: 1000 }), 'no gap': edit(base, { gap: 0, rim: 0 }), sharp: edit(base, { round: 0 }), 'very round': edit(base, { round: 100, gap: 1 }), 'large': edit(base, { w: 3000, h: 2000 }), 'tiny': edit(base, { w: 20, h: 10, gap: 0.3, rim: 0.3, count: 12 }) };
for (const f of readdirSync(at('app/library')).filter((x) => /^[A-Z]\d\d[a-z]?\.json$/.test(x))) designs[f] = check(JSON.parse(readFileSync(at('app/library/' + f))));
for (const [name, d] of Object.entries(designs)) test(name, () => {
  const a = areas(d);
  for (const look of LOOKS) for (const floor of [0, 2]) {
    const o = { ...OPT, look, floor }, m = unpack(core(pack(d, o))), s = unpack(core(pack(d, o, 'stl'))), v = volume(m), what = `${name}, ${look}, floor ${floor}`;
    assert.equal(s.open, 0, what + ': open edges'); assert.ok(v > 0, what + ': volume ' + v); assert.ok(m.pos.every(Number.isFinite) && m.idx.every((v) => v < m.pos.length / 3) && m.runs.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) === m.pos.length / 3, what);
    assert.ok(Math.min(...[0, 1, 2].map((k) => m.pos.reduce((l, z, i) => i % 3 === 2 && z < l ? z : l, 1e9))) === 0, what + ': stands on 0');
    if (look === 'raised') near(v, a.all * floor + (a.all - a.cells) * 8, 2e-3, what + ': volume');
    if (look === 'skyline') assert.ok(v >= a.all * floor + a.cells * 1 && v <= a.all * floor + a.cells * 9 + 1, what + ': volume ' + v);
  }
  for (const look of LOOKS.slice(1).filter((l) => l !== 'hollows')) for (const floor of [0, 2]) { // lifted by 5 mm: still closed, and larger by exactly that
    const o = { ...OPT, look, floor }, up = { ...o, lift: 5 }, v = (x) => volume(unpack(core(pack(d, x)))), what = `${name}, ${look}, floor ${floor}, lifted`;
    assert.equal(unpack(core(pack(d, up, 'stl'))).open, 0, what + ': open edges'); near(v(up) - v(o), a.cells * 5, 2e-3, what + ': volume');
  }
});
const MORE = [{ look: 'hollows' }, { look: 'hollows', floor: 0, wall: 4 }, { look: 'raised', wall: 5 }, { look: 'raised', floor: 0, rise: 12, highest: 'side' }, { look: 'raised', rise: 6, highest: 'middle' }, { look: 'pebbles', rise: 9, highest: 'inside' }, { look: 'skyline', highest: 'hills', wall: 6 }, { look: 'skyline', highest: 'around', floor: 0 }, { look: 'facets', tilt: 'out', bend: 'bowl', bent: 20 }, { look: 'raised', floor: 0, bend: 'bowl', bent: 30 }, { look: 'pebbles', bend: 'fold', bent: 25 }, { look: 'hollows', bend: 'wave', bent: 10 }, { look: 'raised', bend: 'arch', bent: -9, wall: 3 }];
for (const [name, d] of Object.entries(designs)) test(name + ', bent, sloped, with a rim', () => { for (const m of MORE) { const o = { ...OPT, amount: 5, ...m }, s = unpack(core(pack(d, o, 'stl'))), what = name + ' ' + JSON.stringify(m); assert.equal(s.open, 0, what); assert.ok(volume(unpack(core(pack(d, o)))) > 0, what); } });
test('every point faces the way of its triangles', () => { for (const look of LOOKS) { const { pos: p, nor, idx } = unpack(core(pack(base, { ...OPT, look }))), v = (i) => [0, 1, 2].map((e) => p[i * 3 + e]); for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => v(idx[t + k])), u = b.map((x, e) => x - a[e]), w = c.map((x, e) => x - a[e]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l > 1e-3) for (let k = 0; k < 3; k++) assert.ok([0, 1, 2].reduce((s, e) => s + n[e] / l * nor[idx[t + k] * 4 + e] / 127, 0) > 0.3, look + ' ' + t); } } });
test('a broken job gives a message', () => { for (const j of [new Uint8Array(3), new Uint8Array(200), pack(base, OPT).subarray(0, 4000)]) assert.throws(() => unpack(core(j)), Error); });
test('speed of the largest design', () => { for (const look of LOOKS) { const t = performance.now(), m = unpack(core(pack(designs.many, { ...OPT, look }))); console.log(look, m.idx.length / 3, 'triangles', Math.round(performance.now() - t), 'ms'); } });
