// Draws the pictures of the user guide with the engine itself: node app/guide/make.mjs
import { writeFileSync } from 'node:fs';
import { check, work, colour } from '../design.js';
import { ringPath, toPath } from '../../engine/index.js';

const svg = (o, dots = false) => {
  const d = check({ w: 120, h: 80, count: 26, gap: 3, rim: 3.5, ...o }), out = work(d), edge = out.region.map((r) => ringPath(r)).join(''), cell = (c) => c.paths.map((p) => toPath(p)).join('');
  let b = d.look === 'frame' ? `<path fill="#24404D" fill-rule="evenodd" d="${edge}${out.cells.map(cell).join('')}"/>`
    : d.look === 'pieces' ? out.cells.map((c) => `<path fill="${colour(d)(c.i)}" fill-rule="evenodd" d="${cell(c)}"/>`).join('')
    : `<path fill="none" stroke="#17242B" stroke-width=".8" d="${edge}${out.lines.map(([p, q]) => `M${p.map((v) => v.toFixed(2)).join(' ')}L${q.map((v) => v.toFixed(2)).join(' ')}`).join('')}"/>`;
  if (dots) b += d.pts.map(([u, v]) => `<circle cx="${(u * d.w).toFixed(1)}" cy="${(v * d.h).toFixed(1)}" r="1.6" fill="#B4430F"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${d.w + 2} ${d.h + 2}">${b}</svg>\n`;
};
const PICTURES = {
  frame: [{ look: 'frame' }], pieces: [{ look: 'pieces' }], lines: [{ look: 'lines' }],
  even0: [{ even: 0, seed: 3 }, true], even10: [{ even: 10, seed: 3 }, true],
  centre: [{ density: 'centre', count: 60, gap: 2 }], left: [{ density: 'left', count: 60, gap: 2 }],
  round0: [{ round: 0, count: 12 }], round50: [{ round: 50, count: 12 }], round100: [{ round: 100, count: 12 }]
};
for (const [name, args] of Object.entries(PICTURES)) writeFileSync(new URL(name + '.svg', import.meta.url), svg(...args));
