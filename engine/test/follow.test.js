import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import * as E from '../index.js';
import { check, edit, region, work, toLink, fromLink, fromLibrary, libraryLink, toFile, fromFile } from '../../app/design.js';
import { LIST } from '../../app/library/list.js';

const ring = E.cleanRegion([E.outline('round', 160, 160)[0], E.outline('round', 60, 60)[0].map(([x, y]) => [x + 45, y + 60])]);
const lib = (ref) => JSON.parse(readFileSync(new URL(`../../app/library/${ref}.json`, import.meta.url)));

test('follow: the exact number, inside, and the same again', () => {
  for (const [name, r] of [['rect', E.outline('rect', 200, 120)], ['round', E.outline('round', 200, 120)], ['leaf', E.outline('leaf', 200, 120)], ['thin', E.outline('rect', 300, 5)], ['ring', ring]]) for (const count of [2, 3, 8, 60, 61, 250]) {
    const p = E.follow({ region: r, count, seed: 5 }); assert.equal(p.length, count, `${name} ${count}`);
    assert.ok(p.every((q) => E.inside(q, r)), `${name} ${count} outside`); assert.equal(new Set(p.map(String)).size, count, `${name} ${count} twice`);
    assert.deepEqual(E.follow({ region: r, count, seed: 5 }), p);
  }
});

test('follow: small at the edge, and mirrored when the outline is', () => {
  const r = E.outline('round', 200, 200), p = E.follow({ region: r, count: 120 }), far = (q) => 100 - Math.hypot(q[0] - 100, q[1] - 100);
  const room = (q) => Math.min(...p.filter((o) => o !== q).map((o) => Math.hypot(o[0] - q[0], o[1] - q[1]))), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
  assert.ok(mean(p.filter((q) => far(q) > 40).map(room)) > 1.4 * mean(p.filter((q) => far(q) < 12).map(room)));
  for (const q of p) assert.ok(p.some((o) => Math.hypot(200 - q[0] - o[0], q[1] - o[1]) < 0.01));
});

test('follow: kept centres stay', () => {
  const r = E.outline('rect', 200, 120), keep = E.follow({ region: r, count: 50 }), more = E.follow({ region: r, count: 58, keep }), less = E.follow({ region: r, count: 45, keep });
  assert.equal(more.length, 58); assert.deepEqual(more.slice(0, 50), keep); assert.equal(less.length, 45); assert.ok(less.every((q) => keep.some((o) => String(o) === String(q))));
});

test('follow: stays quick', () => { const t = performance.now(); E.follow({ region: E.outline('rect', 300, 200), count: 1000 }); assert.ok(performance.now() - t < 6000); });

test('designs that follow the outline survive links and files, also imported ones', () => {
  const custom = { name: 'x', rings: E.mapRings(ring, ([x, y]) => [x / 160, y / 160]) };
  for (const count of [60, 900]) { const d = edit(check({ shape: 'custom', custom, w: 160.123, h: 160.123 }), { follow: true, count }), n = fromLink(toLink(d)); assert.equal(n.pts.length, count); n.pts.forEach((p, i) => assert.ok(Math.hypot(p[0] - d.pts[i][0], p[1] - d.pts[i][1]) < 2e-4)); }
  const d = edit(check({}), { follow: true }), f = fromFile(toFile(d)); assert.deepEqual(f.pts, d.pts); assert.equal(f.follow, true);
  assert.equal(edit(f, { count: 70 }).pts.length, 70); assert.equal(check({}).follow, false);
});

test('every design of the library opens, has a picture, and fits in a link', () => {
  assert.ok(LIST.length >= 20); assert.equal(new Set(LIST.map((x) => x.ref)).size, LIST.length);
  assert.equal(readdirSync(new URL('../../app/library/', import.meta.url)).length, 2 * LIST.length + 2);
  for (const { ref, title, use, story } of LIST) {
    assert.ok(title && use && story); assert.match(readFileSync(new URL(`../../app/library/${ref}.svg`, import.meta.url), 'utf8'), /^<svg[^]*<\/svg>\n$/);
    const d = fromLibrary(lib(ref), ref); assert.equal(d.lib, ref); assert.ok(work(d).cells.length > 5, ref);
    const o = { h: d.h, w: d.w, look: d.look, colour: () => d.tint }; assert.doesNotMatch(E.toSvg(work(d), o) + E.toDxf(work(d), o), /NaN|undefined|Infinity/);
    const own = edit(d, { gap: 3, w: d.w * 2, h: d.h * 2 }), t = toLink(own), l = libraryLink(t); assert.ok(t.length < 1200, ref); assert.equal(l.ref, ref);
    const n = fromLibrary(lib(ref), l.ref, l.set); for (const k of ['w', 'h', 'gap', 'rim', 'round', 'look', 'tint', 'frame', 'colours', 'pts']) assert.deepEqual(n[k], own[k], ref + k);
    assert.equal(edit(d, { pts: d.pts.slice(1), count: d.count - 1 }).lib, null); assert.equal(check(JSON.parse(JSON.stringify(d))).lib, ref);
  }
  const a = fromLibrary(lib('A05'), 'A05'), b = edit(a, { count: 100 }); assert.equal(b.pts.length, 100); assert.equal(b.lib, null); assert.ok(b.pts.every(([u, v]) => E.inside([u * b.w, v * b.h], region(b))));
  assert.equal(libraryLink(toLink(check({}))), null);
});
