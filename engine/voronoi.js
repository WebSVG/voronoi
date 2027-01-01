// Voronoi cells by cutting a box with the middle lines to the neighbours, nearest first.
// `gap` pulls every shared edge back by half the gap, so bars get an exact width.

// keep the part of a convex polygon where nx*x + ny*y <= c; a point carries the label of the edge that starts there
const cut = (poly, nx, ny, c, label) => {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], da = nx * a[0] + ny * a[1] - c, db = nx * b[0] + ny * b[1] - c;
    if (da <= 0) {
      if (db <= 0) { out.push(a); continue; }
      if (da === 0) { out.push([a[0], a[1], label]); continue; }
      const t = da / (da - db); out.push(a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, label]);
    } else if (db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2]]); }
  }
  return out;
};

// first: only the cells of so many sites, the others are there as neighbours
// sites in the box 0..w, 0..h; returns one polygon per site, points are [x, y, neighbour or -1]
export const voronoi = (sites, w, h, gap = 0, first = sites.length) => {
  const n = sites.length, s = Math.sqrt(w * h / Math.max(1, n)) || 1, nx = Math.max(1, Math.ceil(w / s)), ny = Math.max(1, Math.ceil(h / s));
  const col = (x) => Math.min(nx - 1, Math.max(0, Math.floor(x / s))), row = (y) => Math.min(ny - 1, Math.max(0, Math.floor(y / s)));
  const grid = Array.from({ length: nx * ny }, () => []);
  sites.forEach((p, i) => grid[row(p[1]) * nx + col(p[0])].push(i));
  const m = 1 + Math.hypot(w, h) * 0.01;
  return sites.slice(0, first).map((p, i) => {
    let poly = [[-m, -m, -1], [w + m, -m, -1], [w + m, h + m, -1], [-m, h + m, -1]];
    const cx = col(p[0]), cy = row(p[1]);
    for (let k = 0; k <= Math.max(nx, ny); k++) {
      if (k > 1) { // everything further out is at least (k - 1) grid steps away
        let r = 0; for (const q of poly) r = Math.max(r, Math.hypot(q[0] - p[0], q[1] - p[1]));
        if ((k - 1) * s / 2 - gap / 2 > r) break;
      }
      for (let y = cy - k; y <= cy + k; y++) {
        if (y < 0 || y >= ny) continue;
        for (let x = cx - k; x <= cx + k; x += (y === cy - k || y === cy + k || k === 0) ? 1 : 2 * k) {
          if (x < 0 || x >= nx) continue;
          for (const j of grid[y * nx + x]) {
            if (j === i) continue;
            const q = sites[j], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
            if (l < 1e-9) { if (j < i) return []; continue; }
            poly = cut(poly, dx / l, dy / l, (dx * (p[0] + q[0]) + dy * (p[1] + q[1])) / (2 * l) - gap / 2, j);
            if (poly.length < 3) return [];
          }
        }
      }
    }
    return poly;
  });
};
