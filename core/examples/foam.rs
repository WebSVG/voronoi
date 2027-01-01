//! Writes balls of foam as STEP and STL, to open them elsewhere: cargo run --release --example foam -- <folder>
use voronoi_core::foam::{ball, spread, Ball};
fn main() {
    let dir = std::env::args().nth(1).expect("a folder");
    for (r, n, bar, skin) in [(35.0, 60, 2.4, 1.4), (40.0, 25, 2.4, 2.0), (50.0, 220, 2.0, 1.6)] {
        let t = std::time::Instant::now();
        let s = ball(&Ball { r, sites: spread(r, n, 12, 5), bar, skin, round: 0.6, name: "foam ball".into() }).unwrap();
        let t1 = t.elapsed();
        let (f, c) = (s.step(), s.counts());
        let t2 = t.elapsed();
        let (m, found) = s.mesh(0.05);
        println!("ball-{n}: {} windows inside, {} outside, {} faces, STEP {} kB, {} triangles, error {:.3}, {} open edges; {t1:?} solid, {t2:?} with STEP, {:?} with mesh", s.windows, s.openings, c.faces, f.len() / 1000, m.idx.len() / 3, found.error, m.open_edges(), t.elapsed());
        std::fs::write(format!("{dir}/ball-{n}.step"), f).unwrap();
        std::fs::write(format!("{dir}/ball-{n}.stl"), m.stl()).unwrap();
    }
}
