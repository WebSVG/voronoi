// The bytes that go to the core and come back. The other side is core/src/job.rs, keep both the same.
import { work, region, solidOf, sizesOf, AMOUNT, ONE3 } from '../app/design.js';
import { OBJECTS, bodyOf, stripOf, deepest } from '../app/objects.js';
import { toPoints, inset, placeSkin } from '../engine/index.js';

const FRAME = 0xffffffff;

// bars of no width would join the walls of two cells, so 3D keeps a small one
export const LEAST = 0.6;
export const solid = (d) => d.look !== 'lines' && d.gap >= LEAST && d.rim >= LEAST ? d : ({ ...d, look: d.look === 'lines' ? 'frame' : d.look, gap: Math.max(LEAST, d.gap), rim: Math.max(LEAST, d.rim) });

// ---- a net around an object ----
export const rolled = (d) => solidOf(d).object !== 'flat';
/** the largest error in mm of what is shown. A double net has far more faces, so it gets larger triangles */
export const SHOWN = 0.05;
const shown = (w, h, twin) => SHOWN * Math.max(1, Math.max(w, h) / 125) * (twin ? 3 : 1);
/** how much space there is for a second net, and how much it gets: 0 for a single net. Less than 1 mm would close when it is printed */
export const room = (d) => { const s = solidOf(d); return s.object === 'flat' ? 0 : Math.min(20, deepest(s.object, bodyOf(s.object, sizesOf(s)), s.wall)); };
export const twinOf = (d) => { const s = solidOf(d); if (s.object === 'flat' || s.net !== 'open' || !s.twin) return 0; const most = room(d); return most < 1 ? 0 : Math.min(most, Math.max(1, s.twin)); };
// the cells of a pattern on the strip that goes around, as parts of a full turn and of the height
const cellsOf = (d, id, body, wall) => { const W = 240, L = W * stripOf(id, body, wall); return placeSkin({ skin: d.skin, region: [[[0, 0], [W, 0], [W, L], [0, L]]], w: W, h: L, count: d.count, seed: d.seed }).filter(([x, y]) => x >= 0 && x < W && y >= 0 && y < L).map(([x, y]) => [x / W, 1 - y / L]); };
const around = (d, what, error) => {
  const s = solidOf(d), o = OBJECTS[s.object], body = bodyOf(s.object, sizesOf(s)), [w, h, form] = body, amount = s.net === 'hollows' ? Math.min(s.puff, s.wall * 0.8) : s.puff, twin = twinOf(d);
  const a = [{ stl: 4, step: 5 }[what] || 3, o.kind, ...form, w, h, o.open ? 1 : 0, Math.max(LEAST, d.gap), s.wall, ONE3.net.indexOf(s.net), amount, d.round / 100, what === 'small' ? Math.max(w, h) / 300 : error || shown(w, h, twin), twin];
  if (d.skin) { const l = cellsOf(d, s.object, body, s.wall); a.push(1, 1, l.length, ...l.flat()); } else a.push(0, d.count, d.even, { even: 0, low: 0.7, high: -0.7 }[s.small], d.seed);
  return new Uint8Array(new Float64Array(a).buffer);
};

// d: a design, its relief and form are in d.solid. what: 'shape', 'stl', 'step' (an open net only), or 'small' for a picture of the size of a stamp, with fewer triangles
// error: the largest error in mm of the triangles, only for an object so far. 0: what is good to look at
export const pack = (d, what = 'shape', error = 0) => {
  if (rolled(d)) return around(d, what, error);
  const small = what === 'small', o = solidOf(d), out = work(solid(d)), no = (k) => ONE3[k].indexOf(o[k]);
  const a = [what === 'stl' ? 2 : 1, no('look'), o.floor, o.amounts[o.look] ?? AMOUNT[o.look], o.lift, no('high'), o.seed, d.w, d.h, o.climb, o.mixed, no('tilt'), no('form'), o.bent, o.across ? 1 : 0, o.edge, small ? 20 : 60];
  const rings = (l) => { a.push(l.length); for (const r of l) { a.push(r.length); for (const p of r) a.push(p[0], p[1]); } };
  rings(o.edge ? inset(region(d), solid(d).rim / 2) : []); // the raised rim ends halfway between the outline and the cells
  rings(out.region); a.push(out.cells.length);
  for (const c of out.cells) { a.push(c.i); rings(c.paths.map((p) => toPoints(p, small ? Math.max(d.w, d.h) / 700 : 0.02))); }
  return new Uint8Array(new Float64Array(a).buffer);
};
export const unpack = (bytes) => {
  const b = bytes.byteOffset % 4 ? bytes.slice() : bytes, [kind, n, extra] = new Uint32Array(b.buffer, b.byteOffset, 4), at = b.byteOffset + 16;
  if (kind === 0) throw new Error(new TextDecoder().decode(b.subarray(16, 16 + n)));
  if (kind === 2) return { file: b.slice(16, 16 + n), open: extra };
  if (kind === 3) return { file: b.slice(16, 16 + n), faces: extra, points: new Uint32Array(b.buffer, b.byteOffset, 4)[3] };
  const tris = extra, runs = new Uint32Array(b.buffer, b.byteOffset, 4)[3]; let from = at; const take = (Kind, bytes) => new Kind(b.buffer.slice(from, from += bytes));
  return { pos: take(Float32Array, n * 12), nor: take(Int8Array, n * 4), idx: take(Uint32Array, tris * 12), runs: take(Uint32Array, runs * 8) };
};
export const isFrame = (part) => part === FRAME;

// the core as WebAssembly: a function from bytes to bytes
export const wasmCore = async (source) => {
  const { instance } = await WebAssembly.instantiate(source), x = instance.exports;
  return (job) => { const to = x.room(job.length); new Uint8Array(x.memory.buffer, to, job.length).set(job); const n = x.go(), at = x.answer(); return new Uint8Array(x.memory.buffer, at, n).slice(); };
};
