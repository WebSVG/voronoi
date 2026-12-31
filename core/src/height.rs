//! Height: a flat design becomes a solid. Every cell keeps its exact outline and gets a height.
//!
//! One solid for all looks: a plate with the shape of the outline, and on it the frame at one level and each cell
//! at its own. Walls and flat parts share the same points, so the solid is closed.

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
}
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Highest {
    Middle,
    Edge,
    Side,
    Chance,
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
fn ring(raw: &[P], d: &Design) -> Vec<P> {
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
fn bounds(r: &[P]) -> [f64; 4] {
    r.iter().fold([f64::MAX, f64::MAX, f64::MIN, f64::MIN], |b, p| [b[0].min(p[0]), b[1].min(p[1]), b[2].max(p[0]), b[3].max(p[1])])
}
fn inside(p: P, r: &[P]) -> bool {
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
    let rings: Vec<Vec<P>> = rings.into_iter().filter(|r| r.len() > 2).collect();
    let boxes: Vec<[f64; 4]> = rings.iter().map(|r| bounds(r)).collect();
    let around: Vec<Vec<usize>> = (0..rings.len())
        .map(|k| {
            let p = rings[k][0];
            (0..rings.len())
                .filter(|&o| o != k && p[0] >= boxes[o][0] && p[0] <= boxes[o][2] && p[1] >= boxes[o][1] && p[1] <= boxes[o][3] && inside(p, &rings[o]))
                .collect()
        })
        .collect();
    let mut out: Vec<Vec<Vec<P>>> = vec![];
    let mut place = vec![usize::MAX; rings.len()];
    let turned = |r: &[P], left: bool| {
        let mut r = r.to_vec();
        if (signed_area(&r) > 0.0) != left {
            r.reverse();
        }
        r
    };
    for k in 0..rings.len() {
        if around[k].len() % 2 == 0 {
            place[k] = out.len();
            out.push(vec![turned(&rings[k], true)]);
        }
    }
    for k in 0..rings.len() {
        if around[k].len() % 2 == 1 {
            if let Some(&o) = around[k].iter().find(|&&o| around[o].len() + 1 == around[k].len()) {
                out[place[o]].push(turned(&rings[k], false));
            }
        }
    }
    out
}
/// The points from which all of a ring can be seen, as their middle. None if there is no such place.
fn heart(r: &[P]) -> Option<P> {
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
fn middle(r: &[P]) -> P {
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
        const RINGS: usize = 9;
        let n = r.len();
        let mut pts = Vec::with_capacity(RINGS * n + 1);
        for j in 0..RINGS {
            let a = j as f64 / RINGS as f64 * std::f64::consts::FRAC_PI_2;
            pts.extend(r.iter().map(|p| if j == 0 { [p[0], p[1], z] } else { [top[0] + (p[0] - top[0]) * a.cos(), top[1] + (p[1] - top[1]) * a.cos(), z + h * a.sin()] }));
        }
        pts.push([top[0], top[1], z + h]);
        let mut tri = Vec::with_capacity(2 * n * RINGS);
        for j in 0..RINGS {
            for k in 0..n {
                let (a, b) = (j * n + k, j * n + (k + 1) % n);
                if j + 1 == RINGS {
                    tri.push([a, b, RINGS * n]);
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

pub fn build(d: &Design) -> Result<Mesh, String> {
    let region: Vec<Vec<P>> = d.region.iter().map(|r| ring(r, d)).collect();
    let cells: Vec<(u32, Vec<Vec<P>>)> = d.cells.iter().map(|c| (c.index, c.rings.iter().map(|r| ring(r, d)).filter(|r| r.len() > 2).collect())).collect();
    if region.iter().all(|r| r.len() < 3) {
        return Err("The outline is empty".into());
    }
    let floor = d.floor.max(0.0);
    let raised = d.look == Look::Raised;
    let amount = d.amount.max(0.1);
    let lift = d.lift.max(0.0);
    // level of the frame: the top of the bars, or the plate the cells stand on
    let level = if raised { floor + amount } else { floor };
    let mut m = Mesh::default();
    let mut b = Build { m: &mut m };

    let plate = areas(region.clone());
    let frame = if level > 0.0 { areas(region.into_iter().chain(cells.iter().flat_map(|c| c.1.iter().cloned())).collect()) } else { vec![] };
    if level > 0.0 {
        for a in &frame {
            b.flat(a, &|_| level, true, FRAME);
        }
        for a in if floor > 0.0 { &plate } else { &frame } {
            b.flat(a, &|_| 0.0, false, FRAME);
        }
        for r in plate.iter().flatten() {
            b.wall(r, 0.0, &|_| level, FRAME);
        }
    }
    let far = (d.w / 2.0).hypot(d.h / 2.0);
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
            let size = (signed_area(&a[0]) / std::f64::consts::PI).sqrt();
            let blob = if d.look == Look::Pebbles && a.len() == 1 { heart(&a[0]) } else { None };
            if let Some(top) = blob {
                let foot = lift + if level == 0.0 { STEP } else { 0.0 }; // a loose stone gets an edge to stand on
                if foot > 0.0 {
                    b.wall(&a[0], level, &|_| level + foot, i);
                }
                b.dome(&a[0], top, level + foot, amount.min(size * 1.2), i);
                continue;
            }
            let z: Box<dyn Fn(P) -> f64> = match d.look {
                Look::Facets => {
                    let turn = chance(i, d.seed, 1) * std::f64::consts::TAU;
                    let dir = [turn.cos(), turn.sin()];
                    let along = move |p: P| p[0] * dir[0] + p[1] * dir[1];
                    let (lo, hi) = a[0].iter().fold((f64::MAX, f64::MIN), |(l, h), p| (l.min(along(*p)), h.max(along(*p))));
                    let k = amount * (0.4 + 0.6 * chance(i, d.seed, 2)) / (hi - lo).max(1e-6);
                    Box::new(move |p| level + STEP + lift + (along(p) - lo) * k)
                }
                Look::Pebbles => {
                    let h = level + STEP + lift + amount.min(size * 1.2) * 0.6;
                    Box::new(move |_| h)
                }
                _ => {
                    let r = c[0].hypot(c[1]) / far;
                    let v = match d.highest {
                        Highest::Middle => (-r * r * 6.0).exp(),
                        Highest::Edge => 1.0 - (-r * r * 6.0).exp(),
                        Highest::Side => (c[0] / d.w + 0.5).clamp(0.0, 1.0),
                        Highest::Chance => chance(i, d.seed, 3),
                    };
                    let h = level + STEP + lift + amount * (0.85 * v + 0.15 * chance(i, d.seed, 4));
                    Box::new(move |_| h)
                }
            };
            for r in &a {
                b.wall(r, level, &z, i);
            }
            b.flat(&a, &z, true, i);
        }
    }
    if m.idx.is_empty() { Err("Nothing is left to show. Try narrower bars".into()) } else { Ok(m) }
}
