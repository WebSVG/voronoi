//! What a turned object looks like from above, when it isn't round: oval, with corners, waves or petals, also twisted.
//!
//! The object is made round first, as wide as its outline is long. Then every point moves to its place on the outline. So the
//! cells keep their size and their form all around, and the wall keeps its thickness. Closed stays closed.
//! The formula of the outline is also in app/objects.js, keep both the same.
use crate::height::{cross, unit};
use crate::Mesh;
use std::{collections::HashMap, f64::consts::TAU};

/// kind: 0 round, 1 oval, 2 corners, 3 waves, 4 petals. strength: 0 to 1. twist: in radians, from the foot to the top.
/// 5 is a box with round corners: n its depth and strength the radius of its corners, both as parts of half its width
#[derive(Clone, Copy)]
pub struct Shape {
    pub kind: u32,
    pub n: f64,
    pub strength: f64,
    pub twist: f64,
}
impl Shape {
    pub fn is_round(&self) -> bool {
        self.kind == 0 || (self.kind != 5 && self.strength <= 0.0)
    }
    /// how far the outline is from the middle, in the direction a from the front
    fn far(&self, a: f64) -> f64 {
        let (n, s) = (self.n, self.strength);
        match self.kind {
            1 => 1.0 / a.cos().hypot(a.sin() / (1.0 + s)),
            2 => {
                let sum: f64 = (0..n as usize).map(|k| (a - k as f64 * TAU / n).cos().max(0.0).powi(16)).sum();
                1.0 + s * (sum.powf(-1.0 / 16.0) - 1.0)
            }
            3 => 1.0 + s * (1.2 / n).min(0.25) * (n * a).cos(),
            4 => 1.0 + s * (2.0 / n).min(0.4) * ((n * a / 2.0).cos().powi(2) + 0.006).sqrt(),
            5 => {
                // straight to a side, or to the round part of a corner
                let (x, y) = (a.sin().abs(), a.cos().abs());
                let t = (1.0 / x.max(1e-12)).min(n / y.max(1e-12));
                let (cx, cy) = (1.0 - s, n - s);
                if t * x <= cx || t * y <= cy {
                    return t;
                }
                let along = cx * x + cy * y;
                along + (along * along - cx * cx - cy * cy + s * s).max(0.0).sqrt()
            }
            _ => 1.0,
        }
    }
}
const N: usize = 720;
const FRONT: f64 = -TAU / 4.0;
/// steps of the depth, as parts of the radius
const ROWS: usize = 24;
pub struct Outline {
    shape: Shape,
    /// the direction of each place, in equal steps along the outline
    turn: Vec<f64>,
    /// how far the wall is from the middle in each direction, at each depth
    inner: Vec<Vec<f64>>,
    /// the size of the formula, as a part of the radius
    scale: f64,
    /// the largest depth, as a part of the radius, and its step
    pub most: f64,
}
/// between the numbers of a list that goes around
fn around(l: &[f64], a: f64) -> f64 {
    let q = (a / TAU).rem_euclid(1.0) * N as f64;
    let (i, f) = (q as usize % N, q.fract());
    l[i] + (l[(i + 1) % N] - l[i]) * f
}
impl Outline {
    pub fn new(shape: Shape) -> Outline {
        let dir = |i: usize| i as f64 / N as f64 * TAU;
        let raw: Vec<f64> = (0..N).map(|i| shape.far(dir(i) - FRONT)).collect();
        let at = |i: usize| [raw[i % N] * dir(i).cos(), raw[i % N] * dir(i).sin()];
        let mut long = vec![0.0];
        for i in 0..N {
            let (a, b) = (at(i), at(i + 1));
            long.push(long[i] + (a[0] - b[0]).hypot(a[1] - b[1]));
        }
        let all = long[N];
        let edge: Vec<f64> = raw.iter().map(|v| v * TAU / all).collect();
        let (mut turn, mut i) = (vec![], 0);
        for k in 0..=N {
            let want = all * k as f64 / N as f64;
            while i < N - 1 && long[i + 1] < want {
                i += 1;
            }
            turn.push((i as f64 + (want - long[i]) / (long[i + 1] - long[i])) / N as f64 * TAU);
        }
        // the wall at a depth: as near to the middle as a circle with this radius around any place of the outline reaches
        let least = edge.iter().cloned().fold(f64::MAX, f64::min);
        let most = least * 0.8;
        let inner = (0..=ROWS).map(|r| {
            let t = most * r as f64 / ROWS as f64;
            (0..N).map(|i| {
                let mut low = edge[i];
                let reach = ((t / least).min(0.99).asin() / TAU * N as f64).ceil() as usize + 1;
                if t > 0.0 {
                    low -= t;
                    for k in N + i - reach.min(N / 4)..=N + i + reach.min(N / 4) {
                        let (s, c) = ((k as f64 - (N + i) as f64) / N as f64 * TAU).sin_cos();
                        let far = edge[k % N];
                        if (far * s).abs() < t {
                            low = low.min(far * c - (t * t - far * far * s * s).sqrt());
                        }
                    }
                }
                low.max(least * 0.05)
            }).collect()
        }).collect();
        Outline { shape, turn, inner, scale: TAU / all, most }
    }
    /// a place of the round object. rad: its radius outside at this height, up: the height from 0 to 1
    fn put(&self, p: [f64; 3], rad: f64, up: f64) -> [f64; 3] {
        let (r, twist) = (p[0].hypot(p[1]), self.shape.twist * up);
        if r < 1e-9 {
            return p;
        }
        let along = (p[1].atan2(p[0]) - twist).rem_euclid(TAU) / TAU * N as f64;
        let i = (along as usize).min(N - 1);
        let a = self.turn[i] + (self.turn[i + 1] - self.turn[i]) * (along - i as f64);
        let deep = 1.0 - r / rad;
        let far = if deep <= 0.0 && self.shape.kind == 5 {
            // further out a box is a box again, exactly. The steps would miss a small corner of a long one
            let (out, Shape { n, strength, .. }) = (-deep / self.scale, self.shape);
            Shape { n: (n + out) / (1.0 + out), strength: (strength + out) / (1.0 + out), ..self.shape }.far(a - FRONT) * (1.0 + out) * self.scale
        } else if deep <= 0.0 {
            around(&self.inner[0], a) - deep * self.lean(a)
        } else if deep < self.most {
            let q = deep / self.most * ROWS as f64;
            let k = (q as usize).min(ROWS - 1);
            let (x, y) = (around(&self.inner[k], a), around(&self.inner[k + 1], a));
            x + (y - x) * (q - k as f64)
        } else {
            around(&self.inner[ROWS], a) * (1.0 - deep) / (1.0 - self.most)
        };
        let (s, c) = (a + twist).sin_cos();
        [far * rad * c, far * rad * s, p[2]]
    }
    /// how much longer a way straight out is than one at a right angle to the outline
    fn lean(&self, a: f64) -> f64 {
        let e = TAU / N as f64;
        let l = &self.inner[0];
        ((around(l, a + e) - around(l, a - e)) / (2.0 * e) / around(l, a)).hypot(1.0).min(1.6)
    }
    /// Moves all points, and halves every side that would lie further from its curve than `error`, for both of its triangles
    pub fn bend(&self, m: &Mesh, error: f64, tall: f64, rad: &dyn Fn(f64) -> f64) -> Mesh {
        let put = |p: [f64; 3]| {
            let z = p[2].clamp(0.0, tall);
            self.put(p, rad(z), z / tall)
        };
        let three = |i: usize| [0, 1, 2].map(|k| m.pos[i * 3 + k] as f64);
        let mut old: Vec<[f64; 3]> = (0..m.pos.len() / 3).map(three).collect();
        let mut nor: Vec<[f64; 3]> = m.nor.chunks_exact(4).map(|n| [n[0] as f64, n[1] as f64, n[2] as f64]).collect();
        let mut part: Vec<u32> = m.runs.iter().flat_map(|r| std::iter::repeat(r[0]).take(r[1] as usize)).collect();
        let mut new: Vec<[f64; 3]> = old.iter().map(|&p| put(p)).collect();
        let mut tri: Vec<[u32; 3]> = m.idx.chunks_exact(3).map(|t| [t[0], t[1], t[2]]).collect();
        for _ in 0..6 {
            let mut half: HashMap<(u32, u32), Option<u32>> = HashMap::with_capacity(tri.len() * 2);
            let mut any = false;
            for t in &tri {
                for k in 0..3 {
                    let (a, b) = (t[k], t[(k + 1) % 3]);
                    half.entry((a.min(b), a.max(b))).or_insert_with(|| {
                        let (i, j) = (a as usize, b as usize);
                        let mid = [0, 1, 2].map(|k| (old[i][k] + old[j][k]) / 2.0);
                        let q = put(mid);
                        let off = (0..3).map(|k| (q[k] - (new[i][k] + new[j][k]) / 2.0).powi(2)).sum::<f64>().sqrt();
                        if off <= error {
                            return None;
                        }
                        any = true;
                        // as the numbers of a file, so that two sides at the same place stay there
                        old.push(mid);
                        new.push(q);
                        nor.push(unit([0, 1, 2].map(|k| nor[i][k] + nor[j][k])));
                        part.push(part[i]);
                        Some(old.len() as u32 - 1)
                    });
                }
            }
            if !any {
                break;
            }
            let mut out = Vec::with_capacity(tri.len() * 2);
            for t in &tri {
                let h = [0, 1, 2].map(|k| half[&(t[k].min(t[(k + 1) % 3]), t[k].max(t[(k + 1) % 3]))]);
                let many = h.iter().flatten().count();
                if many == 0 {
                    out.push(*t);
                } else if many == 3 {
                    let h = h.map(|v| v.unwrap());
                    out.extend([[t[0], h[0], h[2]], [h[0], t[1], h[1]], [h[2], h[1], t[2]], h]);
                } else if many == 1 {
                    let k = h.iter().position(|v| v.is_some()).unwrap();
                    let (a, b, c, x) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3], h[k].unwrap());
                    out.extend([[a, x, c], [x, b, c]]);
                } else {
                    // the side that stays whole is from a to b
                    let k = h.iter().position(|v| v.is_none()).unwrap();
                    let (a, b, c, x, y) = (t[k], t[(k + 1) % 3], t[(k + 2) % 3], h[(k + 1) % 3].unwrap(), h[(k + 2) % 3].unwrap());
                    out.extend([[a, b, x], [a, x, y], [y, x, c]]);
                }
            }
            tri = out;
        }
        let mut out = Mesh::default();
        for (i, &p) in new.iter().enumerate() {
            // two directions on the surface move with it, and what is upright on both is the new direction
            let n = unit(nor[i]);
            let side = if n[2].abs() < 0.9 { [0.0, 0.0, 1.0] } else { [1.0, 0.0, 0.0] };
            let x = unit(cross([0.0; 3], side, n));
            let y = cross([0.0; 3], n, x);
            let go = |d: [f64; 3]| { let a = put([0, 1, 2].map(|k| old[i][k] + d[k] * 1e-3)); [0, 1, 2].map(|k| a[k] - new[i][k]) };
            let q = unit(cross([0.0; 3], go(x), go(y)));
            out.points(part[i], std::iter::once((p, if q.iter().all(|v| v.is_finite()) { q } else { n })));
        }
        out.idx = tri.concat();
        out
    }
}

/// Walls between the rooms of a box, as one solid of its own that reaches into the outer wall
pub struct Rooms {
    /// how many across and deep
    pub n: [usize; 2],
    /// the inside of one room
    pub size: [f64; 2],
    pub thick: f64,
    /// how far the walls reach into the outer one
    pub into: f64,
    pub from: f64,
    pub to: f64,
}
impl Rooms {
    pub fn add(&self, m: &mut Mesh) {
        // the lines between rooms and walls, in both directions. Every second strip between them is a wall
        let lines = |k: usize| {
            let (n, s) = (self.n[k], self.size[k]);
            let half = (n as f64 * s + (n - 1) as f64 * self.thick) / 2.0;
            let mut l = vec![-half - self.into];
            for i in 1..n {
                let x = -half + i as f64 * s + (i - 1) as f64 * self.thick;
                l.extend([x, x + self.thick]);
            }
            l.push(half + self.into);
            l
        };
        let (x, y) = (lines(0), lines(1));
        let (nx, ny) = (x.len() - 1, y.len() - 1);
        let wall = |i: isize, j: isize| i >= 0 && j >= 0 && (i as usize) < nx && (j as usize) < ny && (i % 2 == 1 || j % 2 == 1);
        let mut face = |p: [[f64; 3]; 4], n: [f64; 3]| {
            let a = m.points(crate::height::FRAME, p.into_iter().map(|q| (q, n)));
            m.idx.extend([a, a + 1, a + 2, a, a + 2, a + 3]);
        };
        let (lo, hi) = (self.from, self.to);
        for i in 0..nx {
            for j in 0..ny {
                let (a, b) = (i as isize, j as isize);
                if !wall(a, b) {
                    continue;
                }
                let (x0, x1, y0, y1) = (x[i], x[i + 1], y[j], y[j + 1]);
                face([[x0, y0, hi], [x1, y0, hi], [x1, y1, hi], [x0, y1, hi]], [0.0, 0.0, 1.0]);
                face([[x0, y1, lo], [x1, y1, lo], [x1, y0, lo], [x0, y0, lo]], [0.0, 0.0, -1.0]);
                if !wall(a - 1, b) { face([[x0, y1, lo], [x0, y0, lo], [x0, y0, hi], [x0, y1, hi]], [-1.0, 0.0, 0.0]) }
                if !wall(a + 1, b) { face([[x1, y0, lo], [x1, y1, lo], [x1, y1, hi], [x1, y0, hi]], [1.0, 0.0, 0.0]) }
                if !wall(a, b - 1) { face([[x0, y0, lo], [x1, y0, lo], [x1, y0, hi], [x0, y0, hi]], [0.0, -1.0, 0.0]) }
                if !wall(a, b + 1) { face([[x1, y1, lo], [x0, y1, lo], [x0, y1, hi], [x1, y1, hi]], [0.0, 1.0, 0.0]) }
            }
        }
    }
}
