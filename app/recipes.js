// What people choose, as data: each line is one object. It takes no code to add one, and core/tests/recipes.test.mjs checks all of them.
// id: 'group/name', see GROUPS in objects.js. It is kept in designs, so it never changes. t: its name. dims: sizes that differ from those of the object.
// few: the sliders to show first, otherwise those of the group. cells: how many suit it, otherwise as many as the group. start, note: like in the group, only for this one
import { GROUPS } from './objects.js';
export const FEW = {vase: ['h', 'w', 'neck', 'flare'], lamp: ['h', 'top', 'low', 'belly'], hang: ['h', 'low', 'top', 'curve'], candle: ['h', 'low', 'top', 'belly'], pot: ['h', 'top', 'low', 'belly'], bowl: ['h', 'top', 'low', 'curve'], cup: ['h', 'top', 'low'], roller: ['h', 'low', 'top', 'rings']};
export const CELLS = {vase: 60, lamp: 70, hang: 80, candle: 70, pot: 70, bowl: 80, cup: 90, roller: 110};
export const RECIPES = [
  { id: 'vase/classic', t: 'Classic', dims: {} },
  { id: 'vase/bottle', t: 'Bottle', dims: { h: 180, w: 76, at: 30, neck: 24, foot: 85, flare: 30 } },
  { id: 'vase/tulip', t: 'Tulip', dims: { h: 130, w: 80, at: 38, neck: 48, foot: 50, flare: 60 } },
  { id: 'vase/amphora', t: 'Amphora', dims: { h: 170, w: 100, at: 62, neck: 36, foot: 36, flare: 60 } },
  { id: 'vase/twisted-square', t: 'Twisted square', dims: { h: 150, w: 80, at: 40, neck: 46, foot: 70, flare: 40, above: 2, many: 4, strong: 90, twist: 90 } },
  { id: 'vase/flower', t: 'Flower', dims: { h: 120, w: 96, at: 45, neck: 44, foot: 55, flare: 100, above: 4, many: 6 } },
  { id: 'vase/spiral', t: 'Spiral', dims: { h: 170, w: 84, at: 36, neck: 40, foot: 70, flare: 50, above: 3, many: 9, twist: 120 } },
  { id: 'lamp/cone', t: 'Cone', dims: {} },
  { id: 'lamp/drum', t: 'Drum', dims: { h: 130, top: 120, low: 120 } },
  { id: 'lamp/barrel', t: 'Barrel', dims: { h: 130, top: 80, low: 80, belly: 24 } },
  { id: 'lamp/tulip', t: 'Tulip', dims: { h: 130, top: 120, low: 50, curve: 100 } },
  { id: 'lamp/star', t: 'Star', dims: { h: 120, top: 70, low: 130, above: 4, many: 5 } },
  { id: 'lamp/twisted-hexagon', t: 'Twisted hexagon', dims: { h: 140, top: 80, low: 120, above: 2, many: 6, twist: 60 } },
  { id: 'lamp/lantern', t: 'Lantern', dims: { h: 150, top: 70, low: 70, belly: 12, rings: 5, out: 8 } },
  { id: 'lamp/pleats', t: 'Pleats', dims: { h: 120, top: 70, low: 140, above: 3, many: 24 } },
  { id: 'hang/bell', t: 'Bell', dims: { h: 130, top: 46, low: 180, curve: -60 } },
  { id: 'hang/wide', t: 'Wide', dims: { h: 90, top: 46, low: 220, curve: -80 } },
  { id: 'hang/trumpet', t: 'Trumpet', dims: { h: 180, top: 44, low: 170, curve: 100 } },
  { id: 'hang/drop', t: 'Drop', dims: { h: 190, top: 44, low: 70, belly: 42 } },
  { id: 'hang/ripples', t: 'Ripples', dims: { h: 170, top: 46, low: 150, curve: -40, rings: 5, out: 7 } },
  { id: 'hang/blossom', t: 'Blossom', dims: { h: 130, top: 46, low: 200, curve: -70, above: 4, many: 8 } },
  { id: 'hang/turning', t: 'Turning', dims: { h: 190, top: 46, low: 130, curve: -50, above: 3, many: 7, twist: 180 } },
  { id: 'candle/led-candle-75-mm', t: 'LED candle 75 mm', dims: { h: 110, top: 92, low: 92 } },
  { id: 'candle/led-candle-68-mm', t: 'LED candle 68 mm', dims: { h: 140, top: 84, low: 84 } },
  { id: 'candle/tea-light', t: 'Tea light', dims: { h: 80, top: 60, low: 70, belly: 8 } },
  { id: 'candle/lotus', t: 'Lotus', dims: { h: 75, top: 110, low: 64, curve: 40, above: 4, many: 8 } },
  { id: 'candle/square', t: 'Square', dims: { h: 130, top: 100, low: 100, above: 2, many: 4 } },
  { id: 'candle/flame', t: 'Flame', dims: { h: 150, top: 50, low: 80, belly: 14, above: 3, many: 6, twist: 120 } },
  { id: 'pot/pot', t: 'Pot', dims: { h: 95, top: 112, low: 80 } },
  { id: 'pot/round', t: 'Round', dims: { h: 90, top: 92, low: 66, belly: 18 } },
  { id: 'pot/cube', t: 'Cube', dims: { h: 90, top: 100, low: 96, above: 2, many: 4 } },
  { id: 'pot/facets', t: 'Facets', dims: { h: 100, top: 120, low: 76, above: 2, many: 8, twist: 45 } },
  { id: 'pot/shell', t: 'Shell', dims: { h: 90, top: 130, low: 70, curve: 50, above: 3, many: 12, twist: 40 } },
  { id: 'pot/steps', t: 'Steps', dims: { h: 110, top: 110, low: 90, rings: 4, out: 5 } },
  { id: 'bowl/bowl', t: 'Bowl', dims: { h: 70, top: 180, low: 70, curve: 70 } },
  { id: 'bowl/plate', t: 'Plate', dims: { h: 30, top: 220, low: 110, curve: 20 } },
  { id: 'bowl/deep', t: 'Deep', dims: { h: 110, top: 160, low: 60, curve: 100 } },
  { id: 'bowl/flower', t: 'Flower', dims: { h: 70, top: 200, low: 80, curve: 50, above: 4, many: 7 } },
  { id: 'bowl/swirl', t: 'Swirl', dims: { h: 80, top: 190, low: 80, curve: 60, above: 3, many: 8, twist: 75 } },
  { id: 'bowl/oval', t: 'Oval', dims: { h: 65, top: 210, low: 100, curve: 60, above: 1, strong: 60 } },
  { id: 'bowl/open', t: 'Open', dims: { h: 80, top: 200, low: 60, curve: -60 } },
  { id: 'cup/cup', t: 'Cup', dims: { h: 100, top: 78, low: 78 } },
  { id: 'cup/hexagon', t: 'Hexagon', dims: { h: 100, top: 78, low: 78, above: 2, many: 6 } },
  { id: 'cup/twist', t: 'Twist', dims: { h: 105, top: 82, low: 82, above: 2, many: 5, twist: 70 } },
  { id: 'cup/waist', t: 'Waist', dims: { h: 105, top: 88, low: 84, belly: -12 } },
  { id: 'cup/flutes', t: 'Flutes', dims: { h: 100, top: 84, low: 76, above: 3, many: 16 } },
  { id: 'cup/oval', t: 'Oval', dims: { h: 100, top: 110, low: 104, above: 1, strong: 70 } },
  { id: 'roller/roller', t: 'Roller', dims: { h: 110, top: 58, low: 58 } },
  { id: 'roller/barrel', t: 'Barrel', dims: { h: 110, top: 46, low: 46, belly: 8 } },
  { id: 'roller/waist', t: 'Waist', dims: { h: 110, top: 66, low: 66, belly: -9 } },
  { id: 'roller/rings', t: 'Rings', dims: { h: 110, top: 54, low: 54, rings: 5, out: 5 } }
];
export const inGroup = (g) => RECIPES.filter((r) => r.id.startsWith(g + '/'));
/** the relief settings and sizes of a recipe, as a part of design.solid */
export const solidFor = (r) => { const g = r.id.split('/')[0], { of, start } = GROUPS[g]; return { ...start, ...r.start, object: of, made: r.id, dims: { [of]: r.dims } }; };
export const fewOf = (r, g) => r?.few || FEW[g] || [], cellsOf = (r) => r.cells || CELLS[r.id.split('/')[0]];
