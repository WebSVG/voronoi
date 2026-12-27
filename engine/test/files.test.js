import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../index.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not within ${tol} of ${b}`);
const star = (n, r0, r1, cx, cy) => Array.from({ length: 2 * n }, (_, i) => { const a = i * Math.PI / n, r = i % 2 ? r0 : r1; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const SHAPES = {
  rect: E.outline('rect', 200, 120), round: E.outline('round', 200, 120), arch: E.outline('arch', 200, 120), leaf: E.outline('leaf', 200, 120),
  star: E.cleanRegion([star(6, 30, 60, 60, 60)]),
  ring: E.cleanRegion([E.outline('round', 160, 160)[0], E.outline('round', 60, 60)[0].map(([x, y]) => [x + 45, y + 60])]),
  comb: E.cleanRegion([[[0, 0], [200, 0], [200, 120], [160, 120], [160, 30], [120, 30], [120, 120], [80, 120], [80, 30], [40, 30], [40, 120], [0, 120]]])
};
const place = (region, count, o = {}) => { const b = E.bounds(region); return { ...b, pts: E.scatter({ region, w: b.x1, h: b.y1, count, ...o }) }; };

test('SVG states the size in mm and uses 96 units per inch', () => {
  const d = { shape: 'rect', w: 254, h: 127, look: 'frame', round: 50, gap: 3, rim: 4, pts: [[0.2, 0.5], [0.5, 0.4], [0.8, 0.5]] }, svg = E.toSvg(E.pattern(d), d);
  assert.match(svg, /width="254mm" height="127mm" viewBox="0 0 960 480"/);
  const back = E.joinParts(E.readSvg(svg).parts); near(back.w, 254, 0.01); near(back.h, 127, 0.01);
});

test('DXF is in mm, closed and complete', () => {
  const d = { shape: 'round', w: 100, h: 80, look: 'frame', round: 50, gap: 3, rim: 4, pts: [[0.3, 0.5], [0.5, 0.3], [0.7, 0.6]] }, out = E.pattern(d), dxf = E.toDxf(out, d), l = dxf.trim().split('\r\n');
  assert.equal(l.length % 2, 0); assert.equal(l.at(-1), 'EOF');
  const pairs = []; for (let i = 0; i < l.length; i += 2) pairs.push([l[i], l[i + 1]]);
  assert.equal(pairs.filter((p) => p[1] === 'POLYLINE').length, 1 + out.cells.length);
  assert.equal(pairs.filter((p) => p[1] === 'SEQEND').length, 1 + out.cells.length);
  const xs = pairs.filter((p) => p[0] === '10').map((p) => +p[1]); near(Math.max(...xs), 100, 0.01);
});

test('imports groups, transforms, basic shapes, holes and units', () => {
  const r = E.readSvg(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "b">]><svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 200 100">
    <defs><rect width="999" height="999"/></defs><!-- <rect width="5" height="5"/> -->
    <g transform="translate(10 0)"><g transform="scale(2)"><rect id="plate" width="80" height="40"/></g><circle cx="80" cy="40" r="20"/></g>
    <g style="display:none"><rect width="200" height="100"/></g><text>hello</text></svg>`);
  assert.deepEqual(r.parts.map((p) => p.name), ['plate', 'circle']); assert.deepEqual(r.ignored, ['text']);
  near(E.regionArea(r.parts[0].region), 80 * 40, 1e-6);
  const j = E.joinParts(r.parts); near(j.w, 80, 1e-6); assert.equal(j.rings.length, 2);
  near(E.regionArea(j.rings) * j.w * j.h, 3200 - Math.PI * 100, 0.5);
});

test('reads the path language', () => {
  const a = (d) => E.pathToRings(d, 0.001).reduce((s, r) => s + Math.abs(E.area(r)), 0);
  near(a('M0 0h10v10h-10z'), 100, 1e-9); near(a('m1,1 10,0 0,10 -10,0z m20 0 5 0 0 5z'), 112.5, 1e-9);
  near(a('M10 0A10 10 0 1 1-10 0 10 10 0 1 1 10 0Z'), Math.PI * 100, 0.1); near(a('M10 0a10 10 0 11-20 0 10 10 0 1120 0z'), Math.PI * 100, 0.1);
  near(a('M0 0Q5 10 10 0Z'), 100 / 3, 0.02); near(a('M0 0C0 10 10 10 10 0S20-10 20 0Z'), 0 + a('M0 0C0 10 10 10 10 0S20-10 20 0Z'), 1e-9);
});

test('works with the sample files of the old editor', () => {
  for (const f of ['circle', 'circle_big', 'cell', 'giraffe']) {
    const { parts } = E.readSvg(readFileSync(new URL(`../../classic/data/${f}.svg`, import.meta.url), 'utf8')), j = E.joinParts(parts);
    assert.ok(j, f);
    const region = E.mapRings(j.rings, ([x, y]) => [x * j.w, y * j.h]);
    for (const rim of [0, 1, 3]) {
      const inner = E.inset(region, rim), pts = E.scatter({ region, w: j.w, h: j.h, count: 60 });
      const sum = E.voronoi(pts, j.w, j.h).reduce((s, c) => s + E.regionArea(E.clipToRegion(c, inner)), 0);
      near(sum, E.regionArea(inner), E.regionArea(inner) * 1e-4, `${f} rim ${rim}`);
    }
  }
});

test('imports a file with layers and groups, as Inkscape writes it (issue 31)', () => {
  const { parts, ignored } = E.readSvg(readFileSync(new URL('./data/inkscape-layers.svg', import.meta.url), 'utf8')), j = E.joinParts(parts);
  assert.deepEqual(parts.map((p) => p.name), ['plate', 'hole']); assert.deepEqual(ignored, []);
  near(j.w, 80, 0.01); near(j.h, 80, 0.01); assert.equal(j.rings.length, 2);
  const region = E.mapRings(j.rings, ([x, y]) => [x * j.w, y * j.h]); assert.equal(E.inside([40, 40], region), false); assert.equal(E.inside([10, 40], region), true);
});

test('every piece keeps its colour in the SVG (issue 33)', () => {
  const d = { shape: 'rect', w: 200, h: 120, look: 'pieces', round: 50, gap: 3, rim: 4, pts: [[0.2, 0.5], [0.5, 0.4], [0.8, 0.5]] }, own = ['#aa0000', '#00aa00', '#0000aa'];
  const svg = E.toSvg(E.pattern(d), { ...d, colour: (i) => own[i] });
  own.forEach((c, i) => assert.match(svg, new RegExp(`id="piece-${i + 1}" fill="${c}"`)));
});

test('a frame colour is saved, below pieces as a shape of its own and only when it is asked for', () => {
  const d = { shape: 'rect', w: 100, h: 60, look: 'pieces', gap: 3, rim: 4, round: 0, pts: [[0.25, 0.5], [0.75, 0.5]] }, out = E.pattern(d);
  assert.ok(!E.toSvg(out, d).includes('id="frame"'));
  const svg = E.toSvg(out, { ...d, frame: '#204060' });
  assert.equal(svg.match(/<path id="frame" fill="#204060"/g).length, 1);
  assert.ok(svg.indexOf('id="frame"') < svg.indexOf('id="pieces"'), 'the frame lies below the pieces');
  const f = { ...d, look: 'frame' }, one = E.pattern(f);
  assert.ok(E.toSvg(one, f).includes('id="frame" fill="#000"') && E.toSvg(one, { ...f, frame: '#204060' }).includes('id="frame" fill="#204060"'));
  assert.ok(!E.toSvg(E.pattern({ ...d, look: 'lines' }), { ...d, look: 'lines', frame: '#204060' }).includes('#204060'));
});
