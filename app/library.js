// The gallery: one window for choosing by picture. Shapes change only the outline, patterns only cells and colours, ready designs everything.
import { GROUPS, LIST } from './library/list.js';
import { SKINS } from '../engine/skins.js';
const url = (name) => new URL('library/' + name, import.meta.url);
const SHOWN = ['A01', 'A02', 'A03', 'A04', 'A05', 'P01', 'P05', 'H05', 'H06', 'H08', 'H11', 'H12']; // read well when tiny
// six of them for the button, others on each visit
export const minis = () => { const l = [...SHOWN]; return Array.from({ length: 6 }, () => l.splice(Math.floor(Math.random() * l.length), 1)[0]).map((r) => `<span><img src="${url(r + '.svg')}" alt=""></span>`).join(''); };
export const titled = (name) => ['Flower', 'Ring', 'Panel with holes'].includes(name) || LIST.some((x) => x.title === name);
export const known = (ref) => LIST.find((x) => x.ref === ref);
export const read = async (ref) => { const r = await fetch(url(ref + '.json')); if (!r.ok) throw new Error('library ' + ref); return r.json(); };


const TABS = [
  ['shapes', 'Shapes', 'A shape changes only the outline. The cells are placed again for it, and your colours and settings stay.'],
  ['patterns', 'Patterns', 'A pattern changes only the cells and their colours. Your outline and its size stay.'],
  ['ready', 'Ready designs', 'A ready design changes everything: outline, size, cells and colours.']
];
const TAKE = [['both', 'Cells and colours'], ['cells', 'Only cells'], ['colours', 'Only colours']];
/** use: { shape(ref, title), pattern(id, take), design(ref), draw(id, take) }: draw gives the picture of a pattern on the design of the user */
export function makeLibrary(use) {
  const box = document.createElement('dialog'); box.id = 'library'; box.setAttribute('aria-labelledby', 'library-t'); let tab = 'shapes', take = 'both', run = 0, made = false;
  const $ = (q) => box.querySelector(q), press = (q, k, v) => box.querySelectorAll(q).forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] === v));
  const one = (attr, pic, x) => `<button class="libone" ${attr}><span class="libpic">${pic}</span><b>${x.title}</b>${x.use ? `<span>${x.use}</span>` : ''}${x.story ? `<span class="hint">${x.story}</span>` : ''}</button>`;
  const make = () => {
    made = true;
    box.innerHTML = `<div class="libtop"><h2 id="library-t">Gallery</h2><div class="seg" role="group" aria-label="What to choose">${TABS.map(([k, name]) => `<button data-tab="${k}">${name}</button>`).join('')}</div><button class="b" data-close>Close</button></div><div class="libwall"><p class="libsay" id="libsay"></p>
      <div data-page="shapes"><div class="libgrid small" id="libshapes"></div></div>
      <div data-page="patterns"><div class="seg libtake" role="group" aria-label="What to take from a pattern">${TAKE.map(([k, name]) => `<button data-take="${k}">${name}</button>`).join('')}</div><div class="libgrid">${SKINS.map((x) => one(`data-skin="${x.id}"`, '', { title: x.t, use: x.how })).join('')}</div></div>
      <div data-page="ready"><nav aria-label="Groups">${GROUPS.map((g, i) => `<button class="b" data-group="${i}">${g}</button>`).join('')}</nav>${GROUPS.map((g, i) => `<section data-part-of="${i}"><h3>${g}</h3><div class="libgrid">${LIST.filter((x) => x.group === i).map((x) => one(`data-ref="${x.ref}"`, `<img loading="lazy" src="${url(x.ref + '.svg')}" alt="">`, x)).join('')}</div></section>`).join('')}</div></div>`;
  };
  const show = async () => {
    const me = ++run; press('[data-tab]', 'tab', tab); press('[data-take]', 'take', take); $('#libsay').textContent = TABS.find((x) => x[0] === tab)[2];
    box.querySelectorAll('[data-page]').forEach((e) => { e.hidden = e.dataset.page !== tab; });
    if (tab === 'patterns') { const step = (i) => { if (me !== run || !box.open || !SKINS[i]) return; $(`[data-skin="${SKINS[i].id}"] .libpic`).innerHTML = use.draw(SKINS[i].id, take); setTimeout(step, 0, i + 1); }; step(0); }
    if (tab === 'shapes' && !$('#libshapes').childElementCount) {
      try { const { SHAPES } = await import('./library/shapes.js'); if (!$('#libshapes').childElementCount) $('#libshapes').innerHTML = SHAPES.map((x) => one(`data-shape="${x.ref}" data-title="${x.title}"`, `<svg viewBox="-1 -1 ${x.w + 2} ${x.h + 2}" aria-hidden="true"><path fill="#24404d" fill-rule="evenodd" d="${x.path}"/></svg>`, x)).join(''); }
      catch (e) { console.error(e); $('#libsay').textContent = 'The shapes could not be loaded. Check your connection and open the gallery again.'; }
    }
  };
  document.body.append(box);
  box.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (e.target === box) { box.close(); return; } if (!b) return; const x = b.dataset;
    if ('close' in x) box.close();
    else if (x.tab) { tab = x.tab; $('.libwall').scrollTop = 0; show(); }
    else if (x.take) { take = x.take; show(); }
    else if (x.group) { const w = $('.libwall'); w.scrollTo({ top: $(`[data-part-of="${x.group}"]`).offsetTop - w.offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    else { box.close(); if (x.ref) use.design(x.ref); else if (x.shape) use.shape(x.shape, x.title); else if (x.skin) use.pattern(x.skin, take); }
  });
  box.addEventListener('keydown', (e) => e.stopPropagation()); // the number keys jump to sections only when the window is closed
  return (to) => { if (!made) make(); if (to) tab = to; box.showModal(); show(); };
}
