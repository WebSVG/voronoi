import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toSvg } from '../index.js';
import { check, edit, wear, work, colour, frameColour, toLink, fromLink, fromLibrary, libraryLink, toFile, fromFile } from '../../app/design.js';

const raw = JSON.parse(readFileSync(new URL('../../app/library/A01.json', import.meta.url))), butterfly = () => fromLibrary(raw, 'A01', { unit: 'mm' });
const UP = '#f08a3c', LOW = '#ffc83d';
// the colours of the cells above and below, without the body in the middle
const wings = (d) => { const c = colour(d), up = new Set(), low = new Set(); for (const { i } of work(d).cells) { const [x, y] = d.pts[i]; if (Math.abs(x - 0.5) > 0.1 && Math.abs(y - 0.5) > 0.12) (y < 0.5 ? up : low).add(c(i)); } return [[...up], [...low]]; };

test('the butterfly has orange wings above and yellow ones below', () => {
  const d = butterfly(); assert.deepEqual(wings(d), [[UP], [LOW]]);
  const svg = toSvg(work(d), { w: d.w, h: d.h, look: d.look, colour: colour(d), frame: frameColour(d) }); assert.ok(svg.includes(UP) && svg.includes(LOW));
});
test('the wings keep their colours with other cells, another size, in links and in files', () => {
  const d = butterfly();
  for (const n of [edit(d, { count: 90 }), edit(d, { follow: false }), edit(d, { w: 100, h: 71.25 }), edit(d, { look: 'pieces' }), edit(d, wear(d, 'honey', 'cells')), fromFile(toFile(d))]) assert.deepEqual(wings(n), [[UP], [LOW]]);
  const l = libraryLink(toLink(d)); assert.deepEqual(wings(fromLibrary(raw, l.ref, l.set)), [[UP], [LOW]]);
  const own = edit(d, { count: 60 }), back = fromLink(toLink(own)); assert.equal(own.lib, null); assert.ok(back); assert.deepEqual(back.parts, d.parts); assert.deepEqual(wings(back), [[UP], [LOW]]);
  assert.deepEqual(wings(edit(d, { palette: ['#000000', '#ffffff'] })), [['#000000'], ['#ffffff']]);
});
test('another outline or the colours of a pattern end them', () => {
  const d = butterfly(); assert.equal(edit(d, { shape: 'leaf' }).parts, null); assert.equal(edit(d, wear(d, 'honey')).parts, null); assert.equal(edit(d, wear(d, 'honey', 'colours')).parts, null);
});
test('links and files from before keep one colour, and wrong parts are left out', () => {
  assert.deepEqual(wings(fromLibrary(raw, 'A01', { tint: UP, look: 'both' })), [[UP], [UP]]); // a link from 28 December 2026
  const green = fromLibrary(raw, 'A01', { tint: '#00ff00', palette: null, mix: null }); assert.deepEqual(wings(green), [['#00ff00'], ['#00ff00']]);
  for (const parts of [[0, 1], [0, 0, 1, 1, 0, 0, 2], [0, 0, 1, 1, 0, 0, -1], 'x']) assert.equal(check({ ...raw, parts }).parts, null);
  assert.equal(check({ ...raw, palette: null }).parts, null);
});
