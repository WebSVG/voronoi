//! Writes a solid of `exact.rs` as a STEP file (AP214), the format that CAD programs read as real faces and curves.
//!
//! Lines, circles, planes and cylinders are written as such. Every other curve is a smooth cubic spline through its
//! formula, in as many pieces as it takes to stay within `CLOSE`.

use crate::exact::{pieces, radius_path, Path, Solid, Surface};
use std::{collections::HashMap, fmt::Write};

type P3 = [f64; 3];
/// the largest distance in mm between a formula and its spline
const CLOSE: f64 = 1e-4;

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
    fn curve(&mut self, s: &Solid, p: &Path, cuts: &[f64]) -> usize {
        match p {
            Path::Line(a, b) => {
                let d = self.dir(sub(*b, *a));
                let (a, v) = (self.point(*a), self.once(format!("VECTOR('',#{d},1.)")));
                self.add(format!("LINE('',#{a},#{v})"))
            }
            _ if p.level() => {
                let [a, m] = [0.0, 0.1].map(|t| p.at(&s.roll, t));
                let up = if a[0] * m[1] - a[1] * m[0] > 0.0 { 1.0 } else { -1.0 };
                let c = self.axis([0.0, 0.0, a[2]], [0.0, 0.0, up], [a[0], a[1], 0.0]);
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
        // the two curves of a ruled face get the same number of pieces
        let mut cuts: Vec<Vec<f64>> = self.edges.iter().map(|e| if e.path.level() { vec![] } else { pieces(&[&e.path], &self.roll, CLOSE) }).collect();
        let mut ruled = HashMap::new();
        for (i, f) in self.faces.iter().enumerate() {
            if let Surface::Ruled(a, b) = &f.on {
                let k = pieces(&[a, b], &self.roll, CLOSE);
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
        let mut faces = vec![];
        for (i, f) in self.faces.iter().enumerate() {
            let on = match &f.on {
                Surface::Level(z) => { let a = o.axis([0.0, 0.0, *z], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]); o.once(format!("PLANE('',#{a})")) }
                Surface::Foot => {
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
            faces.push(o.add(format!("ADVANCED_FACE('',{},#{on},.{}.)", list(rings), if self.same(f) { 'T' } else { 'F' })));
        }
        o.frame(&self.name, faces)
    }
}
impl Out {
    /// what a program wants to know around the solid: units, accuracy and a name
    fn frame(mut self, name: &str, faces: Vec<usize>) -> Vec<u8> {
        let name: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || " -_".contains(*c)).collect();
        let shell = self.add(format!("CLOSED_SHELL('',{})", list(faces)));
        let solid = self.add(format!("MANIFOLD_SOLID_BREP('{name}',#{shell})"));
        let at = self.axis([0.0; 3], [0.0, 0.0, 1.0], [1.0, 0.0, 0.0]);
        let mm = self.add("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))");
        let angle = self.add("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))");
        let space = self.add("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
        let close = self.add(format!("UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-03),#{mm},'distance_accuracy_value','')"));
        let all = self.add(format!("(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#{close}))GLOBAL_UNIT_ASSIGNED_CONTEXT((#{mm},#{angle},#{space}))REPRESENTATION_CONTEXT('',''))"));
        let shape = self.add(format!("ADVANCED_BREP_SHAPE_REPRESENTATION('{name}',(#{at},#{solid}),#{all})"));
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
