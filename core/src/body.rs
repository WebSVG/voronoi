//! Any body made of round parts, such as an animal, with Voronoi openings in its wall.
//!
//! The body is one formula: lines of balls and egg shapes, joined softly. x is forward, y to the left, z up, in mm, and both
//! sides are the same. A grid only finds where the surface is. Then each point moves onto the formula.
//!
//! The solid is closed because of how it is put together: the skin outside, the same one layer deeper around the hollow,
//! and for each opening a side that joins the edge outside with the edge inside. A cell is a region of space, so both
//! edges belong together. Where a part is too thin for a hollow, such as an ear, an opening goes right through it.

use crate::Mesh;
use std::collections::HashMap;

type P3 = [f64; 3];
fn sub(a: P3, b: P3) -> P3 { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
fn dot(a: P3, b: P3) -> f64 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn len(a: P3) -> f64 { dot(a, a).sqrt() }
fn on(a: P3, d: P3, t: f64) -> P3 { [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t] }
fn cross(a: P3, b: P3) -> P3 { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn unit(a: P3) -> P3 { let l = len(a).max(1e-12); a.map(|v| v / l) }
fn mirror(p: P3) -> P3 { [p[0], -p[1], p[2]] }

/// the smaller one, with a joint of width k whose second derivative has no jump
fn soft(a: f64, b: f64, k: f64) -> f64 {
    let h = (k - (a - b).abs()).max(0.0) / k.max(1e-9);
    a.min(b) - h * h * h * k / 6.0
}

/// three directions at right angles, the first two near u and v
pub fn frame(u: P3, v: P3) -> [P3; 3] { let u = unit(u); let w = unit(cross(u, v)); [u, cross(w, u), w] }

pub enum Form {
    /// balls in a row, with cones between them
    Line(Vec<Cone>),
    /// middle, half sizes and the three directions
    Egg(P3, P3, [P3; 3]),
}
/// a ball at each end and the cone between them
pub struct Cone { a: P3, d: P3, ra: f64, rb: f64, l2: f64, a2: f64, il: f64 }
impl Cone {
    pub fn new(a: [f64; 4], b: [f64; 4]) -> Cone {
        let (p, q) = ([a[0], a[1], a[2]], [b[0], b[1], b[2]]);
        let d = sub(q, p);
        let l2 = dot(d, d).max(1e-9);
        Cone { a: p, d, ra: a[3], rb: b[3], l2, a2: l2 - (a[3] - b[3]).powi(2), il: 1.0 / l2 }
    }
    fn at(&self, p: P3) -> f64 {
        let (q, rr) = (sub(p, self.a), self.ra - self.rb);
        if self.a2 <= 0.0 { // one ball holds the other one
            return if rr > 0.0 { len(q) - self.ra } else { len(sub(q, self.d)) - self.rb };
        }
        let t = dot(q, self.d);
        let w = t - self.l2;
        let x = [0, 1, 2].map(|i| q[i] * self.l2 - self.d[i] * t);
        let (x2, y2, z2) = (dot(x, x), t * t * self.l2, w * w * self.l2);
        let k = rr.signum() * rr * rr * x2;
        if w.signum() * self.a2 * z2 > k { return (x2 + z2).sqrt() * self.il - self.rb; }
        if t.signum() * self.a2 * y2 < k { return (x2 + y2).sqrt() * self.il - self.ra; }
        ((x2 * self.a2 * self.il).sqrt() + t * rr) * self.il - self.ra
    }
}
impl Form {
    pub fn at(&self, p: P3) -> f64 {
        match self {
            Form::Line(l) => l.iter().map(|c| c.at(p)).fold(f64::INFINITY, f64::min),
            Form::Egg(c, r, u) => {
                let q = sub(p, *c);
                let w = [0, 1, 2].map(|i| dot(q, u[i]));
                let round = |r: &[f64], w: &[f64]| {
                    let (mut a, mut b, mut least) = (0.0, 0.0, f64::INFINITY);
                    for (r, w) in r.iter().zip(w) { let e = w / r; a += e * e; b += (e / r).powi(2); least = least.min(*r); }
                    if b < 1e-18 { -least } else { a.sqrt() * (a.sqrt() - 1.0) / b.sqrt() }
                };
                // a flat one is a plate with a round edge, since the edge of a flat egg is too sharp for a print
                let k = if r[0] <= r[1] && r[0] <= r[2] { 0 } else if r[1] <= r[2] { 1 } else { 2 };
                let (x, y) = ((k + 1) % 3, (k + 2) % 3);
                let flat = ((0.5 - r[k] / r[x].min(r[y])) / 0.2).clamp(0.0, 1.0);
                let egg = if flat < 1.0 { round(r, &w) } else { 0.0 };
                if flat <= 0.0 { return egg; }
                let plate = round(&[r[x] - r[k], r[y] - r[k]], &[w[x], w[y]]).max(0.0).hypot(w[k]) - r[k];
                egg + (plate - egg) * flat
            }
        }
    }
    pub fn ball(&self) -> (P3, f64, f64) {
        match self {
            Form::Line(l) => {
                let all: Vec<(P3, f64)> = l.iter().flat_map(|c| [(c.a, c.ra), (on(c.a, c.d, 1.0), c.rb)]).collect();
                let m = all.iter().fold([0.0; 3], |s, p| on(s, p.0, 1.0 / all.len() as f64));
                (m, all.iter().map(|p| len(sub(p.0, m)) + p.1).fold(0.0, f64::max), 1.0)
            }
            Form::Egg(c, r, _) => (*c, r[0].max(r[1]).max(r[2]), 0.5),
        }
    }
    fn reach(&self, lo: &mut P3, hi: &mut P3) {
        let mut add = |p: P3, r: f64| for i in 0..3 { lo[i] = lo[i].min(p[i] - r); hi[i] = hi[i].max(p[i] + r); };
        match self {
            Form::Line(l) => for c in l { add(c.a, c.ra); add(on(c.a, c.d, 1.0), c.rb); },
            Form::Egg(c, r, _) => add(*c, r[0].max(r[1]).max(r[2])),
        }
    }
}
pub struct Part {
    pub form: Form,
    /// a ball around it: middle, radius, and how much of the distance to it is certain
    pub ball: (P3, f64, f64),
    /// how wide the soft joint with the parts before it is
    pub soft: f64,
    /// when its cells open: 0 first, 1 last, more than 1 never
    pub last: f64,
    /// it can have a hollow inside
    pub hollow: bool,
    /// 0 the colour of the body, others have a colour of their own
    pub ink: u32,
}
pub struct Body {
    pub parts: Vec<Part>,
    /// places with smaller or larger cells: middle, radius, how large in the middle, and when its cells open
    pub spots: Vec<(P3, f64, f64, f64)>,
    /// seeds with a place of their own: seen from a point in a direction
    pub aims: Vec<(P3, P3)>,
    /// eyes: from, direction, radius, and how many cells stand around one and how far away, as a multiple of the radius
    pub eyes: Vec<(P3, P3, f64, usize, f64)>,
    /// a flat disk on the ground, closed, for something to stick under it: where along x, radius, height. No disk with radius 0
    pub disk: [f64; 3],
    pub bar: f64,
    pub wall: f64,
    /// 0 closed, 1 open wherever it can be
    pub open: f64,
    /// how wide a cell is, or with a minus how many cells there are
    pub cell: f64,
    pub round: f64,
    pub seed: u32,
    /// how far apart the points are
    pub step: f64,
}
/// the soft edge at the feet, and how thick the floor under the hollow is
const FOOT: f64 = 3.2;

impl Body {
    fn join(&self, p: P3, take: impl Fn(&Part) -> bool) -> f64 {
        let p = [p[0], p[1].abs(), p[2]];
        let mut d = f64::INFINITY;
        for q in self.parts.iter().filter(|q| take(q)) {
            // too far away to change anything
            let (c, r, sure) = q.ball;
            if d.is_finite() && (len(sub(p, c)) - r) * sure > d + q.soft { continue; }
            let v = q.form.at(p);
            d = if d.is_finite() { soft(d, v, q.soft) } else { v };
        }
        d
    }
    /// less than 0 inside
    pub fn outside(&self, p: P3) -> f64 {
        let d = -soft(-self.join(p, |_| true), p[2], FOOT);
        if self.disk[1] > 0.0 { soft(d, self.plate(p), (1.5 * p[2]).clamp(0.01, 1.0)) } else { d }
    }
    /// the disk, with a small round edge
    fn plate(&self, p: P3) -> f64 {
        let [x, r, h] = self.disk;
        let e = (h / 2.0).min(0.8);
        let (a, b) = ((p[0] - x).hypot(p[1]) - r + e, (p[2] - h / 2.0).abs() - h / 2.0 + e);
        a.max(0.0).hypot(b.max(0.0)) + a.max(b).min(0.0) - e
    }
    /// how much of the edge of the disk has nothing of the body above it, from 0 to 1
    fn bare(&self, top: f64) -> f64 {
        let [x, r, h] = self.disk;
        if r <= 0.0 { return 0.0; }
        let free = (0..64).filter(|&i| { let (s, c) = (i as f64 * std::f64::consts::PI / 32.0).sin_cos(); let mut z = h; while z < top { if self.join([x + c * r, s * r, z], |_| true) < 0.0 { return false; } z += 1.0; } true }).count();
        free as f64 / 64.0
    }
    /// less than 0 in the hollow
    fn inside(&self, p: P3) -> f64 { -soft(-self.join(p, |q| q.hollow) - self.wall, p[2] - self.wall, FOOT) }
    /// more than 0 where a part with its own colour shows
    fn inked(&self, p: P3, ink: u32) -> f64 {
        let p = [p[0], p[1].abs(), p[2]];
        let (mut a, mut b) = (f64::INFINITY, f64::INFINITY);
        for q in &self.parts { let v = q.form.at(p); if q.ink == ink { a = a.min(v) } else { b = b.min(v) } }
        b - a
    }
}
fn slope(f: &dyn Fn(P3) -> f64, p: P3, e: f64) -> (P3, f64) {
    let g = [0, 1, 2].map(|i| { let (mut a, mut b) = (p, p); a[i] += e; b[i] -= e; (f(a) - f(b)) / (2.0 * e) });
    let l = len(g);
    (g.map(|v| v / l.max(1e-12)), l)
}
fn settle(f: &dyn Fn(P3) -> f64, p: P3, most: f64) -> P3 { near_to(f, p, most, 3) }
fn near_to(f: &dyn Fn(P3) -> f64, mut p: P3, most: f64, times: usize) -> P3 {
    for _ in 0..times { let (n, l) = slope(f, p, 0.01); p = on(p, n, -(f(p) / l.max(0.3)).clamp(-most, most)); }
    p
}

struct Skin { p: Vec<P3>, n: Vec<P3>, t: Vec<[usize; 3]> }
/// surface nets, then each point moves onto the formula
/// low: up to this height the grid has thin layers, for a thin disk
fn skin(f: &dyn Fn(P3) -> f64, lo: P3, hi: P3, h: f64, low: f64) -> Skin {
    const B: usize = 4;
    // the middle plane lies between two points, so that both sides stay the same
    let n = [0, 1, 2].map(|i| ((hi[i] - lo[i]) / h / B as f64).ceil() as usize * B + 1);
    let lo = [lo[0], -((n[1] - 1) as f64) * h / 2.0, lo[2]];
    let thin = (low / 3.0).min(h);
    let mut zs = vec![if low > 0.0 { -2.3 * thin } else { lo[2] }];
    while *zs.last().unwrap() < hi[2] || zs.len() % B != 1 { let z = zs[zs.len() - 1]; zs.push(z + if low > 0.0 && z < low + thin { thin } else { h }); }
    let n = [n[0], n[1], zs.len()];
    let at = |i: usize, j: usize, k: usize| i + n[0] * (j + n[1] * k);
    let place = |i: usize, j: usize, k: usize| [lo[0] + i as f64 * h, lo[1] + j as f64 * h, zs[k]];
    let mut v = vec![0f32; n[0] * n[1] * n[2]];
    let far = h * B as f64 * 0.87 * 1.6 + 2.0;
    for k in (0..n[2]).step_by(B) { for j in (0..n[1]).step_by(B) { for i in (0..n[0]).step_by(B) {
        let d = f({ let p = place(i, j, k); [p[0] + h * 1.5, p[1] + h * 1.5, zs[(k + 1).min(n[2] - 1)]] });
        for c in k..(k + B).min(n[2]) { for b in j..(j + B).min(n[1]) { for a in i..(i + B).min(n[0]) {
            let edge = a == 0 || b == 0 || c == 0 || a == n[0] - 1 || b == n[1] - 1 || c == n[2] - 1;
            v[at(a, b, c)] = if edge { 1.0 } else if d.abs() > far { d as f32 } else { f(place(a, b, c)) as f32 };
        }}}
    }}}
    let mut id = vec![u32::MAX; v.len()];
    let (mut p, mut t) = (vec![], vec![]);
    let c: [usize; 8] = std::array::from_fn(|q| at(q & 1, q >> 1 & 1, q >> 2));
    for k in 0..n[2] - 1 { for j in 0..n[1] - 1 { for i in 0..n[0] - 1 {
        let o = at(i, j, k);
        let m = (0..8).filter(|&q| v[o + c[q]] < 0.0).count();
        if m == 0 || m == 8 { continue; }
        let (mut s, mut l) = ([0.0; 3], 0.0);
        for a in 0..8 { for bit in [1, 2, 4] { let b = a | bit; if b == a { continue; }
            let (x, y) = (v[o + c[a]] as f64, v[o + c[b]] as f64);
            if (x < 0.0) != (y < 0.0) {
                let w = x / (x - y);
                for e in 0..3 { let (g, h) = ((a >> e & 1) as f64, (b >> e & 1) as f64); s[e] += g + (h - g) * w; }
                l += 1.0;
            }
        }}
        id[o] = p.len() as u32;
        p.push([lo[0] + (i as f64 + s[0] / l) * h, lo[1] + (j as f64 + s[1] / l) * h, zs[k] + s[2] / l * (zs[k + 1] - zs[k])]);
    }}}
    let (dx, dy, dz) = (1, n[0], n[0] * n[1]);
    for k in 1..n[2] - 1 { for j in 1..n[1] - 1 { for i in 1..n[0] - 1 {
        let o = at(i, j, k);
        let s = v[o] < 0.0;
        for (d, a, b) in [(dx, dy, dz), (dy, dz, dx), (dz, dx, dy)] {
            if s == (v[o + d] < 0.0) { continue; }
            let q = [id[o - a - b], id[o - b], id[o], id[o - a]].map(|x| x as usize);
            let q = if s { q } else { [q[3], q[2], q[1], q[0]] };
            // the shorter way across
            if len(sub(p[q[0]], p[q[2]])) < len(sub(p[q[1]], p[q[3]])) { t.push([q[0], q[1], q[2]]); t.push([q[0], q[2], q[3]]); } else { t.push([q[1], q[2], q[3]]); t.push([q[1], q[3], q[0]]); }
        }
    }}}
    let mut p: Vec<P3> = p.into_iter().map(|q| settle(f, q, h)).collect();
    // even triangles, above all at thin edges
    for round in 0..3 {
        let mut c = vec![([0.0; 3], 0.0); p.len()];
        for t in &t { for k in 0..3 { let (a, b) = (t[k], t[(k + 1) % 3]); for (a, b) in [(a, b), (b, a)] { c[a].0 = on(c[a].0, p[b], 1.0); c[a].1 += 1.0; } } }
        p = p.iter().zip(&c).map(|(&q, c)| near_to(f, on(q, sub(c.0.map(|v| v / c.1), q), 0.5), h * 0.5, 1 + round / 2)).collect();
    }
    let n = p.iter().map(|&q| slope(f, q, 0.05).0).collect();
    Skin { p, n, t }
}

pub struct Dice(u32);
impl Dice {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let n = self.0;
        let mut t = (n ^ n >> 15).wrapping_mul(1 | n);
        t = t.wrapping_add((t ^ t >> 7).wrapping_mul(61 | t)) ^ t;
        (t ^ t >> 14) as f64 / 4294967296.0
    }
}

/// through: where a cell is so thin that its opening goes through to the other side, the direction of it and how thick it is there
struct Seeds { at: Vec<P3>, last: Vec<f64>, through: Vec<Option<(P3, f64)>> }
/// how large cells are here, and when they open
fn wish(b: &Body, p: P3, tall: f64) -> (f64, f64) {
    let q = [p[0], p[1].abs(), p[2]];
    let part = b.parts.iter().filter(|a| a.ink == 0).map(|a| (a.form.at(q), a.last)).fold((f64::INFINITY, 0.0), |a, b| if b.0 < a.0 { b } else { a });
    // from the back downwards
    let (mut size, mut last) = (1.0, if part.1 > 0.0 { part.1 } else { 0.3 * (1.0 - q[2] / tall).clamp(0.0, 1.0) });
    for &(c, r, s, l) in &b.spots {
        let far = len(sub(q, c)) / r;
        let w = (1.0 - (far - 1.0) / 1.2).clamp(0.0, 1.0);
        size *= 1.0 + (s - 1.0) * w;
        if far < 1.25 { last = last.max(l); }
    }
    (size * b.cell, last)
}
fn seeds(b: &Body, s: &Skin) -> Seeds {
    let f = |p: P3| b.outside(p);
    let low = if b.disk[1] > 0.0 { b.disk[2] + 0.4 } else { 0.4 };
    let tall = s.p.iter().map(|p| p[2]).fold(0.0, f64::max);
    let mut area = vec![0.0; s.p.len()];
    for t in &s.t { let a = len(cross(sub(s.p[t[1]], s.p[t[0]]), sub(s.p[t[2]], s.p[t[0]]))) / 6.0; for &i in t { area[i] += a; } }
    // the middle of a thin place, where one cell goes through from both sides
    let deep = |p: P3, n: P3| { let most = 2.0 * b.wall + 3.5; let mut t = 0.3; while t < most { let d = -f(on(p, n, -t)); if d < 0.01 { return Some(on(p, n, -t / 2.0)); } t += d.max(0.05); } None };
    let (mut pts, mut want) = (vec![], 0.0);
    for i in 0..s.p.len() {
        let p = s.p[i];
        if p[1] < 0.0 || p[2] < low { continue; }
        let (size, thin) = (wish(b, p, tall).0, deep(p, s.n[i]));
        let a = if thin.is_some() { area[i] / 2.0 } else { area[i] };
        pts.push((p, a / size.powi(4), thin.unwrap_or(p), size, thin.is_some(), s.n[i]));
        want += a / (size * size);
    }
    let fixed: Vec<P3> = b.aims.iter().filter_map(|&(o, d)| {
        if f(o) >= 0.0 { return None; }
        let (d, mut t) = (unit(d), 0.0);
        for _ in 0..60 { t -= f(on(o, d, t)) * 0.85; }
        let p = on(o, d, t); if p[1] < -0.1 { None } else { Some(p) }
    }).collect();
    let mut dice = Dice(b.seed);
    let (mut sum, mut total) = (vec![], 0.0);
    for p in &pts { total += p.1; sum.push(total); }
    let n = (want / 0.95).round().clamp(1.0, 1500.0) as usize;
    let mut own: Vec<P3> = vec![];
    let mut tries = 0;
    while own.len() + fixed.len() < n && tries < n * 30 && !pts.is_empty() {
        tries += 1;
        let v = dice.next() * total;
        let q = &pts[sum.partition_point(|&x| x < v).min(pts.len() - 1)];
        let free = 0.62 * q.3 * (1.0 - tries as f64 / (n * 30) as f64);
        if fixed.iter().any(|x| len(sub(*x, q.2)) < 0.8 * q.3) || own.iter().any(|x| len(sub(*x, q.2)) < free) { continue; }
        own.push(q.2);
    }
    // each seed moves to the middle of its cell
    for _ in 0..12 {
        let all: Vec<P3> = own.iter().chain(&fixed).copied().collect();
        let near = Near::new(&all, b.cell);
        let mut c = vec![([0.0; 3], 0.0, 0.0); all.len()];
        for (_, w, m, _, thin, _) in &pts { let i = near.at(*m); for k in 0..3 { c[i].0[k] += m[k] * w; } c[i].1 += w; if *thin { c[i].2 += w; } }
        let mut i = 0;
        own.retain_mut(|p| { let (q, w, thin) = c[i]; i += 1; if w <= 0.0 { return false; } let q = q.map(|v| v / w);
            *p = if thin > 0.6 * w { q } else { settle(&f, q, 3.0) }; true });
    }
    let (mut at, mut last, mut through) = (vec![], vec![], vec![]);
    for mut p in own.into_iter().chain(fixed) {
        let l = wish(b, p, tall).1;
        let d = -f(p);
        let t = if d > 0.6 { pts.iter().filter(|q| q.4).min_by(|a, b| len(sub(a.2, p)).total_cmp(&len(sub(b.2, p)))).map(|q| (q.5, d)) } else { None };
        if p[1] < 0.11 * b.cell { p[1] = 0.0; at.push(p); last.push(l); through.push(t); } else { at.extend([p, mirror(p)]); last.extend([l, l]); through.extend([t, t.map(|(n, d)| (mirror(n), d))]); }
    }
    Seeds { at, last, through }
}
/// finds the nearest seed
struct Near<'a> { l: &'a [P3], g: HashMap<[i32; 3], Vec<usize>>, w: f64 }
impl<'a> Near<'a> {
    fn new(l: &'a [P3], w: f64) -> Self { let mut g: HashMap<[i32; 3], Vec<usize>> = HashMap::new(); for (i, p) in l.iter().enumerate() { g.entry(p.map(|v| (v / w).floor() as i32)).or_default().push(i); } Near { l, g, w } }
    fn at(&self, p: P3) -> usize {
        let c = p.map(|v| (v / self.w).floor() as i32);
        let mut best = (f64::INFINITY, 0);
        for r in 1..=2i32 {
            for x in -r..=r { for y in -r..=r { for z in -r..=r {
                for &i in self.g.get(&[c[0] + x, c[1] + y, c[2] + z]).into_iter().flatten() { let d = len(sub(p, self.l[i])); if d < best.0 || (d == best.0 && i < best.1) { best = (d, i); } }
            }}}
            if best.0 < r as f64 * self.w { return best.1; }
        }
        for (i, q) in self.l.iter().enumerate() { let d = len(sub(p, *q)); if d < best.0 { best = (d, i); } }
        best.1
    }
}

fn root(up: &mut [usize], mut i: usize) -> usize { while up[i] != i { up[i] = up[up[i]]; i = up[i]; } i }
const NONE: u32 = u32::MAX;
/// a skin with regions: each point knows its region, and each edge between two regions has the places where it is cut
struct Cut { label: Vec<u32>, at: HashMap<(usize, usize, u32), P3> }
type Region<'a> = dyn Fn(u32, P3) -> f64 + 'a;
impl Cut {
    fn new(s: &Skin, label: Vec<u32>, g: &Region, f: &dyn Fn(P3) -> f64, h: f64) -> Cut {
        let mut at = HashMap::new();
        for t in &s.t { for k in 0..3 {
            let (a, b) = (t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]));
            if label[a] == label[b] || at.contains_key(&(a, b, if label[a] != NONE { label[a] } else { label[b] })) { continue; }
            let root = |l: u32| { let (mut x, mut y) = (0.0, 1.0); let up = g(l, s.p[a]) > 0.0; for _ in 0..14 { let m = (x + y) / 2.0; if (g(l, on(s.p[a], sub(s.p[b], s.p[a]), m)) > 0.0) == up { x = m } else { y = m } } (x + y) / 2.0 };
            let (mut x, mut y) = (if label[a] == NONE { 0.0 } else { root(label[a]).clamp(0.03, 0.97) }, if label[b] == NONE { 1.0 } else { root(label[b]).clamp(0.03, 0.97) });
            if label[a] != NONE && label[b] != NONE && y - x < 0.1 { let m = ((x + y) / 2.0).clamp(0.1, 0.9); x = m - 0.05; y = m + 0.05; }
            for (l, t) in [(label[a], x), (label[b], y)] { if l != NONE { at.insert((a, b, l), settle(f, on(s.p[a], sub(s.p[b], s.p[a]), t), h * 0.3)); } }
        }}
        Cut { label, at }
    }
    fn place(&self, a: usize, b: usize, l: u32) -> P3 { self.at[&(a.min(b), a.max(b), l)] }
    /// the piece of a triangle that belongs to region l, as a polygon
    fn piece(&self, s: &Skin, t: &[usize; 3], l: u32) -> Vec<P3> {
        let mut o = vec![];
        for k in 0..3 {
            let (a, b) = (t[k], t[(k + 1) % 3]);
            let (x, y) = (self.label[a], self.label[b]);
            if x == l { o.push(s.p[a]); }
            if x == y { continue; }
            if l == NONE { for r in [x, y] { if r != NONE { o.push(self.place(a, b, r)); } } } else if x == l || y == l { o.push(self.place(a, b, l)); }
        }
        o
    }
    /// the edges of region l, each in a ring as it is seen from outside with the region on the right, and how many pieces the region has
    fn rings(label: &[u32], s: &Skin) -> HashMap<u32, (usize, Vec<Vec<(usize, usize)>>)> {
        let mut next: HashMap<u32, HashMap<(usize, usize), (usize, usize)>> = HashMap::new();
        let mut up: Vec<usize> = (0..s.p.len()).collect();
        for t in &s.t {
            for k in 0..3 { let (a, b) = (t[k], t[(k + 1) % 3]); if label[a] == label[b] { let (x, y) = (root(&mut up, a), root(&mut up, b)); up[x] = y; } }
            for k in 0..3 { let l = label[t[k]]; if l == NONE || t[..k].iter().any(|&a| label[a] == l) { continue; }
                let (mut out, mut inn) = (None, None);
                for k in 0..3 { let (a, b) = (t[k], t[(k + 1) % 3]); let e = (a.min(b), a.max(b)); match (label[a] == l, label[b] == l) { (true, false) => out = Some(e), (false, true) => inn = Some(e), _ => {} } }
                if let (Some(a), Some(b)) = (out, inn) { next.entry(l).or_default().insert(b, a); }
            }
        }
        let mut pieces: HashMap<u32, Vec<usize>> = HashMap::new();
        for i in 0..s.p.len() { let l = label[i]; if l != NONE { let r = root(&mut up, i); let v = pieces.entry(l).or_default(); if !v.contains(&r) { v.push(r); } } }
        next.into_iter().map(|(l, m)| {
            let mut keys: Vec<_> = m.keys().copied().collect(); keys.sort_unstable();
            let (mut seen, mut o) = (std::collections::HashSet::new(), vec![]);
            for k in keys { if seen.contains(&k) { continue; } let (mut r, mut e) = (vec![], k); while seen.insert(e) { r.push(e); match m.get(&e) { Some(&n) => e = n, None => { r.clear(); break; } } } o.push(r); }
            (l, (pieces.get(&l).map_or(0, |v| v.len()), o))
        }).collect()
    }
}
/// the side of an opening between two rings that run the same way
fn side(a: &[P3], b: &[P3]) -> Vec<[P3; 3]> {
    let (n, m) = (a.len(), b.len());
    let mean = |l: &[P3]| l.iter().fold([0.0; 3], |s, p| on(s, *p, 1.0 / l.len() as f64));
    let move_by = sub(mean(a), mean(b));
    let start = (0..m).min_by(|&i, &j| len(sub(on(b[i], move_by, 1.0), a[0])).total_cmp(&len(sub(on(b[j], move_by, 1.0), a[0])))).unwrap_or(0);
    let (p, q) = (|i: usize| a[i % n], |j: usize| b[(start + j) % m]);
    let (mut i, mut j, mut o) = (0, 0, vec![]);
    while i < n || j < m {
        let fit = |x: P3, y: P3| len(sub(on(y, move_by, 1.0), x));
        let first = j == m || (i < n && fit(p(i + 1), q(j)) < fit(p(i), q(j + 1)));
        if first { o.push([p(i), q(j), p(i + 1)]); i += 1; } else { o.push([p(i), q(j), q(j + 1)]); j += 1; }
    }
    o
}

/// bare: how much of the edge of the disk sticks out. pieces: 1 when everything hangs together
pub struct Made { pub mesh: Mesh, pub openings: usize, pub cells: usize, pub pieces: usize, pub bare: f64 }
/// puts the eyes on the surface, each with a ring of cells around it
fn look(b: &mut Body) {
    for (o, d, r, n, far) in std::mem::take(&mut b.eyes) {
        if b.outside(o) >= 0.0 { continue; }
        let (d, mut t) = (unit(d), 0.0);
        for _ in 0..60 { t -= b.outside(on(o, d, t)) * 0.85; }
        let at = on(o, d, t);
        let (u, v) = { let u = unit([-d[1], d[0], 0.0]); (u, cross(d, u)) };
        for i in 0..n {
            let (s, c) = (i as f64 / n as f64 * std::f64::consts::TAU).sin_cos();
            b.aims.push((o, sub(on(on(at, u, far * r * c), v, far * r * s), o)));
        }
        let form = Form::Egg(on(at, d, -0.3 * r), [r; 3], frame(d, u));
        b.parts.push(Part { ball: form.ball(), form, soft: 0.5, last: 2.0, hollow: false, ink: 2 });
    }
}
pub fn build(mut b: Body) -> Result<Made, String> {
    look(&mut b);
    make(b)
}
/// the width that gives so many cells
fn width(b: &Body, s: &Skin, n: f64) -> f64 {
    let one = Body { cell: 1.0, parts: vec![], spots: b.spots.clone(), aims: vec![], eyes: vec![], ..*b };
    let sum: f64 = s.t.iter().map(|t| { let [p, q, r] = t.map(|i| s.p[i]); len(cross(sub(q, p), sub(r, p))) / 2.0 / wish(&one, p, 1.0).0.powi(2) }).sum();
    (sum / 0.95 / n).sqrt().clamp(3.0, 100.0)
}
fn make(mut b: Body) -> Result<Made, String> {
    if b.parts.is_empty() { return Err("The body has no parts".into()); }
    let (mut lo, mut hi) = ([f64::INFINITY; 3], [f64::NEG_INFINITY; 3]);
    for p in &b.parts { p.form.reach(&mut lo, &mut hi); }
    if b.disk[1] > 0.0 { let [x, r, h] = b.disk; lo[0] = lo[0].min(x - r); hi[0] = hi[0].max(x + r); hi[1] = hi[1].max(r); hi[2] = hi[2].max(h); }
    let side_to = hi[1].max(-lo[1]);
    let h = b.step.max((hi[0] - lo[0]).max(side_to * 2.0).max(hi[2]) / 260.0);
    (lo, hi) = ([lo[0] - 2.0 * h - 2.0, -side_to - 2.0 * h - 2.0, -2.0 * h], [hi[0] + 2.0 * h + 2.0, side_to + 2.0 * h + 2.0, hi[2] + 2.0 * h + 2.0]);
    let low = if b.disk[1] > 0.0 { b.disk[2] } else { 0.0 };
    let shell = skin(&|p| b.outside(p), lo, hi, h, low);
    if b.cell < 0.0 { b.cell = width(&b, &shell, -b.cell); }
    let b = &b;
    let (out, inn) = (|p: P3| b.outside(p), |p: P3| b.inside(p));
    if shell.t.is_empty() { return Err("The body is empty".into()); }
    let pieces = { let mut up: Vec<usize> = (0..shell.p.len()).collect(); for t in &shell.t { for k in 1..3 { let (a, b) = (root(&mut up, t[0]), root(&mut up, t[k])); up[a] = b; } } (0..up.len()).filter(|&i| up[i] == i).count() };
    let mut inks: Vec<u32> = b.parts.iter().map(|p| p.ink).filter(|&i| i > 0).collect(); inks.sort_unstable(); inks.dedup();
    let none = Skin { p: vec![], n: vec![], t: vec![] };
    let (mut hollow, mut s, mut shut) = (none, Seeds { at: vec![], last: vec![], through: vec![] }, vec![]);
    if b.open > 0.0 {
        s = seeds(b, &shell);
        if b.parts.iter().any(|p| p.hollow) { hollow = skin(&inn, lo, hi, h, 0.0); }
    }
    let count = s.at.len();
    // the neighbours of each cell
    let by: Vec<Vec<(usize, f64)>> = s.at.iter().enumerate().map(|(i, p)| { let mut l: Vec<_> = s.at.iter().enumerate().filter(|(j, _)| *j != i).map(|(j, q)| (j, len(sub(*p, *q)))).filter(|x| x.1 > 1e-6 && x.1 < b.cell * 4.5).collect(); l.sort_by(|a, b| a.1.total_cmp(&b.1)); l.truncate(22); l }).collect();
    let low = if b.disk[1] > 0.0 { b.disk[2] + 0.4 } else { 0.4 };
    let soften = b.cell * (0.05 + 0.6 * b.round);
    let depth = |i: usize, p: P3| {
        let (c, mut r) = (s.at[i], f64::INFINITY);
        let own = dot(sub(p, c), sub(p, c));
        for &(j, l) in &by[i] { let q = sub(p, s.at[j]); let d = (dot(q, q) - own) / (2.0 * l); if d < r + soften { r = if r.is_finite() { soft(r, d, soften) } else { d }; } }
        r = soft(r, p[2] - 1.8 - low - b.bar / 2.0, soften.min(3.0)) - b.bar / 2.0;
        // it leaves the edge of an ear or a fin
        if let Some((n, d)) = s.through[i] { r = soft(r, 1.6 * (-out(on(p, n, -dot(sub(p, c), n))) - (0.6 * d).min(1.6)), 1.0); }
        for &k in &inks { r = r.min(-b.inked(p, k) - 0.7); }
        r
    };
    let near = Near::new(&s.at, b.cell);
    let owner = |k: &Skin| -> Vec<u32> { if count == 0 { vec![NONE; k.p.len()] } else { k.p.iter().map(|&p| near.at(p) as u32).collect() } };
    let (own_out, own_in) = (owner(&shell), owner(&hollow));
    let value = |k: &Skin, o: &[u32]| -> Vec<f64> { k.p.iter().zip(o).map(|(&p, &i)| if i == NONE { -1.0 } else { depth(i as usize, p) }).collect() };
    let (v_out, v_in) = (value(&shell, &own_out), value(&hollow, &own_in));
    let mut most = vec![0.0f64; count];
    for (v, &i) in v_out.iter().zip(&own_out) { if i != NONE { most[i as usize] = most[i as usize].max(*v); } }
    const LEAST: f64 = 0.7;
    const WAY: f64 = 0.35;
    for i in 0..count {
        let a = ((b.open * (1.0 + WAY) - s.last[i]) / WAY).clamp(0.0, 1.0);
        let inset = (1.0 - a) * most[i];
        shut.push(if a <= 0.0 || most[i] - inset < LEAST { f64::INFINITY } else { inset });
    }
    let ink_of = |p: P3| inks.iter().find(|&&k| b.inked(p, k) > 0.0).map_or(NONE, |&k| count as u32 + k);
    let region = |shut: &[f64], l: u32, p: P3| if (l as usize) < count { depth(l as usize, p) - shut[l as usize] } else { b.inked(p, l - count as u32) };
    let ink_out: Vec<u32> = shell.p.iter().map(|&p| ink_of(p)).collect();
    let mark = |o: &[u32], v: &[f64], shut: &[f64], ink: &[u32]| -> Vec<u32> { (0..o.len()).map(|x| { let i = o[x]; if let Some(&c) = ink.get(x) { if c != NONE { return c; } } if i != NONE && v[x] - shut[i as usize] > 0.0 { i } else { NONE } }).collect() };
    // a cell opens when its edge outside has one partner: the edge at the hollow, or the one on the other side of a thin part. Otherwise it gets smaller, and at last stays closed
    let mut round = 0;
    let (a, z, ra, rz) = loop {
        let (a, z) = (mark(&own_out, &v_out, &shut, &ink_out), mark(&own_in, &v_in, &shut, &[]));
        let (ra, rz) = (Cut::rings(&a, &shell), Cut::rings(&z, &hollow));
        let mut bad = false;
        for i in 0..count as u32 {
            let (x, y) = (ra.get(&i), rz.get(&i));
            let fine = match (x, y) { (None, None) => shut[i as usize].is_infinite() || !own_in.contains(&i) && !a.contains(&i), (Some((1, x)), Some((1, y))) => x.len() == 1 && y.len() == 1 && x[0].len() > 2 && y[0].len() > 2, (Some((2, x)), None) => x.len() == 2 && x.iter().all(|r| r.len() > 2), _ => false };
            if fine { continue; }
            bad = true;
            let next = shut[i as usize] + 0.2 * most[i as usize];
            shut[i as usize] = if round > 5 || most[i as usize] - next < LEAST || !next.is_finite() { f64::INFINITY } else { next };
            if !a.contains(&i) && !z.contains(&i) { shut[i as usize] = f64::INFINITY; }
        }
        round += 1;
        if !bad { break (a, z, ra, rz); }
        if round > 14 { return Err("The openings of this body could not be joined".into()); }
    };
    let a = Cut::new(&shell, a, &|l, p| region(&shut, l, p), &out, h);
    let z = Cut::new(&hollow, z, &|l, p| region(&shut, l, p), &inn, h);
    let path = |c: &Cut, l: u32, r: &[(usize, usize)]| -> Vec<P3> { r.iter().map(|e| c.at[&(e.0, e.1, l)]).collect() };
    let mut mesh = Mesh::default();
    let tri = |mesh: &mut Mesh, part: u32, t: [P3; 3], n: [P3; 3]| {
        let bits = t.map(|p| p.map(|v| (v as f32 + 0.0).to_bits()));
        if bits[0] == bits[1] || bits[1] == bits[2] || bits[2] == bits[0] { return; }
        let first = mesh.points(part, t.into_iter().zip(n)); mesh.idx.extend([first, first + 1, first + 2]);
    };
    let openings = ra.keys().filter(|&&l| (l as usize) < count).count();
    for part in std::iter::once(0).chain(inks.iter().copied()) {
        let l = if part == 0 { NONE } else { count as u32 + part };
        for t in &shell.t {
            if !t.iter().any(|&i| a.label[i] == l) && !(l == NONE && t.iter().any(|&i| a.label[i] != a.label[t[0]])) { continue; }
            let p = a.piece(&shell, t, l);
            let n: Vec<P3> = p.iter().map(|q| t.iter().find(|&&i| shell.p[i] == *q).map_or_else(|| slope(&out, *q, 0.05).0, |&i| shell.n[i])).collect();
            for k in 2..p.len() { tri(&mut mesh, part, [p[0], p[k - 1], p[k]], [n[0], n[k - 1], n[k]]); }
        }
    }
    if openings > 0 {
        for t in &hollow.t {
            let p = z.piece(&hollow, t, NONE);
            let n: Vec<P3> = p.iter().map(|q| t.iter().find(|&&i| hollow.p[i] == *q).map_or_else(|| slope(&inn, *q, 0.05).0, |&i| hollow.n[i]).map(|v| -v)).collect();
            for k in 2..p.len() { tri(&mut mesh, 0, [p[0], p[k], p[k - 1]], [n[0], n[k], n[k - 1]]); }
        }
        for i in 0..count as u32 {
            let Some((_, x)) = ra.get(&i) else { continue };
            let (from, mut to) = (path(&a, i, &x[0]), match rz.get(&i) { Some((_, y)) => path(&z, i, &y[0]), None => path(&a, i, &x[1]) });
            if !rz.contains_key(&i) { to.reverse(); }
            let n = |p: P3| slope(&|q| depth(i as usize, q), p, 0.05).0;
            for t in side(&from, &to) { tri(&mut mesh, 0, t, t.map(n)); }
        }
    }
    Ok(Made { mesh, openings, cells: count, pieces, bare: b.bare(hi[2]) })
}

