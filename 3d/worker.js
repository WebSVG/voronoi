// Works away from the page, so that turning stays smooth. It keeps the last design, so a new colour or height is quick.
import { check, edit, colour, frameColour, solidOf } from '../app/design.js';
import { pack, unpack, isFrame, wasmCore } from './job.js';

const core = fetch(new URL('core.wasm', import.meta.url)).then((r) => { if (!r.ok) throw new Error('The calculating part could not be loaded'); return r.arrayBuffer(); }).then(wasmCore); core.catch(() => {});

const linear = (hex) => [1, 3, 5].map((k) => { const v = parseInt(hex.slice(k, k + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
// colours of the drawing, or from low to high
const paint = (d, { pos, runs, high }, dark) => {
  const col = new Float32Array(pos.length), of = colour(d), frame = linear(frameColour(d, dark)), s = solidOf(d), own = high.filter((_, k) => !isFrame(runs[k * 2])), lo = Math.min(...own), wide = Math.max(...own) - lo, ramp = s.tone === 'climb' && wide > 1e-6 && s.ramp.map(linear); let k = 0;
  const on = (v) => { const t = (v - lo) / wide * (ramp.length - 1), a = Math.min(ramp.length - 2, Math.floor(t)); return ramp[a].map((c, e) => c + (ramp[a + 1][e] - c) * (t - a)); };
  for (let r = 0; r < runs.length; r += 2) { const c = isFrame(runs[r]) ? frame : ramp ? on(high[r / 2]) : linear(of(runs[r])); for (const end = k + runs[r + 1] * 3; k < end; k += 3) { col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2]; } } return col;
};
// upright on its lower edge, only to look at
const stand = ({ pos, nor }) => { let low = 1e9; for (let k = 1; k < pos.length; k += 3) low = Math.min(low, pos[k]); for (let k = 0, n = 0; k < pos.length; k += 3, n += 4) { const y = pos[k + 1], ny = nor[n + 1]; pos[k + 1] = -pos[k + 2]; pos[k + 2] = y - low; nor[n + 1] = -nor[n + 2]; nor[n + 2] = ny; } };
const build = async (d, dark) => { const m = unpack((await core)(pack(d))), col = paint(d, m, dark); if (solidOf(d).stand) stand(m); return { m, out: { pos: m.pos, nor: m.nor, idx: m.idx, col, size: { w: Math.max(d.w, d.h), h: 0 } } }; };
const all = ({ pos, nor, idx, col }) => [pos.buffer, nor.buffer, idx.buffer, col.buffer];

let d = null, kept = null;
const jobs = {
  async shape({ design, patch, dark }) {
    const t = performance.now(); if (design) d = check(design) || check({}); if (patch) d = edit(d, patch);
    const { m, out } = await build(d, dark); kept = { pos: { length: m.pos.length }, runs: m.runs, high: m.high };
    return [{ design: d, ...out, ms: performance.now() - t }, all(out)];
  },
  // another design, only for a small picture
  async other({ design, patch, dark }) { const n = check(design), { out } = await build(patch ? edit(n, patch) : n, dark); return [out, all(out)]; },
  async paint({ dark }) { if (!kept) return [{}]; const col = paint(d, kept, dark); return [{ col }, [col.buffer]]; },
  async stl() { const f = unpack((await core)(pack(d, 'stl'))); return [f, [f.file.buffer]]; }
};
let line = Promise.resolve();
onmessage = ({ data }) => { line = line.then(async () => { try { const [m, move] = await jobs[data.job](data); postMessage({ no: data.no, ...m }, move || []); } catch (e) { postMessage({ no: data.no, error: String(e && e.message || e) }); } }); };
