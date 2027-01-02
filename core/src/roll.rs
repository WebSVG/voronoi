//! A net around a turned object, such as a vase. The cells live on a flat strip whose left and right ends meet, like
//! a 2D design. The strip is rolled up so that angles stay: cells keep their form and only grow with the radius.
//! Each cell brings its own piece of the bars, so there is no seam, and neighbours share their points. No grid.
//!
//! The largest distance between the triangles and the true surface is given in mm.
use crate::height::{cross, unit, FRAME};
use crate::Mesh;
use std::{collections::HashMap, f64::consts::TAU};
pub type P = [f64; 2];

pub struct Job {
    /// 1 vase (foot, neck, where it is widest), otherwise a straight side (width below, above, belly). As parts of `w`
    pub kind: u32,
    pub form: Form,
    pub w: f64,
    pub tall: f64,
    /// no floor
    pub open: bool,
    pub bar: f64,
    pub wall: f64,
    /// 0 open net, 1 pebbles, 2 raised bars, 3 hollows; `amount` is their height in mm
    pub face: u32,
    pub amount: f64,
    /// of the corners, 0 to 1
    pub round: f64,
    /// the largest error in mm
    pub error: f64,
    pub cells: Cells,
}
pub enum Cells {
    /// how many, how even (0 to 10), smaller below (1) or above (-1), and a number for the chance
    Free { n: usize, even: usize, small: f64, seed: u32 },
    /// part of a full turn and part of the height on the strip, 0 to 1 each
    Own(Vec<P>),
}
/// the numbers of a side line, see `profile`. The last ones can be 0
pub type Form = [f64; 6];
pub fn form(l: &[f64]) -> Form {
    let mut f = [0.0; 6];
    f[..l.len()].copy_from_slice(l);
    f
}
/// The radius at the height t (0 to 1), as a part of half the width. The same as `radius` in app/objects.js.
/// 1: foot, neck, where it is widest, rim, and where the neck is, or 0 for a neck that is the rim.
/// Otherwise: below, above, belly, how the side bends from -1 to 1, how many rings, and how far they stand out
pub fn profile(kind: u32, t: f64, [a, b, c, d, e, f]: Form) -> f64 {
    let s = |x: f64| x * x * (3.0 - 2.0 * x);
    if kind == 1 {
        return if t < c {
            a + (1.0 - a) * s(t / c)
        } else if e == 0.0 {
            1.0 + (b - 1.0) * s((t - c) / (1.0 - c))
        } else if t < e {
            1.0 + (b - 1.0) * s((t - c) / (e - c))
        } else {
            b + (d - b) * ((t - e) / (1.0 - e)).powi(2)
        };
    }
    let g = if d == 0.0 { t } else if d > 0.0 { (1.0 - d) * t + d * (1.0 - (1.0 - t).powi(3)) } else { (1.0 + d) * t - d * t.powi(3) };
    let r = a + (b - a) * g + c * 4.0 * t * (1.0 - t);
    if f == 0.0 { r } else { r + f * (std::f64::consts::PI * e * t).sin().powi(2) }
}
/// the same numbers as in the editor
struct Rnd(i32);
impl Rnd {
    fn next(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B79F5);
        let a = self.0;
        let mut t = (a ^ ((a as u32) >> 15) as i32).wrapping_mul(1 | a);
        t = t.wrapping_add((t ^ ((t as u32) >> 7) as i32).wrapping_mul(61 | t)) ^ t;
        ((t ^ ((t as u32) >> 14) as i32) as u32) as f64 / 4294967296.0
    }
}

/// Points and triangles while they are collected. Sharp edges have their points twice, so that each side faces its own way
#[derive(Default)]
struct Raw {
    pos: Vec<[f32; 3]>,
    part: Vec<u32>,
    idx: Vec<u32>,
}
impl Raw {
    fn add(&mut self, p: [f32; 3], part: u32) -> u32 {
        self.pos.push(p);
        self.part.push(part);
        self.pos.len() as u32 - 1
    }
    fn tri(&mut self, a: u32, b: u32, c: u32) {
        if a != b && b != c && a != c {
            self.idx.extend([a, b, c])
        }
    }
    fn done(self) -> Mesh {
        let at = |i: u32| self.pos[i as usize].map(|v| v as f64);
        let mut nor = vec![[0.0; 3]; self.pos.len()];
        for t in self.idx.chunks_exact(3) {
            let n = cross(at(t[0]), at(t[1]), at(t[2]));
            for &i in t {
                for k in 0..3 {
                    nor[i as usize][k] += n[k];
                }
            }
        }
        let mut m = Mesh::default();
        for (i, n) in nor.iter().enumerate() {
            m.points(self.part[i], std::iter::once((at(i as u32), unit(*n))));
        }
        m.idx = self.idx;
        m
    }
}
pub struct Roll {
    z: Vec<f64>,
    r: Vec<f64>,
    dr: Vec<f64>,
    pub long: f64,
}
impl Roll {
    fn new(shape: u32, form: Form, half: f64, z0: f64, z1: f64, tall: f64) -> Roll {
        // equal steps of the strip: dv = ds / r
        let m = 4000;
        let rad = |z: f64| half * profile(shape, (z / tall).clamp(0.0, 1.0), form);
        let d = (z1 - z0) / m as f64;
        let mut v = vec![0.0];
        let slope = |z: f64| {
            let e = tall * 1e-4;
            (rad((z + e).min(tall)) - rad((z - e).max(0.0))) / ((z + e).min(tall) - (z - e).max(0.0))
        };
        for i in 0..m {
            let z = z0 + (i as f64 + 0.5) * d;
            v.push(v[i] + (1.0 + slope(z).powi(2)).sqrt() / rad(z) * d);
        }
        let long = v[m];
        let k = 1000;
        let (mut z, mut i) = (vec![], 0);
        for q in 0..=k {
            let w = long * q as f64 / k as f64;
            while i < m - 1 && v[i + 1] < w {
                i += 1;
            }
            z.push(z0 + (i as f64 + ((w - v[i]) / (v[i + 1] - v[i])).clamp(0.0, 1.0)) * d);
        }
        Roll { r: z.iter().map(|&z| rad(z)).collect(), dr: z.iter().map(|&z| slope(z)).collect(), z, long }
    }
    fn at(&self, v: f64) -> [f64; 3] {
        let k = (self.z.len() - 1) as f64;
        let q = (v / self.long).clamp(0.0, 1.0) * k;
        let i = (q as usize).min(self.z.len() - 2);
        let f = q - i as f64;
        let m = |a: &Vec<f64>| a[i] + (a[i + 1] - a[i]) * f;
        [m(&self.z), m(&self.r), m(&self.dr)]
    }
    /// a place on the strip, `off` mm outwards; the height stays, so that both ends are flat
    fn put(&self, p: P, off: f64) -> [f32; 3] {
        let [z, r, d] = self.at(p[1]);
        let q = r + off * (1.0 + d * d).sqrt();
        [(q * p[0].cos()) as f32, (q * p[0].sin()) as f32, z as f32]
    }
}
fn cut(poly: &[(P, i32)], n: P, c: f64, label: i32, out: &mut Vec<(P, i32)>) {
    out.clear();
    for i in 0..poly.len() {
        let (a, la) = poly[i];
        let b = poly[(i + 1) % poly.len()].0;
        let (da, db) = (n[0] * a[0] + n[1] * a[1] - c, n[0] * b[0] + n[1] * b[1] - c);
        let mid = || {
            let t = da / (da - db);
            [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
        };
        if da <= 0.0 {
            if db <= 0.0 {
                out.push((a, la))
            } else if da == 0.0 {
                out.push((a, label))
            } else {
                out.push((a, la));
                out.push((mid(), label))
            }
        } else if db < 0.0 {
            out.push((mid(), la))
        }
    }
}
/// the cell of each seed on the strip, and the same pulled back by gap(i) and, at the two ends, by rim(i)
fn cells(s: &[P], long: f64, gap: &dyn Fn(usize) -> f64, rim: &dyn Fn(usize) -> f64) -> Vec<(Vec<(P, i32)>, Vec<(P, i32)>)> {
    let all: Vec<P> = s.iter().flat_map(|p| [[p[0], p[1]], [p[0] - TAU, p[1]], [p[0] + TAU, p[1]]]).collect();
    let mut near: Vec<(f64, u32)> = Vec::new();
    let mut tmp = Vec::new();
    s.iter()
        .enumerate()
        .map(|(i, p)| {
            near.clear();
            near.extend(all.iter().enumerate().filter(|(j, _)| *j != i * 3).map(|(j, q)| ((q[0] - p[0]).powi(2) + (q[1] - p[1]).powi(2), j as u32)));
            let few = 24.min(near.len());
            if near.len() > few {
                near.select_nth_unstable_by(few - 1, |a, b| a.0.total_cmp(&b.0));
            }
            near[..few].sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
            let start = |r: f64| vec![([p[0] - 4.0, r], -2), ([p[0] + 4.0, r], -3), ([p[0] + 4.0, long - r], -1), ([p[0] - 4.0, long - r], -3)];
            let (mut a, mut b) = (start(0.0), start(rim(i)));
            let g = gap(i) / 2.0;
            let mut k = 0;
            while k < near.len() {
                if k == few {
                    near[few..].sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
                }
                let (d2, j) = near[k];
                let d = d2.sqrt();
                k += 1;
                if d < 1e-9 {
                    continue;
                }
                let far = a.iter().map(|q| (q.0[0] - p[0]).hypot(q.0[1] - p[1])).fold(0.0, f64::max);
                if d / 2.0 > far {
                    break;
                }
                let q = all[j as usize];
                let n = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
                let c = n[0] * p[0] + n[1] * p[1] + d / 2.0;
                cut(&a, n, c, j as i32, &mut tmp);
                std::mem::swap(&mut a, &mut tmp);
                if b.len() > 2 {
                    cut(&b, n, c - g, j as i32, &mut tmp);
                    std::mem::swap(&mut b, &mut tmp);
                }
            }
            (a, b)
        })
        .collect()
}
fn middle(l: &[P]) -> (P, f64) {
    let (mut a, mut x, mut y) = (0.0, 0.0, 0.0);
    let o = l[0];
    for i in 1..l.len() - 1 {
        let (p, q) = ([l[i][0] - o[0], l[i][1] - o[1]], [l[i + 1][0] - o[0], l[i + 1][1] - o[1]]);
        let w = (p[0] * q[1] - p[1] * q[0]) / 2.0;
        a += w;
        x += w * (p[0] + q[0]) / 3.0;
        y += w * (p[1] + q[1]) / 3.0;
    }
    if a.abs() < 1e-14 {
        (o, 0.0)
    } else {
        ([o[0] + x / a, o[1] + y / a], a)
    }
}
fn seeds(count: usize, even: usize, small: f64, seed: u32, roll: &Roll) -> Vec<P> {
    let mut rnd = Rnd((seed * 7919 + 5) as i32);
    let big = roll.r.iter().cloned().fold(0.0, f64::max);
    let mut out: Vec<P> = Vec::with_capacity(count);
    let size = |v: f64| 1.0 + small * (v / roll.long - 0.5) * 1.6;
    let tries = (1 + even * 3).min(16000 / count.max(1)).max(1);
    let least = 1.0 - small.abs() * 0.8;
    while out.len() < count {
        let (mut best, mut bd) = ([0.0; 2], -1.0);
        for _ in 0..tries {
            let p = loop {
                let p = [rnd.next() * TAU, rnd.next() * roll.long];
                if rnd.next() < (roll.at(p[1])[1] / big * least / size(p[1])).powi(2) {
                    break p;
                }
            };
            let k = roll.at(p[1])[1] / size(p[1]);
            let mut d = f64::MAX;
            for q in &out {
                let x = (q[0] - p[0]).abs();
                let x = x.min(TAU - x);
                d = d.min(x * x + (q[1] - p[1]).powi(2));
            }
            let d = d * k * k;
            if d > bd {
                bd = d;
                best = p;
            }
        }
        out.push(best);
    }
    for _ in 0..even / 2 {
        let c = cells(&out, roll.long, &|_| 0.0, &|_| 0.0);
        for (p, (a, _)) in out.iter_mut().zip(&c) {
            if a.len() > 2 {
                let l: Vec<P> = a.iter().map(|q| q.0).collect();
                let m = middle(&l).0;
                *p = [m[0].rem_euclid(TAU), m[1]];
            }
        }
    }
    out
}
/// corners become curves; amount 0..1
fn soft(q: &[P], amount: f64, tol: f64) -> Vec<P> {
    if amount <= 0.0 {
        return q.to_vec();
    }
    let n = q.len();
    let mut out = Vec::new();
    let k = amount * 0.5;
    for i in 0..n {
        let (a, b, c) = (q[(i + n - 1) % n], q[i], q[(i + 1) % n]);
        let (s, e) = ([b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k], [b[0] + (c[0] - b[0]) * k, b[1] + (c[1] - b[1]) * k]);
        let parts = {
            let d = (s[0] - 2.0 * b[0] + e[0]).hypot(s[1] - 2.0 * b[1] + e[1]);
            ((d / 4.0 / tol).sqrt().ceil() as usize).clamp(1, 24)
        };
        for t in 0..=parts {
            let t = t as f64 / parts as f64;
            let u = 1.0 - t;
            let p = [u * u * s[0] + 2.0 * u * t * b[0] + t * t * e[0], u * u * s[1] + 2.0 * u * t * b[1] + t * t * e[1]];
            if out.last().map_or(true, |l: &P| (l[0] - p[0]).hypot(l[1] - p[1]) > 1e-7) {
                out.push(p)
            }
        }
    }
    if out.len() > 1 {
        let (a, b) = (out[0], out[out.len() - 1]);
        if (a[0] - b[0]).hypot(a[1] - b[1]) < 1e-7 {
            out.pop();
        }
    }
    out
}
/// one point for each place on the strip; a full turn further is the same place
struct Weld {
    map: HashMap<(i64, i64), Vec<(P, u32)>>,
    at: Vec<P>,
}
const E: f64 = 1e-6;
impl Weld {
    fn of(&mut self, p: P) -> u32 {
        let q = [p[0].rem_euclid(TAU), p[1]];
        let turn = (TAU / E) as i64;
        let k = ((q[0] / E) as i64, (q[1] / E).round() as i64);
        for x in -1..=1 {
            for y in -1..=1 {
                let c = ((k.0 + x).rem_euclid(turn + 1), k.1 + y);
                if let Some(l) = self.map.get(&c) {
                    for (o, i) in l {
                        let d = (o[0] - q[0]).abs();
                        if d.min(TAU - d) < E && (o[1] - q[1]).abs() < E {
                            return *i;
                        }
                    }
                }
            }
        }
        let i = self.at.len() as u32;
        self.at.push(q);
        self.map.entry(k).or_default().push((q, i));
        i
    }
}

/// the strip of this object, and its cells on it: a full turn is 2 pi, the height goes up to `long`
pub fn rolled(j: &Job) -> (f64, Roll, Vec<P>) {
    let base = if j.open { 0.0 } else { j.wall.max(1.2) };
    let roll = Roll::new(j.kind, j.form, j.w / 2.0, base, j.tall, j.tall);
    let s = match &j.cells {
        Cells::Own(l) => l.iter().map(|p| [p[0] * TAU, p[1] * roll.long]).collect(),
        Cells::Free { n, even, small, seed } => seeds(*n, *even, *small, *seed, &roll),
    };
    (base, roll, s)
}

/// The shape, and the largest error that was found at the sides and in the middle of its triangles
pub fn build(j: &Job) -> Result<(Mesh, f64), String> {
    let (base, roll, s) = rolled(j);
    let open = j.open;
    if s.len() < 3 {
        return Err("An object needs at least 3 cells".into());
    }
    let rad: Vec<f64> = s.iter().map(|p| roll.at(p[1])[1]).collect();
    let all = cells(&s, roll.long, &|i| j.bar / rad[i], &|i| j.bar * 1.2 / rad[i]);
    let tol = j.error.max(1e-4);
    let fine = 6.0;
    let split = |a: P, b: P| ((a[0] - b[0]).hypot(a[1] - b[1]) * (roll.at(a[1])[1] + roll.at(b[1])[1]) / 2.0 / fine - 1e-4).ceil().max(1.0) as usize;
    let more = |l: &[P]| -> Vec<P> {
        let mut o = Vec::new();
        for i in 0..l.len() {
            let (a, b) = (l[i], l[(i + 1) % l.len()]);
            let k = split(a, b);
            for t in 0..k {
                let t = t as f64 / k as f64;
                o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
            }
        }
        o
    };
    let mut weld = Weld { map: HashMap::new(), at: vec![] };
    let mut m = Raw::default();
    let through = j.face == 0;
    // the bars, as triangles on the strip between shared points; then what fills each cell
    let (bars, inner) = (if j.face == 2 { j.amount } else { 0.0 }, -j.wall);
    let mut flat: Vec<[u32; 3]> = vec![];
    let mut back: Vec<[u32; 3]> = vec![];
    let (mut top, mut low) = (vec![], vec![]);
    let mut loops: Vec<(Vec<u32>, usize, P)> = vec![];
    for (i, (a, b)) in all.iter().enumerate() {
        if a.len() < 3 {
            continue;
        }
        let mut ring = vec![];
        for k in 0..a.len() {
            let (p, l) = a[k];
            let q = a[(k + 1) % a.len()].0;
            let (p0, q0) = (p.min_first(q), p.max_first(q));
            let n = split(p0, q0);
            let mut ids = vec![];
            for t in 0..=n {
                let f = t as f64 / n as f64;
                ids.push(weld.of([p0[0] + (q0[0] - p0[0]) * f, p0[1] + (q0[1] - p0[1]) * f]));
            }
            if p0 != p {
                ids.reverse();
            }
            if l == -1 {
                for w in ids.windows(2) {
                    if w[0] != w[1] {
                        top.push([w[0], w[1]])
                    }
                }
            }
            if l == -2 {
                for w in ids.windows(2) {
                    if w[0] != w[1] {
                        low.push([w[0], w[1]])
                    }
                }
            }
            for (t, id) in ids[..n].iter().enumerate() {
                let f = if p0 == p { t as f64 / n as f64 } else { 1.0 - t as f64 / n as f64 };
                if ring.last().map_or(true, |x: &(P, u32)| x.1 != *id) {
                    ring.push(([p0[0] + (q0[0] - p0[0]) * f, p0[1] + (q0[1] - p0[1]) * f], *id))
                }
            }
        }
        while ring.len() > 1 && ring[0].1 == ring[ring.len() - 1].1 {
            ring.pop();
        }
        if ring.len() < 3 {
            continue;
        }
        let q: Vec<P> = b.iter().map(|x| x.0).collect();
        let ok = q.len() > 2 && {
            let (_, ar) = middle(&q);
            ar * rad[i] * rad[i] > 1.0
        };
        let hole = if ok { more(&soft(&q, j.round, tol / rad[i])) } else { vec![] };
        let c = if ok { middle(&q).0 } else { middle(&ring.iter().map(|x| x.0).collect::<Vec<_>>()).0 };
        let ang = |p: P| (p[1] - c[1]).atan2(p[0] - c[0]);
        if !ok {
            let k = weld.of(c);
            for t in 0..ring.len() {
                let (x, y) = (ring[t].1, ring[(t + 1) % ring.len()].1);
                flat.push([x, y, k]);
                back.push([x, y, k]);
            }
            continue;
        }
        let ids: Vec<u32> = hole.iter().map(|&p| weld.of(p)).collect();
        // both rings turn left around the middle: go round and always take the next point by angle
        let first = |l: &[P]| (0..l.len()).min_by(|&x, &y| ang(l[x]).total_cmp(&ang(l[y]))).unwrap();
        let o: Vec<P> = ring.iter().map(|x| x.0).collect();
        let (a0, b0) = (first(&o), first(&hole));
        let (na, nb) = (o.len(), hole.len());
        let (mut x, mut y) = (0, 0);
        let next = |l: &[P], s: usize, k: usize| {
            if k + 1 >= l.len() {
                ang(l[s]) + TAU + if k >= l.len() { 9.0 } else { 0.0 }
            } else {
                ang(l[(s + k + 1) % l.len()])
            }
        };
        while x < na || y < nb {
            let (p, r) = (ring[(a0 + x) % na].1, ids[(b0 + y) % nb]);
            if y >= nb || (x < na && next(&o, a0, x) <= next(&hole, b0, y)) {
                flat.push([p, ring[(a0 + x + 1) % na].1, r]);
                x += 1
            } else {
                flat.push([p, ids[(b0 + y + 1) % nb], r]);
                y += 1
            }
        }
        loops.push((ids, i, c));
    }
    // every side that lies further from the true surface is halved, for both of its triangles at once. The middle of a triangle can be off by 4/3 of its sides, so the sides get 0.72 of it
    let near = |a: P, b: P| [b[0] + ((a[0] - b[0]) / TAU).round() * TAU, b[1]];
    let miss = |l: &[(P, f64)]| -> f64 {
        let mut worst = 0.0f64;
        for off in [bars, inner] {
            let mut flat = [0.0; 3];
            let mut at = [0.0; 2];
            for (p, w) in l {
                let q = roll.put(*p, off);
                for k in 0..3 {
                    flat[k] += q[k] as f64 * w;
                }
                at[0] += p[0] * w;
                at[1] += p[1] * w;
            }
            let t = roll.put(at, off);
            worst = worst.max((0..3).map(|k| (t[k] as f64 - flat[k]).powi(2)).sum::<f64>().sqrt());
        }
        worst
    };
    {
        let mut mids: HashMap<(u32, u32), Option<u32>> = HashMap::new();
        for _ in 0..14 {
            let mut some = false;
            let mut next = Vec::with_capacity(flat.len() * 2);
            for t in &flat {
                let m = [0, 1, 2].map(|k| {
                    let (a, b) = (t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]));
                    *mids.entry((a, b)).or_insert_with(|| {
                        let p = weld.at[a as usize];
                        let q = near(p, weld.at[b as usize]);
                        if miss(&[(p, 0.5), (q, 0.5)]).max(miss(&[(p, 0.75), (q, 0.25)])) <= tol * 0.72 {
                            return None;
                        }
                        weld.at.push([((p[0] + q[0]) / 2.0).rem_euclid(TAU), (p[1] + q[1]) / 2.0]);
                        Some(weld.at.len() as u32 - 1)
                    })
                });
                let k = m.iter().filter(|x| x.is_some()).count();
                if k == 0 {
                    next.push(*t);
                    continue;
                }
                some = true;
                if k == 3 {
                    let m = m.map(|x| x.unwrap());
                    next.extend([[t[0], m[0], m[2]], [t[1], m[1], m[0]], [t[2], m[2], m[1]], m]);
                    continue;
                }
                let s = (0..3).find(|&s| m[s].is_some() && (k == 1 || m[(s + 1) % 3].is_some())).unwrap();
                let (a, b, c, p) = (t[s], t[(s + 1) % 3], t[(s + 2) % 3], m[s].unwrap());
                if k == 1 {
                    next.extend([[a, p, c], [p, b, c]])
                } else {
                    let q = m[(s + 1) % 3].unwrap();
                    next.extend([[p, b, q], [a, p, q], [a, q, c]])
                }
            }
            flat = next;
            if !some {
                break;
            }
        }
        fn walk(a: u32, b: u32, m: &HashMap<(u32, u32), Option<u32>>, out: &mut Vec<u32>) {
            if let Some(Some(k)) = m.get(&(a.min(b), a.max(b))) {
                walk(a, *k, m, out);
                walk(*k, b, m, out)
            } else {
                out.push(a)
            }
        }
        for (ids, _, _) in &mut loops {
            let mut o = vec![];
            for t in 0..ids.len() {
                walk(ids[t], ids[(t + 1) % ids.len()], &mids, &mut o)
            }
            *ids = o;
        }
        for l in [&mut top, &mut low] {
            let mut o = vec![];
            for [a, b] in l.iter() {
                let mut w = vec![];
                walk(*a, *b, &mids, &mut w);
                w.push(*b);
                for x in w.windows(2) {
                    o.push([x[0], x[1]])
                }
            }
            *l = o;
        }
    }
    let worst = flat
        .iter()
        .map(|t| {
            let p = weld.at[t[0] as usize];
            let (q, r) = (near(p, weld.at[t[1] as usize]), near(p, weld.at[t[2] as usize]));
            miss(&[(p, 0.5), (q, 0.5)]).max(miss(&[(q, 0.5), (r, 0.5)])).max(miss(&[(p, 0.5), (r, 0.5)])).max(miss(&[
                (p, 1.0 / 3.0),
                (q, 1.0 / 3.0),
                (r, 1.0 / 3.0),
            ]))
        })
        .fold(0.0, f64::max);
    let n = weld.at.len();
    let strip = weld.at.clone();
    for p in &strip {
        m.add(roll.put(*p, bars), FRAME);
    }
    for p in &strip {
        m.add(roll.put(*p, inner), FRAME);
    }
    let n = n as u32; // outside first, then the inside
    for [a, b, c] in &flat {
        m.tri(*a, *b, *c);
        m.tri(a + n, c + n, b + n);
    }
    for (ids, i, c) in &loops {
        let k = ids.len();
        let cell = *i as u32;
        if through {
            let w: Vec<[u32; 2]> = ids
                .iter()
                .map(|&q| {
                    let (a, b) = (m.pos[q as usize], m.pos[(q + n) as usize]);
                    [m.add(a, FRAME), m.add(b, FRAME)]
                })
                .collect();
            for t in 0..k {
                let (p, q) = (w[t], w[(t + 1) % k]);
                m.tri(p[0], q[0], q[1]);
                m.tri(p[0], q[1], p[1]);
            }
            continue;
        }
        // the inside stays closed
        let mid = m.add(roll.put(*c, inner), FRAME);
        for t in 0..k {
            m.tri(mid, ids[(t + 1) % k] + n, ids[t] + n);
        }
        let p: Vec<P> = ids
            .iter()
            .map(|&q| {
                let p = strip[q as usize];
                [p[0] + ((c[0] - p[0]) / TAU).round() * TAU, p[1]]
            })
            .collect();
        let high = |f: f64| match j.face {
            1 => j.amount * (1.0 - f * f).max(0.0).sqrt(),
            3 => -j.amount * (1.0 - f * f).max(0.0).sqrt(),
            _ => 0.0,
        };
        let mut last: Vec<u32> = ids
            .iter()
            .enumerate()
            .map(|(t, &q)| {
                if j.face == 2 {
                    let (a, b) = (m.pos[q as usize], roll.put(p[t], 0.0));
                    m.add(a, FRAME);
                    m.add(b, FRAME)
                } else {
                    let a = m.pos[q as usize];
                    m.add(a, cell)
                }
            })
            .collect();
        if j.face == 2 {
            for t in 0..k {
                let u = (t + 1) % k;
                m.tri(last[t] - 1, last[u] - 1, last[u]);
                m.tri(last[t] - 1, last[u], last[t]);
            }
            last = last
                .iter()
                .map(|&y| {
                    let a = m.pos[y as usize];
                    m.add(a, cell)
                })
                .collect();
        }
        // from the edge to the middle in equal steps of the curve, as many as the error needs
        let size = p.iter().map(|q| (q[0] - c[0]).hypot(q[1] - c[1]) * rad[*i]).fold(j.amount, f64::max);
        let rings = if j.face == 2 { 1 } else { ((size / tol / 8.0).sqrt() * TAU / 4.0).ceil().clamp(3.0, 60.0) as usize };
        for step in 1..rings {
            let f = (step as f64 / rings as f64 * TAU / 4.0).cos();
            let r: Vec<u32> = p.iter().map(|q| m.add(roll.put([c[0] + (q[0] - c[0]) * f, c[1] + (q[1] - c[1]) * f], high(f)), cell)).collect();
            for t in 0..k {
                let u = (t + 1) % k;
                m.tri(last[t], last[u], r[u]);
                m.tri(last[t], r[u], r[t]);
            }
            last = r;
        }
        let mid = m.add(roll.put(*c, high(0.0)), cell);
        for t in 0..k {
            m.tri(last[t], last[(t + 1) % k], mid);
        }
    }
    // the ends: a flat ring, and below either the same or a plain foot with a floor
    let rim = |m: &mut Raw, l: &[[u32; 2]]| {
        for [a, b] in l {
            let q = [*a, *b, b + n, a + n].map(|i| m.pos[i as usize]);
            let v = q.map(|p| m.add(p, FRAME));
            m.tri(v[0], v[2], v[1]);
            m.tri(v[0], v[3], v[2]);
        }
    };
    rim(&mut m, &top);
    if open {
        rim(&mut m, &low)
    } else {
        let (mut foot, mut floor) = (HashMap::new(), HashMap::new());
        let c0 = m.add([0.0, 0.0, 0.0], FRAME);
        let c1 = m.add([0.0, 0.0, base as f32], FRAME);
        for [a, b] in &low {
            let f = [*a, *b].map(|q| {
                *foot.entry(q).or_insert_with(|| {
                    let p = m.pos[q as usize];
                    [m.add(p, FRAME), m.add([p[0], p[1], 0.0], FRAME), m.add([p[0], p[1], 0.0], FRAME)]
                })
            });
            m.tri(f[0][0], f[1][1], f[1][0]);
            m.tri(f[0][0], f[0][1], f[1][1]);
            m.tri(f[0][2], c0, f[1][2]);
            let g = [*a, *b].map(|q| {
                *floor.entry(q).or_insert_with(|| {
                    let p = m.pos[(q + n) as usize];
                    m.add(p, FRAME)
                })
            });
            m.tri(g[0], g[1], c1);
        }
    }
    Ok((m.done(), worst))
}
trait First {
    fn min_first(self, o: P) -> P;
    fn max_first(self, o: P) -> P;
}
/// both neighbours of an edge cut it from the same end, also when one of them sees it a full turn away
impl First for P {
    fn min_first(self, o: P) -> P {
        if (self[1], self[0]) <= (o[1], o[0]) {
            self
        } else {
            o
        }
    }
    fn max_first(self, o: P) -> P {
        if (self[1], self[0]) <= (o[1], o[0]) {
            o
        } else {
            self
        }
    }
}
