// A design: every setting plus the cell centres. Designs are never changed in place, so undo can keep them.
import { outline, mapRings, regionOf, inset, pattern, scatter, follow, random, skinOf, placeSkin, toneOf, regionArea, toPoints, inside, patternAround, spreadAround, rowsAround, carryAround } from '../engine/index.js';
import { OBJECTS, dimsOf, bodyOf, stripOf, rollOf, areaOf, isRound, isFoam, wideOf, recipeIn } from './objects.js';

export const UNIT = { mm: { k: 1, d: 1 }, cm: { k: 10, d: 2 }, in: { k: 25.4, d: 3 } };
export const LIM = { w: [5, 3000], h: [5, 3000], count: [2, 1000], even: [0, 10], contrast: [0, 100], gap: [0, 50], rim: [0, 100], round: [0, 100], tool: [0, 50], relax: [0, 50], seed: [1, 9999], disp: [0, 30], turb: [1, 100], colours: [0, 1e6] };
const ONE_OF = { unit: ['mm', 'cm', 'in'], shape: ['rect', 'round', 'arch', 'leaf', 'custom'], density: ['even', 'left', 'top', 'centre', 'edge', 'picture'], look: ['frame', 'pieces', 'both', 'lines'] };
export const WHITE = '#ffffff';
// v: 2 since pieces are shown without a frame; before, a frame colour turned pieces into both
// skin: the pattern that places the cells; palette: 2 to 8 colours; mix: the pattern that spreads them over the cells
// parts: for an outline of several parts, the number of the colour in the palette for each of its rings, such as the wings of the butterfly
// areas: the same without rings, as fractions of the size: [colour, centre x, y, half width, half height] is an ellipse, [colour, x, y, x, y, x, y, ...] a polygon; the last one that holds a cell counts
// flat: null, or the flat drawing from before it was wrapped around an object. Then w, h and pts are those of the object laid flat, see `wrap`
export const FIRST = { v: 2, w: 200, h: 120, unit: 'mm', lock: false, shape: 'rect', custom: null, count: 60, follow: false, even: 1, density: 'even', contrast: 80, picture: null, gap: 3, rim: 4, round: 60, tool: 0, look: 'pieces', colours: 0, tint: '#d3cfdd', frame: null, skin: null, palette: null, mix: null, parts: null, areas: null, seed: 4, relax: 0, solid: null, centres: true, borders: false, fx: false, disp: 6, turb: 30, edited: false, lib: null, pts: null, flat: null };
const PLACING = ['shape', 'custom', 'count', 'follow', 'skin', 'even', 'density', 'contrast', 'picture', 'seed', 'relax'];

// ---- the 3D side of a design: relief and form. Null until the design was in 3D ----
// look, amounts (mm, one for each look), floor, lift, edge: what each cell looks like, the plate below and the raised rim
// high, climb, mixed, seed: where the cells are highest, by how many mm, and how much chance is in it. tilt: which way the facets look
// object: 'flat', or what the cells are rolled around, see objects.js. dims: its sizes, one set for each object. wall, net, puff, small: its thickness, what its cells look like, how high, and where the cells are smaller. twin: the space behind the first net, 0 for none. First it holds a second net, and when it is deep enough foam. inside: whether that goes by itself, or what it always is
// dense: what another size of an object does to its cells. null: the same cells, they stretch with it. A number: so many cells on a square cm, so some are added or go
// form, bent, across: how the whole piece is bent. ramp, tone: colours from low to high, used when tone is 'climb'; 'own': those of the drawing; 'one': all bars of a net or foam in the colour of the frame. stand: only how it is shown
export const FLAT = { look: 'raised', amounts: {}, floor: 2, lift: 0, edge: 0, high: 'level', climb: 10, mixed: 0.15, seed: 1, tilt: 'chance', form: 'flat', bent: 30, across: false, object: 'flat', made: null, dims: {}, wall: 2.4, net: 'open', inside: 'auto', puff: 3, twin: 0, small: 'even', dense: null, tone: 'own', ramp: ['#f4d58d', '#f0a868', '#d9728a', '#7d5ba6', '#34436b'], stand: false };
export const LIM3 = { amount: [0.5, 300], floor: [0, 50], lift: [0, 100], edge: [0, 200], climb: [0, 300], mixed: [0, 1], seed: [1, 9999], bent: [0, 500], wall: [0.8, 20], puff: [0.5, 12], twin: [0, 60], dense: [1e-4, 1e4] };
export const ONE3 = { look: ['raised', 'skyline', 'pebbles', 'facets', 'hollows'], high: ['level', 'middle', 'edge', 'inside', 'side', 'around', 'hills', 'chance'], tilt: ['chance', 'out', 'in', 'right'], form: ['flat', 'bowl', 'dome', 'arch', 'fold', 'wave'], tone: ['own', 'climb', 'one'], object: ['flat', ...Object.keys(OBJECTS)], net: ['open', 'pebbles', 'raised', 'hollows'], small: ['even', 'low', 'high'], inside: ['auto', 'net', 'double', 'foam'] };
export const AMOUNT = { raised: 8, skyline: 4, pebbles: 8, facets: 8, hollows: 6 };
export const solidOf = (d) => d.solid || FLAT;
/** the sizes of an object in this design */
export const sizesOf = (s, id = s.object) => ({ ...dimsOf(id), ...s.dims[id] });
/** the same with the wall, which counts for the size of a box */
export const allOf = (s) => ({ ...sizesOf(s), wall: s.wall });
const solidCheck = (raw) => {
  if (!raw || typeof raw !== 'object') return null; const s = { ...FLAT, amounts: {}, dims: {} };
  for (const k in LIM3) if (k !== 'amount') { const v = num(raw[k], LIM3[k]); if (v !== undefined) s[k] = k === 'seed' ? Math.round(v) : v; }
  for (const k in ONE3) if (ONE3[k].includes(raw[k])) s[k] = raw[k];
  for (const k of ONE3.look) { const v = num(raw.amounts?.[k], LIM3.amount); if (v !== undefined) s.amounts[k] = v; }
  for (const id in OBJECTS) for (const [k, , a, b, , , step] of OBJECTS[id].dims) { const v = num(raw.dims?.[id]?.[k], [a, b]); if (v !== undefined) (s.dims[id] ||= {})[k] = step === 1 ? Math.round(v) : v; }
  s.made = recipeIn(raw.made, s.object);
  for (const k of ['across', 'stand']) if (typeof raw[k] === 'boolean') s[k] = raw[k];
  if (colours(raw.ramp)) s.ramp = raw.ramp.map((c) => c.toLowerCase());
  return s;
};

// remember the last results, because most changes touch only one step
const memo = (f, size = 1) => { const old = []; return (...k) => { const hit = old.find((o) => o.k.every((v, i) => v === k[i])); if (hit) return hit.v; const v = f(...k); old.unshift({ k, v }); old.length = Math.min(old.length, size); return v; }; };
const r4 = (v) => Math.round(v * 1e4) / 1e4;
const mmPts = (d) => d.pts.map(([u, v]) => [u * d.w, v * d.h]);
// the outline as a link holds it, so that a link gives the same cells
const exact = memo((custom, w, h) => mapRings(custom.rings, ([x, y]) => [r4(x) * w, r4(y) * h]), 2);
export const place = (d, keep = []) => {
  if (d.flat) return spread(d, keep);
  const pts = d.skin && placeSkin({ skin: d.skin, region: d.shape === 'custom' ? exact(d.custom, d.w, d.h) : region(d), w: d.w, h: d.h, count: d.count, seed: d.seed }) || (d.follow ? follow({ region: d.shape === 'custom' ? exact(d.custom, d.w, d.h) : region(d), count: d.count, seed: d.seed, keep }) : scatter({ region: region(d), w: d.w, h: d.h, count: d.count, even: d.even, seed: d.seed, relax: d.relax, density: d.density, contrast: d.contrast / 100, picture: d.picture, keep }));
  return { ...d, pts: pts.map(([x, y]) => [x / d.w, y / d.h]), edited: !d.skin && keep.length > 0 };
};

// ---- around an object ----
// Wrapping a flat drawing around a vase or a lamp shade is the only step that loses something. From then on the centres belong to the object, and both pages use the same ones: 2D shows the object laid flat, as a drawing with a size of its own, and 3D rolls it up.
// Nothing is changed by going back and forth. The flat drawing from before waits in `flat` and comes back with the flat piece.
// The sheet is as wide as the widest place of the object is around. It keeps the angles of the cells, so it is higher than the object where that gets narrow.
const sheetOf = (s) => { const body = bodyOf(s.object, allOf(s)), w = Math.PI * body[0]; return { w, h: w * stripOf(s.object, body, s.wall) }; };
const rollFor = (s) => rollOf(s.object, bodyOf(s.object, allOf(s)), s.wall);
const surface = (s) => areaOf(s.object, bodyOf(s.object, allOf(s)), s.wall) / 100, LEAST = 3; // fewer cells cannot go around
const counted = (n) => solidOf(n).dense ? { ...n, solid: { ...n.solid, dense: n.count / surface(n.solid) } } : n;
/** the cells keep their size (on) or their number when the object gets another size */
export const keepSize = (d, on) => counted({ ...d, solid: { ...d.solid, dense: on ? 1 : null } });
// 2D draws what the object is: an open net is only its bars, and a closed surface has its cells too. Somebody can still choose something else in 2D
const madeOf = (s) => s.net === 'open' ? 'frame' : 'both';
const TURN = 0.25; // the middle of the sheet is in front of the object
/** the centres as the object needs them: part of a full turn, and part of the height from below */
export const onObject = (d) => d.pts.map(([u, v]) => [(u + TURN) % 1, 1 - v]);
const spread = (d, keep) => {
  const s = solidOf(d), W = 240, H = W * d.h / d.w, out = [];
  if (d.skin && !keep.length) for (const [x, y] of placeSkin({ skin: d.skin, region: [[[0, 0], [W, 0], [W, H], [0, H]]], w: W, h: H, count: d.count, seed: d.seed, around: true })) { if (y >= 0 && y < H) out.push([x / W, y / H]); }
  else if (d.follow && !keep.length) out.push(...rowsAround({ w: W, h: H, count: d.count, seed: d.seed }).map(([x, y]) => [x / W, y / H]));
  else out.push(...spreadAround({ roll: rollFor(s), count: d.count, even: d.even, small: { even: 0, low: 0.7, high: -0.7 }[s.small], seed: d.seed, relax: d.relax, density: d.density, contrast: d.contrast / 100, picture: d.picture, turned: TURN, keep: keep.map(([x, y]) => [(x / d.w + TURN) % 1, 1 - y / d.h]) }).map(([u, v]) => [u, 1 - v]));
  if (out.length < LEAST) return spread({ ...d, skin: null, follow: false, count: LEAST }, keep);
  return { ...d, pts: out.map(([u, v]) => [(u + 1 - TURN) % 1, v]), edited: keep.length > 0 };
};
/** d: a flat design. Its cells are placed anew around the object of `solid`. Those that somebody placed by hand go along, as many as fit */
const wrap = (d, solid) => {
  const n = { ...d, count: Math.max(LEAST, d.count), solid, flat: { ...d, solid: null, flat: null }, ...sheetOf(solid), lock: false, shape: 'rect', custom: null, parts: null, areas: null, lib: null, follow: false, look: madeOf({ ...FLAT, ...solid }) }; if (!d.edited) return counted(place(n));
  const pts = carryAround({ region: region(d), w: d.w, h: d.h, pts: mmPts(d), seed: d.seed, ratio: n.h / n.w, most: LIM.count[1] }); return counted({ ...n, pts, count: pts.length });
};
const OWN = ['look', 'w', 'h', 'lock', 'shape', 'custom', 'count', 'follow', 'skin', 'even', 'density', 'contrast', 'picture', 'seed', 'relax', 'edited', 'lib', 'pts'];
/** the flat drawing from before, with the bars and colours of now */
const unwrap = (d, solid) => { const f = d.flat, n = { ...d, ...Object.fromEntries(OWN.map((k) => [k, f[k]])), solid, flat: null }, fits = (l) => n.palette && l && l.every((a) => (Array.isArray(a) ? a[0] : a) < n.palette.length) ? l : null; return { ...n, parts: fits(f.parts), areas: fits(f.areas) }; };
// another width or height of the sheet is another size of the object
const resized = (d, { w = d.w, h = d.h }) => {
  const s = solidOf(d), id = s.object, lim = Object.fromEntries(OBJECTS[id].dims.map(([k, , a, b]) => [k, [a, b]])), to = (k, v) => Math.round(Math.min(lim[k][1], Math.max(lim[k][0], v)) * 100) / 100, old = sizesOf(s), k = w / d.w, m = { ...old };
  if (Math.abs(k - 1) > 1e-6) { if (id === 'vase') { m.w = to('w', w / Math.PI * wideOf(id, old) / bodyOf(id, old)[0]); m.neck = Math.min(m.neck, m.w); } else for (const x of OBJECTS[id].rooms ? ['rx', 'ry'] : ['top', 'low', 'belly']) m[x] = to(x, old[x] * k); }
  const high = (v) => sheetOf({ ...s, dims: { ...s.dims, [id]: { ...m, h: v } } }).h; if (Math.abs(high(m.h) - h) > 1e-6) { let [a, b] = lim.h; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (high(c) < h) a = c; else b = c; } m.h = to('h', a); }
  return { ...s, dims: { ...s.dims, [id]: m } };
};

// a new design with some settings changed; cells are placed again only when that is needed
export const edit = (d, patch) => {
  if (patch.solid && !(patch.solid.dims && patch.solid.small)) patch = { ...patch, solid: { ...FLAT, ...patch.solid } }; // ready designs only say what is different
  const want = 'solid' in patch ? patch.solid : d.solid, round = isRound(want?.object);
  if (d.flat && (!round || 'shape' in patch || patch.custom)) { const { solid, ...rest } = patch; return edit(unwrap(d, round ? { ...want, object: 'flat' } : want), rest); } // only a flat piece has an outline
  if (!d.flat && round) { const { solid, ...rest } = patch; const n = wrap(edit({ ...d, solid: null }, rest), want); return patch.look ? { ...n, look: patch.look } : n; }
  const n = { ...d, ...patch };
  if (n.solid && n.solid.tone !== 'own' && !patch.solid && ['palette', 'tint', 'colours'].some((k) => k in patch)) n.solid = { ...n.solid, tone: 'own' }; // the last choice of colours counts
  if (patch.skin) n.follow = false; else if (patch.follow || patch.density) n.skin = null; // only one of them places the cells
  if (d.flat) {
    if (!patch.look && n.solid.net !== d.solid.net) n.look = madeOf(n.solid);
    n.parts = n.areas = null; if (!patch.solid && ('w' in patch || 'h' in patch)) n.solid = resized(d, patch);
    Object.assign(n, sheetOf(n.solid)); n.count = Math.max(LEAST, n.count);
    if (patch.pts) return counted({ ...n, count: patch.pts.length, lib: null });
    if (n.solid.small !== solidOf(d).small || (n.solid.object !== solidOf(d).object && !n.edited)) return counted(place(n));
    if (PLACING.some((k) => k in patch)) return counted(place(n, d.edited && Object.keys(patch).every((k) => k === 'count') ? mmPts({ ...d, w: n.w, h: n.h }) : [])); // cells moved by hand stay when only the number changes
    // Another size. Every cell keeps its place on the sheet, so they stretch with the object, and the way back gives the same ones. With `dense` the number follows the surface:
    // new cells go where there is most room, and the last ones go first. A pattern would lose its order that way, so it is placed anew
    const { dense } = n.solid; if (!dense || dense !== solidOf(d).dense || (n.w === d.w && n.h === d.h)) return n;
    const count = Math.round(Math.min(LIM.count[1], Math.max(LEAST, dense * surface(n.solid)))); if (count === n.count) return n;
    return (n.skin || n.follow) && !n.edited ? place({ ...n, count }) : { ...place({ ...n, count }, mmPts(n)), edited: n.edited };
  }
  if (('shape' in patch && patch.shape !== d.shape) || ('custom' in patch && patch.custom !== d.custom)) { n.parts = patch.parts || null; n.areas = patch.areas || null; } // they belong to one outline
  if (!d.flat && !patch.pts && n.skin && !n.edited && ('w' in patch || 'h' in patch)) return place(n); // a pattern keeps its shapes in another size
  if (!patch.pts && !PLACING.some((k) => k in patch)) return n;
  if (!('seed' in patch) && (('shape' in patch && patch.shape !== d.shape) || ('custom' in patch && patch.custom !== d.custom))) n.seed = d.seed % 9999 + 1; // another outline gets new cells, not the old ones cut again
  n.lib = null; // no longer as in the library
  if (patch.pts) return n;
  const onlyCount = Object.keys(patch).every((k) => k === 'count');
  return place(n, d.edited && onlyCount && !(d.lib && d.follow) ? mmPts(d) : []); // cells moved by hand stay when only the number changes
};

const regionMemo = memo((shape, custom, w, h) => regionOf({ shape, custom, w, h }), 4);
const innerMemo = memo((r, rim) => inset(r, rim), 4);
export const region = (d) => regionMemo(d.shape, d.shape === 'custom' ? d.custom : null, d.w, d.h);
export const work = memo((d) => d.flat ? patternAround(d, region(d)) : pattern(d, region(d), d.look === 'lines' ? null : innerMemo(region(d), d.rim)), 3);

const hex = (h, s, l) => '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
// a palette spread over the cells by a pattern or by chance, one colour for all, or a new random set for each number above 0
const tones = memo((mix, r, w, h, count, around) => toneOf({ mix, region: r, w, h, count, around }), 3);
const palette = (d) => { const t = tones(d.mix, region(d), d.w, d.h, d.count, !!d.flat), n = d.palette.length; return (i) => { const p = d.pts[i], r = random(d.colours * 1009 + i * 17 + 5)(); return d.palette[Math.max(0, Math.min(n - 1, Math.floor(t(p[0] * d.w, p[1] * d.h, r) * n)))]; }; };
// each cell gets the colour of the part of the outline, or of the area, that holds its largest piece
const holds = ([, a, b, c, e, ...more], [x, y]) => more.length ? inside([x, y], [[[a, b], [c, e], ...more.flatMap((v, i) => i % 2 ? [] : [[v, more[i + 1]]])]]) : ((x - a) / c) ** 2 + ((y - b) / e) ** 2 < 1;
const byPart = memo((d) => {
  const rings = region(d), size = (p) => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0)), of = new Map();
  for (const c of work(d).cells) { const big = c.paths.map((p) => toPoints(p)).reduce((a, b) => size(b) > size(a) ? b : a);
    if (d.areas) { const m = [0, 1].map((k) => big.reduce((s, p) => s + p[k], 0) / big.length / (k ? d.h : d.w)), a = d.areas.findLast((a) => holds(a, m)); of.set(c.i, d.palette[a ? a[0] : 0]); continue; }
    const hits = rings.map((q) => big.filter((p) => inside(p, [q])).length); of.set(c.i, d.palette[d.parts[hits.indexOf(Math.max(...hits))]]); }
  return (i) => of.get(i) || d.palette[0];
}, 3);
export const placed = (d) => !!d.palette && !!(d.parts || d.areas); // each colour has its place
// from low to high: how high the 3D side wants each cell, 0 to 1, by the rule under Highest. A level piece has no such rule, its colours go from the edge to the middle. The same rule as `rule` in core/src/height.rs, a test compares both
export const climbing = (d) => d.solid?.tone === 'climb';
const chance = (i, seed, k) => { const m = Math.imul; let a = m(i, 0x9E3779B1) ^ m(seed, 0x85EBCA77) ^ m(k, 0xC2B2AE3D); for (let n = 0; n < 2; n++) { a = m(a ^ a >>> 15, 0x2C1B3C6D); a = m(a ^ a >>> 12, 0x297A2D39); } return ((a ^ a >>> 15) >>> 0) / 4294967296; };
const middle = (r) => { const o = r[0]; let x = 0, y = 0, s = 0; r.forEach((a, k) => { const b = r[(k + 1) % r.length], c = (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1]); x += (a[0] + b[0] - 2 * o[0]) * c; y += (a[1] + b[1] - 2 * o[1]) * c; s += c; }); return s ? [o[0] + x / (3 * s), o[1] + y / (3 * s)] : o; };
const away = ([x, y], rings) => { let m = Infinity; for (const r of rings) for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length], u = b[0] - a[0], v = b[1] - a[1], t = Math.max(0, Math.min(1, (u * (x - a[0]) + v * (y - a[1])) / Math.max(u * u + v * v, 1e-12))), e = x - a[0] - u * t, f = y - a[1] - v * t; m = Math.min(m, e * e + f * f); } return Math.sqrt(m); };
export const climbs = memo((d) => {
  const s = solidOf(d), { w, h } = d, rings = region(d), size = (p) => Math.abs(regionArea([p])), at = new Map(work(d.look === 'lines' ? { ...d, look: 'both' } : d).cells.map((c) => [c.i, middle(c.paths.map((p) => toPoints(p)).reduce((a, b) => size(b) > size(a) ? b : a))]));
  if (d.flat) { const roll = rollFor(s); return new Map([...at].map(([i, [, y]]) => [i, roll.z((1 - y / h) * roll.long)])); } // around an object from its foot to its top
  const far = s.high === 'inside' && new Map([...at].map(([i, p]) => [i, away(p, rings)])), deep = far && Math.max(1, ...far.values()), dome = (x, y) => Math.exp(-6 * (x * x + y * y) / ((w * w + h * h) / 4));
  const rule = { middle: dome, edge: (x, y) => 1 - dome(x, y), side: (x) => x / w + 0.5, around: (x, y) => (Math.atan2(x, y) / (2 * Math.PI) + 1) % 1, inside: (x, y, i) => { const e = Math.min(1, far.get(i) / deep); return Math.sqrt(e * (2 - e)); },
    hills: (x, y) => { const k = Math.max(w, h) * 0.42, t = s.seed * 1.7, a = x / k, b = y / k; return Math.max(0, Math.min(1, (Math.sin(a * 2.6 + t) * Math.cos(b * 2.9 + t * 0.6) + 0.5 * Math.sin(a * 5.3 - b * 3.1 + t * 1.3) + 0.25 * Math.sin(b * 8 + a * 6.1 + t)) / 2.6 + 0.5)); } }[s.high];
  return new Map([...at].map(([i, [x, y]]) => [i, s.high === 'chance' ? chance(i, s.seed, 3) : s.high === 'level' ? dome(x - w / 2, h / 2 - y) : rule(x - w / 2, h / 2 - y, i) * (1 - s.mixed) + s.mixed * chance(i, s.seed, 4)]));
}, 3);
const light = (v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, dim = (v) => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
export const linear = (c) => [1, 3, 5].map((k) => light(parseInt(c.slice(k, k + 2), 16) / 255));
const between = (l, t) => { const q = Math.max(0, Math.min(1, t)) * (l.length - 1), a = Math.min(l.length - 2, Math.floor(q)); return '#' + l[a].map((c, e) => Math.round(dim(c + (l[a + 1][e] - c) * (q - a)) * 255).toString(16).padStart(2, '0')).join(''); };
const byHeight = memo((d) => {
  const of = climbs(d), l = solidOf(d).ramp.map(linear), all = [...of.values()], lo = d.flat ? 0 : Math.min(...all), wide = d.flat ? sizesOf(solidOf(d)).h : Math.max(1e-9, Math.max(...all) - lo);
  return (i) => between(l, ((of.get(i) ?? lo) - lo) / wide);
}, 3);
/** An open net and foam have only bars, so the bars take the colours, from the foot to the top: those of low to high, or those of the drawing. null when all bars have one colour. Nothing is changed in the design, so a closed surface has the same colours cell by cell */
export const onlyBars = (d) => !!d.solid && d.solid.object !== 'flat' && (isFoam(d.solid.object) || d.solid.net === 'open');
export const barColours = memo((d) => !onlyBars(d) || d.solid.tone === 'one' ? null : climbing(d) ? d.solid.ramp : d.palette || (d.colours ? [0, 1, 2, 3, 4].map(chances(d)) : null), 3);
/** the bars of an open net change their colour from the foot to the top. Their colours on the sheet, from its upper edge to its lower one, each with its place from 0 to 1, or null when all bars have one colour */
export const barRamp = memo((d) => {
  const own = d.flat && barColours(d); if (!own) return null;
  const l = own.map(linear), roll = rollFor(d.solid), { h } = sizesOf(d.solid), n = 32; return Array.from({ length: n + 1 }, (_, k) => [k / n, between(l, roll.z((1 - k / n) * roll.long) / h)]);
}, 3);
// the colours somebody can pick now, and what changes when they pick others
export const inks = (d) => climbing(d) ? d.solid.ramp : d.palette || [d.tint];
export const withInks = (d, l) => climbing(d) ? { solid: { ...d.solid, ramp: l } } : l.length > 1 ? { palette: l, ...(d.palette?.length === l.length ? {} : { parts: null, areas: null }) } : { palette: null, mix: null, parts: null, areas: null, colours: 0, tint: l[0] };
export const colour = (d) => climbing(d) && (d.look === 'pieces' || !barRamp(d)) ? byHeight(d) : placed(d) ? byPart(d) : d.palette ? palette(d) : chances(d);
function chances(d) { return (i) => { if (!d.colours) return d.tint; const r = random(d.colours * 1009 + i * 17), base = random(d.colours)() * 360; return hex((base + r() * 140) % 360, 0.45 + r() * 0.35, 0.4 + r() * 0.3); }; }

// the frame between and around the cells: until a colour is picked, one that stands out from the background of the drawing
export const frameColour = (d, dark = false) => d.frame || (dark ? '#dce8ef' : '#24404d');

// what choosing a pattern changes. take: 'both', 'cells' (keep the colours) or 'colours' (keep the cells)
export const wear = (d, id, take = 'both') => {
  const p = skinOf(id), s = Math.sqrt(regionArea(region(d)) / p.n), r1 = (v) => Math.round(v * 10) / 10, col = { palette: p.col, mix: id, parts: null, areas: null, colours: 0 };
  return take === 'colours' ? col : { skin: id, centres: false, count: p.n, gap: Math.max(0.2, r1(p.gap * s)), rim: r1(p.rim * s), round: p.round, ...(take === 'both' ? col : {}) };
};

// bars that suit the cells of another outline, only when the present ones don't
export const fitBars = (d, rings, w, h) => { const c = Math.sqrt(regionArea(rings) * w * h / d.count), r1 = (v) => Math.max(0.1, Math.round(v * 10) / 10); return d.gap > c * 0.25 || d.gap < c * 0.05 ? { gap: r1(c * 0.15), rim: r1(c * 0.2) } : {}; };
// another outline (as in the library, raw), as large as the one before it
export const shaped = (d, raw, title) => { if (d.flat) d = unwrap(d, null); const k = Math.max(d.w, d.h) / Math.max(raw.w, raw.h), w = Math.max(LIM.w[0], raw.w * k), h = Math.max(LIM.h[0], raw.h * k); return { shape: 'custom', custom: { name: title, rings: raw.custom.rings }, lock: true, w, h, ...fitBars(d, raw.custom.rings, w, h) }; };
// a ready design, 2D or 3D, brings only the parts it is made of: a flat one leaves relief and form as they are
export const bring = (d, n) => n && ({ ...n, unit: d.unit, solid: n.solid || (d.solid && { ...d.solid, tone: 'own', ...(d.flat && { object: 'flat' }) }) });

// ---- undo goes on when somebody switches between 2D and 3D: both pages hand over their last steps ----
const STEPS = 'voronoi:steps';
export const keepSteps = (past, future) => { try { sessionStorage.setItem(STEPS, JSON.stringify([past.slice(-20), future.slice(-20)])); } catch { try { sessionStorage.removeItem(STEPS); } catch { /* private window: undo starts again */ } } };
export const lastSteps = () => { try { const l = JSON.parse(sessionStorage.getItem(STEPS)); sessionStorage.removeItem(STEPS); return l.map((x) => x.map(check).filter(Boolean)); } catch { return [[], []]; } };

// ---- reading designs from files and links: nothing is trusted ----
const num = (v, [a, b]) => typeof v === 'number' && Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : undefined;
const colours = (l) => Array.isArray(l) && l.length > 1 && l.length <= 8 && l.every((c) => /^#[0-9a-f]{6}$/i.test(c));
const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const REF = /^[A-Z]\d\d[a-z]?$/;
export const check = (raw) => {
  const d = { ...FIRST };
  if (!raw || typeof raw !== 'object') return null;
  for (const k in LIM) { const v = num(raw[k], LIM[k]); if (v !== undefined) d[k] = ['count', 'even', 'relax', 'seed', 'round', 'colours'].includes(k) ? Math.round(v) : v; }
  for (const k of ['skin', 'mix']) if (skinOf(raw[k])) d[k] = raw[k];
  d.solid = solidCheck(raw.solid);
  if (colours(raw.palette)) d.palette = raw.palette.map((c) => c.toLowerCase());
  for (const k in ONE_OF) if (ONE_OF[k].includes(raw[k])) d[k] = raw[k];
  const round = isRound(d.solid?.object), sheet = round && !!raw.flat;
  for (const k of ['follow', 'lock', 'centres', 'borders', 'fx', 'edited']) if (typeof raw[k] === 'boolean') d[k] = raw[k];
  for (const k of ['tint', 'frame']) if (/^#[0-9a-f]{6}$/i.test(raw[k])) d[k] = raw[k].toLowerCase();
  if (d.skin) d.follow = false;
  if (raw.v !== 2 && d.look === 'pieces' && d.frame) d.frame === WHITE ? d.frame = null : d.look = 'both';
  const c = raw.custom; if (c && Array.isArray(c.rings) && c.rings.length && c.rings.every((r) => Array.isArray(r) && r.length > 2 && r.every(point))) d.custom = { name: String(c.name || 'Outline').slice(0, 80), rings: c.rings };
  if (d.palette && d.custom && Array.isArray(raw.parts) && raw.parts.length === d.custom.rings.length && raw.parts.every((k) => Number.isInteger(k) && k >= 0 && k < d.palette.length)) d.parts = raw.parts;
  if (d.palette && Array.isArray(raw.areas) && raw.areas.length && raw.areas.length <= 24 && raw.areas.every((a) => Array.isArray(a) && a.length > 4 && a.length < 42 && a.length % 2 && a.every(Number.isFinite) && Number.isInteger(a[0]) && a[0] >= 0 && a[0] < d.palette.length)) d.areas = raw.areas;
  const p = raw.picture; if (p && p.w > 0 && p.h > 0 && p.w * p.h <= 65536 && Array.isArray(p.data) && p.data.length === p.w * p.h && p.data.every(Number.isFinite)) d.picture = { w: p.w, h: p.h, data: p.data };
  if (d.shape === 'custom' && !d.custom) d.shape = 'rect';
  if (d.density === 'picture' && !d.picture) d.density = 'even';
  if (sheet) { Object.assign(d, sheetOf(d.solid), { shape: 'rect', custom: null, parts: null, areas: null }); d.flat = raw.flat === true ? { ...d, solid: null, pts: null } : check({ ...raw.flat, solid: null, flat: null }); }
  else if (raw.flat && typeof raw.flat === 'object') return unwrap({ ...d, flat: check({ ...raw.flat, solid: null, flat: null }) }, d.solid);
  const done = (n) => { if (sheet && !n.flat.pts) n.flat = { ...n.flat, pts: n.pts }; return round && !sheet ? wrap({ ...n, solid: null }, n.solid) : n; };
  if (Array.isArray(raw.pts) && raw.pts.length > 1 && raw.pts.length <= LIM.count[1] && raw.pts.every(point)) { d.pts = raw.pts; if (!d.skin) d.count = d.pts.length; if (d.shape === 'custom' && REF.test(raw.lib)) d.lib = raw.lib; return done(d); }
  return done(place(d));
};

const PX = 96 / 25.4;
// a saved design also holds the size and seeds in the form the classic editor reads
export const toFile = (d) => JSON.stringify({ app: 'voronoi-editor', version: 1, design: { ...d, custom: d.custom && { name: d.custom.name, rings: d.custom.rings } }, window: { width: Math.round(d.w * PX), height: Math.round(d.h * PX) }, seeds: d.pts.map(([u, v], id) => ({ x: u * d.w * PX, y: v * d.h * PX, id })) });
export const fromFile = (text) => {
  const j = JSON.parse(text);
  if (j && j.design) return check(j.design);
  const seeds = Array.isArray(j) ? j : j && j.seeds; // seeds.json of the classic editor, in pixels
  if (!Array.isArray(seeds) || seeds.length < 2 || !seeds.every((s) => s && Number.isFinite(+s.x) && Number.isFinite(+s.y))) return null;
  const W = +(j.window && j.window.width) || Math.max(...seeds.map((s) => +s.x)) * 1.02, H = +(j.window && j.window.height) || Math.max(...seeds.map((s) => +s.y)) * 1.02;
  return check({ ...FIRST, w: W / PX, h: H / PX, pts: seeds.map((s) => [s.x / W, s.y / H]), edited: true });
};
// a design without what a link can do without
const slim = (d) => {
  const o = {}; for (const k in FIRST) if (!['pts', 'custom', 'picture', 'centres', 'borders', 'flat'].includes(k) && (d.lib || d[k] !== FIRST[k] || k === 'look' || k === 'even' || k === 'v')) o[k] = d[k]; // beside a library design all settings, because it has its own
  if (d.shape === 'custom' && !d.lib) o.custom = { name: d.custom.name, rings: mapRings(d.custom.rings, (p) => p.map(r4)) }; return o;
};
const spots = (d) => d.pts.map((p) => p.map(r4));
export const toLink = (d) => { // null when the design is too large for a link
  const o = slim(d); if (d.density === 'picture') return null; // the outline and the cells of a library design come from the library
  const pack = (x) => { const t = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(x)).slice(0, 60000))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); return t.length > 8000 ? null : t; };
  if (d.flat) { // the flat drawing from before only goes along when there is room for it
    const f = d.flat, { lib, ...old } = slim({ ...f, lib: null }), flat = f.density === 'picture' ? true : { ...old, ...((f.edited || f.follow || f.skin || f.lib) && { pts: spots(f) }) };
    return pack({ ...o, pts: spots(d), flat }) || pack({ ...o, pts: spots(d), flat: true }) || (d.edited || JSON.stringify(place(d).pts) !== JSON.stringify(d.pts) ? null : pack({ ...o, flat }) || pack({ ...o, flat: true }));
  }
  const pts = !d.lib && (d.edited || d.follow || d.skin) ? spots(d) : null; // following an outline can come out differently in another browser
  return pts ? pack({ ...o, pts }) || (d.edited ? null : pack(o)) : pack(o);
};
const unpack = (t) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
// a design of the library, with the settings that a link adds
// links from before a design had colours of its own keep the ones they were made with
export const fromLibrary = (raw, ref, set = {}) => check({ ...raw, ...('tint' in set ? { palette: null, mix: null, parts: null, areas: null } : {}), centres: false, ...set, shape: 'custom', custom: raw.custom, pts: raw.pts, follow: raw.follow, lib: ref });
// a link to a library design only names it: { ref, set }. The design itself has to be loaded first.
export const libraryLink = (t) => { try { const set = unpack(t); return REF.test(set.lib) ? { ref: set.lib, set } : null; } catch { return null; } };
export const fromLink = (t) => { try { return check({ look: 'frame', even: 6, ...unpack(t) }); } // older links left out what was the first setting then
  catch { return null; } };
export { outline };
