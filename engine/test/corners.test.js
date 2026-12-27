import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../index.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} is not within ${tol} of ${b}`);
const rect = E.outline('rect', 200, 120), cellsOf = (region, w, h, count, gap, rim, o = {}) => { const inner = E.inset(region, rim); return E.voronoi(E.scatter({ region, w, h, count, even: 1, ...o }), w, h, gap).filter((c) => c.length > 2).map((c) => E.clipToRegion(c, inner)).filter((r) => r.length); };
const gapTo = (p, rings) => { let m = Infinity; for (const r of rings) r.forEach((a, i) => { const b = r[(i + 1) % r.length], x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y))); m = Math.min(m, Math.hypot(a[0] + t * x - p[0], a[1] + t * y - p[1])); }); return m; };
// exact distance from a point to a path of lines and arcs
const pathGap = (p, cmds) => {
  let at = cmds[0].slice(-2), m = Infinity;
  for (const c of [...cmds.slice(1), ['L', ...cmds[0].slice(-2)]]) {
    const to = c.slice(-2);
    if (c[0] === 'A') { const [, r, x, y, w] = c, u = [at[0] - x, at[1] - y], v = [p[0] - x, p[1] - y], l = Math.hypot(...v), a = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); m = Math.min(m, a >= 0 && a <= w ? Math.abs(l - r) : Math.min(Math.hypot(p[0] - at[0], p[1] - at[1]), Math.hypot(p[0] - to[0], p[1] - to[1]))); }
    else if (Math.hypot(at[0] - to[0], at[1] - to[1]) > 1e-9) m = Math.min(m, gapTo(p, [[at, to]]));
    at = to;
  }
  return m;
};
// points along a path with the inward direction there
const along = (cmds) => {
  const out = []; let at = cmds[0].slice(-2);
  for (const c of [...cmds.slice(1), ['L', ...cmds[0].slice(-2)]]) {
    const to = c.slice(-2);
    if (c[0] === 'A') { const [, r, x, y, w] = c, a = Math.atan2(at[1] - y, at[0] - x); near(Math.hypot(at[0] - x, at[1] - y), r, 1e-6, 'arc start'); near(Math.hypot(to[0] - x, to[1] - y), r, 1e-6, 'arc end'); for (let i = 0; i <= 6; i++) { const v = [Math.cos(a + w * i / 6), Math.sin(a + w * i / 6)]; out.push([[x + r * v[0], y + r * v[1]], [-v[0], -v[1]]]); } }
    else { const l = Math.hypot(to[0] - at[0], to[1] - at[1]); if (l > 1e-6) for (const t of [0, 0.5, 1]) out.push([[at[0] + (to[0] - at[0]) * t, at[1] + (to[1] - at[1]) * t], [-(to[1] - at[1]) / l, (to[0] - at[0]) / l]]); }
    at = to;
  }
  return out;
};
const FINE = 1e-5;

test('a milling tool reaches every point of the edge without cutting outside, in any setting', () => {
  let seen = 0;
  for (const shape of ['rect', 'round', 'arch', 'leaf']) for (const amount of [0, 0.6, 1]) for (const seed of [4, 11]) {
    const tool = 6, r = tool / 2;
    for (const rings of cellsOf(E.outline(shape, 200, 120), 200, 120, 60, 3, 4, { seed })) for (const path of E.roundCell(rings, amount, r)) {
      seen++;
      for (const [p, n] of along(path)) {
        assert.ok(E.inside(p, rings) || gapTo(p, rings) < 1e-6, `${shape} ${amount}: ${p} is outside the cell`);
        const c = [p[0] + n[0] * r, p[1] + n[1] * r]; assert.ok(pathGap(c, path) > r - 1e-6, `${shape} ${amount}: the tool does not fit at ${p}`);
      }
      for (const c of path) if (c[0] === 'A') assert.ok(c[1] >= r - 1e-9);
    }
  }
  assert.ok(seen > 1000);
});

test('no kinks: every line and arc continues in the direction of the one before', () => {
  for (const amount of [0.2, 0.6, 1]) for (const rings of cellsOf(rect, 200, 120, 80, 3, 4)) for (const path of E.roundCell(rings, amount)) {
    const e = along(path); // the inward direction may only change along an arc
    e.forEach(([p, n], i) => { const [q, m] = e[(i + 1) % e.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) assert.ok(n[0] * m[0] + n[1] * m[1] > 1 - 1e-9, `kink at ${p}`); });
  }
});

test('a corner cut off by a tiny side becomes round as well', () => {
  const cell = [[0, 0], [30, 0], [30, 19.9], [29.9, 20], [0, 20]]; // the case of a cell with a sharp looking corner
  const tight = (p) => Math.min(...p.filter((c) => c[0] === 'A').map((c) => c[1]));
  assert.ok(tight(E.roundCell([cell], 0.6)[0]) > 1.7); near(E.area(E.toPoints(E.roundCell([cell], 0.6)[0], FINE)), E.area(E.toPoints(E.roundCell([[[0, 0], [30, 0], [30, 20], [0, 20]]], 0.6)[0], FINE)), 0.3);
});

test('exact results where they are known', () => {
  const box = [[[0, 0], [30, 0], [30, 20], [0, 20]]], a = E.roundCell(box, 0, 3)[0];
  assert.equal(a.filter((c) => c[0] === 'A').length, 4); near(E.area(E.toPoints(a, 1e-7)), 600 - (4 - Math.PI) * 9, 1e-4);
  const tri = [[[0, 0], [30, 0], [0, 40]]]; // its largest circle has a radius of exactly 10
  assert.equal(E.roundCell(tri, 0, 10.001).length, 0); near(E.area(E.toPoints(E.roundCell(tri, 0, 9.999)[0], 1e-6)), 600 - 9.999 ** 2 * (6 - Math.PI), 1e-3);
  near(E.area(E.toPoints(E.roundCell(tri, 0, 5)[0], 1e-7)), 600 - 25 * (60 / 10 - Math.PI), 1e-4); // 60: half its outline
});

test('the exact way and the way for inward corners agree', () => {
  for (const rings of cellsOf(rect, 200, 120, 40, 3, 4)) {
    const b = E.bounds(rings), a = E.roundCell(rings, 0, 3), notch = [[500, 500], [540, 500], [540, 540], [520, 520], [500, 540]]; // a far away shape with an inward corner forces the other way
    const other = E.roundCell([...rings, notch], 0, 3).map((p) => E.toPoints(p)).filter((r) => r[0][0] < b.x1 + 1); assert.equal(other.length, a.length);
    if (a.length) near(E.regionArea(other), E.area(E.toPoints(a[0], FINE)), 2 * 0.0004 * 3 * rings[0].reduce((s, p, i, o) => s + Math.hypot(p[0] - o[(i + 1) % o.length][0], p[1] - o[(i + 1) % o.length][1]), 0) + 0.01);
  }
});

test('cells with inward corners and holes: the tool fits everywhere and stays inside', () => {
  const L = E.cleanRegion([[[0, 0], [60, 0], [60, 20], [24, 20], [24, 50], [0, 50]]]), ring = E.cleanRegion([[[0, 0], [60, 0], [60, 50], [0, 50]], E.outline('round', 16, 16)[0].map(([x, y]) => [x + 22, y + 17])]);
  const neck = E.cleanRegion([[[0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 20], [40, 20], [40, 12], [20, 12], [20, 20], [0, 20]]]);
  for (const [name, region, parts] of [['L', L, 1], ['ring', ring, 2], ['neck', neck, 2]]) {
    const r = 3, out = E.roundCell(region, 0, r).map((p) => E.toPoints(p)); assert.equal(out.length, parts, name);
    const centres = E.inset(out, r * 0.999, 0.02); // where the tool can stand
    for (const line of out) for (const p of line) {
      assert.ok(E.inside(p, region) || gapTo(p, region) < 1e-9, `${name} leaves the cell at ${p}`);
      assert.ok(gapTo(p, centres) < r * 1.002, `${name}: the tool does not reach ${p}`);
    }
  }
});

test('bars keep their exact width, and cells too small for the tool are counted', () => {
  const pts = E.scatter({ region: rect, w: 200, h: 120, count: 60, even: 1 }).map(([x, y]) => [x / 200, y / 120]), d = { shape: 'rect', w: 200, h: 120, look: 'frame', round: 60, gap: 3, rim: 4, pts };
  const paths = E.pattern({ ...d, tool: 4 }).cells.flatMap((c) => c.paths); let least = Infinity;
  paths.forEach((a, i) => paths.forEach((b, j) => { if (i !== j && Math.hypot(a[0][1] - b[0][1], a[0][2] - b[0][2]) < 60) for (const [p] of along(a)) least = Math.min(least, pathGap(p, b)); }));
  near(least, 3, 1e-6, 'bar');
  const none = E.pattern(d), big = E.pattern({ ...d, tool: 14 }); assert.equal(none.tooSmall, 0); assert.ok(big.tooSmall > 0); assert.equal(big.cells.length + big.tooSmall, none.cells.length);
});

test('SVG and DXF hold true arcs', () => {
  const d = { shape: 'rect', w: 100, h: 60, look: 'frame', round: 0, tool: 6, gap: 4, rim: 5, pts: [[0.25, 0.5], [0.75, 0.5]] }, out = E.pattern(d), svg = E.toSvg(out, d), dxf = E.toDxf(out, d).trim().split('\r\n');
  assert.match(svg, /A11\.339 11\.339 0 0 1 /); // 3 mm at 96 per inch
  let cell = false, at = {}, poly = [], sum = 0; const polys = [];
  for (let i = 0; i < dxf.length; i += 2) { const k = dxf[i], v = dxf[i + 1]; if (k === '0') { if (at.x !== undefined) poly.push(at); at = {}; if (v === 'SEQEND') { polys.push(poly); poly = []; } cell = v === 'VERTEX'; } else if (cell && k === '10') at.x = +v; else if (cell && k === '20') at.y = +v; else if (cell && k === '42') at.b = +v; }
  for (const p of polys.slice(1)) { // area from the corners plus the area under each arc
    let s = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length], w = 4 * Math.atan(a.b || 0), c = Math.hypot(b.x - a.x, b.y - a.y), r = w ? c / 2 / Math.sin(w / 2) : 0; s += (a.x * b.y - b.x * a.y) / 2 + r * r * (w - Math.sin(w)) / 2; }); sum += Math.abs(s);
  }
  assert.equal(polys.length, 3); near(sum, 2 * (43 * 50 - (4 - Math.PI) * 9), 0.02);
});

test('roundness alone never makes a cell vanish', () => {
  const thin = E.cleanRegion([[[0, 0], [60, 0], [60, 2], [2, 2], [2, 40], [0, 40]]]);
  assert.ok(E.roundCell(thin, 1).length); assert.equal(E.roundCell(thin, 1, 1.5).length, 0);
  assert.ok(E.roundCell([[[0, 0], [60, 0], [0, 1]]], 1).length);
});

test('a tool locks the lower part of roundness, and every step above it counts', () => {
  for (const count of [25, 60, 150]) {
    const pts = E.scatter({ region: rect, w: 200, h: 120, count, even: 1 }).map(([x, y]) => [x / 200, y / 120]), d = { shape: 'rect', w: 200, h: 120, look: 'pieces', round: 0, gap: 3, rim: 4, pts };
    const size = (o) => E.pattern({ ...d, ...o }).cells.reduce((s, c) => s + E.area(E.toPoints(c.paths[0], 0.001)), 0);
    assert.equal(E.pattern({ ...d, tool: 0 }).roundFrom, 0); let last = 0;
    for (const tool of [1, 2, 4]) {
      const from = E.pattern({ ...d, tool }).roundFrom; assert.ok(from > last && from < 95, `${count} ${tool} ${from}`); last = from;
      let now = size({ tool }); assert.equal(size({ tool, round: from }), now); // locked: always the plain tool shape
      for (let round = from + 5; round <= 100; round += 5) { const next = size({ tool, round }); assert.ok(next < now, `roundness ${round} changes nothing`); now = next; }
      if (E.pattern({ ...d, tool }).tooSmall === 0) near(size({ tool }) / size({ round: from }), 1, 0.012, 'jump at the lock');
    }
  }
});
