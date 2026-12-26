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

test('the same number gives the same pattern, and density makes cells smaller', () => {
  const o = { region: SHAPES.rect, w: 200, h: 120, count: 80, seed: 7 };
  assert.deepEqual(E.scatter(o), E.scatter(o));
  assert.ok(E.scatter({ ...o, density: 'left' }).filter((p) => p[0] < 100).length > 50);
  const picture = { w: 2, h: 1, data: [255, 0] };
  assert.ok(E.scatter({ ...o, density: 'picture', picture }).filter((p) => p[0] > 100).length > 50);
  const keep = E.scatter({ ...o, count: 10 }); assert.deepEqual(E.scatter({ ...o, count: 12, keep }).slice(0, 10), keep);
});

test('designs in every look, with openings inside the rim', () => {
  for (const shape of ['rect', 'round', 'arch', 'leaf']) for (const look of ['frame', 'pieces', 'lines']) for (const round of [0, 60, 100]) {
    const region = E.outline(shape, 200, 120), pts = E.scatter({ region, w: 200, h: 120, count: 60 }).map(([x, y]) => [x / 200, y / 120]);
    const d = { shape, w: 200, h: 120, look, round, gap: 3, rim: 4, pts }, out = E.pattern(d);
    if (look === 'lines') { assert.ok(out.lines.length > 60); continue; }
    assert.ok(out.cells.length > 50);
    const safe = E.inset(region, 3.6);
    for (const c of out.cells) for (const p of c.paths) for (const q of E.toPoints(p)) assert.ok(Number.isFinite(q[0]) && E.inside(q, safe), `${shape} ${look} ${round} ${q}`);
  }
});

test('stays quick with many cells', () => {
  const region = E.outline('round', 300, 300), t = performance.now(), pts = E.scatter({ region, w: 300, h: 300, count: 1000 }).map(([x, y]) => [x / 300, y / 300]);
  E.pattern({ shape: 'round', w: 300, h: 300, look: 'frame', round: 60, gap: 1, rim: 2, pts }); const ms = performance.now() - t;
  assert.ok(ms < 3000, `${ms} ms`);
});
