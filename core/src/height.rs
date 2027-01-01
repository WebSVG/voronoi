//! Height: a flat design becomes a solid. Every cell keeps its exact outline and gets a height.
//!
//! One solid for all looks: a plate with the shape of the outline, and on it the frame at one level and each cell
//! at its own. Walls and flat parts share the same points, so the solid is closed.

use std::collections::HashMap;
use std::hash::{BuildHasherDefault, Hasher};
use crate::earcut::{earcut, signed_area};
use crate::Mesh;

type P = [f64; 2];

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Look {
    /// the bars stand on a floor, or are open when there is no floor
    Raised,
    /// every cell is a block with its own height
    Skyline,
    /// every cell swells into a smooth stone
    Pebbles,
    /// every cell is a flat roof with its own tilt
    Facets,
    /// every cell is a smooth hollow in a thick plate
    Hollows,
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Highest {
    /// all the same
    Level,
    Middle,
    Edge,
    Side,
    Chance,
    /// once around, like the hand of a clock, from the top
    Around,
    /// soft hills
    Hills,
    /// far from the outline
    Inside,
}
/// where the high edge of a facet is
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Tilt {
    Chance,
    Out,
    In,
    Right,
}
/// the whole piece is bent, and keeps its thickness
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Bend {
    None,
    /// the rim goes up around a flat foot, level all around for round and oval outlines
    Bowl,
    /// the middle goes up
    Dome,
    /// a tunnel: up in the middle line, down at two sides
    Arch,
    /// both sides go up from the middle line
    Fold,
    Wave,
}
pub struct Cell {
    pub index: u32,
    pub rings: Vec<Vec<P>>,
}
/// All sizes in mm. The drawing has y pointing down, the solid has it pointing up and sits around the middle.
pub struct Design {
    pub look: Look,
    pub floor: f64,
    pub amount: f64,
    /// all cells stand this much higher, on a straight foot of their own outline. Not for `Look::Raised`
    pub lift: f64,
    pub highest: Highest,
    /// the climb: mm between the lowest and the highest place. It adds to the height that the look gives
    pub rise: f64,
    /// how much chance is in the heights, 0 to 1
    pub mixed: f64,
    pub tilt: Tilt,
    pub bend: Bend,
    /// mm between the lowest and the highest place of the bend
    pub bent: f64,
    /// arch, fold and wave go from below to above instead of from left to right
    pub across: bool,
    /// the outer rim stands this much above the plate. `inner` is where it ends
    pub wall: f64,
    /// curves are cut into this many steps over the whole piece
    pub fine: f64,
    pub inner: Vec<Vec<P>>,
    pub seed: u32,
    pub w: f64,
    pub h: f64,
    pub region: Vec<Vec<P>>,
    pub cells: Vec<Cell>,
}
/// the part number of everything that is not a cell
pub const FRAME: u32 = u32::MAX;
/// the lowest edge of a cell that stands on the plate
const STEP: f64 = 1.0;

fn chance(i: u32, seed: u32, k: u32) -> f64 {
    let mut a = i.wrapping_mul(0x9E3779B1) ^ seed.wrapping_mul(0x85EBCA77) ^ k.wrapping_mul(0xC2B2AE3D);
    for _ in 0..2 {
        a = (a ^ (a >> 15)).wrapping_mul(0x2C1B3C6D);
        a = (a ^ (a >> 12)).wrapping_mul(0x297A2D39);
    }
    (a ^ (a >> 15)) as f64 / 4294967296.0
}

/// moves the ring to the middle, turns y up, and takes out double points and points on a line
pub(crate) fn ring(raw: &[P], d: &Design) -> Vec<P> {
    let mut r: Vec<P> = Vec::with_capacity(raw.len());
    for p in raw {
        let q = [p[0] - d.w / 2.0, d.h / 2.0 - p[1]];
        if r.last().is_none_or(|l| (l[0] - q[0]).hypot(l[1] - q[1]) > 1e-4) {
            r.push(q);
        }
    }
    while r.len() > 1 && (r[0][0] - r[r.len() - 1][0]).hypot(r[0][1] - r[r.len() - 1][1]) <= 1e-4 {
        r.pop();
    }
    loop {
        let n = r.len();
        if n < 4 {
            return r;
        }
        let keep: Vec<bool> = (0..n)
            .map(|k| {
                let (a, b, c) = (r[(k + n - 1) % n], r[k], r[(k + 1) % n]);
                let (u, v) = ([b[0] - a[0], b[1] - a[1]], [c[0] - b[0], c[1] - b[1]]);
                (u[0] * v[1] - u[1] * v[0]).abs() > 1e-9 * u[0].hypot(u[1]) * v[0].hypot(v[1])
            })
            .collect();
        if keep.iter().all(|&k| k) {
            return r;
        }
        let mut k = 0;
        r.retain(|_| {
            k += 1;
            keep[k - 1]
        });
    }
}
pub(crate) fn bounds(r: &[P]) -> [f64; 4] {
    r.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])])
}
pub(crate) fn inside(p: P, r: &[P]) -> bool {
    let mut c = false;
    for (k, a) in r.iter().enumerate() {
        let b = r[(k + 1) % r.len()];
        if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] {
            c = !c;
        }
    }
    c
}
/// Sorts rings that don't cross into areas: an outer ring, turning left, with its holes, turning right.
fn areas(rings: Vec<Vec<P>>) -> Vec<Vec<Vec<P>>> {
    order(&rings).into_iter().map(|a| a.into_iter().map(|(k, back)| {
        let mut r = rings[k].clone();
        if back {
            r.reverse();
        }
        r
    }).collect()).collect()
}
/// the same as numbers of the rings, and whether each one has to be turned around
pub(crate) fn order(rings: &[Vec<P>]) -> Vec<Vec<(usize, bool)>> {
    let all: Vec<usize> = (0..rings.len()).filter(|&k| rings[k].len() > 2).collect();
    let boxes: Vec<[f64; 4]> = rings.iter().map(|r| bounds(r)).collect();
    let around: Vec<Vec<usize>> = (0..rings.len())
        .map(|k| {
            let Some(p) = rings[k].first().copied().filter(|_| rings[k].len() > 2) else { return vec![] };
            all.iter().copied()
                .filter(|&o| o != k && p[0] >= boxes[o][0] && p[0] <= boxes[o][2] && p[1] >= boxes[o][1] && p[1] <= boxes[o][3] && inside(p, &rings[o]))
                .collect()
        })
        .collect();
    let mut out: Vec<Vec<(usize, bool)>> = vec![];
    let mut place = vec![usize::MAX; rings.len()];
    for &k in all.iter().filter(|&&k| around[k].len() % 2 == 0) {
        place[k] = out.len();
        out.push(vec![(k, signed_area(&rings[k]) <= 0.0)]);
    }
    for &k in all.iter().filter(|&&k| around[k].len() % 2 == 1) {
        if let Some(&o) = around[k].iter().find(|&&o| around[o].len() + 1 == around[k].len()) {
            out[place[o]].push((k, signed_area(&rings[k]) > 0.0));
        }
    }
    out
}
/// The points from which all of a ring can be seen, as their middle. None if there is no such place.
pub(crate) fn heart(r: &[P]) -> Option<P> {
    let b = bounds(r);
    let mut k: Vec<P> = vec![[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
    for (i, a) in r.iter().enumerate() {
        let c = r[(i + 1) % r.len()];
        let side = |p: &P| (c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]);
        let mut n = Vec::with_capacity(k.len() + 1);
        for (j, p) in k.iter().enumerate() {
            let q = k[(j + 1) % k.len()];
            let (s, t) = (side(p), side(&q));
            if s >= 0.0 {
                n.push(*p);
            }
            if s * t < 0.0 {
                let e = s / (s - t);
                n.push([p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e]);
            }
        }
        k = n;
        if k.len() < 3 {
            return None;
        }
    }
    let area = signed_area(&k);
    if area < 1e-3 * signed_area(r) {
        return None;
    }
    Some(middle(&k))
}
pub(crate) fn middle(r: &[P]) -> P {
    let (mut x, mut y, mut s) = (0.0, 0.0, 0.0);
    let o = r[0];
    for (k, a) in r.iter().enumerate() {
        let b = r[(k + 1) % r.len()];
        let c = (a[0] - o[0]) * (b[1] - o[1]) - (b[0] - o[0]) * (a[1] - o[1]);
        x += (a[0] + b[0] - 2.0 * o[0]) * c;
        y += (a[1] + b[1] - 2.0 * o[1]) * c;
        s += c;
    }
    if s == 0.0 {
        return o;
    }
    [o[0] + x / (3.0 * s), o[1] + y / (3.0 * s)]
}

struct Build<'a> {
    m: &'a mut Mesh,
    /// steps from the foot to the top of a hill
    rings: usize,
}
impl Build<'_> {
    /// a flat area, level or tilted
    fn flat(&mut self, area: &[Vec<P>], z: &dyn Fn(P) -> f64, up: bool, part: u32) {
        let refs: Vec<&[P]> = area.iter().map(|r| &r[..]).collect();
        let pts: Vec<[f64; 3]> = area.iter().flatten().map(|p| [p[0], p[1], z(*p)]).collect();
        let tri: Vec<[u32; 3]> = earcut(&refs).into_iter().map(|[a, b, c]| if up { [a, b, c] } else { [a, c, b] }).collect();
        let mut n = [0.0; 3];
        for t in &tri {
            let c = cross(pts[t[0] as usize], pts[t[1] as usize], pts[t[2] as usize]);
            (0..3).for_each(|e| n[e] += c[e]);
        }
        let n = unit(n);
        let at = self.m.points(part, pts.into_iter().map(|p| (p, n)));
        self.m.idx.extend(tri.iter().flatten().map(|v| v + at));
    }
    /// from one level to another; which way it faces follows from which one is higher
    fn wall(&mut self, r: &[P], lo: f64, hi: &dyn Fn(P) -> f64, part: u32) {
        let n = r.len();
        let s = if hi(r[0]) >= lo { 1.0 } else { -1.0 };
        let out: Vec<P> = (0..n)
            .map(|k| {
                let (a, b) = (r[k], r[(k + 1) % n]);
                let l = (b[0] - a[0]).hypot(b[1] - a[1]);
                [(b[1] - a[1]) / l * s, (a[0] - b[0]) / l * s]
            })
            .collect();
        // rounded corners are drawn smooth, with one pair of points for both sides. Real corners are sharp and have two
        let mut pts = Vec::with_capacity(n * 4);
        let mut ends = Vec::with_capacity(n); // for each corner: the pair that ends one side, and the pair that starts the next
        for k in 0..n {
            let (a, b, p) = (out[(k + n - 1) % n], out[k], r[k]);
            let first = pts.len() as u32;
            let mut pair = |m: P| {
                pts.push(([p[0], p[1], lo], [m[0], m[1], 0.0]));
                pts.push(([p[0], p[1], hi(p)], [m[0], m[1], 0.0]));
            };
            if a[0] * b[0] + a[1] * b[1] > 0.85 {
                let l = (a[0] + b[0]).hypot(a[1] + b[1]);
                pair([(a[0] + b[0]) / l, (a[1] + b[1]) / l]);
                ends.push((first, first));
            } else {
                pair(a);
                pair(b);
                ends.push((first, first + 2));
            }
        }
        let at = self.m.points(part, pts.into_iter());
        for k in 0..n {
            let (a, b) = (at + ends[k].1, at + ends[(k + 1) % n].0);
            self.m.idx.extend([a, b, b + 1, a, b + 1, a + 1]);
        }
    }
    /// a smooth hill whose foot is the ring
    fn dome(&mut self, r: &[P], top: P, z: f64, h: f64, part: u32) {
        let rings = self.rings;
        let n = r.len();
        let mut pts = Vec::with_capacity(rings * n + 1);
        for j in 0..rings {
            let a = j as f64 / rings as f64 * std::f64::consts::FRAC_PI_2;
            pts.extend(r.iter().map(|p| if j == 0 { [p[0], p[1], z] } else { [top[0] + (p[0] - top[0]) * a.cos(), top[1] + (p[1] - top[1]) * a.cos(), z + h * a.sin()] }));
        }
        pts.push([top[0], top[1], z + h]);
        let mut tri = Vec::with_capacity(2 * n * rings);
        for j in 0..rings {
            for k in 0..n {
                let (a, b) = (j * n + k, j * n + (k + 1) % n);
                if j + 1 == rings {
                    tri.push([a, b, rings * n]);
                } else {
                    tri.push([a, b, b + n]);
                    tri.push([a, b + n, a + n]);
                }
            }
        }
        let mut nor = vec![[0.0f64; 3]; pts.len()];
        for t in &tri {
            let c = cross(pts[t[0]], pts[t[1]], pts[t[2]]);
            for &v in t {
                (0..3).for_each(|e| nor[v][e] += c[e]);
            }
        }
        let at = self.m.points(part, pts.into_iter().zip(nor.into_iter().map(unit)));
        self.m.idx.extend(tri.iter().flatten().map(|&v| v as u32 + at));
    }
}
pub(crate) fn cross(a: [f64; 3], b: [f64; 3], c: [f64; 3]) -> [f64; 3] {
    let (u, v) = ([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
}
pub(crate) fn unit(v: [f64; 3]) -> [f64; 3] {
    let l = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    if l > 0.0 { v.map(|x| x / l) } else { [0.0, 0.0, 1.0] }
}

/// 0 to 1: how high the rule wants this place
pub(crate) fn rule(d: &Design, p: P, plate: &[Vec<Vec<P>>], deep: f64) -> f64 {
    let r = p[0].hypot(p[1]) / (d.w / 2.0).hypot(d.h / 2.0);
    match d.highest {
        Highest::Middle => (-r * r * 6.0).exp(),
        Highest::Edge => 1.0 - (-r * r * 6.0).exp(),
        Highest::Side => (p[0] / d.w + 0.5).clamp(0.0, 1.0),
        Highest::Level => 0.0,
        Highest::Chance => 0.5,
        Highest::Around => (p[0].atan2(p[1]) / std::f64::consts::TAU).rem_euclid(1.0),
        Highest::Hills => {
            let (s, t) = (d.w.max(d.h) * 0.42, d.seed as f64 * 1.7);
            let (x, y) = (p[0] / s, p[1] / s);
            let v = (x * 2.6 + t).sin() * (y * 2.9 + t * 0.6).cos() + 0.5 * (x * 5.3 - y * 3.1 + t * 1.3).sin() + 0.25 * (y * 8.0 + x * 6.1 + t).sin();
            (v / 2.6 + 0.5).clamp(0.0, 1.0)
        }
        Highest::Inside => {
            let e = (outside(p, plate) / deep).clamp(0.0, 1.0);
            (e * (2.0 - e)).sqrt()
        }
    }
}
/// how far a place is from the outline
pub(crate) fn outside(p: P, plate: &[Vec<Vec<P>>]) -> f64 {
    let mut m = f64::MAX;
    for r in plate.iter().flatten() {
        for (k, a) in r.iter().enumerate() {
            let b = r[(k + 1) % r.len()];
            let (u, v) = ([b[0] - a[0], b[1] - a[1]], [p[0] - a[0], p[1] - a[1]]);
            let t = ((u[0] * v[0] + u[1] * v[1]) / (u[0] * u[0] + u[1] * u[1]).max(1e-12)).clamp(0.0, 1.0);
            m = m.min((v[0] - u[0] * t).hypot(v[1] - u[1] * t));
        }
    }
    m
}
/// A quick hash for pairs of points. The usual one is made to resist attacks, and took most of the time here
#[derive(Default)]
pub(crate) struct Quick(u64);
impl Hasher for Quick {
    fn finish(&self) -> u64 {
        self.0
    }
    fn write(&mut self, _: &[u8]) {
        unreachable!()
    }
    fn write_u64(&mut self, v: u64) {
        let h = v.wrapping_mul(0x9E3779B97F4A7C15);
        self.0 = h ^ (h >> 32);
    }
}
/// Cuts long edges in half until none is longer than `most`. Whether an edge is cut depends only on its two ends, so
/// both sides of it are cut the same and the solid stays closed.
fn finer(m: &mut Mesh, most: f64) {
    let mut part: Vec<u32> = m.runs.iter().flat_map(|r| std::iter::repeat_n(r[0], r[1] as usize)).collect();
    loop {
        let long = |a: u32, b: u32, m: &Mesh| (m.pos[a as usize * 3] as f64 - m.pos[b as usize * 3] as f64).hypot(m.pos[a as usize * 3 + 1] as f64 - m.pos[b as usize * 3 + 1] as f64) > most;
        let mut mid: HashMap<u64, u32, BuildHasherDefault<Quick>> = HashMap::default();
        let old = std::mem::take(&mut m.idx);
        let mut new = Vec::with_capacity(old.len() * 2);
        for t in old.chunks_exact(3) {
            let h: [Option<u32>; 3] = std::array::from_fn(|k| {
                let (a, b) = (t[k], t[(k + 1) % 3]);
                long(a, b, m).then(|| {
                    *mid.entry((a.min(b) as u64) << 32 | a.max(b) as u64).or_insert_with(|| {
                        let (a, b) = (a as usize, b as usize);
                        for e in 0..3 {
                            m.pos.push((m.pos[a * 3 + e] + m.pos[b * 3 + e]) / 2.0);
                        }
                        let n: [f64; 3] = std::array::from_fn(|e| m.nor[a * 4 + e] as f64 + m.nor[b * 4 + e] as f64);
                        m.nor.extend(unit(n).map(|v| (v * 127.0).round() as i8));
                        m.nor.push(0);
                        part.push(part[a]);
                        (part.len() - 1) as u32
                    })
                })
            });
            let [a, b, c] = [t[0], t[1], t[2]];
            match h {
                [None, None, None] => new.extend([a, b, c]),
                [Some(x), None, None] => new.extend([a, x, c, x, b, c]),
                [None, Some(x), None] => new.extend([b, x, a, x, c, a]),
                [None, None, Some(x)] => new.extend([c, x, b, x, a, b]),
                [Some(x), Some(y), None] => new.extend([x, b, y, a, x, y, a, y, c]),
                [None, Some(x), Some(y)] => new.extend([x, c, y, b, x, y, b, y, a]),
                [Some(y), None, Some(x)] => new.extend([x, a, y, c, x, y, c, y, b]),
                [Some(x), Some(y), Some(z)] => new.extend([a, x, z, x, b, y, z, y, c, x, y, z]),
            }
        }
        m.idx = new;
        if mid.is_empty() {
            break;
        }
    }
    // the points of one part have to follow each other
    let mut order: Vec<u32> = (0..part.len() as u32).collect();
    order.sort_by_key(|&k| part[k as usize]);
    let mut to = vec![0u32; order.len()];
    let (mut pos, mut nor) = (Vec::with_capacity(m.pos.len()), Vec::with_capacity(m.nor.len()));
    m.runs.clear();
    for (n, &k) in order.iter().enumerate() {
        to[k as usize] = n as u32;
        pos.extend_from_slice(&m.pos[k as usize * 3..k as usize * 3 + 3]);
        nor.extend_from_slice(&m.nor[k as usize * 4..k as usize * 4 + 4]);
        match m.runs.last_mut() {
            Some(r) if r[0] == part[k as usize] => r[1] += 1,
            _ => m.runs.push([part[k as usize], 1]),
        }
    }
    (m.pos, m.nor) = (pos, nor);
    m.idx.iter_mut().for_each(|v| *v = to[*v as usize]);
}
/// Moves points up by a smooth function of their place, and turns their directions with it
fn shift(m: &mut Mesh, only: &dyn Fn(f64, [f64; 3]) -> bool, f: &dyn Fn(P) -> f64) {
    for k in 0..m.pos.len() / 3 {
        let p = [m.pos[k * 3] as f64, m.pos[k * 3 + 1] as f64];
        let n: [f64; 3] = std::array::from_fn(|e| m.nor[k * 4 + e] as f64 / 127.0);
        if !only(m.pos[k * 3 + 2] as f64, n) {
            continue;
        }
        let e = 0.01;
        let (sx, sy) = ((f([p[0] + e, p[1]]) - f([p[0] - e, p[1]])) / (2.0 * e), (f([p[0], p[1] + e]) - f([p[0], p[1] - e])) / (2.0 * e));
        m.pos[k * 3 + 2] += f(p) as f32;
        if n[2].abs() > 0.02 {
            let t = unit([n[0] - sx * n[2], n[1] - sy * n[2], n[2]]);
            (0..3).for_each(|e| m.nor[k * 4 + e] = (t[e] * 127.0).round() as i8);
        }
    }
}

/// levels in mm
pub(crate) struct Sizes {
    pub floor: f64,
    /// the frame: the top of the bars, or the plate the cells stand on
    pub level: f64,
    /// how far the rim stands above it
    pub wall: f64,
}
pub(crate) fn sizes(d: &Design) -> Sizes {
    let raised = d.look == Look::Raised;
    let hollow = d.look == Look::Hollows;
    // a hollow needs something below it, and a form or a rim needs a plate that holds the cells together
    let floor = d.floor.max(if hollow { 0.8 } else if !raised && (d.bend != Bend::None || d.wall > 0.0) { 1.0 } else { 0.0 });
    let level = if raised || hollow { floor + d.amount.max(0.1) } else { floor };
    Sizes { floor, level, wall: if level > 0.0 { d.wall.max(0.0) } else { 0.0 } }
}
/// what closes a cell above or below the frame
pub(crate) enum Top {
    /// z + x * dx + y * dy
    Flat { z: f64, dx: f64, dy: f64 },
    /// a hill, or a hollow if `high` is below 0. It starts at `foot` and ends above `at`
    Hill { foot: f64, at: P, high: f64 },
}
/// not for `Look::Raised`. a: the rings of the cell, c: its middle, deep: how far the innermost cell is from the outline
pub(crate) fn top(d: &Design, i: u32, a: &[Vec<P>], c: P, level: f64, plate: &[Vec<Vec<P>>], deep: f64) -> Top {
    let amount = d.amount.max(0.1);
    let mixed = |v: f64| v * (1.0 - d.mixed) + d.mixed * chance(i, d.seed, 4);
    let size = (signed_area(&a[0]) / std::f64::consts::PI).sqrt();
    let flat = |z: f64| Top::Flat { z, dx: 0.0, dy: 0.0 };
    let middle = || if a.len() == 1 { heart(&a[0]) } else { None };
    if d.look == Look::Hollows {
        let h = amount.min(size * 1.1);
        return middle().map_or(flat(level - h * 0.6), |at| Top::Hill { foot: level, at, high: -h });
    }
    let v = match d.highest {
        Highest::Level => 0.0,
        Highest::Chance => chance(i, d.seed, 3),
        _ => mixed(rule(d, c, plate, deep)),
    };
    let lift = d.lift.max(0.0) + d.rise.max(0.0) * v;
    match d.look {
        Look::Pebbles => {
            let h = amount.min(size * 1.2);
            // a loose stone gets an edge to stand on
            middle().map_or(flat(level + STEP + lift + h * 0.6), |at| Top::Hill { foot: level + lift + if level == 0.0 { STEP } else { 0.0 }, at, high: h })
        }
        Look::Facets => {
            let turn = chance(i, d.seed, 1) * std::f64::consts::TAU;
            let away = c[0].hypot(c[1]).max(1e-6);
            let dir = match d.tilt {
                Tilt::Chance => [turn.cos(), turn.sin()],
                Tilt::Out => [c[0] / away, c[1] / away],
                Tilt::In => [-c[0] / away, -c[1] / away],
                Tilt::Right => [1.0, 0.0],
            };
            let along = |p: P| p[0] * dir[0] + p[1] * dir[1];
            let (lo, hi) = a[0].iter().fold((f64::MAX, f64::MIN), |(l, h), p| (l.min(along(*p)), h.max(along(*p))));
            let much = if d.tilt == Tilt::Chance { 0.4 + 0.6 * chance(i, d.seed, 2) } else { 1.0 };
            let k = amount * much / (hi - lo).max(1e-6);
            Top::Flat { z: level + STEP + lift - lo * k, dx: dir[0] * k, dy: dir[1] * k }
        }
        _ => flat(level + lift + amount),
    }
}
/// raised bars and hollows follow the highest place as a whole: how much it adds
pub(crate) fn slope(d: &Design) -> f64 {
    if matches!(d.look, Look::Raised | Look::Hollows) && d.highest != Highest::Level { d.rise.max(0.0) } else { 0.0 }
}
/// the form, before it is stretched to its height
pub(crate) fn bent(d: &Design, p: P) -> f64 {
    let (x, y) = (p[0] / d.w * 2.0, p[1] / d.h * 2.0);
    let (x, y) = if d.across { (y, x) } else { (x, y) };
    match d.bend {
        Bend::None => 0.0,
        Bend::Bowl => {
            let t = ((x.hypot(y) - 0.3) / 0.7).max(0.0);
            t * t / (0.35 + 0.65 * t)
        }
        Bend::Dome => -x * x - 0.6 * y * y,
        Bend::Arch => -x * x,
        Bend::Fold => x.hypot(0.12),
        Bend::Wave => ((x + y * 0.2) * 2.0 * std::f64::consts::PI).sin(),
    }
}

pub fn build(d: &Design) -> Result<Mesh, String> {
    let region: Vec<Vec<P>> = d.region.iter().map(|r| ring(r, d)).collect();
    let cells: Vec<(u32, Vec<Vec<P>>)> = d.cells.iter().map(|c| (c.index, c.rings.iter().map(|r| ring(r, d)).filter(|r| r.len() > 2).collect())).collect();
    if region.iter().all(|r| r.len() < 3) {
        return Err("The outline is empty".into());
    }
    let Sizes { floor, level, wall } = sizes(d);
    let raised = d.look == Look::Raised;
    let hollow = d.look == Look::Hollows;
    let inner: Vec<Vec<P>> = if wall > 0.0 { d.inner.iter().map(|r| ring(r, d)).filter(|r| r.len() > 2).collect() } else { vec![] };
    let wall = if inner.is_empty() { 0.0 } else { wall };
    let mut m = Mesh::default();
    let mut b = Build { m: &mut m, rings: ((d.fine * 0.15) as usize).clamp(4, 9) };

    let plate = areas(region.clone());
    let edge = if wall > 0.0 { areas(region.iter().chain(&inner).cloned().collect()) } else { vec![] };
    let frame = if level > 0.0 { areas(if wall > 0.0 { inner.clone() } else { region }.into_iter().chain(cells.iter().flat_map(|c| c.1.iter().cloned())).collect()) } else { vec![] };
    if level > 0.0 {
        for a in &frame {
            b.flat(a, &|_| level, true, FRAME);
        }
        for a in &edge {
            b.flat(a, &|_| level + wall, true, FRAME);
        }
        for a in if floor > 0.0 { vec![&plate] } else { vec![&frame, &edge] }.into_iter().flatten() {
            b.flat(a, &|_| 0.0, false, FRAME);
        }
        for r in plate.iter().flatten() {
            b.wall(r, 0.0, &|_| level + wall, FRAME);
        }
        if wall > 0.0 {
            for r in areas(inner).iter().flatten() {
                b.wall(r, level + wall, &|_| level, FRAME);
            }
        }
    }
    let deep = if d.highest == Highest::Inside { cells.iter().flat_map(|c| &c.1).map(|r| outside(middle(r), &plate)).fold(1.0, f64::max) } else { 1.0 };
    for (i, rings) in cells {
        for a in areas(rings) {
            let c = middle(&a[0]);
            if raised {
                for r in &a {
                    b.wall(r, level, &|_| floor, FRAME);
                }
                if floor > 0.0 {
                    b.flat(&a, &|_| floor, true, i);
                }
                continue;
            }
            if level == 0.0 {
                b.flat(&a, &|_| 0.0, false, i);
            }
            match top(d, i, &a, c, level, &plate, deep) {
                Top::Hill { foot, at, high } => {
                    if foot > level {
                        b.wall(&a[0], level, &|_| foot, i);
                    }
                    b.dome(&a[0], at, foot, high, i);
                }
                Top::Flat { z, dx, dy } => {
                    let z = |p: P| z + p[0] * dx + p[1] * dy;
                    for r in &a {
                        b.wall(r, level, &z, i);
                    }
                    b.flat(&a, &z, true, i);
                }
            }
        }
    }
    if m.idx.is_empty() {
        return Err("Nothing is left to show. Try narrower bars".into());
    }
    let size = d.w.max(d.h);
    let slope = slope(d);
    if slope != 0.0 || d.bend != Bend::None {
        finer(&mut m, size / d.fine);
    }
    if slope != 0.0 {
        shift(&mut m, &|z, _| if hollow { z > 0.0 } else { z as f32 >= level as f32 }, &|p| slope * rule(d, p, &plate, deep.max(size / 8.0)));
    }
    let raw = |p: P| bent(d, p);
    if d.bend != Bend::None {
        let (lo, hi) = m.pos.chunks_exact(3).map(|p| raw([p[0] as f64, p[1] as f64])).fold((f64::MAX, f64::MIN), |(l, h), v| (l.min(v), h.max(v)));
        let k = d.bent.max(0.0) / (hi - lo).max(1e-9);
        shift(&mut m, &|_, _| true, &|p| k * raw(p));
    }
    let low = m.pos.iter().skip(2).step_by(3).fold(f32::MAX, |a, &b| a.min(b));
    if low != 0.0 {
        m.pos.iter_mut().skip(2).step_by(3).for_each(|z| *z -= low);
    }
    Ok(m)
}
