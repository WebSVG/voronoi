//! Exact nets around a turned object, such as a vase or a lamp shade: one net, or two with a gap between them.
//!
//! A solid is a closed skin of faces. Each face lies on a surface with a formula and ends at edges that are
//! formulas too. Neighbours share their edges and corners, so nothing has to be cut or joined. The same solid gives
//! triangles for the screen, with the largest error somebody asks for, and a STEP file, see `step.rs`.
//!
//! Everything is drawn on a strip: x is the angle around the object, v goes up along its side, so that angles stay as
//! they are in the flat drawing. The third number of a place on the strip is the depth below the outside, in mm.

use crate::{earcut::earcut, flat::Net, height::{middle, unit, Quick, FRAME}, roll::{profile, Form}, Mesh};
use std::{collections::{HashMap, HashSet}, f64::consts::{FRAC_PI_2, TAU}, hash::BuildHasherDefault};

pub type P2 = [f64; 2];
type P3 = [f64; 3];
/// a curve of second order through its first and last point
pub type Bend2 = [P2; 3];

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
    /// the numbers of the side line, see `roll::profile`
    pub form: Form,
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
    /// what is in the cells: 0 nothing, 1 pebbles, 2 a wall behind raised bars, 3 hollows. Only 0 can be a double net
    pub face: u32,
    /// how far the pebbles or the bars stand out, or how deep the hollows are
    pub amount: f64,
    pub name: String,
}
pub(crate) fn add(a: P3, b: P3, f: f64) -> P3 {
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
pub(crate) fn mix2(a: P2, b: P2, t: f64) -> P2 {
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
}
pub(crate) fn far(a: P3, b: P3) -> f64 {
    (a[0] - b[0]).hypot(a[1] - b[1]).hypot(a[2] - b[2])
}
pub(crate) fn on(b: &Bend2, t: f64) -> P2 {
    let (u, w) = ((1.0 - t) * (1.0 - t), 2.0 * t * (1.0 - t));
    [0, 1].map(|k| b[0][k] * u + b[1][k] * w + b[2][k] * t * t)
}
pub(crate) fn straight(a: P2, b: P2) -> Bend2 {
    [a, mix2(a, b, 0.5), b]
}

/// The strip rolled around the object
pub struct Roll {
    kind: u32,
    half: f64,
    tall: f64,
    form: Form,
    base: f64,
    pub long: f64,
    /// heights at equal steps of the strip, and how much they grow with one step
    z: Vec<P2>,
    /// for a flat piece there is no strip, but these heights
    pub nets: Vec<Net>,
}
impl Roll {
    /// not rolled at all
    pub(crate) fn flat(nets: Vec<Net>) -> Roll {
        Roll { kind: 0, half: 1.0, tall: 1.0, form: [1.0, 1.0, 0.0, 0.0, 0.0, 0.0], base: 0.0, long: 1.0, z: vec![[0.0, 1.0], [1.0, 1.0]], nets }
    }
    pub(crate) fn new(e: &Exact) -> Roll {
        // the floor is as thick as the wall
        let base = if e.open { 0.0 } else { e.wall.max(1.2) };
        let mut r = Roll { kind: e.kind, half: e.w / 2.0, tall: e.h, form: e.form, base, long: 0.0, z: vec![], nets: vec![] };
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
    pub(crate) fn rad(&self, z: f64) -> f64 {
        self.half * profile(self.kind, z / self.tall, self.form)
    }
    fn slope(&self, z: f64) -> f64 {
        let e = self.tall * 1e-4;
        let (a, b) = ((z - e).max(0.0), (z + e).min(self.tall));
        (self.rad(b) - self.rad(a)) / (b - a)
    }
    /// height and radius at the place v of the strip. Below 0 is the foot, where v counts in mm
    pub(crate) fn at(&self, v: f64) -> P2 {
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
    pub(crate) fn side(&self, v: f64, depth: f64) -> P2 {
        let [z, r] = self.at(v);
        [z, if depth == 0.0 { r } else { r - depth * self.slope(z).hypot(1.0) }]
    }
    /// A place on the strip, as a place in space. The height stays at any depth, so that both ends are flat
    fn put(&self, [x, v]: P2, depth: f64) -> P3 {
        let [z, r] = self.side(v, depth);
        [r * x.cos(), r * x.sin(), z]
    }
    fn foot(&self, [x, v]: P2, depth: f64) -> P3 {
        let r = self.side(0.0, depth)[1];
        [r * x.cos(), r * x.sin(), self.base + v]
    }
}

/// A curve on the strip, or on the drawing of a flat piece
#[derive(Clone, Copy)]
pub enum Plan {
    Bend(Bend2),
    /// part of a circle: middle, radius, where it starts, how far it turns to the left
    Arc(P2, f64, f64, f64),
}
impl Plan {
    pub fn at(&self, t: f64) -> P2 {
        match self {
            Plan::Bend(b) => on(b, t),
            Plan::Arc(c, r, a, turn) => [c[0] + r * (a + turn * t).cos(), c[1] + r * (a + turn * t).sin()],
        }
    }
}
/// Heights above a drawing: z + x * dx + y * dy, and on top of it the heights of a net, by its number from 1 on
#[derive(Clone, Copy, PartialEq, Debug)]
pub struct Lift {
    pub z: f64,
    pub dx: f64,
    pub dy: f64,
    pub net: usize,
}
impl Lift {
    pub fn level(z: f64) -> Lift {
        Lift { z, dx: 0.0, dy: 0.0, net: 0 }
    }
    pub fn is_level(&self) -> bool {
        self.net == 0 && self.is_straight()
    }
    /// not slanted by itself
    pub fn is_straight(&self) -> bool {
        self.dx == 0.0 && self.dy == 0.0
    }
    pub fn at(&self, r: &Roll, p: P2) -> f64 {
        self.z + self.dx * p[0] + self.dy * p[1] + if self.net > 0 { r.nets[self.net - 1].at(p) } else { 0.0 }
    }
}
/// what a place on a strip or a drawing stands for
#[derive(Clone, Copy)]
pub enum Ground {
    /// the side of an object, at a depth
    Strip(f64),
    High(Lift),
    Slab(Slab),
}
/// A flat side in the unrolled wall of an object: a place and two directions, each as angle, place up the strip, and depth
#[derive(Clone, Copy)]
pub struct Slab {
    pub o: P3,
    pub x: P3,
    pub y: P3,
}
impl Ground {
    /// the place in space, moved out by `more`
    fn put(&self, r: &Roll, p: P2, more: f64) -> P3 {
        match self {
            Ground::Strip(d) => r.put(p, d - more),
            Ground::High(l) => [p[0], p[1], l.at(r, p) + more],
            Ground::Slab(s) => {
                let q = add(add(s.o, s.x, p[0]), s.y, p[1]);
                r.put([q[0], q[1]], q[2] - more)
            }
        }
    }
}
/// A smooth hill, or a hollow if `high` is below 0. From each place of its edge a quarter of an ellipse goes to the top
#[derive(Clone, Copy)]
pub struct Hill {
    pub top: P2,
    pub high: f64,
    pub on: Ground,
}
impl Hill {
    pub(crate) fn at(&self, r: &Roll, edge: P2, t: f64) -> P3 {
        let (s, c) = (t * FRAC_PI_2).sin_cos();
        self.on.put(r, mix2(self.top, edge, c), self.high * s)
    }
}
/// a curve in space
#[derive(Clone)]
pub enum Path {
    Line(P3, P3),
    On(Plan, Ground),
    /// on the side of an opening: along the strip between two places, and into the depth
    Side(P2, P2, Bend2),
    /// around the foot, at a depth
    Foot(Bend2, f64),
    /// from a place at the edge of a hill to its top
    Ray(P2, Hill),
    Round(Round),
}
/// Part of a circle anywhere: around c, from c + from * r over c + next * r
#[derive(Clone, Copy)]
pub struct Round {
    pub c: P3,
    pub from: P3,
    pub next: P3,
    pub r: f64,
    /// how far it turns, above 0
    pub turn: f64,
}
impl Round {
    pub fn at(&self, t: f64) -> P3 {
        let (s, c) = (self.turn * t).sin_cos();
        add(add(self.c, self.from, self.r * c), self.next, self.r * s)
    }
}
/// a curve at a depth of the strip
pub(crate) fn strip(b: Bend2, depth: f64) -> Path {
    Path::On(Plan::Bend(b), Ground::Strip(depth))
}
impl Path {
    pub fn at(&self, r: &Roll, t: f64) -> P3 {
        match self {
            Path::Line(a, b) => mix(*a, *b, t),
            Path::On(p, g) => g.put(r, p.at(t), 0.0),
            Path::Side(a, b, q) => {
                let [s, d] = on(q, t);
                r.put(mix2(*a, *b, s), d)
            }
            Path::Foot(b, d) => r.foot(on(b, t), *d),
            Path::Ray(p, h) => h.at(r, *p, t),
            Path::Round(c) => c.at(t),
        }
    }
    /// how fast it goes at t
    pub fn speed(&self, r: &Roll, t: f64) -> P3 {
        let e = 1e-4;
        add(self.at(r, t + e), self.at(r, t - e), -1.0).map(|v| v / 2.0 / e)
    }
    /// the middle of the level circle that it is a part of
    pub fn circle(&self) -> Option<P2> {
        match self {
            Path::On(Plan::Bend(b), Ground::Strip(_)) | Path::Foot(b, _) if b[0][1] == b[2][1] && b[0][1] == b[1][1] => Some([0.0; 2]),
            Path::On(Plan::Arc(c, ..), Ground::High(l)) if l.is_level() => Some(*c),
            _ => None,
        }
    }
}
/// how far a smooth cubic piece of a curve from t0 to t1 is off
fn off(at: &dyn Fn(f64) -> P3, t0: f64, t1: f64) -> f64 {
    let speed = |t: f64| add(at(t + 1e-4), at(t - 1e-4), -1.0).map(|v| v / 2e-4);
    let (d, [a, b], [u, w]) = (t1 - t0, [t0, t1].map(at), [t0, t1].map(speed));
    [0.25, 0.5, 0.75].iter().map(|&t: &f64| {
        let (t2, t3) = (t * t, t * t * t);
        let c = [0, 1, 2].map(|e| a[e] * (2.0 * t3 - 3.0 * t2 + 1.0) + u[e] * d * (t3 - 2.0 * t2 + t) + b[e] * (3.0 * t2 - 2.0 * t3) + w[e] * d * (t3 - t2));
        far(c, at(t0 + d * t))
    }).fold(0.0, f64::max)
}
/// where to cut these curves, all at the same places, so that smooth cubic pieces stay within `most` mm
pub fn steps(l: &[&dyn Fn(f64) -> P3], most: f64) -> Vec<f64> {
    let mut out = vec![0.0];
    let mut todo = vec![1.0];
    while let Some(&b) = todo.last() {
        let a = out[out.len() - 1];
        if b - a > 1e-3 && l.iter().any(|p| off(p, a, b) > most) {
            todo.push((a + b) / 2.0);
        } else {
            out.push(b);
            todo.pop();
        }
    }
    out
}
pub fn pieces(l: &[&Path], r: &Roll, most: f64) -> Vec<f64> {
    let l: Vec<_> = l.iter().filter(|p| !matches!(p, Path::Line(..))).map(|p| move |t: f64| p.at(r, t)).collect();
    steps(&l.iter().map(|f| f as &dyn Fn(f64) -> P3).collect::<Vec<_>>(), most)
}
/// the side of the object at a depth, from below to above, at the angle 0
pub(crate) fn radius_path(r: &Roll, depth: f64) -> Path {
    strip(straight([0.0, 0.0], [0.0, r.long]), depth)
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
impl Use {
    /// its ends and its corner on the surface
    pub(crate) fn places(&self) -> Bend2 {
        self.flat
    }
}
pub enum Surface {
    /// the side of the object at a depth. u is the angle, w the place up the strip
    Turned(f64),
    /// the foot below the strip, at a depth
    Foot(f64),
    /// straight lines from one curve to the other
    Ruled(Path, Path),
    /// heights above the drawing. Here u and w are x and y
    High(Lift),
    /// From this part of the edge of a hill to its top. w is the share of the way up, and u the share along the edge, which
    /// shrinks to 0 at the top: a triangle
    Hill(Plan, Hill),
    /// flat, through a place, with two directions for u and w
    Plane(P3, P3, P3),
    /// Part of a ball around 0. u and w are on a flat map of it, seen from the place opposite to its middle, where the
    /// directions are x, y and out to the middle of the part
    Ball(f64, [P3; 3]),
    /// a flat side of the unrolled wall
    Slab(Slab),
}
pub(crate) fn cross(a: P3, b: P3) -> P3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
pub(crate) fn dot(a: P3, b: P3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
pub struct Face {
    pub on: Surface,
    /// The outer ring first. Seen from outside the solid it turns left, and holes turn right
    pub rings: Vec<Vec<Use>>,
    /// the cell it belongs to, or `FRAME`
    pub part: u32,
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
    /// faces between two lines are flat
    pub(crate) flat: bool,
    /// what the next faces belong to
    pub(crate) part: u32,
    near: HashMap<[i64; 3], Vec<u32>>,
    between: HashMap<(u32, u32), Vec<usize>>,
}
/// places closer than this are one place
const SAME: f64 = 1e-5;

impl Solid {
    pub(crate) fn new(name: &str, roll: Roll) -> Solid {
        Solid { name: name.into(), roll, points: vec![], edges: vec![], faces: vec![], openings: 0, windows: 0, flat: false, part: FRAME, near: HashMap::new(), between: HashMap::new() }
    }
    fn point(&mut self, p: P3) -> u32 {
        let k = p.map(|v| (v * 1e3).round() as i64);
        // only the boxes that the same place could be in
        let can = [0, 1, 2].map(|i| [-1, 0, 1].map(|d| (p[i] * 1e3 - (k[i] + d) as f64).abs() <= 0.5 + SAME * 1.001e3));
        for n in 0..27 {
            if !(can[0][n as usize % 3] && can[1][n as usize / 3 % 3] && can[2][n as usize / 9]) {
                continue;
            }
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
    pub(crate) fn edge(&mut self, path: Path, back: bool, flat: Bend2) -> Option<Use> {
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
    pub(crate) fn ring(&mut self, l: &[Bend2], depth: f64, back: bool) -> Vec<Use> {
        let mut r: Vec<Use> = l.iter().filter_map(|b| self.edge(strip(*b, depth), back, *b)).collect();
        if back {
            r.reverse();
        }
        r
    }
    pub(crate) fn face(&mut self, on: Surface, rings: Vec<Vec<Use>>) {
        if rings[0].len() > 1 {
            self.faces.push(Face { on, rings, part: self.part });
        }
    }
    /// A face of straight lines from the curve f to the curve g, with holes. It looks to the left of f when g is further in
    pub(crate) fn ruled(&mut self, f: Path, g: Path, holes: Vec<Vec<Use>>) {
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
    /// A hill on a closed edge that turns left seen from outside, one face for each part of it
    pub(crate) fn hill(&mut self, l: &[Plan], h: Hill) {
        for p in l {
            let c = [[0.0, 0.0], [1.0, 0.0], [0.0, 1.0]];
            let foot = match (p, h.on) {
                (Plan::Bend(_), Ground::High(l)) if l.net == 0 => Path::Line(h.at(&self.roll, p.at(0.0), 0.0), h.at(&self.roll, p.at(1.0), 0.0)),
                _ => Path::On(*p, h.on),
            };
            let ring = [
                self.edge(foot, false, straight(c[0], c[1])),
                self.edge(Path::Ray(p.at(1.0), h), false, straight(c[1], c[2])),
                self.edge(Path::Ray(p.at(0.0), h), true, straight(c[0], c[2])),
            ];
            self.face(Surface::Hill(*p, h), vec![ring.into_iter().flatten().collect()]);
        }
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
    thick(e, None)
}
/// the largest thickness that leaves a hole of 1 mm around the axis, in steps of 0.1
pub(crate) fn thickest(e: &Exact) -> f64 {
    let roll = Roll::new(e);
    let most = (0..=200).map(|i| e.h * i as f64 / 200.0).filter(|&z| z >= roll.base).map(|z| (roll.rad(z) - 1.0) / roll.slope(z).hypot(1.0)).fold(f64::MAX, f64::min);
    ((most - 1e-6) * 10.0).floor() / 10.0
}
/// whether any cell of the net is large enough for an opening
pub(crate) fn opens(e: &Exact) -> bool {
    let roll = Roll::new(e);
    let sites: Vec<P2> = e.sites.iter().map(|p| [p[0] * TAU, p[1] * roll.long]).collect();
    let rad: Vec<f64> = sites.iter().map(|p| roll.at(p[1])[1]).collect();
    let all = cells(&sites, roll.long, |i| e.bar / rad[i]);
    all.iter().zip(&rad).any(|([_, b], r)| b.len() > 2 && area(b) * r * r > 1.0)
}
/// The same with one net of another thickness. The floor keeps that of `e.wall`, so that the cells stay where they are
pub(crate) fn thick(e: &Exact, one: Option<f64>) -> Result<Solid, String> {
    let roll = Roll::new(e);
    let twin = e.gap > 0.0;
    if twin && e.face != 0 {
        return Err("Only an open net can be a double net".into());
    }
    // the bars stand out if they are raised
    let out = if e.face == 2 { -e.amount.max(0.0) } else { 0.0 };
    let high = match e.face { 1 => e.amount.max(0.01), 3 => -e.amount.clamp(0.01, e.wall * 0.9), _ => 0.0 };
    let depth = one.unwrap_or(if twin { 2.0 * e.wall + e.gap } else { e.wall });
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

    let mut s = Solid::new(&e.name, roll);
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
        for (d, back) in [(out, false), (depth, true)] {
            let mut rings = vec![s.ring(&sides, d, back)];
            if !inner.is_empty() && !(back && e.face != 0) {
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
    if e.face != 0 {
        // the inside stays closed, and something is in each opening
        for (i, (hole, [_, b])) in holes.iter().zip(&all).enumerate().filter(|h| !h.1.0.curves.is_empty()) {
            let l: Vec<Bend2> = hole.curves.iter().map(|c| c.0).collect();
            if e.face == 2 {
                l.iter().for_each(|b| s.ruled(strip(*b, out), strip(*b, 0.0), vec![]));
                s.part = i as u32;
                let ring = s.ring(&l, 0.0, false);
                s.face(Surface::Turned(0.0), vec![ring]);
            } else {
                s.part = i as u32;
                let top = middle(&b.iter().map(|c| c.0).collect::<Vec<_>>());
                s.hill(&l.iter().map(|b| Plan::Bend(*b)).collect::<Vec<_>>(), Hill { top, high, on: Ground::Strip(0.0) });
            }
            s.part = FRAME;
        }
        cuts.clear();
    }
    for (h, c) in holes.iter().zip(cuts) {
        for ((b, _), ring) in h.curves.iter().zip(c) {
            let holes = if ring.is_empty() { vec![] } else { vec![ring] };
            s.ruled(strip(*b, 0.0), strip(*b, depth), holes);
        }
    }

    ends(&mut s, e, [out, depth], [top.clone(), top], [low.clone(), low], [vec![], vec![]]);
    match s.open_edges() {
        0 => Ok(s),
        n => Err(format!("{n} edges of this shape don't close")),
    }
}

/// The ends of a wall: a flat ring above, and below the same or a foot with a floor. The parts of its edges on the outside and
/// on the inside come in any order. `holes` are the edges of openings in the ring below and in the one above
pub(crate) fn ends(s: &mut Solid, e: &Exact, [out, depth]: [f64; 2], mut top: [Vec<Bend2>; 2], mut low: [Vec<Bend2>; 2], holes: [Vec<Vec<Use>>; 2]) {
    let [below, above] = holes;
    let order = |l: &mut Vec<Bend2>, up: bool| l.sort_by(|a, b| {
        let at = |b: &Bend2| (b[1][0]).rem_euclid(TAU);
        if up { at(a).total_cmp(&at(b)) } else { at(b).total_cmp(&at(a)) }
    });
    top.iter_mut().for_each(|l| order(l, false)); // at the top, the sides of the cells run backwards around the object
    low.iter_mut().for_each(|l| order(l, true));
    let mut rings = vec![s.ring(&top[0], out, true), s.ring(&top[1], depth, false)];
    rings.extend(above);
    s.face(Surface::High(Lift::level(e.h)), rings);
    if e.open {
        let mut rings = vec![s.ring(&low[0], out, true), s.ring(&low[1], depth, false)];
        rings.extend(below);
        s.face(Surface::High(Lift::level(0.0)), rings);
    } else {
        let base = s.roll.base;
        let rings = vec![s.ring(&low[1], depth, false)];
        s.face(Surface::High(Lift::level(base)), rings);
        let down = |b: &Bend2| b.map(|p| [p[0], -base]);
        for b in &low[0] {
            let d = down(b);
            let [p, q, p0, q0] = [s.roll.put(b[0], out), s.roll.put(b[2], out), s.roll.foot(d[0], out), s.roll.foot(d[2], out)];
            let ring = [s.edge(Path::Foot(d, out), false, d), s.line(q0, q, straight(d[2], b[2])), s.edge(strip(*b, out), true, *b), s.line(p, p0, straight(b[0], d[0]))];
            s.face(Surface::Foot(out), vec![ring.into_iter().flatten().collect()]);
        }
        let mut ring: Vec<Use> = low[0].iter().filter_map(|b| { let d = down(b); s.edge(Path::Foot(d, out), true, d) }).collect();
        ring.reverse();
        s.face(Surface::High(Lift::level(0.0)), vec![ring]);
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
    /// where a place lies in the numbers of the surface, for those that can tell it from the place alone
    fn chart(&self, p: P3) -> Option<P2> {
        match self {
            Surface::High(_) => Some([p[0], p[1]]),
            Surface::Plane(o, x, y) => Some([x, y].map(|d| dot(add(p, *o, -1.0), *d))),
            Surface::Ball(r, [x, y, z]) => Some([x, y].map(|d| 2.0 * r * dot(p, *d) / (r + dot(p, *z)))),
            _ => None,
        }
    }
    pub(crate) fn at(&self, r: &Roll, [u, w]: P2) -> P3 {
        match self {
            Surface::Turned(d) => r.put([u, w], *d),
            Surface::Foot(d) => r.foot([u, w], *d),
            Surface::Ruled(f, g) => mix(f.at(r, u), g.at(r, u), w),
            Surface::High(l) => [u, w, l.at(r, [u, w])],
            Surface::Plane(o, x, y) => add(add(*o, *x, u), *y, w),
            Surface::Slab(s) => Ground::Slab(*s).put(r, [u, w], 0.0),
            Surface::Ball(r, [x, y, z]) => {
                let q = (u * u + w * w) / (4.0 * r * r);
                add(add(z.map(|v| v * r * (1.0 - q) / (1.0 + q)), *x, u / (1.0 + q)), *y, w / (1.0 + q))
            }
            Surface::Hill(p, h) => h.at(r, p.at(if w < 1.0 { u / (1.0 - w) } else { 0.0 }), w),
        }
    }
    /// the direction it faces, when u goes right and w goes up
    pub(crate) fn faces(&self, r: &Roll, [u, w]: P2) -> P3 {
        let e = 1e-4;
        match self {
            Surface::High(l) if l.net == 0 => unit([-l.dx, -l.dy, 1.0]),
            Surface::Foot(_) => [u.cos(), u.sin(), 0.0],
            Surface::Ball(..) => unit(self.at(r, [u, w])),
            Surface::Turned(d) => {
                let (a, b) = (r.side(w - e, *d), r.side(w + e, *d));
                unit([u.cos() * (b[0] - a[0]), u.sin() * (b[0] - a[0]), a[1] - b[1]])
            }
            _ => {
                // all lines of a hill meet at its top, so the direction there comes from just below
                let (u, w) = if let (Surface::Hill(..), true) = (self, w > 0.995) { (if w < 1.0 { u / (1.0 - w) } else { 0.5 } * 0.005, 0.995) } else { (u, w) };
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
            Surface::Foot(d) => r.side(0.0, *d)[1],
            Surface::Hill(p, h) => far(h.at(r, p.at(0.0), 0.0), h.at(r, p.at(1.0), 0.0)) / far(h.at(r, p.at(0.0), 0.0), h.at(r, h.top, 1.0)).max(1e-9),
            _ => 1.0,
        }
    }
}
impl Solid {
    /// Triangles that are nowhere further off than `err` mm
    pub fn mesh(&self, err: f64) -> (Mesh, Found) {
        let err = err.max(1e-4);
        // a rare large face with a bent edge misses by a little, then everything gets finer
        let first = self.finer(err);
        if first.1.error <= err {
            return first;
        }
        let second = self.finer(err * 0.7);
        if second.1.error < first.1.error { second } else { first }
    }
    fn finer(&self, err: f64) -> (Mesh, Found) {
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
        // the points of one part have to follow each other
        let mut faces: Vec<&Face> = self.faces.iter().collect();
        faces.sort_by_key(|f| f.part);
        for f in faces {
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
                (f.on.chart(p).unwrap_or_else(|| on(&u.flat, if u.ahead { t } else { 1.0 - t })), i)
            })
        }).collect()).collect()
    }
    /// whether the surface itself faces the same way as the face on it
    pub fn same(&self, f: &Face) -> bool {
        // arcs can turn far, so some places between the corners count too
        let l: Vec<P2> = f.rings[0].iter().flat_map(|u| (0..8).map(move |t| t as f64 / 8.0).map(|t| {
            f.on.chart(self.edges[u.edge].path.at(&self.roll, if u.ahead { t } else { 1.0 - t })).unwrap_or_else(|| on(&u.flat, t))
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
        if !matches!(f.on, Surface::High(Lift { net: 0, .. }) | Surface::Plane(..)) {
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
        let first = m.points(f.part, at.iter().zip(&id).map(|(p, i)| (points[*i as usize], self.faces_at(f, [p[0] / wide, p[1]]).map(|v| v * turn))));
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
