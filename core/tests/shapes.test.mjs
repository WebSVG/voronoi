// The core as WebAssembly with real designs of the editor: every solid has to be closed and to have the right volume.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
import { check, edit, work, wear, climbs, colour, FLAT, ONE3 } from '../../app/design.js'; import { regionArea, toPoints } from '../../engine/index.js'; import { SKINS } from '../../engine/skins.js';
import { pack, unpack, wasmCore, solid } from '../../3d/job.js';
const at = (p) => new URL('../../' + p, import.meta.url), core = await wasmCore(readFileSync(at('3d/core.wasm')));
const OPT = { ...FLAT }, wear3 = (d, o) => ({ ...d, solid: { ...OPT, ...o } });
const volume = ({ pos: p, idx }) => { let v = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3]; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return v / 6; };
const areas = (d) => { const o = work(solid(d)); return { all: regionArea(o.region), cells: o.cells.reduce((s, c) => s + Math.abs(regionArea(c.paths.map((p) => toPoints(p, 0.02)))), 0) }; };
const near = (a, b, t, m) => assert.ok(Math.abs(a - b) <= t * Math.abs(b) + 1e-3, `${m}: ${a} instead of ${b}`);

const base = check({}), designs = { first: base, round: edit(base, { shape: 'round', count: 120 }), many: edit(base, { count: 1000 }), 'no gap': edit(base, { gap: 0, rim: 0 }), sharp: edit(base, { round: 0 }), 'very round': edit(base, { round: 100, gap: 1 }), 'large': edit(base, { w: 3000, h: 2000 }), 'tiny': edit(base, { w: 20, h: 10, gap: 0.3, rim: 0.3, count: 12 }) };
for (const f of readdirSync(at('app/library')).filter((x) => /^[A-Z]\d\d[a-z]?\.json$/.test(x))) designs[f] = check(JSON.parse(readFileSync(at('app/library/' + f))));
// each look for itself: closed, facing outwards, and of the right volume
const shape = (d, o) => unpack(core(pack(wear3(d, o)))), open = (d, o) => unpack(core(pack(wear3(d, o), 'stl'))).open;
for (const [name, d] of Object.entries(designs)) test(name, () => {
  const a = areas(d);
  for (const look of ONE3.look) for (const floor of [0, 2]) {
    const o = { look, floor, amounts: { [look]: 8 } }, m = shape(d, o), v = volume(m), what = `${name}, ${look}, floor ${floor}`;
    assert.equal(open(d, o), 0, what + ': open edges'); assert.ok(v > 0, what + ': volume ' + v); assert.ok(m.pos.every(Number.isFinite) && m.idx.every((v) => v < m.pos.length / 3) && m.runs.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) === m.pos.length / 3, what + ': numbers');
    if (look === 'raised') near(v, a.all * floor + (a.all - a.cells) * 8, 2e-3, what + ': volume');
    if (look === 'skyline') assert.ok(v >= a.all * floor + a.cells * 7.99 && v <= a.all * floor + a.cells * 8.3 + 1, what + ': volume ' + v);
    if (!['raised', 'hollows'].includes(look)) { const up = { ...o, lift: 5 }; assert.equal(open(d, up), 0, what + ', lifted: open edges'); near(volume(shape(d, up)) - v, a.cells * 5, 2e-3, what + ', lifted: volume'); }
  }
});

// every part of a design goes with every other one: relief, where it is highest, form, rim and floor in all mixes, on three small designs. Slow: run one relief per process with --test-name-pattern="pebbles: all mixes"
const small = { box: edit(base, { count: 14 }), ring: edit(check(JSON.parse(readFileSync(at('app/library/H04.json')))), { count: 24 }), parts: edit(check(JSON.parse(readFileSync(at('app/library/A01.json')))), { count: 30 }) };
for (const [name, d] of Object.entries(small)) for (const look of ONE3.look) test(`${name}, ${look}: all mixes`, () => {
  for (const high of ONE3.high) for (const form of ONE3.form) for (const edge of [0, 6]) for (const floor of [0, 2]) { const o = { look, high, form, edge, floor, bent: 25, climb: 9 }, what = JSON.stringify(o); assert.equal(open(d, o), 0, what); const m = shape(d, o); assert.ok(volume(m) > 0 && m.pos.every(Number.isFinite), what); }
});
// every pattern on every simple outline, each with another relief and form
test('all patterns on all simple outlines', () => { let k = 0; for (const p of SKINS) for (const s of ['rect', 'round', 'arch', 'leaf']) { const d = edit(edit(base, { shape: s }), wear(base, p.id)), o = { look: ONE3.look[k % 5], high: ONE3.high[k * 3 % 8], form: ONE3.form[k * 5 % 6], edge: k % 3 * 4, floor: k % 4, tilt: ONE3.tilt[k % 4], across: k % 2 > 0 }; k++; assert.equal(open(d, o), 0, p.id + ' ' + s + JSON.stringify(o)); } });
test('a bend is as high as it says, and level around an oval bowl', () => { for (const form of ONE3.form.slice(1)) { const z = (m) => { let lo = 1e9, hi = -1e9; for (let i = 2; i < m.pos.length; i += 3) { lo = Math.min(lo, m.pos[i]); hi = Math.max(hi, m.pos[i]); } return hi - lo; }; near(z(shape(designs.round, { look: 'raised', floor: 0, amounts: { raised: 1 }, form, bent: 40 })), 41, 0.03, form); } });
test('the ready designs are closed', async () => { const { READY } = await import('../../3d/ready.js'); for (const x of READY) { const from = x.from ? check({ ...JSON.parse(readFileSync(at(`app/library/${x.from}.json`))), shape: 'custom' }) : base, d = check(edit(from, { ...x.d, solid: x.solid })); assert.equal(unpack(core(pack(d, 'stl'))).open, 0, x.id); for (const k in x.solid) assert.deepEqual(d.solid[k], x.solid[k], x.id + ' ' + k); } });
// slivers are left out: three points almost in a line tilt with every small curve
test('every point faces the way of its triangles', () => { for (const look of ONE3.look) for (const form of ONE3.form) for (const high of ['level', 'hills']) { const { pos: p, nor, idx } = shape(base, { look, form, high }), v = (i) => [0, 1, 2].map((e) => p[i * 3 + e]); let far = 0; for (let t = 0; t < idx.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => v(idx[t + k])), u = b.map((x, e) => x - a[e]), w = c.map((x, e) => x - a[e]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n), long = Math.max(Math.hypot(...u), Math.hypot(...w), Math.hypot(...b.map((x, e) => x - c[e]))); if (l / long > 0.25) for (let k = 0; k < 3; k++) if ([0, 1, 2].reduce((s, e) => s + n[e] / l * nor[idx[t + k] * 4 + e] / 127, 0) <= 0) far++; } assert.equal(far, 0, [look, form, high].join(' ')); } });
// the colours of the page and the heights of the core follow the same rule, written once in JavaScript and once in Rust
test('colours climb as the shape does', () => { for (const [name, d0] of Object.entries(small)) for (const high of ONE3.high.slice(1)) { const o = { look: 'skyline', floor: 0, high, climb: 100, mixed: 0.3, seed: 3, amounts: { skyline: 1 } }, d = wear3({ ...d0, gap: 2, rim: 2 }, o), m = shape(d0 && { ...d0, gap: 2, rim: 2 }, o), of = climbs(d), top = new Map(); let k = 0; for (let r = 0; r < m.runs.length; r += 2) for (const end = k + m.runs[r + 1]; k < end; k++) top.set(m.runs[r], Math.max(top.get(m.runs[r]) ?? 0, m.pos[k * 3 + 2])); let far = 0; for (const c of work(d).cells) if (c.paths.length > 1) top.delete(c.i); assert.ok(top.size > 9); for (const [i, z] of top) far = Math.max(far, Math.abs((z - 1) / 100 - of.get(i))); assert.ok(far < 0.02, name + ' ' + high + ' ' + far); } });
test('low to high colours in every relief', () => { for (const look of ONE3.look) { const d = wear3(small.box, { look, high: 'edge', tone: 'climb' }), of = colour(d); assert.ok(new Set(work(d).cells.map((c) => of(c.i))).size > 5, look); } });
test('a broken job gives a message', () => { for (const j of [new Uint8Array(3), new Uint8Array(200), pack(base).subarray(0, 4000)]) assert.throws(() => unpack(core(j)), Error); });
test('speed of the largest design', () => { for (const look of ONE3.look) for (const form of ['flat', 'bowl']) { const t = performance.now(), m = shape(designs.many, { look, form }); console.log(look, form, m.idx.length / 3, 'triangles', Math.round(performance.now() - t), 'ms'); } });
