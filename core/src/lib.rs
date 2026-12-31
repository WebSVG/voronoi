//! The calculating part of the 3D page. No dependencies, no knowledge of the page.
//!
//! A job goes in as bytes and a shape comes out as bytes. The browser runs `run` as WebAssembly, the local server
//! in `bin/dev.rs` runs the same function natively. The layout of the bytes is in `job.rs`.

pub mod earcut;
pub mod height;
pub mod job;
#[cfg(target_arch = "wasm32")]
mod wasm;

pub use job::run;

/// Triangles one after the other: three corners each, turning left seen from outside. All in mm, z is up.
#[derive(Default)]
pub struct Mesh {
    pub pos: Vec<f32>,
    pub nor: Vec<f32>,
    /// one number for each triangle: the cell, or `height::FRAME`
    pub part: Vec<u32>,
}
impl Mesh {
    pub fn push(&mut self, p: [[f64; 3]; 3], n: [[f64; 3]; 3], part: u32) {
        for k in 0..3 {
            self.pos.extend(p[k].map(|v| v as f32));
            self.nor.extend(n[k].map(|v| v as f32));
        }
        self.part.push(part);
    }
    pub fn flat(&mut self, a: [f64; 3], b: [f64; 3], c: [f64; 3], part: u32) {
        let n = height::unit(height::cross(a, b, c));
        self.push([a, b, c], [n; 3], part);
    }
    /// Edges that don't have as many triangles in one direction as in the other. 0 means closed.
    pub fn open_edges(&self) -> usize {
        let key = |k: usize| -> [u32; 3] { std::array::from_fn(|e| (self.pos[k * 3 + e] + 0.0).to_bits()) }; // + 0.0 makes -0 a 0
        let mut e = std::collections::HashMap::with_capacity(self.part.len() * 2);
        for t in 0..self.part.len() {
            let p = [key(t * 3), key(t * 3 + 1), key(t * 3 + 2)];
            for k in 0..3 {
                let (a, b) = (p[k], p[(k + 1) % 3]);
                if a != b {
                    *e.entry((a.min(b), a.max(b))).or_insert(0i32) += if a < b { 1 } else { -1 };
                }
            }
        }
        e.values().filter(|&&v| v != 0).count()
    }
    pub fn volume(&self) -> f64 {
        self.pos.chunks_exact(9).map(|p| {
            let p: Vec<f64> = p.iter().map(|&v| v as f64).collect();
            (p[0] * (p[4] * p[8] - p[5] * p[7]) - p[1] * (p[3] * p[8] - p[5] * p[6]) + p[2] * (p[3] * p[7] - p[4] * p[6])) / 6.0
        }).sum()
    }
    /// a binary STL file. Triangles without area are left out: they matter only for counting edges
    pub fn stl(&self) -> Vec<u8> {
        let mut out = b"Voronoi editor, sizes in mm".to_vec();
        out.resize(84, b' ');
        let mut n = 0u32;
        for p in self.pos.chunks_exact(9) {
            let v = |k: usize| [p[k * 3] as f64, p[k * 3 + 1] as f64, p[k * 3 + 2] as f64];
            if v(0) == v(1) || v(1) == v(2) || v(0) == v(2) {
                continue;
            }
            for x in height::unit(height::cross(v(0), v(1), v(2))).map(|x| x as f32).iter().chain(p) {
                out.extend(x.to_le_bytes());
            }
            out.extend([0, 0]);
            n += 1;
        }
        out[80..84].copy_from_slice(&n.to_le_bytes());
        out
    }
}
