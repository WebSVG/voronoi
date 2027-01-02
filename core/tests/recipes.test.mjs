import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { pack, unpack, wasmCore, room } from '../../3d/job.js'; import { check, edit, FLAT, sizesOf, allOf, toFile, fromFile } from '../../app/design.js'; import { OBJECTS, GROUPS, ABOVE, bodyOf, groupOf, wideOf } from '../../app/objects.js'; import { RECIPES, FEW, CELLS, solidFor, cellsOf } from '../../app/recipes.js';
const core = await wasmCore(readFileSync(new URL('../../3d/core.wasm', import.meta.url))), made = (r, more = {}) => edit(check({}), { count: cellsOf(r), solid: { ...FLAT, ...solidFor(r), ...more } });
const size = ({ pos }) => { let x = 0, z = 0; for (let i = 0; i < pos.length; i += 3) { x = Math.max(x, Math.abs(pos[i])); z = Math.max(z, pos[i + 2]); } return [2 * x, z]; };
const volume = ({ pos, idx }) => { let v = 0; const p = (i) => [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [p(idx[i]), p(idx[i + 1]), p(idx[i + 2])]; v += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };

test('every recipe says only what exists', () => {
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length);
  for (const g in GROUPS) { assert.ok(OBJECTS[GROUPS[g].of], g); if (g !== 'ball') assert.ok(RECIPES.some((r) => r.id.startsWith(g + '/')) && FEW[g] && CELLS[g], g); }
  for (const r of RECIPES) {
    const g = r.id.split('/')[0], dims = OBJECTS[GROUPS[g].of].dims, d = made(r); assert.match(r.id, /^[a-z]+\/[a-z0-9-]+$/); assert.ok(r.t);
    for (const k in r.dims) { const l = dims.find((x) => x[0] === k); assert.ok(l && r.dims[k] >= l[2] && r.dims[k] <= l[3], `${r.id} ${k}`); }
    for (const k of r.few || FEW[g]) assert.ok(dims.some((x) => x[0] === k), `${r.id} ${k}`);
    assert.equal(d.solid.made, r.id); assert.equal(groupOf(d.solid), g); assert.equal(fromFile(toFile(d)).solid.made, r.id);
  }
});
test('every recipe is closed and as large as it says', () => {
  for (const r of RECIPES.filter((r) => !r.id.startsWith('animal/'))) { const d = made(r), m = unpack(core(pack(d))), [x, z] = size(m), out = d.solid.net === 'open' ? 0 : 2 * d.solid.puff; assert.equal(unpack(core(pack(d, 'stl', 0.1))).open, 0, r.id); assert.ok(volume(m) > 0, r.id); assert.ok(Math.abs(z - sizesOf(d.solid).h) < 0.1, `${r.id} high ${z}`); if (!(sizesOf(d.solid).above > 1)) assert.ok(x > wideOf(d.solid.object, allOf(d.solid)) - 1 && x < wideOf(d.solid.object, allOf(d.solid)) + out * 1.6 + 1, `${r.id} wide ${x}`); }
});
test('with a second net or foam it stays closed', () => { for (const r of RECIPES.filter((r, i) => i % 3 === 1 && !r.id.startsWith('animal/'))) for (const inside of ['double', 'foam']) { const d = made(r, { net: 'open', inside, twin: 30 }); assert.equal(unpack(core(pack(d, 'stl', 0.2))).open, 0, `${r.id} ${inside}`); } });
test('from above: every kind at its limits is closed, and the wall is as thick as asked for', () => {
  for (const object of ['vase', 'lamp', 'pot']) for (let above = 1; above < ABOVE.length; above++) for (const [many, strong, twist] of [[3, 100, 0], [24, 100, 360], [5, 50, -90]]) for (const net of ['open', 'pebbles']) {
    const d = edit(check({}), { count: 50, solid: { ...FLAT, object, net, dims: { [object]: { above, many, strong, twist } } } }), what = [object, above, many, strong, twist, net].join(' '); assert.equal(unpack(core(pack(d, 'stl', 0.2))).open, 0, what); assert.ok(volume(unpack(core(pack(d)))) > 0, what);
  }
  // a closed tube: its volume by its length around is its thickness
  for (let above = 0; above < ABOVE.length; above++) { const wall = 2, m = { h: 100, top: 100, low: 100, above, many: 6 }, d = edit(check({}), { count: 40, solid: { ...FLAT, object: 'lamp', net: 'hollows', puff: 0.5, wall, dims: { lamp: m } } }), full = volume(unpack(core(pack(d)))), thick = full / (Math.PI * bodyOf('lamp', sizesOf(d.solid))[0] * 100); assert.ok(thick > 1.3 && thick < 2.1, `${ABOVE[above]} ${thick}`); }
});
test('a box has rooms as large as it says, and walls between them', () => {
  for (const edge of [1, 30]) for (const [nx, ny] of [[1, 1], [4, 3], [12, 1]]) for (const net of ['open', 'raised']) {
    const m = { nx, ny, rx: 15.2, ry: 20, h: 40, in: 80, thin: 1.2, edge }, d = edit(check({}), { count: 90, solid: { ...FLAT, object: 'box', net, puff: 1, wall: 2, dims: { box: m } } }), { pos, runs } = unpack(core(pack(d))), what = [edge, nx, ny, net].join(' '); assert.equal(unpack(core(pack(d, 'stl'))).open, 0, what);
    const [x] = size({ pos }); assert.ok(Math.abs(x - (nx * 15.2 + (nx - 1) * 1.2 + 4 + (net === 'raised' ? 2 : 0))) < 0.3, `${what} ${x}`);
    // no point of any wall is inside a room, above its floor and away from its corners. The edge of a long box is found in steps of half a degree, so a small corner can be 0.4 mm off.
    const half = [(nx * 15.2 + (nx - 1) * 1.2) / 2, (ny * 20 + (ny - 1) * 1.2) / 2]; for (let i = 0; i < pos.length; i += 3) { if (pos[i + 2] < 2.1) continue; const near = [0, 1].map((k) => { const s = [15.2, 20][k], p = ((pos[i + k] + half[k]) % (s + 1.2) + s + 1.2) % (s + 1.2); return Math.abs(pos[i + k]) > half[k] ? -1 : Math.min(p, s - p); }); assert.ok(Math.min(...near) < 0.5 || (edge > 0 && Math.min(...near) < 2.3), `${what}: ${near} at ${pos.slice(i, i + 3)}`); }
  }
});
test('only round objects are STEP files, and the others say so', () => { const at = (above) => edit(check({}), { solid: { ...FLAT, object: 'lamp', dims: { lamp: { above } } } }); assert.ok(unpack(core(pack(at(0), 'step'))).faces > 10); assert.throws(() => unpack(core(pack(at(2), 'step'))), /round/); });
test('a recipe of another object does not count', () => { const d = check({ v: 2, solid: { ...FLAT, object: 'vase', made: 'bowl/bowl' } }); assert.equal(d.solid.made, null); assert.equal(groupOf(d.solid), 'vase'); assert.equal(check({ v: 2, solid: { ...FLAT, object: 'lamp', made: 'hang/<b>' } }).solid.made, null); });
