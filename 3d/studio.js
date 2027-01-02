// The page that turns 2D into 3D: choose how, then change the sizes on a drawing that lies on the cut through the middle. A ready design opens here too, before it is used.
// It works on a copy of the design, so nothing outside changes before Done. Drawing and object always belong to the same calculation and are painted in the same frame.
import { FIRST, LIM, LIM3, edit, check, solidOf, sizesOf, keepSize } from '../app/design.js';
import { OBJECTS, GROUPS, ABOVE, CC0, isFoam, isRound, isAnimal, groupOf } from '../app/objects.js';
import { IDS, ANIMALS } from '../app/animals.js';
import { RECIPES, inGroup, solidFor, fewOf, cellsOf } from '../app/recipes.js';
import { rolled, room, spanIn, within, depthIn } from './job.js';
import { play } from './turning.js';
import { draw, plate, outline, measures, mm } from './drawing.js';

const KINDS = { flat: { t: 'Flat piece' }, ...GROUPS };
// what happens to the drawing: as a title, in a word, and in full
const SAYS = {
  flat: ['Give it height', 'Given height', 'Your drawing becomes a plate with a relief. It can also bend, like a bowl or a wave. Your cells and your outline stay as they are.'],
  animal: ['Make an animal', 'New cells', 'An animal needs cells that follow its body, so these are new. They keep your settings, such as the number of cells and the bar width.'],
  ball: ['Fill a ball with new cells', 'New cells', 'A ball needs cells in space, so these are new. They keep your settings, such as the number of cells and the bar width.']
};
for (const [k, { t, say }] of Object.entries(GROUPS)) SAYS[k] ||= [`Wrap it around a ${t.toLowerCase()}`, 'Wrapped', `${say} Your cells are placed anew, so that they close all around. Cells placed by hand stay as far as they fit. Flat piece brings your drawing back.`];
const LATE = ['above', 'many', 'strong', 'twist'], ROUND = 'M22 3A12 12 0 1 1 21.9 3Z', SEEN = [ROUND, 'M22 7Q40 7 40 15Q40 23 22 23Q4 23 4 15Q4 7 22 7Z', 'M15 3H29L36 15L29 27H15L8 15Z', 'M22 3Q26 3 27 6Q31 5 33 9Q31 12 34 15Q31 18 33 21Q31 25 27 24Q26 27 22 27Q18 27 17 24Q13 25 11 21Q13 18 10 15Q13 12 11 9Q13 5 17 6Q18 3 22 3Z', 'M22 11Q16 1 22 1Q28 1 22 11Q32 6 34 12Q35 17 24 15Q34 24 28 27Q23 29 22 18Q21 29 16 27Q10 24 20 15Q9 17 10 12Q12 6 22 11Z']; // what it looks like from above
const FRONT = -Math.PI / 2, SHOWN = 3500; // how long the extra lines stay, in ms
const near = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };

/** use: { hire(): a worker, makeViewer, dark(), picture(d, object): html of a picture, flat(d): html of the drawing, sheet(d, whole): its cells for the moving picture, forms: html of the forms, relief(d): what the surface adds, done(d) } */
export const makeStudio = (use) => {
  const box = document.createElement('dialog'); box.id = 'studio'; box.setAttribute('aria-labelledby', 'studio-t'); document.body.append(box);
  box.innerHTML = `<div class="libtop"><h2 id="studio-t"></h2><button class="b" data-cancel></button><button class="b go" data-done></button></div><div id="sbody"><div id="sobj" role="group" aria-label="How it becomes 3D"><p class="swhy">Your drawing is flat. Choose what turns it into 3D. You can come back and change this at any time.</p>${Object.entries(KINDS).map(([k, { t }]) => `<div class="sone"><button data-object="${k}"><span class="sway"><span class="s2d"></span><span class="sarrow" aria-hidden="true"></span><span class="xpic"><canvas aria-hidden="true"></canvas><span class="s3d"></span></span></span><b class="sdo">${SAYS[k][0]}</b><b class="sname">${t}</b><small class="sword">${SAYS[k][1]}</small><small class="ssay">${SAYS[k][2]}</small></button><button class="again" data-again="${k}" title="Play again" aria-label="Play again: ${SAYS[k][0]}"><svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M4.2 7.2A6.5 6.5 0 1 1 3.5 10.8M4 3V7.6H8.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button></div>`).join('')}</div>
    <div id="spic"><canvas id="sview" role="img" aria-label="The object with its measures. Drag to turn it"></canvas><svg id="sdraw" aria-hidden="true"></svg><p id="sbusy" role="status" hidden></p><div id="stools"><button class="b" data-whole aria-pressed="false">Whole object</button><div class="seg" role="group" aria-label="Zoom"><button data-szoom="0.8" aria-label="Zoom out">−</button><button data-szoom="1.25" aria-label="Zoom in">+</button></div><button class="b" data-front>Reset</button></div></div>
    <div id="sside"><p id="smore" hidden>Change what you like, or use it as it is. Cells, surface and colours can be changed in the menu afterwards.</p><div id="srows"></div><p class="hint" id="ssays"></p><p class="hint" id="show"></p><p class="hint" id="sfree">Yours to use in any way, also to sell. <a href="${CC0}" target="_blank" rel="noopener">Licence CC0</a></p></div></div>`;
  const $ = (q) => box.querySelector(q), all = (q) => box.querySelectorAll(q), svg = $('#sdraw'), pic = $('#spic');
  // d: the copy that is changed. shown: what the last calculation made of it, { d, deep, size }. on: the size that is touched
  let d = null, was = null, deep = null, shown = null, view = null, worker = null, on = '', help = false, helpT = 0, busyT = 0, busy = false, wish = false, first = 0, run = 0, whole = false, fresh = true, held = false, grab = null, moved = false, ready = null, stops = [];
  const s = () => solidOf(d), object = () => s().object, group = () => groupOf(s()), recipe = () => RECIPES.find((r) => r.id === s().made), net = () => s().net === 'open' && !isFoam(object());

  // ---- the sizes: id, name, from, to, step, unit ----
  const rows = () => {
    const o = object(); if (o === 'flat') return [['w', 'Width', LIM.w[0], 400, 1], ['h', 'Height', LIM.h[0], 400, 1], ['floor', 'Floor', LIM3.floor[0], 10, 0.1], ['edge', 'Raised rim', LIM3.edge[0], 40, 0.5], ['bent', 'Bend', LIM3.bent[0], 60, 0.5], ...(s().high === 'level' ? [] : [['climb', 'Climb', LIM3.climb[0], 60, 0.5]])];
    const l = OBJECTS[o].dims.map(([k, t, a, b, , unit, step = 1]) => [k, t, a, b, step, unit]); if (isFoam(o)) return l;
    l.push(['wall', 'Thickness', LIM3.wall[0], 8, 0.1]); if (net() && !OBJECTS[o].rooms) { const q = spanIn(s(), deep); l.push(['twin', 'Depth', q?.[0] || 0, Math.max(0, q?.[1] ?? Math.floor(room(d) * 2) / 2), 0.5]); } return l;
  };
  const far = (k, b) => object() === 'flat' ? (LIM[k] || LIM3[k])[1] : k === 'wall' ? LIM3.wall[1] : b; // what can be typed
  const value = (k, e = d, q = deep) => { const s = solidOf(e); return s.object === 'flat' ? k in LIM ? e[k] : s[k] : k === 'wall' ? s.wall : k === 'twin' ? depthIn(e, q) : sizesOf(s)[k]; };
  const name = (k) => rows().find((l) => l[0] === k)?.[1] || '';
  const change = (patch) => {
    let n = s(), out = {};
    for (const [k, , a, b, step] of rows()) if (k in patch) {
      const v = +Math.min(far(k, b), Math.max(a, Math.round(patch[k] / step) * step)).toFixed(2);
      if (object() !== 'flat') n = k === 'wall' || k === 'twin' ? { ...n, [k]: v } : { ...n, dims: { ...n.dims, [object()]: { ...sizesOf(n), [k]: v } } };
      else if (k in LIM) { out = { ...out, [k]: v }; if (d.lock) { const other = k === 'w' ? 'h' : 'w'; out[other] = +Math.min(LIM[other][1], Math.max(LIM[other][0], d[other] * v / d[k])).toFixed(2); } } else n = { ...n, [k]: v };
    }
    d = edit(d, { ...out, solid: n }); values(); shape();
  };

  // ---- the calculation: one at a time, and only the newest wish waits. Until it is done, the old drawing stays with the old object ----
  const shape = async () => {
    wish = true; if (busy) return; busy = true; const me = run;
    busyT = setTimeout(() => { $('#sbusy').textContent = 'Calculating'; $('#sbusy').hidden = false; }, 900);
    while (wish && me === run) {
      wish = false; const n = d;
      try {
        const m = await (worker ||= use.hire()).ask('shape', { design: { ...n, solid: { ...solidOf(n), stand: false } }, dark: use.dark() }); if (me !== run) break; clearTimeout(busyT); $('#sbusy').hidden = true;
        if (solidOf(n).object !== object()) continue; // another one was chosen in the meantime
        deep = m.deep || null; if (fresh) view.hold(0); const size = view.show(m); shown = { d: n, deep, size }; planes(); if (fresh) { fresh = false; front(); } else settle(); values(); view.draw();
      } catch (e) { console.error(e); if (me === run) { $('#sbusy').textContent = e.message; $('#sbusy').hidden = false; } }
    }
    clearTimeout(busyT); busy = false; if (wish && me !== run) shape();
  };

  // ---- the picture ----
  const sizes = () => { const t = solidOf(shown.d), flat = t.net !== 'open' && !isFoam(t.object); return { ...sizesOf(t), wall: t.wall, twin: flat || isFoam(t.object) ? 0 : depthIn(shown.d, shown.deep), became: shown.deep?.became || 'net' }; };
  const largest = () => Math.max(...shown.size), narrow = () => pic.clientWidth < 560;
  const aim = (az, el) => view.frame([az, el], solidOf(shown.d).object === 'flat' ? 0.8 : narrow() ? 0.76 : 0.86, solidOf(shown.d).object !== 'flat' && narrow() ? 8 : 0);
  const front = () => { if (!shown) return; const flat = solidOf(shown.d).object === 'flat'; moved = false; if (isAnimal(solidOf(shown.d).object)) return aim(FRONT + 1, 0.25); aim(flat ? ready?.look?.[0] ?? -1.2 : FRONT + 0.35, flat ? ready?.look?.[1] ?? 0.75 : 0.3); };
  // the scale stays while a size changes, and only fits again when nobody is pulling and the object has become far too large or small
  const settle = () => { if (!shown || held || grab) return; const q = largest() / view.span; if (q > 1.15 || q < 0.6) { const { az, el } = view.eye(); aim(az, el); } };
  /** with an even number of rooms the middle is a wall, so the cut goes through the room in front of it */
  const beside = () => { const m = sizes(); return m.ny % 2 === 0 ? -(m.ry + m.thin) / 2 : 0; };
  const planes = () => view.cut(shown && solidOf(shown.d).object !== 'flat' && !isAnimal(solidOf(shown.d).object) && !whole ? { axis: 'y', side: 1, mid: true, off: beside() } : null);
  // called in the frame in which the object was painted
  const paint = () => {
    const W = pic.clientWidth; if (!shown || fresh || !W) { svg.innerHTML = ''; return; } const o = solidOf(shown.d).object, at = view.at;
    if (o === 'flat') { svg.innerHTML = plate(at, { w: shown.d.w, h: shown.d.h, t: shown.size[2] }, !help ? '' : ['w', 'h'].includes(on) ? on : 't'); return; }
    if (isAnimal(o)) { svg.innerHTML = ''; return; } // nothing of an animal is measured along a line
    const eye = view.eye(), u = [-Math.sin(eye.az), Math.cos(eye.az)];
    svg.innerHTML = draw({ o, m: sizes(), P: whole ? null : (x, z) => at(x, beside(), z), F: (x, z) => at(x * u[0], x * u[1], z), ring: (r, a, z) => at(r * Math.cos(a), r * Math.sin(a), z), eye, on, help, gap: view.span * 0.07, W, name, full: !narrow() });
  };
  const touch = (k) => { if (!k) return; on = k; help = true; clearTimeout(helpT); if (!grab && !held) helpT = setTimeout(() => { help = false; view?.draw(); }, SHOWN); all('.r').forEach((e) => e.classList.toggle('on', e.dataset.row === on)); view?.draw(); };
  const spot = (e) => { const b = pic.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  const dotAt = (p, r) => { let best = null, far = r; for (const e of all('.dhit')) { const l = Math.hypot(e.getAttribute('cx') - p[0], e.getAttribute('cy') - p[1]); if (l < far) { far = l; best = e.dataset.hold; } } return best; };
  const lineAt = (p) => { let best = null, far = 14; for (const e of all('.dtap')) { const q = e.getAttribute('d').match(/-?[\d.]+/g).map(Number), l = near(p, q.slice(0, 2), q.slice(2)); if (l < far) { far = l; best = e.dataset.pick; } } return best; };
  let down = null;
  pic.addEventListener('pointerdown', (e) => {
    if (grab) { e.stopPropagation(); return; } if (e.target.closest('button') || !shown) return; const p = spot(e), k = e.button === 0 && dotAt(p, e.pointerType === 'mouse' ? 14 : 26); down = { p, id: e.pointerId }; if (!k) return;
    const q = view.back(...p), h = measures(object(), sizes())[k]?.hold[0]; if (!q || !h) return; e.stopPropagation(); e.preventDefault(); grab = { k, id: e.pointerId, x: h[0] - q[0], z: h[1] - q[1] }; try { pic.setPointerCapture(e.pointerId); } catch { /* the finger is gone again */ } touch(k);
  }, true);
  pic.addEventListener('pointermove', (e) => {
    if (!grab) { if (e.pointerType === 'mouse' && !e.buttons && shown) { const p = spot(e); $('#sview').style.cursor = dotAt(p, 14) ? 'move' : lineAt(p) ? 'pointer' : ''; } return; }
    e.stopPropagation(); if (e.pointerId !== grab.id) return; const q = view.back(...spot(e)); if (q) change(measures(object(), sizes())[grab.k].hold[1](Math.max(0.1, q[0] + grab.x), Math.max(1, q[1] + grab.z)));
  }, true);
  const up = (e) => {
    if (grab) { if (e.pointerId !== grab.id) return; const { k } = grab; grab = null; down = null; touch(k); settle(); return; }
    if (down && e.type === 'pointerup' && e.pointerId === down.id) { const p = spot(e); if (Math.hypot(p[0] - down.p[0], p[1] - down.p[1]) < 5) touch(lineAt(p)); } down = null;
  };
  for (const n of ['pointerup', 'pointercancel']) pic.addEventListener(n, up, true);
  new ResizeObserver(() => { if (!view || !box.open) return; const e = shown && !fresh && view.eye(); view.size(); if (e) aim(e.az, e.el); }).observe(pic);

  // ---- the sliders ----
  const values = () => {
    if (isRound(object())) { const m = sizesOf(s()); for (const [k, off] of [['out', !m.rings], ['many', m.above < 2], ['strong', !m.above], ['twist', !m.above]]) { const e = $(`[data-row=${k}]`); if (e) e.hidden = off; } all('[data-above]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.above === m.above)); all('[data-start]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.start === s().made)); }
    for (const [k, , a, b] of rows()) { const e = $(`[data-size="${k}"]`), n = $(`[data-type="${k}"]`), v = value(k); if (!e) continue; e.min = a; e.max = Math.max(b, v); e.value = v; if (document.activeElement !== n) { n.value = mm(v); n.classList.remove('bad'); } }
    beasts(); extras(); cells(); const o = object(), now = deep?.became, t = net() ? depthIn(d, deep) : 0; $('#ssays').textContent = o === 'flat' ? 'The outline is chosen in the menu, under 2D into 3D.' : OBJECTS[o].rooms ? (() => { const m = sizesOf(s()), all = (n, k) => mm(n * k + (n - 1) * m.thin + 2 * s().wall); return `${m.nx * m.ny} rooms of ${mm(m.rx)} × ${mm(m.ry)} mm. From outside ${all(m.nx, m.rx)} × ${all(m.ny, m.ry)} mm.`; })() : isAnimal(o) ? ofAnimal() : o === 'ball' ? 'Skin is how thick the net on the outside is. The ball has no flat foot, so print it with supports or a raft.' : !net() ? `The wall is closed.${s().net === 'hollows' ? '' : ` ${s().net === 'pebbles' ? 'The stones' : 'The bars'} stand out of it, so the whole object is up to ${mm(2 * s().puff)} mm wider than these measures.`}` : now === 'foam' ? `The wall is foam, ${mm(t + 2 * s().wall)} mm thick.` : now === 'double' ? `The wall is two nets, ${mm(t)} mm apart.` : s().inside === 'auto' && room(d) < 1 ? 'The wall is one net. There is no room behind it.' : 'The wall is one net. Depth puts more behind it.';
  };
  // an animal: what it turns into, its disk, and what to know about this one
  const beasts = () => {
    if (!isAnimal(object())) return; const m = sizesOf(s()); all('[data-start]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.start === 'animal/' + IDS[m.animal])); all('[data-into]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.into === (m.to === m.animal || !m.turn ? m.animal : m.to)));
    all('[data-tag]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.tag === m.tag)); for (const [k, off] of [['turn', m.to === m.animal], ['tagw', !m.tag], ['tagh', !m.tag]]) $(`[data-row=${k}]`).hidden = off;
    const b = deep?.body; $('#stag').textContent = !m.tag ? 'A flat, closed disk on the ground, so that a tag can be stuck under the animal.' : !b ? '' : b.pieces > 1 ? 'The disk does not touch the animal. Make the disk wider or the animal smaller.' : b.bare > 50 ? 'This animal is smaller than the disk, so the disk sticks out around it. Make the animal larger if you want to hide it.' : `The disk is ${mm(m.tagw)} mm wide and closed. A tag of up to ${mm(m.tagw - 5)} mm fits under it with some margin.`;
  };
  const ofAnimal = () => { const b = deep?.body, z = shown && isAnimal(solidOf(shown.d).object) && shown.size; return `${z ? `${z.map((v) => mm(Math.round(v))).join(' × ')} mm. ` : ''}${!b ? '' : b.openings ? `${b.openings} openings. It is hollow inside.` : 'Closed and solid. Your slicer fills it.'}${b?.pieces > 1 ? ' Some parts do not touch each other.' : ''}`; };
  const beast = (l) => { const of = (...k) => l.filter((x) => k.includes(x[0])).map((x) => x[1]).join(''), pick = (what, t, list) => `<div class="seg" role="group" aria-label="${t}">${list.map(([v, n]) => `<button data-${what}="${v}">${n}</button>`).join('')}</div>`; return `${starts()}<h3>From closed to fully Voronoi</h3>${of('open')}<h3>Turns into</h3><div class="looks n4 sinto" role="group" aria-label="Turns into">${IDS.map((id, i) => `<button class="t" data-into="${i}">${ANIMALS[id].t}</button>`).join('')}</div>${of('turn')}<h3>Size and style</h3>${of('size', 'head', 'round')}<details class="smany"><summary>More sizes</summary>${of('legs', 'ears', 'skin')}</details><h3>Disk for an NFC tag</h3>${pick('tag', 'Disk for an NFC tag', [[0, 'Off'], [1, 'On']])}${of('tagw', 'tagh')}<p class="hint" id="stag"></p>`; };
  // what the last change did to the cells of a vase or a lamp shade
  const cells = () => {
    if (!d.flat) return; const { dense } = s(), n = d.pts.length, k = n - first; all('[data-dense]').forEach((b) => b.setAttribute('aria-pressed', (b.dataset.dense === 'yes') === !!dense));
    const t = `${n} cells, ${k ? `${Math.abs(k)} ${k > 0 ? 'added' : 'removed'}` : 'none added or removed'}. ${!dense ? 'With another size they stretch.' : n >= LIM.count[1] ? 'More are not possible.' : (d.skin || d.follow) && !d.edited ? 'Another size places the pattern anew, with cells as large as now.' : 'With another size some are added or go, and the others stay.'}`; if ($('#scells').textContent !== t) $('#scells').textContent = t;
  };
  // a flat piece: how it bends, and where its height comes from
  const extras = () => {
    if (object() !== 'flat') return; const t = s(); all('[data-form]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.form === t.form)); const e = $('[data-row=bent]'); e.classList.toggle('off', t.form === 'flat'); e.inert = t.form === 'flat';
    $('#stotal').textContent = shown && solidOf(shown.d).object === 'flat' ? `${mm(shown.size[2])} mm` : ''; $('#sfrom').textContent = `From the floor, the rim${t.high === 'level' ? ' and the bend' : ', the bend and the climb'} here, and from ${use.relief(d)}, which you set under Surface in the menu.`;
  };
  // the recipes of a group, as pictures with the cells of the user
  const starts = () => `<h3>Start from</h3><div class="looks n4 sforms" role="group" aria-label="Form to start from">${inGroup(group()).map((r) => `<button class="t" data-start="${r.id}"><span class="sf"></span>${r.t}</button>`).join('')}</div>`;
  const startPics = () => { const from = was, me = run, g = group(), { net, small, wall, puff } = s(); all('[data-start]').forEach((b) => use.picture(fit(from, RECIPES.find((r) => r.id === b.dataset.start)), { ...solidFor(RECIPES.find((r) => r.id === b.dataset.start)), net, small, wall, puff, twin: 0 }).then((h) => { if (me === run && group() === g) b.querySelector('.sf').innerHTML = h; }).catch(console.error)); };
  const above = () => `<h3>Seen from above</h3><div class="looks n5" role="group" aria-label="What it looks like from above">${ABOVE.map((t, i) => `<button class="t" data-above="${i}"><svg viewBox="0 0 44 30" aria-hidden="true"><path d="${SEEN[i]}" fill="currentColor"/></svg>${t}</button>`).join('')}</div>`;
  const line = ([k, t, a, b, step, unit]) => k === 'above' ? '' : `<div class="r" data-row="${k}"><label for="s-${k}">${t}${unit ? `, ${unit}` : ''}</label><input type="range" id="s-${k}" data-size="${k}" min="${a}" max="${b}" step="${step}"><input class="n" data-type="${k}" inputmode="decimal" autocomplete="off" aria-label="${t}, exact value"></div>`;
  const side = () => {
    const l = rows().map((x) => [x[0], line(x)]), of = (...k) => l.filter((x) => k.includes(x[0])).map((x) => x[1]).join(''), climb = of('climb'), few = isRound(object()) ? fewOf(recipe(), group()) : [];
    if (isAnimal(object())) { $('#srows').innerHTML = beast(l); values(); startPics(); return; }
    $('#srows').innerHTML = object() !== 'flat' ? (isRound(object()) ? `${starts()}<h3>Size</h3>${of(...few, 'wall', 'twin')}<details class="smany"><summary>More sizes</summary>${l.filter((x) => ![...LATE, ...few, 'wall', 'twin'].includes(x[0])).map((x) => x[1]).join('')}</details>${OBJECTS[object()].rooms ? '' : above() + of(...LATE)}` : l.map((x) => x[1]).join('')) + (isRound(object()) ? `<h3>When the size changes</h3><div class="seg" role="group" aria-label="What the cells do when the size changes"><button data-dense="no">Same cells</button><button data-dense="yes">Same cell size</button></div><p class="hint" id="scells" role="status"></p>` : '') : `${of('w', 'h', 'floor', 'edge')}<h3>Form</h3>${use.forms}${of('bent')}${climb}<p class="hint">${climb ? 'Form, Bend and Climb are also in the menu, under Form and Highest place. They are' : 'Form and Bend are also in the menu, under Form. They are'} the same settings, so a change here shows there too.</p><div class="r" id="stotalrow"><span>Total height</span><output id="stotal"></output></div><p class="hint" id="sfrom"></p>`; values(); if (isRound(object())) startPics();
  };
  $('#sside').addEventListener('input', (e) => {
    const { size, type } = e.target.dataset; if (size) { held = true; change({ [size]: +e.target.value }); touch(size); }
    else if (type) { const v = parseFloat(e.target.value.replace(',', '.')), [, , a, b, step] = rows().find((l) => l[0] === type), ok = v >= a && v <= far(type, b); e.target.classList.toggle('bad', !ok); if (ok) { change({ [type]: Math.round(v / step) * step }); touch(type); } }
  });
  $('#sside').addEventListener('change', (e) => { if (!e.target.dataset.size) return; held = false; touch(e.target.dataset.size); if (!busy) settle(); });
  $('#sside').addEventListener('focusin', (e) => { const k = e.target.dataset.size || e.target.dataset.type; if (k) touch(k); });
  $('#sside').addEventListener('focusout', () => values());

  // ---- choosing ----
  const split = (yes) => {
    $('#sbody').classList.toggle('split', yes); const done = $('[data-done]'); done.hidden = !yes; done.textContent = ready ? 'Use this design' : 'Done'; $('[data-cancel]').textContent = ready ? 'Back to all designs' : 'Cancel'; box.classList.toggle('sready', !!ready); $('#smore').hidden = !ready;
    $('#studio-t').textContent = ready ? ready.title : 'Turn 2D into 3D'; $('#show').textContent = ready || object() === 'flat' ? '' : `${recipe()?.note || GROUPS[group()].note || ''} ${SAYS[group()][2]}`.trim(); all('[data-object]').forEach((b) => b.setAttribute('aria-pressed', yes && b.dataset.object === group())); if (yes) $('#sobj [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const enter = () => {
    first = d.pts.length; split(true); on = ['low', 'w', 'rx'].find((k) => OBJECTS[object()]?.dims.some((x) => x[0] === k)) || 'w'; help = false; fresh = true; shown = null; grab = null; held = false; $('[data-whole]').hidden = object() === 'flat' || isAnimal(object()); $('#sfree').hidden = object() === 'flat'; svg.innerHTML = ''; side(); all('.r').forEach((e) => e.classList.toggle('on', e.dataset.row === on && object() !== 'flat'));
    if (!view) { view = use.makeViewer($('#sview')); view.after(paint); } view.dark(use.dark()); view.size(); shape();
  };
  // a recipe with its sizes and its wall. It also brings as many cells as suit it, as long as nobody has chosen cells
  const suits = (e, r) => { const own = was.edited || was.skin || was.lib || was.follow || was.density !== 'even' || was.count !== FIRST.count, gap = r && GROUPS[r.id.split('/')[0]].gap; return { ...(r && !own && e.count !== cellsOf(r) && { count: cellsOf(r) }), ...(gap && was.gap === FIRST.gap && { gap }) }; };
  // the design for the picture of an animal, which has cells of its own. Kept, so that the same picture is only made once
  const fits = new WeakMap(), fit = (e, r) => { if (!r || !isAnimal(solidFor(r).object)) return e; const p = suits(e, r), k = JSON.stringify(p); if (!fits.has(e)) fits.set(e, {}); return fits.get(e)[k] ||= edit(e, p); };
  const take = (solid) => { const r = RECIPES.find((x) => x.id === solid.made); d = edit(d, { ...suits(d, r), solid: { ...s(), ...solid, dims: { ...s().dims, ...solid.dims } } }); };
  // the wall that an object starts with. The design keeps its own wall on the object that it has already
  const made = (from, g) => { const old = solidOf(from), { net, small, wall, puff } = old, [r] = inGroup(g); return groupOf(old) === g ? old : { net, small, wall, puff, ...(r ? solidFor(r) : { ...GROUPS[g]?.start, object: GROUPS[g]?.of || g, made: null }) }; };
  const pictures = () => {
    const from = d, me = run, flat = use.flat(from); for (const b of all('[data-object]')) { const id = b.dataset.object; b.querySelector('.s2d').innerHTML = id === 'ball' ? '<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="30" r="24" fill="none" stroke="currentColor" stroke-dasharray="4 4"/></svg>' : flat; b.querySelector('.s3d').innerHTML = ''; use.picture(id === 'animal' && groupOf(solidOf(from)) !== id ? fit(from, inGroup(id)[0]) : from, made(from, id)).then((h) => { if (me === run) b.querySelector('.s3d').innerHTML = h; }).catch(console.error); }
  };
  const turn = (b, wait, asked) => { const id = b.dataset.object, { cells, ratio } = use.sheet(was, id === 'flat'); return play(b.querySelector('canvas'), id, cells, ratio, wait, asked); };
  const show = () => { stops.forEach((f) => f()); stops = [...all('[data-object]')].map((b, i) => turn(b, i * 250)); };
  for (const [i, b] of [...all('[data-object]')].entries()) b.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'mouse' || $('#sbody').classList.contains('split') || !b.querySelector('.made')) return; stops[i]?.(); stops[i] = turn(b, -350); });
  box.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.again) { const l = [...all('[data-object]')], i = l.findIndex((o) => o.dataset.object === x.again); stops[i]?.(); stops[i] = turn(l[i], -350, true); }
    else if (x.form) { help = true; d = edit(d, { solid: { ...s(), form: x.form } }); side(); touch('bent'); shape(); }
    else if (x.dense) { d = keepSize(d, x.dense === 'yes'); values(); }
    else if (x.object) { if (x.object === group() && $('#sbody').classList.contains('split')) return; deep = null; take(made(was, x.object)); enter(); }
    else if (x.start && isAnimal(object())) { const r = RECIPES.find((q) => q.id === x.start), { animal } = r.dims; take({ ...s(), made: r.id, dims: { animal: { ...sizesOf(s()), animal, to: animal, turn: 0 } } }); fresh = true; side(); shape(); }
    else if (x.into) { const m = sizesOf(s()), to = +x.into; change({ to, turn: to === m.animal ? 0 : to === m.to && m.turn ? m.turn : 50 }); }
    else if (x.tag) change({ tag: +x.tag });
    else if (x.start) { take(solidFor(RECIPES.find((r) => r.id === x.start))); fresh = true; side(); shape(); }
    else if (x.above) { change({ above: +x.above }); }
    else if ('cancel' in x) box.close(); else if ('done' in x) { const n = check(d); box.close(); if (n && ready) ready.use(n); else if (n && d !== was) use.done(n); }
    else if ('whole' in x) { whole = !whole; b.setAttribute('aria-pressed', whole); planes(); } else if (x.szoom) view?.zoom(+x.szoom); else if ('front' in x) front();
  });
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.matches?.('.n')) e.target.blur(); });
  box.addEventListener('close', () => { run++; stops.forEach((f) => f()); clearTimeout(helpT); clearTimeout(busyT); $('#sbusy').hidden = true; });
  return { /** design: what is changed. now: what the last shape said about its depth. from: a ready design, { title, look, use(d) } */
    open(design, now, from = null) { run++; ready = from; d = was = design; deep = now; whole = false; $('[data-whole]').setAttribute('aria-pressed', false); box.showModal(); pictures(); if (ready || rolled(d)) enter(); else { split(false); show(); } }, get state() { return { d, shown, on, help, view, busy }; } };
};
