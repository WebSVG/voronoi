// Built-in outlines, in mm, inside the box 0..w, 0..h. Curves are fine enough to cut.
const arc = (cx, cy, rx, ry, from, to) => {
  const span = Math.abs(to - from), r = Math.max(rx, ry), n = Math.max(8, Math.ceil(span / Math.min(0.1, 2 * Math.acos(Math.max(0, 1 - 0.01 / r)))));
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + (to - from) * i / n; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
};
const PI = Math.PI;
export const OUTLINES = {
  rect: (w, h) => [[0, 0], [w, 0], [w, h], [0, h]],
  round: (w, h) => arc(w / 2, h / 2, w / 2, h / 2, 0, 2 * PI).slice(0, -1),
  arch: (w, h) => { const r = Math.min(h * 0.75, w / 2); return [...arc(w / 2, r, w / 2, r, PI, 2 * PI), [w, h], [0, h]]; },
  leaf: (w, h) => { const n = 80, x = (i) => w * i / n; return [...Array.from({ length: n }, (_, i) => [x(i), h / 2 - h / 2 * Math.sin(PI * i / n)]), ...Array.from({ length: n }, (_, i) => [w - x(i), h / 2 + h / 2 * Math.sin(PI * i / n)])]; }
};
export const outline = (name, w, h) => [(OUTLINES[name] || OUTLINES.rect)(w, h)];
