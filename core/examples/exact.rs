//! Writes exact nets as STEP and STL, to open them elsewhere: cargo run --release --example exact -- <folder>
use voronoi_core::{exact::{solid, Exact}, roll::{rolled, Cells, Job}};
fn main() {
    let dir = std::env::args().nth(1).expect("a folder");
    for (name, kind, w, h, form, open, n) in [("vase", 1, 84.0, 124.0, [0.72, 0.36, 0.34], false, 150), ("lamp", 2, 120.0, 100.0, [1.0, 0.5, 0.0], true, 90), ("squares", 1, 84.0, 124.0, [0.72, 0.36, 0.34], false, 0)] {
        for (gap, face, amount, look) in [(0.0, 0, 0.0, "single"), (5.0, 0, 0.0, "double"), (0.0, 1, 3.4, "pebbles"), (0.0, 2, 2.5, "raised"), (0.0, 3, 1.9, "hollows")] {
            let wall = if gap > 0.0 { 2.0 } else { 2.4 };
            let cells = if n > 0 { Cells::Free { n, even: 4, small: 0.0, seed: 1 } } else { Cells::Own((0..180).map(|k| [(k % 15) as f64 / 15.0, ((k / 15) as f64 + 0.5) / 12.0]).collect()) };
            let (_, strip, s) = rolled(&Job { kind, form, w, tall: h, open, bar: 2.8, wall, face: 0, amount: 0.0, round: 0.6, error: 0.05, cells });
            let sites = s.iter().map(|p| [p[0] / std::f64::consts::TAU, p[1] / strip.long]).collect();
            let t = std::time::Instant::now();
            let s = solid(&Exact { kind, w, h, form, open, sites, bar: 2.8, wall, gap, round: 0.6, face, amount, name: name.into() }).unwrap();
            let (t1, f) = (t.elapsed(), s.step());
            let t2 = t.elapsed();
            let (m, found) = s.mesh(0.05);
            let t3 = t.elapsed();
            let fine = s.mesh(0.01).0;
            let name = format!("{name}-{}", look);
            let volume = |m: &voronoi_core::Mesh| -> f64 { m.idx.chunks_exact(3).map(|t| { let p = [0, 1, 2].map(|k| { let i = t[k] as usize * 3; [0, 1, 2].map(|e| m.pos[i + e] as f64) }); (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6.0 }).sum() };
            println!("{name}: {} openings, {} windows, {} faces, STEP {} kB, {} triangles, {} points, error {:.4}, {} open edges, {:.1} mm3, {:.1} when fine; {t1:?} solid, {t2:?} with STEP, {:?} with mesh", s.openings, s.windows, s.faces.len(), f.len() / 1000, m.idx.len() / 3, found.points, found.error, m.open_edges(), volume(&m), volume(&fine), t3);
            std::fs::write(format!("{dir}/{name}.step"), f).unwrap();
            std::fs::write(format!("{dir}/{name}.stl"), m.stl()).unwrap();
        }
    }
}
