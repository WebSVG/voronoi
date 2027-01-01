//! Foam with a curved outside, as one exact solid: cells in space, with windows between them and to the outside.
//!
//! The walls of the cells are flat, the windows have round corners, and the outside is a true ball. The sides of the
//! windows in the skin point to the middle of the ball.

use crate::exact::{add, cross, dot, far, straight, Path, Roll, Round, Solid, Surface, Use, P2};
use crate::height::unit;
use std::f64::consts::{PI, TAU};

type P3 = [f64; 3];

/// All sizes in mm
pub struct Ball {
    /// half of its width
    pub r: f64,
    /// the middle of each cell, around 0
    pub sites: Vec<P3>,
    /// how thick a wall between two cells is, and how wide the bars are about
    pub bar: f64,
    /// how thick the outside is
    pub skin: f64,
    /// how round the windows are, 0 to 1
    pub round: f64,
    pub name: String,
}
/// Places for cells in a ball. Each new one is the best of `even` tries: the one furthest from all others
pub fn spread(r: f64, n: usize, even: usize, seed: u32) -> Vec<P3> {
    let mut a = seed.wrapping_mul(0x9E3779B1) ^ 0x2545F491;
    a = if a == 0 { 1 } else { a };
    let mut next = || {
        a ^= a << 13;
        a ^= a >> 17;
        a ^= a << 5;
        a as f64 / 4294967296.0
    };
    let mut pick = || loop {
        let p = [next(), next(), next()].map(|v| (v * 2.0 - 1.0) * r);
        if far(p, [0.0; 3]) < r * 0.97 {
            return p;
        }
    };
    let mut out: Vec<P3> = vec![];
    while out.len() < n {
        let best = (0..even.max(1)).map(|_| pick()).map(|p| (out.iter().map(|q| far(p, *q)).fold(f64::MAX, f64::min), p)).fold((-1.0, [0.0; 3]), |a, b| if b.0 > a.0 { b } else { a });
        out.push(best.1);
    }
    out
}
/// the space n * x <= d, and the cell behind its edge
#[derive(Clone, Copy)]
struct Half {
    n: P3,
    d: f64,
    to: usize,
}
/// a flat place with directions: x, y, and n towards whoever sees x turn left to y
#[derive(Clone, Copy)]
struct Frame {
    o: P3,
    x: P3,
    y: P3,
    n: P3,
}
impl Frame {
    fn new(o: P3, n: P3) -> Frame {
        // the same line for n and for -n
        let x = unit(cross(n, if n[0].abs() < 0.7 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] }));
        Frame { o, x, y: cross(n, x), n }
    }
    fn flat(&self, p: P3) -> P2 {
        let d = add(p, self.o, -1.0);
        [dot(d, self.x), dot(d, self.y)]
    }
    fn at(&self, p: P2, d: f64) -> P3 {
        add(add(add(self.o, self.x, p[0]), self.y, p[1]), self.n, d)
    }
}
/// A part of a flat line: straight, or an arc around c, to the left if `turn` is above 0
#[derive(Clone, Copy)]
struct Seg {
    a: P2,
    b: P2,
    arc: Option<(P2, f64, f64)>, // middle, radius, turn
}
impl Seg {
    fn path(&self, f: &Frame, d: f64) -> Path {
        match self.arc {
            None => Path::Line(f.at(self.a, d), f.at(self.b, d)),
            Some((c, r, turn)) => {
                let u = [(self.a[0] - c[0]) / r, (self.a[1] - c[1]) / r];
                let s = turn.signum();
                let v = [-u[1] * s, u[0] * s];
                let to = |p: P2| add(f.x.map(|e| e * p[0]), f.y, p[1]);
                Path::Round(Round { c: f.at(c, d), from: to(u), next: to(v), r, turn: turn.abs() })
            }
        }
    }
    /// places on it, without its end
    fn points(&self, step: f64) -> Vec<P2> {
        let Some((c, _, turn)) = self.arc else { return vec![self.a] };
        let n = (turn.abs() / step).ceil().max(1.0) as usize;
        let v = [self.a[0] - c[0], self.a[1] - c[1]];
        (0..n).map(|i| (turn * i as f64 / n as f64).sin_cos()).map(|(s, k)| [c[0] + v[0] * k - v[1] * s, c[1] + v[0] * s + v[1] * k]).collect()
    }
}
/// a curve on the ball, as part of a circle
#[derive(Clone, Copy)]
struct Arc {
    a: P3,
    b: P3,
    round: Round,
}
impl Arc {
    /// from a to b around the axis z through c
    fn new(a: P3, b: P3, c: P3, z: P3, turn: f64) -> Arc {
        let r = far(a, c);
        let from = add(a, c, -1.0).map(|v| v / r);
        let next = cross(z, from).map(|v| v * turn.signum());
        Arc { a, b, round: Round { c, from, next, r, turn: turn.abs() } }
    }
    fn back(&self) -> Arc {
        let r = &self.round;
        let (s, c) = r.turn.sin_cos();
        let from = add(r.from.map(|v| v * c), r.next, s);
        let next = add(r.from.map(|v| v * s), r.next, -c);
        Arc { a: self.b, b: self.a, round: Round { from, next, ..*r } }
    }
}
/// a side of a cell, cut off by the ball
struct Side {
    f: Frame,
    /// its outline, turning left seen from outside the cell
    out: Vec<Seg>,
    /// the same as points
    poly: Vec<P2>,
    to: usize,
}

fn turned(p: &[P2]) -> f64 {
    (0..p.len()).map(|i| (p[i], p[(i + 1) % p.len()])).map(|(a, b)| a[0] * b[1] - a[1] * b[0]).sum::<f64>() / 2.0
}
fn apart(a: P2, b: P2) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1])
}
/// what is left of a flat polygon where n * p >= c
fn cut2(p: &[P2], n: P2, c: f64) -> Vec<P2> {
    let mut o = vec![];
    for (k, &a) in p.iter().enumerate() {
        let b = p[(k + 1) % p.len()];
        let (u, v) = (n[0] * a[0] + n[1] * a[1] - c, n[0] * b[0] + n[1] * b[1] - c);
        if u >= 0.0 {
            o.push(a);
        }
        if u * v < 0.0 {
            o.push([0, 1].map(|e| a[e] + (b[e] - a[e]) * u / (u - v)));
        }
    }
    o
}
/// the sides of the space that all halves share, as polygons turning left seen from outside. The nearest halves come first
fn sides(l: &[Half], big: f64) -> Vec<(Half, Vec<P3>)> {
    let mut out = vec![];
    for (i, h) in l.iter().enumerate() {
        let f = Frame::new(h.n.map(|v| v * h.d), h.n);
        let mut p: Vec<P3> = [[-big, -big], [big, -big], [big, big], [-big, big]].map(|q| f.at(q, 0.0)).into();
        for (j, g) in l.iter().enumerate() {
            if i == j || p.is_empty() {
                continue;
            }
            let mut o = Vec::with_capacity(p.len() + 1);
            for (k, &a) in p.iter().enumerate() {
                let b = p[(k + 1) % p.len()];
                let (u, v) = (dot(g.n, a) - g.d, dot(g.n, b) - g.d);
                if u <= 0.0 {
                    o.push(a);
                }
                if u * v < 0.0 {
                    o.push(add(a, add(b, a, -1.0), u / (u - v)));
                }
            }
            p = o;
        }
        let n = p.len();
        let p: Vec<P3> = (0..n).filter(|&k| far(p[k], p[(k + 1) % n]) > 1e-5).map(|k| p[k]).collect();
        if p.len() > 2 {
            out.push((*h, p));
        }
    }
    out
}
/// a side cut by a ball: lines, and arcs where the ball is in the way
fn within(h: &Half, pts: &[P3], r: f64) -> Option<Side> {
    let rho2 = r * r - h.d * h.d;
    if rho2 <= 1e-9 {
        return None;
    }
    let f = Frame::new(h.n.map(|v| v * h.d), h.n);
    let rho = rho2.sqrt();
    let p: Vec<P2> = pts.iter().map(|q| f.flat(*q)).collect();
    let mut lines = vec![];
    for (k, &a) in p.iter().enumerate() {
        let b = p[(k + 1) % p.len()];
        let e = [b[0] - a[0], b[1] - a[1]];
        let (q, m) = (e[0] * e[0] + e[1] * e[1], a[0] * e[0] + a[1] * e[1]);
        let d = m * m - q * (a[0] * a[0] + a[1] * a[1] - rho2);
        if d <= 0.0 {
            continue;
        }
        let (t0, t1) = (((-m - d.sqrt()) / q).max(0.0), ((-m + d.sqrt()) / q).min(1.0));
        if (t1 - t0) * q.sqrt() > 1e-6 {
            let on = |t: f64| [a[0] + e[0] * t, a[1] + e[1] * t];
            lines.push(Seg { a: on(t0), b: if t1 < 1.0 { on(t1) } else { b }, arc: None });
        }
    }
    let arc = |a: P2, b: P2| {
        let t = (b[1].atan2(b[0]) - a[1].atan2(a[0])).rem_euclid(TAU);
        Seg { a, b, arc: Some(([0.0; 2], rho, if t < 1e-9 { TAU } else { t })) }
    };
    let mut out = vec![];
    if lines.is_empty() {
        // the whole circle, or nothing
        if (0..p.len()).any(|k| { let (a, b) = (p[k], p[(k + 1) % p.len()]); a[0] * b[1] - a[1] * b[0] <= 0.0 }) {
            return None;
        }
        out = vec![arc([rho, 0.0], [-rho, 0.0]), arc([-rho, 0.0], [rho, 0.0])];
    } else {
        for (k, g) in lines.iter().enumerate() {
            out.push(*g);
            let next = lines[(k + 1) % lines.len()].a;
            if apart(g.b, next) > 1e-6 {
                out.push(arc(g.b, next));
            }
        }
    }
    let poly = out.iter().flat_map(|g| g.points(0.5)).collect();
    Some(Side { f, out, poly, to: h.to })
}
/// A flat window with round corners, turning left: what both polygons have in common, with a margin all around
fn window(a: &[P2], b: &[P2], margin: f64, round: f64) -> Option<Vec<Seg>> {
    let mut p = a.to_vec();
    for q in [a, b] {
        for (i, &s) in q.iter().enumerate() {
            let e = q[(i + 1) % q.len()];
            let l = apart(s, e);
            if l > 1e-9 {
                let n = [(s[1] - e[1]) / l, (e[0] - s[0]) / l];
                p = cut2(&p, n, n[0] * s[0] + n[1] * s[1] + margin);
            }
        }
    }
    let n = p.len();
    let p: Vec<P2> = (0..n).filter(|&k| apart(p[k], p[(k + 1) % n]) > 0.02).map(|k| p[k]).collect();
    if p.len() < 3 || turned(&p) < 1.5 {
        return None;
    }
    // every corner becomes an arc that takes the same length from both sides
    let n = p.len();
    let k = round.clamp(0.0, 1.0) * 0.5;
    let mut out: Vec<Seg> = vec![];
    for i in 0..n {
        let (a, b, c) = (p[(i + n - 1) % n], p[i], p[(i + 1) % n]);
        let (l, m) = (apart(a, b), apart(b, c));
        let (u, v) = ([(b[0] - a[0]) / l, (b[1] - a[1]) / l], [(c[0] - b[0]) / m, (c[1] - b[1]) / m]);
        let turn = (u[0] * v[1] - u[1] * v[0]).atan2(u[0] * v[0] + u[1] * v[1]);
        let t = k * l.min(m);
        if t < 1e-3 || turn < 1e-3 {
            out.push(Seg { a: b, b, arc: None });
            continue;
        }
        let r = t / (turn / 2.0).tan();
        let from = [b[0] - u[0] * t, b[1] - u[1] * t];
        out.push(Seg { a: from, b: [b[0] + v[0] * t, b[1] + v[1] * t], arc: Some(([from[0] - u[1] * r, from[1] + u[0] * r], r, turn)) });
    }
    let mut all = vec![];
    for i in 0..n {
        if out[i].arc.is_some() {
            all.push(out[i]);
        }
        let (a, b) = (out[i].b, out[(i + 1) % n].a);
        if apart(a, b) > 1e-6 {
            all.push(Seg { a, b, arc: None });
        }
    }
    Some(all)
}
/// arcs that follow each other, as closed rings
fn chains(mut left: Vec<Arc>) -> Result<Vec<Vec<Arc>>, String> {
    let mut out = vec![];
    while let Some(first) = left.pop() {
        let mut l = vec![first];
        while far(l[l.len() - 1].b, l[0].a) > 2e-5 {
            let end = l[l.len() - 1].b;
            let i = left.iter().position(|e| far(e.a, end) < 2e-5).ok_or("A ring on the ball is not closed")?;
            l.push(left.swap_remove(i));
        }
        out.push(l);
    }
    Ok(out)
}
fn middle(l: &[Arc]) -> P3 {
    unit(l.iter().flat_map(|e| (0..12).map(|k| e.round.at(k as f64 / 12.0))).fold([0.0; 3], |a, p| add(a, p, 1.0)))
}
/// Rings on a ball as areas: each area has the direction of its middle, its outer ring, and its holes. An outer ring turns
/// left seen from outside the ball if `left`, otherwise right
fn areas(rings: Vec<Vec<Arc>>, left: bool, r: f64) -> Vec<(P3, Vec<Vec<Arc>>)> {
    let (mut out, mut holes) = (vec![], vec![]);
    for l in rings {
        let z = middle(&l);
        let f = Frame::new([0.0; 3], z);
        let map: Vec<P2> = l.iter().flat_map(|e| (0..12).map(|k| e.round.at(k as f64 / 12.0))).map(|p| { let q = f.flat(p); [q[0] / (r + dot(p, z)), q[1] / (r + dot(p, z))] }).collect();
        if (turned(&map) > 0.0) == left {
            out.push((z, vec![l]));
        } else {
            holes.push((z, l));
        }
    }
    if out.is_empty() && !holes.is_empty() {
        // everything but one round place
        let (z, l) = holes.remove(0);
        out.push((z.map(|v| -v), vec![l]));
    }
    for (z, l) in holes {
        if let Some(a) = out.iter_mut().max_by(|a, b| dot(a.0, z).total_cmp(&dot(b.0, z))) {
            a.1.push(l);
        }
    }
    out
}
/// A window in the skin: sides on planes through the middle of the ball, and round corners on cones
struct Port {
    /// the parts of its outline on a ball of radius 1, turning left seen from outside
    l: Vec<Arc>,
}
/// `inside` and `outside` are the edges of the cell on both sides of the skin, which the window stays away from
fn port(inside: &[Arc], outside: &[Arc], z: P3, bar: f64, round: f64, r: f64) -> Option<Port> {
    // on a map where planes through the middle of the ball are lines
    let f = Frame::new([0.0; 3], z);
    let map = |p: P3| { let (q, h) = (f.flat(p), dot(p, z)); [q[0] / h, q[1] / h] };
    let places = |e: &Arc| (0..=12).map(|k| e.round.at(k as f64 / 12.0)).collect::<Vec<_>>();
    if inside.iter().chain(outside).flat_map(places).any(|p| dot(unit(p), z) < 0.25) {
        return None;
    }
    let mut poly: Vec<P2> = vec![[-4.0, -4.0], [4.0, -4.0], [4.0, 4.0], [-4.0, 4.0]];
    // the inner edge turns right, the outer one left
    for (e, pad, left) in inside.iter().map(|e| (e, bar * 0.35 / r, -1.0)).chain(outside.iter().map(|e| (e, bar * 0.3 / r, 1.0))) {
        let (a, b) = (map(e.a), map(e.b));
        let l = apart(a, b);
        if l < 1e-6 {
            continue;
        }
        let m = [(a[1] - b[1]) / l * left, (b[0] - a[0]) / l * left];
        let lo = places(e).into_iter().map(map).map(|q| m[0] * q[0] + m[1] * q[1]).fold(f64::MIN, f64::max);
        poly = cut2(&poly, m, lo + pad);
    }
    let n = poly.len();
    let poly: Vec<P2> = (0..n).filter(|&k| apart(poly[k], poly[(k + 1) % n]) * r > 0.3).map(|k| poly[k]).collect();
    if poly.len() < 3 || turned(&poly) * r * r < 1.5 {
        return None;
    }
    let v: Vec<P3> = poly.iter().map(|q| unit(f.at(*q, 1.0))).collect();
    let k = v.len();
    let m: Vec<P3> = (0..k).map(|i| unit(cross(v[i], v[(i + 1) % k]))).collect();
    let angle = |a: P3, b: P3| dot(a, b).min(1.0).acos();
    let corner: Vec<(P3, f64, P3, P3)> = (0..k).map(|i| {
        let (c, m1, m2) = (v[i], m[(i + k - 1) % k], m[i]);
        let most = (0.45 * round.clamp(0.1, 1.0)) * angle(c, v[(i + 1) % k]).min(angle(c, v[(i + k - 1) % k]));
        // the axis of the cone that touches both planes, s is how wide it is
        let make = |s: f64| {
            let w = add(m1, m2, 1.0).map(|q| q * s / (1.0 + dot(m1, m2)));
            let a = add(w, c, (1.0 - dot(w, w)).sqrt());
            (a, s, unit(add(a, m1, -s)), unit(add(a, m2, -s)))
        };
        let (mut lo, mut hi) = (0.0, 0.5);
        for _ in 0..50 {
            let s = (lo + hi) / 2.0;
            let p = make(s).2;
            if p[0].is_finite() && angle(p, c) < most { lo = s } else { hi = s }
        }
        make(lo)
    }).collect();
    let mut l = vec![];
    for i in 0..k {
        let (a, s, p, q) = corner[i];
        let c = a.map(|e| e * (1.0 - s * s).sqrt());
        let (u, w) = (unit(add(p, c, -1.0)), unit(add(q, c, -1.0)));
        l.push(Arc::new(p, q, c, a, dot(cross(u, w), a).atan2(dot(u, w))));
        let next = corner[(i + 1) % k].2;
        l.push(Arc::new(q, next, [0.0; 3], m[i], angle(q, next)));
    }
    l.iter().all(|e| e.round.turn > 1e-6 && e.round.turn < PI && e.round.r.is_finite()).then_some(Port { l })
}
fn grown(e: &Arc, r: f64) -> Path {
    Path::Round(Round { c: e.round.c.map(|v| v * r), r: e.round.r * r, ..e.round })
}
/// curves of a ring, as one face sees them
fn ring(s: &mut Solid, l: impl IntoIterator<Item = Path>, back: bool) -> Vec<Use> {
    let mut r: Vec<Use> = l.into_iter().filter_map(|p| s.edge(p, back, straight([0.0; 2], [0.0; 2]))).collect();
    if back {
        r.reverse();
    }
    r
}

/// The foam with these cells. When corners of cells almost meet on the outside, one cell may see a side between them and the
/// next one not. Then the cells move by a few thousandths of a millimetre, which nobody sees
pub fn ball(b: &Ball) -> Result<Solid, String> {
    let mut last = Err(String::new());
    for k in 0..5 {
        let small = 1.0 - k as f64 * 1.7e-4;
        last = build(&Ball { sites: b.sites.iter().map(|p| p.map(|v| v * small)).collect(), name: b.name.clone(), ..*b });
        if !matches!(&last, Err(e) if e.contains("close")) {
            break;
        }
    }
    last
}
fn build(b: &Ball) -> Result<Solid, String> {
    let (n, inner) = (b.sites.len(), b.r - b.skin);
    if n < 4 {
        return Err("Foam needs at least 4 cells".into());
    }
    if inner < b.bar || b.bar < 0.05 || b.skin < 0.05 {
        return Err("The walls are too thick for this ball".into());
    }
    let halves = |i: usize, back: f64| -> Vec<Half> {
        let p = b.sites[i];
        let mut l: Vec<(f64, Half)> = (0..n).filter(|&j| j != i && far(b.sites[j], p) > 1e-6).map(|j| {
            let q = b.sites[j];
            let (wide, d) = (far(p, q), unit(add(q, p, -1.0)));
            (wide, Half { n: d, d: dot(d, add(p, q, 1.0)) / 2.0 - back, to: j })
        }).collect();
        l.sort_by(|a, b| a.0.total_cmp(&b.0));
        l.into_iter().map(|h| h.1).collect()
    };
    let cell = |i: usize, back: f64, r: f64| -> Vec<Side> { sides(&halves(i, back), 4.0 * b.r).iter().filter_map(|(h, p)| within(h, p, r)).collect() };
    let pad = b.bar * 0.35;

    // cells that nothing leads to stay solid, otherwise powder or water would be caught in them
    let mut hollow: Vec<Vec<Side>> = (0..n).map(|i| {
        // the middle of the cell has to be free, otherwise the halves share nothing and the sides mean nothing
        cell(i, b.bar / 2.0, inner)
    }).collect();
    struct Mid { i: usize, f: usize, j: usize, g: usize, w: Vec<Seg> }
    let mut mids: Vec<Mid> = vec![];
    for i in 0..n {
        for (f, s) in hollow[i].iter().enumerate().filter(|s| s.1.to > i) {
            let Some(g) = hollow[s.to].iter().position(|q| q.to == i) else { continue };
            let o = &hollow[s.to][g];
            let other: Vec<P2> = o.poly.iter().rev().map(|p| s.f.flat(o.f.at(*p, 0.0))).collect();
            if let Some(w) = window(&s.poly, &other, pad, b.round) {
                mids.push(Mid { i, f, j: s.to, g, w });
            }
        }
    }
    // the outside, one or more pieces for each cell. Where the material is, is on the left of its edges
    let mut pieces: Vec<Vec<(P3, Vec<Vec<Arc>>)>> = vec![];
    for i in 0..n {
        let arcs = cell(i, 0.0, b.r).iter().flat_map(|q| q.out.iter().filter_map(|g| match g.path(&q.f, 0.0) {
            Path::Round(r) => Some(Arc { a: q.f.at(g.a, 0.0), b: q.f.at(g.b, 0.0), round: r }.back()),
            _ => None,
        }).collect::<Vec<_>>()).collect();
        pieces.push(areas(chains(arcs)?, true, b.r));
    }
    let nearest = |l: &[(P3, Vec<Vec<Arc>>)], z: P3| (0..l.len()).max_by(|&a, &b| dot(l[a].0, z).total_cmp(&dot(l[b].0, z)));
    let mut caps: Vec<Vec<(P3, Vec<Vec<Arc>>, Option<Port>)>> = vec![];
    for (i, l) in hollow.iter().enumerate() {
        let arcs = l.iter().flat_map(|s| s.out.iter().filter_map(|g| match g.path(&s.f, 0.0) {
            Path::Round(r) => Some(Arc { a: s.f.at(g.a, 0.0), b: s.f.at(g.b, 0.0), round: r }),
            _ => None,
        })).collect();
        // the sides turn left seen from outside the cell, so what is left of the ball is on the right of these arcs
        let mut a: Vec<_> = areas(chains(arcs)?, false, inner).into_iter().map(|(z, l)| (z, l, None)).collect();
        // the widest one gets the window
        let wide = |l: &[Vec<Arc>]| l[0].iter().map(|e| e.round.r * e.round.turn).sum::<f64>();
        if let Some(c) = a.iter_mut().max_by(|a, b| wide(&a.1).total_cmp(&wide(&b.1))) {
            if let Some(o) = nearest(&pieces[i], c.0).map(|k| &pieces[i][k].1).filter(|o| o.len() == 1 && c.1.len() == 1) {
                c.2 = port(&c.1[0], &o[0], c.0, b.bar, b.round, inner);
            }
        }
        caps.push(a);
    }
    let mut open: Vec<bool> = caps.iter().map(|c| c.iter().any(|a| a.2.is_some())).collect();
    loop {
        let mut more = false;
        for m in &mids {
            if open[m.i] != open[m.j] {
                open[m.i] = true;
                open[m.j] = true;
                more = true;
            }
        }
        if !more {
            break;
        }
    }
    for i in (0..n).filter(|&i| !open[i]) {
        hollow[i].clear();
        caps[i].clear();
    }
    mids.retain(|m| open[m.i]);
    if mids.is_empty() && caps.iter().flatten().all(|c| c.2.is_none()) {
        return Err("No cell is open. Try fewer cells or thinner walls".into());
    }

    let mut s = Solid::new(&b.name, Roll::flat(vec![]));
    s.flat = true;
    // the windows between cells
    let mut holes: Vec<Vec<Option<(usize, bool)>>> = hollow.iter().map(|l| vec![None; l.len()]).collect();
    for (k, m) in mids.iter().enumerate() {
        holes[m.i][m.f] = Some((k, false));
        holes[m.j][m.g] = Some((k, true));
        let f = hollow[m.i][m.f].f;
        for e in &m.w {
            s.ruled(e.path(&f, b.bar), e.path(&f, 0.0), vec![]);
        }
    }
    // the walls of the cells
    for (l, h) in hollow.iter().zip(&holes) {
        for (side, hole) in l.iter().zip(h) {
            let mut rings = vec![ring(&mut s, side.out.iter().map(|e| e.path(&side.f, 0.0)), true)];
            if let Some((k, other)) = hole {
                let m = &mids[*k];
                let f = hollow[m.i][m.f].f;
                rings.push(ring(&mut s, m.w.iter().map(|e| e.path(&f, if *other { b.bar } else { 0.0 })), *other));
            }
            s.face(Surface::Plane(side.f.o, side.f.x, side.f.y), rings);
        }
    }
    // the inside of the skin, and the windows in it
    let on = |r: f64, z: P3| { let f = Frame::new([0.0; 3], z); Surface::Ball(r, [f.x, f.y, z]) };
    for (z, l, port) in caps.iter().flatten() {
        let mut rings: Vec<Vec<Use>> = l.iter().map(|l| ring(&mut s, l.iter().map(|e| Path::Round(e.round)), false)).collect();
        if let Some(p) = port {
            rings.push(ring(&mut s, p.l.iter().map(|e| grown(e, inner)), false));
            for e in &p.l {
                s.ruled(grown(e, b.r), grown(e, inner), vec![]);
            }
            s.openings += 1;
        }
        s.face(on(inner, *z), rings);
    }
    for (all, cap) in pieces.iter().zip(&caps) {
        // the piece around the window
        let port = cap.iter().find_map(|c| c.2.as_ref().map(|p| (c.0, p)));
        let with = port.and_then(|(z, _)| nearest(all, z));
        for (k, (z, l)) in all.iter().enumerate() {
            let mut rings: Vec<Vec<Use>> = l.iter().map(|l| ring(&mut s, l.iter().map(|e| Path::Round(e.round)), false)).collect();
            if let (Some((_, p)), true) = (port, with == Some(k)) {
                rings.push(ring(&mut s, p.l.iter().map(|e| grown(e, b.r)), true));
            }
            s.face(on(b.r, *z), rings);
        }
    }
    s.windows = mids.len();
    match s.open_edges() {
        0 => Ok(s),
        n => Err(format!("{n} edges of this foam don't close")),
    }
}
