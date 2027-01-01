// A sheet that goes around an object: its left side meets its right side, as on a vase that is laid flat.
// Only the centres of the cells are kept. The cells are made from them each time, here for the sheet and in core/src/roll.rs for the object.
import { clipToRegion, centroid, regionArea, inset, clipLine, area } from './geometry.js';
import { voronoi } from './voronoi.js';
import { random, sizeAt } from './seeds.js';
import { roundCell, roomIn } from './corners.js';

// the same centres again on both sides, so that the cells in the middle know all their neighbours
const thrice = (pts, w) => [1, 0, 2].flatMap((t) => pts.map(([x, y]) => [x + t * w, y]));
const box = (w, a, b) => [[[0, a], [3 * w, a], [3 * w, b], [0, b]]];

// the part of a closed path with lines and arcs where side * x is at most side * at
const half = (cmds, at, side) => {
  const out = []; let from = cmds[0].slice(-2), end = null;
  const ok = (x) => side * (x - at) <= 1e-9, go = (p) => { if (!end) out.push(['M', ...p]); else if (Math.hypot(p[0] - end[0], p[1] - end[1]) > 1e-7) out.push(['L', ...p]); end = p; };
  const line = (a, b) => { const x = ok(a[0]), y = ok(b[0]); if (!x && !y) return; const t = (at - a[0]) / (b[0] - a[0]), m = [at, a[1] + (b[1] - a[1]) * t]; go(x ? a : m); go(y ? b : m); };
  for (const c of cmds.slice(1)) {
    const to = c.slice(-2);
    if (c[0] !== 'A') line(from, to);
    else {
      const [, r, cx, cy, turn] = c, a = Math.atan2(from[1] - cy, from[0] - cx), cuts = [0, 1], k = (at - cx) / r;
      if (Math.abs(k) < 1) for (const w of [Math.acos(k), -Math.acos(k)]) { const d = ((w - a) * Math.sign(turn) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) / Math.abs(turn); if (d > 1e-9 && d < 1 - 1e-9) cuts.push(d); }
      cuts.sort((p, q) => p - q); const spot = (t) => t === 0 ? from : t === 1 ? to : [cx + r * Math.cos(a + turn * t), cy + r * Math.sin(a + turn * t)];
      for (let i = 0; i + 1 < cuts.length; i++) { const [p, q] = [cuts[i], cuts[i + 1]]; if (!ok(cx + r * Math.cos(a + turn * (p + q) / 2))) continue; go(spot(p)); end = spot(q); out.push(['A', r, cx, cy, turn * (q - p), ...end]); }
    }
    from = to;
  }
  line(from, cmds[0].slice(-2)); return out.length > 2 ? out : null;
};
const moved = (cmds, x) => cmds.map((c) => c[0] === 'A' ? ['A', c[1], c[2] + x, c[3], c[4], c[5] + x, c[6]] : [c[0], c[1] + x, c[2]]);
const reach = (cmds) => { let a = Infinity, b = -Infinity; for (const c of cmds) { a = Math.min(a, c.at(-2)); b = Math.max(b, c.at(-2)); if (c[0] === 'A') { a = Math.min(a, c[2] - c[1]); b = Math.max(b, c[2] + c[1]); } } return [a, b]; };

/** like `pattern`, for a sheet whose sides meet. A cell that goes over a side comes in two parts, one at each side, and there is no rim at the sides */
export const patternAround = (d, region) => {
  const { w, h } = d, n = d.pts.length, all = thrice(d.pts.map(([u, v]) => [u * w, v * h]), w);
  if (d.look === 'lines') {
    const lines = [];
    voronoi(all, 3 * w, h).forEach((c, i) => c.forEach((a, k) => { if (a[2] > i) { const b = c[(k + 1) % c.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6) lines.push(...clipLine([[a[0] - w, a[1]], [b[0] - w, b[1]]], region)); } }));
    return { region, cells: [], lines };
  }
  const inner = box(w, Math.min(d.rim, h / 2), Math.max(h - d.rim, h / 2)), least = Math.max(0.05, w * h / Math.max(1, n) * (d.look === 'frame' ? 0.02 : 0.001)), found = [], cells = []; let tooSmall = 0;
  if (d.rim < h / 2) voronoi(all, 3 * w, h, d.gap, n).forEach((c, i) => { if (c.length < 3) return; const rings = clipToRegion(c, inner).filter((r) => Math.abs(area(r)) > least); if (rings.length) found.push({ i, rings }); });
  const tool = d.tool || 0, roundFrom = tool && found.length ? Math.min(95, Math.round(110 * tool / 2 / found.map((c) => roomIn(c.rings)).sort((a, b) => a - b)[found.length >> 1])) : 0, amount = Math.max(0, (d.round - roundFrom) / (100 - roundFrom));
  for (const { i, rings } of found) {
    const whole = roundCell(rings, amount, tool / 2); if (!whole.length) { tooSmall++; continue; }
    const paths = []; for (const p of whole) for (const t of [-1, 0, -2]) { let q = moved(p, t * w); const [a, b] = reach(q); if (b < 1e-6 || a > w - 1e-6) continue; if (a < 0) q = half(q, 0, -1); if (q && b > w) q = half(q, w, 1); if (q) paths.push(q); }
    if (paths.length) cells.push({ i, paths });
  }
  return { region, cells, lines: [], tooSmall, roundFrom };
};

/**
 * Centres on a sheet, as [part of the way around, part of the height from below], each 0 to 1. They are spread so that the cells get even on the object, not on the sheet.
 * roll: { long, r(v) }, the height of the strip in radians and the radius there. small: smaller cells below (1) or above (-1). The first ones are the same as `seeds` in core/src/roll.rs makes.
 */
export const spreadAround = ({ roll, count, even = 1, small = 0, seed = 1, relax = 0, density = 'even', contrast = 0.8, picture = null, keep = [], turned = 0 }) => {
  const TAU = Math.PI * 2, { long, r } = roll, rnd = random(seed * 7919 + 5 + keep.length * 131), plain = density === 'even' || contrast === 0, dens = sizeAt(density, contrast, picture), extra = plain ? () => 1 : (p) => dens((p[0] / TAU - turned + 1) % 1, 1 - p[1] / long);
  let big = 0, low = 1; for (let i = 0; i <= 1000; i++) big = Math.max(big, r(long * i / 1000)); if (!plain) { low = Infinity; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) low = Math.min(low, dens((i + 0.5) / 24, (j + 0.5) / 24)); }
  const size = (v) => 1 + small * (v / long - 0.5) * 1.6, least = 1 - Math.abs(small) * 0.8, tries = Math.max(1, Math.min(1 + even * 3, Math.floor(16000 / Math.max(1, count))));
  let out = keep.slice(0, count).map(([u, v]) => [u * TAU, v * long]);
  while (out.length < count) {
    let best = null, bd = -1;
    for (let t = 0; t < tries; t++) {
      let p; do p = [rnd() * TAU, rnd() * long]; while (rnd() >= (r(p[1]) / big * least / size(p[1]) * low / extra(p)) ** 2);
      const k = r(p[1]) / size(p[1]) / extra(p); let d = Infinity; for (const q of out) { const a = Math.abs(q[0] - p[0]), x = Math.min(a, TAU - a), y = q[1] - p[1]; d = Math.min(d, x * x + y * y); }
      d *= k * k; if (d > bd) { bd = d; best = p; }
    }
    out.push(best);
  }
  if (!keep.length) for (let k = Math.floor(even / (plain ? 2 : 5)) + relax; k > 0; k--) { const inner = box(TAU, 0, long), v = voronoi(thrice(out, TAU), 3 * TAU, long, 0, out.length); out = out.map((p, i) => { const c = v[i].length > 2 ? clipToRegion(v[i], inner) : []; if (!c.length) return p; const q = centroid(c); return [((q[0] - TAU) % TAU + TAU) % TAU, q[1]]; }); }
  return out.map(([a, v]) => [a / TAU, v / long]);
};

/** Small cells in rows along the upper and the lower edge, larger ones between them. In mm, y down */
export const rowsAround = ({ w, h, count, seed = 1 }) => {
  let best = null, off = Infinity, s = Math.sqrt(w * h / count);
  for (let k = 0; k < 12; k++) {
    const rows = []; for (let y = 0, i = 0; y < h / 2; i++) { const p = s * (0.62 + 0.55 * Math.min(1, i / 3)); rows.push([y + p / 2, p]); y += p; }
    const last = rows.at(-1), stretch = h / 2 / (last[0] + last[1] / 2), rnd = random(seed * 7919 + 31), pts = [];
    for (const side of [0, 1]) rows.forEach(([y, p], i) => { const n = Math.max(3, Math.round(w / p)), from = rnd(), at = y * stretch, jit = i ? 0.25 : 0; for (let j = 0; j < n; j++) { const x = ((j + from + (rnd() - 0.5) * jit) / n % 1 + 1) % 1 * w, z = at + (rnd() - 0.5) * jit * p * stretch; pts.push([x, side ? h - z : z]); } });
    const miss = Math.abs(pts.length - count); if (miss < off) { off = miss; best = pts; } if (miss <= count * 0.03) break; s *= Math.sqrt(pts.length / count) * 0.5 + 0.5;
  }
  return best;
};

/**
 * The one step that loses something: centres of a flat drawing go onto a sheet that goes around. region, pts: the drawing in mm. ratio: height of the sheet by its width.
 * The sheet gets about as large as the drawing, with the middle of the drawing in its middle. What is more than that goes, and where the drawing is too small, others fill the gap. Returns places from 0 to 1, y down
 */
export const carryAround = ({ region, w, h, pts, seed = 1, ratio, most = 1000 }) => {
  const size = Math.abs(regionArea(region)), s = Math.sqrt(size / pts.length), own = pts.map(([x, y]) => [x - w / 2, y - h / 2]), W = Math.sqrt(size / ratio), H = size / W, gap = s * 0.84, out = [], grid = new Map(), cell = (x, y) => Math.floor(x / gap) * 100003 + Math.floor(y / gap);
  const put = (p) => { out.push(p); for (const t of [0, -W, W]) { const k = cell(p[0] + t, p[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([p[0] + t, p[1]]); } }, clear = ([x, y], far) => { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const q of grid.get(cell(x + i * gap, y + j * gap)) || []) if (Math.hypot(q[0] - x, q[1] - y) < far) return false; return true; };
  for (const p of own) if (Math.abs(p[0]) < W / 2 && Math.abs(p[1]) < H / 2 && (Math.abs(p[0]) < W / 2 - s * 0.6 || clear([p[0] - Math.sign(p[0]) * W, p[1]], s * 0.6))) put(p);
  const rnd = random(seed * 7919 + 29); for (let i = 0; i < pts.length * 14 && out.length < most; i++) { const p = [(rnd() - 0.5) * W, (rnd() - 0.5) * H]; if (clear(p, gap)) put(p); }
  return out.slice(0, most).map(([x, y]) => [0.5 + x / W, 0.5 + y / H]);
};
