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
const CALM = { last: .8 }, EAR = { last: .85, at: 'head' }, HOT = { last: 2, ink: 1, at: 'head' }, FOOT = { last: 2, ink: 1 };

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
    ...[['front', X * 1.12, F], ['back', -X * 1.02, R]].map(([name, x, r]) => line(name, [[x, r * .5, z - r * .2, p.legR * 1.2], [x, r * .58, p.legR * .35, p.legR]], 9, CALM)),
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
    ...[['front', 19, 15, 33, 42, 1], ['back', -19, 14, -32, 34, .8]].map(([name, x, y, X, Y, q]) => line(name, [[x, y, 7, 6.5 * q], [X, Y, 3.4, 4.6 * q]], 5, CALM)), line('tail', curve([[-32, 0, 9, 4], [-43, 0, 4, 1.5]]), 4, CALM)],
  eye: [h, norm([.7, .64, .3]), 2.4, 7, 3], face: [h, H * 1.12], foot: 0, calm: [[0, 0, 17], 30, 1.5, 0], // plates of the shell: five along the back, four on each side and two rings that meet at the edge
  aims: [...[-2, -1, 0, 1, 2].map((i) => [c, [i * .62, 0, 1 - abs(i) * .1]]), ...[-1.5, -.5, .5, 1.5].map((i) => [c, [i * .62, .78, .62]]), ...Array.from({ length: 22 }, (_, i) => { const w = PI * ((i >> 1) + .5) / 11; return [[0, 0, 13], [cos(w) * 1.05, sin(w), i & 1 ? .2 : -.24]]; })] }; };

const whale = (s) => { const r = s.round, H = 21 * r, z = 17; return { // it lies on its belly
  parts: [line('body', curve([[-46, 0, z + 21, 4], [-38, 0, z + 10, 6.5 * r], [-20, 0, z + 1, 14 * r], [4, 0, z, 21.5 * r], [20, 0, z, H]]), 1), egg('head', [20, 0, z], [H * s.head, H * s.head * .99, H * s.head * .98], 6, { at: 'head' }), egg('fluke', [-50, 9, z + 27], [7.5, 13, 2.8], 5, { ...CALM, u: [.8, -.35, -.5], v: [-.35, .85, .1] }), egg('wing', [10, 23 * r, 9], [7, 13, 2.6], 5, { ...CALM, u: [.85, .5, .1], v: [-.45, .8, -.3] })],
  eye: [[20, 0, z], norm([.62, .8, .02]), 2.4, 7, 3], face: [[34, 0, z], 15], foot: 9, // rows of long cells along the throat, like its folds
  aims: Array.from({ length: 20 }, (_, k) => { const i = k / 4 | 0, j = k % 4; return [[26 - i * 11, 0, z], [(i ? 0 : .35) + (j & 1 ? .12 : 0), cos(.25 - j * .4), sin(.25 - j * .4) - .1]]; }) }; };

const owl = (s) => { const r = s.round, H = 19 * s.head, h = [3, 0, 46 + H * .55]; return {
  parts: [line('body', curve([[-4, 0, 18 * r - 4, 18 * r], [-2, 0, 30, 21 * r], [1, 0, 46, 18.5 * r]]), 1), egg('head', h, [H * .94, H * 1.08, H * .9], 12, { at: 'head' }), line('tuft', [[h[0], H * .62, h[2] + H * .55, 4.6], [h[0] + 1, H * .88, h[2] + H * .55 + 11 * s.ears, 1.5]], 6, { last: 2, at: 'head' }), line('beak', [[h[0] + H * .88, 0, h[2] - 1, 3], [h[0] + H * 1.16, 0, h[2] - 7, 1.2]], 2, HOT),
    egg('wing', [-4, 20 * r, 30], [13, 5, 19], 5, { u: [1, 0, .2] }), line('foot', [[4, 6 * r, 5, 4.4], [18, 9, 1, 3.6]], 4, FOOT), line('tail', curve([[-10 * r, 0, 12, 8], [-26, 0, 5, 4]]), 7, CALM)],
  eye: [h, norm([.86, .5, .16]), 4.1, 9, 2.5], face: [h, H * 1.12], foot: 0, aims: wing([-4, 0, 30]) }; };
const penguin = (s) => { const r = s.round, H = 15 * s.head, h = [4, 0, 54 + H * .5]; return {
  parts: [line('body', curve([[-3, 0, 17 * r - 3, 17 * r], [-1, 0, 28, 20 * r], [2, 0, 44, 16 * r], [3, 0, 54, 12 * r]]), 1), egg('head', h, [H, H * .98, H * .96], 11, { at: 'head' }), line('beak', [[h[0] + H * .8, 0, h[2] - 1.5, 3.6], [h[0] + H * 1.55, 0, h[2] - 3.5, 1.3]], 3, HOT),
    egg('wing', [-2, 21.5 * r, 31], [7.5, 2.9, 18], 4, { ...CALM, u: [1, 0, .18], v: [0, 1, .3] }), line('foot', [[3, 6 * r, 5, 5.4], [19, 11, 1.2, 4]], 4, FOOT), line('tail', curve([[-8 * r, 0, 9, 6], [-23, 0, 2, 2.5]]), 6, CALM)],
  eye: [h, norm([.78, .55, .3]), 2.4, 7, 3], face: [h, H * 1.12], foot: 0, aims: [] }; };
const fish = (s) => { const r = s.round, scales = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) { const x = 9 - i * 7.2, z = 30 + (j - 3 + (i & 1 ? .5 : 0)) * 7.4; if (hypot((x - 4) / 29, (z - 30) / (23 * r)) < .85) scales.push([[x, 0, z], [0, 1, 0]]); } return {
  parts: [line('body', curve([[-26, 0, 30, 5], [-12, 0, 30, 9 * r], [20, 0, 30, 9 * r]]), 1), egg('trunk of a fish', [4, 0, 30], [29, 12 * r, 23 * r], 4), egg('head', [22, 0, 30], [9 * s.head, 8.5 * s.head, 12 * s.head], 6, { at: 'head' }), egg('fluke', [-39, 2, 38], [7, 3, 15], 5, { ...CALM, u: [1, 0, .55] }), egg('fluke below', [-39, 0, 22], [7, 3, 15], 5, { ...CALM, u: [1, 0, -.55] }),
    egg('fin', [0, 0, 30 + 22 * r], [15, 2.8, 10], 5, { ...EAR, at: 'body', u: [1, 0, .25] }), egg('wing', [1, 13.5 * r, 25], [9, 2.6, 5.5], 3, { ...CALM, u: [1, -.45, .25] }), line('stand', [[-9, 0, 4, 8.5], [8, 0, 4, 9]], 8, { last: 2 }), line('nose', [[31, 0, 28, 5], [34, 0, 28, 4.4]], 4, HOT)],
  eye: [[20, 0, 32], norm([.22, .95, .22]), 2.4, 7, 3], face: [[24, 0, 32], 14], foot: 0, aims: scales }; };

/** the animals of a collection. name, colour, colour of beak or bill, and its parts for a style */
export const COLLECTIONS = {
  round: { t: 'Round animals', animals: {
    duck: { t: 'Duck', cells: 120, ink: '#f6c425', shape: duck },
    turtle: { t: 'Turtle', cells: 80, ink: '#3e8f6b', shape: turtle },
    elephant: { t: 'Elephant', cells: 170, ink: '#5f86ad', shape: four([15, 8.5, 30, 22, 21, 4, 35, 17, 4, 8, .25, 15, 17, 2.6, 1.15, .1, 16, 2, -.7, 1, 0]) },
    whale: { t: 'Whale', cells: 130, ink: '#2f7f9e', shape: whale },
    giraffe: { t: 'Giraffe', cells: 170, ink: '#e9a23b', shape: four([34, 4.6, 26, 15, 12.5, 46, 72, 10, 11, 6, .3, 3, 6.5, 2.2, 1.15, .75, 18, 1.8, -.8, 0, 1]) },
    cat: { t: 'Cat', cells: 150, ink: '#6a5c94', shape: four([15, 4.6, 27, 12.5, 13, 5, 50, 14, 3.5, 6, .2, 6, 9, 2.8, .62, .95, 34, 3.2, .95, 0, 0]) },
    bear: { t: 'Bear', cells: 150, ink: '#a5623f', shape: four([12, 8, 27, 19, 20, 4, 30, 16.5, 7, 7.5, .3, 5.5, 5.5, 3, .75, .85, 4, 4.5, .2, 0, 0]) },
    fox: { t: 'Fox', cells: 150, ink: '#dd5a2b', shape: four([16, 4.2, 28, 12, 12.5, 6, 45, 13, 11, 4, .35, 6.5, 11, 2.6, .6, .95, 30, 8, .15, 0, 0]) },
    rabbit: { t: 'Rabbit', cells: 130, ink: '#efe6dc', shape: four([7, 5.5, 17, 12, 17, 4, 50, 13, 3.5, 6, .2, 4.5, 20, 3, .35, 1, 3, 6, .5, 0, 0]) },
    owl: { t: 'Owl', cells: 150, ink: '#8a5a83', shape: owl },
    penguin: { t: 'Penguin', cells: 130, ink: '#2f5078', shape: penguin },
    fish: { t: 'Fish', cells: 110, ink: '#e0574f', shape: fish },
  } },
};
// a design keeps the place of its animal in this list, so new ones only come at the end
export const ANIMALS = Object.assign({}, ...Object.values(COLLECTIONS).map((c) => c.animals)), IDS = Object.keys(ANIMALS), HOTINK = '#e5772e', EYE = '#1d1420';

// --- one animal turning into another: part by part
const gone = (p, own, other) => { // it stays at the same place along the body, which goes from the back to the front in every animal
  const line = (A) => A.parts.find((q) => q.name === 'body').l, m = p.c || p.l[0], far = line(own).map((q) => hypot(...m.map((v, i) => i < 3 ? v - q[i] : 0)) - q[3]), to = p.at === 'head' ? other.parts.find((q) => q.name === 'head').c : line(other)[far.indexOf(min(...far))].slice(0, 3);
  return p.l ? { ...p, l: p.l.map(() => [...to, .5]) } : { ...p, c: to, r: [.5, .5, .5] };
};
const blend = (a, b, t) => ({ ...(t < .5 ? a : b), soft: mix(a.soft, b.soft, t), ...(a.l ? { l: mix(a.l, b.l, t) } : { c: mix(a.c, b.c, t), r: mix(a.r, b.r, t), u: norm(mix(a.u, b.u, t)), v: norm(mix(a.v, b.v, t)) }) });
const between = (A, B, t) => {
  if (t <= 0) return A; if (t >= 1) return B;
  const parts = []; for (const a of A.parts) { const b = B.parts.find((q) => q.name === a.name); parts.push(blend(a, b || gone(a, A, B), t)); } for (const b of B.parts) if (!A.parts.some((q) => q.name === b.name)) parts.push(blend(gone(b, B, A), b, t));
  const near = t < .5 ? A : B;
  return { ...near, parts, ...(min(t, 1 - t) > .25 && { aims: [], calm: null }), eye: mix(A.eye, B.eye, t).map((v, i) => i === 3 ? round(v) : v), face: mix(A.face, B.face, t), foot: mix(A.foot, B.foot, t) };
};
export const shapeOf = (id, to, t, style, deep = 2.5) => { const s = { ...OPEN, ...style }, a = ANIMALS[id].shape(s); return stand(to && to !== id && t > 0 ? between(a, ANIMALS[to].shape(s), t) : a, deep); };
// it goes down until its lowest place is so many mm under the ground, where it is cut flat to stand on
const stand = (A, deep) => {
  const low = min(...A.parts.map((p) => p.l ? min(...p.l.map((q) => q[2] - q[3])) : p.c[2] - hypot(p.r[0] * p.u[2], p.r[1] * p.v[2], p.r[2] * (p.u[0] * p.v[1] - p.u[1] * p.v[0])))), by = low + deep; if (by <= 0) return A; const z = (p) => p.map((v, i) => i === 2 ? v - by : v);
  return { ...A, parts: A.parts.map((p) => p.l ? { ...p, l: p.l.map(z) } : { ...p, c: z(p.c) }), eye: [z(A.eye[0]), ...A.eye.slice(1)], face: [z(A.face[0]), A.face[1]], aims: A.aims.map(([p, d]) => [z(p), d]), ...(A.nose && { nose: [z(A.nose[0]), A.nose[1]] }), ...(A.calm && { calm: [z(A.calm[0]), ...A.calm.slice(1)] }) };
};

// without the points that lie on a straight way
const few = (l) => l.filter((p, i) => { const a = l[i - 1], b = l[i + 1]; if (!a || !b) return true; const d = b.map((v, k) => v - a[k]), t = d.reduce((s, v, k) => s + v * (p[k] - a[k]), 0) / (d.reduce((s, v) => s + v * v, 0) || 1); return hypot(...p.map((v, k) => v - a[k] - d[k] * t)) > 1e-6; });

// where the feet stand outside the disk, a flat bar leads to each of them, so that everything is one piece
const armsOf = (A, k, [w, h]) => A.parts.some((p) => p.name === 'belly') ? [] : A.parts.filter((p) => ['front', 'back'].includes(p.name)).map((p) => p.l.at(-1)).filter((q) => hypot((q[0] - A.foot) * k, q[1] * k) - q[3] * k > w / 2 - 1.5).map((q) => { const r = max(1.6, h / 2); return [[A.foot * k, 0, h - r, r], [q[0] * k, q[1] * k, h - r, r]]; });

/** the numbers for the core. o: animal, to, turn (0 to 1), style, size (1 as drawn), step, bar, wall, open (0 to 1), cell (its width in mm, or minus how many), round (0 to 1), seed, disk ([width, height] or null) */
export const bodyJob = (o, stl) => {
  const A = shapeOf(o.animal, o.to, o.turn, o.style, 2.5 / (o.size || 1)), k = o.size || 1, x = (p) => p.map((v) => v * k), wall = o.wall, a = [stl ? 21 : 20, o.step, o.bar, wall, o.open, o.cell, o.round, o.seed];
  const arms = o.disk ? armsOf(A, k, o.disk) : []; a.push(A.parts.length + arms.length);
  for (const p of A.parts) { const thick = p.l ? max(...p.l.map((q) => q[3])) : min(...p.r); a.push(p.soft * k, p.last, p.ink === 0 && thick * k > wall + 2 ? 1 : 0, p.ink); if (p.l) { const l = few(p.l); a.push(0, l.length, ...l.flatMap(x)); } else a.push(1, ...x(p.c), ...x(p.r), ...p.u, ...p.v); }
  for (const l of arms) a.push(.5, 2, 0, 0, 0, 2, ...l.flat());
  const spots = [[...x(A.face[0]), A.face[1] * k, .85, 1], ...(A.nose ? [[...x(A.nose[0]), A.nose[1] * k, 1, .95]] : []), ...(A.calm ? [[...x(A.calm[0]), A.calm[1] * k, A.calm[2], A.calm[3]]] : [])];
  a.push(spots.length, ...spots.flat(), A.aims.length, ...A.aims.flatMap(([p, d]) => [...x(p), ...d]), 1, ...x(A.eye[0]), ...A.eye[1], A.eye[2] * k, A.eye[3], A.eye[4]);
  a.push(...(o.disk ? [A.foot * k, o.disk[0] / 2, o.disk[1]] : [0, 0, 0]));
  return new Uint8Array(new Float64Array(a).buffer);
};
