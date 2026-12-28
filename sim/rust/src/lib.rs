//! FinLab browser solver. Each dedicated Worker owns a single Wasm instance.
//! The host only borrows the exposed buffers between calls, never across memory.grow.
use std::cell::RefCell;
mod flow;
mod heat;
use flow::{Flow, BLOCK};
use heat::Heat;

const RHO: f64 = 1.184;
const NU: f64 = 1.56e-5;
const R: usize = if cfg!(feature = "fine") { 4 } else { 2 };
const BASE: usize = 4 * R;
const DX: f64 = 0.001 / R as f64;
type V = [f32; 4];

struct Grid {
    nx: usize,
    ny: usize,
    nz: usize,
    n: usize,
    speed: f64,
    mask: Vec<u32>,
    avg: Vec<V>,
    last: Vec<V>,
    stats: Vec<[f32; 2]>,
}
impl Grid {
    fn new(kind: u32, pitch: u32, speed: f64) -> Option<Self> {
        Self::build(kind, pitch, speed, &[])
    }
    fn build(kind: u32, pitch: u32, speed: f64, fins: &[u16]) -> Option<Self> {
        let duct = kind == 3;
        if !matches!(
            (kind, pitch),
            (0, 3 | 4 | 6 | 8) | (1, 4 | 6) | (2, 6) | (3, 0) | (4, 0)
        ) || ((kind == 4) == fins.is_empty())
            || !(if duct {
                speed == 0.1
            } else {
                (1.0..=3.0).contains(&speed)
            })
        {
            return None;
        }
        let (nx, ny, nz) = if duct {
            (8, 6 * R, 8 * R)
        } else {
            (144 * R, 28 * R, 48 * R)
        };
        let n = nx * ny * nz;
        let mut mask = vec![0; n];
        if kind == 4 {
            // Design coordinates in 0.5 mm units, same footprint on either grid.
            let scale = R / 2;
            let mut heights = [0u16; 128 * 96];
            for row in fins.chunks_exact(5) {
                let [x, z, l, w, h] = <[u16; 5]>::try_from(row).ok()?.map(usize::from);
                if l == 0 || w == 0 || x + l > 128 || z + w > 96 || !(2..=52).contains(&h) {
                    return None;
                }
                for i in x.saturating_sub(1)..(x + l + 1).min(128) {
                    for j in z.saturating_sub(1)..(z + w + 1).min(96) {
                        if heights[i * 96 + j] != 0 {
                            return None;
                        }
                    }
                }
                for i in x..x + l {
                    heights[i * 96 + z..i * 96 + z + w].fill(h as u16);
                }
                for i in x * scale..(x + l) * scale {
                    for j in z * scale..(z + w) * scale {
                        for y in 0..h * scale {
                            mask[32 * R + i + nx * (y + ny * j)] = 1;
                        }
                    }
                }
            }
        } else if !duct {
            let p = pitch as usize * R;
            // Half-cell centres, exact for all aligned thicknesses at r=2.
            for z in 0..nz {
                for x in 0..64 * R {
                    let dz = (z + if kind == 1 && x / (16 * R) % 2 == 1 {
                        p / 2
                    } else {
                        0
                    }) % p;
                    let half = if kind == 2 { 3 * R / 2 } else { R / 2 };
                    let on = match kind {
                        1 => x % (16 * R) < 14 * R,
                        2 => (5 * R / 2..11 * R / 2).contains(&(x % (8 * R))),
                        _ => true,
                    };
                    if on && (p / 2 - half..p / 2 + half).contains(&dz) {
                        for y in 0..24 * R {
                            mask[32 * R + x + nx * (y + ny * z)] = 1;
                        }
                    }
                }
            }
        }
        Some(Self {
            nx,
            ny,
            nz,
            n,
            speed,
            mask,
            avg: vec![[0.; 4]; n],
            last: vec![[0.; 4]; n],
            stats: vec![[0.; 2]; n],
        })
    }

    fn pack(&self, temp: &[f32]) -> Option<Vec<i16>> {
        let mut out = Vec::with_capacity(8 * self.n + temp.len());
        fn quant(v: f32) -> Option<i16> {
            (v.abs() <= 32766.).then(|| v.round() as i16)
        }
        for (i, &t) in temp.iter().enumerate() {
            if i < self.n {
                let [x, y, z, p] = self.avg[i];
                let [a, b, c, _] = self.last[i];
                for v in [
                    x * 1024.,
                    y * 1024.,
                    z * 1024.,
                    self.stats[i][0] * 8192.,
                    a * 1024.,
                    b * 1024.,
                    c * 1024.,
                    p * 64.,
                ] {
                    out.push(quant(v)?);
                }
            }
            out.push(quant(t * 100.)?);
        }
        Some(out)
    }
}

struct Solver {
    grid: Grid,
    flow: Flow,
    heat: Option<Heat>,
    packed: Vec<i16>,
    // dp, rise, out, massErr, energyErr, drift, vmax, tiMax, tiMean, cgResidual, duration
    report: [f64; 11],
}
thread_local! {static RUN:RefCell<Option<Solver>>=const {RefCell::new(None)};}
fn run<T>(f: impl FnOnce(&mut Solver) -> T) -> T {
    RUN.with(|slot| {
        f(slot
            .borrow_mut()
            .as_mut()
            .expect("initialize solver before use"))
    })
}

#[no_mangle]
pub extern "C" fn init(kind: u32, pitch: u32, speed: f64) -> usize {
    let Some(grid) = Grid::new(kind, pitch, speed) else {
        return 0;
    };
    install(grid)
}

const MAX_FINS: usize = 96;
thread_local! {
    static DESIGN: RefCell<[u16; MAX_FINS*5]> = const { RefCell::new([0; MAX_FINS*5]) };
}
#[no_mangle]
pub extern "C" fn design_buffer() -> usize {
    DESIGN.with(|d| d.borrow_mut().as_mut_ptr() as usize)
}
#[no_mangle]
pub extern "C" fn init_design(count: usize, speed: f64) -> usize {
    if !(1..=MAX_FINS).contains(&count) {
        return 0;
    }
    DESIGN.with(|d| Grid::build(4, 0, speed, &d.borrow()[..count * 5]).map_or(0, install))
}
fn install(grid: Grid) -> usize {
    let n = grid.n;
    let flow = Flow::new(&grid);
    RUN.with(|slot| {
        *slot.borrow_mut() = Some(Solver {
            grid,
            flow,
            heat: None,
            packed: vec![],
            report: [0.; 11],
        })
    });
    n
}
#[no_mangle]
pub extern "C" fn buffer(id: u32) -> usize {
    run(|s| match id {
        0 => s.grid.mask.as_ptr() as usize,
        1 => s.grid.avg.as_mut_ptr() as usize,
        2 => s.grid.last.as_mut_ptr() as usize,
        3 => s.grid.stats.as_mut_ptr() as usize,
        4 => std::ptr::from_ref(&s.flow.params) as usize,
        5 => s.flow.sums.as_mut_ptr() as usize,
        6 => s.report.as_ptr() as usize,
        7 => s.packed.as_ptr() as usize,
        _ => 0,
    })
}
#[no_mangle]
pub extern "C" fn step_count() -> usize {
    flow::STEPS
}
#[no_mangle]
pub extern "C" fn sample_start() -> usize {
    flow::START
}
#[no_mangle]
pub extern "C" fn block_size() -> usize {
    BLOCK
}
#[no_mangle]
pub extern "C" fn feedback() -> f64 {
    run(|s| s.flow.feedback(&s.grid))
}
#[no_mangle]
pub extern "C" fn cpu_block() -> f64 {
    run(|s| {
        s.flow.block(&mut s.grid);
        s.flow.feedback(&s.grid)
    })
}
#[no_mangle]
pub extern "C" fn finish_flow() -> u32 {
    run(|s| s.flow.finish(&mut s.grid, &mut s.report) as u32)
}
#[no_mangle]
pub extern "C" fn prepare_heat() {
    run(|s| {
        s.flow.cpu = None;
        s.heat = Some(Heat::new(&s.grid))
    })
}
#[no_mangle]
pub extern "C" fn heat_step() -> i32 {
    run(|s| s.heat.as_mut().unwrap().step(&s.grid, &mut s.report))
}
#[no_mangle]
pub extern "C" fn pack() -> usize {
    run(|s| {
        let Some(data) = s.grid.pack(&s.heat.as_ref().unwrap().temp) else {
            return 0;
        };
        s.packed = data;
        s.packed.len() * 2
    })
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn design_masks() {
        let g = Grid::build(4, 0, 2., &[0, 1, 32, 2, 40, 50, 20, 20, 3, 30]).unwrap();
        assert_eq!(
            g.mask.iter().sum::<u32>(),
            (32 * 2 * 40 + 20 * 3 * 30) * (R / 2).pow(3) as u32
        );
        drop(g);
        assert!(Grid::new(4, 0, 2.).is_none());
        assert!(Grid::build(4, 0, 2., &[0, 1, 32, 2, 40, 15, 1, 20, 2, 30]).is_none());
        assert!(Grid::build(4, 0, 2., &[126, 1, 32, 2, 40]).is_none());
    }
    #[test]
    fn masks() {
        for (kind, pitch, volume) in [
            (0, 3, 16 * 64 * 24),
            (0, 4, 12 * 64 * 24),
            (0, 6, 8 * 64 * 24),
            (0, 8, 6 * 64 * 24),
            (1, 4, 12 * 56 * 24),
            (1, 6, 8 * 56 * 24),
            (2, 6, 64 * 9 * 24),
        ] {
            let g = Grid::new(kind, pitch, 2.).unwrap();
            assert_eq!(g.mask.iter().sum::<u32>(), volume * R.pow(3) as u32);
        }
        assert!(Grid::new(1, 3, 2.).is_none());
        assert!(Grid::new(0, 3, f64::NAN).is_none());
    }
    #[test]
    fn quantization() {
        let mut g = Grid::new(3, 0, 0.1).unwrap();
        g.avg[0] = [1., -1., 2., 0.5];
        let t = vec![1.; g.n + 2];
        let b = g.pack(&t).unwrap();
        assert_eq!(&b[..9], &[1024, -1024, 2048, 0, 0, 0, 0, 32, 100]);
        assert_eq!(b.len(), 9 * g.n + 2);
        g.last[0][1] = f32::NAN;
        assert!(g.pack(&t).is_none());
    }
    #[test]
    fn duct() {
        init(3, 0, 0.1);
        for _ in 0..step_count() / BLOCK {
            assert!(cpu_block().is_finite())
        }
        assert_eq!(finish_flow(), 1);
        let pressure = run(|s| s.report[0]) / (8. * DX);
        println!("duct gradient {pressure:.8} Pa/m");
        assert!((pressure / (if R == 2 { 1.1846733 } else { 1.1488320 }) - 1.).abs() < 0.002);
    }
}
