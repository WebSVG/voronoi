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

test('cells fill the outline exactly, whatever its shape', () => {
  for (const [name, region] of Object.entries(SHAPES)) for (const seed of [1, 2, 3, 4, 5]) {
    const { pts, x1, y1 } = place(region, 40, { seed });
    assert.equal(pts.length, 40);
    const sum = E.voronoi(pts, x1, y1).reduce((s, c) => s + E.regionArea(E.clipToRegion(c, region)), 0);
    near(sum, E.regionArea(region), E.regionArea(region) * 1e-6, name);
  }
});

test('inset keeps the exact distance', () => {
  near(E.regionArea(E.inset(SHAPES.rect, 5)), 190 * 110, 1e-6);
  const c = E.outline('round', 100, 100); near(E.regionArea(E.inset(c, 10)), Math.PI * 1600, 2);
  for (const [name, region] of Object.entries(SHAPES)) for (const d of [0.5, 4, 9, 14]) {
    const got = E.inset(region, d), b = E.bounds(region), edges = region.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]])), rnd = E.random(9);
    const dist = (p) => Math.min(...edges.map(([a, q]) => { const dx = q[0] - a[0], dy = q[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); }));
    for (let i = 0; i < 1500; i++) {
      const p = [b.x0 + rnd() * b.w, b.y0 + rnd() * b.h], real = E.inside(p, region) ? dist(p) : -1;
      if (Math.abs(real - d) < 0.1) continue; // too close to the edge to judge
      assert.equal(E.inside(p, got), real > d, `${name} inset ${d} at ${p}`);
    }
  }
});

test('bars have the width that was asked for', () => {
  const pts = [[50, 50], [150, 50]], [a, b] = E.voronoi(pts, 200, 100, 6);
  near(Math.min(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])), 6, 1e-9);
});

test('the grid search finds the same cells as checking every pair', () => {
  const rnd = E.random(5), pts = Array.from({ length: 300 }, () => [rnd() ** 3 * 200, rnd() * 120]);
  const cells = E.voronoi(pts, 200, 120);
  for (let i = 0; i < 4000; i++) {
    const p = [rnd() * 200, rnd() * 120]; let best = 0; pts.forEach((q, j) => { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(pts[best][0] - p[0], pts[best][1] - p[1])) best = j; });
    assert.ok(E.inside(p, [cells[best]]), 'point is in the cell of its nearest centre');
  }
});
