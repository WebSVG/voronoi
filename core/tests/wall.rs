//! One wall from a net to foam, in many mixes: closed, right side out, as exact as asked, and the same cells outside.
use voronoi_core::{exact::Exact, foam::{deep, deepest, limits, starts, Kind}, Mesh};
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
/// places in rows, every second one moved by half, or not
fn rows(wide: usize, high: usize, moved: f64) -> Vec<[f64; 2]> {
    (0..wide * high).map(|i| [((i % wide) as f64 + (i / wide % 2) as f64 * moved) / wide as f64, ((i / wide) as f64 + 0.5) / high as f64]).collect()
}
/// every kind that was asked for, between its limits
fn kinds(only: usize) {
    let (mut n, mut bad, mut told) = (0, vec![], std::collections::BTreeMap::<String, usize>::new());
    let (name, kind, w, h, form, open) = SHAPES[only];
    for (cells, l) in [("5", sites(5, 1)), ("12", sites(12, 1)), ("60", sites(60, 2)), ("250", sites(250, 4)), ("honeycomb", rows(14, 10, 0.5)), ("squares", rows(12, 8, 0.0))] {
        for (bar, wall, round) in [(2.0, 1.6, 0.6), (1.2, 1.0, 0.0), (4.0, 2.0, 1.0), (1.2, 3.0, 0.3)] {
            let e = Exact { kind, w, h, form, open, sites: l.clone(), bar, wall, gap: 0.0, round, face: 0, amount: 0.0, name: "test".into() };
            for want in [Kind::Net, Kind::Double, Kind::Foam] {
                let (least, most) = match limits(&e, want) {
                    Ok(l) => l,
                    Err(m) => { *told.entry(format!("{want:?}: {m}")).or_default() += 1; continue }
                };
                let mut before = (0.0, 0.0);
                // both sides of the depth where foam stops being pressed together
                let full = starts(&e) * 1.2;
                let mut depths = [least, least * 0.8 + most * 0.2, (least + most) / 2.0, full - 1e-3, full + 1e-3, most];
                depths.sort_by(f64::total_cmp);
                for depth in depths {
                    if depth > most || depth < least {
                        continue;
                    }
                    let what = format!("{name}, {cells} cells, bar {bar}, wall {wall}, round {round}, {want:?}, depth {depth:.2} of {least:.1} to {most:.1}");
                    n += 1;
                    let (s, got) = match deep(&e, depth, 1, Some(want)) {
                        Ok(s) => s,
                        Err(e) => { bad.push(format!("{what}: {e}")); continue }
                    };
                    let (m, f) = s.mesh(0.15);
                    let v = volume(&m);
                    let jump = want == Kind::Foam && depth - before.0 < 0.01 && (v / before.1 - 1.0).abs() > 0.02;
                    if m.open_edges() > 0 || v <= 0.0 || f.error > 0.15 || got != want || jump {
                        bad.push(format!("{what}: {got:?}, {} open edges, {v:.0} mm3 after {:.0}, error {:.3}", m.open_edges(), before.1, f.error));
                    }
                    before = (depth, v);
                }
            }
        }
    }
    bad.iter().for_each(|b| println!("{b}"));
    println!("{name}: {n} walls, {told:?}");
    assert!(bad.is_empty(), "{} of {n} are wrong", bad.len());
}
fn mixes(only: usize) {
    let (mut n, mut bad, mut told) = (0, vec![], std::collections::BTreeMap::<String, usize>::new());
    let (name, kind, w, h, form, open) = SHAPES[only];
    for (cells, l) in [("12", sites(12, 1)), ("40", sites(40, 2)), ("150", sites(150, 3)), ("300", sites(300, 4)), ("honeycomb", rows(14, 10, 0.5)), ("squares", rows(12, 8, 0.0))] {
        for (bar, wall, round) in [(2.0, 1.6, 0.6), (1.2, 1.0, 0.0), (4.0, 2.0, 1.0)] {
            let e = Exact { kind, w, h, form, open, sites: l.clone(), bar, wall, gap: 0.0, round, face: 0, amount: 0.0, name: "test".into() };
            let (from, most) = (starts(&e), deepest(&e));
            for depth in [from - 0.2, from + 0.1, from * 1.15, from * 1.5, from * 2.0, most] {
                if depth > most {
                    continue;
                }
                let what = format!("{name}, {cells} cells, bar {bar}, wall {wall}, round {round}, depth {depth:.2}");
                let (s, kind) = match deep(&e, depth, 1, None) {
                    Ok(s) => s,
                    Err(e) => {
                        if e.contains("close") { bad.push(format!("{what}: {e}")) }
                        *told.entry(e).or_default() += 1;
                        continue
                    }
                };
                let (m, f) = s.mesh(0.1);
                n += 1;
                let v = volume(&m);
                if m.open_edges() > 0 || v <= 0.0 || f.error > 0.1 || m.pos.iter().any(|v| !v.is_finite()) || (kind == Kind::Foam && depth < from) {
                    bad.push(format!("{what}: {kind:?}, {} open edges, {v:.0} mm3, error {:.3}", m.open_edges(), f.error));
                }
            }
        }
    }
    bad.iter().for_each(|b| println!("{b}"));
    println!("{name}: {n} walls, {told:?}");
    assert!(bad.is_empty(), "{} of {n} are wrong", bad.len());
}
#[test]
fn vase() {
    mixes(0);
}
#[test]
fn vase_kinds() {
    kinds(0);
}
#[test]
fn narrow_vase() {
    mixes(1);
}
#[test]
fn narrow_vase_kinds() {
    kinds(1);
}
#[test]
fn lamp() {
    mixes(2);
}
#[test]
fn lamp_kinds() {
    kinds(2);
}
#[test]
fn round_lamp() {
    mixes(3);
}
#[test]
fn round_lamp_kinds() {
    kinds(3);
}
#[test]
fn pot() {
    mixes(4);
}
#[test]
fn pot_kinds() {
    kinds(4);
}
#[test]
fn wide_pot() {
    mixes(5);
}
#[test]
fn wide_pot_kinds() {
    kinds(5);
}
#[test]
fn ring() {
    mixes(6);
}
#[test]
fn ring_kinds() {
    kinds(6);
}
/// a line through the object goes in and out of the material in turns, so no part of the surface cuts through another
#[test]
fn nothing_overlaps() {
    let mut a = 77u32;
    let mut next = || { a ^= a << 13; a ^= a >> 17; a ^= a << 5; a as f64 / 4294967296.0 };
    for (shape, count, depth, want) in [(0, 150, 10.0f64, None), (0, 250, 14.0, None), (2, 100, 12.0, None), (3, 60, 20.0, None), (6, 60, 9.0, None), (0, 60, 0.0, Some(Kind::Foam)), (2, 150, 0.0, Some(Kind::Foam)), (0, 100, 12.0, Some(Kind::Net))] {
        let (_, kind, w, h, form, open) = SHAPES[shape];
        let r = w / 2.0;
        let e = Exact { kind, w, h, form, open, sites: sites(count, 5), bar: 2.0, wall: 1.4, gap: 0.0, round: 0.5, face: 0, amount: 0.0, name: "test".into() };
        let m = deep(&e, depth.min(deepest(&e)), 2, want).unwrap().0.mesh(0.05).0;
        let at = |i: u32| [0, 1, 2].map(|e| m.pos[i as usize * 3 + e] as f64);
        for _ in 0..200 {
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
