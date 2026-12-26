// Round the corners of a ring. Result: commands ['M',x,y], ['L',x,y], ['Q',cx,cy,x,y]; every ring is closed.
const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const walk = (run, d) => { // point at distance d along a run of points, with its direction
  for (let i = 0; i < run.length - 1; i++) {
    const l = len(run[i], run[i + 1]);
    if (d <= l || i === run.length - 2) { const t = l ? Math.min(1, d / l) : 0, a = run[i], b = run[i + 1]; return { i, p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; }
    d -= l;
  }
};
// amount 0..1: 0 keeps sharp corners, 1 lets the curves meet in the middle of each side
export const roundCorners = (ring, amount) => {
  const n = ring.length, straight = () => ring.map((p, i) => [i ? 'L' : 'M', p[0], p[1]]);
  if (amount <= 0 || n < 3) return straight();
  const turn = ring.map((p, i) => { const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], ux = p[0] - a[0], uy = p[1] - a[1], vx = b[0] - p[0], vy = b[1] - p[1]; return Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); });
  const corners = turn.flatMap((t, i) => Math.abs(t) > 0.24 ? [i] : []);
  if (!corners.length) return straight();
  const side = corners.map((from, k) => { // the points between two corners, however curved
    const to = corners[(k + 1) % corners.length], run = [ring[from]]; let i = from; do { i = (i + 1) % n; run.push(ring[i]); } while (i !== to);
    let l = 0; for (let j = 0; j < run.length - 1; j++) l += len(run[j], run[j + 1]);
    return { run, l };
  });
  // inward corners stay sharp, otherwise the opening would grow into the rim
  const soft = corners.map((c) => turn[c] > 0);
  const out = [];
  side.forEach(({ run, l }, k) => {
    const next = (k + 1) % side.length, d = l * amount / 2;
    const A = soft[k] ? walk(run, d) : { i: 0, p: run[0] }, B = soft[next] ? walk(run, l - d) : { i: run.length - 2, p: run[run.length - 1] };
    out.push([out.length ? 'L' : 'M', ...A.p]);
    for (let j = A.i + 1; j <= B.i; j++) out.push(['L', ...run[j]]);
    if (len(out[out.length - 1].slice(-2), B.p) > 1e-6) out.push(['L', ...B.p]);
    if (!soft[next]) return;
    const S = side[next], C = walk(S.run, S.l * amount / 2), v = ring[corners[next]]; let ctl = v;
    const x = B.dir[0] * C.dir[1] - B.dir[1] * C.dir[0];
    if (Math.abs(x) > 1e-6) { // where the two tangents meet
      const t = ((C.p[0] - B.p[0]) * C.dir[1] - (C.p[1] - B.p[1]) * C.dir[0]) / x, q = [B.p[0] + B.dir[0] * t, B.p[1] + B.dir[1] * t];
      const ahead = (C.p[0] - q[0]) * C.dir[0] + (C.p[1] - q[1]) * C.dir[1] > 0;
      if (t > 0 && ahead && len(q, v) < 0.35 * Math.min(len(B.p, v), len(C.p, v))) ctl = q;
    }
    out.push(['Q', ...ctl, ...C.p]);
  });
  return out;
};
const n3 = (v) => String(Math.round(v * 1000) / 1000);
export const toPath = (cmds, k = 1) => cmds.map((c) => c[0] + c.slice(1).map((v) => n3(v * k)).join(' ')).join('') + 'Z';
export const ringPath = (ring, k = 1) => 'M' + ring.map((p) => n3(p[0] * k) + ' ' + n3(p[1] * k)).join('L') + 'Z';
// replace curves by short lines that stay within tol
export const toPoints = (cmds, tol = 0.01) => {
  const out = []; let at = null;
  for (const c of cmds) {
    const end = c.slice(-2);
    if (c[0] === 'Q') { const q = [c[1], c[2]], dev = Math.hypot(at[0] - 2 * q[0] + end[0], at[1] - 2 * q[1] + end[1]) / 4, n = Math.max(1, Math.ceil(Math.sqrt(dev / tol))); for (let i = 1; i <= n; i++) { const t = i / n, m = 1 - t; out.push([m * m * at[0] + 2 * m * t * q[0] + t * t * end[0], m * m * at[1] + 2 * m * t * q[1] + t * t * end[1]]); } } else out.push(end);
    at = end;
  }
  if (out.length > 1 && len(out[0], out[out.length - 1]) < 1e-6) out.pop();
  return out;
};
