// The 3D page. The design comes from the 2D editor, which keeps it in this browser. Here a copy of it gets a height.
import { makeViewer } from './viewer.js';
import { LIM, check as valid } from '../app/design.js';
import { makeTour } from '../app/tour.js';
import { ico } from '../app/icons.js';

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
const FIRST = { look: 'raised', floor: 2, lift: 0, highest: 'middle', seed: 1, amounts: {}, plain: false };
const RANGE = { amount: [0.5, 100, 0.5, 40], floor: [0, 50, 0.1, 10], lift: [0, 100, 0.5, 20], count: [...LIM.count, 1, 300], gap: [...LIM.gap, 0.1, 15] };
const row = (k, name) => `<div class="r"><label for="${k}" id="${k}-t">${name}</label><input id="${k}" type="range" data-k="${k}" min="${k === 'gap' ? 0.6 : RANGE[k][0]}" max="${RANGE[k][3]}" step="${RANGE[k][2]}"><input class="n" id="${k}-n" data-n="${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, exact value"></div>`;
const check = (k, name) => `<label class="c"><input type="checkbox" data-check="${k}" id="check-${k}">${name}</label>`;
const SECTIONS = [
  ['height', 'Height', `<div class="looks" role="group" aria-label="Look">${Object.entries(LOOK).map(([k, [t, p]]) => `<button class="t" data-look="${k}"><svg viewBox="0 0 44 30" aria-hidden="true"><path d="${p}" fill="currentColor"/></svg>${t}</button>`).join('')}</div><p class="hint" id="lookhint"></p>${row('amount', 'Height')}${row('floor', 'Floor')}<div id="liftbox">${row('lift', 'Lift all cells')}</div><div id="highbox"><h3>Highest</h3><div class="seg" role="group" aria-label="Where the highest cells are">${[['middle', 'Middle'], ['edge', 'Edge'], ['side', 'Right'], ['chance', 'By chance']].map(([v, t]) => `<button data-high="${v}">${t}</button>`).join('')}</div></div><button class="b" id="again">Other heights</button>`],
  ['cells', 'Cells', `${row('count', 'How many')}${row('gap', 'Bar width')}<button class="b" id="shuffle">New pattern</button><p class="hint">Your design in 2D stays as it is. Outline, size and colours come from there.</p><a class="b to2d" href="../">Change the design in 2D</a>`],
  ['view', 'View', `${check('plain', 'Plain grey, shows only the form')}<p class="hint">Zoom with the mouse wheel or two fingers. The buttons on the picture choose whether dragging turns or moves the shape. Reset brings it back.</p><div id="corebox" hidden><h3>Calculated by</h3><div class="seg" role="group" aria-label="Calculated by"><button data-core="native">Native Rust</button><button data-core="wasm">WebAssembly</button></div><button class="b" id="compare">Compare both</button><p class="hint" id="corenote"></p></div>`]
];
const ICON3 = { height: ['M3 25V15H11V25M11 25V5H20V25M20 25V11H29V25M1 25H31', 0.25], cells: ['M3 3H14L11 12L3 14ZM18 3H29V11L15 13ZM3 18L12 16L17 25H3ZM16 17L29 15V25H21Z', 0.25], view: ['M2 14Q16 -2 30 14Q16 30 2 14ZM16 9.5A4.5 4.5 0 1 1 15.9 9.5Z', 0] };
const shade = (i) => i % 2 ? 'odd' : 'even', IDS = SECTIONS.map((s) => s[0]);
$('rail').innerHTML = SECTIONS.map(([id, t], i) => `<button id="rail-${id}" data-j="${id}" data-sec="${id}" class="${shade(i)}" title="${t} (key ${i + 1})">${ico(ICON3[id][0], 25, 22, ICON3[id][1])}${t}</button>`).join('');
$('links').innerHTML = IDS.map((id, i) => `<path id="link-${id}" class="${shade(i)}" data-sec="${id}"/>`).join('');
$('panel').innerHTML = SECTIONS.map(([id, t, b], i) => `<section class="sec ${shade(i)}" id="sec-${id}" data-sec="${id}"><div class="hdw"><h2><button class="hd" data-open="${id}" aria-expanded="true" aria-controls="bd-${id}">${t}<span class="sum" id="sum-${id}"></span></button></h2></div><div class="bd" id="bd-${id}">${b}</div></section>`).join('');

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
  document.querySelector('[data-do=undo]').disabled = !past.length; document.querySelector('[data-do=redo]').disabled = !future.length;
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
      settled = m.design; d = { ...m.design, ...(wish?.patch || {}) }; const s = view ? view.show(m) : null, n = m.idx.length / 3;
      $('info').textContent = `${s ? s.map((v) => mm(v)).join(' × ') + ' mm, ' : ''}${n.toLocaleString('en')} triangles`; const here = performance.now() - t - m.ms.core; $('times').textContent = m.way ? `Native: ${m.way.rust.toFixed(0)} ms in Rust, ${m.way.way.toFixed(0)} ms for sending ${(m.way.bytes / 1e6).toFixed(1)} MB, ${here.toFixed(0)} ms on this device` : `WebAssembly: ${m.ms.core.toFixed(0)} ms in Rust, ${here.toFixed(0)} ms for the rest`; $('stl').disabled = false; window.lastMs = { ...m.ms, all: performance.now() - t, triangles: n };
    } catch (e) { console.error(e); if (view) $('info').textContent = ''; $('stl').disabled = true; say(e.message, 8000); }
  }
  busy = false; spin(false); sync(); clearTimeout(saveT); saveT = setTimeout(keep, 300);
};
const keep = () => write('three', { from, design: d, opt: o }), set = (patch, what = Object.keys(patch)[0]) => { mark(what); o = { ...o, ...patch }; make({}); };
// undo: one step for one pull of a slider
let past = [], future = [], settled = null, held = '', heldT = 0; const now = () => ({ d: settled || d, o });
const mark = (what) => { const t = Date.now(); if (what !== held || t - heldT > 700) { past.push(now()); if (past.length > 100) past.shift(); future = []; } held = what; heldT = t; };
const step = (way) => { const [a, b] = way === 'undo' ? [past, future] : [future, past]; if (!a.length) return; b.push(now()); const s = a.pop(); held = ''; o = s.o; d = settled = s.d; view?.plain(o.plain); make({}, s.d); };
const put = (k, v) => { if (k === 'amount') set({ amounts: { ...o.amounts, [o.look]: v } }); else if (k === 'floor' || k === 'lift') set({ [k]: v }); else { mark(k); d = { ...d, [k]: v }; make({ [k]: v }); } };

// ---- controls ----
$('panel').addEventListener('input', (e) => {
  const t = e.target; if (t.dataset.k) put(t.dataset.k, +t.value);
  else if (t.dataset.n) { const k = t.dataset.n, v = parseFloat(t.value.replace(',', '.')), [lo, hi] = RANGE[k], fine = v >= (k === 'gap' ? 0.6 : lo) && v <= hi; if (fine) put(k, k === 'count' ? Math.round(v) : v); t.classList.toggle('bad', !fine); }
  else if (t.dataset.check === 'plain') { mark('plain'); o = { ...o, plain: t.checked }; view?.plain(o.plain); sync(); keep(); }
});
$('panel').addEventListener('focusout', (e) => { if (e.target.dataset.n) sync(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.look) set({ look: x.look }); else if (x.high) set({ highest: x.high }); else if (x.view) view?.look(x.view); else if (x.hand) { hand = x.hand; view?.hand(hand); sync(); } else if (x.zoom) view?.zoom(+x.zoom);
  else if (x.core) { core = x.core; make({}); }
  else if (x.open) { open(x.open, closed.has(x.open)); track(); } else if (x.j) jump(x.j); else if (x.mode) { write('controls', x.mode === suits() ? null : x.mode); arrange(); }
  else if (x.do === 'undo' || x.do === 'redo') step(x.do);
  else if (b.id === 'again') set({ seed: o.seed % 9999 + 1 }, 'again');
  else if (b.id === 'shuffle') { mark('shuffle'); make({ seed: (d.seed || 1) % 9999 + 1 }); }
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

// ---- sections, shortcuts and the two places of the controls, as in ../app/main.js ----
const closed = new Set(), panel = $('panel'), phone = matchMedia('(max-width:820px) and (max-aspect-ratio:5/4),(max-width:559px)'), low = matchMedia('(max-height:500px)'); let tab = 'height';
const suits = () => innerWidth < innerHeight * 1.25 ? 'under' : 'side', mode = () => { const p = parse(read('controls')); return low.matches ? 'side' : ['side', 'under'].includes(p) ? p : suits(); }, tabs = () => !phone.matches && mode() === 'under';
const arrange = () => {
  const below = tabs(), corner = $('corner'); document.body.dataset.mode = below ? 'under' : 'side'; all('button[data-mode]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.mode === mode()));
  if (below !== !$('stage').contains(corner)) below ? $('look').after(corner) : $('stage').append(corner);
  for (const id of IDS) { const on = below || !closed.has(id); $('bd-' + id).hidden = !on; $('sec-' + id).classList.toggle('on', id === tab); panel.querySelector(`[data-open=${id}]`).setAttribute('aria-expanded', on); }
  track();
};
const open = (id, on) => { if (tabs()) { if (on) { tab = id; arrange(); } return; } closed[on ? 'delete' : 'add'](id); arrange(); };
const jump = (id) => { open(id, true); const e = $('sec-' + id); panel.scrollTo({ top: e.offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); track(); };
const track = () => {
  const a = panel.scrollTop, z = a + panel.clientHeight, top = $('links').getBoundingClientRect().top, w = $('links').clientWidth;
  for (const id of IDS) {
    const e = $('sec-' + id), b = $('rail-' + id); if (tabs()) { b.style.setProperty('--v', id === tab ? 1 : 0); b.classList.toggle('in', id === tab); continue; }
    const y0 = Math.max(a, e.offsetTop) - a, y1 = Math.min(z, e.offsetTop + e.offsetHeight - 3) - a, seen = Math.max(0, y1 - y0) / Math.min(e.offsetHeight, panel.clientHeight), r = b.getBoundingClientRect(), t0 = r.top - top, t1 = r.bottom - top, m = w / 2;
    b.style.setProperty('--v', seen > 0.02 ? 0.25 + 0.75 * seen : 0); b.classList.toggle('in', seen > 0.5);
    $('link-' + id).setAttribute('d', seen > 0.02 && w ? `M0 ${y0}C${m} ${y0} ${m} ${t0} ${w} ${t0}V${t1}C${m} ${t1} ${m} ${y1} 0 ${y1}Z` : '');
  }
};
panel.addEventListener('scroll', track); addEventListener('resize', () => arrange()); const sizes = new ResizeObserver(track); all('.sec').forEach((e) => sizes.observe(e));
document.addEventListener('keydown', (e) => {
  if (e.target instanceof Element && e.target.matches('.n')) { if (e.key === 'Enter') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); step(k === 'y' || e.shiftKey ? 'redo' : 'undo'); } return; }
  if (!e.altKey && IDS[+e.key - 1]) jump(IDS[+e.key - 1]);
});
const guide = makeTour({ $, open: (id, on) => { open(id, on); track(); }, isOpen: (id) => tabs() ? tab === id : !closed.has(id), panel, tabs, steps: [
  ['#to2d', 'Your design from 2D', 'The drawing you made in 2D gets a height here. Go back at any time to change its outline, pattern or colours. The drawing itself never changes from here.'],
  ['height', 'Give it a height', 'Raised lets the bars stand up. Skyline, Pebbles and Facets raise the cells. Floor is the plate below. With floor 0 there is no plate, so the cells are loose or the bars are open.'],
  ['cells', 'Change the cells', 'More or fewer cells, wider bars or a new pattern, only for the 3D shape.'],
  ['#move', 'Look around', 'Drag to turn the shape. Choose Move to push it aside instead. Zoom with the buttons, the mouse wheel or two fingers. Reset brings it back.'],
  ['.modes', 'Move the controls', 'They are at the side or below the shape, the same as in 2D.'],
  ['#save', 'Save your file', 'Save STL gives a closed solid for 3D printing. Choose mm in your slicer, because an STL has no unit and no colours.', null, true]
] });
document.querySelector('[data-do=guide]').addEventListener('click', (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); guide(); });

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
if (!/\.(github\.io|web\.app|firebaseapp\.com)$/.test(location.hostname)) try { const r = await fetch('/core'); if (r.ok && await r.text() === 'native') { if (['localhost', '127.0.0.1'].includes(location.hostname)) core = 'native'; /* over WiFi sending takes far longer than calculating, so there it is a choice */ $('corebox').hidden = $('times').hidden = false; } } catch { /* another server: WebAssembly */ }

const seen = new ResizeObserver(() => view?.size()); seen.observe($('stage'));
arrange(); view?.plain(o.plain); drawTheme(); view?.size(); make({}, d); addEventListener('pagehide', keep); window.viewer = view;
