//! Foam with a curved outside, as one exact solid: cells in space, with windows between them and to the outside.
//!
//! The walls of the cells are flat, the windows have round corners, and the outside is a true ball. The sides of the
//! windows in the skin point to the middle of the ball.

use crate::exact::{self, add, cross, dot, ends, far, mix2, straight, strip, Bend2, Exact, Ground, Lift, Path, Plan, Roll, Round, Slab, Solid, Surface, Use, P2};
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
/// numbers by chance, from 0 to 1
struct Dice(u32);
impl Dice {
    fn new(seed: u32) -> Dice {
        Dice((seed.wrapping_mul(0x9E3779B1) ^ 0x2545F491).max(1))
    }
    fn next(&mut self) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as f64 / 4294967296.0
    }
}
/// each new place is the best of `even` tries: the one furthest from all others
fn apart_from(n: usize, even: usize, pick: &mut dyn FnMut() -> P3, far: &dyn Fn(P3, P3) -> f64) -> Vec<P3> {
    let mut out: Vec<P3> = vec![];
    while out.len() < n {
        let best = (0..even.max(1)).map(|_| pick()).map(|p| (out.iter().map(|q| far(p, *q)).fold(f64::MAX, f64::min), p)).fold((-1.0, [0.0; 3]), |a, b| if b.0 > a.0 { b } else { a });
        out.push(best.1);
    }
    out
}
/// Places for cells in a ball. Each new one is the best of `even` tries: the one furthest from all others
pub fn spread(r: f64, n: usize, even: usize, seed: u32) -> Vec<P3> {
    let mut dice = Dice::new(seed);
    let mut pick = || loop {
        let p = [dice.next(), dice.next(), dice.next()].map(|v| (v * 2.0 - 1.0) * r);
        if far(p, [0.0; 3]) < r * 0.97 {
            return p;
        }
    };
    apart_from(n, even, &mut pick, &far)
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
            if i == j || p.iter().all(|a| dot(g.n, *a) <= g.d) {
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
/// what both polygons have in common, with a margin to each of them
fn common(a: &[P2], b: &[P2], margins: [f64; 2], short: f64, least: f64) -> Option<Vec<P2>> {
    let mut p = a.to_vec();
    for (q, margin) in [a, b].into_iter().zip(margins) {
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
    let p: Vec<P2> = (0..n).filter(|&k| apart(p[k], p[(k + 1) % n]) > short).map(|k| p[k]).collect();
    (p.len() > 2 && turned(&p) >= least).then_some(p)
}
/// a flat window with round corners, turning left
fn window(a: &[P2], b: &[P2], margin: f64, round: f64) -> Option<Vec<Seg>> {
    let p = common(a, b, [margin; 2], 0.02, 1.5)?;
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
        return Err("No cell is open. Try fewer cells or thinner bars".into());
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

// From here on: foam in the wall of an object. The wall is unrolled first: x goes around, y up the strip and z inwards, all in mm
// at its middle radius m. There all sides of the cells are flat. Rolled up again they bend with the wall

/// the unrolled wall
struct Wall {
    roll: Roll,
    m: f64,
    size: P3,
}
impl Wall {
    fn new(e: &Exact, depth: f64) -> Result<Wall, String> {
        let roll = Roll::new(e);
        let inner = |k: usize, d: f64| roll.side(roll.long * k as f64 / 200.0, d)[1];
        if (0..=200).map(|k| inner(k, depth)).fold(f64::MAX, f64::min) < 2.0 {
            return Err("The wall is too thick for this object".into());
        }
        // the same for every depth, so that the cells stay where they are when it changes
        let m = (0..=200).map(|k| inner(k, 0.0)).sum::<f64>() / 201.0;
        let size = [TAU * m, roll.long * m, depth];
        Ok(Wall { roll, m, size })
    }
    /// how many mm of the unrolled wall one mm is, around and up the strip
    fn scale(&self, p: P3) -> f64 {
        self.m / self.roll.side((p[1] / self.m).clamp(0.0, self.roll.long), p[2].clamp(0.0, self.size[2]))[1].max(1.0)
    }
    /// a place as `wall` wants it
    fn share(&self, p: P3) -> P3 {
        [p[0] / self.size[0], p[1] / self.size[1], p[2]]
    }
    fn far(&self, p: P3, q: P3) -> f64 {
        let x = (p[0] - q[0]).abs();
        x.min(self.size[0] - x).hypot(p[1] - q[1]).hypot(p[2] - q[2])
    }
    /// a flat side as angle, strip and depth, moved by d along its direction
    fn slab(&self, f: &Frame, d: f64) -> Slab {
        let to = |p: P3| [p[0] / self.m, p[1] / self.m, p[2]];
        Slab { o: to(add(f.o, f.n, d)), x: to(f.x), y: to(f.y) }
    }
}
/// How wide a cell of the net is about, in mm of the unrolled wall
fn wide(w: &Wall, e: &Exact) -> f64 {
    (w.size[0] * w.size[1] / e.sites.len().max(1) as f64).sqrt()
}
/// Places for foam in the wall of an object: share of a turn, of the strip, and mm below the outside. First those of the net,
/// so that it looks the same from outside. Then those below, from the outside in, as soon as there is room for one. A deeper
/// wall only adds cells, it moves none
pub fn fill(e: &Exact, depth: f64, seed: u32) -> Result<Vec<P3>, String> {
    let w = Wall::new(e, depth)?;
    Ok(places(&w, e, depth, seed).into_iter().map(|p| w.share(p)).collect())
}
/// the same in mm of the unrolled wall
fn places(w: &Wall, e: &Exact, depth: f64, seed: u32) -> Vec<P3> {
    let (size, wide) = (w.size, wide(w, e));
    let mut out: Vec<P3> = e.sites.iter().map(|p| [p[0].rem_euclid(1.0) * size[0], p[1] * size[1], 0.0]).collect();
    let mut dice = Dice::new(seed);
    // below this, no cell shows outside
    let mut z = first(w, e);
    let step = wide * wide * wide / 60.0 / (size[0] * size[1]);
    while z <= depth {
        let p = [dice.next() * size[0], dice.next() * size[1], z];
        if out.iter().rev().all(|q| w.far(p, *q) >= ROOM * wide) {
            out.push(p);
        }
        z += step;
    }
    out
}
/// how deep the first cells below the net are, and how far cells are apart at least, in widths of a cell
const START: f64 = 0.65;
const ROOM: f64 = 0.8;
/// half of a side between two cells inside, in widths of a bar. A little less than half, so that the windows outside can be as
/// large as those of the net
const HALF: f64 = 0.42;
/// how far the windows inside stay away from the edges of a cell, in widths of a bar
const FRAME: f64 = 0.2;

/// what the wall of an object has become
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Kind {
    Net,
    Double,
    Foam,
}
/// The depth from which there is foam, in mm: cells in the middle touch neither side of the wall. Below it there would only be two
/// layers of cells cut in half. The first whole cells come 0.6 to 0.75 widths below the first layer, when a third one fits. So
/// from `ROOM` on there are some in every object, see `whole_cells` in the tests
pub fn starts(e: &Exact) -> f64 {
    Wall::new(e, 0.0).map_or(f64::MAX, |w| first(&w, e) + ROOM * wide(&w, e))
}
/// the largest depth that fits, in mm, in steps of 0.1
pub fn deepest(e: &Exact) -> f64 {
    let (mut a, mut b) = (0.0, e.w / 2.0);
    while b - a > 0.01 {
        let m = (a + b) / 2.0;
        if Wall::new(e, m).is_ok() { a = m } else { b = m }
    }
    (a * 10.0).floor() / 10.0
}
/// where the first cells below the net are: no cell shows outside, and both layers have room for a hollow
fn first(w: &Wall, e: &Exact) -> f64 {
    (START * wide(w, e)).max(2.0 * e.wall + 3.0 * e.bar)
}
/// The smallest and the largest depth of a kind, in mm. Every depth between them gives this kind, and nothing else
pub fn limits(e: &Exact, kind: Kind) -> Result<(f64, f64), String> {
    if e.face != 0 && kind != Kind::Net {
        return Err("Only an open net can have something below it".into());
    }
    let (least, most, what) = match kind {
        Kind::Net => (e.wall, exact::thickest(e), "This object is too narrow for this wall"),
        Kind::Double => (2.0 * e.wall + 1.0, exact::thickest(e), "This object is too narrow for two nets"),
        Kind::Foam if e.sites.len() < 12 => return Err("Foam needs at least 12 cells".into()),
        Kind::Foam if !exact::opens(e) => return Err("No cell is open. Try fewer cells or thinner bars".into()),
        Kind::Foam => (starts(e), deepest(e), "There is no room for a whole cell here. Try more cells, thinner bars, or a wider object"),
    };
    if least <= most { Ok((least, most)) } else { Err(what.into()) }
}
/// One wall from a net to foam. Without a kind, it is one net up to twice `e.wall`, then two nets, and foam as soon as whole
/// cells fit, see `starts`. With one, `depth` stays within its `limits`. `e.sites` are the cells outside, `e.gap` doesn't count
pub fn deep(e: &Exact, depth: f64, seed: u32, want: Option<Kind>) -> Result<(Solid, Kind), String> {
    let net = |gap: f64| exact::solid(&Exact { sites: e.sites.clone(), name: e.name.clone(), gap, ..*e });
    let gap = depth - 2.0 * e.wall;
    if let Some(kind) = want {
        let (least, most) = limits(e, kind)?;
        let depth = depth.max(least).min(most);
        return Ok((match kind {
            Kind::Net => exact::thick(&Exact { sites: e.sites.clone(), name: e.name.clone(), gap: 0.0, ..*e }, Some(depth))?,
            Kind::Double => net(depth - 2.0 * e.wall)?,
            Kind::Foam => wall(e, depth, &fill(e, depth, seed)?)?,
        }, kind));
    }
    if gap < 1.0 {
        return Ok((net(0.0)?, Kind::Net));
    }
    if depth >= starts(e) {
        let l = fill(e, depth, seed)?;
        // a few large cells would meet themselves around the object
        if l.len() > e.sites.len() && l.len() >= 12 {
            return Ok((wall(e, depth, &l)?, Kind::Foam));
        }
    }
    Ok((net(gap)?, Kind::Double))
}
/// what is behind a side of a cell, above all cells
const LOW: usize = usize::MAX - 3;
const TOP: usize = usize::MAX - 2;
const OUT: usize = usize::MAX - 1;
const IN: usize = usize::MAX;

/// Foam in the wall of an object, with the cells of `fill`. The outer and the inner net are `e.wall` thick, the bars `e.bar` wide
pub fn wall(e: &Exact, depth: f64, cells: &[P3]) -> Result<Solid, String> {
    if e.face != 0 {
        return Err("Foam needs an open net".into());
    }
    if depth < 2.0 * e.wall + 0.5 {
        return Err("The wall is too thin for foam. Make it deeper".into());
    }
    if cells.len() < 12 {
        return Err("Foam needs at least 12 cells".into());
    }
    let mut last = Err(String::new());
    for k in 0..5 {
        // the same as for the ball: if corners almost meet, move them a little
        let up = 1.0 - k as f64 * 1.7e-4;
        last = wall_of(e, depth, &cells.iter().map(|p| [p[0], p[1] * up, p[2] * up]).collect::<Vec<_>>());
        if !matches!(&last, Err(e) if e.contains("close")) {
            break;
        }
    }
    last
}
/// a side of a cell in the unrolled wall
struct Flat {
    f: Frame,
    /// turns left in the directions of the frame
    poly: Vec<P2>,
    to: usize,
    /// how far it was moved in
    back: f64,
}
fn wall_of(e: &Exact, depth: f64, cells: &[P3]) -> Result<Solid, String> {
    let w = Wall::new(e, depth)?;
    let (n, size) = (cells.len(), w.size);
    let sites: Vec<P3> = cells.iter().map(|p| [p[0] * size[0], p[1] * size[1], p[2]]).collect();
    // number 3 * j + t stands for cell j, and t for the same place, a full turn back, or a full turn ahead
    let place = |to: usize| add(sites[to / 3], [[0.0, -1.0, 1.0][to % 3] * size[0], 0.0, 0.0], 1.0);
    // half a side between two cells, seen in the unrolled wall, where the two sizes differ
    let half = |p: P3, d: P3| { let s = w.scale(p); e.bar * HALF * (d[0] * s).hypot(d[1] * s).hypot(d[2]) };
    let ends_ = [w.scale([0.0, 0.0, 0.0]), w.scale([0.0, size[1], 0.0])].map(|s| s * e.bar);
    let cell = |i: usize, thick: bool| -> Vec<Flat> {
        let p = sites[i];
        let mut l: Vec<(f64, usize)> = (0..3 * n).filter(|&k| k != 3 * i).map(|k| (far(place(k), p), k)).filter(|k| k.0 > 1e-6).collect();
        l.sort_by(|a, b| a.0.total_cmp(&b.0));
        let t = if thick { 1.0 } else { 0.0 };
        let mut many = 48;
        loop {
            let mut h = vec![
                (Half { n: [0.0, 0.0, -1.0], d: -e.wall * t, to: OUT }, e.wall * t),
                (Half { n: [0.0, 0.0, 1.0], d: size[2] - e.wall * t, to: IN }, e.wall * t),
                (Half { n: [0.0, -1.0, 0.0], d: -ends_[0] * t, to: LOW }, 0.0),
                (Half { n: [0.0, 1.0, 0.0], d: size[1] - ends_[1] * t, to: TOP }, 0.0),
            ];
            h.extend(l.iter().take(many).map(|&(_, k)| {
                let (d, mid) = (unit(add(place(k), p, -1.0)), add(p, place(k), 1.0).map(|v| v / 2.0));
                let back = half(mid, d) * t;
                (Half { n: d, d: dot(d, mid) - back, to: k }, back)
            }));
            let s = sides(&h.iter().map(|h| h.0).collect::<Vec<_>>(), 4.0 * (size[0] + size[1]));
            // cells further away than twice the furthest corner can't cut anything off
            let wide = s.iter().flat_map(|s| &s.1).map(|q| far(*q, p)).fold(0.0, f64::max) * 2.0 + 4.0 * e.bar;
            if many < l.len() && l[many].0 < wide {
                many *= 2;
                continue;
            }
            return s.into_iter().map(|(g, pts)| {
                let f = match g.to {
                    // for the outside and the inside x and y are those of the strip
                    OUT => Frame { o: pts[0].map(|_| 0.0), x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], n: [0.0, 0.0, -1.0] },
                    IN => Frame { o: [0.0; 3], x: [1.0, 0.0, 0.0], y: [0.0, 1.0, 0.0], n: [0.0, 0.0, 1.0] },
                    _ => Frame::new(g.n.map(|v| v * g.d), g.n),
                };
                let mut poly: Vec<P2> = pts.iter().map(|q| f.flat(*q)).collect();
                // `sides` sees the outside with x going to the left. On the strip both turn left
                if turned(&poly) < 0.0 {
                    poly.reverse();
                }
                let back = h.iter().find(|h| h.0.to == g.to).unwrap().1;
                Flat { f, poly, to: g.to, back }
            }).collect();
        }
    };
    let mut hollow: Vec<Vec<Flat>> = (0..n).map(|i| cell(i, true)).collect();
    let whole: Vec<Vec<Flat>> = (0..n).map(|i| cell(i, false)).collect();
    let k = (e.round.clamp(0.0, 1.0) * 0.5).clamp(0.0, 0.5);
    let k = if k > 0.49 { 0.5 } else if k < 0.01 { 0.0 } else { k };
    let round = |p: &[P2]| -> Vec<Bend2> {
        let n = p.len();
        let mut out = vec![];
        for i in 0..n {
            let (a, b, c) = (p[(i + n - 1) % n], p[i], p[(i + 1) % n]);
            if k > 0.0 {
                out.push([mix2(b, a, k), b, mix2(b, c, k)]);
            }
            if k < 0.5 {
                out.push(straight(mix2(b, c, k), mix2(c, b, k)));
            }
        }
        out
    };

    // The third direction goes inwards, so rolling up turns everything into its mirror image: what turns left on a side seen from
    // outside the cell in the unrolled wall, turns left seen from inside the cell on the object
    struct Mid { i: usize, f: usize, j: usize, g: usize, w: Vec<Bend2> }
    let mut mids: Vec<Mid> = vec![];
    let mut ports: Vec<[Option<Vec<Bend2>>; 2]> = vec![];
    for i in 0..n {
        for (f, s) in hollow[i].iter().enumerate().filter(|s| s.1.to < LOW) {
            let (j, t) = (s.to / 3, s.to % 3);
            if j < i || (j == i && t == 1) {
                continue;
            }
            let other = 3 * i + [0, 2, 1][t];
            let Some(g) = hollow[j].iter().position(|q| q.to == other) else { continue };
            let turn = [0.0, -size[0], size[0]][t];
            let o = &hollow[j][g];
            let poly: Vec<P2> = o.poly.iter().rev().map(|p| s.f.flat(add(o.f.at(*p, 0.0), [turn, 0.0, 0.0], 1.0))).collect();
            let c = s.f.at(s.poly[0], 0.0);
            let big = w.scale(c);
            if let Some(w) = common(&s.poly, &poly, [e.bar * FRAME * big; 2], 0.05, 1.5 * big) {
                mids.push(Mid { i, f, j, g, w: round(&w) });
            }
        }
        ports.push([OUT, IN].map(|to| {
            let (a, b) = (hollow[i].iter().find(|s| s.to == to)?, whole[i].iter().find(|s| s.to == to)?);
            let (c, _) = middle2(&a.poly);
            let big = w.scale([c[0], c[1], if to == IN { depth } else { 0.0 }]);
            // half a bar from the edge of the cell, as in the net, and almost as wide as the cell behind it
            Some(round(&common(&a.poly, &b.poly, [e.bar * 0.06 * big, e.bar * 0.5 * big], 0.05 * big, 1.5 * big * big)?))
        }));
    }
    // windows in the flat ends, as if the foam had been cut there. An object with a floor has only one such end
    let tips: Vec<[Option<Vec<Bend2>>; 2]> = (0..n).map(|i| [LOW, TOP].map(|to| {
        if to == LOW && !e.open {
            return None;
        }
        let (a, b) = (hollow[i].iter().find(|s| s.to == to)?, whole[i].iter().find(|s| s.to == to)?);
        let big = w.scale(a.f.at(middle2(&a.poly).0, 0.0));
        // the edges of an end are curves, so a window stays further away from them than on the sides, where they are lines
        Some(round(&common(&a.poly, &b.poly, [(e.bar * 0.06).max(0.35) * big, (e.bar * 0.5).max(0.5) * big], 0.05 * big, 1.5 * big * big)?))
    })).collect();
    let mut open: Vec<bool> = ports.iter().zip(&tips).map(|(p, t)| p.iter().chain(t).any(|p| p.is_some())).collect();
    while let Some(m) = mids.iter().find(|m| open[m.i] != open[m.j]) {
        (open[m.i], open[m.j]) = (true, true);
    }
    if !open.iter().any(|o| *o) {
        return Err("No cell is open. Try fewer cells or thinner bars".into());
    }
    (0..n).filter(|&i| !open[i]).for_each(|i| hollow[i].clear());
    mids.retain(|m| open[m.i]);

    let m = w.m;
    let on = |b: &Bend2| b.map(|p| [p[0] / m, p[1] / m]);
    let slab = |f: &Frame, d: f64| w.slab(f, d);
    let mut holes: Vec<Vec<Option<(usize, bool)>>> = hollow.iter().map(|l| vec![None; l.len()]).collect();
    let mut todo: Vec<(Path, Path)> = vec![];
    for (k, x) in mids.iter().enumerate() {
        holes[x.i][x.f] = Some((k, false));
        holes[x.j][x.g] = Some((k, true));
        let (a, b) = (&hollow[x.i][x.f], &hollow[x.j][x.g]);
        let (near, other) = (slab(&a.f, 0.0), slab(&a.f, a.back + b.back));
        todo.extend(x.w.iter().map(|c| (Path::On(Plan::Bend(*c), Ground::Slab(near)), Path::On(Plan::Bend(*c), Ground::Slab(other)))));
    }
    // the sides of the cells, with everything they need, so that the wall itself can go into the solid
    type Lines = Vec<(Bend2, Ground)>;
    let mut faces: Vec<(Surface, Vec<(Lines, bool)>)> = vec![];
    let mut cuts: [Vec<Lines>; 2] = [vec![], vec![]];
    for (i, l) in hollow.iter().enumerate() {
        for (s, hole) in l.iter().zip(&holes[i]) {
            let lines = |p: &[P2]| -> Vec<Bend2> { (0..p.len()).map(|k| straight(p[k], p[(k + 1) % p.len()])).collect() };
            let all = |l: Vec<Bend2>, g: Ground| l.into_iter().map(|b| (b, g)).collect::<Lines>();
            match s.to {
                OUT | IN => {
                    let d = if s.to == OUT { e.wall } else { depth - e.wall };
                    let g = Ground::Strip(d);
                    // the outer side of a cell is seen from inside the wall, so it turns right on the strip
                    let back = s.to == OUT;
                    let mut rings = vec![(all(lines(&s.poly).iter().map(on).collect(), g), back)];
                    if let Some(p) = &ports[i][(s.to == IN) as usize] {
                        rings.push((all(p.iter().map(on).collect(), g), !back));
                    }
                    faces.push((Surface::Turned(d), rings));
                }
                LOW | TOP => {
                    let g = Ground::Slab(slab(&s.f, 0.0));
                    let z = w.roll.at(s.f.at(s.poly[0], 0.0)[1] / m)[0];
                    let mut rings = vec![(all(lines(&s.poly), g), false)];
                    let top = (s.to == TOP) as usize;
                    if let Some(p) = &tips[i][top] {
                        rings.push((all(p.clone(), g), true));
                        let end = Ground::Slab(slab(&s.f, ends_[top]));
                        todo.extend(p.iter().map(|c| (Path::On(Plan::Bend(*c), g), Path::On(Plan::Bend(*c), end))));
                        cuts[top].push(all(p.clone(), end));
                    }
                    faces.push((Surface::High(Lift::level(z)), rings));
                }
                _ => {
                    let g = slab(&s.f, 0.0);
                    let mut rings = vec![(all(lines(&s.poly), Ground::Slab(g)), false)];
                    if let Some((k, other)) = hole {
                        // both sides of the bar draw the window in the directions of the first one
                        let x = &mids[*k];
                        if *other {
                            // on the map of this side it turns the other way
                            let a = &hollow[x.i][x.f];
                            let turn = far_turn(a.to, size[0]);
                            let here: Vec<Bend2> = x.w.iter().map(|c| c.map(|p| s.f.flat(add(a.f.at(p, a.back + s.back), [turn, 0.0, 0.0], -1.0)))).collect();
                            rings.push((all(here, Ground::Slab(g)), false));
                        } else {
                            rings.push((all(x.w.clone(), Ground::Slab(g)), true));
                        }
                    }
                    faces.push((Surface::Slab(g), rings));
                }
            }
        }
    }
    // the outside and the inside of the whole wall
    let (mut top, mut low) = ([vec![], vec![]], [vec![], vec![]]);
    for (i, l) in whole.iter().enumerate() {
        for s in l.iter().filter(|s| s.to == OUT || s.to == IN) {
            let inner = s.to == IN;
            let d = if inner { depth } else { 0.0 };
            let mut ring = vec![];
            for k in 0..s.poly.len() {
                let (a, b) = (s.poly[k], s.poly[(k + 1) % s.poly.len()]);
                let c = on(&straight(a, b));
                ring.push((c, Ground::Strip(d)));
                if a[1] < 1e-6 && b[1] < 1e-6 {
                    low[inner as usize].push(c);
                }
                if a[1] > size[1] - 1e-6 && b[1] > size[1] - 1e-6 {
                    top[inner as usize].push(c);
                }
            }
            let mut rings = vec![(ring, inner)];
            if let (Some(p), true) = (&ports[i][inner as usize], open[i]) {
                rings.push((p.iter().map(|b| (on(b), Ground::Strip(d))).collect(), !inner));
            }
            faces.push((Surface::Turned(d), rings));
        }
    }
    let mut s = Solid::new(&e.name, w.roll);
    for (on, rings) in faces {
        let rings = rings.into_iter().map(|(l, back)| {
            let mut r: Vec<Use> = l.into_iter().filter_map(|(b, g)| s.edge(Path::On(Plan::Bend(b), g), back, b)).collect();
            if back {
                r.reverse();
            }
            r
        }).collect();
        s.face(on, rings);
    }
    for (f, g) in todo {
        s.ruled(f, g, vec![]);
    }
    for (p, _) in ports.iter().zip(&open).filter(|p| *p.1) {
        for b in p[0].iter().flatten() {
            s.ruled(strip(on(b), 0.0), strip(on(b), e.wall), vec![]);
        }
        for b in p[1].iter().flatten() {
            s.ruled(strip(on(b), depth - e.wall), strip(on(b), depth), vec![]);
        }
        s.openings += p.iter().flatten().count();
    }
    s.windows = mids.len();
    s.openings += cuts.iter().flatten().count();
    let holes = cuts.map(|l| l.into_iter().map(|l| l.into_iter().filter_map(|(b, g)| s.edge(Path::On(Plan::Bend(b), g), false, b)).collect()).collect());
    ends(&mut s, e, [0.0, depth], top, low, holes);
    match s.open_edges() {
        0 => Ok(s),
        n => Err(format!("{n} edges of this foam don't close")),
    }
}
/// how far the other cell of a side is turned around the object
fn far_turn(to: usize, full: f64) -> f64 {
    [0.0, -full, full][to % 3]
}
fn middle2(p: &[P2]) -> (P2, f64) {
    (crate::height::middle(p), turned(p))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::roll::{rolled, Cells, Job};
    /// From the depth where foam starts, cells in the middle own no place on either side of the wall. Well below it, none does
    #[test]
    fn whole_cells() {
        let mut seen = 0;
        for (kind, w, h, form, open) in [(1, 110.0, 150.0, [0.72, 0.5, 0.34], false), (0, 120.0, 100.0, [0.5, 1.0, 0.0], true), (2, 100.0, 96.0, [0.46, 0.46, 0.54], true), (0, 80.0, 80.0, [1.0; 3], true), (0, 130.0, 90.0, [0.9, 1.0, 0.2], false)] {
            for (n, bar, seed) in [(100, 1.2, 2), (160, 2.0, 1), (160, 4.0, 3), (300, 2.0, 1)] {
                let form = crate::roll::form(&form);
                let (_, strip, s) = rolled(&Job { kind, form, w, tall: h, open, bar, wall: 1.6, face: 0, amount: 0.0, round: 0.6, error: 0.05, cells: Cells::Free { n, even: 4, small: 0.0, seed } });
                let e = Exact { kind, w, h, form, open, sites: s.iter().map(|p| [p[0] / TAU, p[1] / strip.long]).collect(), bar, wall: 1.6, gap: 0.0, round: 0.6, face: 0, amount: 0.0, name: "test".into() };
                let Ok((least, _)) = limits(&e, Kind::Foam) else { continue };
                let t = Wall::new(&e, least).unwrap();
                let whole = |depth: f64| {
                    let p = places(&t, &e, depth, seed);
                    let mut cut = vec![false; p.len()];
                    for k in 0..2 * 120 * 120 {
                        let q = [(k % 120) as f64 / 120.0 * t.size[0], (k / 120 % 120) as f64 / 120.0 * t.size[1], if k < 120 * 120 { 0.0 } else { depth }];
                        cut[(0..p.len()).map(|i| (t.far(p[i], q), i)).fold((f64::MAX, 0), |a, b| if b.0 < a.0 { b } else { a }).1] = true;
                    }
                    cut.iter().filter(|c| !**c).count()
                };
                assert!(whole(least) > 3, "{kind}, {n} cells, bar {bar}: {} at {least:.1} mm", whole(least));
                assert!(whole(least - 0.25 * wide(&t, &e)) == 0, "{kind}, {n} cells, bar {bar}: already before {least:.1} mm");
                seen += 1;
            }
        }
        assert!(seen > 9, "only {seen}");
    }
}
