import { ringPath, toPath } from './corners.js';

// CAD programs read SVG numbers as 96 per inch, so the numbers follow that and the size is stated in mm as well
const PX = 96 / 25.4;
const r3 = (v) => Math.round(v * 1000) / 1000;
const NS = 'http://www.w3.org/2000/svg';

/** out: result of pattern(); opts.colour(i): fill of a piece; opts.frame: colour of the frame; for pieces, or both, it adds one shape below them, and without it only the pieces are there; opts.ramp: [place from 0 to 1, colour] from the upper edge to the lower one, when the frame changes its colour; opts.effects: { disp, turb } for pictures only */
export const toSvg = (out, { w, h, look, colour = () => '#1F5F8B', frame = null, ramp = null, effects = null, pad = 0 }) => {
  const cell = (c) => c.paths.map((p) => toPath(p, PX)).join(''), edge = out.region.map((r) => ringPath(r, PX)).join('');
  let body; if (ramp && frame !== null) frame = 'url(#ramp)';
  if (look === 'frame') body = `<path id="frame" fill="${frame || '#000'}" fill-rule="evenodd" d="${edge}${out.cells.map(cell).join('')}"/>`;
  else if (look !== 'lines') body = `<g id="pieces" fill-rule="evenodd">\n${out.cells.map((c) => `<path id="piece-${c.i + 1}" fill="${colour(c.i)}" d="${cell(c)}"/>`).join('\n')}\n</g>`;
  else body = `<g fill="none" stroke="#000" stroke-width="0.3"><path id="outline" d="${edge}"/><path id="cuts" d="${out.lines.map(([a, b]) => `M${r3(a[0] * PX)} ${r3(a[1] * PX)}L${r3(b[0] * PX)} ${r3(b[1] * PX)}`).join('')}"/></g>`;
  if (frame && (look === 'pieces' || look === 'both')) body = `<path id="frame" fill="${frame}" fill-rule="evenodd" d="${edge}"/>\n${body}`;
  if (frame === 'url(#ramp)' && look !== 'lines') body = `<defs><linearGradient id="ramp" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${r3(h * PX)}">${ramp.map(([t, c]) => `<stop offset="${r3(t)}" stop-color="${c}"/>`).join('')}</linearGradient></defs>\n${body}`;
  if (effects) body = `<filter id="fx" x="-15%" y="-15%" width="130%" height="130%"><feTurbulence type="turbulence" baseFrequency="${effects.turb / PX}" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="${effects.disp * PX}" xChannelSelector="R" yChannelSelector="G"/></filter>\n<g filter="url(#fx)">${body}</g>`;
  const W = w + 2 * pad, H = h + 2 * pad;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="${NS}" width="${r3(W)}mm" height="${r3(H)}mm" viewBox="${r3(-pad * PX)} ${r3(-pad * PX)} ${r3(W * PX)} ${r3(H * PX)}">\n${body}\n</svg>\n`;
};

/** DXF R12 in millimetres, y upwards, closed polylines on the layers OUTLINE and CELLS, lines on CUTS; arcs are true arcs */
export const toDxf = (out, { h, look }) => {
  const o = [], put = (...v) => { for (let i = 0; i < v.length; i += 2) o.push(v[i], v[i + 1]); }, y = (v) => (h - v).toFixed(4), x = (v) => v.toFixed(4);
  const poly = (pts, layer, bulge = []) => { put(0, 'POLYLINE', 8, layer, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, 1); pts.forEach((p, i) => { put(0, 'VERTEX', 8, layer, 10, x(p[0]), 20, y(p[1]), 30, '0.0'); if (bulge[i]) put(42, bulge[i].toFixed(9)); }); put(0, 'SEQEND', 8, layer); };
  const shape = (cmds) => { // DXF stores an arc as the tangent of a quarter of its turn; y points up, so the turn changes sign
    const pts = [], bulge = []; for (const c of cmds) { if (c[0] === 'A') bulge[pts.length - 1] = -Math.tan(c[4] / 4); pts.push(c.slice(-2)); }
    const a = pts[0], b = pts[pts.length - 1]; if (pts.length > 2 && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); // the last arc ends at the start
    poly(pts, 'CELLS', bulge);
  };
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 9, '$MEASUREMENT', 70, 1, 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const [n, c] of [['OUTLINE', 7], ['CELLS', 5], ['CUTS', 1]]) put(0, 'LAYER', 2, n, 70, 0, 62, c, 6, 'CONTINUOUS');
  put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  if (look !== 'pieces') for (const r of out.region) poly(r, 'OUTLINE');
  for (const c of out.cells) for (const p of c.paths) shape(p);
  for (const [a, b] of out.lines) put(0, 'LINE', 8, 'CUTS', 10, x(a[0]), 20, y(a[1]), 30, '0.0', 11, x(b[0]), 21, y(b[1]), 31, '0.0');
  put(0, 'ENDSEC', 0, 'EOF');
  return o.join('\r\n') + '\r\n';
};
