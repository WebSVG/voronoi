// The guide inside the editor: darkens the page and shows one function at a time.
// It only opens when somebody asks for it. The dialog keeps the page behind it still and closes with Esc.
const pic = (name) => new URL(`guide/${name}.svg`, import.meta.url);
const STAR = 'https://github.com/WebSVG/voronoi';
// what to light up, title, text, pictures with their captions
const ALL = [
  ['choose', 'Choose by picture', 'Pattern changes the cells and their colours. Shape changes the outline. Both show every choice on your own design. Ready designs replace everything, and Undo brings your design back.'],
  ['size', 'Set the real size', 'Type the width and height, or drag the small grips beside the drawing. The files you save have this size in mm, cm or inch.', [['resize', 'The bars keep their width while the size changes.']]],
  ['outline', 'Pick an outline', 'Choose a shape, or import your own SVG file. Another outline always gets new cells. Reset all brings back the first outline and settings.', [['outlines', 'Four outlines'], ['import', 'Your own, with a hole']]],
  ['cells', 'Choose the cells', 'Set how many there are and how even they look. Follow the outline puts small cells in rows along the edge. Cells can also get smaller towards one side, or follow a picture. You can also show or hide their centres and borders.', [['count', 'How many'], ['even', 'Evenness'], ['density', 'Smaller cells']]],
  ['.bar .seg', 'Change single cells', 'Choose Move, Add or Remove, then click or drag a cell on the drawing. The cell that will change is coloured: blue for Move and Add, red for Remove. Undo takes back every step.', [['move', 'Move'], ['add', 'Add'], ['remove', 'Remove']]],
  ['bars', 'Adjust bars and corners', 'Bar width is the material between two cells. Outer rim is the material along the outline. For milling, set the diameter of your tool, and no corner gets tighter than that.', [['gap', 'Bar width'], ['rim', 'Outer rim'], ['round', 'Roundness']]],
  ['make', 'Say what you are making', 'A frame is one part with openings. Pieces are loose cells. Both shows them together. Lines are single cuts, so nothing is cut twice. You see only what will be in your file.', [['frame', 'Frame'], ['pieces', 'Pieces'], ['lines', 'Lines']]],
  ['next', 'Try an idea', 'Each small picture is your own design with one change. Click it to use it, or undo it later.'],
  ['rare', 'Find the rest under More', 'Here are relaxation and picture effects. You can also save a design and open it again later.', [['relax', 'Relaxation'], ['effects', 'Effects']]],
  ['.modes', 'Move the controls', 'They are at the side or below the drawing, whichever suits your window. Click the other picture if you prefer that. The editor remembers it.'],
  ['#save', 'Save your file', 'Save SVG or DXF for your cutting, drawing or CAD program. Check one measure there before you cut material.', null, true]
];

export function makeTour({ $, open, isOpen, panel, tabs, steps = ALL }) {
  const box = document.createElement('dialog'); box.id = 'tour'; box.setAttribute('aria-labelledby', 'tour-t');
  box.innerHTML = '<div id="spot"></div><div id="card"><button id="tour-x" class="b" aria-label="Close the guide">✕</button><div id="tour-b" aria-live="polite"></div><div class="f sp"><span id="tour-n"></span><span class="f"><button class="b" id="tour-p">Back</button><button class="b go" id="tour-f">Next</button></span></div></div>';
  document.body.append(box);
  let at = 0, opened = null, STEPS = steps;
  const shut = () => { if (opened) { open(opened, false); opened = null; } };
  const place = () => {
    const sel = STEPS[at][0], section = /^\w/.test(sel), e = section ? $('sec-' + sel) : document.querySelector(sel), W = innerWidth, H = innerHeight, g = 14;
    let { left: x0, top: y0, right: x1, bottom: y1 } = e.getBoundingClientRect();
    if (section) { const p = panel.getBoundingClientRect(); y0 = Math.max(y0, p.top); y1 = Math.min(y1, p.bottom); }
    if (section && tabs()) y0 = $('rail').getBoundingClientRect().top + 6; // the tab belongs to its section
    x0 = Math.max(4, x0 - 4); y0 = Math.max(4, y0 - 4); x1 = Math.min(W - 4, x1 + 4); y1 = Math.min(H - 4, y1 + 4);
    Object.assign($('spot').style, { left: x0 + 'px', top: y0 + 'px', width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
    const c = $('card'), w = c.offsetWidth, h = c.offsetHeight, fit = (v, max) => Math.max(8, Math.min(v, max - 8));
    const mid = section && tabs() ? $('rail-' + sel).getBoundingClientRect().left : x0;
    const [x, y] = x0 - g - w >= 8 ? [x0 - g - w, y0] : y1 + g + h <= H - 8 ? [mid, y1 + g] : [mid, y0 - g - h]; // left of it, below or above
    c.style.left = fit(x, W - w) + 'px'; c.style.top = fit(y, H - h) + 'px';
  };
  const show = (i) => {
    shut(); at = i; const [sel, title, text, pics, last] = STEPS[i];
    if (/^\w/.test(sel)) { if (!isOpen(sel)) { open(sel, true); opened = sel; } panel.scrollTo({ top: $('sec-' + sel).offsetTop, behavior: 'instant' }); }
    $('tour-b').innerHTML = `<h2 id="tour-t">${title}</h2><p>${text}</p>${pics ? `<div class="pics">${pics.map(([n, t]) => `<figure><img src="${pic(n)}" alt=""><figcaption>${t}</figcaption></figure>`).join('')}</div>` : ''}${last ? `<p><a href="${new URL('guide.html', import.meta.url)}" target="_blank" rel="noopener">Read the full guide</a> on a page of its own, with more details.</p><p>This editor is free and has no ads. If it helps you, <a href="${STAR}" target="_blank" rel="noopener">give it a star on GitHub</a>, so that others find it.</p>` : ''}`;
    $('tour-n').textContent = `${i + 1} of ${STEPS.length}`; $('tour-p').disabled = !i; $('tour-f').textContent = last ? 'Done' : 'Next';
    for (const m of $('tour-b').querySelectorAll('img')) m.addEventListener('load', place); // the card grows when a picture arrives
    place();
  };
  const go = (n) => { const i = at + n; if (i >= STEPS.length) box.close(); else if (i >= 0) show(i); };
  $('tour-f').onclick = () => go(1); $('tour-p').onclick = () => go(-1); $('tour-x').onclick = () => box.close();
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // a click on the dark part
  box.addEventListener('close', shut);
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'ArrowRight' && at < STEPS.length - 1) go(1); if (e.key === 'ArrowLeft') go(-1); });
  addEventListener('resize', () => { if (box.open) place(); });
  return () => { STEPS = steps.filter(([sel]) => sel !== '.modes' || document.querySelector(sel).offsetWidth); box.showModal(); show(0); $('tour-f').focus(); };
}
