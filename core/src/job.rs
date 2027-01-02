//! Bytes in, bytes out. Everything is little-endian.
//!
//! The numbers of the choices are their places in the lists of `ONE3` in app/design.js.
//!
//! In, all as f64: what (1 shape, 2 STL file, 6 STEP file, 9 exact shape, 10 exact STL file), look, floor, amount, lift, highest, seed, w, h,
//! rise, mixed, tilt, bend, bent, across, wall, how fine (curves are cut into that many steps over the
//! whole piece: 60, or fewer for a small picture), then the rings where the raised rim ends,
//! then the outline: how many rings, and for each ring how many points and x, y of each,
//! then how many cells, and for each cell its number and its rings in the same way. For 6, 9 and 10 each point of a cell has
//! a third number: the tangent of a quarter of the turn on the way to the next point, or 0 for a line. For 9 and 10 the largest
//! error in mm stands in the place of how fine.
//!
//! A net around an object has another job, see `roll.rs`: what (3 shape, 4 STL file, 5 STEP file, 7 exact shape, 8 exact STL file), kind, the six numbers of its side line, w, height,
//! no floor, bar, wall, surface, amount, round, largest error,
//! the depth behind the first net or 0, what to make of it (0 as it fits, 1 one net, 2 two nets, 3 foam), then 0, how many, how even, small, seed,
//! or 1 and the places of the cells, as rings with one ring.
//! Then what it looks like from above, see `outline.rs`: kind, how many, strength, twist. Only a round object can be a STEP file.
//! Last the rooms inside: how many across or 0, how many deep, the width and the depth of each, how thick the walls between them are, and how high.
//!
//! Kind 3 is a ball of foam, see `foam.rs`: its first number is the thickness of the skin, w its width, and height, wall and
//! surface do nothing.
//!
//! A body of round parts has the jobs 20 (shape) and 21 (STL file), see `body` below.
//!
//! Out: four u32, the first one is the kind, then
//! - kind 1, shape: count points, count triangles, count runs; f32 positions (3 each), i8 directions (4 each),
//!   u32 corners (3 each), u32 runs (part and number of points), and for an exact shape u32 open edges.
//!   An open net around an object ends with what it became (u32: 0 one net, 1 two nets, 2 foam), and as f32 the depth behind
//!   the first net from which there is foam by itself, the largest one, and the smallest and largest for one net, two nets and foam.
//!   These are not numbers where it can't be made. Then it becomes what fits
//! - kind 2, STL file: count bytes, open edges (0 for a closed solid)
//! - kind 3, STEP file: count bytes, faces, points
//! - kind 0, a problem: count bytes of text

use crate::exact::{self, Exact};
use crate::{flat, foam::{self, Kind}};
use crate::height::{build, Bend, Cell, Design, Highest, Look, Tilt};
use crate::outline::{Outline, Rooms, Shape};
use crate::roll::{self, Cells};
use crate::Mesh;

struct In<'a> {
    b: &'a [u8],
}
impl In<'_> {
    fn num(&mut self) -> Result<f64, String> {
        let (a, rest) = self.b.split_first_chunk::<8>().ok_or("The job is too short")?;
        self.b = rest;
        let v = f64::from_le_bytes(*a);
        if v.is_finite() { Ok(v) } else { Err("The job holds something that is not a number".into()) }
    }
    fn count(&mut self) -> Result<usize, String> {
        let v = self.num()?;
        if v >= 0.0 && v <= (self.b.len() / 8) as f64 { Ok(v as usize) } else { Err("The job has a wrong length".into()) }
    }
    fn rings(&mut self) -> Result<Vec<Vec<[f64; 2]>>, String> {
        (0..self.count()?).map(|_| (0..self.count()?).map(|_| Ok([self.num()?, self.num()?])).collect()).collect()
    }
}

fn head(kind: u32, count: usize, extra: usize, room: usize) -> Vec<u8> {
    let mut o = Vec::with_capacity(16 + room);
    for v in [kind, count as u32, extra as u32, 0] {
        o.extend(v.to_le_bytes());
    }
    o
}
fn work(job: &[u8]) -> Result<Vec<u8>, String> {
    let mut i = In { b: job };
    let what = i.num()?;
    if what == 20.0 || what == 21.0 {
        return body(&mut i, what == 21.0);
    }
    let exact = what == 6.0 || what >= 9.0;
    if what >= 3.0 && !exact {
        return object(&mut i, what as u32);
    }
    let look = match i.num()? as i32 { 0 => Look::Raised, 1 => Look::Skyline, 2 => Look::Pebbles, 3 => Look::Facets, 4 => Look::Hollows, _ => return Err("Unknown look".into()) };
    let (floor, amount, lift) = (i.num()?, i.num()?, i.num()?);
    let highest = match i.num()? as i32 { 1 => Highest::Middle, 2 => Highest::Edge, 3 => Highest::Inside, 4 => Highest::Side, 5 => Highest::Around, 6 => Highest::Hills, 7 => Highest::Chance, _ => Highest::Level };
    let (seed, w, h) = (i.num()? as u32, i.num()?, i.num()?);
    let (rise, mixed) = (i.num()?, i.num()?.clamp(0.0, 1.0));
    let tilt = match i.num()? as i32 { 1 => Tilt::Out, 2 => Tilt::In, 3 => Tilt::Right, _ => Tilt::Chance };
    let bend = match i.num()? as i32 { 1 => Bend::Bowl, 2 => Bend::Dome, 3 => Bend::Arch, 4 => Bend::Fold, 5 => Bend::Wave, _ => Bend::None };
    let (bent, across, wall, fine, inner) = (i.num()?, i.num()? > 0.0, i.num()?, i.num()?, i.rings()?);
    let (fine, error) = (if exact { 60.0 } else { fine.clamp(8.0, 200.0) }, fine.max(1e-3));
    let region = i.rings()?;
    let mut arcs = vec![];
    let cells = (0..i.count()?).map(|_| {
        let index = i.num()? as u32;
        if !exact {
            return Ok(Cell { index, rings: i.rings()? });
        }
        let l: Vec<Vec<[f64; 3]>> = (0..i.count()?).map(|_| (0..i.count()?).map(|_| Ok([i.num()?, i.num()?, i.num()?])).collect()).collect::<Result<_, String>>()?;
        arcs.push(l.iter().map(|r| r.iter().map(|p| p[2].clamp(-50.0, 50.0)).collect()).collect());
        Ok(Cell { index, rings: l.iter().map(|r| r.iter().map(|p| [p[0], p[1]]).collect()).collect() })
    }).collect::<Result<_, String>>()?;
    let d = Design { look, floor, amount, lift, highest, rise, mixed, tilt, bend, bent, across, wall, fine, inner, seed, w, h, region, cells };
    if what == 6.0 {
        return Ok(step(&flat::solid(&d, &arcs, "voronoi")?));
    }
    if exact {
        return answer(&flat::solid(&d, &arcs, "voronoi")?.mesh(error).0, what == 10.0, true);
    }
    answer(&build(&d)?, what == 2.0, false)
}
fn object(i: &mut In, what: u32) -> Result<Vec<u8>, String> {
    let kind = i.num()? as u32;
    let form = [i.num()?.clamp(0.02, 5.0), i.num()?.clamp(0.02, 5.0), i.num()?.clamp(-2.0, 2.0), i.num()?.clamp(-1.0, 5.0), i.num()?.clamp(0.0, 50.0), i.num()?.clamp(0.0, 1.0)];
    let (w, tall, open, bar, wall) = (i.num()?.clamp(5.0, 3000.0), i.num()?.clamp(2.0, 3000.0), i.num()? > 0.0, i.num()?.max(0.2), i.num()?.max(0.2));
    let (face, amount, round, error) = (i.num()? as u32, i.num()?, i.num()?.clamp(0.0, 1.0), i.num()?.max(1e-3));
    let gap = i.num()?.clamp(0.0, 100.0);
    let want = [None, Some(Kind::Net), Some(Kind::Double), Some(Kind::Foam)][(i.num()? as usize).min(3)];
    let cells = if i.num()? > 0.0 {
        Cells::Own(i.rings()?.concat())
    } else {
        Cells::Free { n: i.num()?.clamp(3.0, 2000.0) as usize, even: i.num()?.clamp(0.0, 20.0) as usize, small: i.num()?.clamp(-1.0, 1.0), seed: i.num()? as u32 }
    };
    let (kind2, n) = (i.num()? as u32, i.num()?);
    let n = if kind2 == 5 { n.clamp(0.02, 50.0) } else { n.round().clamp(2.0, 60.0) };
    let above = Shape { kind: kind2, n, strength: i.num()?.clamp(0.0, if kind2 == 5 { n.min(1.0) } else { 1.0 }), twist: i.num()?.clamp(-20.0, 20.0) };
    let across = i.num()?.clamp(0.0, 50.0) as usize;
    let rooms = if across > 0 {
        Some(Rooms { n: [across, i.num()?.clamp(1.0, 50.0) as usize], size: [i.num()?.clamp(1.0, 3000.0), i.num()?.clamp(1.0, 3000.0)], thick: i.num()?.clamp(0.4, 50.0), into: wall * 0.6, from: wall.max(1.2) * 0.5, to: i.num()?.clamp(wall.max(1.2), tall) })
    } else { None };
    if kind == 3 {
        let (n, even, seed) = match &cells {
            Cells::Free { n, even, seed, .. } => (*n, *even, *seed),
            Cells::Own(l) => (l.len(), 4, 1),
        };
        let sites = foam::spread(w / 2.0, n.clamp(12, 250), (1 + even * 3).min(20), seed);
        let solid = foam::ball(&foam::Ball { r: w / 2.0, sites, bar, skin: form[0], round, name: "voronoi".into() })?;
        return if what == 5 { Ok(step(&solid)) } else { answer(&solid.mesh(error).0, what == 4 || what == 8, what > 5) };
    }
    let line = (!above.is_round()).then(|| Outline::new(above));
    if line.is_some() && what == 5 {
        return Err("Only a round object has formulas for STEP so far. Save 3MF or STL, or choose Round under From above".into());
    }
    let rad = |z: f64| w / 2.0 * roll::profile(kind, z / tall, form);
    let bent = |m: Mesh| {
        let mut m = match &line { Some(l) => l.bend(&m, error, tall, &rad), None => m };
        if let Some(r) = rooms.as_ref().filter(|r| r.n != [1, 1]) { r.add(&mut m) }
        m
    };
    // how deep a wall can be that isn't round: its depth is measured at a right angle to the side
    let cap = line.as_ref().map_or(f64::MAX, |l| (0..200).map(|k| {
        let (a, b) = (rad(tall * k as f64 / 200.0), rad(tall * (k + 1) as f64 / 200.0));
        a.min(b) * l.most / ((b - a) * 200.0 / tall).hypot(1.0)
    }).fold(f64::MAX, f64::min));
    let job = roll::Job { kind, form, w, tall, open, bar, wall, face, amount, round, error, cells };
    if face != 0 && gap > 0.0 {
        return Err("Only an open net can be a double net".into());
    }
    let stl = what == 4 || what == 8;
    // the inside of a closed wall is only as exact as asked for in `exact.rs`
    if what != 5 && face != 0 && what < 5 {
        return answer(&bent(roll::build(&job)?.0), stl, false);
    }
    // the same cells as on the screen, now as faces and edges
    let (_, strip, s) = roll::rolled(&job);
    let sites = s.iter().map(|p| [p[0] / std::f64::consts::TAU, p[1] / strip.long]).collect();
    let e = Exact { kind, w, h: tall, form, open, sites, bar, wall, gap: 0.0, round, face, amount, name: "voronoi".into() };
    if face != 0 {
        let solid = exact::solid(&e)?;
        return if what == 5 { Ok(step(&solid)) } else { answer(&bent(solid.mesh(error).0), stl, what > 5) };
    }
    // one net, two nets or foam. One net alone is quicker in `roll.rs`, and as exact
    let most = foam::deepest(&e).min(cap) - 2.0 * wall;
    // how much of the whole thickness is behind the first net: one net only gets thicker, the others have a second one
    let first = |k: Kind| if k == Kind::Net { wall } else { 2.0 * wall };
    let spans = [Kind::Net, Kind::Double, Kind::Foam].map(|k| foam::limits(&e, k).ok().map(|l| (l.0, l.1.min(cap))).filter(|l| l.0 <= l.1).map(|l| (l.0 - first(k), l.1 - first(k))));
    let want = want.filter(|&k| spans[k as usize].is_some());
    let depth = want.map_or(2.0 * wall + gap.min(most), |k| first(k) + gap.min(spans[k as usize].unwrap().1));
    let (shape, became) = if gap == 0.0 && what != 5 && matches!(want, None | Some(Kind::Net)) {
        (roll::build(&job)?.0, Kind::Net)
    } else {
        let (solid, became) = foam::deep(&e, depth, match job.cells { Cells::Free { seed, .. } => seed, _ => 1 }, want)?;
        if what == 5 {
            return Ok(step(&solid));
        }
        (solid.mesh(error).0, became)
    };
    let mut o = answer(&bent(shape), stl, what > 5)?;
    if !stl {
        o.extend((became as u32).to_le_bytes());
        let spans = spans.iter().flat_map(|s| s.map_or([f64::NAN; 2], |s| [s.0, s.1]));
        for v in [foam::starts(&e) - 2.0 * wall, most].into_iter().chain(spans) {
            o.extend((v as f32).to_le_bytes());
        }
    }
    Ok(o)
}
/// A body of round parts, see `body.rs`: how far apart its points are, bar, wall, how open from 0 to 1, width of a cell or minus how many, round, seed,
/// then the parts: how many, and for each its soft joint, when it opens, hollow, colour, and 0 with a list of balls (x, y, z, radius) or
/// 1 with an egg (middle, half sizes, two directions). Then the spots (middle, radius, size, when they open), and the seeds with
/// a place of their own (from, direction), the eyes (from, direction, radius, how many cells around it, how far), and the disk (x, radius,
/// height). Out: a shape with open edges, then u32 how many openings, cells and separate pieces, and how much of the edge of the disk sticks out, in percent.
fn body(i: &mut In, stl: bool) -> Result<Vec<u8>, String> {
    use crate::body::{build, Body, Cone, Form, Part};
    fn p3(i: &mut In) -> Result<[f64; 3], String> { Ok([i.num()?, i.num()?, i.num()?]) }
    let (step, bar, wall, open, cell, round, seed) = (i.num()?.clamp(0.3, 10.0), i.num()?.clamp(0.4, 20.0), i.num()?.clamp(0.4, 20.0), i.num()?.clamp(0.0, 1.0), i.num()?, i.num()?.clamp(0.0, 1.0), i.num()? as u32);
    let cell = if cell < 0.0 { cell.clamp(-2000.0, -4.0) } else { cell.clamp(3.0, 100.0) };
    let parts = (0..i.count()?).map(|_| {
        let (soft, last, hollow, ink) = (i.num()?.max(0.01), i.num()?, i.num()? > 0.0, i.num()? as u32);
        let form = if i.num()? == 0.0 {
            let l = (0..i.count()?).map(|_| Ok([i.num()?, i.num()?, i.num()?, i.num()?.max(0.05)])).collect::<Result<Vec<_>, String>>()?;
            if l.len() < 2 { return Err("A line needs two balls".to_string()); }
            Form::Line(l.windows(2).map(|w| Cone::new(w[0], w[1])).collect())
        } else {
            let (c, r, u, v) = (p3(i)?, p3(i)?.map(|v| v.max(0.05)), p3(i)?, p3(i)?);
            Form::Egg(c, r, crate::body::frame(u, v))
        };
        Ok(Part { ball: form.ball(), form, soft, last, hollow, ink })
    }).collect::<Result<_, String>>()?;
    let spots = (0..i.count()?).map(|_| Ok((p3(i)?, i.num()?.max(0.1), i.num()?.clamp(0.2, 5.0), i.num()?))).collect::<Result<_, String>>()?;
    let aims = (0..i.count()?).map(|_| Ok((p3(i)?, p3(i)?))).collect::<Result<_, String>>()?;
    let eyes = (0..i.count()?).map(|_| Ok((p3(i)?, p3(i)?, i.num()?.max(0.2), i.num()?.clamp(0.0, 30.0) as usize, i.num()?))).collect::<Result<_, String>>()?;
    let disk = p3(i)?;
    let made = build(Body { parts, spots, aims, eyes, disk, bar, wall, open, cell, round, seed, step })?;
    let mut o = answer(&made.mesh, stl, true)?;
    if !stl {
        o.extend([made.openings as u32, made.cells as u32, made.pieces as u32, (made.bare * 100.0) as u32].iter().flat_map(|v| v.to_le_bytes()));
    }
    Ok(o)
}
fn step(s: &exact::Solid) -> Vec<u8> {
    let (f, n) = (s.step(), s.counts());
    let mut o = head(3, f.len(), n.faces, f.len());
    o[12..16].copy_from_slice(&(n.points as u32).to_le_bytes());
    o.extend(f);
    o
}
fn answer(m: &Mesh, stl: bool, count: bool) -> Result<Vec<u8>, String> {
    if stl {
        let (f, open) = (m.stl(), m.open_edges());
        let mut o = head(2, f.len(), open, f.len());
        o.extend(f);
        return Ok(o);
    }
    let mut o = head(1, m.pos.len() / 3, m.idx.len() / 3, m.pos.len() * 4 + m.nor.len() + m.idx.len() * 4 + m.runs.len() * 8);
    o[12..16].copy_from_slice(&(m.runs.len() as u32).to_le_bytes());
    m.pos.iter().for_each(|v| o.extend(v.to_le_bytes()));
    o.extend(m.nor.iter().map(|&v| v as u8));
    m.idx.iter().chain(m.runs.iter().flatten()).for_each(|v| o.extend(v.to_le_bytes()));
    if count {
        o.extend((m.open_edges() as u32).to_le_bytes());
    }
    Ok(o)
}
pub fn run(job: &[u8]) -> Vec<u8> {
    work(job).unwrap_or_else(|e| {
        let mut o = head(0, e.len(), 0, e.len());
        o.extend(e.as_bytes());
        o
    })
}
