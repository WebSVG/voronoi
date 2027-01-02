import { IDS } from './animals.js';
// Objects that the cells can be rolled around, kept as formulas. Their sizes are in mm and can all be changed.
// dims: id, name, from, to, first value, unit when it is not mm, step when it is not 1. The same outline as `profile` in core/src/roll.rs
// dims of the side line stand first, those of what it looks like from above last. Their names are kept in designs, so a name never gets another meaning
const tall = (a, b, v) => ['h', 'Height', a, b, v], RINGS = [['rings', 'Rings', 0, 12, 0, '', 1], ['out', 'How far rings stand out', 0, 10, 3, '', 0.5]];
/** from above: the kind, how many corners, waves or petals, how strong, and how far it turns from the foot to the top */
export const ABOVE = ['Round', 'Oval', 'Corners', 'Waves', 'Petals'], FROM_ABOVE = [['above', 'From above', 0, ABOVE.length - 1, 0, ''], ['many', 'How many', 3, 24, 6, ''], ['strong', 'How strong', 0, 100, 100, '%', 5], ['twist', 'Twist', -360, 360, 0, '°', 5]];
const turned = (open) => ({ kind: 0, open, dims: [tall(25, 300, 100), ['top', 'Top', 20, 240, open ? 60 : 112], ['low', 'Bottom', 20, 240, open ? 120 : 80], ['belly', 'Belly', -40, 60, 0], ['curve', 'Curve', -100, 100, 0, '%', 5], ...RINGS, ...FROM_ABOVE] });
/** What can be built: a formula with its sizes. It takes code to add one, here and in core/src. What people choose are the recipes in recipes.js, which are only data */
export const OBJECTS = {
  vase: { kind: 1, open: false, dims: [tall(60, 240, 124), ['w', 'Widest', 40, 180, 84], ['at', 'Widest at', 20, 75, 34, '%'], ['neck', 'Neck', 16, 120, 30], ['foot', 'Foot', 25, 100, 72, '%'], ['flare', 'Rim opens', 0, 200, 0, '%', 5], ...FROM_ABOVE] },
  lamp: turned(true), pot: turned(false),
  // a box with rooms: the contents give the size, and the outer wall comes on top. Only the outer wall has cells
  box: { kind: 0, open: false, rooms: true, dims: [['nx', 'Rooms across', 1, 12, 4, '', 1], ['ny', 'Rooms deep', 1, 8, 2, '', 1], ['rx', 'Width of a room', 8, 150, 30], ['ry', 'Depth of a room', 8, 150, 30], tall(15, 200, 60), ['in', 'Inner walls, height', 10, 100, 80, '%', 5], ['thin', 'Inner walls, thickness', 0.8, 5, 1.2, 'mm', 0.1], ['edge', 'Round corners', 1, 30, 6, '', 0.5]] },
  // cells in space instead of around it, see core/src/foam.rs. bars, cells: what it can have
  // animals of round parts, see animals.js and core/src/body.rs. Like foam it has cells of its own
  animal: { kind: 20, foam: true, body: true, open: false, bars: [1.2, 5], cells: [30, 300], dims: [['animal', 'Animal', 0, IDS.length - 1, 0, ''], ['to', 'Turns into', 0, IDS.length - 1, 0, ''], ['turn', 'How far', 0, 100, 0, '%', 5], ['open', 'Openings', 0, 100, 60, '%', 5], ['size', 'Size', 50, 300, 100, '%', 5], ['head', 'Head', 70, 140, 100, '%', 5], ['round', 'Body', 70, 130, 100, '%', 5], ['legs', 'Legs', 50, 200, 100, '%', 5], ['ears', 'Ears', 50, 150, 100, '%', 5], ['skin', 'Wall', 1.2, 4, 2, '', 0.1], ['tag', 'Disk for an NFC tag', 0, 1, 0, ''], ['tagw', 'Disk, width', 15, 80, 30], ['tagh', 'Disk, height', 1, 4, 2, '', 0.5]] },
  ball: { kind: 3, foam: true, open: true, bars: [1.2, 5], cells: [12, 250], dims: [['w', 'Width', 40, 160, 70], ['skin', 'Skin', 1.2, 4, 1.4, '', 0.1]] }
};
/** What people look for. of: what builds it. say: what it is for. start: the wall it starts with. note: what to know before using it. The first group of an object also names designs without a recipe */
export const GROUPS = {
  vase: { t: 'Vase', of: 'vase', icon: 'M17 2H27Q26 8 32 13Q35 20 28 28H16Q9 20 12 13Q18 8 17 2Z', say: 'A closed floor and a neck.' },
  lamp: { t: 'Lamp shade', of: 'lamp', icon: 'M16 4H28L38 26H6Z', say: 'Open at both ends.' },
  hang: { t: 'Hanging lamp', of: 'lamp', icon: 'M21 1H23V6Q36 8 38 26H6Q8 8 21 6Z', say: 'Open above for the cable and below for the light.' },
  candle: { t: 'Candle cover', of: 'lamp', icon: 'M12 9H32V28H12ZM22 1Q26 5 22 8Q18 5 22 1Z', say: 'Stands around an LED candle or an LED tea light.', start: { small: 'low' }, note: 'Only for LED candles. A real flame can melt or burn plastic.' },
  pot: { t: 'Plant pot', of: 'pot', icon: 'M8 5H36V10H34L31 27H13L10 10H8Z', say: 'A closed wall and a floor.', start: { net: 'raised', wall: 2, puff: 1.5 }, note: 'The wall and the floor are closed. Print them thick enough if water has to stay inside, or put a smaller pot into it.' },
  bowl: { t: 'Bowl', of: 'pot', icon: 'M4 9H40Q38 25 27 26H17Q6 25 4 9Z', say: 'A floor and a wide opening.', start: { small: 'low' } },
  cup: { t: 'Pen cup', of: 'pot', icon: 'M13 11H31V28H13ZM16 2H19V9H16ZM24 4H27V9H24Z', say: 'For pens, brushes and tools.', start: { net: 'raised', wall: 1.6, puff: 1.2 } },
  roller: { t: 'Massage roller', of: 'lamp', icon: 'M6 9H38Q42 9 42 15Q42 21 38 21H6Q2 21 2 15Q2 9 6 9ZM10 5H14V9H10ZM20 5H24V9H20ZM30 5H34V9H30ZM10 21H14V25H10ZM20 21H24V25H20ZM30 21H34V25H30Z', say: 'Every cell is a bump for the feet.', start: { net: 'pebbles', wall: 3, puff: 3.5 }, note: 'An experiment: nobody has tried yet how much weight it carries. Print it with a thick wall.' },
  crate: { t: 'Battery crate', of: 'box', icon: 'M5 9H39V27H5ZM9 2H13V8H9ZM17 2H21V8H17ZM25 2H29V8H25ZM33 2H37V8H33Z', say: 'A small drinks crate for batteries.', start: { net: 'raised', wall: 2, puff: 1.2 }, note: 'The rooms are 0.7 mm wider than the batteries, and a fifth of each battery looks out. Nobody has tried the fit in a print yet.' },
  pens: { t: 'Pen holder', of: 'box', icon: 'M6 12H38V28H6ZM10 2H13V11H10ZM20 4H23V11H20ZM30 1H33V11H30Z', say: 'Several rooms for pens, brushes and scissors.', start: { net: 'raised', wall: 1.6, puff: 1.2 } },
  beauty: { t: 'Cosmetics organizer', of: 'box', icon: 'M4 14H40V28H4ZM8 7L12 4V13H8ZM17 7L21 4V13H17ZM28 6H36V13H28Z', say: 'Rooms for lipsticks, brushes and bottles.', start: { small: 'low' } },
  parts: { t: 'Electronics organizer', of: 'box', icon: 'M3 8H41V27H3ZM6 11V24H13V11ZM16 11V16H27V11ZM16 19V24H27V19ZM30 11V24H38V11Z', say: 'Rooms for cables, cards and small parts.', start: { net: 'raised', wall: 1.6, puff: 1 } },
  animal: { t: 'Animal', of: 'animal', icon: 'M4 17Q1 12 2 8Q7 12 12 11Q20 9 23 11Q20 3 27 2Q34 1 35 7L41 9L35 11Q33 14 34 18Q34 27 20 27Q8 27 4 17Z', gap: 2, say: 'A collection of round animals.', note: 'A first version: nobody has printed one yet, and openings underneath may need supports. It is saved as 3MF or STL, STEP is not possible yet.' },
  ball: { t: 'Foam ball', of: 'ball', icon: 'M22 2A13 13 0 1 1 21.9 2ZM17 6A4 4 0 1 0 17.1 6ZM27 7A3.2 3.2 0 1 0 27.1 7ZM15 16A3.4 3.4 0 1 0 15.1 16ZM26 15A4.4 4.4 0 1 0 26.1 15Z', say: 'Cells in space.' }
};
/** made: the recipe of a design, as 'group/name'. It only counts on the object that it is for */
export const recipeIn = (v, object) => typeof v === 'string' && /^[a-z]{1,20}\/[a-z0-9-]{1,40}$/.test(v) && GROUPS[v.split('/')[0]]?.of === object ? v : null;
/** the group of a design: 'vase', 'bowl' */
export const groupOf = (s) => recipeIn(s.made, s.object)?.split('/')[0] || Object.keys(GROUPS).find((k) => GROUPS[k].of === s.object) || 'flat';
/** the cells fill this design instead of going around it */
export const isFoam = (id) => !!OBJECTS[id]?.foam;
export const isAnimal = (id) => !!OBJECTS[id]?.body;
export const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
export const dimsOf = (id) => Object.fromEntries(OBJECTS[id].dims.map(([k, , , , v]) => [k, v]));
/** What an object that isn't round looks like from above, as in core/src/outline.rs. far: how far its edge is from the middle in a direction, as a part of the radius of the round object with an edge as long. cross: how far it reaches to the right and to the left at a height from 0 to 1, as the same part. null: it is round */
let seen = null;
export const aboveOf = (m) => {
  if (!m?.nx && (!m?.above || !m.strong)) return null; const box = m.nx && boxOf(m), key = box ? box.join() : [m.above, m.many, m.strong, m.twist].join(); if (seen?.key === key) return seen;
  const s = box ? box[2] / box[0] : m.strong / 100, n = box ? box[1] / box[0] : m.many, N = 720, T = 2 * Math.PI, raw = [null, (a) => 1 / Math.hypot(Math.cos(a), Math.sin(a) / (1 + s)), (a) => { let q = 0; for (let k = 0; k < n; k++) q += Math.max(0, Math.cos(a - k * T / n)) ** 16; return 1 + s * (q ** (-1 / 16) - 1); }, (a) => 1 + s * Math.min(0.25, 1.2 / n) * Math.cos(n * a), (a) => 1 + s * Math.min(0.4, 2 / n) * Math.sqrt(Math.cos(n * a / 2) ** 2 + 0.006), (a) => { const x = Math.abs(Math.sin(a)), y = Math.abs(Math.cos(a)), t = Math.min(1 / Math.max(x, 1e-12), n / Math.max(y, 1e-12)), cx = 1 - s, cy = n - s; if (t * x <= cx || t * y <= cy) return t; const q = cx * x + cy * y; return q + Math.sqrt(Math.max(0, q * q - cx * cx - cy * cy + s * s)); }][box ? 5 : m.above];
  const l = Array.from({ length: N }, (_, i) => raw(i / N * T)), at = (i) => [l[i % N] * Math.cos(i / N * T), l[i % N] * Math.sin(i / N * T)]; let long = 0; for (let i = 0; i < N; i++) { const a = at(i), b = at(i + 1); long += Math.hypot(a[0] - b[0], a[1] - b[1]); }
  const k = T / long, far = (a) => raw(a + T / 4) * k, turn = (m.twist || 0) * Math.PI / 180;
  // wide: from one side to the other, least: where it is nearest to the middle
  return seen = { key, far, turn, wide: 2 * k * Math.max(...Array.from({ length: N }, (_, i) => Math.abs(at(i)[1]))), least: k * Math.min(...l), cross: (t) => [far(-turn * t), far(Math.PI - turn * t)], job: [box ? 5 : m.above, n, s, turn] };
};
/** a box with rooms: half its width, half its depth and the radius of its corners, in mm. A corner never cuts far into a room */
const boxOf = (m) => { const a = (n, r) => (n * r + (n - 1) * m.thin) / 2 + m.wall, x = a(m.nx, m.rx), y = a(m.ny, m.ry); return [x, y, Math.min(m.edge, 0.4 * Math.min(m.rx, m.ry) + m.wall)]; };
/** m: the sizes, for a box also with its wall. Gives width, height and the six numbers of the side line. The width is that of the round object with the same way around, so that the cells keep their size */
export const bodyOf = (id, m) => {
  if (isAnimal(id)) return [m.size, m.size, [1, 1, 0, 0, 0, 0]];
  if (id === 'ball') return [m.w, m.w, [m.skin, 0, 0, 0, 0, 0]];
  const q = 2 / (aboveOf(m)?.wide || 2), { kind } = OBJECTS[id];
  if (m.nx) return [2 * boxOf(m)[0] * q, m.h, [1, 1, 0, 0, 0, 0]];
  if (kind === 1) { const w = Math.max(m.w, m.neck), f = (m.flare || 0) / 100, neck = Math.max(0.12, m.neck / w); return [w * q, m.h, [(m.foot ?? 72) / 100, neck, m.at / 100, Math.min(1.2, neck * (1 + f)), f ? 1 - 0.25 * Math.min(1, f / 0.3) : 0, 0]]; }
  // a waist is never thinner than 12 mm
  const plain = [m.low / 2, m.top / 2, 0, (m.curve || 0) / 100], belly = m.belly < 0 ? Math.max(m.belly, ...Array.from({ length: 39 }, (_, i, t = (i + 1) / 40) => (6 - line(0, t, plain)) / (4 * t * (1 - t)))) : m.belly;
  const form = (w) => [m.low / w, m.top / w, 2 * belly / w, (m.curve || 0) / 100, m.rings || 0, m.rings ? 2 * m.out / w : 0], one = form(2), w = Math.max(...Array.from({ length: m.rings ? 401 : 41 }, (_, i, n = m.rings ? 400 : 40) => 2 * line(0, i / n, one))); return [w * q, m.h, form(w)];
};
const line = (kind, t, [a, b, c, d = 0, e = 0, f = 0]) => {
  const s = (x) => x * x * (3 - 2 * x); if (kind === 1) return t < c ? a + (1 - a) * s(t / c) : !e ? 1 + (b - 1) * s((t - c) / (1 - c)) : t < e ? 1 + (b - 1) * s((t - c) / (e - c)) : b + (d - b) * ((t - e) / (1 - e)) ** 2;
  const g = !d ? t : d > 0 ? (1 - d) * t + d * (1 - (1 - t) ** 3) : (1 + d) * t - d * t ** 3, r = a + (b - a) * g + c * 4 * t * (1 - t); return f ? r + f * Math.sin(Math.PI * e * t) ** 2 : r;
};
export const radius = line;
/** how wide it is from one side to the other, in mm */
export const wideOf = (id, m) => bodyOf(id, m)[0] * (aboveOf(m)?.wide || 2) / 2;
/** the largest space in mm of space behind the first net, up to a hole of 4 mm in the middle. above: see aboveOf */
export const deepest = (id, [w, h, form], wall, above = null) => { if (OBJECTS[id].rooms) return 0; const { kind } = OBJECTS[id], r = (t) => w / 2 * radius(kind, t, form); let most = Infinity; for (let i = 0; i < 200; i++) { const a = r(i / 200), b = r((i + 1) / 200), lean = Math.hypot(1, (b - a) * 200 / h); most = Math.min(most, (Math.min(a, b) - 2) / lean, above ? Math.min(a, b) * above.least * 0.8 / lean : Infinity); } return Math.floor((most - 2 * wall) * 10) / 10; };
/** the vase, the lamp shade */
export const nameOf = (s) => GROUPS[groupOf(s)].t.toLowerCase();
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
