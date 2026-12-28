use super::{Grid, DX, NU, R, RHO};
pub const BLOCK: usize = 32;
pub const STEPS: usize = 7200 * R;
pub const START: usize = STEPS * 5 / 8 / BLOCK * BLOCK;
pub const BULK: f64 = 0.04;
const CS2: f32 = 0.16 * 0.16;
const DIR: [[i32; 3]; 19] = [
    [0, 0, 0],
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
    [1, 1, 0],
    [-1, -1, 0],
    [1, -1, 0],
    [-1, 1, 0],
    [1, 0, 1],
    [-1, 0, -1],
    [1, 0, -1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, -1],
    [0, 1, -1],
    [0, -1, 1],
];
#[no_mangle]
pub extern "C" fn directions() -> usize {
    DIR.as_ptr() as usize
}

#[repr(C)]
pub struct Params {
    dims: [u32; 4],
    tau: f32,
    acc: f32,
    cs2: f32,
    pad: f32,
}
pub struct Flow {
    pub params: Params,
    pub sums: Vec<f32>,
    pub cpu: Option<Cpu>,
    step: usize,
    force: [f64; 2],
    previous: f64,
}
impl Flow {
    pub fn new(g: &Grid) -> Self {
        Self {
            params: Params {
                dims: [g.nx as u32, g.ny as u32, g.nz as u32, g.n as u32],
                tau: (0.5 + 3. * NU * BULK / (DX * g.speed)) as f32,
                acc: 0.00001 / R as f32,
                cs2: CS2,
                pad: 0.,
            },
            sums: vec![0.; g.n.div_ceil(256)],
            cpu: None,
            step: 0,
            force: [0.; 2],
            previous: 0.,
        }
    }
    pub fn block(&mut self, g: &mut Grid) {
        let cpu = self.cpu.get_or_insert_with(|| Cpu::new(g));
        for l in 0..BLOCK {
            cpu.step(g, &self.params, self.step >= START && l % 8 == 7);
        }
        for (sum, chunk) in self.sums.iter_mut().zip(g.last.chunks(256)) {
            *sum = chunk.iter().map(|v| v[0]).sum();
        }
    }

    // Feedback uses superficial speed over the entire section, including fins.
    pub fn feedback(&mut self, g: &Grid) -> f64 {
        let vel = self.sums.iter().map(|v| *v as f64).sum::<f64>() / g.n as f64;
        if !vel.is_finite() || vel.abs() > 0.2 || self.step >= STEPS {
            return f64::NAN;
        }
        if self.step >= START {
            self.force[usize::from(self.step >= (STEPS + START) / 2)] += self.params.acc as f64;
        }
        let err = BULK - vel;
        self.params.acc = (self.params.acc as f64
            + (0.18 * (err - self.previous) + 0.013 * err) / BLOCK as f64)
            .clamp(-0.00012, 0.00018) as f32;
        self.previous = err;
        self.step += BLOCK;
        vel * g.speed / BULK
    }
    pub fn finish(&self, g: &mut Grid, r: &mut [f64; 11]) -> bool {
        if self.step != STEPS {
            return false;
        }
        let count = (STEPS - START) / BLOCK;
        let c = g.speed / BULK;
        let scale = RHO * c * c;
        let samples = ((STEPS - START) / 8) as f32;
        let [a, b] = self.force;
        let acc = (a + b) / count as f64;
        r[0] = acc * scale * g.nx as f64;
        r[5] = ((a / count.div_ceil(2) as f64 - b / (count / 2) as f64) / acc).abs();
        r[10] = STEPS as f64 * DX / c;
        let mut flux = vec![0.; g.nx];
        for i in 0..g.n {
            let u = &mut g.avg[i];
            let v = &mut g.last[i];
            let m = &mut g.stats[i];
            let mut norm = 0.;
            for d in 0..3 {
                let f = (u[d] / samples) as f64;
                norm += f * f;
                if d == 0 {
                    flux[i % g.nx] += f * c
                }
                u[d] = (f * c) as f32;
                v[d] = (v[d] as f64 * c) as f32;
            }
            u[3] = ((u[3] / samples) as f64 * scale / 3.) as f32;
            m[0] = ((((m[0] / samples) as f64 - norm).max(0.) / 3.).sqrt() / BULK) as f32;
            m[1] = ((m[1] / samples) as f64 * c * DX) as f32;
            r[6] = r[6].max(c * norm.sqrt());
            r[7] = r[7].max(m[0] as f64);
            r[8] += (m[0] / g.n as f32) as f64;
        }
        for f in flux {
            r[3] = r[3].max((f / (g.speed * (g.ny * g.nz) as f64) - 1.).abs());
        }
        r.iter().all(|v| v.is_finite()) && r[0] > 0.
    }
}

// Scalar reference and optional CPU fallback. Store all 19 populations per cell.
type Pop = [f32; 19];
pub struct Cpu {
    f: Vec<Pop>,
    next: Vec<Pop>,
}
fn weight(i: usize) -> f32 {
    match i {
        0 => 1. / 3.,
        1..=6 => 1. / 18.,
        _ => 1. / 36.,
    }
}
impl Cpu {
    fn new(g: &Grid) -> Self {
        let mut f = vec![[0.; 19]; g.n];
        for (id, pop) in f.iter_mut().enumerate() {
            if g.mask[id] != 0 {
                continue;
            }
            let z = id / (g.nx * g.ny);
            let y = id / g.nx % g.ny;
            let u = [
                0.034,
                0.0006 * (z as f32 * 0.567).sin(),
                0.0007 * (y as f32 * 0.456).cos(),
            ];
            let uu = u.iter().map(|v| v * v).sum::<f32>();
            for (i, [x, y, z]) in DIR.iter().copied().enumerate() {
                let q = x as f32 * u[0] + y as f32 * u[1] + z as f32 * u[2];
                pop[i] = weight(i) * (3. * q + 4.5 * q * q - 1.5 * uu);
            }
        }
        Self {
            f,
            next: vec![[0.; 19]; g.n],
        }
    }
    fn step(&mut self, g: &mut Grid, p: &Params, sample: bool) {
        let (nx, ny, nz) = (g.nx as i32, g.ny as i32, g.nz as i32);
        for id in 0..g.n {
            if g.mask[id] != 0 {
                continue;
            }
            let (x, y, z) = (id as i32 % nx, id as i32 / nx % ny, id as i32 / (nx * ny));
            let mut dr = self.f[id][0];
            let (mut j, mut diag, mut off) = ([0.; 3], [0.; 3], [0.; 3]);
            for (i, d) in DIR.iter().enumerate().skip(1) {
                let [xx, yy, zz] = [x - d[0], y - d[1], z - d[2]];
                let xx = if xx < 0 {
                    nx - 1
                } else if xx >= nx {
                    0
                } else {
                    xx
                };
                let k = (xx + nx * (yy + ny * zz)) as usize;
                let a = if yy < 0 || yy >= ny || zz < 0 || zz >= nz || g.mask[k] != 0 {
                    self.f[id][if i % 2 == 1 { i + 1 } else { i - 1 }]
                } else {
                    self.f[k][i]
                };
                dr += a;
                for l in 0..3 {
                    j[l] += d[l] as f32 * a;
                    diag[l] += (d[l] * d[l]) as f32 * a;
                    off[l] += (d[l] * d[(l + 1) % 3]) as f32 * a;
                }
            }
            let rho = 1. + dr;
            let mut u = j.map(|v| v / rho);
            let mut pi = 0.;
            for l in 0..3 {
                diag[l] -= dr / 3. + j[l] * u[l];
                off[l] -= j[l] * u[(l + 1) % 3];
                pi += diag[l] * diag[l] + 2. * off[l] * off[l];
            }
            let tau = 0.5 * (p.tau + (p.tau * p.tau + 25.455844 * CS2 * pi.sqrt() / rho).sqrt());
            let h = 4.5 * (1. - 1. / tau);
            let v = [u[0] + 0.5 * p.acc, u[1], u[2], dr];
            g.last[id] = v;
            if sample {
                for (a, b) in g.avg[id].iter_mut().zip(v) {
                    *a += b;
                }
                g.stats[id][0] += v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
                g.stats[id][1] += (tau - p.tau) / 3.;
            }
            u[0] += p.acc;
            let a = dr
                - 1.5 * rho * u.iter().map(|v| v * v).sum::<f32>()
                - h * diag.iter().sum::<f32>() / 3.;
            for (i, d) in DIR.iter().enumerate() {
                let mut q = 0.;
                let mut m = 0.;
                for l in 0..3 {
                    q += d[l] as f32 * u[l];
                    m += (d[l] * d[l]) as f32 * diag[l]
                        + 2. * (d[l] * d[(l + 1) % 3]) as f32 * off[l];
                }
                self.next[id][i] = weight(i) * (a + rho * (3. * q + 4.5 * q * q) + h * m);
            }
        }
        std::mem::swap(&mut self.f, &mut self.next);
    }
}
