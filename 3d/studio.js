// The page for the object: choose one, then change its sizes on a drawing that lies on the cut through its middle.
// It works on a copy of the design, so nothing outside changes before Done. Drawing and object always belong to the same calculation and are painted in the same frame.
import { LIM, LIM3, edit, check, solidOf, sizesOf } from '../app/design.js';
import { OBJECTS, CC0, isFoam } from '../app/objects.js';
import { rolled, room, spanIn, within, depthIn } from './job.js';
import { draw, plate, outline, measures, mm } from './drawing.js';

export const PIECE = { flat: ['Flat piece', 'M2 20L12 9H42L32 20V25H2ZM2 20H32L42 9V14L32 25'], vase: ['Vase', 'M17 2H27Q26 8 32 13Q35 20 28 28H16Q9 20 12 13Q18 8 17 2Z'], lamp: ['Lamp shade', 'M16 4H28L38 26H6Z'], ball: ['Foam ball', 'M22 2A13 13 0 1 1 21.9 2ZM17 6A4 4 0 1 0 17.1 6ZM27 7A3.2 3.2 0 1 0 27.1 7ZM15 16A3.4 3.4 0 1 0 15.1 16ZM26 15A4.4 4.4 0 1 0 26.1 15Z'] };
const SAYS = { flat: 'To hang up, lay down or cut', vase: 'With a closed floor', lamp: 'Open at both ends', ball: 'Open cells all the way through' };
const FRONT = -Math.PI / 2, SHOWN = 3500; // how long the extra lines stay, in ms
const near = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.min(1, Math.max(0, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };

/** use: { hire(): a worker, makeViewer, dark(), plain(), picture(d, object): html of a picture, done(d) } */
export const makeStudio = (use) => {
  const box = document.createElement('dialog'); box.id = 'studio'; box.setAttribute('aria-labelledby', 'studio-t'); document.body.append(box);
  box.innerHTML = `<div class="libtop"><h2 id="studio-t">Object</h2><button class="b" data-cancel>Cancel</button><button class="b go" data-done>Done</button></div><div id="sbody"><div id="sobj" role="group" aria-label="Object">${Object.entries(PIECE).map(([k, [t]]) => `<button data-object="${k}"><span class="xpic"></span><b>${t}</b><small>${SAYS[k]}</small></button>`).join('')}</div>
    <div id="spic"><canvas id="sview" role="img" aria-label="The object with its measures. Drag to turn it"></canvas><svg id="sdraw" aria-hidden="true"></svg><p id="sbusy" role="status" hidden></p><div id="stools"><button class="b" data-whole aria-pressed="false">Whole object</button><div class="seg" role="group" aria-label="Zoom"><button data-szoom="0.8" aria-label="Zoom out">−</button><button data-szoom="1.25" aria-label="Zoom in">+</button></div><button class="b" data-front>Reset</button></div></div>
    <div id="sside"><div id="srows"></div><p class="hint" id="ssays"></p><p class="hint" id="sfree">Yours to use in any way, also to sell. <a href="${CC0}" target="_blank" rel="noopener">Licence CC0</a></p></div></div>`;
  const $ = (q) => box.querySelector(q), all = (q) => box.querySelectorAll(q), svg = $('#sdraw'), pic = $('#spic');
  // d: the copy that is changed. shown: what the last calculation made of it, { d, deep, size }. on: the size that is touched
  let d = null, was = null, deep = null, shown = null, view = null, worker = null, on = '', help = false, helpT = 0, busyT = 0, busy = false, wish = false, run = 0, whole = false, fresh = true, held = false, grab = null, moved = false;
  const s = () => solidOf(d), object = () => s().object, net = () => s().net === 'open' && !isFoam(object());

  // ---- the sizes: id, name, from, to, step, unit ----
  const rows = () => {
    const o = object(); if (o === 'flat') return [['w', 'Width', LIM.w[0], 400, 1], ['h', 'Height', LIM.h[0], 400, 1], ['floor', 'Floor', LIM3.floor[0], 10, 0.1], ['edge', 'Raised rim', LIM3.edge[0], 40, 0.5]];
    const l = OBJECTS[o].dims.map(([k, t, a, b, , unit, step = 1]) => [k, t, a, b, step, unit]); if (isFoam(o)) return l;
    l.push(['wall', 'Thickness', LIM3.wall[0], 8, 0.1]); if (net()) { const q = spanIn(s(), deep); l.push(['twin', 'Depth', q?.[0] || 0, Math.max(0, q?.[1] ?? Math.floor(room(d) * 2) / 2), 0.5]); } return l;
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
  const front = () => { if (!shown) return; const flat = solidOf(shown.d).object === 'flat'; moved = false; aim(flat ? -1.2 : FRONT + 0.35, flat ? 0.75 : 0.3); };
  // the scale stays while a size changes, and only fits again when nobody is pulling and the object has become far too large or small
  const settle = () => { if (!shown || held || grab) return; const q = largest() / view.span; if (q > 1.15 || q < 0.6) { const { az, el } = view.eye(); aim(az, el); } };
  const planes = () => view.cut(shown && solidOf(shown.d).object !== 'flat' && !whole ? { axis: 'y', side: 1, mid: true } : null);
  // called in the frame in which the object was painted
  const paint = () => {
    const W = pic.clientWidth; if (!shown || fresh || !W) { svg.innerHTML = ''; return; } const o = solidOf(shown.d).object, at = view.at;
    if (o === 'flat') { svg.innerHTML = plate(at, { w: shown.d.w, h: shown.d.h, t: shown.size[2] }, help ? on : ''); return; }
    const eye = view.eye(), u = [-Math.sin(eye.az), Math.cos(eye.az)];
    svg.innerHTML = draw({ o, m: sizes(), P: whole ? null : (x, z) => at(x, 0, z), F: (x, z) => at(x * u[0], x * u[1], z), ring: (r, a, z) => at(r * Math.cos(a), r * Math.sin(a), z), eye, on, help, gap: view.span * 0.07, W, name, full: !narrow() });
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
    for (const [k, , a, b] of rows()) { const e = $(`[data-size="${k}"]`), n = $(`[data-type="${k}"]`), v = value(k); if (!e) continue; e.min = a; e.max = Math.max(b, v); e.value = v; if (document.activeElement !== n) { n.value = mm(v); n.classList.remove('bad'); } }
    const o = object(), now = deep?.became, t = net() ? depthIn(d, deep) : 0; $('#ssays').textContent = o === 'flat' ? 'The outline is chosen in the menu under Object.' : o === 'ball' ? 'Skin is how thick the net on the outside is. The ball has no flat foot, so print it with supports or a raft.' : !net() ? `The wall is closed.${s().net === 'hollows' ? '' : ` ${s().net === 'pebbles' ? 'The stones' : 'The bars'} stand out of it, so the whole object is up to ${mm(2 * s().puff)} mm wider than these measures.`}` : now === 'foam' ? `The wall is foam, ${mm(t + 2 * s().wall)} mm thick.` : now === 'double' ? `The wall is two nets, ${mm(t)} mm apart.` : s().inside === 'auto' && room(d) < 1 ? 'The wall is one net. There is no room behind it.' : 'The wall is one net. Depth puts more behind it.';
  };
  const side = () => { $('#srows').innerHTML = rows().map(([k, t, a, b, step, unit]) => `<div class="r" data-row="${k}"><label for="s-${k}">${t}${unit ? `, ${unit}` : ''}</label><input type="range" id="s-${k}" data-size="${k}" min="${a}" max="${b}" step="${step}"><input class="n" data-type="${k}" inputmode="decimal" autocomplete="off" aria-label="${t}, exact value"></div>`).join(''); values(); };
  $('#sside').addEventListener('input', (e) => {
    const { size, type } = e.target.dataset; if (size) { held = true; change({ [size]: +e.target.value }); touch(size); }
    else if (type) { const v = parseFloat(e.target.value.replace(',', '.')), [, , a, b, step] = rows().find((l) => l[0] === type), ok = v >= a && v <= far(type, b); e.target.classList.toggle('bad', !ok); if (ok) { change({ [type]: Math.round(v / step) * step }); touch(type); } }
  });
  $('#sside').addEventListener('change', (e) => { if (!e.target.dataset.size) return; held = false; touch(e.target.dataset.size); if (!busy) settle(); });
  $('#sside').addEventListener('focusin', (e) => { const k = e.target.dataset.size || e.target.dataset.type; if (k) touch(k); });
  $('#sside').addEventListener('focusout', () => values());

  // ---- choosing ----
  const split = (yes) => { $('#sbody').classList.toggle('split', yes); $('[data-done]').hidden = !yes; $('#studio-t').textContent = yes ? PIECE[object()][0] : 'Choose an object'; all('[data-object]').forEach((b) => b.setAttribute('aria-pressed', yes && b.dataset.object === object())); };
  const enter = () => {
    split(true); on = object() === 'lamp' ? 'low' : 'w'; help = false; fresh = true; shown = null; grab = null; held = false; $('[data-whole]').hidden = object() === 'flat'; $('#sfree').hidden = object() === 'flat'; svg.innerHTML = ''; side(); all('.r').forEach((e) => e.classList.toggle('on', e.dataset.row === on && object() !== 'flat'));
    if (!view) { view = use.makeViewer($('#sview')); view.after(paint); } view.dark(use.dark()); view.plain(use.plain()); view.size(); shape();
  };
  const pictures = () => { const from = d, me = run; for (const b of all('[data-object]')) use.picture(from, b.dataset.object).then((h) => { if (me === run) b.querySelector('.xpic').innerHTML = h; }).catch(console.error); };
  box.addEventListener('click', (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.object) { if (x.object === object() && $('#sbody').classList.contains('split')) return; deep = null; d = edit(d, { solid: { ...s(), object: x.object } }); enter(); }
    else if ('cancel' in x) box.close(); else if ('done' in x) { const n = check(d); box.close(); if (n && d !== was) use.done(n); }
    else if ('whole' in x) { whole = !whole; b.setAttribute('aria-pressed', whole); planes(); } else if (x.szoom) view?.zoom(+x.szoom); else if ('front' in x) front();
  });
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.matches?.('.n')) e.target.blur(); });
  box.addEventListener('close', () => { run++; clearTimeout(helpT); clearTimeout(busyT); $('#sbusy').hidden = true; });
  return { open(design, now) { run++; d = was = design; deep = now; whole = false; $('[data-whole]').setAttribute('aria-pressed', false); box.showModal(); if (rolled(d)) enter(); else split(false); pictures(); }, get state() { return { d, shown, on, help, view, busy }; } };
};
