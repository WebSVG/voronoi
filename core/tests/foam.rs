//! Foam in many mixes: closed, right side out, as exact as asked, and as heavy as a count of places in the material says.
use voronoi_core::{foam::{ball, spread, Ball}, Mesh};
fn volume(m: &Mesh) -> f64 {
    m.idx.chunks_exact(3).map(|t| {
        let p = [0, 1, 2].map(|k| [0, 1, 2].map(|e| m.pos[t[k] as usize * 3 + e] as f64));
        (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6.0
    }).sum()
}
#[test]
fn many_balls() {
    let (mut bad, mut n, mut told) = (vec![], 0, 0);
    for (r, bar, skin, round) in [(35.0, 2.4, 1.4, 0.6), (40.0, 1.6, 2.0, 0.0), (25.0, 3.0, 3.0, 1.0), (60.0, 2.0, 1.2, 0.8), (35.0, 1.2, 1.2, 1.0)] {
        for count in [5, 12, 30, 60, 250] {
            for seed in 1..9 {
                let what = format!("r {r}, {count} cells, bar {bar}, skin {skin}, round {round}, seed {seed}");
                let s = match ball(&Ball { r, sites: spread(r, count, 12, seed), bar, skin, round, name: "test".into() }) {
                    Ok(s) => s,
                    Err(e) if e.contains("No cell is open") => { told += 1; continue }
                    Err(e) => { bad.push(format!("{what}: {e}")); continue }
                };
                let (m, f) = s.mesh(0.05);
                n += 1;
                let (v, all) = (volume(&m), 4.0 / 3.0 * std::f64::consts::PI * r * r * r);
                let wide = m.pos.iter().fold(0.0f32, |a, v| a.max(v.abs())) as f64;
                if m.open_edges() > 0 || f.error > 0.05 || v < all * 0.02 || v > all * 0.98 || wide > r + 1e-3 || wide < r * 0.97 {
                    bad.push(format!("{what}: {} open edges, error {:.3}, {v:.0} of {all:.0} mm3, {wide:.2} wide", m.open_edges(), f.error));
                }
            }
        }
    }
    bad.iter().for_each(|b| println!("{b}"));
    println!("{n} balls, {told} without an open cell");
    assert!(bad.is_empty(), "{} of {n} are wrong", bad.len());
}
/// a line through the ball goes in and out of the material in turns, so no part of the surface cuts through another
#[test]
fn nothing_overlaps() {
    let mut a = 77u32;
    let mut next = || { a ^= a << 13; a ^= a >> 17; a ^= a << 5; a as f64 / 4294967296.0 };
    for (r, count, bar, skin, seed) in [(35.0, 60, 2.4, 1.4, 5), (40.0, 30, 1.6, 2.0, 1), (25.0, 12, 3.0, 3.0, 2), (40.0, 150, 1.6, 2.5, 3)] {
        let m = ball(&Ball { r, sites: spread(r, count, 12, seed), bar, skin, round: 0.5, name: "test".into() }).unwrap().mesh(0.05).0;
        let at = |i: u32| [0, 1, 2].map(|e| m.pos[i as usize * 3 + e] as f64);
        for _ in 0..400 {
            let (x, y) = ((next() * 2.0 - 1.0) * r, (next() * 2.0 - 1.0) * r);
            let mut hits: Vec<(f64, i32)> = m.idx.chunks_exact(3).filter_map(|t| {
                let (p, q, s) = (at(t[0]), at(t[1]), at(t[2]));
                let side = |a: [f64; 3], b: [f64; 3]| (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
                let (u, v, w) = (side(q, s), side(s, p), side(p, q));
                let all = u + v + w;
                let inside = (u > 0.0 && v > 0.0 && w > 0.0) || (u < 0.0 && v < 0.0 && w < 0.0);
                inside.then(|| ((p[2] * u + q[2] * v + s[2] * w) / all, if all > 0.0 { -1 } else { 1 }))
            }).collect();
            hits.sort_by(|a, b| a.0.total_cmp(&b.0));
            let mut deep = 0;
            for (k, h) in hits.iter().enumerate() {
                deep += h.1;
                let thin = hits.get(k + 1).is_some_and(|n| n.0 - h.0 < 1e-4);
                assert!(deep == 0 || deep == 1 || thin, "{count} cells: {deep} deep at {x:.3}, {y:.3}, {:.3}", h.0);
            }
            assert_eq!(deep, 0);
        }
    }
}
