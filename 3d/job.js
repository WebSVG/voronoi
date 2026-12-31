// The bytes that go to the core and come back. The other side is core/src/job.rs, keep both the same.
import { work, region, solidOf, AMOUNT, ONE3 } from '../app/design.js';
import { toPoints, inset } from '../engine/index.js';

const FRAME = 0xffffffff;

// bars of no width would join the walls of two cells, so 3D keeps a small one
export const LEAST = 0.6;
export const solid = (d) => d.look !== 'lines' && d.gap >= LEAST && d.rim >= LEAST ? d : ({ ...d, look: d.look === 'lines' ? 'frame' : d.look, gap: Math.max(LEAST, d.gap), rim: Math.max(LEAST, d.rim) });

// d: a design, its relief and form are in d.solid. what: 'shape', 'stl', or 'small' for a picture of the size of a stamp, with fewer triangles
export const pack = (d, what = 'shape') => {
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
  const tris = extra, runs = new Uint32Array(b.buffer, b.byteOffset, 4)[3]; let from = at; const take = (Kind, bytes) => new Kind(b.buffer.slice(from, from += bytes));
  return { pos: take(Float32Array, n * 12), nor: take(Int8Array, n * 4), idx: take(Uint32Array, tris * 12), runs: take(Uint32Array, runs * 8) };
};
export const isFrame = (part) => part === FRAME;

// the core as WebAssembly: a function from bytes to bytes
export const wasmCore = async (source) => {
  const { instance } = await WebAssembly.instantiate(source), x = instance.exports;
  return (job) => { const to = x.room(job.length); new Uint8Array(x.memory.buffer, to, job.length).set(job); const n = x.go(), at = x.answer(); return new Uint8Array(x.memory.buffer, at, n).slice(); };
};
