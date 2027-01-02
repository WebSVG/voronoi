// Animals as lists of round parts, made by us, CC0. The core makes them solid, see core/src/body.rs. No dependencies.
// x is forward, y to the left, z up, all in mm. Both sides are the same, so a part at y > 0 comes twice.
//
// A collection has one style for all its animals. In this one: large heads, round bodies, short legs, calm faces.
// Parts with the same name belong together, so any animal can turn into any other one. A part that the other one doesn't
// have shrinks into its head or body.
const { sin, cos, PI, hypot, min, max, abs, round } = Math;
const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t;
const norm = (v) => { const l = hypot(...v) || 1; return v.map((c) => c / l); };

// --- parts. soft: width of the joint. last: when its openings come, 0 to 1, or 0 from the back downwards
const part = (name, form, soft, o) => ({ name, soft, last: 0, ink: 0, at: 'body', ...form, ...o });
const egg = (name, c, r, soft, o = {}) => part(name, { c, r, u: norm(o.u || [1, 0, 0]), v: norm(o.v || [0, 1, 0]) }, soft, { ...o, u: norm(o.u || [1, 0, 0]), v: norm(o.v || [0, 1, 0]) });
const line = (name, l, soft, o) => part(name, { l }, soft, o);
// a smooth curve through points [x, y, z, radius], always with 13 points
const curve = (P) => { const g = (i) => P[min(P.length - 1, max(0, i))]; return Array.from({ length: 13 }, (_, q) => { const s = q / 12 * (P.length - 1), i = min(P.length - 2, Math.floor(s)), t = s - i, [a, b, c, d] = [g(i - 1), g(i), g(i + 1), g(i + 2)]; return b.map((_, k) => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)).map((v, k) => k === 3 ? max(.3, v) : v); }); };
const CALM = { last: .8 }, EAR = { last: .85, at: 'head' }, HOT = { last: 2, ink: 1, at: 'head' };

// --- four legs: one list of numbers for all of them
export const KEYS = ['leg', 'legR', 'len', 'front', 'rear', 'neck', 'lean', 'head', 'nose', 'noseR', 'drop', 'earW', 'earH', 'earT', 'earOut', 'earUp', 'tail', 'tailR', 'tailUp', 'trunk', 'horn'];
const four = (v) => (s) => {
  const p = Object.fromEntries(KEYS.map((k, i) => [k, v[i]])), F = p.front * s.round, R = p.rear * s.round, H = p.head * s.head, z = p.leg * s.legs + max(F, R) * .8, X = p.len / 2, A = p.lean * PI / 180;
  const n0 = [X + F * .25, 0, z + F * .3], n1 = [n0[0] + cos(A) * (p.neck + H * .6), 0, n0[2] + sin(A) * (p.neck + H * .6)], h = [n1[0] + H * .12, 0, n1[2] + H * .12];
  const d = norm([1, 0, -p.drop]), tip = [h[0] + d[0] * (H * .55 + p.nose), 0, h[2] - H * .12 + d[2] * (H * .55 + p.nose)], N = p.noseR * s.head;
  const e = norm([-.18, sin(p.earOut), cos(p.earOut)]), up = norm([-.12, sin(p.earOut) * (p.earOut > 1.1 && p.earH > 12 ? .15 : .45), 1]), ex = norm([1, p.earOut > 1 ? -.25 : .25, .12]), ey = norm([up[1] * ex[2] - up[2] * ex[1], up[2] * ex[0] - up[0] * ex[2], up[0] * ex[1] - up[1] * ex[0]]);
  const E = [h[0] - H * .16, e[1] * (H * .8 + p.earW * .35) * (p.earOut > 1.1 ? 1.05 : 1), h[2] + H * p.earUp * .62 + p.earH * s.ears * (p.earUp > .5 ? .62 : .1)];
  const t0 = [-X - R * .72, 0, z + R * .35], T = p.tail, u = p.tailUp;
  const parts = [
    line('body', curve([[-X, 0, z + (R - F) * .1, R], [X, 0, z, F]]), 1),
    ...[['front', X * .92, F], ['back', -X * 1.02, R]].map(([name, x, r]) => line(name, [[x, r * .5, z - r * .2, p.legR * 1.2], [x, r * .58, p.legR * .35, p.legR]], 9, CALM)),
    line('neck', [[...n0, mix(F * .8, H * .7, .35)], [...n1, H * .62]], 12),
    egg('head', h, [H, H * .96, H * .94], 9, { at: 'head' }),
    line('nose', [[h[0] + H * .35, 0, h[2] - H * .15, N * 1.15], [...tip, N * .85]], 8, { last: .9, at: 'head' }),
    ...(p.trunk ? [line('trunk', curve([[0, 0, 6.6], [9, -9, 5.4], [13, -22, 4.4], [19, -30, 3.7], [27, -27, 3.3], [30, -19, 3.2]].map((q) => [tip[0] - 3 + q[0], 0, tip[2] + 1 + q[1], q[2]])), 7, EAR)] : []),
    egg('ear', E, [p.earT, p.earW * s.ears, p.earH * s.ears], 4, { ...EAR, u: ex, v: ey }),
    ...(p.horn ? [line('horn', [[h[0] - H * .25, H * .36, h[2] + H * .75, 1.7], [h[0] - H * .25 - 2, H * .42, h[2] + H * .75 + 7.5, 2.5]], 2, { last: 2, at: 'head' })] : []),
    line('tail', curve([[...t0, p.tailR * .9], [t0[0] - T * .4, 0, t0[2] + T * .22 * u - T * .04, p.tailR * 1.05], [t0[0] - T * (.62 - .12 * abs(u)), 0, t0[2] + T * .62 * u, p.tailR * 1.1], [t0[0] - T * (.72 - .35 * abs(u)), 0, t0[2] + T * .98 * u, p.tailR * .85]]), 5, CALM),
  ];
  return { parts, eye: [h, norm([.8, .56, .2]), 2.4, 7, 3], face: [h, H * 1.12], nose: [tip, N * 1.9], foot: 0, aims: [] };
};

// --- birds and swimmers
const OPEN = { head: 1, round: 1, legs: 1, ears: 1 }; // the style as it was accepted
const wing = (c, along) => Array.from({ length: 12 }, (_, k) => { const i = k / 4 | 0, j = k % 4, x = (j + (i & 1) * .5 - 1.6) * 8.2, z = (i - 1) * 6.6; return [along ? [c[0] + x * .95, 0, c[2] + z - x * .2] : [c[0] - z * 1.15, 0, c[2] + x * .95], [0, 1, 0]]; });
const duck = (s) => { const r = s.round, H = 15.5 * s.head, h = [19, 0, 36 + 11 * r + H * .45]; return {
  parts: [line('body', curve([[-40, 0, 39, 3.5], [-29, 0, 31, 10 * r], [-10, 0, 22, 20.5 * r], [9, 0, 21, 21 * r], [17, 0, 30, 14 * r]]), 1), egg('head', h, [H, H * .96, H * .96], 12, { at: 'head' }), egg('bill', [h[0] + H * 1.06, 0, h[2] - H * .2], [9, 7.4, 2.9], 3.5, { ...HOT, u: [1, 0, .12] }), egg('wing', [-10, 19 * r, 27], [17, 5, 10.5], 5, { u: [1, -.12, -.22] })],
  eye: [h, norm([.72, .62, .3]), 2.4, 7, 3], face: [h, H * 1.12], foot: 0, aims: wing([-10, 0, 27], 1) }; };
const turtle = (s) => { const r = s.round, H = 10.5 * s.head, h = [39, 0, 19 + H * .25], c = [0, 0, 6]; return {
  parts: [line('body', curve([[-20, 0, 12, 8], [20, 0, 12, 8]]), 1), egg('shell', [0, 0, 13], [33, 28, 21 * r], 1), egg('rim', [0, 0, 13], [37.5, 32.5, 3.6], 4), egg('belly', [0, 0, 6], [31, 26, 7], 3), line('neck', [[24, 0, 13, 8], [34, 0, 17, 7]], 5, { last: .7 }), egg('head', h, [H * 1.12, H * .92, H * .9], 6, { at: 'head' }),
    ...[['front', 22, 24, 33, 42, 1], ['back', -22, 22, -32, 34, .8]].map(([name, x, y, X, Y, q]) => line(name, [[x, y, 7, 6.5 * q], [X, Y, 3.4, 4.6 * q]], 5, CALM)), line('tail', curve([[-32, 0, 9, 4], [-43, 0, 4, 1.5]]), 4, CALM)],
  eye: [h, norm([.7, .64, .3]), 2.4, 7, 3], face: [h, H * 1.12], foot: 0, calm: [[0, 0, 17], 30, 1.5, 0], // plates of the shell: five along the back, four on each side and two rings that meet at the edge
  aims: [...[-2, -1, 0, 1, 2].map((i) => [c, [i * .62, 0, 1 - abs(i) * .1]]), ...[-1.5, -.5, .5, 1.5].map((i) => [c, [i * .62, .78, .62]]), ...Array.from({ length: 22 }, (_, i) => { const w = PI * ((i >> 1) + .5) / 11; return [[0, 0, 13], [cos(w) * 1.05, sin(w), i & 1 ? .2 : -.24]]; })] }; };

/** the animals of a collection. name, colour, colour of beak or bill, and its parts for a style */
export const COLLECTIONS = {
  round: { t: 'Round animals', animals: {
    duck: { t: 'Duck', ink: '#f6c425', shape: duck },
    turtle: { t: 'Turtle', ink: '#3e8f6b', shape: turtle },
    elephant: { t: 'Elephant', ink: '#5f86ad', shape: four([15, 8.5, 30, 22, 21, 4, 35, 17, 4, 8, .25, 15, 17, 2.6, 1.15, .1, 16, 2, -.7, 1, 0]) },
  } },
};
export const ANIMALS = Object.assign({}, ...Object.values(COLLECTIONS).map((c) => c.animals)), HOTINK = '#e5772e', EYE = '#1d1420';

// --- one animal turning into another: part by part
const gone = (p, other) => { const h = other.parts.find((q) => q.name === 'head').c, b = other.parts.find((q) => q.name === 'body').l, to = p.at === 'head' ? h : b.map((q) => q.slice(0, 3)).sort((x, y) => { const m = p.c || p.l[0], d = (q) => hypot(...q.map((v, i) => v - m[i])); return d(x) - d(y); })[0]; return p.l ? { ...p, l: p.l.map(() => [...to, .5]) } : { ...p, c: to, r: [.5, .5, .5] }; };
const blend = (a, b, t) => ({ ...(t < .5 ? a : b), soft: mix(a.soft, b.soft, t), ...(a.l ? { l: mix(a.l, b.l, t) } : { c: mix(a.c, b.c, t), r: mix(a.r, b.r, t), u: norm(mix(a.u, b.u, t)), v: norm(mix(a.v, b.v, t)) }) });
const between = (A, B, t) => {
  if (t <= 0) return A; if (t >= 1) return B;
  const parts = []; for (const a of A.parts) { const b = B.parts.find((q) => q.name === a.name); parts.push(blend(a, b || gone(a, B), t)); } for (const b of B.parts) if (!A.parts.some((q) => q.name === b.name)) parts.push(blend(gone(b, A), b, t));
  const near = t < .5 ? A : B;
  return { ...near, parts, ...(min(t, 1 - t) > .25 && { aims: [], calm: null }), eye: mix(A.eye, B.eye, t).map((v, i) => i === 3 ? round(v) : v), face: mix(A.face, B.face, t), foot: mix(A.foot, B.foot, t) };
};
export const shapeOf = (id, to, t, style) => { const s = { ...OPEN, ...style }, a = ANIMALS[id].shape(s); return to && to !== id && t > 0 ? between(a, ANIMALS[to].shape(s), t) : a; };

// without the points that lie on a straight way
const few = (l) => l.filter((p, i) => { const a = l[i - 1], b = l[i + 1]; if (!a || !b) return true; const d = b.map((v, k) => v - a[k]), t = d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / (d.reduce((s, v) => s + v * v, 0) || 1); return hypot(...p.map((v, k) => v - a[k] - d[k] * t)) > 1e-6; });

/** the numbers for the core. o: animal, to, turn (0 to 1), style, size (1 as drawn), step, bar, wall, open (0 to 1), cell, round (0 to 1), seed, disk ([width, height] or null) */
export const bodyJob = (o, stl) => {
  const A = shapeOf(o.animal, o.to, o.turn, o.style), k = o.size || 1, x = (p) => p.map((v) => v * k), wall = o.wall, a = [stl ? 21 : 20, o.step, o.bar, wall, o.open, o.cell, o.round, o.seed];
  a.push(A.parts.length);
  for (const p of A.parts) { const thick = p.l ? max(...p.l.map((q) => q[3])) : min(...p.r); a.push(p.soft * k, p.last, p.ink === 0 && thick * k > wall + 2 ? 1 : 0, p.ink); if (p.l) { const l = few(p.l); a.push(0, l.length, ...l.flatMap(x)); } else a.push(1, ...x(p.c), ...x(p.r), ...p.u, ...p.v); }
  const spots = [[...x(A.face[0]), A.face[1] * k, .78, 1], ...(A.nose ? [[...x(A.nose[0]), A.nose[1] * k, .85, .95]] : []), ...(A.calm ? [[...x(A.calm[0]), A.calm[1] * k, A.calm[2], A.calm[3]]] : [])];
  a.push(spots.length, ...spots.flat(), A.aims.length, ...A.aims.flatMap(([p, d]) => [...x(p), ...d]), 1, ...x(A.eye[0]), ...A.eye[1], A.eye[2] * k, A.eye[3], A.eye[4]);
  a.push(...(o.disk ? [A.foot * k, o.disk[0] / 2, o.disk[1]] : [0, 0, 0]));
  return new Uint8Array(new Float64Array(a).buffer);
};
