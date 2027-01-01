//! Exact nets around a turned object, such as a vase or a lamp shade: one net, or two with a gap between them.
//!
//! A solid is a closed skin of faces. Each face lies on a surface with a formula and ends at edges that are
//! formulas too. Neighbours share their edges and corners, so nothing has to be cut or joined. The same solid gives
//! triangles for the screen, with the largest error somebody asks for, and a STEP file, see `step.rs`.
//!
//! Everything is drawn on a strip: x is the angle around the object, v goes up along its side, so that angles stay as
//! they are in the flat drawing. The third number of a place on the strip is the depth below the outside, in mm.

use crate::{earcut::earcut, height::{unit, Quick, FRAME}, roll::profile, Mesh};
use std::{collections::{HashMap, HashSet}, f64::consts::TAU, hash::BuildHasherDefault};

type P2 = [f64; 2];
type P3 = [f64; 3];
/// a curve of second order through its first and last point
type Bend2 = [P2; 3];

/// pairs of points as one number: the usual hash of a map took most of the time here
fn key(a: u32, b: u32) -> u64 {
    ((a.min(b) as u64) << 32) | a.max(b) as u64
}
type Pairs<T> = HashMap<u64, T, BuildHasherDefault<Quick>>;
type PairSet = HashSet<u64, BuildHasherDefault<Quick>>;

/// What to build. All sizes in mm.
pub struct Exact {
    /// 1 vase, otherwise a straight side, as in `roll::profile`
    pub kind: u32,
    /// where it is widest
    pub w: f64,
    pub h: f64,
    /// three numbers of the form, see `roll::profile`
    pub form: [f64; 3],
    /// no floor
    pub open: bool,
    /// the middle of each cell: share of a full turn, share of the length of the strip
    pub sites: Vec<P2>,
    pub bar: f64,
    /// how thick a net is
    pub wall: f64,
    /// the space between two nets, 0 for a single one
    pub gap: f64,
    /// how round the openings are, 0 to 1
    pub round: f64,
    pub name: String,
}
fn add(a: P3, b: P3, f: f64) -> P3 {
    [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f]
}
/// how far p is from the line through a and b
fn beside(p: P3, a: P3, b: P3) -> f64 {
    let (d, v) = (add(b, a, -1.0), add(p, a, -1.0));
    let t = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / (d[0] * d[0] + d[1] * d[1] + d[2] * d[2]).max(1e-30);
    far(v, d.map(|x| x * t))
}
fn mix(a: P3, b: P3, t: f64) -> P3 {
    [0, 1, 2].map(|k| a[k] + (b[k] - a[k]) * t)
}
fn mix2(a: P2, b: P2, t: f64) -> P2 {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
pub(crate) fn far(a: P3, b: P3) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1]).hypot(a[2] - b[2])
}
fn on(b: &Bend2, t: f64) -> P2 {
    let (u, w) = ((1.0 - t) * (1.0 - t), 2.0 * t * (1.0 - t));
    [0, 1].map(|k| b[0][k] * u + b[1][k] * w + b[2][k] * t * t)
}
fn straight(a: P2, b: P2) -> Bend2 {
    [a, mix2(a, b, 0.5), b]
}

/// The strip rolled around the object
pub struct Roll {
    kind: u32,
    half: f64,
    tall: f64,
    form: P3,
    base: f64,
    pub long: f64,
    /// heights at equal steps of the strip, and how much they grow with one step
    z: Vec<P2>,
}
impl Roll {
    fn new(e: &Exact) -> Roll {
        // the floor is as thick as the wall
        let base = if e.open { 0.0 } else { e.wall.max(1.2) };
        let mut r = Roll { kind: e.kind, half: e.w / 2.0, tall: e.h, form: e.form, base, long: 0.0, z: vec![] };
        // a step up the side, seen from the axis, is as large as the same step around: dv = ds / r
        let (m, k) = (4000, 1000);
        let d = (r.tall - base) / m as f64;
        let mut v = vec![0.0];
        for i in 0..m {
            let z = base + (i as f64 + 0.5) * d;
            v.push(v[i] + r.slope(z).hypot(1.0) / r.rad(z) * d);
        }
        r.long = v[m];
        let mut i = 0;
        for q in 0..=k {
            let want = r.long * q as f64 / k as f64;
            while i < m - 1 && v[i + 1] < want {
                i += 1;
            }
            // smooth between the known heights, whose slope is known too: dz/dv = r / sqrt(1 + slope²)
            // v grows a little faster at one end of a step than at the other, so the share f is corrected for that
            let grow = [0.0, 1.0].map(|k| base + (i as f64 + k) * d).map(|z| r.slope(z).hypot(1.0) / r.rad(z) * d);
            let part = (want - v[i]) / (v[i + 1] - v[i]);
            let f = part - (grow[1] - grow[0]) / (grow[0] + grow[1]) * part * (part - 1.0);
            let z = base + (i as f64 + f) * d;
            r.z.push([z, r.rad(z) / r.slope(z).hypot(1.0) * r.long / k as f64]);
        }
        r
    }
    fn rad(&self, z: f64) -> f64 {
        self.half * profile(self.kind, z / self.tall, self.form)
    }
    fn slope(&self, z: f64) -> f64 {
        let e = self.tall * 1e-4;
        let (a, b) = ((z - e).max(0.0), (z + e).min(self.tall));
        (self.rad(b) - self.rad(a)) / (b - a)
    }
    /// height and radius at the place v of the strip. Below 0 is the foot, where v counts in mm
    fn at(&self, v: f64) -> P2 {
        let n = self.z.len() - 1;
        let step = self.long / n as f64;
        let i = ((v / step).max(0.0) as usize).min(n - 1);
        let t = v / step - i as f64;
        let ([a, s0], [b, s1]) = (self.z[i], self.z[i + 1]);
        let (t2, t3) = (t * t, t * t * t);
        let z = a * (2.0 * t3 - 3.0 * t2 + 1.0) + s0 * (t3 - 2.0 * t2 + t) + b * (3.0 * t2 - 2.0 * t3) + s1 * (t3 - t2);
        [z, self.rad(z)]
    }
    /// the same at a depth
    fn side(&self, v: f64, depth: f64) -> P2 {
        let [z, r] = self.at(v);
        [z, if depth == 0.0 { r } else { r - depth * self.slope(z).hypot(1.0) }]
    }
    /// A place on the strip, as a place in space. The height stays at any depth, so that both ends are flat
    fn put(&self, [x, v]: P2, depth: f64) -> P3 {
        let [z, r] = self.side(v, depth);
        [r * x.cos(), r * x.sin(), z]
    }
    fn foot(&self, [x, v]: P2) -> P3 {
        let r = self.rad(self.base);
        [r * x.cos(), r * x.sin(), self.base + v]
    }
}

/// A curve in space. All but `Line` are smooth curves on the strip at one or changing depth
#[derive(Clone)]
pub enum Path {
    Line(P3, P3),
    /// on the strip at one depth
    Strip(Bend2, f64),
    /// on the side of an opening: along the strip between two places, and into the depth
    Side(P2, P2, Bend2),
    /// around the foot
    Foot(Bend2),
}
impl Path {
    pub fn at(&self, r: &Roll, t: f64) -> P3 {
        match self {
            Path::Line(a, b) => mix(*a, *b, t),
            Path::Strip(b, d) => r.put(on(b, t), *d),
            Path::Side(a, b, q) => {
                let [s, d] = on(q, t);
                r.put(mix2(*a, *b, s), d)
            }
            Path::Foot(b) => r.foot(on(b, t)),
        }
    }
    /// how fast it goes at t
    pub fn speed(&self, r: &Roll, t: f64) -> P3 {
        let e = 1e-4;
        add(self.at(r, t + e), self.at(r, t - e), -1.0).map(|v| v / 2.0 / e)
    }
    /// part of a level circle
    pub fn level(&self) -> bool {
        matches!(self, Path::Strip(b, _) | Path::Foot(b) if b[0][1] == b[2][1] && b[0][1] == b[1][1])
    }
    /// how far a smooth cubic piece from t0 to t1 is off
    fn off(&self, r: &Roll, t0: f64, t1: f64) -> f64 {
        let (d, [a, b], [u, w]) = (t1 - t0, [t0, t1].map(|t| self.at(r, t)), [t0, t1].map(|t| self.speed(r, t)));
        [0.25, 0.5, 0.75].iter().map(|&t: &f64| {
            let (t2, t3) = (t * t, t * t * t);
            let c = [0, 1, 2].map(|e| a[e] * (2.0 * t3 - 3.0 * t2 + 1.0) + u[e] * d * (t3 - 2.0 * t2 + t) + b[e] * (3.0 * t2 - 2.0 * t3) + w[e] * d * (t3 - t2));
            far(c, self.at(r, t0 + d * t))
        }).fold(0.0, f64::max)
    }
}
/// where to cut these curves, all at the same places, so that smooth cubic pieces stay within `most` mm
pub fn pieces(l: &[&Path], r: &Roll, most: f64) -> Vec<f64> {
    let mut out = vec![0.0];
    let mut todo = vec![1.0];
    while let Some(&b) = todo.last() {
        let a = out[out.len() - 1];
        if b - a > 1e-3 && l.iter().any(|p| !matches!(p, Path::Line(..)) && p.off(r, a, b) > most) {
            todo.push((a + b) / 2.0);
        } else {
            out.push(b);
            todo.pop();
        }
    }
    out
}
/// the side of the object at a depth, from below to above, at the angle 0
pub(crate) fn radius_path(r: &Roll, depth: f64) -> Path {
    Path::Strip(straight([0.0, 0.0], [0.0, r.long]), depth)
}
pub struct Edge {
    pub a: u32,
    pub b: u32,
    pub path: Path,
    mid: P3,
    used: u32,
}
/// An edge as one face sees it: in which direction, and where it lies in the numbers u, w of the surface
pub struct Use {
    pub edge: usize,
    pub ahead: bool,
    flat: Bend2,
}
pub enum Surface {
    /// the side of the object at a depth. u is the angle, w the place up the strip
    Turned(f64),
    /// the foot below the strip
    Foot,
    /// straight lines from one curve to the other
    Ruled(Path, Path),
    /// level, at a height. Here u and w are x and y
    Level(f64),
}
pub struct Face {
    pub on: Surface,
    /// The outer ring first. Seen from outside the solid it turns left, and holes turn right
    pub rings: Vec<Vec<Use>>,
}
pub struct Solid {
    pub name: String,
    pub roll: Roll,
    pub points: Vec<P3>,
    pub edges: Vec<Edge>,
    pub faces: Vec<Face>,
    /// openings of the net, and windows between them in the double net
    pub openings: usize,
    pub windows: usize,
    near: HashMap<[i64; 3], Vec<u32>>,
    between: HashMap<(u32, u32), Vec<usize>>,
}
/// places closer than this are one place
const SAME: f64 = 1e-5;

impl Solid {
    fn point(&mut self, p: P3) -> u32 {
        let k = p.map(|v| (v * 1e3).round() as i64);
        for n in 0..27 {
            if let Some(l) = self.near.get(&[k[0] + n % 3 - 1, k[1] + n / 3 % 3 - 1, k[2] + n / 9 - 1]) {
                if let Some(&i) = l.iter().find(|&&i| far(self.points[i as usize], p) < SAME) {
                    return i;
                }
            }
        }
        self.points.push(p);
        let i = self.points.len() as u32 - 1;
        self.near.entry(k).or_default().push(i);
        i
    }
    /// The edge along a path, new or known from a neighbour. None if both ends are the same place
    fn edge(&mut self, path: Path, back: bool, flat: Bend2) -> Option<Use> {
        let [p, mid, q] = [0.0, 0.5, 1.0].map(|t| path.at(&self.roll, t));
        let (a, b) = (self.point(p), self.point(q));
        if a == b {
            return None;
        }
        let list = self.between.entry((a.min(b), a.max(b))).or_default();
        let edge = match list.iter().find(|&&e| far(self.edges[e].mid, mid) < 1e-2) {
            Some(&e) => e,
            None => {
                self.edges.push(Edge { a, b, path, mid, used: 0 });
                list.push(self.edges.len() - 1);
                self.edges.len() - 1
            }
        };
        self.edges[edge].used += 1;
        let ahead = (self.edges[edge].a == a) != back;
        Some(Use { edge, ahead, flat: if back { [flat[2], flat[1], flat[0]] } else { flat } })
    }
    fn line(&mut self, a: P3, b: P3, flat: Bend2) -> Option<Use> {
        self.edge(Path::Line(a, b), false, flat)
    }
    /// curves that follow each other on the strip, at one depth; `back` walks them the other way round
    fn ring(&mut self, l: &[Bend2], depth: f64, back: bool) -> Vec<Use> {
        let mut r: Vec<Use> = l.iter().filter_map(|b| self.edge(Path::Strip(*b, depth), back, *b)).collect();
        if back {
            r.reverse();
        }
        r
    }
    fn face(&mut self, on: Surface, rings: Vec<Vec<Use>>) {
        if rings[0].len() > 1 {
            self.faces.push(Face { on, rings });
        }
    }
    /// A face of straight lines from the curve f to the curve g, with holes. It looks to the left of f when g is further in
    fn ruled(&mut self, f: Path, g: Path, holes: Vec<Vec<Use>>) {
        let c = [[0.0, 0.0], [1.0, 0.0], [1.0, 1.0], [0.0, 1.0]];
        let [f0, f1, g0, g1] = [f.at(&self.roll, 0.0), f.at(&self.roll, 1.0), g.at(&self.roll, 0.0), g.at(&self.roll, 1.0)];
        let ring = [
            self.edge(f.clone(), false, straight(c[0], c[1])),
            self.line(f1, g1, straight(c[1], c[2])),
            self.edge(g.clone(), true, straight(c[3], c[2])),
            self.line(g0, f0, straight(c[3], c[0])),
        ];
        let mut rings = vec![ring.into_iter().flatten().collect()];
        rings.extend(holes);
        self.face(Surface::Ruled(f, g), rings);
    }
    /// edges that don't belong to exactly two faces. 0 means closed
    pub fn open_edges(&self) -> usize {
        self.edges.iter().filter(|e| e.used != 2).count()
    }
}

/// a corner of a cell, and what lies behind the side that starts there
type Corner = (P2, i32);
const TOP: i32 = -1;
const LOW: i32 = -2;

fn cut(l: &[Corner], n: P2, c: f64, label: i32) -> Vec<Corner> {
    let mut out = Vec::with_capacity(l.len() + 1);
    for (i, &(a, la)) in l.iter().enumerate() {
        let b = l[(i + 1) % l.len()].0;
        let (da, db) = (n[0] * a[0] + n[1] * a[1] - c, n[0] * b[0] + n[1] * b[1] - c);
        if da < 0.0 || (da == 0.0 && db <= 0.0) {
            out.push((a, la));
        } else if da == 0.0 {
            out.push((a, label));
        }
        if da < 0.0 && db > 0.0 {
            out.push((mix2(a, b, da / (da - db)), label));
        } else if da > 0.0 && db < 0.0 {
            out.push((mix2(a, b, da / (da - db)), la));
        }
    }
    out
}
/// The cell of each site on the strip, and the same pulled back by half a bar, and by more at the two ends.
/// Behind a side lies the site number label / 3, a full turn back if label % 3 is 1, or ahead if it is 2
fn cells(s: &[P2], long: f64, bar: impl Fn(usize) -> f64) -> Vec<[Vec<Corner>; 2]> {
    let all: Vec<P2> = s.iter().flat_map(|p| [[p[0], p[1]], [p[0] - TAU, p[1]], [p[0] + TAU, p[1]]]).collect();
    let mut near: Vec<(f64, u32)> = vec![];
    s.iter().enumerate().map(|(i, p)| {
        near.clear();
        near.extend(all.iter().enumerate().filter(|(j, _)| *j != i * 3).map(|(j, q)| ((q[0] - p[0]).powi(2) + (q[1] - p[1]).powi(2), j as u32)));
        let few = 24.min(near.len());
        if near.len() > few {
            near.select_nth_unstable_by(few - 1, |a, b| a.0.total_cmp(&b.0));
        }
        near[..few].sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
        let start = |r: f64| vec![([p[0] - 4.0, r], LOW), ([p[0] + 4.0, r], -3), ([p[0] + 4.0, long - r], TOP), ([p[0] - 4.0, long - r], -3)];
        let g = bar(i);
        let (mut a, mut b) = (start(0.0), start(g * 1.2));
        for k in 0..near.len() {
            if k == few {
                near[few..].sort_unstable_by(|a, b| a.0.total_cmp(&b.0));
            }
            let (d, j) = (near[k].0.sqrt(), near[k].1);
            if d < 1e-9 {
                continue;
            }
            if d / 2.0 > a.iter().map(|q| (q.0[0] - p[0]).hypot(q.0[1] - p[1])).fold(0.0, f64::max) {
                break;
            }
            let q = all[j as usize];
            let n = [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
            let c = n[0] * p[0] + n[1] * p[1] + d / 2.0;
            a = cut(&a, n, c, j as i32);
            b = cut(&b, n, c - g / 2.0, j as i32);
        }
        [a, b]
    }).collect()
}
/// Corners that are almost at the same place become one. Cells that meet there see this in the same way, so they still
/// fit. Openings belong to one cell, so each is cleaned for itself
fn join(all: &mut [[Vec<Corner>; 2]], roll: &Roll) {
    const CLOSE: f64 = 0.01;
    const SIZE: f64 = 1e-3;
    let full = (TAU / SIZE).round() as i64;
    let apart = |p: P2, q: P2| (p[0] - q[0]).hypot(p[1] - q[1]);
    let mut grid: HashMap<[i64; 2], Vec<P2>> = HashMap::new();
    // corners at the two ends come first, because the ends have to stay level
    for ends in [true, false] {
        for (p, _) in all.iter_mut().flat_map(|[a, _]| a).filter(|(p, _)| (p[1].min(roll.long - p[1]) < 1e-12) == ends) {
            let q = [p[0].rem_euclid(TAU), p[1]];
            let k = q.map(|v| (v / SIZE).round() as i64);
            let near = (0..9).flat_map(|n| [0, full, -full].map(|t| [k[0] + n % 3 - 1 + t, k[1] + n / 3 - 1]));
            let most = (CLOSE / roll.at(q[1])[1]).min(SIZE);
            let known = near.filter_map(|k| grid.get(&k)).flatten().find(|o| {
                let x = (o[0] - q[0]).abs();
                x.min(TAU - x).hypot(o[1] - q[1]) < most
            });
            match known {
                Some(o) => *p = [o[0] + ((p[0] - o[0]) / TAU).round() * TAU, o[1]],
                None => grid.entry(k).or_default().push(q),
            }
        }
    }
    for [a, b] in all.iter_mut() {
        for (l, most) in [(a, 1e-9), (b, 0.0)] {
            let most = if most > 0.0 || l.is_empty() { most } else { CLOSE / roll.at(l[0].0[1])[1] };
            // a side that vanishes takes its label with it
            let mut i = 0;
            while i < l.len() && l.len() > 2 {
                if apart(l[i].0, l[(i + 1) % l.len()].0) <= most {
                    l.remove(i);
                } else {
                    i += 1;
                }
            }
            // and there and back again is no side at all
            let mut i = 0;
            while i < l.len() && l.len() > 2 {
                let n = l.len();
                if apart(l[i].0, l[(i + 2) % n].0) <= 1e-9 {
                    let (x, y) = (i, (i + 1) % n);
                    l.remove(x.max(y));
                    l.remove(x.min(y));
                    i = 0;
                } else {
                    i += 1;
                }
            }
        }
    }
}
fn area(l: &[Corner]) -> f64 {
    (0..l.len()).map(|i| (l[i].0, l[(i + 1) % l.len()].0)).map(|(a, b)| a[0] * b[1] - a[1] * b[0]).sum::<f64>() / 2.0
}

/// an opening: its curves, and its straight parts with what lies behind them
#[derive(Default)]
struct Opening {
    curves: Vec<(Bend2, Option<i32>)>,
}
impl Opening {
    /// every corner becomes a curve that takes the part k of both its sides
    fn new(l: &[Corner], k: f64) -> Opening {
        let mut curves = vec![];
        for i in 0..l.len() {
            let (a, (b, lb), c) = (l[(i + l.len() - 1) % l.len()].0, l[i], l[(i + 1) % l.len()].0);
            if k > 0.0 {
                curves.push(([mix2(b, a, k), b, mix2(b, c, k)], None));
            }
            if k < 0.5 {
                curves.push((straight(mix2(b, c, k), mix2(c, b, k)), Some(lb)));
            }
        }
        Opening { curves }
    }
}

pub fn solid(e: &Exact) -> Result<Solid, String> {
    let roll = Roll::new(e);
    let twin = e.gap > 0.0;
    let depth = if twin { 2.0 * e.wall + e.gap } else { e.wall };
    let least = (0..=200).map(|i| e.h * i as f64 / 200.0).filter(|&z| z >= roll.base).map(|z| roll.rad(z) - depth * roll.slope(z).hypot(1.0)).fold(f64::MAX, f64::min);
    if least.is_nan() || least < 1.0 {
        return Err("The wall is too thick for this object".into());
    }
    if e.sites.len() < 3 {
        return Err("An object needs at least 3 cells".into());
    }
    let sites: Vec<P2> = e.sites.iter().map(|p| [p[0] * TAU, p[1] * roll.long]).collect();
    let rad: Vec<f64> = sites.iter().map(|p| roll.at(p[1])[1]).collect();
    let mut all = cells(&sites, roll.long, |i| e.bar / rad[i]);
    // windows need a straight piece of bar, so the double net keeps some
    let k = (e.round.clamp(0.0, 1.0) * 0.5).min(if twin { 0.2 } else { 0.5 });
    let k = if k > 0.49 { 0.5 } else if k < 0.01 { 0.0 } else { k };
    join(&mut all, &roll);
    let holes: Vec<Opening> = all.iter().zip(&rad).map(|([a, b], r)| if a.len() > 2 && b.len() > 2 && area(b) * r * r > 1.0 { Opening::new(b, k) } else { Opening::default() }).collect();

    let mut s = Solid { name: e.name.clone(), roll, points: vec![], edges: vec![], faces: vec![], openings: 0, windows: 0, near: HashMap::new(), between: HashMap::new() };
    let (mut top, mut low) = (vec![], vec![]);
    for ([a, _], hole) in all.iter().zip(&holes) {
        if a.len() < 3 {
            continue;
        }
        let mut sides: Vec<Bend2> = vec![];
        for (i, &(p, label)) in a.iter().enumerate() {
            let q = a[(i + 1) % a.len()].0;
            // a side that goes far around the object gets corners on the way, so that it never ends where it began
            let n = ((q[0] - p[0]).abs() / 1.5).ceil().max(1.0);
            for t in 0..n as usize {
                let b = straight(mix2(p, q, t as f64 / n), mix2(p, q, (t + 1) as f64 / n));
                sides.push(b);
                match label {
                    TOP => top.push(b),
                    LOW => low.push(b),
                    _ => {}
                }
            }
        }
        let inner: Vec<Bend2> = hole.curves.iter().map(|c| c.0).collect();
        for (d, back) in [(0.0, false), (depth, true)] {
            let mut rings = vec![s.ring(&sides, d, back)];
            if !inner.is_empty() {
                rings.push(s.ring(&inner, d, !back));
            }
            s.face(Surface::Turned(d), rings);
        }
        s.openings += !inner.is_empty() as usize;
    }

    // the sides of the openings, with windows from one opening to the next
    let mut cuts: Vec<Vec<Vec<Use>>> = holes.iter().map(|h| h.curves.iter().map(|_| Vec::new()).collect()).collect();
    if twin {
        windows(&mut s, e, &holes, &mut cuts);
    }
    for (h, c) in holes.iter().zip(cuts) {
        for ((b, _), ring) in h.curves.iter().zip(c) {
            let holes = if ring.is_empty() { vec![] } else { vec![ring] };
            s.ruled(Path::Strip(*b, 0.0), Path::Strip(*b, depth), holes);
        }
    }

    // the ends
    let order = |l: &mut Vec<Bend2>, up: bool| l.sort_by(|a, b| {
        let at = |b: &Bend2| (b[1][0]).rem_euclid(TAU);
        if up { at(a).total_cmp(&at(b)) } else { at(b).total_cmp(&at(a)) }
    });
    order(&mut top, false); // at the top, the sides of the cells run backwards around the object
    order(&mut low, true);
    let rings = vec![s.ring(&top, 0.0, true), s.ring(&top, depth, false)];
    s.face(Surface::Level(e.h), rings);
    if e.open {
        let rings = vec![s.ring(&low, 0.0, true), s.ring(&low, depth, false)];
        s.face(Surface::Level(0.0), rings);
    } else {
        let base = s.roll.base;
        let rings = vec![s.ring(&low, depth, false)];
        s.face(Surface::Level(base), rings);
        let down = |b: &Bend2| b.map(|p| [p[0], -base]);
        for b in &low {
            let d = down(b);
            let [p, q, p0, q0] = [s.roll.put(b[0], 0.0), s.roll.put(b[2], 0.0), s.roll.foot(d[0]), s.roll.foot(d[2])];
            let ring = [s.edge(Path::Foot(d), false, d), s.line(q0, q, straight(d[2], b[2])), s.edge(Path::Strip(*b, 0.0), true, *b), s.line(p, p0, straight(b[0], d[0]))];
            s.face(Surface::Foot, vec![ring.into_iter().flatten().collect()]);
        }
        let mut ring: Vec<Use> = low.iter().filter_map(|b| { let d = down(b); s.edge(Path::Foot(d), true, d) }).collect();
        ring.reverse();
        s.face(Surface::Level(0.0), vec![ring]);
    }
    match s.open_edges() {
        0 => Ok(s),
        n => Err(format!("{n} edges of this shape don't close")),
    }
}

/// Opens every bar between the two nets, where two openings face each other on a straight piece
fn windows(s: &mut Solid, e: &Exact, holes: &[Opening], cuts: &mut [Vec<Vec<Use>>]) {
    let depth = 2.0 * e.wall + e.gap;
    for i in 0..holes.len() {
        for (m, &(l, label)) in holes[i].curves.iter().enumerate() {
            let Some(label) = label.filter(|&l| l >= 0) else { continue };
            let (j, turn) = ((label / 3) as usize, [0.0, -TAU, TAU][label as usize % 3]);
            if j <= i {
                continue;
            }
            // the same bar from the other side
            let back = (i * 3) as i32 + [0, 2, 1][label as usize % 3];
            let Some(n) = holes[j].curves.iter().position(|c| c.1 == Some(back)) else { continue };
            let (a, b, o) = (l[0], l[2], holes[j].curves[n].0);
            let (c, d) = ([o[0][0] + turn, o[0][1]], [o[2][0] + turn, o[2][1]]);
            let long = (b[0] - a[0]).hypot(b[1] - a[1]);
            let x = [(b[0] - a[0]) / long, (b[1] - a[1]) / long];
            let along = |p: P2| (p[0] - a[0]) * x[0] + (p[1] - a[1]) * x[1];
            let r = s.roll.at((a[1] + b[1]) / 2.0)[1];
            let pad = e.bar * 0.15 / r;
            let (lo, hi) = (along(d).max(0.0) + pad, along(c).min(long) - pad);
            if (hi - lo) * r < 1.0 {
                continue;
            }
            // the window, turning left when seen along the bar and into the depth
            let (q, h) = (((hi - lo) * 0.3).min(1.2 / r), (e.gap * 0.45).min(1.2));
            let (d0, d1) = (e.wall, e.wall + e.gap);
            let corner = [[lo, d0], [hi, d0], [hi, d1], [lo, d1]];
            let step = [[q, 0.0], [0.0, h], [-q, 0.0], [0.0, -h]];
            let to = |p: P2, v: P2, f: f64| [p[0] + v[0] * f, p[1] + v[1] * f];
            let mut path = vec![];
            for k in 0..4 {
                path.push([to(corner[k], step[(k + 3) % 4], -1.0), corner[k], to(corner[k], step[k], 1.0)]);
                path.push(straight(to(corner[k], step[k], 1.0), to(corner[(k + 1) % 4], step[k], -1.0)));
            }
            // the same path on the two sides of the bar. Along is counted in parts of each straight piece
            let back = along(c) - along(d);
            let mine = |b: &Bend2| b.map(|p| [p[0] / long, p[1]]);
            let other = |b: &Bend2| b.map(|p| [(along(c) - p[0]) / back, p[1]]);
            let flat = |b: Bend2| b.map(|p| [p[0], p[1] / depth]);
            for p in &path {
                let (f, g) = (Path::Side(a, b, mine(p)), Path::Side(o[0], o[2], other(p)));
                cuts[i][m].extend(s.edge(f.clone(), true, flat(mine(p))));
                cuts[j][n].extend(s.edge(g.clone(), false, flat(other(p))));
                s.ruled(f, g, vec![]);
            }
            cuts[i][m].reverse();
            s.windows += 1;
        }
    }
}

// From here on: triangles

/// the largest error found in a mesh, in mm, and how many different points it has
pub struct Found {
    pub error: f64,
    pub points: usize,
}
impl Surface {
    fn at(&self, r: &Roll, [u, w]: P2) -> P3 {
        match self {
            Surface::Turned(d) => r.put([u, w], *d),
            Surface::Foot => r.foot([u, w]),
            Surface::Ruled(f, g) => mix(f.at(r, u), g.at(r, u), w),
            Surface::Level(z) => [u, w, *z],
        }
    }
    /// the direction it faces, when u goes right and w goes up
    fn faces(&self, r: &Roll, [u, w]: P2) -> P3 {
        let e = 1e-4;
        match self {
            Surface::Level(_) => [0.0, 0.0, 1.0],
            Surface::Foot => [u.cos(), u.sin(), 0.0],
            Surface::Turned(d) => {
                let (a, b) = (r.side(w - e, *d), r.side(w + e, *d));
                unit([u.cos() * (b[0] - a[0]), u.sin() * (b[0] - a[0]), a[1] - b[1]])
            }
            _ => {
                let d = |a: P2, b: P2| add(self.at(r, a), self.at(r, b), -1.0);
                let (a, b) = (d([u + e, w], [u - e, w]), d([u, w + e], [u, w - e]));
                unit([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]])
            }
        }
    }
    /// how long a step of u is against one of w, for well-formed triangles
    fn shape(&self, r: &Roll) -> f64 {
        match self {
            Surface::Ruled(f, g) => far(f.at(r, 0.0), f.at(r, 1.0)) / far(f.at(r, 0.0), g.at(r, 0.0)).max(1e-9),
            Surface::Foot => r.rad(r.base),
            _ => 1.0,
        }
    }
}
impl Solid {
    /// Triangles that are nowhere further off than `err` mm
    pub fn mesh(&self, err: f64) -> (Mesh, Found) {
        let err = err.max(1e-4);
        // the middle of a triangle can be off by 4/3 of its sides, so the sides get less
        let most = err * 0.72;
        let mut points = self.points.clone();
        let mut worst: f64 = 0.0;
        // each edge is cut once, for both of its faces
        let cuts: Vec<Vec<(f64, u32)>> = self.edges.iter().map(|e| {
            let mut l = vec![(0.0, e.a)];
            let mut todo = vec![(1.0, e.b, 0)];
            while let Some(&(t1, b, deep)) = todo.last() {
                let (t0, a) = l[l.len() - 1];
                let (p, q) = (points[a as usize], points[b as usize]);
                let off = if matches!(e.path, Path::Line(..)) { 0.0 } else { [0.25, 0.5, 0.75].iter().map(|f| beside(e.path.at(&self.roll, t0 + (t1 - t0) * f), p, q)).fold(0.0, f64::max) };
                if off > most && deep < 12 {
                    points.push(e.path.at(&self.roll, (t0 + t1) / 2.0));
                    todo.last_mut().unwrap().2 += 1;
                    todo.push(((t0 + t1) / 2.0, points.len() as u32 - 1, deep + 1));
                } else {
                    worst = worst.max(off);
                    l.push((t1, b));
                    todo.pop();
                }
            }
            l
        }).collect();
        let mut m = Mesh::default();
        for f in &self.faces {
            self.fill(f, &cuts, most, &mut points, &mut m, &mut worst);
        }
        (m, Found { error: worst, points: points.len() })
    }
    /// The corners of a face: where they lie on the surface, and which points they are
    fn outline(&self, f: &Face, cuts: &[Vec<(f64, u32)>], points: &[P3]) -> Vec<Vec<(P2, u32)>> {
        f.rings.iter().map(|r| r.iter().flat_map(|u| {
            let c = &cuts[u.edge];
            let n = c.len();
            (0..n - 1).map(move |k| {
                let (t, i) = if u.ahead { c[k] } else { c[n - 1 - k] };
                let p = points[i as usize];
                (if let Surface::Level(_) = f.on { [p[0], p[1]] } else { on(&u.flat, if u.ahead { t } else { 1.0 - t }) }, i)
            })
        }).collect()).collect()
    }
    /// whether the surface itself faces the same way as the face on it
    pub fn same(&self, f: &Face) -> bool {
        let cuts: Vec<(f64, u32)> = (0..3).map(|k| (k as f64 / 2.0, 0)).collect();
        let l: Vec<P2> = f.rings[0].iter().flat_map(|u| cuts[..2].iter().map(move |&(t, _)| {
            if let Surface::Level(_) = f.on {
                let p = self.edges[u.edge].path.at(&self.roll, if u.ahead { t } else { 1.0 - t });
                [p[0], p[1]]
            } else {
                on(&u.flat, t)
            }
        })).collect();
        (0..l.len()).map(|i| (l[i], l[(i + 1) % l.len()])).map(|(a, b)| a[0] * b[1] - a[1] * b[0]).sum::<f64>() > 0.0
    }
    fn fill(&self, f: &Face, cuts: &[Vec<(f64, u32)>], most: f64, points: &mut Vec<P3>, m: &mut Mesh, worst: &mut f64) {
        let rings = self.outline(f, cuts, points);
        let same = self.same(f);
        let wide = f.on.shape(&self.roll) * if same { 1.0 } else { -1.0 };
        // places on a flat sheet where the face turns left
        let mut at: Vec<P2> = rings.iter().flatten().map(|(p, _)| [p[0] * wide, p[1]]).collect();
        let mut id: Vec<u32> = rings.iter().flatten().map(|(_, i)| *i).collect();
        let sheet: Vec<Vec<P2>> = rings.iter().map(|r| r.iter().map(|(p, _)| [p[0] * wide, p[1]]).collect()).collect();
        let mut tri = earcut(&sheet.iter().map(|r| &r[..]).collect::<Vec<_>>());
        let mut edge = PairSet::default();
        let mut first = 0;
        for r in &rings {
            let n = r.len() as u32;
            edge.extend((0..n).map(|k| (first + k, first + (k + 1) % n)).map(|(a, b)| key(a, b)));
            first += n;
        }
        let place = |p: P2| self.roll_at(f, [p[0] / wide, p[1]]);
        // how far a flat triangle is from the surface. A shift along the surface is no error
        let off = |p: P2, q: P3| {
            let d = add(place(p), q, -1.0);
            let all = far(d, [0.0; 3]);
            if all <= most {
                return all;
            }
            let n = self.faces_at(f, [p[0] / wide, p[1]]);
            (d[0] * n[0] + d[1] * n[1] + d[2] * n[2]).abs()
        };
        flip(&mut tri, &at, &edge);
        if !matches!(f.on, Surface::Level(_)) {
            for round in 0..20 {
                let mut mid: Pairs<Option<u32>> = Pairs::default();
                let mut some = false;
                let mut next = Vec::with_capacity(tri.len() * 2);
                for t in &tri {
                    let p = t.map(|k| points[id[k as usize] as usize]);
                    for k in 0..3 {
                        let (a, b) = (t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]));
                        if edge.contains(&key(a, b)) || mid.contains_key(&key(a, b)) {
                            continue;
                        }
                        let (x, y, p, q) = (at[a as usize], at[b as usize], points[id[a as usize] as usize], points[id[b as usize] as usize]);
                        let miss = [0.25, 0.5, 0.75].iter().map(|s| off(mix2(x, y, *s), mix(p, q, *s))).fold(0.0, f64::max);
                        let new = if miss > most && round < 19 {
                            at.push(mix2(x, y, 0.5));
                            points.push(place(mix2(x, y, 0.5)));
                            id.push(points.len() as u32 - 1);
                            some = true;
                            Some(at.len() as u32 - 1)
                        } else {
                            *worst = worst.max(miss);
                            None
                        };
                        mid.insert(key(a, b), new);
                    }
                    let cut = [0, 1, 2].map(|k| mid.get(&key(t[k], t[(k + 1) % 3])).copied().flatten());
                    let n = cut.iter().flatten().count();
                    if n == 0 {
                        let c = [0, 1].map(|k| t.iter().map(|&i| at[i as usize][k]).sum::<f64>() / 3.0);
                        let miss = off(c, [0, 1, 2].map(|k| (p[0][k] + p[1][k] + p[2][k]) / 3.0));
                        if miss > most / 0.72 && round < 19 {
                            at.push(c);
                            points.push(place(c));
                            id.push(points.len() as u32 - 1);
                            let c = at.len() as u32 - 1;
                            next.extend([[t[0], t[1], c], [t[1], t[2], c], [t[2], t[0], c]]);
                            some = true;
                        } else {
                            *worst = worst.max(miss);
                            next.push(*t);
                        }
                    } else if let [Some(x), Some(y), Some(z)] = cut {
                        next.extend([[t[0], x, z], [t[1], y, x], [t[2], z, y], [x, y, z]]);
                    } else {
                        let s = (0..3).find(|&s| cut[s].is_some() && (n == 1 || cut[(s + 1) % 3].is_some())).unwrap();
                        let (a, b, c, p) = (t[s], t[(s + 1) % 3], t[(s + 2) % 3], cut[s].unwrap());
                        match cut[(s + 1) % 3] {
                            None => next.extend([[a, p, c], [p, b, c]]),
                            Some(q) => next.extend([[p, b, q], [a, p, q], [a, q, c]]),
                        }
                    }
                }
                tri = next;
                if !some {
                    break;
                }
                // turning sides for ever would undo what the cutting has reached
                if round < 4 {
                    flip(&mut tri, &at, &edge);
                }
            }
        }
        let turn = if same { 1.0 } else { -1.0 };
        let first = m.points(FRAME, at.iter().zip(&id).map(|(p, i)| (points[*i as usize], self.faces_at(f, [p[0] / wide, p[1]]).map(|v| v * turn))));
        m.idx.extend(tri.iter().flatten().map(|i| i + first));
    }
    fn roll_at(&self, f: &Face, p: P2) -> P3 {
        f.on.at(&self.roll, p)
    }
    fn faces_at(&self, f: &Face, p: P2) -> P3 {
        f.on.faces(&self.roll, p)
    }
}

/// Turns the side between two triangles where that makes them less thin. Sides in `keep` stay
fn flip(tri: &mut [[u32; 3]], at: &[P2], keep: &PairSet) {
    let mut of: Pairs<[usize; 2]> = Pairs::default();
    for (i, t) in tri.iter().enumerate() {
        for k in 0..3 {
            of.entry(key(t[k], t[(k + 1) % 3])).and_modify(|e| e[1] = i).or_insert([i, usize::MAX]);
        }
    }
    let mut todo: Vec<u64> = tri.iter().flat_map(|t| [key(t[0], t[1]), key(t[1], t[2]), key(t[2], t[0])]).collect();
    let mut left = todo.len() * 20;
    while let Some(e) = todo.pop() {
        left -= 1;
        if left == 0 {
            break;
        }
        let Some(&[i, j]) = of.get(&e) else { continue };
        if j == usize::MAX || keep.contains(&e) {
            continue;
        }
        // a, b, c is one triangle and b, a, d the other
        let Some(k) = (0..3).find(|&k| key(tri[i][k], tri[i][(k + 1) % 3]) == e) else { continue };
        let (a, b, c) = (tri[i][k], tri[i][(k + 1) % 3], tri[i][(k + 2) % 3]);
        let Some(&d) = tri[j].iter().find(|&&v| v != a && v != b) else { continue };
        let p = [a, b, c, d].map(|v| at[v as usize]);
        let side = |o: P2, x: P2, y: P2| (x[0] - o[0]) * (y[1] - o[1]) - (x[1] - o[1]) * (y[0] - o[0]);
        let dot = |o: P2, x: P2, y: P2| (x[0] - o[0]) * (y[0] - o[0]) + (x[1] - o[1]) * (y[1] - o[1]);
        let (n1, n2) = (side(p[0], p[3], p[2]), side(p[1], p[2], p[3]));
        let size = (p[2][0] - p[3][0]).hypot(p[2][1] - p[3][1]) * (p[0][0] - p[1][0]).hypot(p[0][1] - p[1][1]);
        // the two angles across the side together more than half a turn
        let thin = side(p[2], p[0], p[1]) * dot(p[3], p[1], p[0]) + dot(p[2], p[0], p[1]) * side(p[3], p[1], p[0]);
        if n1 <= size * 1e-9 || n2 <= size * 1e-9 || thin >= -size * size * 1e-9 || of.contains_key(&key(c, d)) {
            continue;
        }
        tri[i] = [a, d, c];
        tri[j] = [b, c, d];
        of.remove(&e);
        of.insert(key(c, d), [i, j]);
        for (x, from, to) in [(key(a, d), j, i), (key(b, c), i, j)] {
            if let Some(l) = of.get_mut(&x) {
                for v in l {
                    if *v == from {
                        *v = to;
                    }
                }
            }
        }
        todo.extend([key(a, d), key(d, b), key(b, c), key(c, a)]);
    }
}
