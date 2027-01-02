// Foam as it grows in nature, a trial. Each style sets what makes one foam look different from another: how large and how even the cells are, how thick and how round the bars, and how deep. room: how much of the space in the middle it may take at first.
// A style works on the object of the user, so its numbers are in widths of a cell. `cell` is the width in mm it likes best. Where whole cells of that width don't fit, they get smaller until they do, see `first` and `starts` in ../core/src/foam.rs
import { OBJECTS, bodyOf, areaOf, deepest, rollOf, isFoam, isRound } from '../app/objects.js';
import { LIM, solidOf, sizesOf } from '../app/design.js';

export const NATURE = [
  { id: 'soap', t: 'Soap foam', say: 'Dry soap foam: large bubbles of mixed sizes, with thin edges.', cell: 19, bar: 0.07, round: 10, even: 2, deep: 2.2, room: 0.85, ramp: ['#5f8fc4', '#7fb7d6', '#b9d8e8', '#d9c9ea'] },
  { id: 'lava', t: 'Lava foam', say: 'Reticulite, the lightest stone: lava glass that froze as a fine net of edges.', cell: 11.5, bar: 0.085, round: 25, even: 10, deep: 2.6, room: 0.6, ramp: ['#6b4a1e', '#a37a2e', '#c99b45', '#dcb968'] },
  { id: 'pith', t: 'Plant pith', say: 'The soft middle of a stem, such as elder: even cells, rounded where they meet.', cell: 13, bar: 0.15, round: 65, even: 10, deep: 2.6, room: 0.6, ramp: ['#a9b97c', '#cfd3a0', '#e8e3c4', '#f3eedb'] },
  { id: 'milk', t: 'Milk foam', say: 'Wet foam: round bubbles in thick walls, with small windows between them.', cell: 15, bar: 0.21, round: 100, even: 5, deep: 2, room: 0.6, ramp: ['#d8c2a4', '#eadcc6', '#f6eee2', '#fbf8f2'] }
];
// about so many cells in all, so that a large object doesn't take long: its cells grow with it
const MANY = 650;
const r1 = (v) => Math.round(v * 10) / 10, clamp = (v, [a, b]) => Math.min(b, Math.max(a, v));
/** what changes in a design for this style, or null where no whole cell fits */
export const natureOf = (d, id) => {
  const n = NATURE.find((x) => x.id === id), s = solidOf(d), o = OBJECTS[s.object]; if (!o) return null;
  const more = { skin: null, follow: false, even: n.even, round: n.round }, solid = { ...s, net: 'open', inside: 'foam', small: 'even', tone: 'climb', ramp: n.ramp };
  if (isFoam(s.object)) { const w = sizesOf(s).w, cell = Math.max(n.cell, 9); return { ...more, count: Math.round(clamp(0.52 * (w / cell) ** 3, o.cells)), gap: r1(clamp(n.bar * cell, o.bars)), solid }; }
  if (!isRound(s.object)) return null;
  const size = bodyOf(s.object, sizesOf(s)), large = Math.max(n.cell, Math.sqrt(areaOf(s.object, size, 1) * n.deep / MANY));
  // first with a wide opening left in the middle, so that it stays a vase or a lamp shade. Where that would take too many cells, the foam may fill more of it
  for (const share of [n.room, 1]) for (let cell = large; cell > 5; cell *= 0.97) {
    const gap = r1(Math.max(0.8, n.bar * cell)), wall = r1(Math.max(0.8, gap * 0.5)), most = deepest(s.object, size, wall) * share; // the space behind the net
    const need = Math.max(0.65 * cell, 2 * wall + 3 * gap) + 0.8 * cell - 2 * wall; if (need > most - 0.3) continue;
    const roll = rollOf(s.object, size, wall); let m = 0; for (let i = 0; i <= 200; i++) m += roll.r(roll.long * i / 200) / 201;
    const count = Math.ceil(2 * Math.PI * m * m * roll.long / cell / cell), twin = r1(Math.min(most, Math.max(need + 0.3, n.deep * cell - 2 * wall)));
    if (count > LIM.count[1] || (share < 1 && count * (twin + 2 * wall) / cell > MANY * 0.9)) break;
    return { ...more, count: Math.max(12, count), gap, solid: { ...solid, wall, twin } };
  }
  return null;
};
