// The bytes that go to the core and come back. The other side is core/src/job.rs, keep both the same.
import { work } from '../app/design.js';
import { toPoints } from '../engine/index.js';

export const LOOKS = ['raised', 'skyline', 'pebbles', 'facets'], HIGHEST = ['middle', 'edge', 'side', 'chance'];
const FRAME = 0xffffffff;

// bars of no width would join the walls of two cells, so 3D keeps a small one
export const LEAST = 0.6;
export const solid = (d) => ({ ...d, look: d.look === 'lines' ? 'frame' : d.look, gap: Math.max(LEAST, d.gap), rim: Math.max(LEAST, d.rim) });

export const pack = (d, o, what = 'shape') => {
  const out = work(solid(d)), a = [what === 'stl' ? 2 : 1, LOOKS.indexOf(o.look), o.floor, o.amount, o.lift || 0, HIGHEST.indexOf(o.highest), o.seed, d.w, d.h];
  const rings = (l) => { a.push(l.length); for (const r of l) { a.push(r.length); for (const p of r) a.push(p[0], p[1]); } };
  rings(out.region); a.push(out.cells.length);
  for (const c of out.cells) { a.push(c.i); rings(c.paths.map((p) => toPoints(p, 0.02))); }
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
