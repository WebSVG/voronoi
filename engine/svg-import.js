// Read closed shapes from an SVG file, at any depth, without a web page.
import { area, bounds, cleanRegion } from './geometry.js';

const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const NUM = /[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi;
const nums = (t) => (t.match(NUM) || []).map(Number);
const transform = (t) => {
  let m = I;
  for (const [, name, args] of (t || '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = nums(args), r = (a[0] || 0) * Math.PI / 180;
    if (name === 'matrix' && a.length === 6) m = mul(m, a);
    else if (name === 'translate') m = mul(m, [1, 0, 0, 1, a[0], a[1] || 0]);
    else if (name === 'scale') m = mul(m, [a[0], 0, 0, a[1] ?? a[0], 0, 0]);
    else if (name === 'rotate') { const c = Math.cos(r), s = Math.sin(r), x = a[1] || 0, y = a[2] || 0; m = mul(mul(mul(m, [1, 0, 0, 1, x, y]), [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -x, -y]); }
    else if (name === 'skewX') m = mul(m, [1, 0, Math.tan(r), 1, 0, 0]);
    else if (name === 'skewY') m = mul(m, [1, Math.tan(r), 0, 1, 0, 0]);
  }
  return m;
};

// ---- paths to points; tol in the units of the path ----
const curve = (out, pts, tol) => { // quadratic or cubic Bezier
  const [a, b, c, d] = pts, at = d ? (t) => { const m = 1 - t; return [0, 1].map((i) => m * m * m * a[i] + 3 * m * m * t * b[i] + 3 * m * t * t * c[i] + t * t * t * d[i]); } : (t) => { const m = 1 - t; return [0, 1].map((i) => m * m * a[i] + 2 * m * t * b[i] + t * t * c[i]); };
  let dev = 0, bend = 0;
  for (let i = 0; i + 2 < pts.length; i++) dev = Math.max(dev, Math.hypot(pts[i][0] - 2 * pts[i + 1][0] + pts[i + 2][0], pts[i][1] - 2 * pts[i + 1][1] + pts[i + 2][1]));
  const legs = pts.slice(1).map((p, i) => [p[0] - pts[i][0], p[1] - pts[i][1]]).filter((v) => Math.hypot(...v) > 1e-9);
  for (let i = 1; i < legs.length; i++) { const u = legs[i - 1], v = legs[i]; bend += Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); }
  const n = dev < 1e-9 ? 1 : Math.min(200, Math.max(1, Math.ceil(Math.sqrt(dev * 0.75 / tol)), Math.ceil(bend / 0.08)));
  for (let i = 1; i <= n; i++) out.push(i === n ? pts[pts.length - 1] : at(i / n));
};
const arc = (out, p, rx, ry, turn, large, sweep, q, tol) => {
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry) { out.push(q); return; }
  const f = turn * Math.PI / 180, c = Math.cos(f), s = Math.sin(f), dx = (p[0] - q[0]) / 2, dy = (p[1] - q[1]) / 2, x = c * dx + s * dy, y = -s * dx + c * dy;
  const over = x * x / (rx * rx) + y * y / (ry * ry); if (over > 1) { rx *= Math.sqrt(over); ry *= Math.sqrt(over); }
  const den = rx * rx * y * y + ry * ry * x * x, k = den ? (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, rx * rx * ry * ry / den - 1)) : 0;
  const u = k * rx * y / ry, v = -k * ry * x / rx, cx = c * u - s * v + (p[0] + q[0]) / 2, cy = s * u + c * v + (p[1] + q[1]) / 2;
  const a0 = Math.atan2((y - v) / ry, (x - u) / rx); let da = Math.atan2((-y - v) / ry, (-x - u) / rx) - a0;
  if (sweep && da < 0) da += 2 * Math.PI; if (!sweep && da > 0) da -= 2 * Math.PI;
  const n = Math.max(2, Math.ceil(Math.abs(da) / Math.min(0.08, 2 * Math.acos(Math.max(0, 1 - tol / Math.max(rx, ry))))));
  for (let i = 1; i < n; i++) { const a = a0 + da * i / n, m = rx * Math.cos(a), o = ry * Math.sin(a); out.push([c * m - s * o + cx, s * m + c * o + cy]); }
  out.push(q);
};
const COUNT = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
export const pathToRings = (d, tol = 0.05) => {
  const rings = []; let ring = [], at = [0, 0], start = [0, 0], prev = '', ctl = null;
  const close = () => { if (ring.length > 2) rings.push(ring); ring = []; };
  for (const [, cmd, text] of d.matchAll(/([MLHVCSQTAZ])([^MLHVCSQTAZ]*)/gi)) {
    let C = cmd.toUpperCase(); const rel = cmd !== C;
    // the two flags of an arc may be written without spaces, as in "a5 5 0 1110 0"
    const v = C === 'A' ? [...text.matchAll(/([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s,]*([01])[\s,]*([01])[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)[\s,]*([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)/gi)].flatMap((m) => m.slice(1).map(Number)) : nums(text);
    if (C === 'Z') { close(); at = start; prev = 'Z'; continue; }
    for (let i = 0; i + COUNT[C] <= v.length; i += COUNT[C]) {
      const a = v.slice(i, i + COUNT[C]), pt = (k) => rel ? [at[0] + a[k], at[1] + a[k + 1]] : [a[k], a[k + 1]];
      if (C === 'M') { close(); at = start = pt(0); ring = [at]; ctl = null; prev = 'M'; C = 'L'; continue; }
      if (!ring.length) ring = [at];
      let to;
      if (C === 'L') { to = pt(0); ring.push(to); }
      else if (C === 'H') { to = [rel ? at[0] + a[0] : a[0], at[1]]; ring.push(to); }
      else if (C === 'V') { to = [at[0], rel ? at[1] + a[0] : a[0]]; ring.push(to); }
      else if (C === 'C') { to = pt(4); curve(ring, [at, pt(0), pt(2), to], tol); ctl = pt(2); }
      else if (C === 'S') { const c = 'CS'.includes(prev) && ctl ? [2 * at[0] - ctl[0], 2 * at[1] - ctl[1]] : at; to = pt(2); curve(ring, [at, c, pt(0), to], tol); ctl = pt(0); }
      else if (C === 'Q') { to = pt(2); curve(ring, [at, pt(0), to], tol); ctl = pt(0); }
      else if (C === 'T') { const c = 'QT'.includes(prev) && ctl ? [2 * at[0] - ctl[0], 2 * at[1] - ctl[1]] : at; to = pt(0); curve(ring, [at, c, to], tol); ctl = c; }
      else { to = pt(5); arc(ring, at, a[0], a[1], a[2], a[3], a[4], to, tol); }
      at = to; prev = C;
    }
  }
  close(); return rings;
};

const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 };
const length = (t) => { const m = /^\s*([\d.]+(?:e[+-]?\d+)?)\s*([a-z%]*)\s*$/i.exec(t || ''); return m && MM[m[2].toLowerCase()] ? +m[1] * MM[m[2].toLowerCase()] : null; };
const SKIP = new Set(['defs', 'clippath', 'mask', 'pattern', 'symbol', 'marker', 'metadata', 'style', 'script', 'title', 'desc', 'lineargradient', 'radialgradient', 'filter', 'foreignobject']);

/** Returns { parts: [{ name, region (mm) }], ignored: [names of things that were left out] } */
export const readSvg = (text) => {
  text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<\?[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?[^>]*>/i, '');
  const found = [], ignored = new Set(), stack = []; let unit = 25.4 / 96, root = false;
  for (const [, end, tag, raw, self] of text.matchAll(/<(\/?)([\w:.-]+)((?:"[^"]*"|'[^']*'|[^>"'/]|\/(?!>))*)(\/?)>/g)) {
    const name = tag.replace(/^svg:/, '').toLowerCase();
    if (end) { while (stack.length && stack.pop().name !== name); continue; }
    const at = {}; for (const [, k, a, b] of raw.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) at[k.toLowerCase()] = a ?? b;
    const css = Object.fromEntries((at.style || '').split(';').map((x) => x.split(':').map((y) => y.trim())).filter((x) => x.length === 2));
    const up = stack[stack.length - 1] || { m: I, skip: false, rule: 'nonzero' };
    const me = { name, m: mul(up.m, transform(at.transform)), skip: up.skip || SKIP.has(name) || (css.display || at.display) === 'none', rule: css['fill-rule'] || at['fill-rule'] || up.rule };
    if (name === 'svg') {
      const vb = nums(at.viewbox || '');
      if (!root) {
        root = true; const w = length(at.width), h = length(at.height);
        if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) unit = w && h ? Math.min(w / vb[2], h / vb[3]) : w ? w / vb[2] : h ? h / vb[3] : unit;
      } else me.m = mul(me.m, [1, 0, 0, 1, +at.x || 0, +at.y || 0]);
    }
    if (!self) stack.push(me);
    if (me.skip) continue;
    const n = (k) => parseFloat(at[k]) || 0; let d = null;
    if (name === 'path') d = at.d;
    else if (name === 'rect' && n('width') && n('height')) {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height'), rx = Math.min(w / 2, n('rx') || n('ry')), ry = Math.min(h / 2, n('ry') || n('rx'));
      d = rx ? `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
    } else if (name === 'circle' || name === 'ellipse') { const rx = n('r') || n('rx'), ry = n('r') || n('ry'), x = n('cx'), y = n('cy'); if (rx && ry) d = `M${x - rx} ${y}A${rx} ${ry} 0 1 1 ${x + rx} ${y}A${rx} ${ry} 0 1 1 ${x - rx} ${y}Z`; }
    else if (name === 'polygon' || name === 'polyline') d = 'M' + nums(at.points || '').join(' ') + 'Z';
    else if (name === 'text' || name === 'use' || name === 'image') ignored.add(name);
    if (d) found.push({ name: at.id || name, d, m: me.m, rule: me.rule });
  }
  const parts = [];
  for (const { name, d, m, rule } of found) {
    const k = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * unit || 1;
    const read = (tol) => pathToRings(d, tol / k).map((r) => r.map(([x, y]) => [(m[0] * x + m[2] * y + m[4]) * unit, (m[1] * x + m[3] * y + m[5]) * unit]));
    let rings = read(0.01); if (rings.reduce((s, r) => s + r.length, 0) > 3000) rings = read(0.2);
    rings = rings.filter((r) => Math.abs(area(r)) > 1e-4 || r.length > 3);
    if (!rings.length) continue;
    const region = cleanRegion(rings, rule); if (region.length) parts.push({ name, region });
  }
  return { parts, ignored: [...ignored] };
};

/** Combine parts into one outline in a 0..1 box: a part inside another one becomes a hole. */
export const joinParts = (parts) => {
  const region = parts.length === 1 ? parts[0].region : cleanRegion(parts.flatMap((p) => p.region));
  if (!region.length) return null;
  const b = bounds(region); if (!(b.w > 0 && b.h > 0)) return null;
  return { w: b.w, h: b.h, rings: region.map((r) => r.map(([x, y]) => [(x - b.x0) / b.w, (y - b.y0) / b.h])) };
};
