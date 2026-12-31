import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SKINS, placeSkin, outline, mapRings, inside } from '../index.js';
import { check, edit, region, work, colour, toLink, fromLink, toFile, fromFile, fromLibrary, wear, frameColour } from '../../app/design.js';

const cat = JSON.parse(readFileSync(new URL('../../app/library/A05.json', import.meta.url)));
const places = { box: [outline('rect', 200, 120), 200, 120], leaf: [outline('leaf', 90, 200), 90, 200], cat: [mapRings(cat.custom.rings, ([x, y]) => [x * 110, y * 153]), 110, 153] };

test('each pattern fills each outline with about the number asked for, the same each time', () => {
  for (const [name, [r, w, h]] of Object.entries(places)) for (const s of SKINS) for (const count of [40, 200]) {
    const a = placeSkin({ skin: s.id, region: r, w, h, count, seed: 5 }), n = a.filter((p) => inside(p, r)).length;
    assert.ok(a.flat().every(Number.isFinite)); assert.ok(Math.abs(n - count) <= count * 0.2, `${s.id} on ${name}: ${n} for ${count}`);
    assert.deepEqual(a, placeSkin({ skin: s.id, region: r, w, h, count, seed: 5 }));
  }
});
test('a pattern leaves outline and size alone, and a palette colour goes to each cell', () => {
  const d = check({ shape: 'leaf' });
  for (const s of SKINS) { const n = edit(d, wear(d, s.id)); assert.deepEqual([n.shape, n.w, n.h, n.look], [d.shape, d.w, d.h, d.look]); const c = colour(n); assert.ok(work(n).cells.length > 20); assert.ok(work(n).cells.every((x) => s.col.includes(c(x.i)))); }
  const cells = edit(d, wear(d, 'giraffe', 'cells')), col = edit(d, wear(d, 'giraffe', 'colours'));
  assert.equal(cells.palette, null); assert.notDeepEqual(cells.pts, d.pts); assert.equal(col.pts, d.pts); assert.ok(col.palette);
});
test('another outline gets new cells', () => {
  const d = check({}), n = edit(d, { shape: 'round' }); let same = 0; for (const p of n.pts) same += d.pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-6);
  assert.equal(same, 0); assert.equal(n.count, d.count);
});
test('patterns survive a link and a file', () => {
  for (const s of SKINS) { const d = check({}), n = edit(d, wear(d, s.id)); for (const back of [fromLink(toLink(n)), fromFile(toFile(n))]) { assert.equal(back.skin, s.id); assert.equal(back.count, n.count); assert.deepEqual(back.palette, n.palette); assert.equal(back.pts.length, n.pts.length); assert.equal(work(back).cells.length, work(n).cells.length); } }
});
test('older designs look as before: pieces with a frame colour are now both', () => {
  const old = (o) => btoa(JSON.stringify(o));
  assert.equal(fromLink(old({ look: 'pieces', frame: '#112233' })).look, 'both');
  assert.deepEqual([fromLink(old({ look: 'pieces', frame: '#ffffff' })).look, fromLink(old({ look: 'pieces', frame: '#ffffff' })).frame], ['pieces', null]);
  assert.equal(fromLink(toLink({ ...check({}), frame: '#112233' })).look, 'pieces');
  assert.equal(fromLibrary({ ...cat, look: 'pieces' }, 'A05').look, 'both');
  assert.notEqual(frameColour(check({}), true), frameColour(check({}), false));
});
test('nothing unknown is taken from a link', () => { const d = check({ skin: 'x', mix: 7, palette: ['red', '#112233'] }); assert.deepEqual([d.skin, d.mix, d.palette], [null, null, null]); });
