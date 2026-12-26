// The sections of the panel. Rare functions sit in the last one, closed at first.
// Controls that do not apply are greyed out, not hidden, so nothing moves under the mouse.
import { UNIT, LIM } from './design.js';
export const show = (mm, unit, extra = 0) => String(+(mm / UNIT[unit].k).toFixed(UNIT[unit].d + extra));
export const ico = (d, w = 32, h = 28) => `<svg width="${w}" height="${h}" viewBox="0 0 32 28" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
const row = (k, name, step = 1, max = LIM[k][1], min = LIM[k][0]) => `<div class="r"><label for="${k}">${name}</label><input id="${k}" type="range" data-k="${k}" min="${min}" max="${max}" step="${step}"><input class="n" id="${k}-n" data-n="${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, exact value"></div>`;
const seg = (k, name, list) => `<div class="seg" role="group" aria-label="${name}">${list.map(([v, t]) => `<button data-set="${k}:${v}">${t}</button>`).join('')}</div>`;
const SHAPES = [['rect', 'Box', 'M3 6H29V22H3Z'], ['round', 'Round', 'M16 4a12 10 0 1 0 .01 0Z'], ['arch', 'Arch', 'M4 24V14a12 10 0 0 1 24 0V24Z'], ['leaf', 'Leaf', 'M2 14Q16 -4 30 14Q16 32 2 14Z']];
const DENSITY = { even: 'even', left: 'small at left', top: 'small at top', centre: 'small at centre', edge: 'small at edge', picture: 'from picture' };
const LOOKS = [['frame', 'Frame', 'M2 3H30V25H2ZM6 7V13H13L15 7ZM19 7L17 13L26 14V7ZM6 17V21H15L13 17ZM18 17L19 21H26V18Z'], ['pieces', 'Pieces', 'M3 4H13L11 12H3ZM18 4H29V13L16 11ZM3 17H11L14 24H3ZM16 16L29 18V24H19Z'], ['lines', 'Lines', 'M2 3H30V25H2ZM2 14L13 13L16 3M13 13L18 25M15 17L30 15']];
const LOOK = { frame: 'Frame', pieces: 'Pieces', lines: 'Lines' };
const check = (k, name) => `<label class="c"><input type="checkbox" id="check-${k}" data-check="${k}">${name}</label>`;
export const SECTIONS = [
  { id: 'size', t: 'Size', i: 'M4 22V6M4 14H28M28 22V6M8 10L4 14L8 18M24 10L28 14L24 18', sum: (d) => `${show(d.w, d.unit)} × ${show(d.h, d.unit)} ${d.unit}`,
    b: `<div class="f"><label>Width <input class="n" id="w-n" data-n="w" inputmode="decimal" autocomplete="off"></label><label>Height <input class="n" id="h-n" data-n="h" inputmode="decimal" autocomplete="off"></label></div><div class="f">${seg('unit', 'Units', [['mm', 'mm'], ['cm', 'cm'], ['in', 'inch']])}${check('lock', 'Keep proportions')}</div>` },
  { id: 'outline', t: 'Outline', i: 'M4 24V14a12 10 0 0 1 24 0V24Z', sum: (d) => d.shape === 'custom' ? d.custom.name : SHAPES.find((x) => x[0] === d.shape)[1],
    b: `<div class="five" role="group" aria-label="Outline">${SHAPES.map(([v, t, p]) => `<button class="t" data-set="shape:${v}">${ico(p)}${t}</button>`).join('')}<button class="t dash" data-do="import" data-custom>${ico('M16 4V18M10 12L16 18L22 12M5 24H27')}Import</button></div><div id="partsbox" hidden><p class="hint">Shapes in your file. Click to leave one out. A shape inside another is a hole.</p><div id="parts"></div></div>` },
  { id: 'cells', t: 'Cells', i: 'M4 4H28V24H4ZM4 13L14 10L18 4M14 10L18 18L28 15M18 18L15 24', sum: (d) => `${d.count}, ${DENSITY[d.density]}`,
    b: `${row('count', 'How many', 1, 300)}${row('even', 'Evenness')}<button class="b" data-do="shuffle">New pattern</button><h3>Smaller cells at</h3>${seg('density', 'Where cells are smaller', [['even', 'Even'], ['left', 'Left'], ['top', 'Top'], ['centre', 'Centre'], ['edge', 'Edge']])}<div class="f"><button class="b dash grow" data-do="picture" id="bpic">Use a picture</button><canvas id="thumb" hidden></canvas></div><div id="contrastbox">${row('contrast', 'Difference')}</div>` },
  { id: 'bars', t: 'Bars and corners', r: 'Bars', i: 'M5 24V12Q5 5 12 5H27M12 24V15Q12 12 15 12H27', sum: (d) => d.look === 'lines' ? 'not used for lines' : `${show(d.gap, d.unit)} ${d.unit}`,
    b: `<div id="barsbox">${row('gap', 'Bar width', 0.1, 15)}${row('rim', 'Outer rim', 0.1, 30)}${row('round', 'Roundness')}</div>` },
  { id: 'make', t: 'What you are making', r: 'Make', i: 'M4 8L16 3L28 8V20L16 25L4 20ZM4 8L16 13L28 8M16 13V25', sum: (d) => LOOK[d.look],
    b: `<div class="three" role="group" aria-label="What you are making">${LOOKS.map(([v, t, p]) => `<button class="t" data-set="look:${v}">${ico(p)}${t}</button>`).join('')}</div><p class="hint two" id="lookhint"></p><div class="f"><button class="b" data-do="colours" id="bcol" aria-describedby="colnote">Other colours</button><span class="hint" id="colnote"></span></div>` },
  { id: 'next', t: 'Try next', i: 'M16 3L19 11L28 14L19 17L16 25L13 17L4 14L13 11Z', sum: () => '6 ideas', b: '<div class="ideas"></div>' },
  { id: 'rare', t: 'More', rare: 1, i: 'M7 13v2M16 13v2M25 13v2', sum: (d) => [d.relax ? 'relaxed' : '', d.fx ? 'effects on' : ''].filter(Boolean).join(', '),
    b: `<h3>Fine tuning</h3>${row('relax', 'Relaxation')}${row('seed', 'Pattern no.')}${check('points', 'Show cell centres')}<h3>Picture effects</h3>${check('fx', 'Use effects')}<p class="hint">For pictures only. This switches CAD export off.</p><div id="fxbox">${row('disp', 'Displacement', 0.5)}${row('turb', 'Turbulence')}</div><h3>Design file</h3><div class="f"><button class="b grow" data-do="saveDesign">Save design</button><button class="b grow" data-do="openDesign">Open design</button></div><p class="hint">Also opens seeds saved by the classic editor, and the classic editor can read the seeds in this file.</p><button class="b" data-do="reset">Start over</button>` }
];
export const HINTS = { frame: 'One part with openings, to cut, mill or print.', pieces: 'Loose pieces with a gap between them. The file keeps the colours.', lines: 'One single cut between cells, so nothing is cut twice.' };
export const nextShape = (v) => SHAPES[(SHAPES.findIndex((x) => x[0] === v) + 1) % SHAPES.length][0];
