// Choosing by picture: Pattern, Shape and Ready designs. The section in the panel teases with small pictures,
// and each opens a page over the whole screen, whose pictures show the design of the user with that choice.
import { GROUPS, LIST } from './library/list.js';
import { SKINS, skinOf } from '../engine/skins.js';
import { ico } from './icons.js';
import { GROUPS as OF, groupOf, nameOf } from './objects.js';
const url = (name) => new URL('library/' + name, import.meta.url), shapes = () => import('./library/shapes.js').then((m) => m.SHAPES);
export const titled = (name) => ['Flower', 'Ring', 'Panel with holes'].includes(name) || LIST.some((x) => x.title === name);
export const known = (ref) => LIST.find((x) => x.ref === ref);
export const read = async (ref) => { const r = await fetch(url(ref + '.json')); if (!r.ok) throw new Error('library ' + ref); return r.json(); };

// the four outlines that need no file: id, title, icon, what it is, a use
export const SIMPLE = [
  ['rect', 'Box', 'M3 6H29V22H3Z', 'Four straight sides, in any size.', 'Panels, trays, coasters and doors.'], ['round', 'Round', 'M16 4a12 10 0 1 0 .01 0Z', 'A circle or an oval.', 'Trivets, clock faces and lids.'],
  ['arch', 'Arch', 'M4 24V14a12 10 0 0 1 24 0V24Z', 'A round top on a straight base.', 'Window pictures, mirrors and lanterns.'], ['leaf', 'Leaf', 'M2 14Q16 -4 30 14Q16 32 2 14Z', 'Two curves with two tips.', 'Pendants, earrings and place cards.']
];
export const shapeName = (d) => d.flat ? `${OF[groupOf(d.solid)].t} laid flat` : d.shape === 'custom' ? d.custom.name : SIMPLE.find((x) => x[0] === d.shape)[1];
const bodyName = (d) => d.solid && groupOf(d.solid) !== 'flat' ? nameOf(d.solid) : undefined;
const cellsName = (d) => d.skin ? skinOf(d.skin).t : 'Free cells';
export const chosen = (d) => `${cellsName(d)}, ${shapeName(d)}`;
const USE = {
  giraffe: 'Trays, phone cases, or an inlay in two kinds of wood.', turtle: 'Coasters and magnets. The small plates make a border by themselves.', crocodile: 'Straps, bookmarks and long panels. Long shapes show the rows best.',
  fish: 'Bathroom panels, mobiles and wall tiles.', dragonfly: 'Thin, clear acrylic for a window. The veins are fine, so cut it with a laser.', mud: 'Table tops and wall panels with a natural look.',
  honey: 'Shelves, trivets and covers for vents, where every opening should be the same.', pebbles: 'Trivets and garden signs. The soft corners suit a milling tool.', basalt: 'Puzzles and mosaics. The thin gaps lose little material.',
  foam: 'Lamp shades, with large and tiny spots of light.', glass: 'Coloured acrylic or transparent paper in a dark frame.', shatter: 'Posters and covers, where the eye should go to one point.', terrazzo: 'Stickers, posters and coasters with loose chips.'
};
const KINDS = {
  pattern: ['Pattern', 'Cells and colours', (d, solid) => solid && bodyName(d) ? `Each picture is your ${bodyName(d)} with other cells and colours. Its form and size stay.` : `Each picture is your outline, ${shapeName(d)}, with other cells and colours. Outline and size stay.`],
  shape: ['Shape', 'Another outline', (d) => d.flat ? `Only a flat piece has an outline. Choosing one here ends the wrapping around the ${bodyName(d)}, and Undo brings it back.` : `Each picture is another outline with your cells: ${cellsName(d)}. They are placed anew for each one.`],
  ready: ['Ready designs', 'Replace everything', () => 'A ready design replaces everything: outline, size, cells and colours. Undo brings your design back.']
};
const TAKE = [['both', 'Cells and colours'], ['cells', 'Only cells'], ['colours', 'Only colours']];

// ---- the section in the panel: four small pictures each, for patterns and the ready designs in 2D others on each visit ----
const some = (l, n = 4) => { const c = [...l]; return Array.from({ length: n }, () => c.splice(Math.floor(Math.random() * c.length), 1)[0]); };
export const chooser = (k, name = KINDS[k][0], tease = KINDS[k][1]) => `<button class="choose" data-choose="${k}"><span class="chtext"><b>${name}</b><span>${tease}</span></span><span class="minis" id="minis-${k}" aria-hidden="true"></span></button>`;
export const section = Object.keys(KINDS).map((k) => chooser(k)).join('');
// square(id) draws a pattern in a plain square
// ready: the four small pictures for the ready designs in 3D, always the same
export const teaser = async ($, square, ready) => {
  const put = (k, l) => { $('minis-' + k).innerHTML = l.map((x) => `<span>${x}</span>`).join(''); }, pats = some(['giraffe', 'turtle', 'crocodile', 'fish', 'honey', 'pebbles', 'glass', 'mud']);
  const draw = () => put('pattern', pats.map(square)); draw(); addEventListener('themepick', draw); // the frame has another colour in the dark
  put('ready', ready || some(['A01', 'A02', 'A03', 'A04', 'P01', 'P05', 'H05', 'H06', 'H08', 'H11', 'H12']).map((r) => `<img src="${url(r + '.svg')}" alt="">`)); // read well when tiny
  put('shape', SIMPLE.map((x) => ico(x[2], 32, 28, 1)));
  try { const l = await shapes(); put('shape', ['A01', 'A05', 'A04', 'H06'].map((r) => outline(l.find((x) => x.ref === r)))); } catch (e) { console.error(e); } // the simple ones stay
};
const outline = (x) => `<svg viewBox="-1 -1 ${x.w + 2} ${x.h + 2}" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${x.path}"/></svg>`;

/** use: { now() gives the design; pattern(id, take), simple(id), shape(ref, title), design(ref) choose; drawPattern(id, take), drawSimple(id), drawShape(ref, title) give a picture on the design of the user; own() imports a file; many: pictures at the same time;
    ready: other ready designs, as { groups, list, pic(id), take: [[id, name, sentence]], open(id, close): shows one before it is taken, draw(id) for the takes after the first } } */
export function makeLibrary(use) {
  const box = document.createElement('dialog'); box.id = 'library'; box.setAttribute('aria-labelledby', 'library-t'); document.body.append(box);
  let kind = 'pattern', take = 'both', part = 0, run = 0; const own = use.ready; const $ = (q) => box.querySelector(q);
  const card = (x) => `<button class="libone${x.on ? ' now' : ''}" data-${x.kind}="${x.id}" data-title="${x.t}"${x.on ? ' aria-current="true"' : ''}><span class="libpic">${x.pic || ''}</span><span class="libtext"><b>${x.t}</b>${x.use ? `<span>${x.use}</span>` : ''}${x.how ? `<span class="hint">${x.how}</span>` : ''}</span></button>`;
  const grid = (l) => `<div class="libgrid">${l.map(card).join('')}</div>`;
  // the pictures in view first, the others when somebody scrolls near them. use.many: how many at the same time
  const fill = (list, draw) => {
    const me = run, wall = $('.libwall'), pics = [...box.querySelectorAll('.libpic')].slice(0, list.length), left = new Set(pics.keys()), on = () => me === run && box.open;
    const next = () => { const { top, height } = wall.getBoundingClientRect(); let best, least = height; for (const i of left) { const r = pics[i].getBoundingClientRect(), off = Math.max(0, r.top - top - height, top - r.bottom); if (off < least) { least = off; best = i; } } return best; };
    const work = async () => { while (on() && left.size) { const i = next(); if (i === undefined) { await new Promise((ok) => wall.addEventListener('scroll', ok, { once: true })); continue; } left.delete(i); try { const pic = await draw(list[i]); if (me === run) pics[i].innerHTML = pic; } catch (e) { console.error(e); } await new Promise((ok) => setTimeout(ok)); } };
    for (let k = 0; k < (use.many || 1); k++) work();
  };
  const FILL = {
    pattern: (d) => {
      const l = SKINS.map((x) => ({ kind: 'skin', id: x.id, t: x.t, use: USE[x.id], how: x.how, on: d.skin === x.id }));
      $('#libbody').innerHTML = `<div class="seg libtake" role="group" aria-label="What to take from a pattern">${TAKE.map(([k, name]) => `<button data-take="${k}" aria-pressed="${k === take}">${name}</button>`).join('')}</div>${grid(l)}`; fill(l, (x) => use.drawPattern(x.id, take));
    },
    shape: async (d) => {
      const me = run, l = SIMPLE.map(([id, t, icon, how, for_]) => ({ kind: 'simple', id, t, use: for_, how, pic: ico(icon, 32, 28, 1), on: d.shape === id })); let failed = '';
      try { l.push(...(await shapes()).map((x) => ({ kind: 'shape', id: x.ref, t: x.title, use: known(x.ref).use, pic: outline(x), on: d.shape === 'custom' && d.custom.name === x.title }))); } catch (e) { console.error(e); failed = '<p class="libsay">The other shapes could not be loaded. Check your connection and open this page again.</p>'; }
      if (me !== run) return; $('#libbody').innerHTML = `${use.own ? '<button class="b dash" data-own>Import your own SVG</button>' : ''}${failed}${grid(l)}`; fill(l, (x) => x.kind === 'simple' ? use.drawSimple(x.id) : use.drawShape(x.id, x.t));
    },
    ready: (d) => {
      const groups = own ? own.groups : GROUPS, all = own ? own.list.map((x) => ({ kind: 'ref', ...x, pic: part ? '' : `<img loading="lazy" src="${own.pic(x.id)}" alt="">` })) : LIST.map((x) => ({ kind: 'ref', id: x.ref, t: x.title, group: x.group, use: x.use, how: x.story, pic: `<img loading="lazy" src="${url(x.ref + '.svg')}" alt="">`, on: d.lib === x.ref })), of = (i) => all.filter((x) => x.group === i);
      $('#libbody').innerHTML = `${own ? `<div class="seg libtake" role="group" aria-label="What to take from a ready design">${own.take.map(([, name], k) => `<button data-part="${k}" aria-pressed="${k === part}">${name}</button>`).join('')}</div>` : ''}<nav aria-label="Groups">${groups.map((g, i) => `<button class="b" data-group="${i}">${g}</button>`).join('')}</nav>${groups.map((g, i) => `<section data-part-of="${i}"><h3>${g}</h3>${grid(of(i))}</section>`).join('')}`;
      if (own && part) fill(groups.flatMap((g, i) => of(i)), (x) => own.draw(x.id));
    }
  };
  const show = () => {
    run++; const d = use.now(), [name, , say] = KINDS[kind]; box.dataset.kind = kind; box.dataset.live = own && (kind !== 'ready' || part) ? 'yes' : '';
    box.innerHTML = `<div class="libtop"><h2 id="library-t">${name}</h2><button class="b" data-close>Close</button></div><div class="libwall"><p class="libsay">${kind === 'ready' && own ? own.take[part][2] : say(d, !!own)}</p><div id="libbody"></div></div>`; FILL[kind](d);
  };
  box.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if ('close' in x) box.close();
    else if (x.take) { take = x.take; show(); $(`[data-take=${take}]`).focus(); }
    else if (x.part) { part = +x.part; show(); $(`[data-part="${part}"]`).focus(); }
    else if (x.group) { const w = $('.libwall'); w.scrollTo({ top: $(`[data-part-of="${x.group}"]`).offsetTop - w.offsetTop, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
    else if (x.ref && own?.open && !part) own.open(x.ref, () => box.close()); // it is looked at first, and this page waits behind it
    else { box.close(); if ('own' in x) use.own(); else if (x.ref) use.design(x.ref, own && own.take[part][0]); else if (x.shape) use.shape(x.shape, x.title); else if (x.simple) use.simple(x.simple); else if (x.skin) use.pattern(x.skin, take); }
  });
  box.addEventListener('close', () => { run++; });
  box.addEventListener('keydown', (e) => e.stopPropagation()); // the number keys jump to sections only when the page is closed
  return (to) => { kind = to; box.showModal(); show(); $('[data-close]').focus(); };
}
