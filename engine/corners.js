// Round the corners of a cell with lines and true circular arcs that touch each other without a kink.
// A path is a list of commands: ['M', x, y], ['L', x, y] and ['A', r, cx, cy, turn, x, y]; it is always closed.
//
// The way it works, in three exact steps:
// 1. shrink the cell by r: every side moves inwards by r, sides that vanish are dropped
// 2. smooth the corners of the small cell with two arcs each
// 3. grow it again by r: sides return to where they were, every corner becomes an arc of radius r or more
// So no curve is tighter than r, the cell never leaves its polygon, and bars keep their exact width.
import { area, bounds, inset } from './geometry.js';

const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const turnOf = (a, b) => Math.atan2(cross(a, b), dot(a, b));
const spin = (v, w) => { const c = Math.cos(w), s = Math.sin(w); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const BASE = 0.3; // share of the largest circle in a cell that full roundness uses as its smallest radius
const SOFT = 1.3; // the same for cells with inward corners, as a share of area / length; chosen to look like the others
const CORNER = 0.24; // a smaller turn belongs to a curved side

const isConvex = (ring) => ring.every((p, i) => { const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length], u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]]; return cross(u, v) >= -1e-9 * Math.hypot(...u) * Math.hypot(...v); });

// the sides of a convex ring as lines n·p = c, each with the distance at which it vanishes when all sides move inwards
const sidesOf = (ring) => {
  let all = ring.map((a, i) => { const b = ring[(i + 1) % ring.length], l = len(a, b), u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-u[1], u[0]]; return { l, u, n, c: dot(n, a), gone: Infinity }; }).filter((s) => s.l > 1e-9);
  all = all.filter((s, i) => Math.abs(turnOf(all[(i + all.length - 1) % all.length].u, s.u)) > 1e-7);
  const n = all.length, half = (a, b) => cross(a.u, b.u) / (1 + dot(a.u, b.u)); // tangent of half the turn
  let left = n, most = 0;
  all.forEach((s, i) => { s.prev = all[(i + n - 1) % n]; s.next = all[(i + 1) % n]; });
  const time = (s) => { const a = meet(s.prev, s, 0), b = meet(s, s.next, 0); s.h = half(s, s.next); s.time = dot(s.u, [b[0] - a[0], b[1] - a[1]]) / (half(s.prev, s) + s.h); };
  if (left > 2) all.forEach(time);
  while (left > 2) {
    let s = null; for (const e of all) if (e.gone === Infinity && (!s || e.time < s.time)) s = e;
    most = Math.max(most, s.time);
    if (left === 3 || s.prev.h * s.h >= 1 - 1e-9) break; // the sides next to it no longer meet
    s.gone = most; s.prev.next = s.next; s.next.prev = s.prev; left--; time(s.prev); time(s.next);
  }
  return { all, most }; // most: radius of the largest circle that fits
};
// where two sides meet after both moved inwards by t
const meet = (e, f, t) => { const k = cross(e.n, f.n), a = e.c + t, b = f.c + t; return [(a * f.n[1] - b * e.n[1]) / k, (e.n[0] * b - f.n[0] * a) / k]; };

const walk = (run, d) => { // point at distance d along a run of points, with its direction
  for (let i = 0; i < run.length - 1; i++) {
    const l = len(run[i], run[i + 1]);
    if (d <= l || i === run.length - 2) { const t = l ? Math.min(1, d / l) : 0, a = run[i], b = run[i + 1]; return { i, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; }
    d -= l;
  }
};
const bend = (p, T, d, turn) => { const R = d / Math.tan(turn / 2); return { c: [p[0] - T[1] * R, p[1] + T[0] * R], R, T, turn }; };
// two arcs from p in direction T to q in direction U; both stay inside the triangle p, corner, q
const twoArcs = (p, T, q, U) => {
  const k = cross(T, U), v = [q[0] - p[0], q[1] - p[1]], a = cross(v, U) / k, b = cross(T, v) / k; // distances to the corner
  if (!(k > 1e-9 && a > 1e-9 && b > 1e-9)) return null;
  const s = a + b, m = 1 / (1 + Math.sqrt(Math.max(0, 1 - 2 * a * b * (1 - dot(T, U)) / (s * s)))), d = (1 - m) * a, e = (1 - m) * b, l = Math.hypot(...v), M = [v[0] / l, v[1] / l];
  const one = bend(p, T, d, turnOf(T, M)), two = { ...bend(q, U, e, turnOf(M, U)), T: M };
  return one.turn > 0 && two.turn > 0 ? [one, two] : null;
};
// does an arc stay on the inner side of n·p = c?
const within = ({ c, R, T, turn }, n, limit) => {
  const from = [T[1], -T[0]], w = turnOf(from, [-n[0], -n[1]]), low = w >= 0 && w <= turn ? dot(n, c) - R : Math.min(...[from, spin(from, turn)].map((o) => dot(n, c) + R * dot(n, o)));
  return low >= limit - 1e-9;
};

const convexPath = (ring, amount, least) => {
  const { all, most } = sidesOf(ring), r = Math.max(least, amount * BASE * most);
  if (!(most > 0) || r >= most * (1 - 1e-6)) return null; // a circle of this radius does not fit
  const E = all.filter((s) => s.gone > r), n = E.length, q = E.map((s, i) => meet(s, E[(i + 1) % n], r)), turn = E.map((s, i) => turnOf(s.u, E[(i + 1) % n].u));
  const plain = (i) => ({ c: q[i], R: 0, T: E[i].u, turn: turn[i] }), corners = amount > 0 ? turn.flatMap((t, i) => t > CORNER ? [i] : []) : [];
  let arcs = [];
  if (!corners.length) arcs = q.map((_, i) => plain(i));
  else {
    const runs = corners.map((from, k) => { const to = corners[(k + 1) % corners.length], ids = [from]; let i = from; do { i = (i + 1) % n; ids.push(i); } while (i !== to); const pts = ids.map((j) => q[j]); let l = 0; for (let j = 1; j < pts.length; j++) l += len(pts[j - 1], pts[j]); return { ids, pts, l }; });
    const cut = corners.map((c, k) => {
      const before = runs[(k + runs.length - 1) % runs.length], after = runs[k];
      for (let f = 1; f > 0.02; f *= 0.8) { // only curved sides ever need a smaller cut
        const A = walk(before.pts, before.l * (1 - amount * f / 2)), B = walk(after.pts, after.l * amount * f / 2), two = twoArcs(A.p, A.dir, B.p, B.dir);
        if (!two) continue;
        const near = [...before.ids.slice(A.i + 1), ...after.ids.slice(1, B.i + 1)]; // sides next to the ones the arcs start and end on
        if (near.every((j) => [E[j], E[(j + 1) % n]].every((s) => two.every((x) => within(x, s.n, s.c + r))))) return { two, A, B };
      }
      return { two: [plain(c)], A: { i: before.pts.length - 2 }, B: { i: 0 } };
    });
    runs.forEach((run, k) => { arcs.push(...cut[k].two); for (let j = cut[k].B.i + 1; j <= cut[(k + 1) % cut.length].A.i; j++) arcs.push(plain(run.ids[j])); });
  }
  const out = []; let at = null;
  for (const { c, R, T, turn: w } of arcs) {
    const g = R + r, o = [T[1] * g, -T[0] * g], e = spin(o, w), a = [c[0] + o[0], c[1] + o[1]], b = [c[0] + e[0], c[1] + e[1]];
    if (!at) out.push(['M', ...a]); else if (len(at, a) > 1e-7) out.push(['L', ...a]);
    if (g * w > 1e-7) { out.push(['A', g, ...c, w, ...b]); at = b; } else at = a;
  }
  return out;
};

// Cells with an inward corner or a hole come only from imported outlines. Same steps, but arcs are fine polygons:
// the result stays inside the cell and no curve is tighter than r; its sides lie 0.0004 r inside the true ones.
const FINE = 0.05;
const openRegion = (rings, r) => {
  const small = inset(rings, r * 1.0004, FINE); if (!small.length) return [];
  const b = bounds(small), m = 3 * r, box = [[b.x0 - m, b.y0 - m], [b.x1 + m, b.y0 - m], [b.x1 + m, b.y1 + m], [b.x0 - m, b.y1 + m]];
  const rest = inset([box, ...small.map((s) => [...s].reverse())], r, FINE), edge = b.x0 - 1.5 * r;
  return rest.filter((s) => !s.some((p) => p[0] < edge)).map((s) => [...s].reverse());
};
// radius of the largest circle in a cell; for cells with an inward corner an estimate
export const roomIn = (rings) => {
  if (rings.length === 1 && isConvex(rings[0])) return sidesOf(rings[0]).most;
  let size = 0, round = 0; for (const r of rings) { size += area(r); r.forEach((p, i) => { round += len(p, r[(i + 1) % r.length]); }); }
  return 2 * size / round;
};
const straight = (ring) => ring.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);

/** Round a cell. amount 0..1: 0 keeps the corners, 1 leaves no straight side; least: no curve gets tighter than this radius. Empty when nothing fits. */
export const roundCell = (rings, amount = 0, least = 0) => {
  if (amount <= 0 && least <= 0) return rings.map(straight);
  if (rings.every((r) => area(r) > 0 && isConvex(r))) return rings.map((r) => convexPath(r, amount, least)).filter(Boolean);
  const size = rings.reduce((s, r) => s + area(r), 0), round = rings.reduce((s, r) => s + r.reduce((t, p, i) => t + len(p, r[(i + 1) % r.length]), 0), 0);
  for (let r = Math.max(least, amount * SOFT * size / round); ; r = Math.max(least, r * 0.7)) { // area / length is never more than the largest circle
    const out = openRegion(rings, r); if (out.length || r === least || r < 1e-3) return out.map(straight);
  }
};

const n3 = (v) => String(Math.round(v * 1000) / 1000);
export const toPath = (cmds, k = 1) => cmds.map((c) => c[0] === 'A' ? `A${n3(c[1] * k)} ${n3(c[1] * k)} 0 ${+(Math.abs(c[4]) > Math.PI)} ${+(c[4] > 0)} ${n3(c[5] * k)} ${n3(c[6] * k)}` : c[0] + n3(c[1] * k) + ' ' + n3(c[2] * k)).join('') + 'Z';
export const ringPath = (ring, k = 1) => 'M' + ring.map((p) => n3(p[0] * k) + ' ' + n3(p[1] * k)).join('L') + 'Z';
// replace arcs by short lines that stay within tol
export const toPoints = (cmds, tol = 0.01) => {
  const out = [];
  for (const c of cmds) {
    if (c[0] === 'A') { const [, r, cx, cy, turn] = c, at = out[out.length - 1], from = [at[0] - cx, at[1] - cy], n = Math.max(1, Math.ceil(Math.abs(turn) / (2 * Math.acos(Math.max(0, 1 - tol / r))))); for (let i = 1; i < n; i++) { const v = spin(from, turn * i / n); out.push([cx + v[0], cy + v[1]]); } }
    out.push(c.slice(-2));
  }
  if (out.length > 1 && len(out[0], out[out.length - 1]) < 1e-6) out.pop();
  return out;
};
