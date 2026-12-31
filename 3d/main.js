// The 3D page. The design comes from the 2D editor, which keeps it in this browser. Here a copy of it gets a height.
import { makeViewer } from './viewer.js';
import { LIM, check as valid } from '../app/design.js';
import { show as inUnit } from '../app/sections.js';

const $ = (id) => document.getElementById(id), all = (q) => document.querySelectorAll(q);
const read = (k) => { try { return localStorage.getItem('voronoi:' + k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem('voronoi:' + k, JSON.stringify(v)); } catch { /* private window or full: work goes on */ } };
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
let noteT; const say = (t, ms = 5000) => { $('note').textContent = t; $('note').hidden = !t; clearTimeout(noteT); if (t) noteT = setTimeout(() => { $('note').hidden = true; }, ms); };

// ---- looks: name, picture, how high, what it says ----
const LOOK = {
  raised: ['Raised', 'M2 26H42V8H36V20H25V8H19V20H8V8H2Z', 'Bar height', 8, 'The bars stand on a floor. With floor 0, the cells are open.'],
  skyline: ['Skyline', 'M2 26H42V22H40V14H31V22H29V4H18V22H16V10H5V22H2Z', 'Height', 20, 'Every cell is a block with its own height. With floor 0, the blocks are loose.'],
  pebbles: ['Pebbles', 'M2 26H42V22Q41 10 32 10Q24 10 23 22H21Q20 8 12 8Q4 8 3 22H2Z', 'Swell', 8, 'Every cell swells into a smooth stone. With floor 0, the stones are loose.'],
  facets: ['Facets', 'M2 26H42V22H40V8L29 17V22H27V16L16 9V22H14V9L4 18V22H2Z', 'Tilt', 8, 'Every cell is a flat roof with its own tilt. With floor 0, they are loose.']
};
const FIRST = { look: 'raised', floor: 2, lift: 0, highest: 'middle', seed: 1, amounts: {}, plain: false }, OPEN = new Set(['height', 'cells', 'view']);
const RANGE = { amount: [0.5, 100, 0.5, 40], floor: [0, 50, 0.1, 10], lift: [0, 100, 0.5, 20], count: [...LIM.count, 1, 300], gap: [...LIM.gap, 0.1, 15] };
const row = (k, name) => `<div class="r"><label for="${k}" id="${k}-t">${name}</label><input id="${k}" type="range" data-k="${k}" min="${k === 'gap' ? 0.6 : RANGE[k][0]}" max="${RANGE[k][3]}" step="${RANGE[k][2]}"><input class="n" id="${k}-n" data-n="${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, exact value"></div>`;
const check = (k, name) => `<label class="c"><input type="checkbox" data-check="${k}" id="check-${k}">${name}</label>`;
const SECTIONS = [
  ['height', 'Height', `<div class="looks" role="group" aria-label="Look">${Object.entries(LOOK).map(([k, [t, p]]) => `<button class="t" data-look="${k}"><svg viewBox="0 0 44 30" aria-hidden="true"><path d="${p}" fill="currentColor"/></svg>${t}</button>`).join('')}</div><p class="hint" id="lookhint"></p>${row('amount', 'Height')}${row('floor', 'Floor')}<div id="liftbox">${row('lift', 'Lift all cells')}</div><div id="highbox"><h3>Highest</h3><div class="seg" role="group" aria-label="Where the highest cells are">${[['middle', 'Middle'], ['edge', 'Edge'], ['side', 'Right'], ['chance', 'By chance']].map(([v, t]) => `<button data-high="${v}">${t}</button>`).join('')}</div></div><button class="b" id="again">Other heights</button>`],
  ['cells', 'Cells', `${row('count', 'How many')}${row('gap', 'Bar width')}<button class="b" id="shuffle">New pattern</button><p class="hint">Your design in 2D stays as it is. Outline, size and colours come from there.</p><a class="b to2d" href="../">Change the design in 2D</a>`],
  ['view', 'View', `${check('plain', 'Plain grey, shows only the form')}<p class="hint">Zoom with the mouse wheel or two fingers. The buttons on the picture choose whether dragging turns or moves the shape. Reset brings it back.</p><div id="corebox" hidden><h3>Calculated by</h3><div class="seg" role="group" aria-label="Calculated by"><button data-core="native">Native Rust</button><button data-core="wasm">WebAssembly</button></div><button class="b" id="compare">Compare both</button><p class="hint" id="corenote"></p></div>`]
];
$('panel').innerHTML = SECTIONS.map(([id, t, b], i) => `<section class="sec ${i % 2 ? 'odd' : 'even'}"><div class="hdw"><h2><button class="hd" data-open="${id}" aria-expanded="true" aria-controls="bd-${id}">${t}<span class="sum" id="sum-${id}"></span></button></h2></div><div class="bd" id="bd-${id}">${b}</div></section>`).join('');

// ---- the design and its height ----
const flat = read('design'), kept = parse(read('three')) || {};
let d = valid(kept.from === hash(flat) && kept.design || parse(flat)) || valid({}), o = { ...FIRST, ...(kept.opt || {}) }, core = 'wasm', hand = 'turn';
if (!LOOK[o.look]) o = { ...FIRST };
function hash(t) { let h = 7; for (const c of t || '') h = h * 31 + c.charCodeAt(0) | 0; return h; }
const from = hash(flat), amount = () => o.amounts[o.look] ?? LOOK[o.look][3], opt = () => ({ look: o.look, floor: o.floor, amount: amount(), lift: o.lift, highest: o.highest, seed: o.seed });
const value = { amount, floor: () => o.floor, lift: () => o.lift, count: () => d.count, gap: () => Math.max(0.6, d.gap ?? 3) };
const mm = (v) => String(+(+v).toFixed(1));
const sync = () => {
  for (const k in value) { const v = value[k](); $(k).max = Math.max(RANGE[k][3], v); $(k).value = v; if (document.activeElement !== $(k + '-n')) $(k + '-n').value = k === 'count' ? v : mm(v); $(k + '-n').classList.remove('bad'); }
  $('amount-t').textContent = LOOK[o.look][2]; $('lookhint').textContent = LOOK[o.look][4]; $('highbox').classList.toggle('off', o.look !== 'skyline'); $('again').disabled = !['skyline', 'facets'].includes(o.look);
  $('liftbox').classList.toggle('off', o.look === 'raised'); $('liftbox').inert = o.look === 'raised';
  $('highbox').inert = o.look !== 'skyline'; for (const [k, v] of [['look', o.look], ['high', o.highest], ['core', core], ['hand', hand]]) all(`[data-${k}]`).forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] === v));
  $('check-plain').checked = o.plain; $('sum-height').textContent = `${LOOK[o.look][0]}, ${mm(amount())} mm`; $('sum-cells').textContent = `${d.count}, bars ${mm(value.gap())} mm`; $('sum-view').textContent = o.plain ? 'grey' : 'colours';
};

// ---- the worker: one job at a time, and while it works only the newest wish waits ----
const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }), waiting = new Map(); let no = 0;
const ask = (job, more = {}) => new Promise((ok, fail) => { waiting.set(++no, [ok, fail]); worker.postMessage({ no, job, core, ...more }); });
worker.onmessage = ({ data }) => { const w = waiting.get(data.no); waiting.delete(data.no); if (data.error) w[1](new Error(data.error)); else w[0](data); };
worker.onerror = () => { for (const w of waiting.values()) w[1](new Error('The calculation stopped. Reload the page')); waiting.clear(); };
let view = null; try { view = makeViewer($('view')); } catch (e) { console.error(e); say('This browser cannot show 3D. Saving an STL still works', 1e9); }
const dark = () => document.documentElement.dataset.theme === 'dark';
let busy = false, wish = null, spinT, saveT;
const spin = (on) => { clearTimeout(spinT); if (on) spinT = setTimeout(() => { $('busy').hidden = false; }, 200); else $('busy').hidden = true; };
const make = async (patch, design) => {
  wish = { patch: { ...(wish?.patch || {}), ...patch }, design: design || wish?.design }; sync(); if (busy) return; busy = true; spin(true);
  while (wish) {
    const w = wish; wish = null; const t = performance.now();
    try {
      const m = await ask('shape', { opt: opt(), dark: dark(), design: w.design, patch: Object.keys(w.patch).length ? w.patch : null });
      d = { ...m.design, ...(wish?.patch || {}) }; const s = view ? view.show(m) : null, n = m.idx.length / 3;
      $('info').textContent = `${s ? s.map((v) => mm(v)).join(' × ') + ' mm, ' : ''}${n.toLocaleString('en')} triangles`; const here = performance.now() - t - m.ms.core; $('times').textContent = m.way ? `Native: ${m.way.rust.toFixed(0)} ms in Rust, ${m.way.way.toFixed(0)} ms for sending ${(m.way.bytes / 1e6).toFixed(1)} MB, ${here.toFixed(0)} ms on this device` : `WebAssembly: ${m.ms.core.toFixed(0)} ms in Rust, ${here.toFixed(0)} ms for the rest`; $('stl').disabled = false; window.lastMs = { ...m.ms, all: performance.now() - t, triangles: n };
    } catch (e) { console.error(e); if (view) $('info').textContent = ''; $('stl').disabled = true; say(e.message, 8000); }
  }
  busy = false; spin(false); sync(); clearTimeout(saveT); saveT = setTimeout(keep, 300);
};
const keep = () => write('three', { from, design: d, opt: o }), set = (patch) => { o = { ...o, ...patch }; make({}); };
const put = (k, v) => { if (k === 'amount') set({ amounts: { ...o.amounts, [o.look]: v } }); else if (k === 'floor' || k === 'lift') set({ [k]: v }); else { d = { ...d, [k]: v }; make({ [k]: v }); } };

// ---- controls ----
$('panel').addEventListener('input', (e) => {
  const t = e.target; if (t.dataset.k) put(t.dataset.k, +t.value);
  else if (t.dataset.n) { const k = t.dataset.n, v = parseFloat(t.value.replace(',', '.')), [lo, hi] = RANGE[k], fine = v >= (k === 'gap' ? 0.6 : lo) && v <= hi; if (fine) put(k, k === 'count' ? Math.round(v) : v); t.classList.toggle('bad', !fine); }
  else if (t.dataset.check === 'plain') { o = { ...o, plain: t.checked }; view?.plain(o.plain); sync(); keep(); }
});
$('panel').addEventListener('focusout', (e) => { if (e.target.dataset.n) sync(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.look) set({ look: x.look }); else if (x.high) set({ highest: x.high }); else if (x.view) view?.look(x.view); else if (x.hand) { hand = x.hand; view?.hand(hand); sync(); } else if (x.zoom) view?.zoom(+x.zoom);
  else if (x.core) { core = x.core; make({}); }
  else if (x.open) { const on = OPEN.has(x.open); OPEN[on ? 'delete' : 'add'](x.open); b.setAttribute('aria-expanded', !on); $('bd-' + x.open).hidden = on; }
  else if (b.id === 'again') set({ seed: o.seed % 9999 + 1 });
  else if (b.id === 'shuffle') make({ seed: (d.seed || 1) % 9999 + 1 });
  else if (b.id === 'look') { theme.set(theme.next()); drawTheme(); } else if (b.id === 'stl') stl(); else if (b.id === 'compare') compare();
});
const stl = async () => {
  $('stl').disabled = true; spin(true);
  try {
    const f = await ask('stl', { opt: opt() }), a = document.createElement('a'), size = f.file.length, url = URL.createObjectURL(new Blob([f.file], { type: 'model/stl' }));
    a.href = url; a.download = `voronoi-${o.look}-${mm(d.w)}x${mm(d.h)}mm.stl`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    say(`Saved, ${size > 1e6 ? (size / 1e6).toFixed(1) + ' MB' : Math.ceil(size / 1e3) + ' kB'}. ${f.open ? `The shape is not fully closed, ${f.open} edges are open. Your slicer may have to repair it.` : 'The shape is closed. An STL has no unit, choose mm. It has no colours either.'}`, 9000);
  } catch (e) { console.error(e); say(e.message); }
  $('stl').disabled = false; spin(false);
};

// ---- light and dark ----
const theme = globalThis.voronoiTheme, NAME = { light: 'Light', dark: 'Dark', system: 'As your system' };
const ICON = { light: '<circle cx="9" cy="9" r="3.4" fill="currentColor"/><path d="M9 1V3M9 15V17M1 9H3M15 9H17M3.3 3.3L4.8 4.8M13.2 13.2L14.7 14.7M3.3 14.7L4.8 13.2M13.2 4.8L14.7 3.3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>', dark: '<path d="M15.5 11.2A7 7 0 0 1 6.8 2.5A7 7 0 1 0 15.5 11.2Z" fill="currentColor"/>', system: '<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 2A7 7 0 0 1 9 16Z" fill="currentColor"/>' };
const drawTheme = () => {
  const t = theme.get(); $('look').innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">${ICON[t]}</svg>`; $('look').title = `Colours of the page: ${NAME[t]}`; $('look').setAttribute('aria-label', $('look').title); view?.dark(dark());
  if (!busy && window.lastMs) ask('paint', { dark: dark() }).then((m) => { if (m.col) view?.colours(m.col); }).catch(console.error);
};
addEventListener('themepick', drawTheme);

// ---- the native core, only when the page comes from the local server of ../core ----
const compare = async () => { $('compare').disabled = true; try { const c = await ask('compare', { opt: opt() }); $('corenote').textContent = c.far === Infinity ? `Different shapes: ${c.triangles[0]} and ${c.triangles[1]} triangles` : `Largest difference ${c.far === 0 ? 'none' : c.far.toExponential(1) + ' mm'}. Native ${c.native.toFixed(0)} ms with the way to the server, WebAssembly ${c.wasm.toFixed(0)} ms.`; } catch (e) { say(e.message); } $('compare').disabled = false; };
if (!/\.(github\.io|web\.app|firebaseapp\.com)$/.test(location.hostname)) try { const r = await fetch('/core'); if (r.ok && await r.text() === 'native') { core = 'native'; $('corebox').hidden = $('times').hidden = false; } } catch { /* another server: WebAssembly */ }

const seen = new ResizeObserver(() => view?.size()); seen.observe($('stage'));
view?.plain(o.plain); drawTheme(); view?.size(); make({}, d); addEventListener('pagehide', keep); window.viewer = view;
