// Works away from the page, so that turning stays smooth. It keeps the last design, so a new colour or height is quick.
import { check, edit, colour, frameColour, solidOf, sizesOf, linear, barColours } from '../app/design.js';
import { random } from '../engine/index.js';
import { pack, unpack, isFrame, wasmCore, rolled } from './job.js';
import { isFoam, isAnimal } from '../app/objects.js';
import { IDS, ANIMALS, HOTINK, EYE } from '../app/animals.js';
import { make3mf, makeStl, weld } from './three-mf.js';

const core = fetch(new URL('core.wasm', import.meta.url)).then((r) => { if (!r.ok) throw new Error('The calculating part could not be loaded'); return r.arrayBuffer(); }).then(wasmCore); core.catch(() => {});

// an animal has its own colour until somebody picks another one. Eyes and beak keep theirs
const furs = (d, { pos, runs }, dark) => {
  const m = sizesOf(solidOf(d)), t = m.to === m.animal ? 0 : m.turn / 100, [a, b] = [m.animal, m.to].map((i) => linear(ANIMALS[IDS[i]].ink)), own = d.frame ? linear(frameColour(d, dark)) : a.map((v, e) => v + (b[e] - v) * t), bars = barColours(d), ramp = bars && (bars.length > 1 ? bars : [bars[0], bars[0]]).map(linear), col = new Float32Array(pos.length); let top = 1, k = 0; for (let i = 2; i < pos.length; i += 3) top = Math.max(top, pos[i]);
  for (let r = 0; r < runs.length; r += 2) { const c = runs[r] ? linear(runs[r] === 1 ? HOTINK : EYE) : ramp ? null : own; for (const end = k + runs[r + 1] * 3; k < end; k += 3) { const q = Math.min(1, Math.max(0, pos[k + 2] / top)) * ((ramp?.length || 2) - 1), i = Math.min((ramp?.length || 2) - 2, Math.floor(q)); for (let e = 0; e < 3; e++) col[k + e] = c ? c[e] : ramp[i][e] + (ramp[i + 1][e] - ramp[i][e]) * (q - i); } }
  return col;
};
// foam has cells of its own, so they take the colours by chance
const inkOf = (d) => { if (!isFoam(solidOf(d).object)) return colour({ ...d, solid: { ...d.solid, tone: 'own' } }); const l = d.palette; return l ? (i) => l[Math.floor(random(d.colours * 1009 + i * 17 + 5)() * l.length)] : colour({ ...d, solid: null }); };
const paint = (d, { pos, runs }, dark) => {
  if (isAnimal(solidOf(d).object)) return furs(d, { pos, runs }, dark);
  const s = solidOf(d), object = rolled(d), climb = object && s.tone === 'climb', col = new Float32Array(pos.length), of = object ? inkOf(d) : colour(d), frame = linear(frameColour(d, dark)), own = object && barColours(d), ramp = (own || s.ramp).map(linear); let k = 0, lo = Infinity, hi = -Infinity;
  if (climb || own) for (let i = 2; i < pos.length; i += 3) { lo = Math.min(lo, pos[i]); hi = Math.max(hi, pos[i]); }
  for (let r = 0; r < runs.length; r += 2) {
    const bars = isFrame(runs[r]), end = k + runs[r + 1] * 3, high = bars ? !!own : climb, c = high ? null : bars ? frame : linear(of(runs[r]));
    for (; k < end; k += 3) { if (!high) { col[k] = c[0]; col[k + 1] = c[1]; col[k + 2] = c[2]; continue; } const t = (pos[k + 2] - lo) / (hi - lo || 1) * (ramp.length - 1), a = Math.min(ramp.length - 2, Math.floor(t)); for (let e = 0; e < 3; e++) col[k + e] = ramp[a][e] + (ramp[a + 1][e] - ramp[a][e]) * (t - a); }
  }
  return col;
};
// upright on its lower edge, only to look at
const stand = ({ pos, nor }) => { let low = 1e9; for (let k = 1; k < pos.length; k += 3) low = Math.min(low, pos[k]); for (let k = 0, n = 0; k < pos.length; k += 3, n += 4) { const y = pos[k + 1], ny = nor[n + 1]; pos[k + 1] = -pos[k + 2]; pos[k + 2] = y - low; nor[n + 1] = -nor[n + 2]; nor[n + 2] = ny; } };
const wide = (d, m) => { if (!rolled(d)) return { w: Math.max(d.w, d.h), h: 0 }; let w = 0, h = 0; for (let i = 0; i < m.pos.length; i += 3) { w = Math.max(w, Math.abs(m.pos[i]), Math.abs(m.pos[i + 1])); h = Math.max(h, m.pos[i + 2]); } return { w: w * 2, h }; };
// the ball comes with its middle at 0, and everything else stands on 0
const drop = ({ pos }) => { let low = Infinity; for (let k = 2; k < pos.length; k += 3) low = Math.min(low, pos[k]); for (let k = 2; k < pos.length; k += 3) pos[k] -= low; };
const build = async (d, dark, what, error) => { const m = unpack((await core)(pack(d, what, error))); if (isFoam(solidOf(d).object)) drop(m); const col = paint(d, m, dark); if (solidOf(d).stand && !rolled(d)) stand(m); return { m, out: { pos: m.pos, nor: m.nor, idx: m.idx, col, size: wide(d, m) } }; };
const all = ({ pos, nor, idx, col }) => [pos.buffer, nor.buffer, idx.buffer, col.buffer];

let d = null, kept = null, files = null;
const jobs = {
  async shape({ design, patch, dark }) {
    const t = performance.now(); if (design) d = check(design) || check({}); if (patch) d = edit(d, patch);
    const { m, out } = await build(d, dark); kept = { pos: rolled(d) && (solidOf(d).tone === 'climb' || barColours(d)) ? m.pos.slice() : { length: m.pos.length }, runs: m.runs };
    return [{ design: d, deep: m.body ? { body: m.body } : m.became && { became: m.became, foamAt: m.foamAt, most: m.most, spans: m.spans }, ...out, ms: performance.now() - t }, all(out)];
  },
  // another design, only for a small picture
  async other({ design, patch, dark, what, error }) { const n = check(design), { out } = await build(patch ? edit(n, patch) : n, dark, what, error); return [out, all(out)]; },
  async paint({ dark }) { if (!kept) return [{}]; const col = paint(d, kept, dark); return [{ col }, [col.buffer]]; },
  // the files of a design with triangles, and what is in them
  async files({ design, error, dark, title }) {
    const n = check(design), lying = { ...n, solid: n.solid && { ...n.solid, stand: false } }; let rough = '', made;
    try { made = await build(lying, dark, 'shape', error); } catch (e) { rough = e.message; made = await build(lying, dark); made.m.open = unpack((await core)(pack(n, 'stl'))).open; } if (made.m.body) made.m.open = made.m.body.edges; // no formula for it: the same triangles as on the screen
    const { m: { open }, out } = made, file = makeStl(out), welded = weld(out.pos), mf = await make3mf(out, title, welded);
    files = { ...files, stl: file, mf }; return [{ open, rough, points: welded.keep.length, triangles: (file.length - 84) / 50, stl: file.length, mf: mf.length, mesh: out }, all(out)];
  },
  async step({ design }) { const { file, faces, points } = unpack((await core)(pack(check(design), 'step'))); files = { ...files, step: file }; return [{ bytes: file.length, faces, points }]; },
  async file({ kind }) { return [{ file: files[kind].slice() }]; }
};
let line = Promise.resolve();
onmessage = ({ data }) => { line = line.then(async () => { try { const [m, move] = await jobs[data.job](data); postMessage({ no: data.no, ...m }, move || []); } catch (e) { postMessage({ no: data.no, error: String(e && e.message || e) }); } }); };
