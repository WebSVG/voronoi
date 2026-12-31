// The 3D page. It shows the same design as the 2D editor and adds relief and form to it, see `solid` in ../app/design.js.
// A design is made of parts that can each be swapped alone: shape, pattern, relief, form and colours. None is a special case.
import { makeViewer } from './viewer.js';
import { LIM, LIM3, FLAT, AMOUNT, solidOf, check as valid, work, colour, shaped, bring, wear, frameColour, climbing, inks, withInks, keepSteps, lastSteps } from '../app/design.js';
import { skinOf, toPath } from '../engine/index.js';
import { makeTour } from '../app/tour.js';
import { makeLibrary, section as choices, teaser, chosen, read as readRef } from '../app/library.js';
import { ico } from '../app/icons.js';
import { READY, GROUPS, design as readyDesign } from './ready.js';

const $ = (id) => document.getElementById(id), all = (q) => document.querySelectorAll(q);
const read = (k) => { try { return localStorage.getItem('voronoi:' + k); } catch { return null; } }, write = (k, v) => { try { localStorage.setItem('voronoi:' + k, JSON.stringify(v)); } catch { /* private window or full: work goes on */ } };
const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
let noteT; const say = (t, ms = 5000) => { $('note').textContent = t; $('note').hidden = !t; clearTimeout(noteT); if (t) noteT = setTimeout(() => { $('note').hidden = true; }, ms); };

// ---- relief and form: name, picture, what it says ----
const LOOK = {
  raised: ['Raised', 'M2 26H42V8H36V20H25V8H19V20H8V8H2Z', 'Bar height', 'The bars stand on a floor. With floor 0, the cells are open.', 40],
  skyline: ['Blocks', 'M2 26H42V22H40V10H31V22H29V10H18V22H16V10H5V22H2Z', 'Block height', 'Every cell is a block. Let them climb below, and you get a skyline.', 40],
  pebbles: ['Pebbles', 'M2 26H42V22Q41 10 32 10Q24 10 23 22H21Q20 8 12 8Q4 8 3 22H2Z', 'Swell', 'Every cell swells into a smooth stone.', 40],
  facets: ['Facets', 'M2 26H42V22H40V8L29 17V22H27V16L16 9V22H14V9L4 18V22H2Z', 'Tilt', 'Every cell is a flat roof that leans to one side.', 40],
  hollows: ['Hollows', 'M2 26H42V8H40Q38 20 32 20Q25 20 23 8H21Q19 20 12 20Q5 20 4 8H2Z', 'Depth', 'Every cell is a smooth dip in a thick plate.', 30]
};
const HIGH = {
  level: ['Level', 'M2 26H42V14H2Z'], middle: ['Middle', 'M2 26H42V23Q30 22 26 9Q22 3 18 9Q14 22 2 23Z'], edge: ['Edge', 'M2 26H42V6Q34 7 30 18Q22 27 14 18Q10 7 2 6Z'], inside: ['Cushion', 'M2 26H42V22Q40 8 28 7H16Q4 8 2 22Z'],
  side: ['Right', 'M2 26H42V5L2 23Z'], around: ['Around', 'M22 15V3A12 12 0 1 1 13 7L22 15Z'], hills: ['Hills', 'M2 26H42V18Q36 5 29 14Q25 21 21 17Q15 2 8 13Q5 18 2 17Z'], chance: ['By chance', 'M2 26H42V12H35V20H28V5H21V15H14V9H8V21H2Z']
};
const FORM = {
  flat: ['Flat', 'M2 13H42V18H2Z', 'A straight plate.'], bowl: ['Bowl', 'M2 6Q8 24 22 24Q36 24 42 6L38 5Q33 19 22 19Q11 19 6 5Z', 'The rim goes up around a flat foot. Oval shapes make oval bowls.'], dome: ['Dome', 'M2 24Q8 6 22 6Q36 6 42 24L38 25Q33 11 22 11Q11 11 6 25Z', 'The middle goes up, like a shield or a mask.'],
  arch: ['Arch', 'M2 26V22Q6 4 22 4Q38 4 42 22V26H37V22Q34 9 22 9Q10 9 7 22V26Z', 'A tunnel: two sides stay down.'], fold: ['Fold', 'M2 5L22 20L42 5V11L22 26L2 11Z', 'Two sides go up from a line in the middle, like wings.'], wave: ['Wave', 'M2 12Q8 2 15 11T29 12Q36 4 42 11V17Q36 10 29 18T15 17Q8 8 2 18Z', 'Up and down twice.']
};
const TILT = [['chance', 'By chance'], ['out', 'Outwards'], ['in', 'Inwards'], ['right', 'Right']];
// step and the far end of each slider; the real limits are LIM and LIM3
const RANGE = { amount: [0.5, 40], floor: [0.1, 10], lift: [0.5, 20], edge: [0.5, 40], climb: [0.5, 60], mixed: [1, 100], bent: [1, 100], count: [1, 300], gap: [0.1, 15] };
const limit = (k) => k === 'gap' ? [0.6, LIM.gap[1]] : k === 'count' ? LIM.count : k === 'mixed' ? [0, 100] : LIM3[k];
const row = (k, name) => `<div class="r" id="row-${k}"><label for="${k}" id="${k}-t">${name}</label><input id="${k}" type="range" data-k="${k}" min="${limit(k)[0]}" max="${RANGE[k][1]}" step="${RANGE[k][0]}"><input class="n" id="${k}-n" data-n="${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, exact value"></div>`;
const box = (k, name) => `<label class="c"><input type="checkbox" data-check="${k}" id="check-${k}">${name}</label>`;
const tiles = (what, l, label, n) => `<div class="looks n${n}" role="group" aria-label="${label}">${Object.entries(l).map(([k, [t, p]]) => `<button class="t" data-${what}="${k}"><svg viewBox="0 0 44 30" aria-hidden="true"><path d="${p}" fill="currentColor"/></svg>${t}</button>`).join('')}</div>`;
const seg = (what, l, label) => `<div class="seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button data-${what}="${v}">${t}</button>`).join('')}</div>`;
const RAMPS = [...new Map(READY.filter((x) => x.solid.ramp).map((x) => [x.solid.ramp.join(), x])).values()];
const SECTIONS = [
  ['choose', 'Choose by picture', choices],
  ['relief', 'Relief', `${tiles('look', LOOK, 'Relief of each cell', 5)}<p class="hint" id="lookhint"></p>${row('amount', 'Height')}<div id="tiltbox"><h3>The roofs look</h3>${seg('tilt', TILT, 'Where the roofs look')}</div>
    <h3>Highest</h3>${tiles('high', HIGH, 'Where the piece is highest', 4)}<div id="climbbox">${row('climb', 'Climb')}${row('mixed', 'By chance, %')}<button class="b" id="again">Other heights</button></div>
    <h3>Plate</h3>${row('floor', 'Floor')}<p class="hint" id="floorhint">This form or the rim needs a floor, so 1 mm is used.</p>${row('edge', 'Raised rim')}<div id="liftbox">${row('lift', 'Lift all cells')}</div>`],
  ['form', 'Form', `${tiles('form', FORM, 'Form of the whole piece', 3)}<p class="hint" id="formhint"></p><div id="bentbox">${row('bent', 'How far')}<div id="acrossbox">${seg('across', [['no', 'Left to right'], ['yes', 'Bottom to top']], 'Which way')}</div></div>`],
  ['cells', 'Cells', `${row('count', 'How many')}${row('gap', 'Bar width')}<button class="b" id="shuffle">New pattern</button>`],
  ['colours', 'Colours', `<div id="tonebox">${seg('tone', [['own', 'Of the drawing'], ['climb', 'From low to high']], 'Colours of the cells')}</div><p class="hint" id="tonehint"></p><div id="inkbox"><h3>Cells</h3><div class="f"><span id="swatches"></span><button class="b" id="more" title="One more colour" aria-label="One more colour">+</button><button class="b" id="less" title="One colour less" aria-label="One colour less">−</button></div>
    <div id="ramps">${RAMPS.map((x, i) => `<button data-ramp="${i}" title="Colours of ${x.t}" aria-label="Colours of ${x.t}" style="background:linear-gradient(90deg,${x.solid.ramp.join()})"></button>`).join('')}</div></div><h3>Bars and plate</h3><input type="color" id="frame" aria-label="Colour of the bars and the plate">`],
  ['view', 'View', `${box('stand', 'Stand it upright')}<p class="hint">Only to look at. The file stays flat, as it is printed best.</p>${box('plain', 'Plain grey, shows only the form')}<p class="hint">Zoom with the mouse wheel or two fingers. The buttons on the picture choose whether dragging turns or moves the shape.</p>`]
];
const ICON3 = { choose: ['M3 4H14V13H3ZM18 4H29V13H18ZM3 16H14V25H3ZM18 16H29V25H18Z', 0.25], relief: ['M3 25V15H11V25M11 25V5H20V25M20 25V11H29V25M1 25H31', 0.25], form: ['M2 8Q6 24 16 24Q26 24 30 8L26 7Q23 18 16 18Q9 18 6 7Z', 0.25], cells: ['M3 3H14L11 12L3 14ZM18 3H29V11L15 13ZM3 18L12 16L17 25H3ZM16 17L29 15V25H21Z', 0.25], colours: ['M16 3Q26 14 26 18A10 9 0 0 1 6 18Q6 14 16 3Z', 0.25], view: ['M2 14Q16 -2 30 14Q16 30 2 14ZM16 9.5A4.5 4.5 0 1 1 15.9 9.5Z', 0] };
const shade = (i) => i % 2 ? 'odd' : 'even', IDS = SECTIONS.map((s) => s[0]);
$('rail').innerHTML = SECTIONS.map(([id, t], i) => `<button id="rail-${id}" data-j="${id}" data-sec="${id}" class="${shade(i)}" title="${t} (key ${i + 1})">${ico(ICON3[id][0], 25, 22, ICON3[id][1])}${id === 'choose' ? 'Choose' : t}</button>`).join('');
$('links').innerHTML = IDS.map((id, i) => `<path id="link-${id}" class="${shade(i)}" data-sec="${id}"/>`).join('');
$('panel').innerHTML = SECTIONS.map(([id, t, b], i) => `<section class="sec ${shade(i)}" id="sec-${id}" data-sec="${id}"><div class="hdw"><h2><button class="hd" data-open="${id}" aria-expanded="true" aria-controls="bd-${id}">${t}<span class="sum" id="sum-${id}"></span></button></h2></div><div class="bd" id="bd-${id}">${b}</div></section>`).join('');

// ---- the design ----
let d = valid(parse(read('design'))) || valid({}), hand = 'turn', plain = !!parse(read('plain')), s = solidOf(d); try { localStorage.removeItem('voronoi:three'); } catch { /* private window */ }
const amount = () => s.amounts[s.look] ?? AMOUNT[s.look], value = { amount, floor: () => s.floor, lift: () => s.lift, edge: () => s.edge, climb: () => s.climb, mixed: () => Math.round(s.mixed * 100), bent: () => s.bent, count: () => d.count, gap: () => Math.max(0.6, d.gap) };
const mm = (v) => String(+(+v).toFixed(1)), few = (l) => l.filter(Boolean).join(', ');
// A setting that does nothing with the other parts rests: it is grey, keeps its value and comes back with them.
const sync = () => {
  s = solidOf(d);
  for (const k in value) { const v = value[k](); $(k).max = Math.max(RANGE[k][1], v); $(k).value = v; if (document.activeElement !== $(k + '-n')) $(k + '-n').value = ['count', 'mixed'].includes(k) ? v : mm(v); $(k + '-n').classList.remove('bad'); }
  const rest = (id, on) => { $(id).classList.toggle('off', on); $(id).inert = on; }, cells = !['raised', 'hollows'].includes(s.look), level = s.high === 'level';
  $('amount-t').textContent = LOOK[s.look][2]; $('lookhint').textContent = LOOK[s.look][3]; $('formhint').textContent = FORM[s.form][2]; $('tiltbox').hidden = s.look !== 'facets'; $('floorhint').hidden = !(cells && s.floor < 1 && (s.form !== 'flat' || s.edge > 0));
  rest('climbbox', level && !(s.look === 'facets' && s.tilt === 'chance')); rest('row-climb', level); rest('row-mixed', level || s.high === 'chance'); rest('liftbox', !cells); rest('bentbox', s.form === 'flat'); rest('acrossbox', !['arch', 'fold', 'wave'].includes(s.form));
  const holes = s.look === 'raised' && s.floor === 0; rest('tonebox', holes); rest('inkbox', holes); // nothing there that could have a colour
  $('tonehint').textContent = holes ? 'The cells are open, so only the bars have a colour. For colours in the cells, give it a floor under Relief.' : s.tone === 'own' ? 'The colours of the drawing.' : level ? 'The piece is level, so the colours go from the edge to the middle. For another way, choose a place under Highest in Relief. Climb can be 0.' : 'The colours follow the place you chose under Highest. Climb can be 0.';
  const l = inks(d), sw = $('swatches'); if (sw.childElementCount !== l.length) sw.innerHTML = l.map((_, i) => `<input type="color" data-ink="${i}" aria-label="Colour ${i + 1}">`).join(''); [...sw.children].forEach((e, i) => { e.value = l[i]; }); $('more').disabled = l.length > 7; $('less').disabled = l.length < (climbing(d) ? 3 : 2); $('ramps').hidden = s.tone === 'own'; $('frame').value = frameColour(d, dark());
  for (const [k, v] of [['look', s.look], ['high', s.high], ['tilt', s.tilt], ['form', s.form], ['across', s.across ? 'yes' : 'no'], ['tone', s.tone], ['hand', hand]]) all(`[data-${k}]`).forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] === v));
  $('check-plain').checked = plain; $('check-stand').checked = s.stand;
  $('sum-choose').textContent = chosen(d); $('sum-relief').textContent = few([LOOK[s.look][0], !level && s.climb > 0 && `climbs ${mm(s.climb)} mm`]); $('sum-form').textContent = s.form === 'flat' ? 'Flat' : `${FORM[s.form][0]}, ${mm(s.bent)} mm`; $('sum-cells').textContent = `${d.count}, bars ${mm(value.gap())} mm`; $('sum-colours').textContent = s.tone === 'own' ? 'of the drawing' : 'low to high'; $('sum-view').textContent = few([s.stand && 'upright', plain && 'grey']);
  document.querySelector('[data-do=undo]').disabled = !past.length; document.querySelector('[data-do=redo]').disabled = !future.length;
};

// ---- the worker: one job at a time, and while it works only the newest wish waits ----
const hire = () => {
  const worker = new Worker(new URL('worker.js', import.meta.url), { type: 'module' }), waiting = new Map(); let no = 0;
  worker.onmessage = ({ data }) => { const w = waiting.get(data.no); waiting.delete(data.no); if (data.error) w[1](new Error(data.error)); else w[0](data); };
  worker.onerror = () => { for (const w of waiting.values()) w[1](new Error('The calculation stopped. Reload the page')); waiting.clear(); };
  return { waiting, ask: (job, more = {}) => new Promise((ok, fail) => { waiting.set(++no, [ok, fail]); worker.postMessage({ no, job, ...more }); }) };
};
const { ask } = hire();
let view = null; try { view = makeViewer($('view')); } catch (e) { console.error(e); say('This browser cannot show 3D. Saving an STL still works', 1e9); }
const dark = () => document.documentElement.dataset.theme === 'dark';
let busy = false, wish = null, turn = null, spinT, saveT;
const spin = (on) => { clearTimeout(spinT); if (on) spinT = setTimeout(() => { $('busy').hidden = false; }, 200); else $('busy').hidden = true; };
const make = async (patch, design) => {
  wish = design ? { patch, design } : { patch: { ...wish?.patch, ...patch }, design: wish?.design }; sync(); if (busy) return; busy = true; spin(true);
  while (wish) {
    const w = wish; wish = null; const t = performance.now();
    try {
      const m = await ask('shape', { dark: dark(), design: w.design, patch: Object.keys(w.patch).length ? w.patch : null });
      settled = m.design; d = { ...(wish?.design || m.design), ...wish?.patch }; const size = view ? view.show(m) : null, n = m.idx.length / 3; if (turn) { view?.look(turn); turn = null; }
      $('info').textContent = `${size ? size.map((v) => mm(v)).join(' × ') + ' mm, ' : ''}${n.toLocaleString('en')} triangles`; $('stl').disabled = false; window.lastMs = { core: m.ms, all: performance.now() - t, triangles: n };
    } catch (e) { console.error(e); if (view) $('info').textContent = ''; $('stl').disabled = true; say(e.message, 8000); }
  }
  busy = false; spin(false); sync(); clearTimeout(saveT); saveT = setTimeout(keep, 300);
};
const keep = () => write('design', d);
// undo: one step for one pull of a slider
let [past, future] = lastSteps(), settled = null, held = '', heldT = 0; const now = () => settled || d;
const mark = (what) => { const t = Date.now(); if (what !== held || t - heldT > 700) { past.push(now()); if (past.length > 100) past.shift(); future = []; } held = what; heldT = t; };
const step = (way) => { const [a, b] = way === 'undo' ? [past, future] : [future, past]; if (!a.length) return; b.push(now()); held = ''; d = settled = a.pop(); make({}, d); };
const change = (patch, what = Object.keys(patch)[0]) => { mark(what); d = { ...d, ...patch }; make(patch); }, set = (patch, what = Object.keys(patch)[0]) => change({ solid: { ...solidOf(d), ...patch } }, what), whole = (n, from) => { if (!n) return; mark('all' + Date.now()); turn = from; d = n; make({}, n); };
const put = (k, v) => { if (k === 'amount') set({ amounts: { ...s.amounts, [s.look]: v } }, k); else if (k === 'mixed') set({ mixed: v / 100 }); else if (k in FLAT) set({ [k]: v }); else change({ [k]: v }); };
const paintWith = (l, what) => change(withInks(d, l), what);

// ---- controls ----
$('panel').addEventListener('input', (e) => {
  const t = e.target, x = t.dataset; if (x.k) put(x.k, +t.value);
  else if (x.n) { const k = x.n, v = parseFloat(t.value.replace(',', '.')), [lo, hi] = limit(k), fine = v >= lo && v <= hi; if (fine) put(k, k === 'count' ? Math.round(v) : v); t.classList.toggle('bad', !fine); }
  else if (x.ink) paintWith(inks(d).map((c, i) => i === +x.ink ? t.value : c), 'ink' + x.ink);
  else if (t.id === 'frame') change({ frame: t.value });
  else if (x.check === 'stand') { turn = 'start'; set({ stand: t.checked }); }
  else if (x.check === 'plain') { plain = t.checked; view?.plain(plain); write('plain', plain); sync(); }
});
$('panel').addEventListener('focusout', (e) => { if (e.target.dataset.n) sync(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.look) set({ look: x.look }); else if (x.high) set({ high: x.high }); else if (x.tilt) set({ tilt: x.tilt }); else if (x.form) set({ form: x.form }); else if (x.across) set({ across: x.across === 'yes' }); else if (x.tone) set({ tone: x.tone }); else if (x.ramp) set({ ramp: RAMPS[x.ramp].solid.ramp });
  else if (x.choose) library(x.choose); else if (x.view) view?.look(x.view); else if (x.hand) { hand = x.hand; view?.hand(hand); sync(); } else if (x.zoom) view?.zoom(+x.zoom);
  else if (x.open) { open(x.open, closed.has(x.open)); track(); } else if (x.j) jump(x.j); else if (x.mode) { write('controls', x.mode === suits() ? null : x.mode); arrange(); }
  else if (x.do === 'undo' || x.do === 'redo') step(x.do);
  else if (b.id === 'again') set({ seed: s.seed % 9999 + 1 }, 'again');
  else if (b.id === 'more') paintWith([...inks(d), inks(d).at(-1)], 'more'); else if (b.id === 'less') paintWith(inks(d).slice(0, -1), 'less');
  else if (b.id === 'shuffle') change({ seed: d.seed % 9999 + 1 }, 'shuffle');
  else if (b.id === 'look') { theme.set(theme.next()); drawTheme(); } else if (b.id === 'stl') stl();
});
const stl = async () => {
  $('stl').disabled = true; spin(true);
  try {
    const f = await ask('stl'), a = document.createElement('a'), size = f.file.length, url = URL.createObjectURL(new Blob([f.file], { type: 'model/stl' }));
    a.href = url; a.download = `voronoi-${LOOK[s.look][0].toLowerCase()}-${s.form}-${mm(d.w)}x${mm(d.h)}mm.stl`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    say(`Saved, ${size > 1e6 ? (size / 1e6).toFixed(1) + ' MB' : Math.ceil(size / 1e3) + ' kB'}. ${f.open ? `The shape is not fully closed, ${f.open} edges are open. Your slicer may have to repair it.` : 'The shape is closed. An STL has no unit, choose mm. It has no colours either.'}`, 9000);
  } catch (e) { console.error(e); say(e.message); }
  $('stl').disabled = false; spin(false);
};

// ---- sections, shortcuts and the two places of the controls, as in ../app/main.js ----
const closed = new Set(), panel = $('panel'), phone = matchMedia('(max-width:820px) and (max-aspect-ratio:5/4),(max-width:559px)'), low = matchMedia('(max-height:500px)'); let tab = 'choose';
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
  ['#dims', 'One design, two views', 'The dark half shows where you are. 2D and 3D show the same design. What you change here is changed there too, and Undo goes on in both.'],
  ['choose', 'Choose by picture', 'Pattern changes the cells, Shape changes the outline, and relief and form stay. A ready design replaces everything, or gives your own drawing only its relief and form.'],
  ['relief', 'Give it a relief', 'Choose what each cell becomes: bars, blocks, pebbles, facets or hollows. Below, choose where the piece is highest and by how much. Plate has the floor and a raised rim.'],
  ['form', 'Bend the whole piece', 'Every relief can become a bowl, a dome, an arch, a fold or a wave.'],
  ['colours', 'Colour it', 'Keep the colours of the drawing, or let them change from low to high.'],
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


const seen = new ResizeObserver(() => view?.size()); seen.observe($('stage'));
// ---- choosing by picture: every picture is the design of the user with that choice, made in 3D ----
const shot = Object.assign(document.createElement('canvas'), { id: 'shot', ariaHidden: 'true' }); let small = null;
// a few more workers only for these pictures, from the first time somebody opens them. One core stays free for the page. More than three gained little when measured
const MANY = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1)), crew = [], done = new WeakMap();
const shoot = async (design, patch, from, what) => { while (crew.length < MANY) crew.push(hire()); const m = await crew.reduce((a, b) => b.waiting.size < a.waiting.size ? b : a).ask('other', { design, patch, dark: dark(), what }); if (!small) { document.body.append(shot); small = makeViewer(shot); } small.dark(dark()); small.size(); small.show(m); small.look(from || 'start'); return `<img src="${small.picture()}" alt="">`; };
// designs never change in place, so a picture made for one can be shown again
const picture = (design, patch = null, from) => { if (!done.has(design)) done.set(design, new Map()); const l = done.get(design), key = JSON.stringify([patch, from, dark()]); if (!l.has(key)) { const p = shoot(design, patch, from, 'small'); l.set(key, p); p.catch(() => l.delete(key)); } return l.get(key); };
const outlines = new Map(), other = async (ref, title) => { if (!outlines.has(ref)) outlines.set(ref, valid(await readRef(ref))); return shaped(d, outlines.get(ref), title); };
const tried = async (f) => { try { await f(); } catch (e) { console.error(e); say('This could not be loaded. Check your connection.'); } }, pic = (id) => new URL(`ready/${id}.webp`, import.meta.url).href, ready = (id) => READY.find((x) => x.id === id);
const only = async (id) => ({ solid: { ...(await readyDesign(id)).solid, tone: solidOf(d).tone, ramp: solidOf(d).ramp } });
const library = makeLibrary({
  many: MANY,
  now: () => d, simple: (id) => change({ shape: id }, 'shape' + Date.now()), shape: (ref, title) => tried(async () => change(await other(ref, title), 'shape' + Date.now())), pattern: (id, take) => change(wear(d, id, take), 'skin' + Date.now()),
  design: (id, take) => tried(async () => { if (take === 'solid') { turn = ready(id).look; change(await only(id), 'ready' + Date.now()); } else whole(bring(d, await readyDesign(id)), ready(id).look); }),
  drawPattern: (id, take) => picture(d, wear(d, id, take)), drawSimple: (id) => picture(d, { shape: id }), drawShape: async (ref, title) => picture(d, await other(ref, title)),
  ready: { groups: GROUPS, list: READY.map(({ id, t, group, use, how, print }) => ({ id, t, group, use, how: `${how} ${print}` })), pic, draw: async (id) => picture(d, await only(id), ready(id).look), take: [['all', 'Everything', 'A ready design replaces shape, cells, colours, relief and form. Afterwards you can change each of them. Undo brings your design back.'], ['solid', 'Only relief and form', 'Each picture is your own drawing with the relief and form of a ready design.']] }
});
const flatSquare = (id) => { const p = skinOf(id), n = valid({ v: 2, w: 40, h: 40, look: 'both', skin: id, palette: p.col, mix: id, count: Math.min(30, Math.round(p.n / 4)), gap: p.gap * 7.5, rim: 0, round: p.round }), c = colour(n); return `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="${frameColour(n, dark())}"/>${work(n).cells.map((x) => `<path fill="${c(x.i)}" fill-rule="evenodd" d="${x.paths.map((q) => toPath(q)).join('')}"/>`).join('')}</svg>`; };

arrange(); view?.plain(plain); drawTheme(); view?.size(); make({}, d); addEventListener('pagehide', () => { keep(); keepSteps(past, future); }); addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); window.viewer = view;
teaser($, flatSquare, READY.map((x) => `<img src="${pic(x.id)}" alt="">`));
window.readyPicture = async (id, patch = {}, solid = {}, from) => { const n = await readyDesign(id); return (await shoot(n, { ...patch, solid: { ...n.solid, ...solid } }, from || ready(id).look, 'shape')).match(/src="([^"]+)/)[1]; }; // for the scripts that take pictures
