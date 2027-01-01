// The export: small pictures of every format in the menu, and a full page that says what each one keeps and loses.
// A mark for each row: y kept, h partly, n lost.
const ROWS = ['Shape', 'Size in mm', 'Changes in CAD', 'Colours', 'Your sliders'];
export const FORMATS = {
  step: { t: 'STEP', kind: 'Vector', use: 'For CAD', lines: 'face', rows: [['y', 'Formulas, smooth at any zoom'], ['y', 'In the file'], ['y', 'Possible, faces and edges can be picked'], ['n', 'Not yet'], ['n', 'Fixed']], open: 'CAD programs, and newer slicers such as PrusaSlicer' },
  mf: { t: '3MF', kind: 'Triangles', use: 'For printing', lines: 'tri', flat: true, rows: [['h', 'Triangles, within the error you set'], ['y', 'In the file'], ['n', 'Hardly'], ['h', 'In the file, but programs read them differently'], ['n', 'Fixed']], open: 'Slicers' },
  stl: { t: 'STL', kind: 'Triangles', use: 'For older programs', lines: 'tri', flat: true, rows: [['h', 'Triangles, within the error you set'], ['n', 'No unit, choose mm'], ['n', 'Hardly'], ['n', 'None'], ['n', 'Fixed']], open: 'Nearly every 3D program' },
  own: { t: 'Design', kind: 'Custom format', use: 'To go on here', rows: [['y', 'The recipe, nothing is lost'], ['y', 'In the file'], ['n', 'CAD cannot open it'], ['y', 'Kept'], ['y', 'Kept, all of them']], open: 'Only this editor' }
};
const STEPS = [0.5, 0.2, 0.1, 0.05, 0.02, 0.01], MARK = { y: ['✓', 'Kept'], h: ['≈', 'Partly kept'], n: ['✕', 'Lost'] };
const ERROR = 'For 3MF and STL: no place of the surface is further off than this. A printed line is about 0.4 mm wide.', NEW = '<b>STEP is new.</b> Check one size in your CAD program before you use the file.';
const mark = (m) => `<i class="mk mk-${m}" role="img" aria-label="${MARK[m][1]}">${MARK[m][0]}</i>`, size = (b) => b < 1e4 ? `${(b / 1e3).toFixed(1)} kB` : b < 9.95e5 ? `${Math.round(b / 1e3)} kB` : `${(b / 1e6).toFixed(1)} MB`, big = (n) => Math.round(n).toLocaleString('en'), keys = Object.keys(FORMATS);
export const tiles = `<div class="xtiles">${keys.map((k) => `<button class="t" data-xopen="${k}"><span class="xpic" id="xs-${k}"></span><b>${FORMATS[k].t}</b><small>${FORMATS[k].kind}</small><small id="xn-${k}"></small></button>`).join('')}</div><button class="b go" data-xopen="all">Compare and save</button>`;

/** use: { design(), ask(job, more): the worker, snap(mesh, style, view): a picture, save(kind, file, error), cells(d): how many, own(d): bytes of the design } */
export const makeExport = (use) => {
  const box = document.createElement('dialog'); box.id = 'export'; box.setAttribute('aria-labelledby', 'export-t'); document.body.append(box);
  let at = 3, near = true, run = 0, made = null, known = null; const $ = (q) => box.querySelector(q), byId = (id) => document.getElementById(id);
  const words = (k) => { const d = known?.d, f = known?.facts, s = known?.step; if (k === 'own') return d ? [`${big(use.cells(d))} cells`, size(use.own(d))] : []; if (k === 'step') return s ? [`${big(s.points)} points`, size(s.bytes), `${big(s.faces)} faces`] : []; return f ? [`${big(f.points)} points`, size(k === 'mf' ? f.mf : f.stl), `${big(f.triangles)} triangles`] : []; };
  // what is asked for last counts. The same design with the same error is only made once
  const make = async (d, error) => {
    if (made && made.d === d && made.error === error) return made.go;
    const go = (async () => { const facts = await use.ask('files', { design: d, error }), step = await use.ask('step', { design: d }).catch((e) => ({ failed: e.message })); const pics = {}; return { d, error, facts, step: step.failed ? null : step, no: step.failed, pics }; })(); made = { d, error, go }; go.catch(() => { made = null; }); return go;
  };
  // in colour where the file keeps colours
  const picture = (x, k, close) => x.pics[[k, close]] ||= use.snap(x.facts.mesh, { grey: k === 'stl' || k === 'step', flat: FORMATS[k].flat, lines: k === 'step' && !x.step ? '' : FORMATS[k].lines }, close ? 'near' : 'start');
  const fill = async (section) => {
    const me = ++run, d = use.design(); if (!section) for (const k of keys) { const e = $('#xf-' + k); if (e) e.textContent = '…'; }
    const x = await make(d, STEPS[at]); if (me !== run) return; known = x; if (!section && $('#xstep')) { $('#xstep').innerHTML = x.no || NEW; $('#xhint').textContent = x.facts.rough ? 'This mix has no formula, so 3MF and STL have the triangles that you see on the screen. The largest error does nothing here.' : ERROR; $('.xerr').classList.toggle('off', !!x.facts.rough); $('#xe').disabled = !!x.facts.rough; }
    for (const k of keys) {
      const no = k === 'step' && x.no, l = no ? [] : words(k), src = `<img src="${picture(x, k, section || near)}" alt="">`;
      if (section) { byId('xs-' + k).innerHTML = src; byId('xn-' + k).innerHTML = no ? 'Not for this mix' : l.slice(0, 2).join('<br>'); }
      else if ($('#xi-' + k)) { $('#xi-' + k).innerHTML = src; $('#xf-' + k).innerHTML = no ? 'Not for this mix' : l.map((t) => `<span>${t}</span>`).join(''); const b = $(`[data-xsave=${k}]`); b.disabled = !!no; }
    }
    box.dataset.ready = me;
  };
  const show = () => {
    delete box.dataset.ready;
    box.innerHTML = `<div class="libtop"><h2 id="export-t">Export</h2><button class="b" data-close>Close</button></div><div class="libwall"><div class="xbar"><div class="seg" role="group" aria-label="How close">${[[1, 'Close up'], [0, 'Whole']].map(([k, t]) => `<button data-xnear="${k}" aria-pressed="${+near === k}">${t}</button>`).join('')}</div>
      <div class="xerr"><div class="r"><label for="xe">Largest error</label><input type="range" id="xe" min="0" max="${STEPS.length - 1}" step="1" value="${at}"><output id="xo">${STEPS[at]} mm</output></div></div><p class="hint" id="xhint">${ERROR}</p></div>
      <div class="cmp" role="table" aria-label="What each format keeps"><div role="row"><span role="columnheader" class="sr">Format</span>${keys.map((k) => `<div class="card" role="columnheader"><span class="xpic" id="xi-${k}"></span><b>${FORMATS[k].t}</b><small>${FORMATS[k].kind}</small></div>`).join('')}</div>
      <div role="row"><h3 role="rowheader">In the file</h3>${keys.map((k) => `<div role="cell"><span class="facts" id="xf-${k}"></span></div>`).join('')}</div>
      ${ROWS.map((t, i) => `<div role="row"><h3 role="rowheader">${t}</h3>${keys.map((k) => `<div role="cell">${mark(FORMATS[k].rows[i][0])}<span>${FORMATS[k].rows[i][1]}</span></div>`).join('')}</div>`).join('')}
      ${[['Good for', (k) => `<span>${FORMATS[k].use}</span>`], ['Opens in', (k) => `<span>${FORMATS[k].open}</span>`]].map(([t, f]) => `<div role="row"><h3 role="rowheader">${t}</h3>${keys.map((k) => `<div role="cell">${f(k)}</div>`).join('')}</div>`).join('')}
      <div role="row" class="xsave"><span role="rowheader" class="sr">Save</span>${keys.map((k) => `<div role="cell"><button class="b go" data-xsave="${k}" aria-label="Save ${FORMATS[k].t}${k === 'own' ? ', custom format' : ''}" disabled>Save</button></div>`).join('')}</div></div>
      <p class="libsay" id="xsay" role="status"></p><p class="hint" id="xstep">${NEW}</p><p class="hint"><b>Design</b> is a custom file format of this editor. Keep one next to any other file, because only it can still be changed here.</p></div>`;
  };
  const shown = (e) => { console.error(e); const s = $('#xsay') || byId('xs-step'); if (s && box.open) s.textContent = `This did not work: ${e.message}`; };
  box.addEventListener('click', async (e) => {
    e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const q = b.dataset;
    if ('close' in q) return box.close();
    if (q.xnear) { near = q.xnear === '1'; box.querySelectorAll('[data-xnear]').forEach((x) => x.setAttribute('aria-pressed', x === b)); return fill().catch(shown); }
    if (q.xsave) { b.disabled = true; try { $('#xsay').textContent = await use.save(q.xsave, known, STEPS[at]); } catch (err) { shown(err); } b.disabled = false; }
  });
  let wait; box.addEventListener('input', (e) => { if (e.target.id !== 'xe') return; at = +e.target.value; $('#xo').textContent = `${STEPS[at]} mm`; $('#xsay').textContent = ''; clearTimeout(wait); wait = setTimeout(() => fill().catch(shown), 150); });
  box.addEventListener('close', () => { run++; }); box.addEventListener('keydown', (e) => e.stopPropagation());
  return { open() { show(); box.showModal(); $('[data-close]').focus(); fill().catch(shown); }, section: () => fill(true).catch((e) => console.error(e)), stop: () => { run++; }, get isOpen() { return box.open; } };
};
