// Draws the pictures of both guides with the engine itself: node app/guide/make.mjs
// Moving pictures are plain SVG: all frames are in the file and a small style shows them in turn.
import { writeFileSync } from 'node:fs';
import { check, work, colour } from '../design.js';
import { ringPath, toPath } from '../../engine/index.js';

const BASE = { w: 120, h: 80, count: 14, even: 6, gap: 3.5, rim: 4, seed: 3 };
const short = (s) => s.replace(/\d+\.\d+/g, (v) => String(+(+v).toFixed(1))); // 0.1 mm is finer than the screen
const circles = (d, r = 1.4) => d.pts.map(([u, v]) => `<circle cx="${u * d.w}" cy="${v * d.h}" r="${r}" fill="#1F7BFD" stroke="#000" stroke-width="1"/>`).join('');
const draw = (o, dots = false) => {
  const d = check({ ...BASE, ...o }), out = work(d), edge = out.region.map((r) => ringPath(r)).join(''), cell = (c) => c.paths.map((p) => toPath(p)).join('');
  const b = d.look === 'frame' ? `<path fill="#24404D" fill-rule="evenodd" d="${edge}${out.cells.map(cell).join('')}"/>`
    : d.look === 'pieces' ? `<path fill="#fff" stroke="#A9B6BB" stroke-width=".5" d="${edge}"/>` + out.cells.map((c) => `<path fill="${colour(d)(c.i)}" fill-rule="evenodd" d="${cell(c)}"/>`).join('')
    : `<path fill="none" stroke="#17242B" stroke-width=".8" d="${edge}${out.lines.map(([p, q]) => `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`).join('')}"/>`;
  return short(b + (dots ? circles(d) : ''));
};
const mouse = (x, y) => short(`<path transform="translate(${x} ${y}) scale(.8)" d="M0 0V13L3.4 10L5.8 15.4L8.2 14.3L5.8 9H10Z" fill="#fff" stroke="#17242B" stroke-width="1.2"/>`);
const file = (body, w = 120, h = 80, style = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${w + 2} ${h + 2}">${style}${body}</svg>\n`;
// back: play to the end and then backwards; rest: how many turns the first and last frame stay
const film = (frames, { seconds, back = false, rest = back ? 4 : 1, w, h, still = frames.length - 1 }) => {
  const turns = frames.map((_, i) => i === 0 || i === frames.length - 1 ? rest : 1), all = turns.reduce((a, b) => a + b); let t = 0;
  const pc = (v) => +(100 * v / all).toFixed(2) + '%';
  const keys = turns.map((n, i) => { const a = t, b = t += n; return `@keyframes k${i}{0%{visibility:${a ? 'hidden' : 'visible'}}${a ? `${pc(a)}{visibility:visible}` : ''}${b < all ? `${pc(b)},100%{visibility:hidden}` : '100%{visibility:visible}'}}#f${i}{animation-name:k${i}}`; }).join('');
  const style = `<style>.f{visibility:hidden;animation:${seconds}s step-end infinite${back ? ' alternate' : ''}}${keys}@media(prefers-reduced-motion:reduce){.f{animation:none!important}#f${still}{visibility:visible}}</style>`;
  return file(frames.map((b, i) => `<g class="f" id="f${i}">${b}</g>`).join(''), w, h, style);
};
const steps = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);

const pts = check(BASE).pts, bars = { pts };
const near = pts.reduce((b, p, i) => Math.hypot(p[0] - 0.45, p[1] - 0.5) < Math.hypot(pts[b][0] - 0.45, pts[b][1] - 0.5) ? i : b, 0);
const spots = [[0.3, 0.3], [0.62, 0.38], [0.42, 0.72], [0.8, 0.7]];
const more = (n) => [...pts, ...spots.slice(0, n)];
const ring = (n, r, s = 1) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n * s; return [0.5 + r(a) * Math.cos(a), 0.5 + r(a) * Math.sin(a)]; });
const flower = { name: 'Flower', rings: [ring(160, (a) => 0.42 + 0.08 * Math.cos(6 * a)), ring(60, () => 0.13, -1)] };

const FILMS = {
  resize: film(steps(16, (t) => {
    const w = Math.round(mix(80, 170, ease(t))), h = 64, x = w + 5;
    return `<text x="${w / 2}" y="10" font-family="Segoe UI,system-ui,sans-serif" font-size="9" text-anchor="middle" fill="#54636B">${w} mm</text><g transform="translate(0 16)">${draw({ w, h, pts })}<rect x="${x}" y="${h / 2 - 7}" width="2.6" height="14" rx="1.3" fill="#1B5E8C"/>${mouse(x + 1, h / 2)}</g>`;
  }), { seconds: 2.6, back: true, w: 190, h: 82 }),
  outlines: film(['rect', 'round', 'arch', 'leaf'].map((shape) => draw({ shape, count: 24 })), { seconds: 6, still: 2 }),
  import: film([draw({ shape: 'custom', custom: { ...flower, rings: flower.rings.slice(0, 1) }, w: 80, count: 24 }), draw({ shape: 'custom', custom: flower, w: 80, count: 24 })].map((b) => `<g transform="translate(20 0)">${b}</g>`), { seconds: 4 }),
  count: film(steps(9, (t) => draw({ count: Math.round(mix(6, 60, t * t)), gap: 2.4 })), { seconds: 3.6, back: true, rest: 2 }),
  even: film([0, 5, 10].map((even) => draw({ even, count: 26 }, true)), { seconds: 5 }),
  density: film(['left', 'centre', 'edge', 'top'].map((density) => draw({ density, count: 55, gap: 2 })), { seconds: 6, still: 1 }),
  move: film(steps(16, (t) => {
    const a = pts[near], p = [a[0] + 0.17 * ease(t), a[1] - 0.2 * ease(t)];
    return draw({ pts: pts.map((q, i) => i === near ? p : q) }, true) + mouse(p[0] * 120, p[1] * 80);
  }), { seconds: 2, back: true }),
  add: film([0, 1, 2, 3, 4].map((n) => { const p = spots[Math.max(0, n - 1)]; return draw({ pts: more(n) }, true) + mouse(p[0] * 120, p[1] * 80); }), { seconds: 5 }),
  remove: film([4, 3, 2, 1, 0].map((n) => { const p = spots[Math.min(3, n)]; return draw({ pts: more(n) }, true) + mouse(p[0] * 120, p[1] * 80); }), { seconds: 5, still: 0 }),
  gap: film(steps(12, (t) => draw({ ...bars, gap: mix(1, 9, t) })), { seconds: 1.8, back: true, still: 6 }),
  rim: film(steps(12, (t) => draw({ ...bars, rim: mix(1, 13, t) })), { seconds: 1.8, back: true, still: 6 }),
  round: film(steps(12, (t) => draw({ ...bars, round: Math.round(100 * t) })), { seconds: 1.8, back: true, still: 6 }),
  tool: film([0, 5, 10, 16].map((tool) => draw({ ...bars, round: 0, tool })), { seconds: 5 }),
  relax: film([0, 1, 2, 3, 4, 6, 8, 11, 15, 20].map((relax) => draw({ relax, even: 0, count: 26 }, true)), { seconds: 2.4, back: true }),
  effects: film(steps(12, (t) => `<filter id="d${Math.round(11 * t)}" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="turbulence" baseFrequency=".03" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${(9 * t).toFixed(1)}" xChannelSelector="R" yChannelSelector="G"/></filter><g filter="url(#d${Math.round(11 * t)})">${draw({ ...bars, w: 108, h: 70 })}</g>`), { seconds: 2, back: true })
};
const PICTURES = { ...FILMS, ...Object.fromEntries(['frame', 'pieces', 'lines'].map((look) => [look, file(draw({ look, count: 26, gap: 3 }))])) };
for (const [name, text] of Object.entries(PICTURES)) writeFileSync(new URL(name + '.svg', import.meta.url), text);
