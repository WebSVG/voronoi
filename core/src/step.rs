//! Writes a solid of `exact.rs` as a STEP file (AP214), the format that CAD programs read as real faces and curves.
//!
//! Lines, circles, planes and cylinders are written as such. Every other curve is a smooth cubic spline through its
//! formula, in as many pieces as it takes to stay within `CLOSE`.

use crate::exact::{cross, steps, pieces, radius_path, Ground, Hill, Lift, Path, Plan, Solid, Surface, P2};
use std::{collections::HashMap, fmt::Write};

type P3 = [f64; 3];
/// the largest distance in mm between a formula and its spline
const CLOSE: f64 = 1e-4;
/// the same for hills, which would make most of a file otherwise
const HILL: f64 = 4e-4;
/// the same for foam bent around an object, which has thousands of small sides. CAD programs count 0.001 as the same place
const FOAM: f64 = 5e-4;

/// what is in a STEP file
pub struct Counts {
    pub faces: usize,
    pub edges: usize,
    pub points: usize,
}
#[derive(Default)]
struct Out {
    text: String,
    n: usize,
    known: HashMap<String, usize>,
}
/// a number, which always has a point in STEP
fn num(v: f64, digits: usize) -> String {
    let s = format!("{v:.digits$}");
    let s = s.trim_end_matches('0');
    if s == "-0." { "0.".into() } else { s.into() }
}
fn list(l: impl IntoIterator<Item = usize>) -> String {
    let l: Vec<String> = l.into_iter().map(|i| format!("#{i}")).collect();
    format!("({})", l.join(","))
}
fn sub(a: P3, b: P3) -> P3 {
    [0, 1, 2].map(|k| a[k] - b[k])
}
fn unit(a: P3) -> P3 {
    let l = a[0].hypot(a[1]).hypot(a[2]);
    a.map(|v| v / l)
}
/// the height of the edge of a hill, if it is level
fn level(h: &Hill) -> Option<f64> {
    match h.on {
        Ground::High(l) if l.is_level() => Some(l.z),
        _ => None,
    }
}
/// The edge of such a hill as a curve of first or second order, with how heavy its corners are
fn plain(p: &Plan, h: &Hill) -> Option<(Vec<([f64; 2], f64)>, f64)> {
    let z = level(h)?;
    match p {
        Plan::Bend(b) => Some((vec![(b[0], 1.0), (b[2], 1.0)], z)),
        Plan::Arc(c, r, a, t) if t.abs() < 2.0 => {
            let (w, m) = ((t / 2.0).cos(), a + t / 2.0);
            Some((vec![(p.at(0.0), 1.0), ([c[0] + r / w * m.cos(), c[1] + r / w * m.sin()], w), (p.at(1.0), 1.0)], z))
        }
        _ => None,
    }
}
impl Out {
    fn add(&mut self, s: impl AsRef<str>) -> usize {
        self.n += 1;
        let _ = writeln!(self.text, "#{}={};", self.n, s.as_ref());
        self.n
    }
    /// the same thing is written once
    fn once(&mut self, s: String) -> usize {
        if let Some(&i) = self.known.get(&s) {
            return i;
        }
        let i = self.add(&s);
        self.known.insert(s, i);
        i
    }
    fn triple(&mut self, name: &str, p: P3, digits: usize) -> usize {
        self.once(format!("{name}('',({},{},{}))", num(p[0], digits), num(p[1], digits), num(p[2], digits)))
    }
    fn point(&mut self, p: P3) -> usize {
        self.triple("CARTESIAN_POINT", p, 6)
    }
    fn dir(&mut self, p: P3) -> usize {
        self.triple("DIRECTION", unit(p), 9)
    }
    fn axis(&mut self, p: P3, z: P3, x: P3) -> usize {
        let (p, z, x) = (self.point(p), self.dir(z), self.dir(x));
        self.once(format!("AXIS2_PLACEMENT_3D('',#{p},#{z},#{x})"))
    }
    /// The corners of a smooth spline along a path, and how often its places count
    fn spline(&mut self, s: &Solid, p: &Path, cuts: &[f64]) -> (Vec<usize>, String) {
        let k = cuts.len() - 1;
        let mut l = Vec::with_capacity(2 * k + 2);
        for (i, &t) in cuts.iter().enumerate() {
            let (a, v) = (p.at(&s.roll, t), p.speed(&s.roll, t));
            let side = |f: f64| [0, 1, 2].map(|e| a[e] + v[e] * f / 3.0);
            if i == 0 {
                l.push(self.point(a));
            } else {
                l.push(self.point(side(cuts[i - 1] - t)));
            }
            if i == k {
                l.push(self.point(a));
            } else {
                l.push(self.point(side(cuts[i + 1] - t)));
            }
        }
        let often: Vec<&str> = (0..=k).map(|i| if i == 0 || i == k { "4" } else { "2" }).collect();
        let at: Vec<String> = cuts.iter().map(|t| num(*t, 9)).collect();
        (l, format!("({});({})", often.join(","), at.join(",")))
    }
    fn plane(&mut self, p: P3, z: P3, x: P3) -> usize {
        let a = self.axis(p, z, x);
        self.once(format!("PLANE('',#{a})"))
    }
    /// A smooth surface from the heights of a net. Its numbers are x and y in mm
    fn net(&mut self, s: &Solid, l: &Lift) -> usize {
        let n = &s.roll.nets[l.net - 1];
        let (x, y) = (&n.x[3..n.x.len() - 3], &n.y[3..n.y.len() - 3]);
        let l: Vec<String> = n.corners().iter().map(|r| list(r.iter().map(|p| self.point([p[0], p[1], p[2] + l.z + l.dx * p[0] + l.dy * p[1]])))).collect();
        let often = |k: usize| (0..k).map(|i| if i == 0 || i + 1 == k { "4" } else { "1" }).collect::<Vec<_>>().join(",");
        let at = |l: &[f64]| l.iter().map(|v| num(*v, 9)).collect::<Vec<_>>().join(",");
        self.add(format!("B_SPLINE_SURFACE_WITH_KNOTS('',3,3,({}),.UNSPECIFIED.,.F.,.F.,.F.,({}),({}),({}),({}),.UNSPECIFIED.)", l.join(","), often(x.len()), often(y.len()), at(x), at(y)))
    }
    /// A hill over a level edge, exactly: each column goes from the edge to the top on a quarter of an ellipse
    fn quarter(&mut self, l: &[([f64; 2], f64)], z: f64, h: &Hill) -> usize {
        let s = 0.5f64.sqrt();
        let (mut at, mut heavy) = (vec![], vec![]);
        for (p, w) in l {
            let c = [[p[0], p[1], z], [p[0], p[1], z + h.high], [h.top[0], h.top[1], z + h.high]].map(|p| self.point(p));
            at.push(list(c));
            heavy.push(format!("({},{},{})", num(*w, 12), num(w * s, 12), num(*w, 12)));
        }
        let n = l.len();
        self.add(format!("(BOUNDED_SURFACE()B_SPLINE_SURFACE({},2,({}),.UNSPECIFIED.,.F.,.F.,.F.)B_SPLINE_SURFACE_WITH_KNOTS(({n},{n}),(3,3),(0.,1.),(0.,1.),.UNSPECIFIED.)GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_SURFACE(({}))REPRESENTATION_ITEM('')SURFACE())", n - 1, at.join(","), heavy.join(",")))
    }
    /// any smooth surface over 0 to 1, as cubic pieces in both directions
    fn smooth(&mut self, f: &dyn Fn(f64, f64) -> P3, most: f64) -> usize {
        let along: Vec<_> = [0.0, 0.35, 0.7].map(|w| move |u: f64| f(u, w)).into();
        let up: Vec<_> = [0.0, 0.5, 1.0].map(|u| move |w: f64| f(u, w)).into();
        let u = steps(&along.iter().map(|f| f as &dyn Fn(f64) -> P3).collect::<Vec<_>>(), most);
        let w = steps(&up.iter().map(|f| f as &dyn Fn(f64) -> P3).collect::<Vec<_>>(), most);
        self.patch(f, &u, &w)
    }
    /// cubic pieces between these places. Each place of the grid, with its directions, gives the corners around it
    fn patch(&mut self, f: &dyn Fn(f64, f64) -> P3, u: &[f64], w: &[f64]) -> usize {
        let near = |l: &[f64]| -> Vec<(f64, f64)> {
            (0..l.len()).flat_map(|i| {
                let t = l[i];
                [(t, if i > 0 { (l[i - 1] - t) / 3.0 } else { 0.0 }), (t, if i + 1 < l.len() { (l[i + 1] - t) / 3.0 } else { 0.0 })]
            }).collect()
        };
        let e = 1e-3;
        let (nu, nw) = (near(u), near(w));
        let l: Vec<String> = nu.iter().map(|&(u, a)| {
            let r: Vec<usize> = nw.iter().map(|&(w, b)| {
                let p = f(u, w);
                let (x0, x1, y0, y1) = (f(u - e, w), f(u + e, w), f(u, w - e), f(u, w + e));
                let c = [f(u - e, w - e), f(u + e, w - e), f(u - e, w + e), f(u + e, w + e)];
                self.point([0, 1, 2].map(|k| p[k] + (a * (x1[k] - x0[k]) + b * (y1[k] - y0[k])) / (2.0 * e) + a * b * (c[3][k] - c[2][k] - c[1][k] + c[0][k]) / (4.0 * e * e)))
            }).collect();
            list(r)
        }).collect();
        let often = |k: usize| (0..k).map(|i| if i == 0 || i + 1 == k { "4" } else { "2" }).collect::<Vec<_>>().join(",");
        let at = |l: &[f64]| l.iter().map(|v| num(*v, 9)).collect::<Vec<_>>().join(",");
        self.add(format!("B_SPLINE_SURFACE_WITH_KNOTS('',3,3,({}),.UNSPECIFIED.,.F.,.F.,.F.,({}),({}),({}),({}),.UNSPECIFIED.)", l.join(","), often(u.len()), often(w.len()), at(u), at(w)))
    }
    fn curve(&mut self, s: &Solid, p: &Path, cuts: &[f64]) -> usize {
        match p {
            Path::Line(a, b) => {
                let d = self.dir(sub(*b, *a));
                let (a, v) = (self.point(*a), self.once(format!("VECTOR('',#{d},1.)")));
                self.add(format!("LINE('',#{a},#{v})"))
            }
            Path::Round(r) => {
                let c = self.axis(r.c, cross(r.from, r.next), r.from);
                self.add(format!("CIRCLE('',#{c},{})", num(r.r, 6)))
            }
            Path::Ray(p, h) if level(h).is_some() => {
                let z = level(h).unwrap();
                let c = [[p[0], p[1], z], [p[0], p[1], z + h.high], [h.top[0], h.top[1], z + h.high]].map(|p| self.point(p));
                self.add(format!("(BOUNDED_CURVE()B_SPLINE_CURVE(2,{},.UNSPECIFIED.,.F.,.F.)B_SPLINE_CURVE_WITH_KNOTS((3,3),(0.,1.),.UNSPECIFIED.)CURVE()GEOMETRIC_REPRESENTATION_ITEM()RATIONAL_B_SPLINE_CURVE((1.,{},1.))REPRESENTATION_ITEM(''))", list(c), num(0.5f64.sqrt(), 12)))
            }
            _ if p.circle().is_some() => {
                let o = p.circle().unwrap();
                let [p, m] = [0.0, 0.1].map(|t| sub(p.at(&s.roll, t), [o[0], o[1], 0.0]));
                let a = p;
                let up = if a[0] * m[1] - a[1] * m[0] > 0.0 { 1.0 } else { -1.0 };
                let c = self.axis([o[0], o[1], a[2]], [0.0, 0.0, up], [a[0], a[1], 0.0]);
                self.add(format!("CIRCLE('',#{c},{})", num(a[0].hypot(a[1]), 6)))
            }
            _ => {
                let (l, t) = self.spline(s, p, cuts);
                let (m, t) = t.split_once(';').unwrap();
                self.add(format!("B_SPLINE_CURVE_WITH_KNOTS('',3,{},.UNSPECIFIED.,.F.,.F.,{m},{t},.UNSPECIFIED.)", list(l)))
            }
        }
    }
}

impl Solid {
    pub fn counts(&self) -> Counts {
        Counts { faces: self.faces.len(), edges: self.edges.len(), points: self.points.len() }
    }
    pub fn step(&self) -> Vec<u8> {
        let mut o = Out::default();
        let close = if self.faces.iter().any(|f| matches!(f.on, Surface::Slab(_))) { FOAM } else { CLOSE };
        // the two curves of a ruled face get the same number of pieces
        let mut cuts: Vec<Vec<f64>> = self.edges.iter().map(|e| if e.path.circle().is_some() || matches!(e.path, Path::Round(_)) || matches!(&e.path, Path::Ray(_, h) if level(h).is_some()) { vec![] } else { pieces(&[&e.path], &self.roll, close) }).collect();
        let mut ruled = HashMap::new();
        for (i, f) in self.faces.iter().enumerate() {
            if let Surface::Ruled(a, b) = &f.on {
                if self.upright(a, b) || matches!(a, Path::Round(_)) || self.flat {
                    continue;
                }
                let k = pieces(&[a, b], &self.roll, close);
                for u in &f.rings[0] {
                    if !matches!(self.edges[u.edge].path, Path::Line(..)) {
                        cuts[u.edge] = k.clone();
                    }
                }
                ruled.insert(i, k);
            }
        }
        let corner: Vec<usize> = self.points.iter().map(|p| { let p = o.point(*p); o.add(format!("VERTEX_POINT('',#{p})")) }).collect();
        let edge: Vec<usize> = self.edges.iter().zip(&cuts).map(|(e, k)| {
            let c = o.curve(self, &e.path, k);
            o.add(format!("EDGE_CURVE('',#{},#{},#{c},.T.)", corner[e.a as usize], corner[e.b as usize]))
        }).collect();
        let mut turned: HashMap<u64, usize> = HashMap::new();
        let mut net: HashMap<String, usize> = HashMap::new();
        let mut faces = vec![];
        for (i, f) in self.faces.iter().enumerate() {
            let mut flip = false;
            let on = match &f.on {
                Surface::High(l) if l.net == 0 => o.plane([0.0, 0.0, l.z], [-l.dx, -l.dy, 1.0], [1.0, 0.0, l.dx]),
                // a slanted roof has a surface of its own, so it gets only the part of the net that it needs
                Surface::High(l) if !l.is_straight() => {
                    let n = &self.roll.nets[l.net - 1];
                    let places = |k: usize| f.rings[0].iter().flat_map(move |u| (0..8).map(move |t| self.edges[u.edge].path.at(&self.roll, t as f64 / 8.0)[k]));
                    let part = |k: usize, x: &[f64]| -> Vec<f64> {
                        let (a, b) = places(k).fold((f64::MAX, f64::MIN), |(a, b), v| (a.min(v), b.max(v)));
                        let x = &x[3..x.len() - 3];
                        let i = x.iter().rposition(|&v| v < a - 0.1).unwrap_or(0);
                        let j = x.iter().position(|&v| v > b + 0.1).unwrap_or(x.len() - 1);
                        x[i..=j].to_vec()
                    };
                    let (x, y) = (part(0, &n.x), part(1, &n.y));
                    o.patch(&|x, y| [x, y, l.at(&self.roll, [x, y])], &x, &y)
                }
                Surface::High(l) => match net.get(&format!("{l:?}")) {
                    Some(&i) => i,
                    None => {
                        let i = o.net(self, l);
                        net.insert(format!("{l:?}"), i);
                        i
                    }
                },
                Surface::Hill(p, h) => if let Some((l, z)) = plain(p, h) {
                    o.quarter(&l, z, h)
                } else {
                    let at = |u: f64, w: f64| h.at(&self.roll, p.at(u), w);
                    o.smooth(&at, HILL)
                }
                Surface::Foot(_) => {
                    let p = self.points[self.edges[f.rings[0][0].edge].a as usize];
                    let a = o.axis([0.0; 3], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
                    o.once(format!("CYLINDRICAL_SURFACE('',#{a},{})", num(p[0].hypot(p[1]), 6)))
                }
                Surface::Turned(d) => match turned.get(&d.to_bits()) {
                    Some(&i) => i,
                    None => {
                        let p = radius_path(&self.roll, *d);
                        let c = o.curve(self, &p, &pieces(&[&p], &self.roll, CLOSE / 2.0));
                        let (at, z) = (o.point([0.0; 3]), o.dir([0.0, 0.0, 1.0]));
                        let a = o.once(format!("AXIS1_PLACEMENT('',#{at},#{z})"));
                        let i = o.add(format!("SURFACE_OF_REVOLUTION('',#{c},#{a})"));
                        turned.insert(d.to_bits(), i);
                        i
                    }
                },
                Surface::Slab(_) => {
                    // only as large as the face
                    let l: Vec<P2> = f.rings[0].iter().flat_map(|u| u.places()).collect();
                    let (lo, hi) = l.iter().fold(([f64::MAX; 2], [f64::MIN; 2]), |(a, b), p| ([a[0].min(p[0]), a[1].min(p[1])], [b[0].max(p[0]), b[1].max(p[1])]));
                    o.smooth(&|u, w| f.on.at(&self.roll, [lo[0] + (hi[0] - lo[0]) * u, lo[1] + (hi[1] - lo[1]) * w]), FOAM)
                }
                Surface::Plane(p, x, y) => o.plane(*p, cross(*x, *y), *x),
                // the middle of the part lies on the equator, so that it stays away from the poles and the seam
                Surface::Ball(r, [x, _, z]) => { let a = o.axis([0.0; 3], *x, *z); o.once(format!("SPHERICAL_SURFACE('',#{a},{})", num(*r, 6))) }
                // between two circles: flat, a cylinder or a cone
                Surface::Ruled(Path::Round(a), Path::Round(b)) => {
                    let (d, up) = (f.on.faces(&self.roll, [0.5, 0.5]), sub(b.c, a.c));
                    let far = up[0].hypot(up[1]).hypot(up[2]);
                    if far < 1e-7 {
                        o.plane(a.at(0.0), d, a.from)
                    } else {
                        let p = sub(a.at(0.5), a.c);
                        flip = d[0] * p[0] + d[1] * p[1] + d[2] * p[2] < 0.0;
                        // a cone gets wider along its axis
                        let (wide, up) = if b.r < a.r { (a.r - b.r, up.map(|v| -v)) } else { (b.r - a.r, up) };
                        let x = o.axis(a.c, up, a.from);
                        if wide < 1e-7 { o.once(format!("CYLINDRICAL_SURFACE('',#{x},{})", num(a.r, 6))) } else { o.once(format!("CONICAL_SURFACE('',#{x},{},{})", num(a.r, 6), num((wide / far).atan(), 9))) }
                    }
                }
                Surface::Ruled(a, b) if self.upright(a, b) => {
                    let d = f.on.faces(&self.roll, [0.5, 0.5]);
                    if let Path::On(Plan::Arc(c, r, ..), _) = a {
                        // a round wall always faces away from its middle
                        let p = a.at(&self.roll, 0.5);
                        flip = d[0] * (p[0] - c[0]) + d[1] * (p[1] - c[1]) < 0.0;
                        let a = o.axis([c[0], c[1], 0.0], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
                        o.once(format!("CYLINDRICAL_SURFACE('',#{a},{})", num(*r, 6)))
                    } else {
                        o.plane(a.at(&self.roll, 0.0), d, [0.0, 0.0, 1.0])
                    }
                }
                // the two lines of a window in foam go the same way
                Surface::Ruled(a @ Path::Line(..), Path::Line(..)) if self.flat => o.plane(a.at(&self.roll, 0.0), f.on.faces(&self.roll, [0.5, 0.5]), sub(a.at(&self.roll, 1.0), a.at(&self.roll, 0.0))),
                Surface::Ruled(a, b) => {
                    let ((a, t), (b, _)) = (o.spline(self, a, &ruled[&i]), o.spline(self, b, &ruled[&i]));
                    let (m, t) = t.split_once(';').unwrap();
                    let l: Vec<String> = a.iter().zip(&b).map(|(a, b)| format!("(#{a},#{b})")).collect();
                    o.add(format!("B_SPLINE_SURFACE_WITH_KNOTS('',3,1,({}),.UNSPECIFIED.,.F.,.F.,.F.,{m},(2,2),{t},(0.,1.),.UNSPECIFIED.)", l.join(",")))
                }
            };
            let rings: Vec<usize> = f.rings.iter().enumerate().map(|(k, r)| {
                let l: Vec<usize> = r.iter().map(|u| o.add(format!("ORIENTED_EDGE('',*,*,#{},.{}.)", edge[u.edge], if u.ahead { 'T' } else { 'F' }))).collect();
                let l = o.add(format!("EDGE_LOOP('',{})", list(l)));
                o.add(format!("FACE_{}BOUND('',#{l},.T.)", if k == 0 { "OUTER_" } else { "" }))
            }).collect();
            faces.push(o.add(format!("ADVANCED_FACE('',{},#{on},.{}.)", list(rings), if self.same(f) != flip { 'T' } else { 'F' })));
        }
        // faces that hang together are one solid
        let mut of: Vec<usize> = (0..faces.len()).collect();
        fn root(of: &mut [usize], mut i: usize) -> usize {
            while of[i] != i {
                of[i] = of[of[i]];
                i = of[i];
            }
            i
        }
        let mut first = vec![usize::MAX; self.edges.len()];
        for (i, f) in self.faces.iter().enumerate() {
            for u in f.rings.iter().flatten() {
                if first[u.edge] == usize::MAX {
                    first[u.edge] = i;
                } else {
                    let (a, b) = (root(&mut of, i), root(&mut of, first[u.edge]));
                    of[a.max(b)] = a.min(b);
                }
            }
        }
        let mut solids: Vec<Vec<usize>> = vec![];
        let mut place = HashMap::new();
        for (i, f) in faces.into_iter().enumerate() {
            let k = *place.entry(root(&mut of, i)).or_insert_with(|| {
                solids.push(vec![]);
                solids.len() - 1
            });
            solids[k].push(f);
        }
        o.frame(&self.name, solids)
    }
    /// whether two curves lie above each other, so that the wall between them is a plane or a cylinder
    fn upright(&self, a: &Path, b: &Path) -> bool {
        [0.0, 0.5, 1.0].iter().all(|&t| {
            let (p, q) = (a.at(&self.roll, t), b.at(&self.roll, t));
            (p[0] - q[0]).abs().max((p[1] - q[1]).abs()) < 1e-9
        })
    }
}
impl Out {
    /// what a program wants to know around the solid: units, accuracy and a name
    fn frame(mut self, name: &str, solids: Vec<Vec<usize>>) -> Vec<u8> {
        let name: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || " -_".contains(*c)).collect();
        let solids: Vec<usize> = solids.into_iter().map(|faces| {
            let shell = self.add(format!("CLOSED_SHELL('',{})", list(faces)));
            self.add(format!("MANIFOLD_SOLID_BREP('{name}',#{shell})"))
        }).collect();
        let at = self.axis([0.0; 3], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
        let mm = self.add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
        let angle = self.add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
        let space = self.add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
        let close = self.add(format!("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#{mm},'distance_accuracy_value','')"));
        let all = self.add(format!("(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#{close}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#{mm},#{angle},#{space}))REPRESENTATION_CONTEXT('',''))"));
        let shape = self.add(format!("ADVANCED_BREP_SHAPE_REPRESENTATION('{name}',{},#{all})", list([at].into_iter().chain(solids))));
        let app = self.add("APPLICATION_CONTEXT('automotive design')");
        self.add(format!("APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#{app})"));
        let about = self.add(format!("PRODUCT_CONTEXT('',#{app},'mechanical')"));
        let part = self.add(format!("PRODUCT('{name}','{name}','',(#{about}))"));
        let made = self.add(format!("PRODUCT_DEFINITION_FORMATION('','',#{part})"));
        let design = self.add(format!("PRODUCT_DEFINITION_CONTEXT('part definition',#{app},'design')"));
        let def = self.add(format!("PRODUCT_DEFINITION('design','',#{made},#{design})"));
        let of = self.add(format!("PRODUCT_DEFINITION_SHAPE('','',#{def})"));
        self.add(format!("SHAPE_DEFINITION_REPRESENTATION(#{of},#{shape})"));
        format!("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('{name}.step','2027-01-01T00:00:00',(''),(''),'','Voronoi editor','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN {{ 1 0 10303 214 1 1 1 1 }}'));\nENDSEC;\nDATA;\n{}ENDSEC;\nEND-ISO-10303-21;\n", self.text).into_bytes()
    }
}
