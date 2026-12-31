// The core as WebAssembly with real designs of the editor: every solid has to be closed and to have the right volume.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { check, edit, work } from '../../app/design.js'; import { regionArea, toPoints } from '../../engine/index.js';
import { pack, unpack, wasmCore, solid, LOOKS } from '../../3d/job.js';
const at = (p) => new URL('../../' + p, import.meta.url), core = await wasmCore(readFileSync(at('3d/core.wasm')));
const OPT = { look: 'raised', floor: 2, amount: 8, highest: 'middle', seed: 1 };
const volume = (p) => { let v = 0; for (let k = 0; k < p.length; k += 9) v += p[k] * (p[k + 4] * p[k + 8] - p[k + 5] * p[k + 7]) - p[k + 1] * (p[k + 3] * p[k + 8] - p[k + 5] * p[k + 6]) + p[k + 2] * (p[k + 3] * p[k + 7] - p[k + 4] * p[k + 6]); return v / 6; };
const areas = (d) => { const o = work(solid(d)); return { all: regionArea(o.region), cells: o.cells.reduce((s, c) => s + Math.abs(regionArea(c.paths.map((p) => toPoints(p, 0.02)))), 0) }; };
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t * Math.abs(b) + 1e-3, `${m}: ${a} instead of ${b}`);

const base = check({}), designs = { first: base, round: edit(base, { shape: 'round', count: 120 }), many: edit(base, { count: 1000 }), 'no gap': edit(base, { gap: 0, rim: 0 }), sharp: edit(base, { round: 0 }), 'very round': edit(base, { round: 100, gap: 1 }), 'large': edit(base, { w: 3000, h: 2000 }), 'tiny': edit(base, { w: 20, h: 10, gap: 0.3, rim: 0.3, count: 12 }) };
for (const f of readdirSync(at('app/library')).filter((x) => /^[A-Z]\d\d[a-z]?\.json$/.test(x))) designs[f] = check(JSON.parse(readFileSync(at('app/library/' + f))));
for (const [name, d] of Object.entries(designs)) test(name, () => {
  const a = areas(d);
  for (const look of LOOKS) for (const floor of [0, 2]) {
    const o = { ...OPT, look, floor }, m = unpack(core(pack(d, o))), s = unpack(core(pack(d, o, 'stl'))), v = volume(m.pos), what = `${name}, ${look}, floor ${floor}`;
    assert.equal(s.open, 0, what + ': open edges'); assert.ok(v > 0, what + ': volume ' + v); assert.ok(m.pos.every(Number.isFinite) && m.nor.every(Number.isFinite), what);
    assert.ok(Math.min(...[0, 1, 2].map((k) => m.pos.reduce((l, z, i) => i % 3 === 2 && z < l ? z : l, 1e9))) === 0, what + ': stands on 0');
    if (look === 'raised') near(v, a.all * floor + (a.all - a.cells) * 8, 2e-3, what + ': volume');
    if (look === 'skyline') assert.ok(v >= a.all * floor + a.cells * 1 && v <= a.all * floor + a.cells * 9 + 1, what + ': volume ' + v);
  }
  for (const look of LOOKS.slice(1)) for (const floor of [0, 2]) { // lifted by 5 mm: still closed, and larger by exactly that
    const o = { ...OPT, look, floor }, up = { ...o, lift: 5 }, v = (x) => volume(unpack(core(pack(d, x))).pos), what = `${name}, ${look}, floor ${floor}, lifted`;
    assert.equal(unpack(core(pack(d, up, 'stl'))).open, 0, what + ': open edges'); near(v(up) - v(o), a.cells * 5, 2e-3, what + ': volume');
  }
});
test('a broken job gives a message', () => { for (const j of [new Uint8Array(3), new Uint8Array(200), pack(base, OPT).subarray(0, 4000)]) assert.throws(() => unpack(core(j)), Error); });
test('speed of the largest design', () => { for (const look of LOOKS) { const t = performance.now(), m = unpack(core(pack(designs.many, { ...OPT, look }))); console.log(look, m.part.length, 'triangles', Math.round(performance.now() - t), 'ms'); } });
