import { area, regionArea, inset, clipToRegion, clipLine, mapRings } from './geometry.js';
import { voronoi } from './voronoi.js';
import { outline } from './outlines.js';
import { roundCell } from './corners.js';

// the outline of a design in mm; an imported one is stored in a 0..1 box
export const regionOf = (d) => d.shape === 'custom' && d.custom ? mapRings(d.custom.rings, ([x, y]) => [x * d.w, y * d.h]) : outline(d.shape, d.w, d.h);

/**
 * Work out a design. pts are in a 0..1 box; w, h, gap, rim and tool in mm; round 0..100;
 * tool: diameter of a milling tool, no curve gets tighter than that; cells it does not fit in are left out and counted.
 * look: 'frame' (one part with openings), 'pieces' (loose cells) or 'lines' (one cut between cells).
 * Returns the outline rings, cells as [{ i, paths }] and lines as [[a, b]].
 */
export const pattern = (d, region = regionOf(d), inner = null) => {
  const pts = d.pts.map(([u, v]) => [u * d.w, v * d.h]);
  if (d.look === 'lines') {
    const lines = [];
    voronoi(pts, d.w, d.h).forEach((c, i) => c.forEach((a, k) => { if (a[2] > i) { const b = c[(k + 1) % c.length]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-6) lines.push(...clipLine([[a[0], a[1]], [b[0], b[1]]], region)); } }));
    return { region, cells: [], lines };
  }
  inner = inner || inset(region, d.rim);
  // tiny leftovers at the edge are filled in, because they cannot be cut or printed
  const least = Math.max(0.05, regionArea(region) / Math.max(1, pts.length) * (d.look === 'frame' ? 0.02 : 0.001));
  const cells = []; let tooSmall = 0;
  voronoi(pts, d.w, d.h, d.gap).forEach((c, i) => {
    if (c.length < 3) return;
    const rings = clipToRegion(c, inner).filter((r) => Math.abs(area(r)) > least);
    if (!rings.some((r) => area(r) > 0)) return;
    const paths = roundCell(rings, d.round / 100, (d.tool || 0) / 2);
    if (paths.length) cells.push({ i, paths }); else tooSmall++;
  });
  return { region, cells, lines: [], tooSmall };
};
