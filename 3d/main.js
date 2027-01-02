// The 3D page. It shows the same design as the 2D editor and adds what makes it solid: an object, a surface, a relief and a form, see `solid` in ../app/design.js.
// A design is made of parts that can each be swapped alone. The menu is a list with one open section at a time. Its model and its limits are in voronoi-context, specification/menu-model.md.
import { makeViewer } from './viewer.js';
import { LIM, LIM3, FLAT, AMOUNT, solidOf, sizesOf, toFile, check as valid, edit, region, work, colour, shaped, bring, wear, frameColour, climbing, barColours, inks, withInks, keepSteps, lastSteps } from '../app/design.js';
import { skinOf as patternOf, toPath, toPoints } from '../engine/index.js';
import { makeTour } from '../app/tour.js';
import { OBJECTS, GROUPS as KINDS, CC0, isFoam, isAnimal, nameOf, groupOf } from '../app/objects.js';
import { makeLibrary, chooser, teaser, shapeName, read as readRef } from '../app/library.js';
import { ico } from '../app/icons.js';
import { rolled, room, barOf, countOf, spanIn, within, depthIn } from './job.js';
import { makeStudio } from './studio.js';
import { makeExport, tiles as formats } from './export.js';
import { READY, GROUPS, design as readyDesign } from './ready.js';
import { NATURE, natureOf } from './nature.js';
import { IDS as ANIMAL } from '../app/animals.js';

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
const NET = {
  open: ['Open net', 'M2 4H42V26H2ZM6 8V14H18V8ZM22 8V18H38V8ZM6 18V22H18V18ZM22 21V23H38V21Z', 'Only the bars. Light comes through.'], pebbles: ['Pebbles', 'M2 26V22Q4 8 12 8Q20 8 21 22H23Q24 10 32 10Q41 10 42 22V26Z', 'Every cell swells into a smooth stone. The wall is closed.'],
  raised: ['Raised bars', 'M2 26H42V10H36V20H25V10H19V20H8V10H2Z', 'The bars stand on a closed wall.'], hollows: ['Hollows', 'M2 26H42V8H40Q38 20 32 20Q25 20 23 8H21Q19 20 12 20Q5 20 4 8H2Z', 'Every cell is a dip in a closed wall.']
};
// step and the far end of each slider; the real limits are LIM and LIM3
const RANGE = { amount: [0.5, 40], floor: [0.1, 10], lift: [0.5, 20], edge: [0.5, 40], climb: [0.5, 60], mixed: [1, 100], bent: [1, 100], count: [1, 300], gap: [0.1, 15], wall: [0.1, 8], puff: [0.1, 8], twin: [0.5, 20], even: [1, 10], round: [1, 100], open: [5, 100] };
const limit = (k) => k === 'gap' ? [0.6, LIM.gap[1]] : k === 'mixed' || k === 'open' ? [0, 100] : LIM[k] || LIM3[k];
const row = (k, name) => `<div class="r" id="row-${k}"><label for="${k}" id="${k}-t">${name}</label><input id="${k}" type="range" data-k="${k}" min="${limit(k)[0]}" max="${RANGE[k][1]}" step="${RANGE[k][0]}"><input class="n" id="${k}-n" data-n="${k}" inputmode="decimal" autocomplete="off" aria-label="${name}, exact value"></div>`;
const box = (k, name, more = '') => `<label class="c"><input type="checkbox" data-check="${k}" id="check-${k}"><span>${name}${more && `<small>${more}</small>`}</span></label>`;
const tiles = (what, l, label, n) => `<div class="looks n${n}" role="group" aria-label="${label}">${Object.entries(l).map(([k, [t, p]]) => `<button class="t" data-${what}="${k}"><svg viewBox="0 0 44 30" aria-hidden="true"><path d="${p}" fill="currentColor" fill-rule="evenodd"/></svg>${t}</button>`).join('')}</div>`;
const seg = (what, l, label) => `<div class="seg" role="group" aria-label="${label}">${l.map(([v, t]) => `<button data-${what}="${v}">${t}</button>`).join('')}</div>`;
const RAMPS = [...new Map(READY.filter((x) => x.solid.ramp).map((x) => [x.solid.ramp.join(), x])).values()].slice(-8);
// id, name, controls, 'flat': only for a flat piece. 'start' is always in sight
const SECTIONS = [
  ['start', 'Start', `${chooser('ready', 'Ready designs', 'Replace everything')}${row('count', 'Cells')}${row('gap', 'Bar width')}`],
  ['object', '2D into 3D', `<button class="choose" data-do="studio"><span class="chtext"><b>Turn 2D into 3D</b><span id="objectsays"></span></span><svg class="opic" viewBox="0 0 44 30" aria-hidden="true"><path id="objectpic" fill="currentColor" fill-rule="evenodd"/></svg></button><div class="group" id="platebox">${chooser('shape', 'Outline', 'Another shape')}<p class="hint" id="floorhint">This form or the rim needs a floor, so 1 mm is used.</p>${box('stand', 'Stand it upright', 'Only to look at. The file stays flat, as it is printed best')}</div>`],
  ['form', 'Form', `${tiles('form', FORM, 'Form of the whole piece', 3)}<p class="hint" id="formhint"></p><div class="group" id="bentbox">${row('bent', 'How far')}<div id="acrossbox">${seg('across', [['no', 'Left to right'], ['yes', 'Bottom to top']], 'Which way')}</div><p class="hint">Also on the page <b>Turn 2D into 3D</b>. It is the same setting, so a change here shows there too.</p></div>`, 'flat'],
  ['pattern', 'Pattern', `<div id="patternbox">${chooser('pattern', 'Choose a pattern', 'Cells and colours')}</div><button class="b" id="shuffle">New cells</button>`],
  ['surface', 'Surface', `<div class="group" id="reliefbox">${tiles('look', LOOK, 'Relief of each cell', 5)}<p class="hint" id="lookhint"></p>${row('amount', 'Height')}<div id="tiltbox"><h3>The roofs look</h3>${seg('tilt', TILT, 'Where the roofs look')}</div></div><div class="group" id="netbox">${tiles('net', NET, 'Surface of the object', 4)}<p class="hint" id="nethint"></p><div id="twinbox">${row('twin', 'Depth')}${box('auto', 'Auto', 'Depth leads from one net to two nets and to foam')}<div id="insidebox">${seg('inside', [['net', 'One net'], ['double', 'Two nets'], ['foam', 'Foam']], 'What is behind the first net')}</div><p class="hint" id="twinhint"></p></div>${row('puff', 'Height')}</div><div class="group" id="beastbox"><h3>From closed to fully Voronoi</h3>${row('open', 'Openings')}<p class="hint" id="beasthint"></p></div><div class="group" id="naturebox"><h3>Foam from nature, a trial</h3><div class="looks n4" role="group" aria-label="Foam from nature">${NATURE.map((x) => `<button class="t" data-nature="${x.id}"><img src="${new URL(`ready/${READY.find((r) => r.nature === x.id).id}.webp`, import.meta.url).href}" alt="" loading="lazy">${x.t}</button>`).join('')}</div><p class="hint" id="naturehint"></p></div>`],
  ['climb', 'Highest place', `${tiles('high', HIGH, 'Where the piece is highest', 4)}<div class="group" id="climbbox">${row('climb', 'Climb')}${row('mixed', 'By chance, %')}<button class="b" id="again">Other heights</button><p class="hint">Climb is also on the page <b>Turn 2D into 3D</b>. It is the same setting.</p></div>`, 'flat'],
  ['colours', 'Colours', `<div id="tonebox">${seg('tone', [['own', 'Of the drawing'], ['climb', 'From low to high'], ['one', 'One colour']], 'Colours of the cells')}</div><p class="hint" id="tonehint"></p><div class="group" id="inkbox"><h3 id="inkname">Cells</h3><div class="f"><span id="swatches"></span><button class="b" id="more" title="One more colour" aria-label="One more colour">+</button><button class="b" id="less" title="One colour less" aria-label="One colour less">−</button></div>
    <div id="ramps">${RAMPS.map((x, i) => `<button data-ramp="${i}" title="Colours of ${x.t}" aria-label="Colours of ${x.t}" style="background:linear-gradient(90deg,${x.solid.ramp.join()})"></button>`).join('')}</div></div><div class="group" id="framebox"><h3>Bars and plate</h3><input type="color" id="frame" aria-label="Colour of the bars and the plate"></div>`],
  ['fine', 'Fine tune', `<div class="group" id="evenbox">${row('even', 'Evenness')}</div>${row('round', 'Roundness')}<div class="group" id="smallbox"><h3>Cell sizes</h3>${seg('small', [['even', 'Even'], ['low', 'Small below'], ['high', 'Small above']], 'Where the cells are smaller')}</div><p class="hint" id="finehint">The pattern decides how even the cells are.</p><div id="liftbox">${row('lift', 'Lift all cells')}</div>`],
  ['export', 'Export', formats]
];
const ICON3 = { start: ['M3 4H14V13H3ZM18 4H29V13H18ZM3 16H14V25H3ZM18 16H29V25H18Z', 0.25], object: ['M12 2H20Q19 8 24 12Q27 19 21 26H11Q5 19 8 12Q13 8 12 2Z', 0.25], form: ['M2 8Q6 24 16 24Q26 24 30 8L26 7Q23 18 16 18Q9 18 6 7Z', 0.25], pattern: ['M3 3H14L11 12L3 14ZM18 3H29V11L15 13ZM3 18L12 16L17 25H3ZM16 17L29 15V25H21Z', 0.25], surface: ['M1 24Q2 11 8 11Q14 11 15 24ZM17 24Q18 8 24 8Q30 8 31 24Z', 0.25], climb: ['M3 25V15H11V25M11 25V5H20V25M20 25V11H29V25M1 25H31', 0.25], colours: ['M16 3Q26 14 26 18A10 9 0 0 1 6 18Q6 14 16 3Z', 0.25], fine: ['M2 7H30M2 14H30M2 21H30M9 4V10M22 11V17M13 18V24', 0], export: ['M16 3V17M10 12L16 18L22 12M4 19V25H28V19', 0] };
const shade = (i) => i % 2 ? 'odd' : 'even', IDS = SECTIONS.map((s) => s[0]), ONLY = new Set(SECTIONS.filter((s) => s[3]).map((s) => s[0])), there = (id) => !(ONLY.has(id) && rolled(d));
$('rail').innerHTML = SECTIONS.map(([id, t], i) => `<button id="rail-${id}" data-j="${id}" data-sec="${id}" class="${shade(i)}" title="${t}">${ico(ICON3[id][0], 25, 22, ICON3[id][1])}${id === 'climb' ? 'Highest' : t}</button>`).join('');
$('panel').innerHTML = SECTIONS.map(([id, t, b], i) => `<section class="sec ${shade(i)}" id="sec-${id}" data-sec="${id}">${id === 'start' ? '' : `<div class="hdw"><h2><button class="hd" data-open="${id}" aria-expanded="false" aria-controls="bd-${id}">${ico(ICON3[id][0], 22, 19, ICON3[id][1])}${t}<span class="sum" id="sum-${id}"></span></button></h2></div>`}<div class="bd" id="bd-${id}">${b}</div></section>`).join('');

// ---- the design ----
let d = valid(parse(read('design'))) || valid({}), hand = 'turn', s = solidOf(d); try { localStorage.removeItem('voronoi:three'); } catch { /* private window */ }
const amount = () => s.amounts[s.look] ?? AMOUNT[s.look], value = { amount, lift: () => s.lift, climb: () => s.climb, mixed: () => Math.round(s.mixed * 100), bent: () => s.bent, count: () => countOf(d), gap: () => barOf(d), puff: () => s.puff, twin: () => depth(), even: () => d.even, round: () => d.round, open: () => s.dims.animal?.open ?? 60 };
const WHOLE = ['open', 'count', 'mixed', 'even', 'round'];
const mm = (v) => String(+(+v).toFixed(1));
// what an open net became with its depth, from the last shape: became, foamAt, most, and spans, the smallest and largest depth for each choice
let deep = null;
const INSIDE = { net: 'One net', double: 'Two nets', foam: 'Foam' }, up = (v) => mm(Math.ceil(v * 10 - 1e-3) / 10);
const span = (k) => spanIn(s, deep, k), depth = () => depthIn(d, deep);
const depthSays = () => {
  const t = depth(), most = room(d), auto = s.inside === 'auto', l = span(), now = deep?.became;
  if (auto && most < 1) return 'There is no room behind the net. Make the narrowest place wider or the wall thinner.';
  const is = now === 'foam' ? `Foam. Open cells fill the wall, which is ${mm(t + 2 * s.wall)} mm thick.` : now === 'double' ? `Two nets, ${mm(t)} mm apart.` : t && !auto ? `One net, ${mm(t + s.wall)} mm thick.` : 'One net.';
  if (!auto && deep && !l && (busy || wish)) return 'One moment, the shape is being made.'; // the limits still belong to the last one
  if (!auto && deep && !l) return `${INSIDE[s.inside]} does not fit here${s.inside === 'foam' ? '. It needs a depth where whole cells fit. Try more cells, thinner bars or a wider object' : ': the object is too narrow'}. Until it fits, you get what Auto makes.`;
  if (!auto) return is + (l && t <= l[0] && l[0] > 0 ? ` It cannot be less deep: ${s.inside === 'foam' ? 'no whole cell would fit' : 'the nets would touch'}.` : l && t > l[1] - 0.5 ? ' It cannot be deeper: the object is too narrow.' : '');
  const at = deep?.foamAt; return is + (!t ? ' From 1 mm on a second one comes behind it.' : '') + (now === 'foam' || !at ? '' : at <= most ? ` Foam begins at ${up(at)} mm.` : ` Foam needs ${up(at)} mm for whole cells, and there is room for ${mm(most)}. With more cells it needs less.`);
};
// A setting that does nothing with the other parts rests: it is grey, keeps its value and comes back with them.
const sync = () => {
  s = solidOf(d);
  for (const k in value) { const v = value[k](); $(k).max = Math.max(RANGE[k][1], v); $(k).value = v; if (document.activeElement !== $(k + '-n')) $(k + '-n').value = WHOLE.includes(k) ? v : mm(v); $(k + '-n').classList.remove('bad'); }
  const animal = isAnimal(s.object) && sizesOf(s), rest = (id, on) => { $(id).classList.toggle('off', on); $(id).inert = on; }, cells = !['raised', 'hollows'].includes(s.look), level = s.high === 'level', object = rolled(d), foam = isFoam(s.object), hide = (id, on) => { $(id).hidden = on; };
  $('amount-t').textContent = LOOK[s.look][2]; $('lookhint').textContent = LOOK[s.look][3]; $('formhint').textContent = FORM[s.form][2]; $('tiltbox').hidden = s.look !== 'facets'; hide('platebox', object); hide('reliefbox', object); hide('netbox', !object || foam); hide('beastbox', !isAnimal(s.object)); if (isAnimal(s.object)) $('beasthint').textContent = `${deep?.body ? deep.body.openings ? `${deep.body.openings} openings. ` : 'Closed and solid. ' : ''}The back opens first and the face last.`; hide('naturebox', isAnimal(s.object) || !object || !!OBJECTS[s.object]?.rooms); hide('row-puff', s.net === 'open'); hide('smallbox', !object || foam); hide('patternbox', foam); hide('evenbox', isAnimal(s.object)); for (const [k, l, a, b] of [['gap', OBJECTS[s.object]?.bars, ...limit('gap')], ['count', OBJECTS[s.object]?.cells, object ? 3 : limit('count')[0], limit('count')[1]]]) { $(k).min = l ? l[0] : a; $(k).max = l ? l[1] : Math.max(RANGE[k][1], value[k]()); $(k).value = value[k](); } hide('liftbox', object); hide('twinbox', !object || foam || s.net !== 'open' || !!OBJECTS[s.object]?.rooms); $('twin').max = Math.max(0, span()?.[1] ?? room(d)); $('twin').value = depth(); rest('row-twin', s.inside === 'auto' && room(d) < 1); $('check-auto').checked = s.inside === 'auto'; all('[data-inside]').forEach((b) => { b.disabled = s.inside === 'auto'; }); $('twinhint').textContent = depthSays(); hide('finehint', !d.skin || foam); $('nethint').textContent = NET[s.net][2];
  for (const id of IDS) { hide('sec-' + id, !there(id)); hide('rail-' + id, !there(id)); }
  rest('evenbox', !!d.skin && !foam); rest('smallbox', !!d.skin); $('floorhint').hidden = !(cells && s.floor < 1 && (s.form !== 'flat' || s.edge > 0));
  rest('climbbox', level && !(s.look === 'facets' && s.tilt === 'chance')); rest('row-climb', level); rest('row-mixed', level || s.high === 'chance'); rest('liftbox', !cells); rest('bentbox', s.form === 'flat'); rest('acrossbox', !['arch', 'fold', 'wave'].includes(s.form));
  const holes = !object && s.look === 'raised' && s.floor === 0, bars = object && (foam || s.net === 'open'); rest('tonebox', holes); const own = barColours(d), tone = bars ? own ? s.tone : 'one' : climbing(d) ? 'climb' : 'own'; rest('inkbox', holes || (bars && !own)); rest('framebox', !!own); $('inkname').textContent = bars ? 'Bars' : 'Cells'; const [ownB, , oneB] = all('[data-tone]'); ownB.disabled = bars && !d.palette && !d.colours; oneB.hidden = !bars; // nothing there that could have a colour
  $('tonehint').textContent = bars ? (tone === 'one' ? animal ? 'The animal has its own colour, or the one you pick below. Eyes and beak keep theirs.' : `${foam ? 'Foam' : 'An open net'} has only bars, all in one colour.` : tone === 'own' ? `${foam ? 'Foam' : 'An open net'} has only bars, so they take the colours of the drawing, from the foot to the top.` : 'The bars change their colour from the foot to the top.') : object ? (tone === 'own' ? 'The colours of the drawing.' : 'The cells change their colour from the foot to the top.') : holes ? 'The cells are open, so only the bars have a colour. For colours in the cells, give it a floor under 2D into 3D.' : tone === 'own' ? 'The colours of the drawing.' : level ? 'The piece is level, so the colours go from the edge to the middle. For another way, choose a place under Highest place. Climb can be 0.' : 'The colours follow the place you chose under Highest place. Climb can be 0.';
  const l = inks(d), sw = $('swatches'); if (sw.childElementCount !== l.length) sw.innerHTML = l.map((_, i) => `<input type="color" data-ink="${i}" aria-label="Colour ${i + 1}">`).join(''); [...sw.children].forEach((e, i) => { e.value = l[i]; }); $('more').disabled = l.length > 7; $('less').disabled = l.length < (climbing(d) ? 3 : 2); $('ramps').hidden = tone !== 'climb'; $('frame').value = frameColour(d, dark());
  for (const [k, v] of [['look', s.look], ['high', s.high], ['tilt', s.tilt], ['form', s.form], ['net', s.net], ['inside', s.inside === 'auto' ? deep?.became || 'net' : s.inside], ['small', s.small], ['across', s.across ? 'yes' : 'no'], ['tone', tone], ['hand', hand]]) all(`[data-${k}]`).forEach((b) => b.setAttribute('aria-pressed', b.dataset[k] === v));
  $('check-stand').checked = s.stand;
  const grown = NATURE.find((x) => object && x.round === d.round && x.even === d.even && x.ramp.join() === s.ramp.join() && (foam || (s.net === 'open' && s.inside === 'foam'))); all('[data-nature]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.nature === grown?.id));
  $('naturehint').textContent = grown ? grown.say : 'Each one sets cells, bars, depth and colours on your own object, so that whole cells fit.';
  const sum = { object: animal ? `${KINDS[groupOf(s)].t}, ${ANIMAL[animal.animal]}${animal.to !== animal.animal && animal.turn ? ` and ${ANIMAL[animal.to]}` : ''}` : object ? `${KINDS[groupOf(s)].t}, ${foam ? `${mm(sizesOf(s).w)} mm` : `${mm(sizesOf(s).h)} mm high`}` : `Flat, ${shapeName(d)}`, form: s.form === 'flat' ? 'Flat' : `${FORM[s.form][0]}, ${mm(s.bent)} mm`, pattern: d.skin && !foam ? patternOf(d.skin).t : 'Free cells', surface: animal ? `Openings ${animal.open} %` : foam ? grown?.t || 'Foam' : object ? s.net !== 'open' ? NET[s.net][0] : deep?.became === 'foam' || deep?.became === 'double' ? `${deep.became === 'foam' ? 'Foam' : 'Double net'}, ${mm(depth())} mm` : depth() ? `Open net, ${mm(depth())} mm` : NET.open[0] : LOOK[s.look][0], climb: level ? 'Level' : `${HIGH[s.high][0]}, ${mm(s.climb)} mm`, colours: { own: 'Of the drawing', climb: 'Low to high', one: 'One colour' }[tone], fine: `Evenness, roundness`, export: animal ? '3MF, STL' : 'STEP, 3MF, STL' }; for (const k in sum) $('sum-' + k).textContent = sum[k]; $('objectsays').textContent = animal ? sum.object : object ? `${sum.object}, wall ${mm(s.wall)} mm` : `Flat piece, ${mm(d.w)} × ${mm(d.h)} mm`; $('objectpic').setAttribute('d', (KINDS[groupOf(s)]?.icon || 'M2 20L12 9H42L32 20V25H2ZM2 20H32L42 9V14L32 25')); $('tostudio').textContent = `2D into 3D: ${object ? sum.object : `Flat piece, ${mm(d.w)} × ${mm(d.h)} mm`}`;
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
let view = null; try { view = makeViewer($('view')); } catch (e) { console.error(e); say('This browser cannot show 3D. Saving a file still works', 1e9); }
const dark = () => document.documentElement.dataset.theme === 'dark';
let busy = false, large = null, wish = null, turn = null, spinT, saveT;
const spin = (on) => { clearTimeout(spinT); if (on) spinT = setTimeout(() => { $('busy').hidden = false; }, 200); else $('busy').hidden = true; };
const make = async (patch, design) => {
  wish = design ? { patch, design } : { patch: { ...wish?.patch, ...patch }, design: wish?.design }; sync(); if (busy) return; busy = true; spin(true);
  while (wish) {
    const w = wish; wish = null; const t = performance.now();
    try {
      const m = await ask('shape', { dark: dark(), design: w.design, patch: Object.keys(w.patch).length ? w.patch : null });
      settled = m.design; deep = m.deep; d = { ...(wish?.design || m.design), ...wish?.patch }; const size = view ? view.show(m) : null, n = m.idx.length / 3; large = size; if (turn) { view?.look(turn); turn = null; }
      $('info').textContent = `${size ? size.map((v) => mm(v)).join(' × ') + ' mm, ' : ''}${n.toLocaleString('en')} triangles`; window.lastMs = { core: m.ms, all: performance.now() - t, triangles: n };
    } catch (e) { console.error(e); if (view) $('info').textContent = ''; say(e.message, 8000); }
  }
  busy = false; spin(false); sync(); arrange(); cutPlace(); if (here === 'export') exporter.section(); clearTimeout(saveT); saveT = setTimeout(keep, 300);
};
const keep = () => write('design', d);
// undo: one step for one pull of a slider
let [past, future] = lastSteps(), settled = null, held = '', heldT = 0; const now = () => settled || d;
const mark = (what) => { const t = Date.now(); if (what !== held || t - heldT > 700) { past.push(now()); if (past.length > 100) past.shift(); future = []; } held = what; heldT = t; };
const step = (way) => { const [a, b] = way === 'undo' ? [past, future] : [future, past]; if (!a.length) return; b.push(now()); held = ''; d = settled = a.pop(); make({}, d); };
const change = (patch, what = Object.keys(patch)[0]) => { mark(what); d = { ...d, ...patch }; make(patch); }, set = (patch, what = Object.keys(patch)[0]) => change({ solid: { ...solidOf(d), ...patch } }, what), whole = (n, from) => { if (!n) return; mark('all' + Date.now()); turn = from; d = n; make({}, n); };
const put = (k, v) => { if (k === 'amount') set({ amounts: { ...s.amounts, [s.look]: v } }, k); else if (k === 'open') set({ dims: { ...s.dims, animal: { ...sizesOf(s), open: v } } }, k); else if (k === 'mixed') set({ mixed: v / 100 }); else if (k === 'twin') set({ twin: within(v, span()) }); else if (k in FLAT) set({ [k]: v }); else change({ [k]: v }); };
const paintWith = (l, what) => change(withInks(d, l), what);

// ---- controls ----
$('panel').addEventListener('input', (e) => {
  const t = e.target, x = t.dataset; if (x.k) put(x.k, +t.value);
  else if (x.n) { const k = x.n, v = parseFloat(t.value.replace(',', '.')), [lo, hi] = limit(k), fine = v >= lo && v <= hi; if (fine) put(k, WHOLE.includes(k) ? Math.round(v) : v); t.classList.toggle('bad', !fine); }
  else if (x.ink) paintWith(inks(d).map((c, i) => i === +x.ink ? t.value : c), 'ink' + x.ink);
  else if (t.id === 'frame') change({ frame: t.value });
  else if (x.check === 'auto') { const k = t.checked ? 'auto' : deep?.became || 'net'; set({ inside: k, twin: t.checked ? s.twin : within(depth(), span(k)) }); }
  else if (x.check === 'stand') { turn = 'start'; set({ stand: t.checked }); }
});
$('panel').addEventListener('focusout', (e) => { if (e.target.dataset.n) sync(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.look) set({ look: x.look }); else if (x.high) set({ high: x.high }); else if (x.tilt) set({ tilt: x.tilt }); else if (x.form) set({ form: x.form }); else if (x.net) set({ net: x.net }); else if (x.inside) set({ inside: x.inside, twin: within(s.twin, span(x.inside)) }); else if (x.small) set({ small: x.small }); else if (x.across) set({ across: x.across === 'yes' }); else if (x.tone) set({ tone: x.tone }); else if (x.ramp) set({ ramp: RAMPS[x.ramp].solid.ramp });
  else if (x.nature) { const n = natureOf(d, x.nature); if (n) change(n, 'nature' + Date.now()); else say('No whole cell fits in this object. Make its narrowest place wider.', 8000); }
  else if (x.choose) library(x.choose); else if (x.view) view?.look(x.view); else if (x.hand) { hand = x.hand; view?.hand(hand); sync(); } else if (x.zoom) view?.zoom(+x.zoom);
  else if (x.open) open(x.open, here !== x.open, b); else if (x.j) open(x.j, true); else if (x.xopen) exporter.open(); else if (x.do === 'studio') studio.open(d, deep); else if (x.do === 'cut') cutting(cut ? null : { axis: 'y', at: 0.5 }); else if (x.axis) { if (x.axis !== cut.axis) cutting({ axis: x.axis, at: 0.5 }); } else if (x.do === 'flip') cutting({ ...cut, side: -cut.side }); else if (x.mode) { pickMode(x.mode); arrange(); }
  else if (x.do === 'undo' || x.do === 'redo') step(x.do);
  else if (b.id === 'again') set({ seed: s.seed % 9999 + 1 }, 'again');
  else if (b.id === 'more') paintWith([...inks(d), inks(d).at(-1)], 'more'); else if (b.id === 'less') paintWith(inks(d).slice(0, -1), 'less');
  else if (b.id === 'shuffle') change({ seed: d.seed % 9999 + 1 }, 'shuffle');
  else if (b.id === 'look') { theme.set(theme.next()); drawTheme(); }
});
// ---- the cut: a plane that goes through the shape ----
let cut = null; const cutPlace = () => { if (cut && large) $('cut-n').textContent = `${Math.round(cut.at * large['xyz'.indexOf(cut.axis)])} mm`; };
const cutting = (c) => { cut = c; const side = view?.cut(c); if (c) c.side = side; $('cutbar').hidden = !c; document.querySelector('[data-do=cut]').setAttribute('aria-pressed', !!c); if (c) { $('cut-at').value = c.at; all('[data-axis]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.axis === c.axis)); } cutPlace(); };
$('cut-at').addEventListener('input', (e) => cutting({ ...cut, at: +e.target.value }));

// ---- the files ----
const fileName = (d, end) => { const s = solidOf(d), m = rolled(d) && sizesOf(s); return `voronoi-${m ? isAnimal(s.object) ? `${ANIMAL[m.animal]}${m.to !== m.animal && m.turn ? `-${ANIMAL[m.to]}-${m.turn}` : ''}-${m.size}-percent` : isFoam(s.object) ? `foam-${s.object}-${mm(m.w)}mm` : `${s.object}-${s.net === 'open' ? { foam: 'foam', double: 'double-net' }[deep?.became] || 'open' : s.net}-${mm(m.h)}mm-high` : `${LOOK[s.look][0].toLowerCase()}-${s.form}-${mm(d.w)}x${mm(d.h)}mm`}.${end}`; };
const give = (name, blob) => { const a = document.createElement('a'), url = URL.createObjectURL(blob); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
let writer = null;
const exporter = makeExport({
  design: () => d, cells: (d) => rolled(d) ? countOf(d) : d.pts.length, own: (d) => new Blob([toFile(d)]).size,
  ask: (job, more) => (writer ||= hire()).ask(job, { ...more, dark: dark(), title: fileName(more.design, '').slice(0, -1) }),
  snap: (mesh, style, from) => snap({ ...mesh, pos: mesh.pos.slice(), nor: mesh.nor.slice(), idx: mesh.idx.slice(), col: mesh.col.slice() }, from, style),
  save: async (kind, x) => {
    if (kind === 'own') { give(fileName(x.d, 'json'), new Blob([toFile(x.d)], { type: 'application/json' })); return 'Design saved. Open it again in 2D, under More.'; }
    const { file } = await writer.ask('file', { kind }), open = x.facts.open; give(fileName(x.d, { mf: '3mf', stl: 'stl', step: 'step' }[kind]), new Blob([file], { type: { mf: 'model/3mf', stl: 'model/stl', step: 'model/step' }[kind] }));
    return `${{ mf: '3MF', stl: 'STL', step: 'STEP' }[kind]} saved. ${kind === 'step' ? '' : open ? `The shape is not fully closed, ${open} edges are open. Your slicer may have to repair it.` : 'The shape is closed.'}${kind === 'stl' ? ' Choose mm when you open it.' : ''}`;
  }
});

// ---- one open section at a time. Beside the picture and on a phone it is a list, below the picture the sections are tabs ----
const panel = $('panel'), { phone, low, below: tabs, show: showMode, pick: pickMode } = globalThis.voronoiControls; let here = '', tab = 'start';
const arrange = () => {
  showMode(); const below = tabs(); if (below && here) tab = here; if (!there(tab)) tab = 'object'; if (below) here = tab === 'start' ? '' : tab; if (!there(here)) here = '';
  document.body.classList.toggle('list', !below);
  IDS.filter(there).forEach((id, i) => { for (const e of [$('sec-' + id), $('rail-' + id)]) if (e) { e.classList.toggle('odd', i % 2 > 0); e.classList.toggle('even', i % 2 === 0); } });
  for (const id of IDS) { const on = below ? id === tab : id === 'start' || id === here; $('bd-' + id).hidden = !on; $('sec-' + id).classList.toggle('on', on && id !== (below ? '' : 'start')); all(`[data-open=${id}]`).forEach((b) => b.setAttribute('aria-expanded', on)); const r = $('rail-' + id); if (r) { r.style.setProperty('--v', id === tab ? 1 : 0); r.classList.toggle('in', id === tab); } }
};
// the line that was tapped stays under the finger, unless its section would then be cut off
const open = (id, on, from) => {
  const was = from?.getBoundingClientRect().top; here = on && id !== 'start' ? id : ''; if (on || tab === id) tab = on ? id : 'start'; arrange(); if (here === 'export') exporter.section(); else exporter.stop();
  if (tabs() || !from) return; const b = panel.getBoundingClientRect(); panel.scrollTop += from.getBoundingClientRect().top - was; const q = $('sec-' + id).getBoundingClientRect(); if (q.bottom > b.bottom) panel.scrollTop += Math.min(q.bottom - b.bottom, q.top - b.top); if (q.top < b.top) panel.scrollTop += q.top - b.top;
};
addEventListener('resize', arrange);
document.addEventListener('keydown', (e) => {
  if (e.target instanceof Element && e.target.matches('.n')) { if (e.key === 'Enter') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey) { const k = e.key.toLowerCase(); if (k === 'z' || k === 'y') { e.preventDefault(); step(k === 'y' || e.shiftKey ? 'redo' : 'undo'); } return; }
  const l = IDS.filter(there).slice(1); if (!e.altKey && l[+e.key - 1]) { const id = l[+e.key - 1]; open(id, tabs() || here !== id, tabs() ? null : document.querySelector(`[data-open=${id}]`)); }
});
const guide = makeTour({ $, open, isOpen: (id) => tabs() ? tab === id : id === 'start' || here === id, panel, tabs, steps: [
  ['#dims', 'One design, two views', 'The dark half shows where you are. 2D and 3D show the same design. What you change here is changed there too, and Undo goes on in both.'],
  ['start', 'Start here', 'Take a ready design and change it as you like, or set the number of cells and the width of the bars. These stay in sight all the time.'],
  ['object', 'Turn 2D into 3D', 'Give your drawing height, wrap it around a vase or a lamp shade, or make an animal with new cells. This has a page of its own, where you change the size on a drawing with real measures. Only one section is open at a time, and the list stays where it is.'],
  ['pattern', 'Change the cells', 'Every pattern is shown on your own object.'],
  ['surface', 'Change the surface', 'An open net, pebbles, raised bars or hollows. Depth leads from one net to two nets and then to foam. A flat piece can also have blocks and facets.'],
  ['colours', 'Colour it', 'Keep the colours of the drawing, or let them change from low to high.'],
  ['#move', 'Look around', 'Drag to turn the shape. Choose Move to push it aside instead. Zoom with the buttons, the mouse wheel or two fingers. Reset brings it back. Cut opens the shape along X, Y or Z.'],
  ['.modes', 'Move the controls', 'They are at the side or below the shape, the same as in 2D.'],
  ['export', 'Save your file', 'Export shows every format on your own shape. A full page tells you what each one keeps and loses, before you save.', null, true]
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
const snap = (m, from, style) => { if (!small) { document.body.append(shot); small = makeViewer(shot); } small.dark(dark()); small.size(); small.show(m, style); small.look(from || 'start'); return small.picture(); };
const shoot = async (design, patch, from, what) => { while (crew.length < MANY) crew.push(hire()); const m = await crew.reduce((a, b) => b.waiting.size < a.waiting.size ? b : a).ask('other', { design, patch, dark: dark(), what }); return `<img src="${snap(m, from)}" alt="">`; };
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
  ready: { open: (id, close) => tried(async () => { const x = ready(id); studio.open(bring(d, await readyDesign(id)), null, { title: x.t, look: x.look, use: (n) => { close(); whole(n, x.look); } }); }), groups: GROUPS, list: READY.map(({ id, t, group, use, how, print }) => ({ id, t, group, use, how: `${how} ${print}` })), pic, draw: async (id) => picture(d, await only(id), ready(id).look), take: [['all', 'Everything', `Tap a design to look at it, change it and use it. It replaces shape, cells, colours, object, relief and form. Afterwards you can still change each of them. Undo brings your design back. <a href="${CC0}" target="_blank" rel="noopener">Licence CC0</a>`], ['solid', 'Only relief and form', 'Each picture is your own cells with the object, relief and form of a ready design.']] }
});
const studio = makeStudio({
  hire, makeViewer, dark, picture: (d, solid) => picture(d, { solid: { ...solidOf(d), ...solid, stand: false } }, 'start'),
  flat: (d) => { const n = valid({ ...(d.flat || d), solid: null }), c = colour(n), ring = (l) => 'M' + l.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L') + 'Z'; return `<svg viewBox="0 0 ${n.w} ${n.h}" aria-hidden="true"><path fill="${frameColour(n, dark())}" fill-rule="evenodd" d="${region(n).map(ring).join('')}"/>${work(n).cells.map((x) => `<path fill="${c(x.i)}" fill-rule="evenodd" d="${x.paths.map((q) => toPath(q)).join('')}"/>`).join('')}</svg>`; },
  sheet: (e, own) => { const d = e.flat || e, n = own ? { ...d, solid: null } : edit({ ...d, solid: null }, { shape: 'rect', w: 200, h: 120, count: Math.min(90, d.count) }); return { cells: work(n).cells.map((x) => toPoints(x.paths[0], 0.5).map((p) => [p[0] / n.w, 1 - p[1] / n.h])), ratio: n.h / n.w }; },
  forms: tiles('form', FORM, 'Form of the whole piece', 3), relief: (d) => { const s = solidOf(d); return `${LOOK[s.look][0]}, ${mm(s.amounts[s.look] ?? AMOUNT[s.look])} mm`; },
  done: (n) => { const was = d.flat && s.object; whole(n, solidOf(n).object === s.object ? null : 'start'); if (n.flat && n.solid.object !== was) say(`Wrapped around the ${nameOf(n.solid)}. 2D now shows it laid flat, with the same cells.`, 8000); else if (was && !n.flat) say('Your flat drawing from before is back.'); }
});
const flatSquare = (id) => { const p = patternOf(id), n = valid({ v: 2, w: 40, h: 40, look: 'both', skin: id, palette: p.col, mix: id, count: Math.min(30, Math.round(p.n / 4)), gap: p.gap * 7.5, rim: 0, round: p.round }), c = colour(n); return `<svg viewBox="0 0 40 40" aria-hidden="true"><rect width="40" height="40" fill="${frameColour(n, dark())}"/>${work(n).cells.map((x) => `<path fill="${c(x.i)}" fill-rule="evenodd" d="${x.paths.map((q) => toPath(q)).join('')}"/>`).join('')}</svg>`; };

sync(); arrange(); drawTheme(); view?.size(); make({}, d); addEventListener('pagehide', () => { keep(); keepSteps(past, future); }); addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); }); window.viewer = view; window.studio = Object.defineProperty(studio, 'now', { get: () => d });
teaser($, flatSquare, ['netvase', 'sound', 'lotus', 'cat'].map((id) => `<img src="${pic(id)}" alt="">`)); // the last three were chosen by the owner
window.recipePicture = async (id) => { const { RECIPES, solidFor, cellsOf } = await import('../app/recipes.js'), r = RECIPES.find((x) => x.id === id); return (await shoot(edit(valid({}), { count: cellsOf(r), solid: { ...FLAT, ...solidFor(r) } }), null, 'start', 'shape')).match(/src="([^"]+)/)[1]; }; // a thumbnail of a recipe, for the script that takes them
window.readyPicture = async (id, patch = {}, solid = {}, from) => { const n = await readyDesign(id); return (await shoot(n, { ...patch, solid: { ...n.solid, ...solid } }, from || ready(id).look, 'shape')).match(/src="([^"]+)/)[1]; }; // for the scripts that take pictures
