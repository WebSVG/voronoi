//! Exact nets in many mixes: each one is closed, right side out, and nowhere further off than asked.
use voronoi_core::{exact::{solid, Exact}, roll, Mesh};
/// places spread evenly, without a rule of the page
fn sites(n: usize, seed: u32) -> Vec<[f64; 2]> {
    let (mut a, mut out) = (seed.wrapping_mul(2654435761) | 1, Vec::<[f64; 2]>::new());
    let mut next = || { a ^= a << 13; a ^= a >> 17; a ^= a << 5; a as f64 / 4294967296.0 };
    while out.len() < n {
        let best = (0..12).map(|_| [next(), next()]).map(|p| (out.iter().map(|q| { let x = (q[0] - p[0]).abs(); (x.min(1.0 - x) * 1.6).hypot(q[1] - p[1]) }).fold(9.0, f64::min), p)).max_by(|a, b| a.0.total_cmp(&b.0)).unwrap();
        out.push(best.1);
    }
    out
}
fn volume(m: &Mesh) -> f64 {
    m.idx.chunks_exact(3).map(|t| {
        let p = [0, 1, 2].map(|k| [0, 1, 2].map(|e| m.pos[t[k] as usize * 3 + e] as f64));
        (p[0][0] * (p[1][1] * p[2][2] - p[1][2] * p[2][1]) - p[0][1] * (p[1][0] * p[2][2] - p[1][2] * p[2][0]) + p[0][2] * (p[1][0] * p[2][1] - p[1][1] * p[2][0])) / 6.0
    }).sum()
}
const SHAPES: [(&str, u32, f64, f64, [f64; 3], bool); 7] = [
    ("vase", 1, 84.0, 124.0, [0.72, 0.36, 0.34], false),
    ("narrow vase", 1, 60.0, 200.0, [0.5, 0.3, 0.6], false),
    ("lamp", 2, 120.0, 100.0, [1.0, 0.5, 0.0], true),
    ("round lamp", 2, 100.0, 96.0, [0.46, 0.46, 0.54], true),
    ("pot", 0, 80.0, 95.0, [0.93, 1.0, 0.0], false),
    ("wide pot", 0, 130.0, 52.0, [0.45, 1.0, 0.2], false),
    ("ring", 0, 69.0, 24.0, [1.0, 1.0, 0.0], true),
];
fn mixes(only: usize) {
    let (mut n, mut bad) = (0, vec![]);
    for (name, kind, w, h, form, open) in [SHAPES[only]] {
        for count in [8, 30, 120, 400] {
            for (bar, wall, gap, round) in [(2.8, 2.4, 0.0, 0.6), (1.2, 1.0, 0.0, 0.0), (5.0, 2.0, 0.0, 1.0), (2.8, 2.0, 3.0, 0.6), (1.6, 1.2, 1.0, 0.0), (3.5, 1.5, 7.0, 1.0)] {
                for seed in 1..if count > 100 { 3 } else { 4 } {
                    let what = format!("{name}, {count} cells, bar {bar}, wall {wall}, gap {gap}, round {round}, seed {seed}");
                    let s = match solid(&Exact { kind, w, h, form: voronoi_core::roll::form(&form), open, sites: sites(count, seed), bar, wall, gap, round, face: 0, amount: 0.0, name: "test".into() }) {
                        Ok(s) => s,
                        Err(e) if e.contains("too thick") => continue,
                        Err(e) => { bad.push(format!("{what}: {e}")); continue }
                    };
                    for err in [0.2, 0.03] {
                        let (m, f) = s.mesh(err);
                        let (open, v) = (m.open_edges(), volume(&m));
                        n += 1;
                        if open > 0 || v <= 0.0 || f.error > err || m.pos.iter().any(|v| !v.is_finite()) {
                            bad.push(format!("{what}, error {err}: {open} open edges, {v:.0} mm3, found {:.4}", f.error));
                        }
                    }
                }
            }
        }
    }
    bad.iter().for_each(|b| println!("{b}"));
    assert!(bad.is_empty(), "{} of {n} are wrong", bad.len());
}
#[test]
fn vase() {
    mixes(0);
}
#[test]
fn narrow_vase() {
    mixes(1);
}
#[test]
fn lamp() {
    mixes(2);
}
#[test]
fn round_lamp() {
    mixes(3);
}
#[test]
fn pot() {
    mixes(4);
}
#[test]
fn wide_pot() {
    mixes(5);
}
#[test]
fn ring() {
    mixes(6);
}
/// without a gap it is the same object as in `roll.rs`, and one that is asked for more exactly comes closer to the formulas
#[test]
fn same_as_the_skin() {
    for (name, kind, w, h, form, open) in SHAPES {
        for (bar, wall, round, face, amount) in [(2.8, 2.4, 0.6, 0, 0.0), (1.2, 1.0, 0.0, 0, 0.0), (5.0, 3.0, 1.0, 0, 0.0), (1.4, 2.4, 0.6, 1, 3.4), (2.0, 2.0, 0.0, 2, 2.5), (3.0, 3.0, 1.0, 3, 2.0)] {
            for (n, small, seed) in [(40, 0.0, 1), (150, 0.7, 2), (90, -0.7, 3)] {
                let job = |cells| roll::Job { kind, form: voronoi_core::roll::form(&form), w, tall: h, open, bar, wall, face, amount, round, error: if face > 0 { 0.03 } else { 0.01 }, cells };
                let j = job(roll::Cells::Free { n, even: 4, small, seed });
                let (_, strip, s) = roll::rolled(&j);
                let sites: Vec<[f64; 2]> = s.iter().map(|p| [p[0] / std::f64::consts::TAU, p[1] / strip.long]).collect();
                let a = roll::build(&j).unwrap().0;
                let b = solid(&Exact { kind, w, h, form: voronoi_core::roll::form(&form), open, sites, bar, wall, gap: 0.0, round, face, amount, name: "test".into() }).unwrap().mesh(if face > 0 { 0.03 } else { 0.01 }).0;
                let (va, vb) = (volume(&a), volume(&b));
                // a closed inside has one large triangle for each side of a cell there, which makes it a little thicker
                assert!((va / vb - 1.0).abs() < if face > 0 { 6.0 / n as f64 } else { 2e-3 }, "{name}, {n} cells, bar {bar}, surface {face}: {va} and {vb} mm3");
                let size = |m: &Mesh| [0, 1, 2].map(|k| m.pos.iter().skip(k).step_by(3).fold([f32::MAX, f32::MIN], |r, &v| [r[0].min(v), r[1].max(v)]));
                for (p, q) in size(&a).iter().flatten().zip(size(&b).iter().flatten()) {
                    assert!((p - q).abs() < 0.05, "{name}, {n} cells, bar {bar}, surface {face}: reaches {p} and {q}");
                }
            }
        }
    }
}
/// regular patterns, where four cells meet in one point or sides lie exactly on the seam, and sizes from one end of their range to the other
#[test]
fn regular_and_wild() {
    let (mut next, mut bad, mut told) = ({ let mut a = 7u32; move || { a ^= a << 13; a ^= a >> 17; a ^= a << 5; a as f64 / 4294967296.0 } }, vec![], 0);
    for i in 0..240 {
        let (name, kind, w, h, form, open) = SHAPES[i % 7];
        let (cols, rows) = (3 + (next() * 20.0) as usize, 2 + (next() * 14.0) as usize);
        let sites: Vec<[f64; 2]> = match i % 4 {
            0 => (0..cols * rows).map(|k| [(k % cols) as f64 / cols as f64, ((k / cols) as f64 + 0.5) / rows as f64]).collect(),
            1 => (0..cols * rows).map(|k| [((k % cols) as f64 + (k / cols % 2) as f64 / 2.0) / cols as f64, ((k / cols) as f64 + 0.5) / rows as f64]).collect(),
            _ => sites(3 + (next() * 300.0) as usize, i as u32 + 9),
        };
        let (bar, wall, gap, round) = (0.3 + 8.0 * next() * next(), 0.8 + 6.0 * next() * next(), if i % 3 == 0 { 0.0 } else { 20.0 * next() * next() }, next());
        let (face, amount) = if gap > 0.0 { (0, 0.0) } else { (i as u32 / 3 % 4, 0.2 + 6.0 * next()) };
        let what = format!("{i}: {name}, {} cells, bar {bar:.2}, wall {wall:.2}, gap {gap:.2}, round {round:.2}, surface {face} by {amount:.1}", sites.len());
        match solid(&Exact { kind, w, h, form: voronoi_core::roll::form(&form), open, sites, bar, wall, gap, round, face, amount, name: "test".into() }) {
            Err(e) if e.contains("too thick") => told += 1,
            Err(e) => bad.push(format!("{what}: {e}")),
            Ok(s) => {
                let (m, f) = s.mesh(0.05);
                if m.open_edges() > 0 || volume(&m) <= 0.0 || f.error > 0.05 {
                    bad.push(format!("{what}: {} open edges, {:.0} mm3, found {:.3}", m.open_edges(), volume(&m), f.error));
                }
            }
        }
    }
    println!("{told} were too thick for their object");
    bad.iter().for_each(|b| println!("{b}"));
    assert!(bad.is_empty(), "{} are wrong", bad.len());
}
/// how many triangles and how long, next to `roll.rs`: cargo test --release --test exact speed -- --nocapture --ignored
#[test]
#[ignore]
fn speed() {
    for error in [0.2, 0.05, 0.01] {
        let (w, h, form) = (84.0, 124.0, [0.72, 0.36, 0.34]);
        let j = roll::Job { kind: 1, form: voronoi_core::roll::form(&form), w, tall: h, open: false, bar: 2.8, wall: 2.4, face: 0, amount: 0.0, round: 0.6, error, cells: roll::Cells::Free { n: 150, even: 4, small: 0.0, seed: 1 } };
        let t = std::time::Instant::now();
        let a = roll::build(&j).unwrap().0;
        println!("{error} mm, roll.rs: {} triangles, {:?}", a.idx.len() / 3, t.elapsed());
        let (_, strip, s) = roll::rolled(&j);
        for gap in [0.0, 5.0] {
            let sites = s.iter().map(|p| [p[0] / std::f64::consts::TAU, p[1] / strip.long]).collect();
            let t = std::time::Instant::now();
            let m = solid(&Exact { kind: 1, w, h, form: voronoi_core::roll::form(&form), open: false, sites, bar: 2.8, wall: 2.4, gap, round: 0.6, face: 0, amount: 0.0, name: "test".into() }).unwrap().mesh(error).0;
            println!("{error} mm, gap {gap}: {} triangles, {:?}", m.idx.len() / 3, t.elapsed());
        }
    }
}
