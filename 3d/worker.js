// Works away from the page, so that turning stays smooth. It keeps the last design, so a new colour or height is quick.
import { check, edit, colour, frameColour } from '../app/design.js';
import { pack, unpack, isFrame, wasmCore } from './job.js';

const wasm = fetch(new URL('core.wasm', import.meta.url)).then((r) => { if (!r.ok) throw new Error('The calculating part could not be loaded'); return r.arrayBuffer(); }).then(wasmCore); wasm.catch(() => {});
let way = null, last = ''; // the native core: how long it took itself, and the way there and back
const native = async (job) => {
  const t = performance.now(), r = await fetch('/core', { method: 'POST', body: job, headers: { 'x-last': last } }); if (!r.ok) throw new Error('The native core does not answer');
  const a = new Uint8Array(await r.arrayBuffer()), rust = +r.headers.get('x-core-ms'); way = { rust, way: performance.now() - t - rust, bytes: a.length }; last = `${rust.toFixed(0)} ms in Rust, ${way.way.toFixed(0)} ms on the way for ${a.length} bytes`; return a;
};
const ask = async (job, which) => { way = null; return which === 'native' ? native(job) : (await wasm)(job); };

const linear = (hex) => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const paint = (d, { pos, runs }, dark) => {
  const col = new Float32Array(pos.length), of = colour(d), frame = linear(frameColour(d, dark)); let k = 0;
  for (let r = 0; r < runs.length; r += 2) { const c = isFrame(runs[r]) ? frame : linear(of(runs[r])); for (const end = k + runs[r + 1] * 3; k < end; k += 3) { col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2]; } } return col;
};

let d = null, kept = null;
const jobs = {
  async shape({ design, patch, opt, core, dark }) {
    const t0 = performance.now(); if (design) d = check(design) || check({}); if (patch) d = edit(d, patch);
    const job = pack(d, opt), t1 = performance.now(), m = unpack(await ask(job, core)), t2 = performance.now(), col = paint(d, m, dark); kept = { pos: { length: m.pos.length }, runs: m.runs };
    return [{ design: d, pos: m.pos, nor: m.nor, idx: m.idx, col, size: { w: d.w, h: d.h }, ms: { cells: t1 - t0, core: t2 - t1, colours: performance.now() - t2 }, way }, [m.pos.buffer, m.nor.buffer, m.idx.buffer, col.buffer]];
  },
  async paint({ dark }) { if (!kept) return [{}]; const col = paint(d, kept, dark); return [{ col }, [col.buffer]]; },
  async stl({ opt, core }) { const f = unpack(await ask(pack(d, opt, 'stl'), core)); return [f, [f.file.buffer]]; },
  async compare({ opt }) { // the largest distance between the two cores, in mm
    const job = pack(d, opt), t0 = performance.now(), a = unpack(await ask(job, 'native')), t1 = performance.now(), b = unpack(await ask(job, 'wasm')), t2 = performance.now(); const n = [a.idx.length / 3, b.idx.length / 3]; let far = n[0] === n[1] && a.idx.every((v, k) => v === b.idx[k]) ? 0 : Infinity;
    for (let k = 0; k < Math.min(a.pos.length, b.pos.length); k++) far = Math.max(far, Math.abs(a.pos[k] - b.pos[k])); return [{ far, triangles: n, native: t1 - t0, wasm: t2 - t1 }];
  }
};
let line = Promise.resolve();
onmessage = ({ data }) => { line = line.then(async () => { try { const [m, move] = await jobs[data.job](data); postMessage({ no: data.no, ...m }, move || []); } catch (e) { postMessage({ no: data.no, error: String(e && e.message || e) }); } }); };
