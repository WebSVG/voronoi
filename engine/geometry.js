// Plane geometry on polygons. A ring is a list of [x, y] points without a repeated last point.
// A region is a list of rings: outer rings have a positive area, holes a negative one,
// so the inside is always on the left of an edge.

export const area = (ring) => {
  let s = 0;
  for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s / 2;
};
export const regionArea = (rings) => rings.reduce((s, r) => s + area(r), 0);

export const centroid = (rings) => {
  let x = 0, y = 0, s = 0;
  for (const r of rings) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], k = a[0] * b[1] - b[0] * a[1];
    x += (a[0] + b[0]) * k; y += (a[1] + b[1]) * k; s += k;
  }
  return [x / (3 * s), y / (3 * s)];
};

export const bounds = (rings) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
};

export const mapRings = (rings, f) => rings.map((r) => r.map(f));

// winding number and crossing count of a point in one pass
const turns = (p, rings) => {
  let wind = 0, cross = 0;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if ((a[1] <= p[1]) !== (b[1] <= p[1])) {
      const x = a[0] + (p[1] - a[1]) / (b[1] - a[1]) * (b[0] - a[0]);
      if (x > p[0]) { cross++; wind += b[1] > a[1] ? 1 : -1; }
    }
  }
  return { wind, cross };
};
export const inside = (p, rings, rule = 'evenodd') => { const t = turns(p, rings); return rule === 'nonzero' ? t.wind !== 0 : t.cross % 2 === 1; };

const segDist2 = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy;
  let t = l ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
  return x * x + y * y;
};
const edgesOf = (rings) => rings.flatMap((r) => r.map((a, i) => [a, r[(i + 1) % r.length]]));

// crossing point of two segments, or null
const crossing = (a, b, c, d) => {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1], k = rx * sy - ry * sx;
  if (Math.abs(k) < 1e-14) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / k, u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / k;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, p: [a[0] + t * rx, a[1] + t * ry] };
};
const same = (a, b, tol = 1e-9) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol;
// cut a segment at the points collected for it
const pieces = ([a, b], cuts) => {
  const pts = [a, ...cuts.sort((m, n) => m[0] - n[0]).map((c) => c[1]), b], out = [];
  for (let i = 0, from = a; i < pts.length - 1; i++) if (!same(from, pts[i + 1])) { out.push([from, pts[i + 1]]); from = pts[i + 1]; }
  return out;
};
const middle = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

// cut all segments where they cross each other (sweep over x)
const splitAll = (segs) => {
  const box = segs.map(([a, b], i) => ({ i, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) })).sort((m, n) => m.x0 - n.x0);
  const cuts = segs.map(() => []);
  for (let m = 0; m < box.length; m++) for (let n = m + 1; n < box.length && box[n].x0 <= box[m].x1; n++) {
    const A = box[m], B = box[n]; if (A.y0 > B.y1 || B.y0 > A.y1) continue;
    const c = crossing(...segs[A.i], ...segs[B.i]);
    if (c) { cuts[A.i].push([c.t, c.p]); cuts[B.i].push([c.u, c.p]); }
  }
  return segs.flatMap((s, i) => pieces(s, cuts[i]));
};

// join directed segments into closed rings
const key = (p) => p[0] + ',' + p[1];
export const chain = (segs, tol = 1e-4) => {
  const from = new Map(), used = new Uint8Array(segs.length), rings = [];
  segs.forEach((s, i) => { const k = key(s[0]); if (from.has(k)) from.get(k).push(i); else from.set(k, [i]); });
  const next = (p) => {
    const exact = (from.get(key(p)) || []).find((i) => !used[i]);
    if (exact !== undefined) return exact;
    let best = -1, bd = tol;
    for (let i = 0; i < segs.length; i++) if (!used[i]) { const d = Math.hypot(segs[i][0][0] - p[0], segs[i][0][1] - p[1]); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    const start = segs[i][0], path = [i]; used[i] = 1;
    while (path.length) {
      const end = segs[path[path.length - 1]][1];
      if (same(end, start, tol)) { const r = tidy(path.map((k) => segs[k][0])); if (r.length > 2 && Math.abs(area(r)) > 1e-9) rings.push(r); break; }
      const at = next(end);
      if (at < 0) path.pop(); else { used[at] = 1; path.push(at); } // a dead end: go one step back and try another way
    }
  }
  return rings;
};

// drop repeated points and points in the middle of a straight line
export const tidy = (ring, tol = 1e-7) => {
  let r = ring.filter((p, i) => !same(p, ring[(i + ring.length - 1) % ring.length], tol) || ring.length < 2);
  r = r.filter((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1];
    return Math.abs(ux * vy - uy * vx) > 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy) || ux * vx + uy * vy < 0;
  });
  return r;
};

// turn any set of rings, also self-crossing or overlapping ones, into a clean region
export const cleanRegion = (rings, rule = 'evenodd') => {
  rings = rings.map((r) => tidy(r)).filter((r) => r.length > 2);
  if (!rings.length) return [];
  const b = bounds(rings), eps = Math.hypot(b.w, b.h) * 1e-7, seen = new Set(), out = [];
  for (const s of splitAll(edgesOf(rings))) {
    const m = middle(s), dx = s[1][0] - s[0][0], dy = s[1][1] - s[0][1], l = Math.hypot(dx, dy), nx = -dy / l * eps, ny = dx / l * eps;
    const L = inside([m[0] + nx, m[1] + ny], rings, rule), R = inside([m[0] - nx, m[1] - ny], rings, rule);
    if (L === R) continue;
    const t = L ? s : [s[1], s[0]], k = key(t[0]) + '|' + key(t[1]);
    if (!seen.has(k)) { seen.add(k); out.push(t); }
  }
  return chain(out);
};

// the part of a region that is at least d away from its edge; arcs are drawn with steps of `fine` radians
export const inset = (region, d, fine = 0.2) => {
  if (d <= 0) return region;
  const raw = [], edges = edgesOf(region);
  const turned = (v, w, k = 1) => { const c = Math.cos(w) * k, s = Math.sin(w) * k; return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
  for (const r of region) {
    const n = r.length, out = r.map((a, i) => { const b = r[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { l, m: [-(b[1] - a[1]) / l * d, (b[0] - a[0]) / l * d] }; });
    const joins = r.map((b, i) => { // how the inset edges before and after a point meet
      const e = out[(i + n - 1) % n], f = out[i], turn = Math.atan2(e.m[0] * f.m[1] - e.m[1] * f.m[0], e.m[0] * f.m[0] + e.m[1] * f.m[1]);
      const put = (v) => [b[0] + v[0], b[1] + v[1]];
      // a slight bend: both edges end in one shared point
      if (turn > -1.5 * fine && turn < 0.3 && d * Math.tan(Math.abs(turn) / 2) < Math.min(e.l, f.l) * 0.45) { const q = put(turned(e.m, turn / 2, 1 / Math.cos(turn / 2))); return [q, q]; }
      const p = put(e.m), q = put(f.m);
      if (turn < 0) { // around an inward corner the inset edge is an arc, drawn just outside the true circle
        const steps = Math.ceil(-turn / fine), k = turn / steps; let at = p;
        for (let j = 0; j < steps; j++) { const to = put(turned(e.m, k * (j + 0.5), 1 / Math.cos(k / 2))); raw.push([at, to]); at = to; }
        raw.push([at, q]);
      }
      return [p, q];
    });
    r.forEach((_, i) => raw.push([joins[i][1], joins[(i + 1) % n][0]]));
  }
  const lim2 = Math.max(0, d - 1e-9) ** 2;
  return chain(splitAll(raw).filter((s) => { const p = middle(s); for (const [a, b] of edges) if (segDist2(p, a, b) < lim2) return false; return inside(p, region); }));
};

const inConvex = (p, C) => { for (let i = 0; i < C.length; i++) { const a = C[i], b = C[(i + 1) % C.length]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) < 0) return false; } return true; };

// common part of a convex polygon and a region
export const clipToRegion = (C, region) => {
  const b = bounds([C]), near = edgesOf(region).filter(([p, q]) => Math.max(p[0], q[0]) >= b.x0 && Math.min(p[0], q[0]) <= b.x1 && Math.max(p[1], q[1]) >= b.y0 && Math.min(p[1], q[1]) <= b.y1);
  const ce = C.map((a, i) => [a, C[(i + 1) % C.length]]), cc = ce.map(() => []), out = [];
  for (const s of near) {
    const cuts = [];
    ce.forEach((e, i) => { const c = crossing(...s, ...e); if (c) { cuts.push([c.t, c.p]); cc[i].push([c.u, c.p]); } });
    for (const t of pieces(s, cuts)) if (inConvex(middle(t), C)) out.push(t);
  }
  if (!out.length) return inside(C[0], region) ? [C.map((p) => [p[0], p[1]])] : [];
  ce.forEach((e, i) => { for (const t of pieces([[e[0][0], e[0][1]], [e[1][0], e[1][1]]], cc[i])) if (inside(middle(t), region)) out.push(t); });
  return chain(out);
};

// the parts of a segment inside a region
export const clipLine = (seg, region) => {
  const cuts = [];
  for (const e of edgesOf(region)) { const c = crossing(...seg, ...e); if (c) cuts.push([c.t, c.p]); }
  return pieces(seg, cuts).filter((s) => inside(middle(s), region));
};
