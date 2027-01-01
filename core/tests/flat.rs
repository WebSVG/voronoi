//! Exact flat pieces in many mixes: closed, right side out, as exact as asked, and the same as `height::build`.
use voronoi_core::{flat::solid, height::{build, Bend, Cell, Design, Highest, Look, Tilt}, Mesh};
type P = [f64; 2];
fn volume(m: &Mesh) -> f64 {
    m.idx.chunks_exact(3).map(|t| {
        let p = [0, 1, 2].map(|k| [0, 1, 2].map(|e| m.pos[t[k] as usize * 3 + e] as f64));
        (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6.0
    }).sum()
}
/// how high it is, and how wide
fn size(m: &Mesh) -> [f32; 3] {
    [0, 1, 2].map(|k| m.pos.iter().skip(k).step_by(3).fold([f32::MAX, f32::MIN], |r, &v| [r[0].min(v), r[1].max(v)])).map(|r| r[1] - r[0])
}
fn oval(c: P, r: P, n: usize) -> Vec<P> {
    (0..n).map(|k| k as f64 / n as f64 * std::f64::consts::TAU).map(|a| [c[0] + r[0] * a.cos(), c[1] + r[1] * a.sin()]).collect()
}
/// A drawing with cells in rows. Every cell has round corners of its own radius, as arcs, or as points if `arcs` is false
fn drawing(w: f64, h: f64, n: usize, round: bool) -> (Design, Vec<Vec<Vec<f64>>>) {
    let (rim, step) = (4.0, (w - 8.0) / n as f64);
    let (mut cells, mut arcs) = (vec![], vec![]);
    for j in 0..((h - 8.0) / step) as usize {
        for i in 0..n {
            let (x, y) = (rim + step * i as f64 + 0.7, rim + step * j as f64 + 0.7);
            let s = step - 1.4;
            if round && ((x + s / 2.0 - w / 2.0) / (w / 2.0)).hypot((y + s / 2.0 - h / 2.0) / (h / 2.0)) > 1.0 - (s * 0.8 + rim) / w.min(h) * 2.0 {
                continue;
            }
            let r = s * [0.0, 0.1, 0.3, 0.45][(i + j) % 4];
            // from the lower left corner around, in the directions of the page
            let l: Vec<P> = vec![[x + r, y], [x + s - r, y], [x + s, y + r], [x + s, y + s - r], [x + s - r, y + s], [x + r, y + s], [x, y + s - r], [x, y + r]];
            let t = if r > 0.0 { (std::f64::consts::PI / 8.0).tan() } else { 0.0 };
            arcs.push(vec![(0..8).map(|k| if k % 2 == 1 { t } else { 0.0 }).collect()]);
            cells.push(Cell { index: cells.len() as u32, rings: vec![l] });
        }
    }
    let (region, inner) = if round { (oval([w / 2.0, h / 2.0], [w / 2.0, h / 2.0], 200), oval([w / 2.0, h / 2.0], [w / 2.0 - 2.0, h / 2.0 - 2.0], 200)) } else { (vec![[0.0, 0.0], [w, 0.0], [w, h], [0.0, h]], vec![[2.0, 2.0], [w - 2.0, 2.0], [w - 2.0, h - 2.0], [2.0, h - 2.0]]) };
    (Design { look: Look::Raised, floor: 2.0, amount: 4.0, lift: 0.0, highest: Highest::Level, rise: 0.0, mixed: 0.0, tilt: Tilt::Out, bend: Bend::None, bent: 0.0, across: false, wall: 0.0, fine: 200.0, inner: vec![inner], seed: 3, w, h, region: vec![region], cells }, arcs)
}
/// the same with points instead of arcs, for the other way to build it
fn points(d: &mut Design, arcs: &[Vec<Vec<f64>>]) {
    for (c, a) in d.cells.iter_mut().zip(arcs) {
        for (r, a) in c.rings.iter_mut().zip(a) {
            *r = (0..r.len()).flat_map(|k| {
                let (p, q, t) = (r[k], r[(k + 1) % r.len()], a[k]);
                let n = if t == 0.0 { 1 } else { 12 };
                let half = 2.0 * t.atan();
                (0..n).map(move |i| {
                    if i == 0 { return p; }
                    let f = 0.5 / half.tan();
                    let c = [(p[0] + q[0]) / 2.0 - (q[1] - p[1]) * f, (p[1] + q[1]) / 2.0 + (q[0] - p[0]) * f];
                    let (s, k) = (2.0 * half * i as f64 / n as f64).sin_cos();
                    let v = [p[0] - c[0], p[1] - c[1]];
                    [c[0] + v[0] * k - v[1] * s, c[1] + v[0] * s + v[1] * k]
                })
            }).collect();
        }
    }
}
const LOOKS: [Look; 5] = [Look::Raised, Look::Skyline, Look::Pebbles, Look::Facets, Look::Hollows];
fn all(bends: &[Bend], highest: &[Highest]) {
    let (mut n, mut bad) = (0, vec![]);
    for look in LOOKS {
        for &bend in bends {
            for &high in highest {
                for (round, w, h, floor, wall) in [(false, 90.0, 60.0, 2.0, 0.0), (true, 100.0, 100.0, 0.0, 0.0), (true, 120.0, 70.0, 1.5, 5.0)] {
                    let rise = if high == Highest::Level { 0.0 } else { 9.0 };
                    let make = || { let (d, a) = drawing(w, h, 8, round); (Design { look, bend, highest: high, rise, floor, wall, bent: 18.0, ..d }, a) };
                    let what = format!("{look:?}, {bend:?}, {high:?}, {w} x {h}, floor {floor}, rim {wall}");
                    let (d, arcs) = make();
                    let s = match solid(&d, &arcs, "test") {
                        Ok(s) => s,
                        Err(e) if e.contains("this climb") && high == Highest::Inside && matches!(look, Look::Raised | Look::Hollows) => continue,
                        Err(e) => { bad.push(format!("{what}: {e}")); continue }
                    };
                    let (m, f) = s.mesh(0.04);
                    let (mut d, arcs) = make();
                    points(&mut d, &arcs);
                    let b = build(&d).unwrap();
                    let (va, vb, sa, sb) = (volume(&m), volume(&b), size(&m), size(&b));
                    n += 1;
                    if m.open_edges() > 0 || f.error > 0.04 || (va / vb - 1.0).abs() > 0.012 || (0..3).any(|k| (sa[k] - sb[k]).abs() > 0.25) {
                        bad.push(format!("{what}: {} open edges, error {:.3}, {va:.0} and {vb:.0} mm3, {sa:?} and {sb:?}", m.open_edges(), f.error));
                    }
                }
            }
        }
    }
    bad.iter().for_each(|b| println!("{b}"));
    assert!(bad.is_empty(), "{} of {n} are wrong", bad.len());
}
#[test]
fn level() {
    all(&[Bend::None], &[Highest::Level, Highest::Middle, Highest::Side, Highest::Hills, Highest::Chance]);
}
#[test]
fn inside() {
    all(&[Bend::None, Bend::Bowl], &[Highest::Inside]);
}
#[test]
fn bent() {
    all(&[Bend::Bowl, Bend::Dome, Bend::Arch, Bend::Fold, Bend::Wave], &[Highest::Level, Highest::Edge]);
}
#[test]
fn round_outlines_are_arcs() {
    let (d, a) = drawing(100.0, 100.0, 8, true);
    let s = solid(&d, &a, "test").unwrap();
    let (cells, top) = (d.cells.len(), 1);
    // the outline has a few round walls, not one for each of its 200 points, and a cell has at most 8 walls and a floor
    assert!(s.faces.len() <= cells * 9 + 2 * top + 8, "{} faces for {cells} cells", s.faces.len());
}
