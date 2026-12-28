// The shape library: a window full of finished designs. A click loads one with its outline, cells and colours.
import { GROUPS, LIST } from './library/list.js';
const url = (name) => new URL('library/' + name, import.meta.url);
export const NUMBER = LIST.length;
const SHOWN = ['A01', 'A02', 'A03', 'A04', 'A05', 'P01', 'P05', 'H05', 'H06', 'H08', 'H11', 'H12']; // read well when tiny
// six of them for the button, others on each visit
export const minis = () => { const l = [...SHOWN]; return Array.from({ length: 6 }, () => l.splice(Math.floor(Math.random() * l.length), 1)[0]).map((r) => `<span><img src="${url(r + '.svg')}" alt=""></span>`).join(''); };
export const titled = (name) => LIST.some((x) => x.title === name);
export const known = (ref) => LIST.find((x) => x.ref === ref);
export const read = async (ref) => { const r = await fetch(url(ref + '.json')); if (!r.ok) throw new Error('library ' + ref); return r.json(); };

export function makeLibrary(use) {
  const box = document.createElement('dialog'); box.id = 'library'; box.setAttribute('aria-labelledby', 'library-t'); let made = false;
  const make = () => {
    made = true;
    box.innerHTML = `<div class="libtop"><h2 id="library-t">Shape library</h2><nav aria-label="Groups">${GROUPS.map((g, i) => `<button class="b" data-group="${i}">${g}</button>`).join('')}</nav><button class="b" data-close>Close</button></div><div class="libwall">${GROUPS.map((g, i) => `<section data-part-of="${i}"><h3>${g}</h3><div class="libgrid">${LIST.filter((x) => x.group === i).map((x) => `<button class="libone" data-ref="${x.ref}"><span class="libpic"><img loading="lazy" src="${url(x.ref + '.svg')}" alt=""></span><b>${x.title}</b><span>${x.use}</span><span class="hint">${x.story}</span></button>`).join('')}</div></section>`).join('')}</div>`;
  };
  document.body.append(box);
  box.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (e.target === box) { box.close(); return; } if (!b) return;
    if ('close' in b.dataset) box.close();
    else if (b.dataset.group) { const w = box.querySelector('.libwall'); w.scrollTo({ top: box.querySelector(`[data-part-of="${b.dataset.group}"]`).offsetTop - w.offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    else if (b.dataset.ref) { box.close(); use(b.dataset.ref); }
  });
  box.addEventListener('keydown', (e) => e.stopPropagation()); // the number keys jump to sections only when the window is closed
  return () => { if (!made) make(); box.showModal(); };
}
