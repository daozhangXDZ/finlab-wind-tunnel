//! Conjugate heat transfer. Temperature is rise from the inlet at 100 W.
use super::{Grid, BASE, DX, R, RHO};

const K_AIR: f64 = 0.0262;
const K_AL: f64 = 205.;
const H: f64 = K_AL * DX;
const W: f64 = 2. * K_AIR * K_AL / (K_AIR + K_AL) * DX;
const CP: f64 = 1006.;
const CAP: f64 = RHO * CP * DX * DX;
const Q: f64 = 100.;
fn plate(x: usize) -> bool {
    (32 * R..96 * R).contains(&x)
}
fn base(g: &Grid, x: usize, y: usize, z: usize) -> usize {
    g.n + x + g.nx * (y + BASE * z)
}

#[derive(Default, Clone)]
struct Node {
    nb: [usize; 6],
    inv: f64,
    diag: f64,
    power: f64,
}
struct Solid {
    a: Vec<Node>,
    map: Vec<usize>,
    links: Vec<(usize, usize)>,
    t: Vec<f64>,
    r: Vec<f64>,
    q: Vec<f64>,
    p: Vec<f64>,
    h: Vec<f64>,
}
fn dot(a: &[f64], b: &[f64]) -> f64 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}
fn product(a: &[Node], v: &[f64], out: &mut [f64]) {
    for (i, node) in a.iter().enumerate().skip(1) {
        out[i] = node.diag * v[i] - H * node.nb.iter().map(|&k| v[k]).sum::<f64>();
    }
}
impl Solid {
    fn new(g: &Grid, size: usize) -> Self {
        // Index zero is a fixed zero for missing neighbours.
        let mut ids = vec![0; size];
        let mut map = vec![0];
        for (i, k) in ids.iter_mut().enumerate() {
            if (i < g.n && g.mask[i] != 0) || (i >= g.n && plate(i % g.nx)) {
                *k = map.len();
                map.push(i);
            }
        }
        let m = map.len();
        let mut a = vec![Node::default(); m];
        let mut links = Vec::new();
        for (k, &i) in map.iter().enumerate().skip(1) {
            let x = i % g.nx;
            let (y, z) = if i < g.n {
                (i / g.nx % g.ny + BASE, i / (g.nx * g.ny))
            } else {
                ((i - g.n) / g.nx % BASE, (i - g.n) / (g.nx * BASE))
            };
            let mut node = Node::default();
            if y == 0 && (52 * R..76 * R).contains(&x) && (12 * R..36 * R).contains(&z) {
                node.power = Q / (24 * R * 24 * R) as f64;
            }
            for (d, (xx, yy, zz)) in [
                (x - 1, y, z),
                (x + 1, y, z),
                (x, y.wrapping_sub(1), z),
                (x, y + 1, z),
                (x, y, z.wrapping_sub(1)),
                (x, y, z + 1),
            ]
            .into_iter()
            .enumerate()
            {
                if zz >= g.nz || yy >= BASE + g.ny || (yy < BASE && !plate(xx)) {
                    continue;
                }
                let j = if yy < BASE {
                    base(g, xx, yy, zz)
                } else {
                    xx + g.nx * (yy - BASE + g.ny * zz)
                };
                if ids[j] > 0 {
                    node.nb[d] = ids[j];
                    node.diag += H;
                } else {
                    links.push((k, j));
                    node.diag += W;
                }
            }
            let mut pivot = node.diag;
            for j in node.nb {
                if j < k {
                    pivot -= H * H * a[j].inv;
                }
            }
            node.inv = 1. / pivot;
            a[k] = node;
        }
        Self {
            a,
            map,
            links,
            t: vec![0.; m],
            r: vec![0.; m],
            p: vec![0.; m],
            q: vec![0.; m],
            h: vec![0.; m],
        }
    }
    // IC(0) preconditioned conjugate gradients, double precision throughout.
    fn solve(&mut self, temp: &mut [f32]) -> (f64, f64) {
        let Self {
            a,
            map,
            links,
            t,
            r,
            q,
            p,
            h,
        } = self;
        let m = a.len();
        for i in 1..m {
            r[i] = a[i].power;
        }
        for &(k, j) in links.iter() {
            r[k] += W * temp[j] as f64;
        }
        product(a, t, q);
        for i in 1..m {
            r[i] -= q[i];
        }
        let mut prev = 0.;
        for step in 0..1200 {
            if step % 8 == 0 && dot(r, r) < 1e-11 {
                break;
            }
            for i in 1..m {
                let mut sum = 0.;
                for j in a[i].nb {
                    if j < i {
                        sum += h[j]
                    }
                }
                h[i] = (r[i] + H * sum) * a[i].inv;
            }
            for i in (1..m).rev() {
                let mut sum = 0.;
                for j in a[i].nb {
                    if j > i {
                        sum += h[j]
                    }
                }
                h[i] += H * sum * a[i].inv;
            }
            let hh = dot(r, h);
            let beta = if step == 0 { 0. } else { hh / prev };
            for i in 1..m {
                p[i] = h[i] + beta * p[i];
            }
            product(a, p, q);
            let alpha = hh / dot(p, q);
            for i in 1..m {
                t[i] += alpha * p[i];
                r[i] -= alpha * q[i];
            }
            prev = hh;
        }
        for i in 1..m {
            temp[map[i]] = t[i] as f32;
        }
        (t.iter().copied().fold(0., f64::max), dot(r, r).sqrt())
    }
}

#[derive(Clone, Default)]
struct Cell {
    w: [f32; 6],
    inv: f32,
}
fn faces(g: &Grid, i: usize) -> [usize; 6] {
    let x = i % g.nx;
    let l = g.nx * g.ny;
    [
        if x == 0 { i + g.nx - 1 } else { i - 1 },
        if x + 1 == g.nx { i + 1 - g.nx } else { i + 1 },
        i.wrapping_sub(g.nx),
        i + g.nx,
        i.wrapping_sub(l),
        i + l,
    ]
}
fn velocity(g: &Grid, i: usize, j: usize, d: usize) -> f64 {
    (if d % 2 == 1 { 0.5 } else { -0.5 }) * (g.avg[i][d / 2] + g.avg[j][d / 2]) as f64
}
fn air_coefficients(g: &Grid) -> (Vec<Cell>, Vec<(usize, f64)>) {
    let (nx, ny, nz) = (g.nx, g.ny, g.nz);
    let mut cells = vec![Cell::default(); g.n];
    let mut phi = vec![0f32; g.n];
    let mut div = vec![0f32; g.n];
    for (i, f) in cells.iter_mut().enumerate() {
        if g.mask[i] != 0 {
            continue;
        }
        let y = i / nx % ny;
        let mut sum = 0.;
        let mut degree = 0.;
        for (d, j) in faces(g, i).into_iter().enumerate() {
            if (d == 2 && y == 0) || (d == 3 && y + 1 == ny) || j >= g.n || g.mask[j] != 0 {
                continue;
            }
            sum += velocity(g, i, j, d);
            f.w[d] = 1.;
            degree += 1.;
        }
        div[i] = sum as f32;
        f.inv = 1. / degree;
    }
    // Red-black SOR projection of the interpolated face fluxes.
    for l in 0..150 * R {
        for z in 0..nz {
            for y in 0..ny {
                let row = nx * (y + ny * z);
                for x in ((z + y + l) % 2..nx).step_by(2) {
                    let i = row + x;
                    if g.mask[i] != 0 {
                        continue;
                    }
                    let f = &cells[i];
                    let [a, b, c, d, e, h] = faces(g, i);
                    let mut sum = -div[i] + (f.w[0] * phi[a] + f.w[1] * phi[b]);
                    if y > 0 {
                        sum += f.w[2] * phi[c];
                    }
                    if y + 1 < ny {
                        sum += f.w[3] * phi[d];
                    }
                    if z > 0 {
                        sum += f.w[4] * phi[e];
                    }
                    if z + 1 < nz {
                        sum += f.w[5] * phi[h];
                    }
                    phi[i] += 1.86 * (sum * f.inv - phi[i]);
                }
            }
        }
    }
    let mut out = Vec::new();
    for (i, f) in cells.iter_mut().enumerate() {
        if g.mask[i] != 0 {
            continue;
        }
        let (x, y) = (i % nx, i / nx % ny);
        let mut sum = 0.;
        for (d, j) in faces(g, i).into_iter().enumerate() {
            if f.w[d] == 0. {
                if (d == 2 && y == 0 && !plate(x))
                    || (d == 3 && y + 1 == ny)
                    || (d >= 4 && j >= g.n)
                {
                    continue;
                }
                f.w[d] = W as f32;
                sum += W;
                continue;
            }
            let end = (d == 0 && x == 0) || (d == 1 && x + 1 == nx);
            let u = velocity(g, i, j, d) + phi[i] as f64 - phi[j] as f64;
            let cond = if end {
                0.
            } else {
                (K_AIR + RHO * CP * (g.stats[i][1] + g.stats[j][1]) as f64 * 0.5 / 0.85) * DX
            };
            let coef = cond + (-CAP * u).max(0.);
            if end && u > 0. {
                out.push((i, CAP * u));
            }
            f.w[d] = if end { 0. } else { coef as f32 };
            sum += coef;
        }
        f.inv = (1. / sum) as f32;
    }
    (cells, out)
}

pub struct Heat {
    solid: Solid,
    cells: Vec<Cell>,
    out: Vec<(usize, f64)>,
    pub temp: Vec<f32>,
    last: f64,
    iter: usize,
}
impl Heat {
    pub fn new(g: &Grid) -> Self {
        let size = g.n + g.nx * BASE * g.nz;
        let (cells, out) = air_coefficients(g);
        Self {
            solid: Solid::new(g, size),
            cells,
            out,
            temp: vec![0.; size],
            last: 0.,
            iter: 0,
        }
    }
    fn air(&mut self, g: &Grid, sweeps: usize) {
        let (nx, ny, nz) = (g.nx, g.ny, g.nz);
        let l = nx * ny;
        let t = &mut self.temp;
        for n in 0..sweeps {
            for zz in 0..nz {
                for yy in 0..ny {
                    let z = if n % 2 == 1 { nz - 1 - zz } else { zz };
                    let y = if n / 2 % 2 == 1 { ny - 1 - yy } else { yy };
                    let row = nx * (y + ny * z);
                    for x in 0..nx {
                        let i = row + x;
                        if g.mask[i] != 0 {
                            continue;
                        }
                        let f = &self.cells[i];
                        let w = &f.w;
                        let mut v = if x > 0 { w[0] * t[i - 1] } else { 0. };
                        if x + 1 < nx {
                            v += w[1] * t[i + 1];
                        }
                        v +=
                            w[2] * t[if y > 0 {
                                i - nx
                            } else {
                                base(g, x, BASE - 1, z)
                            }] + if y + 1 < ny { w[3] * t[i + nx] } else { 0. };
                        v += (if z > 0 { w[4] * t[i - l] } else { 0. })
                            + if z + 1 < nz { w[5] * t[i + l] } else { 0. };
                        t[i] = v * f.inv;
                    }
                }
            }
        }
    }
    pub fn step(&mut self, g: &Grid, r: &mut [f64; 11]) -> i32 {
        let (peak, residual) = self.solid.solve(&mut self.temp);
        r[1] = peak;
        r[9] = residual;
        self.air(g, if self.iter == 0 { 55 } else { 20 });
        let watts = self
            .solid
            .links
            .iter()
            .map(|&(k, j)| W * (self.solid.t[k] - self.temp[j] as f64))
            .sum::<f64>();
        if !watts.is_finite() || watts <= 0. || !residual.is_finite() {
            return -1;
        }
        if self.iter > 2 && (peak - self.last).abs() < 0.008 && (watts - Q).abs() < 0.04 {
            self.air(g, if R == 4 { 520 } else { 120 });
            let out = self
                .out
                .iter()
                .map(|&(i, w)| w * self.temp[i] as f64)
                .sum::<f64>();
            r[2] = out / self.out.iter().map(|&(_, w)| w).sum::<f64>();
            r[4] = out / Q - 1.;
            return 1;
        }
        self.last = peak;
        if self.iter < 9 {
            let scale = (1. + 0.82 * (Q / watts - 1.)).clamp(0.6, 2.8);
            for t in &mut self.solid.t {
                *t *= scale;
            }
            for t in &mut self.temp {
                *t = (*t as f64 * scale) as f32;
            }
        }
        self.iter += 1;
        if self.iter == 32 {
            -1
        } else {
            0
        }
    }
}
