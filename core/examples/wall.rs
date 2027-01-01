//! Walks from a net to foam, and writes some steps as STEP and STL: cargo run --release --example wall -- <folder>
use voronoi_core::{exact::Exact, foam::{deep, limits, starts, Kind}, roll::{rolled, Cells, Job}, Mesh};
fn volume(m: &Mesh) -> f64 {
    m.idx.chunks_exact(3).map(|t| { let p = [0, 1, 2].map(|k| { let i = t[k] as usize * 3; [0, 1, 2].map(|e| m.pos[i + e] as f64) }); (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6.0 }).sum()
}
fn main() {
    let dir = std::env::args().nth(1).expect("a folder");
    for (name, kind, w, h, form, open, n) in [("vase", 1, 84.0, 124.0, [0.72, 0.5, 0.34], false, 250), ("lamp", 2, 120.0, 100.0, [1.0, 0.5, 0.0], true, 150)] {
        let (_, strip, s) = rolled(&Job { kind, form, w, tall: h, open, bar: 2.0, wall: 1.6, face: 0, amount: 0.0, round: 0.6, error: 0.05, cells: Cells::Free { n, even: 4, small: 0.0, seed: 1 } });
        let e = Exact { kind, w, h, form, open, sites: s.iter().map(|p| [p[0] / std::f64::consts::TAU, p[1] / strip.long]).collect(), bar: 2.0, wall: 1.6, gap: 0.0, round: 0.6, face: 0, amount: 0.0, name: name.into() };
        println!("{name}: foam from {:.1} mm", starts(&e));
        for want in [Kind::Net, Kind::Double, Kind::Foam] {
            let (least, most) = limits(&e, want).unwrap();
            println!("  {want:?} from {least:.1} to {most:.1} mm");
            let depth = if want == Kind::Foam { least } else { 10.0 };
            let t = std::time::Instant::now();
            let s = deep(&e, depth, 1, Some(want)).unwrap().0;
            let m = s.mesh(0.2).0;
            println!("    at {depth:.1} mm {:.1} cm3, {:?}", volume(&m) / 1000.0, t.elapsed());
            std::fs::write(format!("{dir}/{name}-{want:?}.step"), s.step()).unwrap();
            std::fs::write(format!("{dir}/{name}-{want:?}.stl"), s.mesh(0.1).0.stl()).unwrap();
        }
        for depth in [1.6, 6.0, 9.0, 9.3, 10.0, 11.0, 12.0, 14.0, 17.0] {
            let t = std::time::Instant::now();
            match deep(&e, depth, 1, None) {
                Err(e) => println!("  {depth}: {e}"),
                Ok((s, k)) => {
                    let t1 = t.elapsed();
                    let (m, f) = s.mesh(0.2);
                    let t2 = t.elapsed();
                    println!("  {depth} mm, {k:?}: {:.1} cm3, {} openings, {} windows, {} faces, {} triangles, error {:.2}, {} open edges, solid {t1:?}, with mesh {t2:?}", volume(&m) / 1000.0, s.openings, s.windows, s.faces.len(), m.idx.len() / 3, f.error, m.open_edges());
                    if [1.6, 9.0, 10.0, 14.0].contains(&depth) {
                        std::fs::write(format!("{dir}/{name}-{depth}.step"), s.step()).unwrap();
                        std::fs::write(format!("{dir}/{name}-{depth}.stl"), s.mesh(0.1).0.stl()).unwrap();
                    }
                }
            }
        }
    }
}
