// Cells that follow the outline: small ones in even rows along the edge, larger ones towards the middle.
// The outline comes first. A grid holds how far every place is from the edge, and how thick the shape is there. Holes are edges too.
// From both come whole rows that fill the thickness exactly. Then thousands of places are weighed for each centre, and small moves even them out.
// The work has a fixed limit, so no setting can make it slow.
import { bounds, inside } from './geometry.js';
import { random } from './seeds.js';

const NODES = 200, GROW = 1.45, CAP = GROW ** 3, ROWS = 24;
const WIDTH = Array.from({ length: ROWS }, (_, k) => Math.min(CAP, GROW ** k)); // of each row, when the one at the edge is 1
const FULL = WIDTH.map((w, n) => WIDTH.slice(0, n).reduce((s, v) => s + v, 0) + w / 2); // from the edge to the middle of row n

const STEP = FULL.slice(1).map((v, k) => Math.sqrt(v * FULL[k])); // above this ratio of thickness to size one more row fits better

const fields = new WeakMap();
// distance to the edge (below 0 outside) and thickness on a grid, kept for as long as the outline is in use
export const field = (rings) => {
  if (fields.has(rings)) return fields.get(rings);
  const b = bounds(rings), h = Math.max(b.w, b.h) / NODES, x0 = b.x0 - 2 * h, y0 = b.y0 - 2 * h, nx = Math.ceil(b.w / h) + 5, ny = Math.ceil(b.h / h) + 5, N = nx * ny;
  const segs = rings.flatMap((r) => r.map((a, i) => { const c = r[(i + 1) % r.length]; return [a[0], a[1], c[0] - a[0], c[1] - a[1]]; })).filter((s) => s[2] || s[3]);
  const D = new Float64Array(N).fill(Infinity), S = new Int32Array(N).fill(-1);
  const tryAt = (n, i, j, k) => { const [ax, ay, dx, dy] = segs[k], x = x0 + i * h - ax, y = y0 + j * h - ay, t = Math.max(0, Math.min(1, (x * dx + y * dy) / (dx * dx + dy * dy))), e = (x - t * dx) ** 2 + (y - t * dy) ** 2; if (e < D[n]) { D[n] = e; S[n] = k; } };
  segs.forEach(([ax, ay, dx, dy], k) => { const m = Math.ceil(Math.hypot(dx, dy) / h) || 1; for (let q = 0; q <= m; q++) { const i = Math.floor((ax + dx * q / m - x0) / h), j = Math.floor((ay + dy * q / m - y0) / h); for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) tryAt((j + v) * nx + i + u, i + u, j + v, k); } });
  // the nearest piece of the outline spreads from node to node
  const from = (n, i, j, u, v) => { if (i + u < 0 || i + u >= nx || j + v < 0 || j + v >= ny) return; const k = S[n + v * nx + u]; if (k >= 0 && k !== S[n]) tryAt(n, i, j, k); };
  for (let round = 0; round < 2; round++) for (const v of [-1, 1]) for (let a = 0; a < ny; a++) {
    const j = v < 0 ? a : ny - 1 - a;
    for (let i = 0; i < nx; i++) { const n = j * nx + i; from(n, i, j, -1, 0); from(n, i, j, -1, v); from(n, i, j, 0, v); from(n, i, j, 1, v); }
    for (let i = nx - 1; i >= 0; i--) from(j * nx + i, i, j, 1, 0);
  }
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * h, cut = []; for (const [ax, ay, dx, dy] of segs) if ((ay > y) !== (ay + dy > y)) cut.push(ax + dx * (y - ay) / dy);
    cut.sort((p, q) => p - q); let c = 0; for (let i = 0; i < nx; i++) { const x = x0 + i * h; while (c < cut.length && cut[c] < x) c++; const n = j * nx + i; D[n] = c % 2 ? Math.sqrt(D[n]) : -Math.sqrt(D[n]); }
  }
  // thickness: the radius of the largest circle inside the shape that covers a place. Only circles on the middle lines count, the others lie inside those.
  const T = new Float64Array(N), mid = [];
  for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = j * nx + i; if (!(D[n] > 0)) continue; const a = D[n] + 0.9 * h, c = D[n] + 0.9 * h * Math.SQRT2; if (D[n - 1] < a && D[n + 1] < a && D[n - nx] < a && D[n + nx] < a && D[n - nx - 1] < c && D[n - nx + 1] < c && D[n + nx - 1] < c && D[n + nx + 1] < c) mid.push([i, j, D[n]]); }
  mid.sort((p, q) => q[2] - p[2]);
  for (const [i, j, r] of mid) { const m = Math.ceil(r / h), rr = (r / h) ** 2; for (let v = Math.max(-m, -j); v <= m && j + v < ny; v++) for (let u = Math.max(-m, -i); u <= m && i + u < nx; u++) { const n = (j + v) * nx + i + u; if (!T[n] && u * u + v * v <= rr) T[n] = r; } }
  for (let n = 0; n < N; n++) T[n] = Math.max(T[n], D[n]);
  for (let round = 0; round < 2; round++) { const old = T.slice(); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const n = j * nx + i; if (!old[n] || (D[n] <= 0 && old[n] < h)) T[n] = Math.max(old[n - 1], old[n + 1], old[n - nx], old[n + nx], old[n - nx - 1], old[n - nx + 1], old[n + nx - 1], old[n + nx + 1]); } } // so that places close to the edge read the right value
  const read = (A) => (x, y) => { const p = Math.max(0, Math.min(nx - 1.001, (x - x0) / h)), q = Math.max(0, Math.min(ny - 1.001, (y - y0) / h)), i = Math.floor(p), j = Math.floor(q), u = p - i, v = q - j, n = j * nx + i; return (A[n] * (1 - u) + A[n + 1] * u) * (1 - v) + (A[n + nx] * (1 - u) + A[n + nx + 1] * u) * v; };
  const dist = read(D), thick = read(T), ax = b.x0 + b.w / 2, nodes = [];
  let sum = 0, worst = 0, seen = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const n = j * nx + i; if (D[n] <= 0) continue; const x = x0 + i * h, y = y0 + j * h, e = Math.abs(D[n] - dist(2 * ax - x, y)); sum += e; worst = Math.max(worst, e); seen++; if ((i + j * 3) % 7 === 0) nodes.push([D[n], T[n]]); }
  const f = { b, h, dist, thick, nodes, part: seen ? seen * h * h / Math.max(1, nodes.length) : 0, axis: seen && sum / seen < 0.35 * h && worst < 3 * h ? ax : null };
  fields.set(rings, f); return f;
};

// how large a cell is at a place, and how far the place is from the middle of its row (in cells)
const plan = (d, T, size) => {
  T = Math.max(T, d, 1e-9); let n = 0; const ratio = T / size; while (n + 1 < ROWS && ratio > STEP[n]) n++;
  if (!n) { const s = Math.max(2 * T, size); return { s, off: Math.abs(d - T) / (2 * T) }; }
  const s0 = T / FULL[n]; let at = 0, k = 0; while (k < n && at + s0 * WIDTH[k] < d) at += s0 * WIDTH[k++];
  const s = s0 * WIDTH[k]; return { s, off: Math.abs(d - (k === n ? T : at + s / 2)) / s };
};

/**
 * Place exactly `count` centres in a region, in the units of the region. An outline that is the same left and right gets a pattern that is, too.
 * keep: centres that stay where they are; only missing ones are added, and the most crowded go when there are too many.
 */
export const follow = ({ region, count, seed = 1, keep = [] }) => {
  const f = field(region), rnd = random(seed * 7919), { b } = f; if (!f.nodes.length) return keep.slice(0, count);
  // the size at the edge that gives about the right number
  const natural = (size) => f.nodes.reduce((n, [d, T]) => n + f.part / plan(d, T, size).s ** 2, 0) * 1.02;
  let lo = f.h / 2, hi = Math.max(b.w, b.h); for (let k = 0; k < 22; k++) { const m = Math.sqrt(lo * hi); if (natural(m) > count) lo = m; else hi = m; } const size = Math.sqrt(lo * hi);
  const least = f.h * 0.3, near = (p, q) => { const x = p.x - q.x, y = p.y - q.y; return 2 * Math.sqrt(x * x + y * y) / (p.s + q.s); };
  const run = (axis) => {
    const own = (c) => axis !== null && !c.on ? 2 * (c.x - axis) / c.s : 9, weight = (c) => axis === null || c.on || c.fixed ? 1 : 2;
    const make = (x, y, on = null) => {
      if (axis !== null) { if (on) x = axis; else if (x < axis) x = 2 * axis - x; }
      let d = f.dist(x, y); if (d <= least) return null; let { s, off } = plan(d, f.thick(x, y), size);
      if (axis !== null && on === null && x - axis < s * 0.28) { x = axis; on = true; d = f.dist(x, y); if (d <= least) return null; ({ s, off } = plan(d, f.thick(x, y), size)); }
      return { x, y, s, off, on: !!on };
    };
    const pool = [], want = Math.max(2500, Math.min(9000, count * 30)); for (let i = 0; i < want * 12 && pool.length < want; i++) { const c = make(b.x0 + rnd() * b.w, b.y0 + rnd() * b.h); if (c && inside([c.x, c.y], region)) pool.push(c); }
    let all = keep.map(([x, y]) => ({ x, y, s: plan(Math.max(0, f.dist(x, y)), f.thick(x, y), size).s, off: 0, on: false, fixed: true }));
    const total = () => all.reduce((n, c) => n + weight(c), 0), roomOf = (c) => all.reduce((m, q) => q === c ? m : Math.min(m, near(c, q)), own(c));
    const crowd = () => { let w = 0, m = Infinity; all.forEach((c, i) => { const r = roomOf(c); if (r < m) { m = r; w = i; } }); all.splice(w, 1); };
    while (keep.length && total() > count) crowd();
    const room = new Float64Array(pool.length), look = () => pool.forEach((c, i) => { room[i] = roomOf(c); });
    const join = (c) => { all.push(c); for (let i = 0; i < pool.length; i++) { const d = near(pool[i], c); if (d < room[i]) room[i] = d; } };
    const add = (least) => { look(); while (total() < count + (keep.length ? 0 : count * 0.08)) {
      let w = -1, top = -Infinity; for (let i = 0; i < pool.length; i++) { if (room[i] < least) continue; const v = -Math.min(room[i], 1.3) * 0.6 - 1.6 * pool[i].off; if (v > top) { top = v; w = i; } }
      if (w < 0) return; join({ ...pool[w] });
    } };
    const settle = (rounds) => { for (let k = 0; k < rounds; k++) for (let i = 0; i < all.length; i++) {
      let c = all[i]; if (c.fixed) continue; const reach = c.s * (0.5 * (1 - k / rounds) + 0.04), by = []; for (const q of all) { const z = 0.8 * (q.s + c.s) + reach; if (q !== c && Math.abs(q.x - c.x) < z && Math.abs(q.y - c.y) < z) by.push(q); }
      const cost = (p) => { let e = 6.4 * p.off * p.off; const o = own(p); if (o < 1.15) e += (1.15 - o) ** 2 * 6; for (const q of by) { const r = near(p, q); if (r < 1.25) e += (1.25 - r) ** 2 * 6; } return e; };
      let now = cost(c); for (let t = 0; t < 10; t++) { const m = make(c.x + (c.on ? 0 : (rnd() - 0.5) * 2 * reach), c.y + (rnd() - 0.5) * 2 * reach, c.on); if (!m) continue; const v = cost(m); if (v < now) { now = v; c = all[i] = m; } }
    } };
    add(0.86); settle(12); add(0.8);
    // exactly the number that was asked for
    for (let guard = 0; guard < 2000 && total() !== count; guard++) {
      const n = total();
      if (n < count) { let w = -1; for (let i = 0; i < pool.length; i++) if (n + weight(pool[i]) <= count && (w < 0 || room[i] > room[w])) w = i; if (w >= 0) { join({ ...pool[w] }); continue; } if (axis !== null) return null; break; }
      if (n - count === 1 && axis !== null) { // a pair beside the axis becomes one cell on it, or one on the axis goes
        const pair = all.filter((c) => !c.on).sort((p, q) => own(p) - own(q)).map((c) => [c, make(axis, c.y, true)]).find((c) => c[1]), on = all.filter((c) => c.on).sort((p, q) => roomOf(p) - roomOf(q))[0];
        if (on && (!pair || roomOf(on) < own(pair[0]))) all = all.filter((c) => c !== on); else if (pair) all[all.indexOf(pair[0])] = pair[1]; else return null;
      } else crowd();
    }
    settle(24);
    return all.flatMap((c) => weight(c) === 2 ? [[c.x, c.y], [2 * axis - c.x, c.y]] : [[c.x, c.y]]);
  };
  const out = f.axis !== null && !keep.length && run(f.axis); // an odd number cannot be mirrored when nothing lies on the axis
  return out && out.every((p) => inside(p, region)) ? out : run(null);
};
