//! A flat piece as an exact solid: the same design as in `height.rs`, with real arcs, planes and smooth surfaces.

use crate::exact::{straight, Ground, Hill, Lift, Path, Plan, Roll, Solid, Surface, Use, P2};
use crate::height::{bent, bounds, inside, middle, order, outside, ring, rule, sizes, slope, top, Bend, Design, Highest, Look, Sizes, Top, FRAME};

/// A smooth surface of heights over a drawing, as a cubic spline in both directions. It goes through the formula at
/// equal steps
pub struct Net {
    /// the knots in mm, four times at both ends
    pub x: Vec<f64>,
    pub y: Vec<f64>,
    c: Vec<Vec<f64>>,
}
/// the piece that holds p, and the share of its four corners
fn share(k: &[f64], p: f64) -> (usize, [f64; 4]) {
    let n = k.len() - 7;
    let step = (k[k.len() - 1] - k[0]) / n as f64;
    let i = (((p - k[0]) / step).max(0.0) as usize).min(n - 1) + 3;
    let mut b = [1.0, 0.0, 0.0, 0.0];
    for d in 1..4 {
        let mut kept = 0.0;
        for j in 0..d {
            let (r, l) = (k[i + j + 1] - p, p - k[i + 1 + j - d]);
            let t = b[j] / (r + l);
            b[j] = kept + r * t;
            kept = l * t;
        }
        b[d] = kept;
    }
    (i - 3, b)
}
fn knots(a: f64, b: f64, n: usize) -> Vec<f64> {
    let mut k = vec![a; 3];
    k.extend((0..=n).map(|i| a + (b - a) * i as f64 / n as f64));
    k.extend([b; 3]);
    k
}
/// solves m * x = d for each column of d
fn solve(mut m: Vec<Vec<f64>>, mut d: Vec<Vec<f64>>) -> Vec<Vec<f64>> {
    let n = m.len();
    for i in 0..n {
        let p = (i..n).max_by(|&a, &b| m[a][i].abs().total_cmp(&m[b][i].abs())).unwrap();
        m.swap(i, p);
        d.swap(i, p);
        for r in 0..n {
            let f = m[r][i] / m[i][i];
            if r == i || f == 0.0 {
                continue;
            }
            for c in i..n {
                m[r][c] -= f * m[i][c];
            }
            for c in 0..d[r].len() {
                d[r][c] -= f * d[i][c];
            }
        }
    }
    (0..n).map(|i| d[i].iter().map(|v| v / m[i][i]).collect()).collect()
}
impl Net {
    pub fn new(f: &dyn Fn(P2) -> f64, lo: P2, hi: P2, n: usize) -> Net {
        let (x, y) = (knots(lo[0], hi[0], n), knots(lo[1], hi[1], n));
        // the heights at all knots, and how steep it is at both ends
        let places = |k: &[f64]| -> Vec<(f64, bool)> {
            let mut l = vec![(k[0], true)];
            l.extend(k[3..k.len() - 3].iter().map(|&v| (v, false)));
            l.push((k[k.len() - 1], true));
            l
        };
        let rows = |k: &[f64]| -> Vec<Vec<f64>> {
            let m = k.len() - 4;
            let e = (k[k.len() - 1] - k[0]) * 1e-5;
            places(k).iter().enumerate().map(|(i, &(p, steep))| {
                let mut r = vec![0.0; m];
                let mut put = |p: f64, f: f64| {
                    let (at, b) = share(k, p);
                    (0..4).for_each(|j| r[at + j] += b[j] * f);
                };
                if steep {
                    let s = if i == 0 { e } else { -e };
                    put(p + s, 1.0 / s);
                    put(p, -1.0 / s);
                } else {
                    put(p, 1.0);
                }
                r
            }).collect()
        };
        let (px, py) = (places(&x), places(&y));
        let (ex, ey) = ((hi[0] - lo[0]) * 1e-5, (hi[1] - lo[1]) * 1e-5);
        let d: Vec<Vec<f64>> = px.iter().enumerate().map(|(i, &(u, su))| py.iter().enumerate().map(|(j, &(v, sv))| {
            let (a, b) = (if i == 0 { ex } else { -ex }, if j == 0 { ey } else { -ey });
            match (su, sv) {
                (false, false) => f([u, v]),
                (true, false) => (f([u + a, v]) - f([u, v])) / a,
                (false, true) => (f([u, v + b]) - f([u, v])) / b,
                _ => (f([u + a, v + b]) - f([u + a, v]) - f([u, v + b]) + f([u, v])) / a / b,
            }
        }).collect()).collect();
        let turn = |m: Vec<Vec<f64>>| -> Vec<Vec<f64>> { (0..m[0].len()).map(|j| m.iter().map(|r| r[j]).collect()).collect() };
        let c = turn(solve(rows(&y), turn(solve(rows(&x), d))));
        Net { x, y, c }
    }
    pub fn at(&self, p: P2) -> f64 {
        let ((i, a), (j, b)) = (share(&self.x, p[0]), share(&self.y, p[1]));
        (0..4).map(|r| (0..4).map(|s| self.c[i + r][j + s] * b[s]).sum::<f64>() * a[r]).sum()
    }
    /// the corners that the surface hangs on
    pub fn corners(&self) -> Vec<Vec<[f64; 3]>> {
        let mid = |k: &[f64], i: usize| (k[i + 1] + k[i + 2] + k[i + 3]) / 3.0;
        self.c.iter().enumerate().map(|(i, r)| r.iter().enumerate().map(|(j, &z)| [mid(&self.x, i), mid(&self.y, j), z]).collect()).collect()
    }
}

/// a closed line on the drawing: its parts, and the same as points for everything that only needs to know where it is
struct Ring {
    l: Vec<Plan>,
    points: Vec<P2>,
}
/// how far a row of short lines may be from the circle that takes its place
const ROUND: f64 = 0.011;
/// the largest turn between two lines of a curve. More is a corner
const CORNER: f64 = 0.24;

fn sub(a: P2, b: P2) -> P2 {
    [a[0] - b[0], a[1] - b[1]]
}
fn cross(a: P2, b: P2) -> f64 {
    a[0] * b[1] - a[1] * b[0]
}
fn turn(a: P2, b: P2) -> f64 {
    cross(a, b).atan2(a[0] * b[0] + a[1] * b[1])
}
/// from p to q on an arc whose turn to the left is four times the angle with this tangent
fn arc(p: P2, q: P2, tan: f64) -> Plan {
    let (d, half) = (sub(q, p), 2.0 * tan.atan());
    let long = d[0].hypot(d[1]);
    if (tan * long).abs() < 2e-6 {
        return Plan::Bend(straight(p, q));
    }
    let far = 0.5 / half.tan();
    let c = [(p[0] + q[0]) / 2.0 - d[1] * far, (p[1] + q[1]) / 2.0 + d[0] * far];
    let (a, b) = (sub(p, c), sub(q, c));
    Plan::Arc(c, (a[0].hypot(a[1]) + b[0].hypot(b[1])) / 2.0, a[1].atan2(a[0]), 2.0 * half)
}
impl Ring {
    /// Points with the arcs that start there. Double points go, lines that follow each other become one, and rows of short
    /// lines that were a curve become arcs again
    fn new(mut l: Vec<(P2, f64)>) -> Ring {
        let mut k = 0;
        while k < l.len() && l.len() > 1 {
            let d = sub(l[(k + 1) % l.len()].0, l[k].0);
            if d[0].hypot(d[1]) <= 1e-4 {
                l.remove(k);
            } else {
                k += 1;
            }
        }
        let way = |l: &[(P2, f64)], k: usize, end: bool| {
            let n = l.len();
            let d = sub(l[(k + 1) % n].0, l[k % n].0);
            let a = 2.0 * l[k % n].1.atan() * if end { 1.0 } else { -1.0 };
            [d[0] * a.cos() - d[1] * a.sin(), d[0] * a.sin() + d[1] * a.cos()]
        };
        let mut k = 0;
        while k < l.len() && l.len() > 3 {
            let n = l.len();
            let b = (k + n - 1) % n;
            if l[b].1 == 0.0 && l[k].1 == 0.0 && turn(way(&l, b, true), way(&l, k, false)).abs() < 1e-9 {
                l.remove(k);
                k = k.saturating_sub(1);
            } else {
                k += 1;
            }
        }
        let n = l.len();
        if n < 2 || (n == 2 && l[0].1 == 0.0 && l[1].1 == 0.0) {
            return Ring { l: vec![], points: vec![] };
        }
        // begin at a corner, if there is one
        let corner = |k: usize| turn(way(&l, (k + n - 1) % n, true), way(&l, k, false)).abs() > CORNER;
        let first = (0..n).find(|&k| corner(k)).unwrap_or(0);
        l.rotate_left(first);
        let at = |k: usize| l[k % n];
        let mut out = vec![];
        let mut k = 0;
        while k < n {
            let mut best = None;
            let mut m = 4;
            while k + m <= n {
                let j = k + m - 1;
                let sharp = |i: usize| turn(way(&l, i - 1, true), way(&l, i, false)).abs() > CORNER || 4.0 * l[i].1.atan().abs() > CORNER;
                if (k + 1..=j).skip(m.max(5) - 5).any(sharp) || 4.0 * l[k].1.atan().abs() > CORNER {
                    break;
                }
                match round(&(k..=j + 1).map(at).collect::<Vec<_>>()) {
                    Some(tan) => best = Some((m, tan)),
                    None => break,
                }
                m += 1;
            }
            let (m, tan) = best.unwrap_or((1, l[k].1));
            out.push(arc(at(k).0, at(k + m).0, tan));
            k += m;
        }
        let points = out.iter().flat_map(|p| {
            let n = match p { Plan::Arc(_, r, _, t) => (t.abs() / (8.0 * 0.002 / r.max(0.002)).sqrt().min(0.5)).ceil() as usize, _ => 1 };
            (0..n).map(move |i| p.at(i as f64 / n as f64))
        }).collect();
        Ring { l: out, points }
    }
    fn of(raw: &[P2], d: &Design) -> Ring {
        Ring::new(ring(raw, d).into_iter().map(|p| (p, 0.0)).collect())
    }
}
/// The one arc through the first, the middle and the last of these places, if all lines and arcs between them are close to it
fn round(l: &[(P2, f64)]) -> Option<f64> {
    let n = l.len() - 1;
    let (p, m, q) = (l[0].0, l[n / 2].0, l[n].0);
    // the angle at the middle place is half of what the arc leaves of a full turn
    let all = turn(sub(m, p), sub(q, m));
    if !(all.abs() > 1e-3 && all.abs() < 1.6) {
        return None;
    }
    let tan = (all / 2.0).tan();
    let Plan::Arc(c, r, ..) = arc(p, q, tan) else { return None };
    let far = |p: P2| ((p[0] - c[0]).hypot(p[1] - c[1]) - r).abs();
    let long: f64 = l.windows(2).map(|w| sub(w[1].0, w[0].0)).map(|d| d[0].hypot(d[1])).sum();
    let most = ROUND.min(long * 0.004);
    l.windows(2).all(|w| {
        let d = sub(w[1].0, w[0].0);
        far(w[0].0) < most && far(arc(w[0].0, w[1].0, w[0].1).at(0.5)) < most && (turn(sub(w[0].0, c), sub(w[1].0, c)) > 0.0) == (all > 0.0) && d != [0.0; 2]
    }).then_some(tan)
}

/// part of the outline of a face, and whether the face sees it the other way round
type Side<'a> = (&'a [Plan], bool);

struct Build {
    s: Solid,
}
impl Build {
    fn path(&self, p: &Plan, z: Lift) -> Path {
        match p {
            Plan::Bend(_) if z.net == 0 => Path::Line(self.at(p.at(0.0), z), self.at(p.at(1.0), z)),
            _ => Path::On(*p, Ground::High(z)),
        }
    }
    fn at(&self, p: P2, z: Lift) -> [f64; 3] {
        [p[0], p[1], z.at(&self.s.roll, p)]
    }
    fn edges(&mut self, (l, back): Side, z: Lift, down: bool) -> Vec<Use> {
        let back = back != down;
        let mut r: Vec<Use> = l.iter().filter_map(|p| {
            let path = self.path(p, z);
            self.s.edge(path, back, [p.at(0.0), p.at(0.5), p.at(1.0)])
        }).collect();
        if back {
            r.reverse();
        }
        r
    }
    /// an area between rings, seen from above, or from below if it looks down
    fn area(&mut self, rings: &[Side], z: Lift, down: bool, part: u32) {
        self.s.part = part;
        let rings = rings.iter().map(|r| self.edges(*r, z, down)).collect();
        self.s.face(Surface::High(z), rings);
    }
    /// The wall on a ring, between two heights. The material is on the left of the ring if `left`, otherwise on its right
    fn wall(&mut self, (l, back): Side, lo: Lift, hi: Lift, left: bool, part: u32) {
        self.s.part = part;
        for p in l {
            let (f, g) = if left != back { (lo, hi) } else { (hi, lo) };
            let (f, g) = (self.path(p, f), self.path(p, g));
            self.s.ruled(f, g, vec![]);
        }
    }
}

/// The same solid as `height::build`. `arcs` has a number for each point of each ring of each cell: the tangent of a quarter
/// of the turn from there to the next point, in the directions of the drawing, or 0 for a line. It may be empty
pub fn solid(d: &Design, arcs: &[Vec<Vec<f64>>], name: &str) -> Result<Solid, String> {
    let Sizes { floor, level, wall } = sizes(d);
    let (raised, hollow, slope) = (d.look == Look::Raised, d.look == Look::Hollows, slope(d));
    // a climb that jumps, or stands upright at the outline, is no smooth surface
    if slope > 0.0 && matches!(d.highest, Highest::Around | Highest::Inside) {
        return Err("STEP can't follow this climb. Choose another highest place, or a surface whose cells climb one by one, such as Blocks".into());
    }
    let region: Vec<Ring> = d.region.iter().map(|r| Ring::of(r, d)).filter(|r| !r.l.is_empty()).collect();
    let inner: Vec<Ring> = if wall > 0.0 { d.inner.iter().map(|r| Ring::of(r, d)).filter(|r| !r.l.is_empty()).collect() } else { vec![] };
    let wall = if inner.is_empty() { 0.0 } else { wall };
    if region.is_empty() {
        return Err("The outline is empty".into());
    }
    let cells: Vec<(u32, Vec<Ring>)> = d.cells.iter().enumerate().map(|(k, c)| (c.index, c.rings.iter().enumerate().map(|(j, r)| {
        let arcs = arcs.get(k).and_then(|a| a.get(j));
        // the drawing has y down, so arcs turn the other way here
        Ring::new(r.iter().enumerate().map(|(i, p)| ([p[0] - d.w / 2.0, d.h / 2.0 - p[1]], arcs.and_then(|a| a.get(i)).map_or(0.0, |t| -t))).collect())
    }).filter(|r| !r.l.is_empty()).collect())).collect();

    let points = |l: &[&Ring]| l.iter().map(|r| r.points.clone()).collect::<Vec<_>>();
    fn sides<'a>(l: &[&'a Ring]) -> Vec<Vec<Side<'a>>> {
        order(&l.iter().map(|r| r.points.clone()).collect::<Vec<_>>()).into_iter().map(|a| a.into_iter().map(|(k, back)| (&l[k].l[..], back)).collect()).collect()
    }
    let all: Vec<&Ring> = region.iter().collect();
    let holes: Vec<&Ring> = cells.iter().flat_map(|c| &c.1).collect();
    let plate: Vec<Vec<P2>> = points(&all);
    let plates = [plate.clone()];
    let deep = if d.highest == Highest::Inside { holes.iter().map(|r| outside(middle(&r.points), &plates)).fold(1.0, f64::max) } else { 1.0 };

    // the smooth heights that bend the piece, and those of the climb
    let mut nets: Vec<Net> = vec![];
    let edge = plate.iter().map(|r| bounds(r)).fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |a, b| [a[0].min(b[0]), a[1].min(b[1]), a[2].max(b[2]), a[3].max(b[3])]);
    let (lo, hi) = ([edge[0] - 0.01, edge[1] - 0.01], [edge[2] + 0.01, edge[3] + 0.01]);
    let mut form = 0.0;
    let mut low = 0.0;
    if d.bend != Bend::None && d.bent > 0.0 {
        // the lowest and the highest place of the bend where there is material
        let open = |p: P2| raised && floor == 0.0 && holes.iter().any(|r| { let b = bounds(&r.points); p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3] && inside(p, &r.points) });
        let solid = |p: P2| plate.iter().filter(|r| inside(p, r)).count() % 2 == 1 && !open(p);
        let grid = (0..=10000).map(|k| [lo[0] + (hi[0] - lo[0]) * (k % 101) as f64 / 100.0, lo[1] + (hi[1] - lo[1]) * (k / 101) as f64 / 99.0]).filter(|&p| solid(p));
        let (a, b) = grid.chain(all.iter().chain(&holes).flat_map(|r| r.points.iter().copied())).map(|p| bent(d, p)).fold((f64::MAX, f64::MIN), |(l, h), v| (l.min(v), h.max(v)));
        form = d.bent / (b - a).max(1e-9);
        low = form * a;
        nets.push(fine(&|p| form * bent(d, p), lo, hi));
    }
    let size = d.w.max(d.h);
    let climb = if slope > 0.0 {
        nets.push(fine(&|p| slope * rule(d, p, &plates, deep.max(size / 8.0)) + if form > 0.0 { form * bent(d, p) } else { 0.0 }, lo, hi));
        nets.len()
    } else {
        (form > 0.0) as usize
    };
    let bend = (form > 0.0) as usize;
    // what lies above the floor climbs, the rest only bends
    let up = |z: f64| Lift { z: z - low, dx: 0.0, dy: 0.0, net: climb };
    let down = |z: f64| Lift { z: z - low, dx: 0.0, dy: 0.0, net: bend };

    let mut b = Build { s: Solid::new(name, Roll::flat(nets)) };
    if level > 0.0 {
        let around: Vec<&Ring> = if wall > 0.0 { inner.iter().collect() } else { all.clone() };
        for a in sides(&around.iter().chain(&holes).copied().collect::<Vec<_>>()) {
            b.area(&a, up(level), false, FRAME);
        }
        for a in sides(&if floor > 0.0 { all.clone() } else { all.iter().chain(&holes).copied().collect() }) {
            b.area(&a, down(0.0), true, FRAME);
        }
        for r in sides(&all).into_iter().flatten() {
            b.wall(r, down(0.0), up(level + wall), true, FRAME);
        }
        if wall > 0.0 {
            for a in sides(&all.iter().copied().chain(&inner).collect::<Vec<_>>()) {
                b.area(&a, up(level + wall), false, FRAME);
            }
            for r in sides(&around).into_iter().flatten() {
                b.wall(r, up(level), up(level + wall), false, FRAME);
            }
        }
    }
    for (i, rings) in &cells {
        let rings: Vec<&Ring> = rings.iter().collect();
        for (a, at) in sides(&rings).iter().zip(order(&points(&rings))) {
            if raised {
                for r in a {
                    b.wall(*r, down(floor), up(level), false, FRAME);
                }
                if floor > 0.0 {
                    b.area(a, down(floor), false, *i);
                }
                continue;
            }
            if level == 0.0 {
                b.area(a, down(0.0), true, *i);
            }
            let flat: Vec<Vec<P2>> = at.iter().map(|&(k, back)| {
                let mut p = rings[k].points.clone();
                if back {
                    p.reverse();
                }
                p
            }).collect();
            match top(d, *i, &flat, middle(&flat[0]), level, &plates, deep) {
                Top::Hill { foot, at, high } => {
                    if foot > level {
                        b.wall(a[0], up(level), up(foot), true, *i);
                    }
                    b.s.part = *i;
                    let turned: Vec<Plan> = if a[0].1 { a[0].0.iter().rev().map(|p| match p {
                        Plan::Bend(b) => Plan::Bend([b[2], b[1], b[0]]),
                        Plan::Arc(c, r, a, t) => Plan::Arc(*c, *r, a + t, -t),
                    }).collect() } else { a[0].0.to_vec() };
                    b.s.hill(&turned, Hill { top: at, high, on: Ground::High(up(foot)) });
                }
                Top::Flat { z, dx, dy } => {
                    let z = Lift { dx, dy, ..up(z) };
                    for r in a {
                        // a hollow goes down from the frame, everything else stands on it
                        if hollow {
                            b.wall(*r, z, up(level), false, *i);
                        } else {
                            b.wall(*r, up(level), z, true, *i);
                        }
                    }
                    b.area(a, z, false, *i);
                }
            }
        }
    }
    let s = b.s;
    if s.faces.is_empty() {
        return Err("Nothing is left to show. Try narrower bars".into());
    }
    match s.open_edges() {
        0 => Ok(s),
        n => Err(format!("{n} edges of this shape don't close")),
    }
}
/// a net with as many steps as it takes to follow the heights closely
fn fine(f: &dyn Fn(P2) -> f64, lo: P2, hi: P2) -> Net {
    let mut n = 4;
    loop {
        let net = Net::new(f, lo, hi, n);
        let off = (0..1600).map(|k| [lo[0] + (hi[0] - lo[0]) * ((k % 40) as f64 + 0.37) / 40.0, lo[1] + (hi[1] - lo[1]) * ((k / 40) as f64 + 0.61) / 40.0]).map(|p| (net.at(p) - f(p)).abs()).fold(0.0, f64::max);
        if off < 0.01 || n >= 48 {
            return net;
        }
        n *= 2;
        n = n.min(48);
    }
}
