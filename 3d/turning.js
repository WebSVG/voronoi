// How a flat drawing becomes solid, as a small moving line drawing: it gets height, it is wrapped around an object, or new cells fill a ball.
// cells: polygons of the flat drawing, each place as [u, v] from 0 to 1, v up. ratio: height by width of the drawing
import { inGroup } from '../app/recipes.js';
import { OBJECTS, GROUPS, bodyOf, dimsOf, radius } from '../app/objects.js';
const LONG = 1700, mix = (a, b, t) => a + (b - a) * t, soft = (t) => t * t * (3 - 2 * t), still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const lift = (cells, ratio) => (t, W, H) => {
  const a = -0.5 * t, tilt = mix(1, 0.55, t), high = 0.13 * t, s = Math.min(W * 0.86, H * 0.86 / ratio) * mix(1, 0.9, t), at = ([u, v], z) => { const x = u - 0.5, y = (v - 0.5) * ratio; return [W / 2 + (x * Math.cos(a) - y * Math.sin(a)) * s, H / 2 - ((x * Math.sin(a) + y * Math.cos(a)) * tilt + z - high / 2) * s]; };
  return [0, 1, 2, 3, 4, 5].flatMap((i) => cells.map((c) => [i === 5 ? 1 : 0.22 * t, c.map((p) => at(p, high * i / 5))]));
};
// the sheet keeps its length while it bends, so nothing seems to stretch
const wrap = (cells, ratio, group) => {
  const id = GROUPS[group].of, [w, h, form] = bodyOf(id, { ...dimsOf(id), ...inGroup(group)[0]?.dims, wall: 2 }), kind = OBJECTS[id].kind, R = (v) => w / 2 * radius(kind, v, form), mean = [0.1, 0.3, 0.5, 0.7, 0.9].reduce((a, v) => a + R(v) / 5, 0);
  return (t, W, H) => {
    const q = Math.max(t, 0.001), tall = mix(2 * Math.PI * mean * ratio, h, soft(t)), turn = Math.PI * q, wide = 2 * mean / q * (turn > Math.PI / 2 ? 1 : Math.sin(turn)), s = Math.min(W * 0.9 / Math.max(wide, t * w), H * 0.84 / (tall + 0.25 * w * t)), out = [];
    const at = ([u, v]) => { const r = mix(mean, R(v), t), bend = r / q, a = (u - 0.5) * 2 * turn, deep = bend * (1 - Math.cos(a)) - r; return [W / 2 + bend * Math.sin(a) * s, H / 2 - ((v - 0.5) * tall + deep * 0.28 * t) * s]; };
    for (const c of cells) { const u = c.reduce((a, p) => a + p[0] / c.length, 0), back = Math.cos((u - 0.5) * 2 * turn) < 0; out[back ? 'unshift' : 'push']([back ? 0.25 : 1, c.map(at)]); } return out;
  };
};
const fill = () => {
  const spots = Array.from({ length: 60 }, (_, i) => { const z = 1 - 2 * (i + 0.5) / 60, a = i * 2.4, r = Math.cbrt(((i * 37) % 60 + 8) / 68) * 0.86, k = Math.sqrt(1 - z * z); return [k * Math.cos(a) * r, z * r, k * Math.sin(a) * r, 0.1 + (i * 7 % 5) * 0.022, i * 23 % 60 / 60]; }), ring = (x, y, r) => Array.from({ length: 28 }, (_, i) => [x + r * Math.cos(i / 14 * Math.PI), y + r * Math.sin(i / 14 * Math.PI)]);
  return (t, W, H) => { const s = Math.min(W, H) * 0.4; return [[0.9, ring(W / 2, H / 2, s)], ...spots.map(([x, y, z, r, when]) => [0.35 + 0.5 * (z + 1) / 2, ring(W / 2 + x * s, H / 2 + y * s, s * r * soft(Math.min(1, Math.max(0, t * 2 - when))))])]; };
};
export const WAY = { flat: lift, ball: fill, animal: fill }; // the others are wrapped

/** plays once. asked: somebody pressed play, so it also moves when the system asks for less motion. box gets the class 'made' at the end, where the real picture takes over. Returns stop() */
export const play = (canvas, id, cells, ratio, wait = 0, asked = false) => {
  const box = canvas.parentElement; if (still() && !asked) { box.classList.add('made'); return () => {}; } box.classList.remove('made');
  const shape = (WAY[id] || wrap)(cells, ratio, id), W = canvas.clientWidth, H = canvas.clientHeight, k = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d'), from = performance.now() + wait + 350; let on = true; canvas.width = W * k; canvas.height = H * k; g.scale(k, k); g.strokeStyle = getComputedStyle(canvas).color; g.lineWidth = 1.3; g.lineJoin = 'round';
  const step = (now) => {
    if (!on) return; const t = Math.min(1, Math.max(0, (now - from) / LONG)); g.clearRect(0, 0, W, H);
    for (const [light, l] of shape(soft(t), W, H)) { g.globalAlpha = light; g.beginPath(); l.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); g.stroke(); }
    if (t < 1) requestAnimationFrame(step); else box.classList.add('made');
  };
  requestAnimationFrame(step); return () => { on = false; };
};
