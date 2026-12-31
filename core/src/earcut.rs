//! Cuts a flat area with holes into triangles, without adding points.
//!
//! Ear clipping after Mapbox's earcut (ISC licence), with one difference: a point on a straight line is not
//! dropped but gets a triangle without area. So every edge of the input is still an edge of a triangle, and walls
//! built on the same points close the solid.

#[derive(Clone, Copy)]
struct Node {
    i: u32,
    x: f64,
    y: f64,
    prev: usize,
    next: usize,
    z: u32,
    prev_z: usize,
    next_z: usize,
}
const NONE: usize = usize::MAX;

struct Cut {
    n: Vec<Node>,
    out: Vec<[u32; 3]>,
    min: [f64; 2],
    inv: f64,
}

/// `rings[0]` is the outer ring, the others are holes. Indices count through all rings in order.
pub fn earcut(rings: &[&[[f64; 2]]]) -> Vec<[u32; 3]> {
    let total: usize = rings.iter().map(|r| r.len()).sum();
    let mut c = Cut { n: Vec::with_capacity(total * 3 / 2), out: Vec::with_capacity(total + 2 * rings.len()), min: [0.0; 2], inv: 0.0 };
    if rings.is_empty() || rings[0].len() < 3 {
        return c.out;
    }
    let mut start = c.list(rings[0], 0, true);
    if rings.len() > 1 {
        start = c.holes(rings, start);
    }
    if total > 80 {
        let (mut a, mut b) = ([f64::MAX; 2], [f64::MIN; 2]);
        for p in rings[0] {
            for k in 0..2 {
                a[k] = a[k].min(p[k]);
                b[k] = b[k].max(p[k]);
            }
        }
        let size = (b[0] - a[0]).max(b[1] - a[1]);
        c.min = a;
        c.inv = if size > 0.0 { 32767.0 / size } else { 0.0 };
    }
    c.clip(start, 0);
    c.out
}

impl Cut {
    fn insert(&mut self, i: u32, p: [f64; 2], last: usize) -> usize {
        let me = self.n.len();
        let mut node = Node { i, x: p[0], y: p[1], prev: me, next: me, z: 0, prev_z: NONE, next_z: NONE };
        if last != NONE {
            node.next = self.n[last].next;
            node.prev = last;
            let nx = node.next;
            self.n[nx].prev = me;
            self.n[last].next = me;
        }
        self.n.push(node);
        me
    }
    fn remove(&mut self, p: usize) {
        let Node { prev, next, prev_z, next_z, .. } = self.n[p];
        self.n[next].prev = prev;
        self.n[prev].next = next;
        if prev_z != NONE {
            self.n[prev_z].next_z = next_z;
        }
        if next_z != NONE {
            self.n[next_z].prev_z = prev_z;
        }
    }
    fn list(&mut self, ring: &[[f64; 2]], first: u32, outer: bool) -> usize {
        let mut last = NONE;
        let turns_left = signed_area(ring) > 0.0;
        // the outer ring turns left, holes turn right
        if outer == turns_left {
            for (k, p) in ring.iter().enumerate() {
                last = self.insert(first + k as u32, *p, last);
            }
        } else {
            for (k, p) in ring.iter().enumerate().rev() {
                last = self.insert(first + k as u32, *p, last);
            }
        }
        last
    }
    fn area(&self, p: usize, q: usize, r: usize) -> f64 {
        let (p, q, r) = (&self.n[p], &self.n[q], &self.n[r]);
        (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y)
    }
    fn same(&self, a: usize, b: usize) -> bool {
        self.n[a].x == self.n[b].x && self.n[a].y == self.n[b].y
    }
    fn emit(&mut self, a: usize, b: usize, c: usize) {
        self.out.push([self.n[a].i, self.n[b].i, self.n[c].i]);
    }
    /// takes out double points, and points on a line with a flat triangle
    fn filter(&mut self, start: usize, end: usize) -> usize {
        if start == NONE {
            return start;
        }
        let mut end = if end == NONE { start } else { end };
        let mut p = start;
        loop {
            let mut again = false;
            let (a, b) = (self.n[p].prev, self.n[p].next);
            if self.same(p, b) || self.area(a, p, b) == 0.0 {
                if a != b && self.n[a].i != self.n[p].i && self.n[b].i != self.n[p].i && self.n[a].i != self.n[b].i {
                    self.emit(a, p, b);
                }
                self.remove(p);
                end = a;
                p = a;
                if p == self.n[p].next {
                    break;
                }
                again = true;
            } else {
                p = b;
            }
            if !again && p == end {
                break;
            }
        }
        end
    }
    fn clip(&mut self, ear: usize, pass: u8) {
        if ear == NONE {
            return;
        }
        let mut ear = ear;
        if pass == 0 && self.inv > 0.0 {
            self.index(ear);
        }
        let mut stop = ear;
        while self.n[ear].prev != self.n[ear].next {
            let (a, b) = (self.n[ear].prev, self.n[ear].next);
            let good = if self.inv > 0.0 { self.is_ear_hashed(ear) } else { self.is_ear(ear) };
            if good {
                self.emit(a, ear, b);
                self.remove(ear);
                ear = self.n[b].next;
                stop = ear;
                continue;
            }
            ear = b;
            if ear == stop {
                match pass {
                    0 => {
                        let f = self.filter(ear, NONE);
                        self.clip(f, 1)
                    }
                    1 => {
                        let f = self.filter(ear, NONE);
                        let f = self.cure(f);
                        self.clip(f, 2)
                    }
                    _ => self.split(ear),
                }
                return;
            }
        }
    }
    fn is_ear(&self, ear: usize) -> bool {
        let (a, c) = (self.n[ear].prev, self.n[ear].next);
        if self.area(a, ear, c) >= 0.0 {
            return false;
        }
        let t = [self.n[a], self.n[ear], self.n[c]];
        let mut p = self.n[c].next;
        while p != a {
            if self.blocks(p, &t) {
                return false;
            }
            p = self.n[p].next;
        }
        true
    }
    fn blocks(&self, p: usize, [a, b, c]: &[Node; 3]) -> bool {
        let q = &self.n[p];
        // a double of the first corner, left by a bridge, does not block
        !(q.x == a.x && q.y == a.y) && in_triangle(a, b, c, q.x, q.y) && self.area(q.prev, p, q.next) >= 0.0
    }
    fn is_ear_hashed(&self, ear: usize) -> bool {
        let (a, c) = (self.n[ear].prev, self.n[ear].next);
        if self.area(a, ear, c) >= 0.0 {
            return false;
        }
        let t = [self.n[a], self.n[ear], self.n[c]];
        let lo = self.order(t[0].x.min(t[1].x).min(t[2].x), t[0].y.min(t[1].y).min(t[2].y));
        let hi = self.order(t[0].x.max(t[1].x).max(t[2].x), t[0].y.max(t[1].y).max(t[2].y));
        let (mut p, mut q) = (self.n[ear].prev_z, self.n[ear].next_z);
        while p != NONE && self.n[p].z >= lo {
            if p != a && p != c && self.blocks(p, &t) {
                return false;
            }
            p = self.n[p].prev_z;
        }
        while q != NONE && self.n[q].z <= hi {
            if q != a && q != c && self.blocks(q, &t) {
                return false;
            }
            q = self.n[q].next_z;
        }
        true
    }
    /// two neighbouring edges that cross each other: cut the small loop off
    fn cure(&mut self, start: usize) -> usize {
        let (mut start, mut p) = (start, start);
        loop {
            let (a, b) = (self.n[p].prev, self.n[self.n[p].next].next);
            let q = self.n[p].next;
            if !self.same(a, b) && self.crosses(a, p, q, b) && self.locally_inside(a, b) && self.locally_inside(b, a) {
                self.emit(a, p, b);
                self.emit(p, q, b);
                self.remove(p);
                self.remove(q);
                p = b;
                start = b;
            }
            p = self.n[p].next;
            if p == start {
                break;
            }
        }
        self.filter(p, NONE)
    }
    fn split(&mut self, start: usize) {
        let mut a = start;
        loop {
            let mut b = self.n[self.n[a].next].next;
            while b != self.n[a].prev {
                if self.n[a].i != self.n[b].i && self.valid_diagonal(a, b) {
                    let mut c = self.split_at(a, b);
                    let (an, cn) = (self.n[a].next, self.n[c].next);
                    a = self.filter(a, an);
                    c = self.filter(c, cn);
                    self.clip(a, 0);
                    self.clip(c, 0);
                    return;
                }
                b = self.n[b].next;
            }
            a = self.n[a].next;
            if a == start {
                break;
            }
        }
    }
    fn holes(&mut self, rings: &[&[[f64; 2]]], outer: usize) -> usize {
        let mut queue = Vec::with_capacity(rings.len() - 1);
        let mut first = rings[0].len() as u32;
        for r in &rings[1..] {
            if r.len() > 2 {
                let l = self.list(r, first, false);
                queue.push(self.leftmost(l));
            }
            first += r.len() as u32;
        }
        queue.sort_by(|&a, &b| (self.n[a].x, self.n[a].y).partial_cmp(&(self.n[b].x, self.n[b].y)).unwrap());
        let mut outer = outer;
        for h in queue {
            let bridge = self.bridge(h, outer);
            if bridge != NONE {
                let back = self.split_at(bridge, h);
                let bn = self.n[back].next;
                self.filter(back, bn);
                let on = self.n[bridge].next;
                outer = self.filter(bridge, on);
            }
        }
        outer
    }
    fn leftmost(&self, start: usize) -> usize {
        let (mut p, mut best) = (start, start);
        loop {
            let (a, b) = (&self.n[p], &self.n[best]);
            if a.x < b.x || (a.x == b.x && a.y < b.y) {
                best = p;
            }
            p = a.next;
            if p == start {
                return best;
            }
        }
    }
    /// a point of the outer ring that sees the hole
    fn bridge(&self, hole: usize, outer: usize) -> usize {
        let (hx, hy) = (self.n[hole].x, self.n[hole].y);
        let (mut p, mut qx, mut m) = (outer, f64::NEG_INFINITY, NONE);
        loop {
            let (a, b) = (&self.n[p], &self.n[self.n[p].next]);
            if hy <= a.y && hy >= b.y && b.y != a.y {
                let x = a.x + (hy - a.y) * (b.x - a.x) / (b.y - a.y);
                if x <= hx && x > qx {
                    qx = x;
                    m = if a.x < b.x { p } else { a.next };
                    if x == hx {
                        return m;
                    }
                }
            }
            p = a.next;
            if p == outer {
                break;
            }
        }
        if m == NONE {
            return NONE;
        }
        let stop = m;
        let (mx, my) = (self.n[m].x, self.n[m].y);
        let mut best = f64::INFINITY;
        p = m;
        loop {
            let q = &self.n[p];
            let t = |ax: f64, bx: f64| in_xy([ax, hy], [mx, my], [bx, hy], q.x, q.y);
            if hx >= q.x && q.x >= mx && hx != q.x && t(if hy < my { hx } else { qx }, if hy < my { qx } else { hx }) {
                let tan = (hy - q.y).abs() / (hx - q.x);
                let k = &self.n[m];
                if self.locally_inside(p, hole) && (tan < best || (tan == best && (q.x > k.x || (q.x == k.x && self.sector_contains(m, p))))) {
                    m = p;
                    best = tan;
                }
            }
            p = q.next;
            if p == stop {
                return m;
            }
        }
    }
    fn sector_contains(&self, m: usize, p: usize) -> bool {
        self.area(self.n[m].prev, m, self.n[p].prev) < 0.0 && self.area(self.n[p].next, m, self.n[m].next) < 0.0
    }
    fn index(&mut self, start: usize) {
        let mut all = vec![];
        let mut p = start;
        loop {
            self.n[p].z = self.order(self.n[p].x, self.n[p].y);
            all.push(p);
            p = self.n[p].next;
            if p == start {
                break;
            }
        }
        all.sort_by_key(|&k| self.n[k].z);
        for (k, &p) in all.iter().enumerate() {
            self.n[p].prev_z = if k > 0 { all[k - 1] } else { NONE };
            self.n[p].next_z = all.get(k + 1).copied().unwrap_or(NONE);
        }
    }
    fn order(&self, x: f64, y: f64) -> u32 {
        let spread = |v: f64| {
            let mut v = v.clamp(0.0, 32767.0) as u32;
            v = (v | (v << 8)) & 0x00FF00FF;
            v = (v | (v << 4)) & 0x0F0F0F0F;
            v = (v | (v << 2)) & 0x33333333;
            (v | (v << 1)) & 0x55555555
        };
        spread((x - self.min[0]) * self.inv) | (spread((y - self.min[1]) * self.inv) << 1)
    }
    fn valid_diagonal(&self, a: usize, b: usize) -> bool {
        let (na, nb) = (&self.n[a], &self.n[b]);
        self.n[na.next].i != nb.i
            && self.n[na.prev].i != nb.i
            && !self.crosses_ring(a, b)
            && (self.locally_inside(a, b) && self.locally_inside(b, a) && self.middle_inside(a, b) && (self.area(na.prev, a, nb.prev) != 0.0 || self.area(a, nb.prev, b) != 0.0)
                || self.same(a, b) && self.area(na.prev, a, na.next) > 0.0 && self.area(nb.prev, b, nb.next) > 0.0)
    }
    fn crosses(&self, p1: usize, q1: usize, p2: usize, q2: usize) -> bool {
        let s = |v: f64| (v > 0.0) as i8 - (v < 0.0) as i8;
        let (a, b, c, d) = (s(self.area(p1, q1, p2)), s(self.area(p1, q1, q2)), s(self.area(p2, q2, p1)), s(self.area(p2, q2, q1)));
        let on = |p: usize, q: usize, r: usize| {
            let (p, q, r) = (&self.n[p], &self.n[q], &self.n[r]);
            q.x <= p.x.max(r.x) && q.x >= p.x.min(r.x) && q.y <= p.y.max(r.y) && q.y >= p.y.min(r.y)
        };
        (a != b && c != d) || (a == 0 && on(p1, p2, q1)) || (b == 0 && on(p1, q2, q1)) || (c == 0 && on(p2, p1, q2)) || (d == 0 && on(p2, q1, q2))
    }
    fn crosses_ring(&self, a: usize, b: usize) -> bool {
        let (ia, ib) = (self.n[a].i, self.n[b].i);
        let mut p = a;
        loop {
            let q = self.n[p].next;
            if self.n[p].i != ia && self.n[q].i != ia && self.n[p].i != ib && self.n[q].i != ib && self.crosses(p, q, a, b) {
                return true;
            }
            p = q;
            if p == a {
                return false;
            }
        }
    }
    fn locally_inside(&self, a: usize, b: usize) -> bool {
        let n = &self.n[a];
        if self.area(n.prev, a, n.next) < 0.0 {
            self.area(a, b, n.next) >= 0.0 && self.area(a, n.prev, b) >= 0.0
        } else {
            self.area(a, b, n.prev) < 0.0 || self.area(a, n.next, b) < 0.0
        }
    }
    fn middle_inside(&self, a: usize, b: usize) -> bool {
        let (px, py) = ((self.n[a].x + self.n[b].x) / 2.0, (self.n[a].y + self.n[b].y) / 2.0);
        let (mut p, mut inside) = (a, false);
        loop {
            let (u, v) = (&self.n[p], &self.n[self.n[p].next]);
            if (u.y > py) != (v.y > py) && v.y != u.y && px < (v.x - u.x) * (py - u.y) / (v.y - u.y) + u.x {
                inside = !inside;
            }
            p = u.next;
            if p == a {
                return inside;
            }
        }
    }
    /// joins two rings, or splits one, along the line from a to b
    fn split_at(&mut self, a: usize, b: usize) -> usize {
        let (a2, b2) = (self.n.len(), self.n.len() + 1);
        let (na, nb) = (self.n[a], self.n[b]);
        let fresh = |k: Node| Node { z: 0, prev_z: NONE, next_z: NONE, ..k };
        self.n.push(fresh(na));
        self.n.push(fresh(nb));
        let (an, bp) = (na.next, nb.prev);
        self.n[a].next = b;
        self.n[b].prev = a;
        self.n[a2].next = an;
        self.n[an].prev = a2;
        self.n[b2].next = a2;
        self.n[a2].prev = b2;
        self.n[bp].next = b2;
        self.n[b2].prev = bp;
        b2
    }
}

pub fn signed_area(ring: &[[f64; 2]]) -> f64 {
    let mut s = 0.0;
    for (k, a) in ring.iter().enumerate() {
        let b = &ring[(k + 1) % ring.len()];
        s += a[0] * b[1] - b[0] * a[1];
    }
    s / 2.0
}
fn in_xy(a: [f64; 2], b: [f64; 2], c: [f64; 2], x: f64, y: f64) -> bool {
    (c[0] - x) * (a[1] - y) >= (a[0] - x) * (c[1] - y) && (a[0] - x) * (b[1] - y) >= (b[0] - x) * (a[1] - y) && (b[0] - x) * (c[1] - y) >= (c[0] - x) * (b[1] - y)
}
fn in_triangle(a: &Node, b: &Node, c: &Node, x: f64, y: f64) -> bool {
    in_xy([a.x, a.y], [b.x, b.y], [c.x, c.y], x, y)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn covers(rings: &[&[[f64; 2]]]) {
        let pts: Vec<[f64; 2]> = rings.iter().flat_map(|r| r.iter().copied()).collect();
        let want = signed_area(rings[0]).abs() - rings[1..].iter().map(|r| signed_area(r).abs()).sum::<f64>();
        let t = earcut(rings);
        let mut got = 0.0;
        for k in &t {
            let a = signed_area(&[pts[k[0] as usize], pts[k[1] as usize], pts[k[2] as usize]]);
            assert!(a >= -1e-12, "a triangle turns the wrong way");
            got += a;
        }
        assert!((got - want).abs() < 1e-9 * want, "area {got} instead of {want}");
        // every edge of a ring belongs to exactly one triangle, and all others to two
        let mut edges = std::collections::HashMap::new();
        for k in &t {
            for e in 0..3 {
                let (a, b) = (k[e], k[(e + 1) % 3]);
                *edges.entry((a.min(b), a.max(b))).or_insert(0i32) += if a < b { 1 } else { -1 };
            }
        }
        let mut first = 0u32;
        for r in rings {
            let n = r.len() as u32;
            for k in 0..n {
                let (a, b) = (first + k, first + (k + 1) % n);
                assert_eq!(edges.remove(&(a.min(b), a.max(b))).map(i32::abs), Some(1), "edge {a} {b} is missing");
            }
            first += n;
        }
        assert!(edges.values().all(|&v| v == 0), "an inner edge is open");
    }
    #[test]
    fn square_with_points_on_its_sides() {
        covers(&[&[[0., 0.], [1., 0.], [2., 0.], [4., 0.], [4., 1.], [4., 4.], [0., 4.], [0., 1.]]]);
    }
    #[test]
    fn many_holes_in_a_grid() {
        let outer = [[0., 0.], [100., 0.], [100., 100.], [0., 100.]];
        let holes: Vec<Vec<[f64; 2]>> = (0..100).map(|k| {
            let (x, y, n) = ((k % 10) as f64 * 10. + 5., (k / 10) as f64 * 10. + 5., 3 + k % 9);
            (0..n).map(|i| { let a = i as f64 / n as f64 * std::f64::consts::TAU; [x + 4. * a.cos(), y + 4. * a.sin()] }).collect()
        }).collect();
        let mut rings: Vec<&[[f64; 2]]> = vec![&outer];
        rings.extend(holes.iter().map(|h| &h[..]));
        covers(&rings);
    }
}
