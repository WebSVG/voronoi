// The bytes that go to the core and come back. The other side is core/src/job.rs, keep both the same.
import { work, region, solidOf, sizesOf, allOf, AMOUNT, ONE3, onObject } from '../app/design.js';
import { OBJECTS, bodyOf, deepest, isFoam, isAnimal, aboveOf } from '../app/objects.js';
import { IDS, bodyJob } from '../app/animals.js';
import { toPoints, inset } from '../engine/index.js';

const FRAME = 0xffffffff;

// bars of no width would join the walls of two cells, so 3D keeps a small one
export const LEAST = 0.6;
export const solid = (d) => d.look !== 'lines' && d.gap >= LEAST && d.rim >= LEAST ? d : ({ ...d, look: d.look === 'lines' ? 'frame' : d.look, gap: Math.max(LEAST, d.gap), rim: Math.max(LEAST, d.rim) });

// ---- a net around an object ----
export const rolled = (d) => solidOf(d).object !== 'flat';
/** the largest error in mm of what is shown. A double net has far more faces, so it gets larger triangles */
export const SHOWN = 0.05;
const shown = (w, h, twin) => SHOWN * Math.max(1, Math.max(w, h) / 125) * (twin ? 3 : 1);
/** the bars and the number of cells that this design gets: foam has limits of its own */
const into = (v, l) => l ? Math.min(l[1], Math.max(l[0], v)) : v;
export const barOf = (d) => into(Math.max(LEAST, d.gap), OBJECTS[solidOf(d).object]?.bars), countOf = (d) => into(d.count, OBJECTS[solidOf(d).object]?.cells);
/** how much space there is behind the first net, and how much of it is used: 0 for one net, then a second net, then foam. Without Auto the core keeps it within its limits. Less than 1 mm would close when it is printed */
export const room = (d) => { const s = solidOf(d); return s.object === 'flat' || isFoam(s.object) ? 0 : Math.min(60, deepest(s.object, bodyOf(s.object, allOf(s)), s.wall, aboveOf(allOf(s)))); };
export const twinOf = (d) => { const s = solidOf(d); if (s.object === 'flat' || isFoam(s.object) || s.net !== 'open' || (!s.twin && s.inside === 'auto')) return 0; if (s.inside !== 'auto') return s.twin; const most = room(d); return most < 1 ? 0 : Math.min(most, Math.max(1, s.twin)); };
/** the limits of the depth without Auto. None while they are not known, or when the choice doesn't fit and Auto helps out. deep: what the last shape said */
export const spanIn = (s, deep, k = s.inside) => k === 'auto' ? null : deep?.spans?.[k];
export const within = (v, l) => l ? Math.min(l[1], Math.max(l[0], v)) : v;
export const depthIn = (d, deep) => { const s = solidOf(d), l = spanIn(s, deep); return s.inside === 'auto' ? twinOf(d) : l || !deep ? within(s.twin, l) : Math.min(s.twin, room(d)); };
const around = (d, what, error) => {
  const s = solidOf(d), o = OBJECTS[s.object], body = bodyOf(s.object, allOf(s)), [w, h, form] = body, amount = s.net === 'hollows' ? Math.min(s.puff, s.wall * 0.8) : s.puff, twin = twinOf(d);
  const a = [what === 'step' ? 5 : (what === 'stl' ? 4 : 3) + (error ? 4 : 0), o.kind, ...form, w, h, o.open ? 1 : 0, barOf(d), s.wall, ONE3.net.indexOf(s.net), amount, d.round / 100, what === 'small' ? Math.max(w, h) / 300 : error || (o.foam ? w / 600 : shown(w, h, twin || ['double', 'foam'].includes(s.inside))), twin, s.net === 'open' && !o.rooms ? ONE3.inside.indexOf(s.inside) : 0];
  if (o.foam) a.push(0, countOf(d), d.even, 0, d.seed); else { const l = onObject(d); a.push(1, 1, l.length, ...l.flat()); } // the same centres as in 2D
  a.push(...(aboveOf(allOf(s))?.job || [0, 3, 0, 0])); const m = sizesOf(s); a.push(...(o.rooms ? [m.nx, m.ny, m.rx, m.ry, m.thin, m.h * m.in / 100] : [0]));
  return new Uint8Array(new Float64Array(a).buffer);
};

// d: a design, its relief and form are in d.solid. what: 'shape', 'stl', 'step', or 'small' for a picture of the size of a stamp, with fewer triangles
// error: the largest error in mm of the triangles, which then come from the same formulas as STEP. 0: what is good to look at
// the corners of a path, each with the arc to the next one: the tangent of a quarter of its turn, never more than half a turn
const withArcs = (cmds) => {
  const out = [];
  for (const c of cmds) {
    if (c[0] === 'A') { const [, , cx, cy, turn] = c, at = out.at(-1); if (Math.abs(turn) > Math.PI) { const [x, y] = [at[0] - cx, at[1] - cy], s = Math.sin(turn / 2), k = Math.cos(turn / 2); at[2] = Math.tan(turn / 8); out.push([cx + x * k - y * s, cy + x * s + y * k, Math.tan(turn / 8)]); } else at[2] = Math.tan(turn / 4); }
    out.push([...c.slice(-2), 0]);
  }
  const [a, b] = [out[0], out.at(-1)]; if (out.length > 1 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-7) out.pop();
  return out;
};
/** how far apart the points of an animal are, in mm. The core makes them wider for a very large one */
const beast = (d, what, error) => {
  if (what === 'step') throw new Error('An animal has no faces for STEP yet. Save 3MF or STL.');
  const m = sizesOf(solidOf(d)), k = m.size / 100;
  return bodyJob({ animal: IDS[m.animal], to: IDS[m.to], turn: m.turn / 100, style: { head: m.head / 100, round: m.round / 100, legs: m.legs / 100, ears: m.ears / 100 }, size: k, step: (what === 'small' ? 2.4 : error ? Math.min(1, Math.max(0.7, error * 10)) : 1) * Math.max(0.7, k), bar: barOf(d), wall: m.skin, open: m.open / 100, cell: -countOf(d), round: d.round / 100, seed: d.seed, disk: m.tag ? [m.tagw, m.tagh] : null }, what === 'stl');
};
export const pack = (d, what = 'shape', error = 0) => {
  if (isAnimal(solidOf(d).object)) return beast(d, what, error);
  if (rolled(d)) return around(d, what, error);
  const small = what === 'small', exact = what === 'step' || error > 0, o = solidOf(d), out = work(solid(d)), no = (k) => ONE3[k].indexOf(o[k]);
  const a = [what === 'step' ? 6 : error ? (what === 'stl' ? 10 : 9) : what === 'stl' ? 2 : 1, no('look'), o.floor, o.amounts[o.look] ?? AMOUNT[o.look], o.lift, no('high'), o.seed, d.w, d.h, o.climb, o.mixed, no('tilt'), no('form'), o.bent, o.across ? 1 : 0, o.edge, error || (small ? 20 : 60)];
  const rings = (l) => { a.push(l.length); for (const r of l) { a.push(r.length); for (const p of r) a.push(...p); } };
  rings(o.edge ? inset(region(d), solid(d).rim / 2) : []); // the raised rim ends halfway between the outline and the cells
  rings(out.region); a.push(out.cells.length);
  for (const c of out.cells) { a.push(c.i); rings(c.paths.map((p) => exact ? withArcs(p) : toPoints(p, small ? Math.max(d.w, d.h) / 700 : 0.02))); }
  return new Uint8Array(new Float64Array(a).buffer);
};
// the smallest and largest depth for each choice, in steps of 0.1 mm, or null where it can't be made
const spansOf = (l) => Object.fromEntries(['net', 'double', 'foam'].map((k, i) => { const a = Math.ceil(l[i * 2] * 10 - 1e-3) / 10, b = Math.min(60, Math.floor(l[i * 2 + 1] * 10 + 1e-3) / 10); return [k, a <= b ? [Math.max(0, a), b] : null]; }));
export const unpack = (bytes) => {
  const b = bytes.byteOffset % 4 ? bytes.slice() : bytes, [kind, n, extra] = new Uint32Array(b.buffer, b.byteOffset, 4), at = b.byteOffset + 16;
  if (kind === 0) throw new Error(new TextDecoder().decode(b.subarray(16, 16 + n)));
  if (kind === 2) return { file: b.slice(16, 16 + n), open: extra };
  if (kind === 3) return { file: b.slice(16, 16 + n), faces: extra, points: new Uint32Array(b.buffer, b.byteOffset, 4)[3] };
  const left = () => b.byteOffset + b.length - from, tris = extra, runs = new Uint32Array(b.buffer, b.byteOffset, 4)[3]; let from = at; const take = (Kind, bytes) => new Kind(b.buffer.slice(from, from += bytes));
  return { pos: take(Float32Array, n * 12), nor: take(Int8Array, n * 4), idx: take(Uint32Array, tris * 12), runs: take(Uint32Array, runs * 8), ...(left() === 20 && { body: Object.fromEntries([...take(Uint32Array, 20)].map((v, i) => [['edges', 'openings', 'cells', 'pieces', 'bare'][i], v])) }), ...([4, 40].includes(left()) && { open: take(Uint32Array, 4)[0] }), ...(left() === 36 && { became: ['net', 'double', 'foam'][take(Uint32Array, 4)[0]], foamAt: take(Float32Array, 4)[0], most: take(Float32Array, 4)[0], spans: spansOf(take(Float32Array, 24)) }) };
};
export const isFrame = (part) => part === FRAME;

// the core as WebAssembly: a function from bytes to bytes
export const wasmCore = async (source) => {
  const { instance } = await WebAssembly.instantiate(source), x = instance.exports;
  return (job) => { const to = x.room(job.length); new Uint8Array(x.memory.buffer, to, job.length).set(job); const n = x.go(), at = x.answer(); return new Uint8Array(x.memory.buffer, at, n).slice(); };
};
