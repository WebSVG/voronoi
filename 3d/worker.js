// Works away from the page, so that turning stays smooth. It keeps the last design, so a new colour or height is quick.
import { check, edit, colour, frameColour } from '../app/design.js';
import { pack, unpack, isFrame, wasmCore } from './job.js';

const wasm = fetch(new URL('core.wasm', import.meta.url)).then((r) => { if (!r.ok) throw new Error('The calculating part could not be loaded'); return r.arrayBuffer(); }).then(wasmCore); wasm.catch(() => {});
const native = async (job) => { const r = await fetch('/core', { method: 'POST', body: job }); if (!r.ok) throw new Error('The native core does not answer'); return new Uint8Array(await r.arrayBuffer()); };
const ask = async (job, which) => which === 'native' ? native(job) : (await wasm)(job);

const linear = (hex) => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const paint = (d, part, dark) => {
  const col = new Float32Array(part.length * 9), of = colour(d), known = new Map(), frame = linear(frameColour(d, dark));
  part.forEach((p, t) => { let c = isFrame(p) ? frame : known.get(p); if (!c) known.set(p, c = linear(of(p))); for (let k = 0; k < 9; k++) col[t * 9 + k] = c[k % 3]; }); return col;
};

let d = null, part = null;
const jobs = {
  async shape({ design, patch, opt, core, dark }) {
    const t0 = performance.now(); if (design) d = check(design) || check({}); if (patch) d = edit(d, patch);
    const job = pack(d, opt), t1 = performance.now(), m = unpack(await ask(job, core)), t2 = performance.now(), col = paint(d, m.part, dark); part = m.part;
    return [{ design: d, pos: m.pos, nor: m.nor, col, size: { w: d.w, h: d.h }, ms: { cells: t1 - t0, core: t2 - t1, colours: performance.now() - t2 } }, [m.pos.buffer, m.nor.buffer, col.buffer]];
  },
  async paint({ dark }) { if (!part) return [{}]; const col = paint(d, part, dark); return [{ col }, [col.buffer]]; },
  async stl({ opt, core }) { const f = unpack(await ask(pack(d, opt, 'stl'), core)); return [f, [f.file.buffer]]; },
  async compare({ opt }) { // the largest distance between the two cores, in mm
    const job = pack(d, opt), t0 = performance.now(), a = unpack(await ask(job, 'native')), t1 = performance.now(), b = unpack(await ask(job, 'wasm')), t2 = performance.now(); let far = a.part.length === b.part.length ? 0 : Infinity;
    for (let k = 0; k < Math.min(a.pos.length, b.pos.length); k++) far = Math.max(far, Math.abs(a.pos[k] - b.pos[k])); return [{ far, triangles: [a.part.length, b.part.length], native: t1 - t0, wasm: t2 - t1 }];
  }
};
let line = Promise.resolve();
onmessage = ({ data }) => { line = line.then(async () => { try { const [m, move] = await jobs[data.job](data); postMessage({ no: data.no, ...m }, move || []); } catch (e) { postMessage({ no: data.no, error: String(e && e.message || e) }); } }); };
