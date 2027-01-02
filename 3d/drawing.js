// The drawing with measures that lies on the cut of an object. It only makes SVG: a place in mm becomes a place on the screen by P, which the page gives.
// A place of the drawing is [x, z]: x from the middle axis to the right, z up from the ground. Its outline is the one of ../app/objects.js.
import { OBJECTS, bodyOf, radius, aboveOf } from '../app/objects.js';
export const mm = (v) => String(Math.round(v * 10) / 10);
const N = 72, turns = (n = N) => Array.from({ length: n + 1 }, (_, i) => i / n), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** m: the sizes of the object, wall, twin (the depth behind the first net) and became. Gives the outline to the right of the axis, outside and inside. left: the same to the left, for what isn't round */
export const outline = (o, m) => {
  const [w, h, form] = bodyOf(o, m);
  if (o === 'ball') { const arc = (r) => turns().map((t) => [r * Math.sin(Math.PI * t), w / 2 - r * Math.cos(Math.PI * t)]); return { w, h, out: arc(w / 2), inn: arc(w / 2 - m.skin), thick: m.skin, r: (z) => Math.sqrt(Math.max(0, z * (w - z))) }; }
  const { kind, open } = OBJECTS[o], r = (z) => w / 2 * radius(kind, Math.min(1, Math.max(0, z / h)), form), thick = m.became === 'net' || !m.twin ? m.wall + (m.twin || 0) : 2 * m.wall + m.twin, base = open ? 0 : Math.max(m.wall, 1.2), e = h / 400, above = aboveOf(m);
  const side = (k) => { const q = (z) => r(z) * (above ? above.cross(Math.min(1, Math.max(0, z / h)))[k] : 1); return { r: q, out: turns().map((t) => [q(h * t), h * t]), inn: turns().map((t) => { const z = base + (h - base) * t; return [Math.max(0.5, q(z) - thick * Math.hypot(1, (r(z + e) - r(z - e)) / (2 * e))), z]; }) }; };
  return { w, h, thick, ...side(0), left: above && side(1) };
};
/** what is measured. a, b: the ends of its line. off: the line stands beside the object, on this side. from: where its thin lines start. level: a width at this height. hold: the dot, and what a place of it means. lens: a thin one, shown in the magnifier */
export const measures = (o, m) => {
  const { w: round, h, r, left } = outline(o, m), w = o === 'ball' ? round : 2 * Math.max(m.w / 2 || 0, r(0), r(h)), l = left?.r || r;
  if (o === 'animal') return {};
  if (o === 'ball') return { w: { a: [-w / 2, h / 2], b: [w / 2, h / 2], level: h / 2, hold: [[w / 2, h / 2], (x) => ({ w: 2 * x })] }, skin: { lens: [w / 2 * Math.sin(2.1), h / 2 - w / 2 * Math.cos(2.1)] } };
  const tall = { a: [-w / 2, 0], b: [-w / 2, h], off: [-1, 0], from: [[-l(0), 0], [-l(h), h]], hold: [[0, h], (x, z) => ({ h: z })] }, thin = { lens: [r(h * 0.72), h * 0.72] }, wide = (x, z, k, off) => ({ a: [-x, z], b: [x, z], off, level: z, hold: [[x, z], (q) => ({ [k]: 2 * q })] });
  if (OBJECTS[o].kind === 1) { const z = h * m.at / 100, neck = h * (bodyOf(o, m)[2][4] || 1), w = m.w; return { h: tall, w: { ...wide(w / 2, z, 'w'), hold: [[w / 2, z], (x, y) => ({ w: 2 * x, at: y / h * 100 })] }, at: { a: [w / 2, 0], b: [w / 2, z], off: [1, 0], from: [[r(0), 0], [w / 2, z]] }, neck: wide(m.neck / 2, neck, 'neck', [0, neck < h ? 0 : 1]), wall: thin, twin: thin }; }
  if (m.nx) { const a = m.nx * m.rx / 2 + (m.nx - 1) * m.thin / 2, z = h * 0.55; return { h: tall, rx: { a: [-a, z], b: [-a + m.rx, z] }, wall: thin, twin: thin }; }
  const mid = m.curve || m.rings || m.above ? r(h / 2) - m.belly : (m.top + m.low) / 4; return { h: tall, top: wide(m.top / 2, h, 'top', [0, 1]), low: wide(m.low / 2, 0, 'low', [0, -1]), belly: { a: [mid, h / 2], b: [mid + m.belly, h / 2], hold: [[mid + m.belly, h / 2], (x) => ({ belly: x - mid })] }, wall: thin, twin: thin };
};

const path = (pts) => 'M' + pts.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L'), flip = (l) => l.map(([x, z]) => [-x, z]), line = (P, l) => path(l.map(([x, z]) => P(x, z)));
const section = (P, o, m) => { const { out, inn, left } = outline(o, m), b = left || { out, inn }, back = (l) => l.slice().reverse(); return OBJECTS[o].open ? [[...out, ...back(inn)], flip([...b.out, ...back(b.inn)])].map((l) => line(P, l) + 'Z').join('') : line(P, [...out, ...back(inn), ...flip(b.inn), ...flip(b.out).reverse()]) + 'Z'; };
const paper = (P, w, h) => { let s = ''; const a = Math.ceil(w / 20 + 1) * 10, b = Math.ceil(h / 10 + 0.5) * 10; for (let x = -a; x <= a; x += 10) s += line(P, [[x, 0], [x, b]]); for (let z = 0; z <= b; z += 10) s += line(P, [[-a, z], [a, z]]); return `<path class="dgrid" d="${s}"/>`; };
/** words along a line, readable from the left or from below. away: the side of the line they stand on, as a place on the screen to keep away from */
const words = (A, B, t, hot, away) => {
  let q = Math.atan2(B[1] - A[1], B[0] - A[0]); if (q > Math.PI / 2 - 0.01) q -= Math.PI; else if (q <= -Math.PI / 2 - 0.01) q += Math.PI; const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], up = [Math.sin(q), -Math.cos(q)], side = away && (mid[0] - away[0]) * up[0] + (mid[1] - away[1]) * up[1] < -4 ? -1 : 1;
  return `<text class="${hot}" text-anchor="middle" dominant-baseline="central" transform="translate(${(mid[0] + up[0] * side * 14).toFixed(1)} ${(mid[1] + up[1] * side * 14).toFixed(1)}) rotate(${(q * 180 / Math.PI).toFixed(1)})">${t}</text>`;
};
const ends = (A, B) => { const l = dist(A, B) || 1, n = [-(B[1] - A[1]) / l * 6, (B[0] - A[0]) / l * 6]; return [A, B].map((p) => path([[p[0] - n[0], p[1] - n[1]], [p[0] + n[0], p[1] + n[1]]])).join(''); };
/** one line with its ends and its words */
export const dimension = (A, B, t, hot = '', away = null) => `<path class="dm ${hot}" d="${path([A, B])}${ends(A, B)}"/>${t ? words(A, B, t, hot, away) : ''}`;
const placed = (x, gap) => { const o = x.off || [0, 0]; return [[x.a[0] + o[0] * gap, x.a[1] + o[1] * gap], [x.b[0] + o[0] * gap, x.b[1] + o[1] * gap]]; };

/** the magnifier: a piece of the wall, the outside on the right. Its scale stays while a thickness changes, or nobody would see the change */
const lens = (P, at, W, o, m, on, name) => {
  const R = Math.min(62, W * 0.13), cx = W - R - 14, cy = R + 36, ball = o === 'ball', { thick } = outline(o, m), two = m.twin && m.became !== 'net', span = ball || on === 'wall' ? 5 : [5, 10, 20, 40, 80].find((s) => s >= thick * 1.1) || 80, q = 1.68 * R / span, x1 = cx + R * 0.84, hot = (k) => k === on ? 'hot' : '', px = dist(P(1, 0), P(0, 0)) || 1;
  const band = (a, b) => `<rect class="dbar" x="${x1 - b * q}" y="${cy - R}" width="${Math.max(0, b - a) * q}" height="${2 * R}"/>`, foam = (a, b) => { const r = Math.max(5, Math.min(13, (b - a) * q / 2.6)), c = Math.max(1, Math.round((b - a) * q / (r * 2.3))), dx = (b - a) * q / c; let s = band(a, b); for (let i = 0; i < c; i++) for (let j = -6; j < 7; j++) s += `<circle class="dair" cx="${x1 - a * q - dx * (i + 0.5)}" cy="${cy + (j + (i % 2) / 2) * r * 2.3}" r="${r}"/>`; return s; };
  const body = ball ? band(0, m.skin) + foam(m.skin, span * 1.3) : !two ? band(0, thick) : band(0, m.wall) + band(m.wall + m.twin, thick) + (m.became === 'foam' ? foam(m.wall, m.wall + m.twin) : ''), arrow = (k, a, b, y) => `<path class="dm ${hot(k)}" d="M${x1 - a * q} ${y}H${x1 - b * q}M${x1 - a * q} ${y - 6}v12M${x1 - b * q} ${y - 6}v12"/>`, key = ball ? 'skin' : on === 'twin' || (m.twin && on !== 'wall') ? 'twin' : 'wall';
  return `${at ? `<path class="dhint" d="${path([at, [cx - R * 0.7, cy + R * 0.7]])}"/><circle class="dm" cx="${at[0]}" cy="${at[1]}" r="7"/>` : ''}<clipPath id="dclip"><circle cx="${cx}" cy="${cy}" r="${R}"/></clipPath><circle class="dlens" cx="${cx}" cy="${cy}" r="${R}"/><g clip-path="url(#dclip)">${body}${ball ? arrow('skin', 0, m.skin, cy) : arrow('wall', 0, m.wall, cy - 14) + (m.twin ? arrow('twin', m.wall, m.wall + m.twin, cy + 14) : '')}</g><circle class="dm" cx="${cx}" cy="${cy}" r="${R}"/><text text-anchor="middle" class="${hot(key)}" x="${Math.min(cx, W - 60)}" y="${cy - R - 11}">${name(key)} ${mm(m[key])} mm</text><text text-anchor="middle" x="${cx}" y="${cy + R + 18}">${Math.max(1, Math.round(q / px))}× larger</text>`;
};

/**
 * The whole picture. P: a place of the cut on the screen, null when the object is whole. F: the same for an upright plane that faces the eye. ring: (radius, angle, z) on the screen.
 * eye: { az, el } where it looks from, the cut faces az = -90°. on: the size that is touched. help: it was touched a moment ago. gap: mm between the object and its lines
 */
export const draw = ({ o, m, P, F, ring, eye, on, help, gap, W, name, full }) => {
  const { w, h, out, left } = outline(o, m), x = measures(o, m), face = -Math.sin(eye.az) * Math.cos(eye.el), behind = !P || face < 0.02, side = Math.abs(face), mid = F(0, h / 2), px = dist(F(-10, h / 2), F(10, h / 2)) / 20 || 1, say = (k) => k === 'at' ? `${mm(h * m.at / 100)} mm` : `${mm(m[k])} mm`, hot = (k) => k === on ? 'hot' : '';
  // how much of its true length a line on the cut shows from here, 0 to 1
  const clear = (e) => { const [a, b] = placed(e, gap), l = dist(a, b) * px; return behind ? 0 : l < 1 ? 1 : dist(P(...a), P(...b)) / l; }, list = Object.entries(x).filter(([, e]) => e.a).sort(([k]) => k === on ? 1 : -1); let s = '';
  if (!behind) {
    s += (side > 0.12 ? paper(P, w, h) : '') + `<path class="dwall" d="${section(P, o, m)}"/>`;
    for (const [k, e] of list) { const ok = clear(e) > 0.4, [a, b] = placed(e, gap), A = P(...a), B = P(...b); s += (e.off && ok ? (e.from || [e.a, e.b]).map((f, i) => `<path class="dthin" d="${line(P, [f, i ? b : a])}"/>`).join('') : '') + dimension(A, B, ok ? `${full || k === on ? name(k) + ' ' : ''}${say(k)}` : '', hot(k), e.off ? mid : null) + (ok ? `<path class="dtap" data-pick="${k}" d="${path([A, B])}"/>` : ''); }
  } else if (P) s += `<path class="dwall far" d="${section(P, o, m)}"/>`;
  s += lens(F, !behind && side > 0.12 ? P(...(x.skin || x.wall).lens) : null, W, o, m, on, name);
  if (!behind && side > 0.35) for (const [k, e] of list) if (e.hold) { const [a, b] = P(...e.hold[0]); s += `<circle class="dk ${hot(k)}" cx="${a}" cy="${b}" r="9"/><circle class="dhit" data-hold="${k}" cx="${a}" cy="${b}" r="24"/>`; }
  // the touched size is hard to see on the cut from here: for a moment it gets lines of its own
  const e = x[on]; if (help && e?.a && clear(e) < 0.55) {
    const t = `${name(on)} ${say(on)}`, shape = (Q) => `<path class="dhelp" d="${line(Q, [...out, ...flip((left || { out }).out).reverse()])}Z"/>`;
    if (e.level !== undefined) { const r = e.b[0], q = eye.az + Math.PI / 2; s += `<path class="dm hot" d="${path(turns().map((t) => ring(r, t * 2 * Math.PI, e.level)))}"/>` + dimension(ring(-r, q, e.level), ring(r, q, e.level), t, 'hot'); }
    else if (eye.el < 1) { const [a, b] = placed(e, gap); s += shape(F) + dimension(F(...a), F(...b), t, 'hot', e.off ? mid : null); }
    else { const k = Math.min(110 / w, 110 / h), Q = (a, b) => [88 + a * k, 152 - b * k]; s += `<rect class="dcard" x="8" y="8" width="160" height="162" rx="8"/>` + shape(Q) + dimension(Q(...e.a), Q(...e.b), '', 'hot') + `<text class="hot" text-anchor="middle" x="88" y="28">${t}</text>`; } // from above a height is only a dot
  }
  return s;
};
/** a flat piece: its box on the ground, in mm, by a place in space on the screen */
export const plate = (at, b, on) => {
  const g = Math.max(b.w, b.h) * 0.06, [x, y] = [b.w / 2, b.h / 2], mid = at(0, 0, 0), l = [[[-x, -y - g, 0], [x, -y - g, 0], `Width ${mm(b.w)} mm`, 'w'], [[x + g, -y, 0], [x + g, y, 0], `Height ${mm(b.h)} mm`, 'h'], [[-x - g, -y, 0], [-x - g, -y, b.t], `${on === 't' ? 'Total height ' : ''}${mm(b.t)} mm`, 't']];
  return l.map(([a, c, t, k]) => dimension(at(...a), at(...c), t, k && k === on ? 'hot' : '', mid)).join('');
};
