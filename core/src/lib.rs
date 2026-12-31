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

/// Points, and triangles between them, turning left seen from outside. All in mm, z is up.
#[derive(Default)]
pub struct Mesh {
    pub pos: Vec<f32>,
    /// the direction each point faces, for drawing: x, y, z from -127 to 127, and a 0
    pub nor: Vec<i8>,
    pub idx: Vec<u32>,
    /// what the points belong to, in their order: a cell or `height::FRAME`, and how many points
    pub runs: Vec<[u32; 2]>,
    /// how high the rule wants each cell, 0 to 1, for colours that follow it
    pub high: std::collections::HashMap<u32, f32>,
}
impl Mesh {
    /// adds points of one part, each with its direction, and gives the number of the first one
    pub fn points(&mut self, part: u32, l: impl Iterator<Item = ([f64; 3], [f64; 3])>) -> u32 {
        let first = (self.pos.len() / 3) as u32;
        for (p, n) in l {
            self.pos.extend(p.map(|v| v as f32));
            self.nor.extend(n.map(|v| (v * 127.0).round() as i8));
            self.nor.push(0);
        }
        let more = (self.pos.len() / 3) as u32 - first;
        match self.runs.last_mut() {
            Some(r) if r[0] == part => r[1] += more,
            _ => self.runs.push([part, more]),
        }
        first
    }
    fn at(&self, corner: u32) -> [f32; 3] {
        let k = corner as usize * 3;
        [self.pos[k], self.pos[k + 1], self.pos[k + 2]]
    }
    /// Edges that don't have as many triangles in one direction as in the other. 0 means closed.
    /// It goes by place, because a sharp corner has several points there.
    pub fn open_edges(&self) -> usize {
        let mut e = std::collections::HashMap::with_capacity(self.idx.len());
        for t in self.idx.chunks_exact(3) {
            let p = [t[0], t[1], t[2]].map(|c| self.at(c).map(|v| (v + 0.0).to_bits())); // + 0.0 makes -0 a 0
            for k in 0..3 {
                let (a, b) = (p[k], p[(k + 1) % 3]);
                if a != b {
                    *e.entry((a.min(b), a.max(b))).or_insert(0i32) += if a < b { 1 } else { -1 };
                }
            }
        }
        e.values().filter(|&&v| v != 0).count()
    }
    /// a binary STL file. Triangles without area are left out: they matter only for counting edges
    pub fn stl(&self) -> Vec<u8> {
        let mut out = b"Voronoi editor, sizes in mm".to_vec();
        out.resize(84, b' ');
        let mut n = 0u32;
        for t in self.idx.chunks_exact(3) {
            let p = [t[0], t[1], t[2]].map(|c| self.at(c));
            let v = |k: usize| p[k].map(|x| x as f64);
            if v(0) == v(1) || v(1) == v(2) || v(0) == v(2) {
                continue;
            }
            for x in height::unit(height::cross(v(0), v(1), v(2))).map(|x| x as f32).iter().chain(p.iter().flatten()) {
                out.extend(x.to_le_bytes());
            }
            out.extend([0, 0]);
            n += 1;
        }
        out[80..84].copy_from_slice(&n.to_le_bytes());
        out
    }
}
