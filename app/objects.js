// Objects that the cells can be rolled around, kept as formulas. Their sizes are in mm and can all be changed.
// dims: id, name, from, to, first value, unit when it is not mm, step when it is not 1. The same outline as `profile` in core/src/roll.rs
const tall = (a, b, v) => ['h', 'Height', a, b, v];
export const OBJECTS = {
  vase: { t: 'Vase', kind: 1, open: false, dims: [tall(60, 240, 124), ['w', 'Widest', 40, 180, 84], ['at', 'Widest at', 20, 75, 34, '%'], ['neck', 'Neck', 16, 120, 30]] },
  lamp: { t: 'Lamp shade', kind: 0, open: true, dims: [tall(50, 240, 100), ['top', 'Top', 30, 200, 60], ['low', 'Bottom', 40, 240, 120], ['belly', 'Belly', -20, 60, 0]] },
  // cells in space instead of around it, see core/src/foam.rs. bars, cells: what it can have
  ball: { t: 'Foam ball', kind: 3, foam: true, open: true, bars: [1.2, 5], cells: [12, 250], dims: [['w', 'Width', 40, 160, 70], ['skin', 'Skin', 1.2, 4, 1.4, '', 0.1]] }
};
/** the cells fill this design instead of going around it */
export const isFoam = (id) => !!OBJECTS[id]?.foam;
export const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
export const dimsOf = (id) => Object.fromEntries(OBJECTS[id].dims.map(([k, , , , v]) => [k, v]));
/** width, height and the three numbers of the outline */
export const bodyOf = (id, m) => {
  if (id === 'ball') return [m.w, m.w, [m.skin, 0, 0]];
  if (id === 'vase') { const w = Math.max(m.w, m.neck); return [w, m.h, [0.72, Math.max(0.12, m.neck / w), m.at / 100]]; }
  const f = (t) => m.low + (m.top - m.low) * t + m.belly * 8 * t * (1 - t), w = Math.max(...Array.from({ length: 41 }, (_, i) => f(i / 40))); return [w, m.h, [m.low / w, m.top / w, 2 * m.belly / w]];
};
export const radius = (kind, t, [a, b, c]) => { const s = (x) => x * x * (3 - 2 * x); return kind === 1 ? (t < c ? a + (1 - a) * s(t / c) : 1 + (b - 1) * s((t - c) / (1 - c))) : a + (b - a) * t + c * 4 * t * (1 - t); };
/** the largest space in mm of space behind the first net, up to a hole of 4 mm in the middle */
export const deepest = (id, [w, h, form], wall) => { const { kind } = OBJECTS[id], r = (t) => w / 2 * radius(kind, t, form); let most = Infinity; for (let i = 0; i < 200; i++) { const a = r(i / 200), b = r((i + 1) / 200); most = Math.min(most, (Math.min(a, b) - 2) / Math.hypot(1, (b - a) * 200 / h)); } return Math.floor((most - 2 * wall) * 10) / 10; };
/** the vase, the lamp shade */
export const nameOf = (id) => OBJECTS[id].t.toLowerCase();
/** cells go around it, so 2D shows it laid flat */
export const isRound = (id) => !!OBJECTS[id] && !isFoam(id);
/** the strip that goes once around, as `Roll` in core/src/roll.rs: long, its height in radians, and for each place on it the radius r and the height z, in mm */
let last = null;
export const rollOf = (id, [w, h, form], wall) => {
  const key = JSON.stringify([id, w, h, form, wall]); if (last?.key === key) return last;
  const { kind, open } = OBJECTS[id], base = open ? 0 : Math.max(wall, 1.2), m = 4000, k = 1000, d = (h - base) / m, rad = (z) => w / 2 * radius(kind, Math.min(1, Math.max(0, z / h)), form), e = h * 1e-4, slope = (z) => { const a = Math.max(z - e, 0), b = Math.min(z + e, h); return (rad(b) - rad(a)) / (b - a); };
  const v = [0]; for (let i = 0; i < m; i++) { const z = base + (i + 0.5) * d; v.push(v[i] + Math.sqrt(1 + slope(z) ** 2) / rad(z) * d); }
  const long = v[m], zs = []; for (let q = 0, i = 0; q <= k; q++) { const t = long * q / k; while (i < m - 1 && v[i + 1] < t) i++; zs.push(base + (i + Math.min(1, Math.max(0, (t - v[i]) / (v[i + 1] - v[i])))) * d); }
  const rs = zs.map(rad), on = (l) => (t) => { const q = Math.min(1, Math.max(0, t / long)) * k, i = Math.min(k - 1, Math.floor(q)); return l[i] + (l[i + 1] - l[i]) * (q - i); };
  return last = { key, long, r: on(rs), z: on(zs) };
};
/** the surface that the cells are on, in square mm */
export const areaOf = (id, [w, h, form], wall) => { const { kind, open } = OBJECTS[id], base = open ? 0 : Math.max(wall, 1.2), n = 400, dz = (h - base) / n, r = (z) => w / 2 * radius(kind, Math.min(1, Math.max(0, z / h)), form); let sum = 0; for (let i = 0; i < n; i++) { const z = base + i * dz; sum += Math.hypot(dz, r(z + dz) - r(z)) * r(z + dz / 2); } return 2 * Math.PI * sum; };
/** the height of the strip that goes once around, as a part of its width: its cells keep their angles */
export const stripOf = (id, [w, h, form], wall) => { const { kind, open } = OBJECTS[id], base = open ? 0 : Math.max(wall, 1.2), n = 400, r = (z) => w / 2 * radius(kind, Math.min(1, Math.max(0, z / h)), form); let long = 0; for (let i = 0; i < n; i++) { const dz = (h - base) / n, z = base + i * dz; long += Math.hypot(dz, r(z + dz) - r(z)) / r(z + dz / 2); } return long / (2 * Math.PI); };
