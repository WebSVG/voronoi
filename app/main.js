import { makeTour } from './tour.js';
import { makeLibrary, teaser, known, titled, read } from './library.js';
import { inside, regionArea, toPath, ringPath, toSvg, SKINS, skinOf, toDxf, readSvg, joinParts, bounds } from '../engine/index.js';
import { UNIT, LIM, edit, check, region, work, colour, toFile, fromFile, toLink, fromLink, fromLibrary, libraryLink, frameColour, wear, placed, WHITE, fitBars, shaped, bring, keepSteps, lastSteps, climbing, barRamp, onlyBars, inks, withInks, sizesOf } from './design.js';
import { nameOf } from './objects.js';
import { SECTIONS, HINTS, nextShape, show } from './sections.js';
import { ico } from './icons.js';

const $ = (id) => document.getElementById(id), all = (q) => document.querySelectorAll(q);
const svg = $('svg'), panel = $('panel'), rail = $('rail'), links = $('links');
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem('voronoi:' + k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('voronoi:' + k, JSON.stringify(v)); } catch { /* private window or full: work goes on */ } } };
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const theme = globalThis.voronoiTheme || { get: () => 'system', next: () => 'system', set: () => {} }; // from theme.js
const THEME = { light: 'Light', dark: 'Dark', system: 'As your system' }, THEME_ICON = {
  light: '<circle cx="9" cy="9" r="3.4" fill="currentColor"/><path d="M9 1V3M9 15V17M1 9H3M15 9H17M3.3 3.3L4.8 4.8M13.2 13.2L14.7 14.7M3.3 14.7L4.8 13.2M13.2 4.8L14.7 3.3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  dark: '<path d="M15.5 11.2A7 7 0 0 1 6.8 2.5A7 7 0 1 0 15.5 11.2Z" fill="currentColor"/>',
  system: '<circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9 2A7 7 0 0 1 9 16Z" fill="currentColor"/>' };

// ---- design, undo and redo ----
let d, tool = 'move', past = [], future = [], lastKey = null, lastAt = 0, parts = null, frame = 0, saveT, noteT;
const change = (key, patch) => {
  const now = Date.now();
  if (key !== lastKey || now - lastAt > 700) { past.push(d); if (past.length > 100) past.shift(); }
  lastKey = key; lastAt = now; future = []; spot = null; const was = d; d = edit(d, patch); left(was); later();
};
const load = (next, text) => { if (!next) { say(text || 'This file could not be read.'); return false; } past.push(d); future = []; lastKey = null; spot = null; parts = null; const was = d; d = next; left(was); zoom = null; later(); return true; };
// only a flat piece has an outline, so choosing one ends the wrapping
const left = (was) => { if (was?.flat && !d.flat) say(`This is a flat piece again, no longer wrapped around the ${nameOf(was.solid.object)}. Undo brings the ${nameOf(was.solid.object)} back.`); };
const step = (from, to) => { if (!from.length) return; $('note').hidden = true; to.push(d); d = from.pop(); lastKey = null; spot = null; later(); };
const later = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); clearTimeout(saveT); saveT = setTimeout(() => store.set('design', d), 400); };
const say = (t) => { $('note').textContent = t; $('note').hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { $('note').hidden = true; }, 6000); };

// ---- drawing ----
let V = { x: 0, y: 0, u: 1 }, zoom = null, drag = null, spot = null; // spot: what a click would change: a place with Add, otherwise the number of a cell
const dark = () => document.documentElement.dataset.theme === 'dark', frameNow = (n) => frameColour(n, dark());
// only what will be in the file; everything else stays empty, so the background shows
let ramps = 0;
const paint = (n, stroke) => {
  const ramp = n.look === 'frame' || n.look === 'both' ? barRamp(n) : null, id = ramp && `ramp${ramps = (ramps + 1) % 1000}`, bars = ramp ? `url(#${id})` : frameNow(n);
  return (ramp ? `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${n.h}">${ramp.map(([t, c]) => `<stop offset="${t}" stop-color="${c}"/>`).join('')}</linearGradient>` : '') + painted(n, stroke, bars);
};
const painted = (n, stroke, bars) => {
  const out = work(n), edge = out.region.map((r) => ringPath(r)).join(''), cell = (c) => c.paths.map((p) => toPath(p)).join('');
  if (n.look === 'lines') return `<path d="${edge}" fill-rule="evenodd" fill="${WHITE}"/><path d="${edge}${out.lines.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join('')}" fill="none" stroke="#17242B" stroke-width="${stroke}"/>`;
  if (n.look === 'frame') return `<path fill="${bars}" fill-rule="evenodd" d="${edge}${out.cells.map(cell).join('')}"/>`;
  const c = colour(n), line = n.look === 'pieces' ? ` style="stroke:var(--sheet-line)" stroke-width="${stroke / 3}"` : ''; // a thin edge, so that pale pieces can be seen
  return `${n.look === 'both' ? `<path fill="${bars}" fill-rule="evenodd" d="${edge}"/>` : ''}${out.cells.map((p) => `<path fill="${c(p.i)}"${line} fill-rule="evenodd" d="${cell(p)}"/>`).join('')}`;
};
const borders = (n) => work({ ...n, look: 'lines' }).lines.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join('');
const sheetHigh = () => d.flat ? $('sheet').offsetHeight : 0;
const view = () => {
  const b = svg.getBoundingClientRect(), bw = Math.max(120, b.width), bh = Math.max(100, b.height), [l, r, t, m] = bw < 480 || bh < 420 ? [28, 22, 28 + sheetHigh(), 36] : [46, 46, 46 + sheetHigh(), 46]; // room for the sizes, the handles and the links below
  const u = Math.max(d.w / Math.max(60, bw - l - r), d.h / Math.max(50, bh - t - m));
  if (drag && drag.g) return { ...drag.V, bw, bh, fit: u };
  return zoom ? { ...zoom, bw, bh, fit: u } : { u, x: -((bw + l - r) * u - d.w) / 2, y: -((bh + t - m) * u - d.h) / 2, bw, bh, fit: u };
};
const CURSOR = { x: 'ew-resize', y: 'ns-resize' };
const HANDLES = [['x', 1, 0, 0, 'Drag to change the width'], ['y', 0, 1, 90, 'Drag to change the height']];
// the shape of one cell, also where it is too small to be made or only lines are drawn
const shapeOf = (n, i) => { const c = work(n).cells.find((x) => x.i === i) || work({ ...n, look: 'pieces', gap: 0, rim: 0, round: 0, tool: 0 }).cells.find((x) => x.i === i); return c ? c.paths.map((p) => toPath(p)).join('') : ''; };
const nearest = (p) => { let i = 0, m = Infinity; d.pts.forEach((q, j) => { const a = Math.abs(q[0] * d.w - p[0]), l = Math.hypot(d.flat ? Math.min(a, d.w - a) : a, q[1] * d.h - p[1]); if (l < m) { m = l; i = j; } }); return i; };
// the design as it would be after a click with Add, and the shape of the new cell
const preview = () => {
  if (tool !== 'add' || !spot || (drag && !drag.tap) || d.pts.length >= LIM.count[1] || !inside(spot, region(d))) return null;
  const n = { ...d, pts: [...d.pts, [spot[0] / d.w, spot[1] / d.h]] };
  return { n, i: d.pts.length };
};
// a cell centre in pixels: smaller on a small screen and where the cells are small
const dotSize = (n, k) => Math.min(small() ? 5.5 : 8, Math.max(3, 0.16 * Math.sqrt(regionArea(region(n)) / n.pts.length) / k));
const draw = () => {
  $('sheet').hidden = !d.flat; if (d.flat) { const t = `<b>Your ${nameOf(d.solid.object)}, laid flat.</b> The dashed sides are joined. What you change here changes in 3D too.`; if ($('sheet').innerHTML !== t) $('sheet').innerHTML = t; }
  V = view(); const k = V.u, next = preview(), n = next ? next.n : d, mark = next ? next.i : drag && !drag.tap ? drag.i : tool !== 'add' && spot !== null ? spot : undefined, size = dotSize(n, V.u), dot = (n.skin ? n.pts.filter((p) => inside([p[0] * d.w, p[1] * d.h], region(n))) : n.pts).map((p) => `M${p[0] * d.w} ${p[1] * d.h}h0`).join('');
  svg.setAttribute('viewBox', [V.x, V.y, V.bw * k, V.bh * k].join(' '));
  svg.innerHTML = `${d.fx ? `<filter id="fx" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="turbulence" baseFrequency="${d.turb / 1000}" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${d.disp}" xChannelSelector="R" yChannelSelector="G"/></filter>` : ''}
  <g${d.fx ? ' filter="url(#fx)"' : ''}>${paint(n, 1.4 * k)}</g>
  ${mark !== undefined ? `<path id="next" class="${tool}" d="${shapeOf(n, mark)}" fill-rule="evenodd"/>` : ''}
  ${d.borders && d.look !== 'lines' ? `<path d="${borders(n)}" fill="none" style="stroke:var(--halo)" stroke-width="${3.4 * k}"/><path d="${borders(n)}" fill="none" style="stroke:var(--go)" stroke-width="${1.4 * k}"/>` : ''}
  ${d.centres || tool !== 'move' ? `<path d="${dot}" style="stroke:var(--ring)" stroke-width="${size * k}" stroke-linecap="round"/><path d="${dot}" style="stroke:var(--dot)" stroke-width="${size / 2 * k}" stroke-linecap="round"/>` : ''}
  ${d.flat ? `<path d="M0 0V${d.h}M${d.w} 0V${d.h}" fill="none" style="stroke:var(--halo)" stroke-width="${4 * k}"/><path d="M0 0V${d.h}M${d.w} 0V${d.h}" fill="none" style="stroke:var(--go)" stroke-width="${2 * k}" stroke-dasharray="${7 * k} ${5 * k}"/>` : ''}
  <g style="fill:var(--size)" font-size="${13 * k}" text-anchor="middle"><text x="${d.w / 2}" y="${-12 * k}">${show(d.w, d.unit)} ${d.unit}</text><text transform="translate(${-12 * k} ${d.h / 2}) rotate(-90)">${show(d.h, d.unit)} ${d.unit}</text></g>
  ${HANDLES.map(([g, x, y, turn, tip]) => `<g data-g="${g}" transform="translate(${x ? d.w + 11 * k : d.w / 2} ${y ? d.h + 11 * k : d.h / 2}) scale(${k}) rotate(${turn})" style="cursor:${CURSOR[g]}"><title>${tip}</title><rect x="-9" y="-26" width="30" height="52" fill="transparent"/><rect class="knob" x="-2.5" y="-15" width="5" height="30" rx="2.5"/></g>`).join('')}`;
  sync();
};

// ---- panel ----
const LEN = new Set(['w', 'h', 'gap', 'rim', 'tool', 'disp']), shade = SECTIONS.map((x, i) => i % 2 ? 'odd' : 'even'); // two shades take turns, shared by a section and its shortcut
const closed = new Set(store.get('closed') || ['rare']);
panel.innerHTML = SECTIONS.map((x, i) => `<section class="sec ${shade[i]}" id="sec-${x.id}" data-sec="${x.id}"><div class="hdw"><h2><button class="hd" data-t="${x.id}" id="hd-${x.id}" aria-expanded="${!closed.has(x.id)}" aria-controls="bd-${x.id}">${x.t}<span class="sum" id="sum-${x.id}"></span></button></h2></div><div class="bd" id="bd-${x.id}" ${closed.has(x.id) ? 'hidden' : ''}>${x.b}</div></section>`).join('');
rail.innerHTML = SECTIONS.map((x, i) => `<button id="rail-${x.id}" data-j="${x.id}" data-sec="${x.id}" class="${shade[i]}" title="${x.t} (key ${i + 1})">${ico(x.i, 25, 22, x.fill)}${x.r || x.t}</button>`).join('');
links.innerHTML = SECTIONS.map((x, i) => `<path id="link-${x.id}" class="${shade[i]}" data-sec="${x.id}"/>`).join('');
// The two places of the controls are worked out in theme.js, before the page is drawn
const { phone, low, below: tabs, show: showMode, pick: pickMode } = globalThis.voronoiControls; let tab = 'choose';
const small = () => Math.min(innerWidth, innerHeight) < 600;
// a small screen starts with fewer cells, and an upright one with a square, which uses more of its work area
const first = () => check(!small() ? {} : innerWidth < innerHeight ? { w: 150, h: 150, count: 25 } : { count: 30 });
const arrange = () => {
  showMode(); const below = tabs();
  for (const x of SECTIONS) { const on = below || !closed.has(x.id); $('bd-' + x.id).hidden = !on; $('hd-' + x.id).setAttribute('aria-expanded', on); $('sec-' + x.id).classList.toggle('on', x.id === tab); }
  track();
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const open = (id, on) => { if (tabs()) { if (on) { tab = id; arrange(); } return; } $('bd-' + id).hidden = !on; $('hd-' + id).setAttribute('aria-expanded', on); closed[on ? 'delete' : 'add'](id); store.set('closed', [...closed]); };
const reveal = (id, toTop) => { // show all of a section, or its title at the top
  const e = $('sec-' + id), top = e.offsetTop, end = top + e.offsetHeight;
  const y = toTop || e.offsetHeight > panel.clientHeight || top < panel.scrollTop ? top : end > panel.scrollTop + panel.clientHeight ? end - panel.clientHeight : null;
  if (y !== null) panel.scrollTo({ top: y, behavior: calm.matches ? 'auto' : 'smooth' });
};
const jump = (id) => { open(id, true); reveal(id, true); const e = $('sec-' + id); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); track(); };
// light up the shortcuts of the sections on screen and draw a band from each section to its shortcut
const track = () => {
  const a = panel.scrollTop, z = a + panel.clientHeight, top = links.getBoundingClientRect().top, w = links.clientWidth;
  for (const x of SECTIONS) {
    const e = $('sec-' + x.id), b = $('rail-' + x.id); if (tabs()) { b.style.setProperty('--v', x.id === tab ? 1 : 0); b.classList.toggle('in', x.id === tab); b.setAttribute('aria-current', x.id === tab); if (x.id === 'next' && tab === 'next') ideasSoon(); continue; }
    b.removeAttribute('aria-current');
    const y0 = Math.max(a, e.offsetTop) - a, y1 = Math.min(z, e.offsetTop + e.offsetHeight - 3) - a, seen = Math.max(0, y1 - y0) / Math.min(e.offsetHeight, panel.clientHeight);
    b.style.setProperty('--v', seen > 0.02 ? 0.25 + 0.75 * seen : 0); b.classList.toggle('in', seen > 0.5);
    const r = b.getBoundingClientRect(), t0 = r.top - top, t1 = r.bottom - top, m = w / 2;
    $('link-' + x.id).setAttribute('d', seen > 0.02 && w ? `M0 ${y0}C${m} ${y0} ${m} ${t0} ${w} ${t0}V${t1}C${m} ${t1} ${m} ${y1} 0 ${y1}Z` : '');
    if (x.id === 'next' && seen > 0.02) ideasSoon();
  }
};
const grey = (id, on) => { $(id).classList.toggle('off', on); $(id).inert = on; };
const toolNote = () => {
  if (d.look === 'lines') return 'Lines have no bars or corners.';
  if (!d.tool) return 'Tool diameter is for milling: no corner gets tighter than the tool. 0 means no tool.';
  const few = work(d).tooSmall, size = `${show(d.tool, d.unit)} ${d.unit}`;
  return [`A ${size} tool reaches every corner of the cells. It rounds them by itself, so Roundness starts at ${lock()}.`, few ? `${few} ${few === 1 ? 'cell is' : 'cells are'} too small for it and left out.` : '', d.look !== 'frame' && d.gap < d.tool ? 'It does not fit between the pieces: make the bars at least as wide.' : ''].filter(Boolean).join(' ');
};
const colourNote = () => d.look === 'lines' ? 'Lines are always black, without colours.' : barRamp(d) && d.look !== 'pieces' ? (climbing(d) ? 'The bars change their colour from the foot to the top, as in 3D.' : 'The bars take the colours of the drawing, from the foot to the top, as in 3D.') + (d.look === 'frame' ? ' The cells are openings.' : '') : d.look === 'frame' ? d.flat && d.solid.net === 'open' ? 'In 3D this is an open net: bars in one colour, and the cells are openings. The cells keep their colours for a closed surface, or for Pieces and Both here.' : 'The file has only the frame. Its openings are empty.' : climbing(d) ? 'The colours go from low to high, as chosen in 3D.' : d.look === 'pieces' ? 'The file has only the pieces, with their colours.' : 'The SVG has the pieces, and the frame as one shape below them.';
// a tool locks the lower part of roundness; the design keeps the wish, so it comes back with a smaller tool
const lock = () => d.tool && d.look !== 'lines' ? work(d).roundFrom : 0, roundness = () => Math.max(d.round, lock());
const sync = () => {
  const low = lock(), of = (k) => k === 'round' ? Math.max(d.round, low) : d[k]; $('round').parentElement.style.setProperty('--lock', low / 100); $('round').parentElement.classList.toggle('locked', low > 0);
  all('[data-k]').forEach((e) => { e.value = of(e.dataset.k); });
  all('[data-n]').forEach((e) => { const k = e.dataset.n; if (document.activeElement !== e) { e.value = LEN.has(k) ? show(d[k], d.unit) : of(k); e.classList.remove('bad'); } });
  all('[data-set]').forEach((e) => { const [k, v] = e.dataset.set.split(':'); e.setAttribute('aria-pressed', d[k] === v && !(k === 'shape' && d.flat)); });
  all('[data-check]').forEach((e) => { e.checked = d[e.dataset.check]; });
  all('[data-tool]').forEach((e) => e.setAttribute('aria-pressed', e.dataset.tool === tool));
  document.querySelector('[data-custom]').setAttribute('aria-pressed', d.shape === 'custom' && !titled(d.custom.name));
  SECTIONS.forEach((x) => { $('sum-' + x.id).textContent = x.sum(d); });
  document.querySelector('[data-do=undo]').disabled = !past.length; document.querySelector('[data-do=redo]').disabled = !future.length; document.querySelector('[data-do=fit]').hidden = !zoom;
  grey('contrastbox', d.follow || d.skin || d.density === 'even'); for (const k of ['densitybox', 'evenbox', 'relaxbox']) grey(k, d.follow || !!d.skin); grey('fxbox', !d.fx); grey('cellcol', d.look === 'lines' || (d.look === 'frame' && !barRamp(d))); grey('framecol', d.look === 'lines' || d.look === 'pieces' || !!barRamp(d)); document.querySelector('#cellcol h3').textContent = barRamp(d) && d.look !== 'pieces' ? 'Colours of the bars' : 'Cells colours'; swatches(); $('skinnote').hidden = !d.skin; if (d.skin) $('skinname').textContent = skinOf(d.skin).t; $('mixer').textContent = placed(d) ? 'Mix colours' : d.palette ? 'Mix again' : 'Random colours'; document.querySelector('[data-do=colours]').disabled = !!d.palette && d.look === 'frame' && !!barRamp(d); $('colnote').textContent = colourNote(); $('frame').value = frameNow(d); document.querySelector('[data-do=auto]').setAttribute('aria-pressed', !d.frame); $('look').firstElementChild.innerHTML = THEME_ICON[theme.get()]; $('look').title = `${THEME[theme.get()]}. Click for: ${THEME[theme.next()].toLowerCase()}`; $('look').setAttribute('aria-label', `Light or dark: ${$('look').title}`); document.querySelector('[data-do=one]').setAttribute('aria-pressed', d.flat && onlyBars(d) ? !barRamp(d) : !d.colours && !d.palette); grey('barsbox', d.look === 'lines'); $('lookhint').textContent = HINTS[d.look]; $('toolnote').textContent = toolNote();
  for (const id of ['sizehint', 'outhint', 'barhint']) $(id).hidden = !d.flat; if (d.flat) { const o = nameOf(d.solid.object), m = sizesOf(d.solid), n = (v) => `${show(v, d.unit)} ${d.unit}`; $('sizehint').textContent = `The size of the flat sheet and of the files saved here. Rolled up in 3D, the ${o} is ${n(d.w / Math.PI)} wide and ${n(m.h)} high. The sheet is higher, because it shows cells at narrow places larger than they are on the ${o}. A new size here changes the ${o} too. ${d.solid.dense ? 'Its cells keep their size, so some are added or go.' : 'Its cells stay the same and stretch.'} You choose that in 3D, under Turn 2D into 3D.`; $('outhint').textContent = `Only a flat piece has an outline. Choosing one here ends the wrapping around the ${o}.`; $('barhint').textContent = `Bar width and roundness are the same in 3D. Outer rim and tool diameter are only for the flat sheet.`; }
  $('bpic').textContent = d.density === 'picture' ? 'Change picture' : 'Use a picture'; $('bpic').setAttribute('aria-pressed', d.density === 'picture');
  $('pic').hidden = !d.fx; $('bdxf').disabled = d.fx; $('bsvg').textContent = d.fx ? 'Save picture' : 'Save SVG';
  thumb(); drawParts(); track();
};
// one field for each colour; they stay in place while a colour is being picked
const swatches = () => {
  const l = inks(d), box = $('swatches'); if (box.childElementCount !== l.length) box.innerHTML = l.map((_, i) => `<input type="color" id="cell-colour-${i}" data-c="${i}" aria-label="Cells colour ${i + 1}" title="Pick a colour of the cells">`).join('');
  l.forEach((c, i) => { box.children[i].value = c; }); document.querySelector('[data-do=less]').disabled = climbing(d) ? l.length < 3 : !d.palette || placed(d); document.querySelector('[data-do=more]').disabled = l.length > 7 || !climbing(d) && placed(d); // here each colour has its place
};
let thumbFor = null;
const thumb = () => {
  const c = $('thumb'), p = d.density === 'picture' ? d.picture : null; c.hidden = !p; if (!p || p === thumbFor) return; thumbFor = p;
  c.width = p.w; c.height = p.h; const g = c.getContext('2d'), im = g.createImageData(p.w, p.h); p.data.forEach((v, i) => im.data.set([v, v, v, 255], i * 4)); g.putImageData(im, 0, 0);
};

// ---- Try next ----
let ideaFor = null, ideaList = [], ideaT = 0, ideaRun = 0;
const ideasSoon = () => { if (ideaFor === d) return; clearTimeout(ideaT); ideaT = setTimeout(ideas, 220); };
const ideas = () => {
  if (ideaFor === d) return; ideaFor = d; const run = ++ideaRun, from = d, box = document.querySelector('.ideas');
  const around = ['even', 'centre', 'left', 'edge', 'top'];
  ideaList = [['More cells', { count: Math.min(LIM.count[1], Math.round(d.count * 1.6)) }], d.look === 'lines' ? ['As a frame', { look: 'frame' }] : ['Wider bars', { gap: Math.min(LIM.gap[1], Math.max(0.5, d.gap * 1.8)) }], d.flat ? ['Higher', { h: d.h * 1.25 }] : ['New outline', { shape: nextShape(d.shape) }], d.skin ? ['Other pattern', wear(d, SKINS[(SKINS.findIndex((x) => x.id === d.skin) + 1) % SKINS.length].id)] : d.follow ? ['Free cells', { follow: false }] : d.shape === 'custom' || d.flat ? [d.flat ? 'Rows at the edge' : 'Follow outline', { follow: true }] : ['Other density', { density: around[(around.indexOf(d.density) + 1) % 5] }], d.look === 'lines' ? ['As pieces', { look: 'pieces' }] : roundness() > (100 + lock()) / 2 ? [lock() ? 'Least round' : 'Sharp corners', { round: 0 }] : ['Round corners', { round: 100 }], ['New pattern', { seed: d.seed % 9999 + 1 }]];
  if (box.childElementCount !== 6) box.innerHTML = ideaList.map((_, i) => `<button data-i="${i}"></button>`).join('');
  const one = (i) => { if (run !== ideaRun || i > 5) return; const [t, p] = ideaList[i], n = edit(from, p); ideaList[i][2] = n; box.children[i].innerHTML = `<svg viewBox="0 0 ${n.w} ${n.h}" aria-hidden="true">${paint(n, Math.max(n.w, n.h) / 90)}</svg>${t}`; setTimeout(one, 0, i + 1); };
  one(0);
};

// ---- files ----
const file = $('file'); let onFile = null;
const pick = (accept, f) => { file.accept = accept; file.value = ''; onFile = f; file.click(); };
file.addEventListener('change', () => { if (file.files[0] && onFile) onFile(file.files[0]); });
// bars that suit the size of the cells, for outlines much smaller or larger than the current one
const useParts = (name, fresh = false) => {
  const j = joinParts(parts.filter((p) => p.on)); if (!j) { say('Keep at least one shape.'); return false; }
  const size = { w: Math.min(LIM.w[1], Math.max(LIM.w[0], j.w)), h: Math.min(LIM.h[1], Math.max(LIM.h[0], j.h)) };
  change('import' + Date.now(), { shape: 'custom', custom: { name, rings: j.rings }, lock: true, ...size, ...(fresh ? fitBars(d, j.rings, size.w, size.h) : {}) }); parts.owner = d.custom; zoom = null; return true;
};
const openSvg = async (f) => {
  try {
    const r = readSvg(await f.text());
    if (!r.parts.length) { say(r.ignored.includes('text') ? 'This file only has text. Convert the text to paths first, then import it again.' : 'No closed shape was found in this file.'); return; }
    parts = r.parts.map((p) => ({ ...p, on: true }));
    if (useParts(f.name.replace(/\.svg$/i, ''), true) && r.ignored.length) say(`Imported. Left out: ${r.ignored.map((x) => ({ text: 'text', use: 'linked copies', image: 'pictures' })[x]).join(', ')}.`);
  } catch (e) { console.error(e); say('This SVG file could not be read.'); }
};
let partsFor = null;
const drawParts = () => {
  const mine = parts && parts.owner === d.custom && d.shape === 'custom' && parts.length > 1; $('partsbox').hidden = !mine; if (!mine || partsFor === d.custom) return; partsFor = d.custom;
  const b = bounds(parts.flatMap((p) => p.region));
  $('parts').innerHTML = parts.map((p, i) => `<button class="t" data-part="${i}" aria-pressed="${p.on}" title="${esc(p.name)}" aria-label="${esc(p.name)}"><svg viewBox="${b.x0} ${b.y0} ${b.w} ${b.h}"><path fill="currentColor" fill-rule="evenodd" d="${p.region.map((r) => ringPath(r)).join('')}"/></svg></button>`).join('');
};
const openPicture = async (f) => {
  try {
    const im = await createImageBitmap(f), k = Math.min(1, 160 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data, data = Array.from({ length: c.width * c.height }, (_, i) => Math.round(px[i * 4] * 0.299 + px[i * 4 + 1] * 0.587 + px[i * 4 + 2] * 0.114));
    change('picture' + Date.now(), { follow: false, density: 'picture', picture: { w: c.width, h: c.height, data } }); say('Dark areas of the picture now get smaller cells.');
  } catch { say('This picture could not be read.'); }
};
const openDesign = async (f) => { let n = null; try { n = fromFile(await f.text()); } catch { /* told below */ } load(n, 'This is not a saved design or seeds file.'); };
const openAny = (f) => /\.svg$/i.test(f.name) || f.type === 'image/svg+xml' ? openSvg(f) : f.type.startsWith('image/') ? openPicture(f) : openDesign(f);
let deep = 0;
addEventListener('dragenter', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { deep++; $('drop').hidden = false; } });
addEventListener('dragleave', () => { deep = Math.max(0, deep - 1); if (!deep) $('drop').hidden = true; });
addEventListener('dragover', (e) => e.preventDefault());
// some browsers on Linux with Wayland pass on no file
addEventListener('drop', (e) => { e.preventDefault(); deep = 0; $('drop').hidden = true;
  const files = e.dataTransfer?.files || [];
  if (files.length === 1) openAny(files[0]); else say(files.length ? 'Drop one file at a time.' : 'The browser passed on no file. Choose it with a button instead, such as Import under Outline.');
});

const lighter = (c) => '#' + [1, 3, 5].map((i) => { const v = parseInt(c.slice(i, i + 2), 16); return Math.round(v + (255 - v) * 0.35).toString(16).padStart(2, '0'); }).join('');
// a host page may bring its own way to save a file
const save = globalThis.voronoiSave || ((name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); });
const fileName = (ext) => `voronoi-${show(d.w, d.unit)}x${show(d.h, d.unit)}${d.unit}.${ext}`;
const svgText = (extra = {}) => toSvg(work(d), { w: d.w, h: d.h, look: d.look, colour: colour(d), frame: d.look === 'both' ? frameNow(d) : d.look === 'frame' ? barRamp(d) ? frameNow(d) : d.frame : null, ramp: barRamp(d), ...extra });
const savePicture = async () => {
  const pad = d.disp + 2, text = svgText({ effects: { disp: d.disp, turb: d.turb / 1000 }, pad }), im = new Image(), url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
  try {
    im.src = url; await im.decode(); const k = 2400 / Math.max(d.w, d.h), c = document.createElement('canvas'); c.width = Math.round((d.w + 2 * pad) * k); c.height = Math.round((d.h + 2 * pad) * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    save(fileName('png'), await new Promise((ok) => c.toBlob(ok, 'image/png')));
  } catch (e) { console.error(e); say('The picture could not be made.'); } finally { URL.revokeObjectURL(url); }
};

// ---- buttons, fields and keys ----
const DO = {
  undo: () => step(past, future), redo: () => step(future, past), fit: () => { zoom = null; draw(); },
  shuffle: () => change('seed' + d.seed, { seed: d.seed % 9999 + 1 }), colours: () => change('col' + d.colours, { colours: d.colours + 1, parts: null, areas: null }), one: () => change('one', d.flat && onlyBars(d) ? { solid: { ...d.solid, tone: 'one' } } : { colours: 0, tint: d.palette ? d.palette[0] : d.tint, palette: null, mix: null, parts: null, areas: null }), auto: () => change('auto', { frame: null }), free: () => change('free', { skin: null }),
  more: () => { const l = inks(d); if (climbing(d)) return change('more' + l.length, withInks(d, [...l, lighter(l[l.length - 1])])); change('more' + l.length, { palette: [...l, lighter(l[l.length - 1])], colours: d.palette ? d.colours : 0 }); }, less: () => { const l = inks(d).slice(0, -1); if (climbing(d)) return change('less' + l.length, withInks(d, l)); change('less' + l.length, l.length > 1 ? { palette: l } : { palette: null, mix: null, tint: l[0], colours: 0 }); }, fxoff: () => change('fx', { fx: false }),
  svg: () => d.fx ? savePicture() : save(fileName('svg'), new Blob([svgText()], { type: 'image/svg+xml' })),
  dxf: () => save(fileName('dxf'), new Blob([toDxf(work(d), { h: d.h, look: d.look })], { type: 'application/dxf' })),
  link: async () => {
    const t = toLink(d); if (!t) { say('This design is too large for a link. Save it as a design file under More.'); return; }
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + '#d=' + t); say('Link copied. It opens this exact pattern.'); } catch { say('The browser did not allow copying.'); }
  },
  import: () => pick('.svg,image/svg+xml', openSvg), picture: () => pick('image/*', openPicture), openDesign: () => pick('.json,application/json', openDesign),
  saveDesign: () => save(fileName('json'), new Blob([toFile(d)], { type: 'application/json' })), reset: () => { load({ ...first(), unit: d.unit }); say('Outline and all settings are back to the start. Undo brings your design back.'); }, guide: () => guide(), look: () => { theme.set(theme.next()); draw(); say(`${THEME[theme.get()]}.`); }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button,a[data-do]'); if (!b) return; const x = b.dataset;
  if (b.href) { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); } // a plain link for search engines and for a new tab
  if (x.t) { const on = $('bd-' + x.t).hidden; open(x.t, on); if (on) reveal(x.t); track(); }
  else if (x.mode) { pickMode(x.mode); arrange(); }
  else if (x.choose) library(x.choose);
  else if (x.j) jump(x.j);
  else if (x.i) { if (ideaList[x.i]) change('idea' + Date.now(), ideaList[x.i][1]); }
  else if (x.set) { const [k, v] = x.set.split(':'); change(k + v, { [k]: v }); }
  else if (x.tool) { tool = x.tool; spot = null; draw(); }
  else if (x.part) { const p = parts[x.part], name = d.custom.name; p.on = !p.on; if (!useParts(name)) p.on = true; }
  else if (x.do) DO[x.do]();
});
const sized = (k, v) => { // width and height may be tied together
  v = Math.min(LIM[k][1], Math.max(LIM[k][0], v)); const o = k === 'w' ? 'h' : 'w'; if (!d.lock) return { [k]: v };
  const other = Math.min(LIM[o][1], Math.max(LIM[o][0], d[o] * v / d[k])); return { [k]: d[k] * other / d[o], [o]: other };
};
document.addEventListener('input', (e) => {
  const { k, n, check: c } = e.target.dataset;
  const col = e.target.dataset.c; if (col) change('cell' + col, climbing(d) ? withInks(d, inks(d).map((v, i) => i === +col ? e.target.value : v)) : d.palette ? { palette: d.palette.map((v, i) => i === +col ? e.target.value : v) } : { tint: e.target.value, colours: 0 });
  if (e.target.id === 'frame') change('frame', { frame: e.target.value });
  if (c) change(c, { [c]: e.target.checked });
  if (k) change(k, { [k]: +e.target.value });
  if (!n) return;
  const t = e.target.value.trim().replace(',', '.'); let v = /^\d*\.?\d+$|^\d+\.$/.test(t) ? parseFloat(t) : NaN; if (LEN.has(n)) v *= UNIT[d.unit].k; else v = Math.round(v);
  const ok = v >= LIM[n][0] - 1e-9 && v <= LIM[n][1] + 1e-9; e.target.classList.toggle('bad', !ok);
  if (ok) change(n, n === 'w' || n === 'h' ? sized(n, v) : { [n]: v });
});
document.addEventListener('focusout', () => setTimeout(sync));
document.addEventListener('keydown', (e) => {
  const typing = e.target instanceof Element && e.target.matches('.n');
  if (typing) { if (e.key === 'Enter') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); k === 'y' || e.shiftKey ? DO.redo() : DO.undo(); } return; }
  if (!e.altKey && SECTIONS[+e.key - 1]) jump(SECTIONS[+e.key - 1].id);
});
for (const box of [panel, rail]) for (const [ev, on] of [['pointerover', true], ['pointerout', false]]) box.addEventListener(ev, (e) => { const s = e.target.closest('[data-sec]'); if (s) all(`[data-sec=${s.dataset.sec}]`).forEach((x) => x.classList.toggle('hot', on)); });
panel.addEventListener('scroll', track); rail.addEventListener('scroll', track);
const sizes = new ResizeObserver(track); all('.sec').forEach((e) => sizes.observe(e));
const stageSize = new ResizeObserver(() => { if (d) draw(); }); stageSize.observe($('stage'));

const guide = makeTour({ $, open: (id, on) => { open(id, on); track(); }, isOpen: (id) => tabs() ? tab === id : !$('bd-' + id).hidden, panel, tabs });

const lost = (e) => { console.error(e); say('This design could not be loaded. Check your connection and try again.'); };
// another outline of the library
const outlines = new Map(), other = async (ref, title) => { if (!outlines.has(ref)) outlines.set(ref, check(await read(ref))); return shaped(d, outlines.get(ref), title); };
const picture = (n) => `<svg viewBox="${-n.w / 60} ${-n.h / 60} ${n.w * 31 / 30} ${n.h * 31 / 30}" aria-hidden="true">${paint(n, Math.max(n.w, n.h) / 130)}</svg>`;
const library = makeLibrary({
  now: () => d, own: () => DO.import(),
  design: async (ref) => { try { load(bring(d, fromLibrary(await read(ref), ref)), 'This design could not be read.'); } catch (e) { lost(e); } },
  simple: (id) => { zoom = null; change('shape' + Date.now(), { shape: id }); },
  shape: async (ref, title) => { try { const p = await other(ref, title); zoom = null; change('shape' + Date.now(), p); } catch (e) { lost(e); } },
  pattern: (id, take) => { change('skin' + Date.now(), wear(d, id, take)); if (take !== 'cells' && ['frame', 'lines'].includes(d.look)) say(d.flat && d.solid.net === 'open' ? `Your ${nameOf(d.solid.object)} is an open net, so its bars take the colours, from the foot to the top. Each cell has its own on a closed surface in 3D.` : 'The colours show when you make Pieces or Both.'); },
  drawPattern: (id, take) => picture(edit(d, wear(d, id, take))), drawSimple: (id) => picture(edit(d, { shape: id })), drawShape: async (ref, title) => picture(edit(d, await other(ref, title)))
});
// a few cells of a pattern in a plain square
const square = (id) => { const p = skinOf(id), count = Math.min(30, Math.round(p.n / 4)), n = check({ v: 2, w: 40, h: 40, look: 'both', skin: id, palette: p.col, mix: id, count, gap: p.gap * 40 / Math.sqrt(count), rim: 0, round: p.round }); return `<svg viewBox="0 0 40 40" aria-hidden="true">${paint(n, 0.5)}</svg>`; };

// ---- mouse and touch on the drawing ----
const at = (e) => { const b = svg.getBoundingClientRect(); return [V.x + (e.clientX - b.left) * V.u, V.y + (e.clientY - b.top) * V.u]; };
// Without this the browser selects the size text, then drags that selection and cancels ours.
svg.addEventListener('mousedown', (e) => e.preventDefault()); svg.addEventListener('dragstart', (e) => e.preventDefault());
const fewest = () => d.flat ? 3 : LIM.count[0];
const pick1 = (p) => !inside(p, region(d)) ? null : tool === 'add' ? p : tool === 'remove' && d.pts.length <= fewest() ? null : nearest(p); // what a click at p would change
const act = (p) => { // with a pattern, some centres lie outside of the outline and are not in the count
  if (tool === 'add' && d.pts.length < LIM.count[1]) { const pts = [...d.pts, [p[0] / d.w, p[1] / d.h]]; change('add' + Date.now(), { pts, count: d.count + 1, edited: true }); }
  if (tool === 'remove' && d.pts.length > fewest()) { const i = nearest(p), pts = d.pts.filter((_, j) => j !== i); change('rem' + Date.now(), { pts, count: Math.max(LIM.count[0], d.count - 1), edited: true }); }
};
// Fingers: one moves a cell, or shows what Add and Remove would change and does it when it lifts. A second finger takes that back and zooms.
const fingers = new Map();
const two = () => { const [a, b] = [...fingers.values()]; return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], l: Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])) }; };
const pinch = () => {
  if (drag && drag.was && drag.was.d !== d) ({ d, past, future } = drag.was);
  svg.style.cursor = ''; spot = null; lastKey = null; lastAt = 0; V = view(); drag = { pinch: two(), V: { x: V.x, y: V.y, u: V.u }, fit: V.fit }; later();
};
const pinching = () => {
  const b = svg.getBoundingClientRect(), { pinch: s, V: o, fit } = drag, n = two(), u = Math.min(fit * 1.5, Math.max(fit / 40, o.u * s.l / n.l));
  zoom = { u, x: o.x + (s.c[0] - b.left) * o.u - (n.c[0] - b.left) * u, y: o.y + (s.c[1] - b.top) * o.u - (n.c[1] - b.top) * u }; later();
};
svg.addEventListener('pointerdown', (e) => {
  const touch = e.pointerType === 'touch';
  if (touch) { if (e.isPrimary) fingers.clear(); if (fingers.size > 1) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 2) { svg.setPointerCapture(e.pointerId); pinch(); return; } }
  if (svg.contains(e.target) && document.activeElement !== document.body) document.activeElement.blur(); // take over a number still being typed
  if (drag || (e.button && e.button !== 1)) return;
  const p = at(e), grip = e.target.closest('[data-g]'), g = grip && grip.dataset.g, was = { d, past: [...past], future }, hold = (x) => { drag = { ...x, was }; svg.setPointerCapture(e.pointerId); };
  if (g) { svg.style.cursor = CURSOR[g]; hold({ g, p, w: d.w, h: d.h, V }); return; }
  if (e.button === 1 || !inside(p, region(d))) { e.preventDefault(); hold({ pan: [e.clientX, e.clientY], V }); return; }
  if (tool !== 'move') { if (touch) { hold({ tap: true }); spot = pick1(p); later(); } else { spot = null; act(p); } return; }
  const i = nearest(p);
  svg.style.cursor = 'grabbing'; hold({ i, off: [d.pts[i][0] * d.w - p[0], d.pts[i][1] * d.h - p[1]], key: 'pt' + Date.now() });
});
svg.addEventListener('pointermove', (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (!drag) {
    if (e.pointerType === 'touch') return;
    const p = at(e), on = !e.target.closest('[data-g]') && inside(p, region(d)), old = spot;
    spot = on ? pick1(p) : null;
    svg.dataset.over = on ? tool : ''; if (spot !== old) later(); return;
  }
  if (drag.pinch) { if (fingers.size === 2) pinching(); return; }
  if (drag.tap) { spot = pick1(at(e)); later(); return; }
  if (drag.pan) { zoom = { u: drag.V.u, x: drag.V.x - (e.clientX - drag.pan[0]) * drag.V.u, y: drag.V.y - (e.clientY - drag.pan[1]) * drag.V.u }; later(); return; }
  const p = at(e);
  if (drag.g) {
    const q = { mm: 1, cm: 1, in: 25.4 / 16 }[d.unit], r = (x) => Math.max(LIM.w[0], Math.min(LIM.w[1], Math.round(x / q) * q)), w = r(drag.w + p[0] - drag.p[0]), h = r(drag.h + p[1] - drag.p[1]);
    if (d.lock) { const k = drag.g === 'y' ? h / drag.h : w / drag.w; change('drag', { w: drag.w * k, h: drag.h * k }); } else change('drag', drag.g === 'x' ? { w } : { h });
    lastAt = Infinity; // the whole drag is one undo step
  } else { const q = [p[0] + drag.off[0], p[1] + drag.off[1]]; if (d.flat) q[0] = (q[0] % d.w + d.w) % d.w; if (inside(q, region(d))) { change(drag.key, { pts: d.pts.map((o, j) => j === drag.i ? [q[0] / d.w, q[1] / d.h] : o), edited: true }); lastAt = Infinity; } }
});
svg.addEventListener('pointerleave', () => { if (spot !== null) { spot = null; later(); } });
const drop = (e) => {
  if (e.pointerType === 'touch' && !fingers.delete(e.pointerId)) return; // a third finger, or one that has lifted already
  if (!drag) return; const was = drag; drag = null;
  if (was.pinch && zoom && zoom.u > was.fit * 0.97) zoom = null; // zoomed out: show all of it again
  if (was.tap) { const p = at(e), on = e.type === 'pointerup' && spot !== null && inside(p, region(d)); spot = null; if (on) act(p); }
  svg.style.cursor = ''; lastKey = null; lastAt = 0; later(); };
svg.addEventListener('pointerup', drop); svg.addEventListener('pointercancel', drop); svg.addEventListener('lostpointercapture', drop);
svg.addEventListener('wheel', (e) => {
  e.preventDefault(); if (drag) return; const p = at(e), u = Math.min(V.fit * 1.5, Math.max(V.fit / 40, V.u * Math.exp(e.deltaY * 0.0015)));
  zoom = Math.abs(u / V.fit - 1) < 0.03 ? null : { u, x: p[0] - (p[0] - V.x) * u / V.u, y: p[1] - (p[1] - V.y) * u / V.u }; V = view(); later();
}, { passive: false });

// ---- start: a link first, then the last design, then a fresh one ----
const linked = () => location.hash.startsWith('#d=') ? fromLink(location.hash.slice(3)) : null;
// a link to a design of the library loads it first
const openLibraryLink = async () => { const l = location.hash.startsWith('#d=') && libraryLink(location.hash.slice(3)); if (!l) return false; try { if (!known(l.ref)) throw new Error('unknown ' + l.ref); load(fromLibrary(await read(l.ref), l.ref, l.set)); past = []; sync(); } catch (e) { console.error(e); say('The design of this link could not be loaded.'); } return true; };
addEventListener('hashchange', async () => { if (await openLibraryLink()) return; const n = linked(); if (n) load(n); });
if (globalThis.voronoiNoLinks) document.querySelector('[data-do=link]').hidden = true; // a host page whose address cannot hold a design
// 3D shows the same design and goes on with the same steps of undo
addEventListener('pagehide', () => { store.set('design', d); keepSteps(past, future); }); addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
const saved = store.get('design');
addEventListener('resize', arrange); arrange(); addEventListener('themepick', () => draw());
const atStart = location.hash.startsWith('#d=') && libraryLink(location.hash.slice(3));
d = (!atStart && linked()) || (saved && check(saved)) || first(); [past, future] = lastSteps();
draw(); if (atStart) openLibraryLink(); teaser($, square);
