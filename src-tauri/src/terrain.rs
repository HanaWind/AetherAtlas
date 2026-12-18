use serde::{Deserialize, Serialize};
pub const N: usize = 512;
type Point = [f32; 2];
#[derive(Serialize, Deserialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum Tool {
    Land,
    Sea,
    Ridge,
    Stamp,
}
#[derive(Serialize, Deserialize, Clone)]
pub struct Stroke {
    pub tool: Tool,
    pub points: Vec<Point>,
    pub power: f32,
    pub scale: f32,
    pub seed: u32,
}
impl Stroke {
    pub fn validate(&self) -> Result<(), String> {
        let min = match self.tool {
            Tool::Land | Tool::Sea => 3,
            _ => 2,
        };
        if !(min..=4096).contains(&self.points.len())
            || self
                .points
                .iter()
                .flatten()
                .any(|x| !(0.0..=512.).contains(x))
            || !(0.0..=1.).contains(&self.power)
            || !(0.2..=3.).contains(&self.scale)
        {
            return Err("无效的笔画，请重新绘制".into());
        }
        Ok(())
    }
}
fn hash(x: i32, y: i32, s: u32) -> f32 {
    let mut k = (x as u32).wrapping_mul(0x9e3779b9) ^ (y as u32).wrapping_mul(0x85ebca77) ^ s;
    k = (k ^ (k >> 16)).wrapping_mul(0x7feb352d);
    k = (k ^ (k >> 15)).wrapping_mul(0x846ca68b);
    (k ^ (k >> 16)) as f32 / u32::MAX as f32
}
fn noise(x: f32, y: f32, s: u32) -> f32 {
    let (i, j) = (x.floor() as i32, y.floor() as i32);
    let smooth = |v: f32| v * v * (3. - 2. * v);
    let (a, b) = (smooth(x - i as f32), smooth(y - j as f32));
    let row = |j| hash(i, j, s) * (1. - a) + hash(i + 1, j, s) * a;
    row(j) * (1. - b) + row(j + 1) * b - 0.5
}
// Packed world samples: shore distance, relief, moisture, boundary distortion.
pub fn globe(seed: u32, layout: u8, sea: i32, rough: u32) -> Vec<u8> {
    globe_grid::<3200, 1800>(seed, layout, sea, rough)
}
pub fn globe_grid<const W: usize, const H: usize>(
    seed: u32,
    layout: u8,
    sea: i32,
    rough: u32,
) -> Vec<u8> {
    sample_grid::<W, H>(seed, layout, sea, rough, true)
}
pub fn sample_grid<const W: usize, const H: usize>(
    seed: u32,
    layout: u8,
    sea: i32,
    rough: u32,
    bathymetry: bool,
) -> Vec<u8> {
    let step = 1600. / W as f32;
    let mut out = vec![0; W * H * 4];
    let cores: &[(f32, f32, f32, f32)] = match layout {
        1 => &[
            (790., 450., 610., 332.),
            (350., 350., 245., 233.),
            (1170., 500., 270., 230.),
        ],
        2 => &[
            (330., 260., 240., 165.),
            (600., 570., 185., 200.),
            (1050., 300., 222., 185.),
            (1340., 570., 156., 190.),
            (920., 710., 155., 86.),
        ],
        3 => &[(800., 450., 660., 345.)],
        _ => &[
            (387., 427., 326., 256.),
            (515., 310., 185., 195.),
            (420., 618., 190., 162.),
            (1180., 432., 308., 304.),
            (996., 535., 180., 192.),
            (1392., 366., 142., 166.),
        ],
    };
    std::thread::scope(|scope| {
        for (part, chunk) in out.chunks_mut(W * 4 * (H / 8)).enumerate() {
            scope.spawn(move || {
                for (i, pixel) in chunk.chunks_exact_mut(4).enumerate() {
                    let x = (i % W) as f32 * step;
                    let y = (part * (H / 8) + i / W) as f32 * step;
                    let n = |f: f32, s: u32| noise(x / f, y / f, seed ^ s);
                    let warp = |s: u32| {
                        n(135., s) * 135.
                            + n(52., s + 1) * 64.
                            + n(21., s + 2) * 27.
                            + n(8., s + 3) * 14.
                            + n(3., s + 4) * 6.
                            + n(1.3, s + 5) * 2.
                    };
                    let dx = warp(123);
                    let dy = warp(239);
                    let a = x + dx * rough as f32 / 100.;
                    let b = y + dy * rough as f32 / 100.;
                    let mut d = -999.0f32;
                    for &(cx, cy, w, h) in cores {
                        d = d.max(
                            (1. - (((a - cx) / w).powi(2) + ((b - cy) / h).powi(2)).sqrt())
                                * h.min(w),
                        );
                    }
                    if layout == 3 {
                        d = d.min(
                            (((a - 800.) / 295.).powi(2) + ((b - 440.) / 125.).powi(2) - 1.) * 90.,
                        )
                    }
                    if !bathymetry {
                        d -= sea as f32;
                    }
                    if d < 0. && d > -105. {
                        d = d
                            .max((n(24., 836) + n(9., 739) * 0.42 - 0.48 - d.abs() / 1050.) * 100.);
                    }
                    if bathymetry {
                        d -= sea as f32;
                    }
                    d = d.min(x.min(y).min(1600. - x).min(900. - y) - 17.);
                    let ridge = (1. - (noise(a / 204., b / 204., seed ^ 47) * 4.).abs()).max(0.);
                    let relief = (ridge.powi(2) * 146.
                        + 95.
                        + n(66., 42) * 72.
                        + n(15., 43) * 38.
                        + n(4., 44) * 22.)
                        * (d / 66.).clamp(0.12, 1.);
                    pixel.copy_from_slice(&[
                        if bathymetry && d < 0. {
                            (128. * (d / 76.).exp()).min(127.) as u8
                        } else {
                            (128. + d * 1.6) as u8
                        },
                        relief as u8,
                        (128. + n(250., 428) * 215. + dx * 0.5 + n(36., 718) * 48.) as u8,
                        (128. + dy * 1.65) as u8,
                    ]);
                }
            });
        }
    });
    out
}
#[test]
fn world_seed_and_sea_level() {
    let world = globe(32841, 0, 0, 106);
    assert_eq!(world.len(), 3200 * 1800 * 4);
    assert!(world == globe(32841, 0, 0, 106));
    let count = |f: &[u8]| f.chunks_exact(4).filter(|sample| sample[0] >= 128).count();
    assert!(count(&world) > count(&globe(32841, 0, 35, 106)));
}
fn fb(x: f32, y: f32, s: u32) -> f32 {
    noise(x / 24., y / 24., s) + 0.5 * noise(x / 10., y / 10., s) + 0.23 * noise(x / 4., y / 4., s)
}
pub fn islands(seed: u32, count: i32, size: f32) -> Vec<u8> {
    let mut out = vec![0; N * N];
    let mut cores = vec![(260., 246., 113. * size, 95. * size)];
    for i in 0..count.clamp(1, 30) {
        let h = |j| hash(i, j, seed);
        let a = h(1) * 6.2831855;
        let r = 80. + h(2) * 128.;
        let w = (18. + h(3) * 48.) * size;
        cores.push((256. + r * a.cos(), 256. + r * a.sin(), w, w * (0.5 + h(4))));
    }
    for (i, v) in out.iter_mut().enumerate() {
        let (u, t) = ((i % N) as f32, (i / N) as f32);
        let x = u + 36. * fb(u, t, seed);
        let y = t + 36. * fb(u, t, seed ^ 53);
        let mut d = 500.0f32;
        for &(cx, cy, w, h) in &cores {
            d = d.min((((x - cx) / w).hypot((y - cy) / h) - 1.) * w)
        }
        let edge = u.min(t).min(511. - u).min(511. - t);
        let relief = fb(u * 1.3, t * 1.3, seed ^ 84);
        *v = (98. - d.max(12. - edge).clamp(-65., 35.) * 1.6
            + relief * if d < -6. { 56. } else { 6. })
        .clamp(0., 255.) as u8;
    }
    out
}
// Scanline fill then compute approximate signed distance with two chamfer sweeps.
fn coast(base: &mut [u8], s: &Stroke) {
    let mut mask = vec![false; N * N];
    let mut cuts = Vec::new();
    for y in 0..N {
        cuts.clear();
        let v = y as f32 + 0.5;
        let mut prev = *s.points.last().unwrap();
        for &[x1, y1] in &s.points {
            let [x0, y0] = prev;
            if (y0 > v) != (y1 > v) {
                cuts.push(x0 + (x1 - x0) * (v - y0) / (y1 - y0))
            }
            prev = [x1, y1];
        }
        cuts.sort_unstable_by(f32::total_cmp);
        for pair in cuts.chunks_exact(2) {
            mask[y * N + pair[0].round() as usize..y * N + pair[1].round() as usize].fill(true)
        }
    }
    let mut dist = vec![128.0f32; N * N];
    for rev in [false, true] {
        for k in 0..N * N {
            let i = if rev { N * N - 1 - k } else { k };
            for (step, cost) in [(1, 1.), (N, 1.), (N + 1, 1.414), (N - 1, 1.414)] {
                let j = if rev { i + step } else { i.wrapping_sub(step) };
                if j < N * N && (j % N).abs_diff(i % N) <= 1 {
                    dist[i] = dist[i].min(if mask[j] == mask[i] {
                        dist[j] + cost
                    } else {
                        0.5
                    });
                }
            }
        }
    }
    for (i, h) in base.iter_mut().enumerate() {
        let (x, y) = ((i % N) as f32, (i / N) as f32);
        let n = fb(x / s.scale, y / s.scale, s.seed);
        let d = if mask[i] { dist[i] } else { -dist[i] } + s.power * 20. * n;
        let hill = fb(x, y, s.seed ^ 29);
        if matches!(s.tool, Tool::Sea) {
            *h = (*h).min((98. - d * 3.).clamp(35., 255.) as u8)
        } else {
            let z = 98. + (d * 3.).min(37. + hill * 35.);
            *h = (*h).max(z.clamp(35., 240.) as u8)
        }
    }
}
fn ridge(base: &mut [u8], s: &Stroke) {
    let mut strength = vec![0.0f32; N * N];
    let w = 11. * s.scale;
    for seg in s.points.windows(2) {
        let [x, y] = seg[0];
        let [u, v] = seg[1];
        let (dx, dy) = (u - x, v - y);
        let range = |a: f32, b: f32| {
            (a.min(b) - 3. * w) as usize..((a.max(b) + 3. * w).ceil() as usize).min(N)
        };
        for j in range(y, v) {
            for i in range(x, u) {
                let (a, b) = (i as f32 - x, j as f32 - y);
                let t = ((a * dx + b * dy) / (dx * dx + dy * dy).max(0.001)).clamp(0., 1.);
                let q = (a - t * dx).powi(2) + (b - t * dy).powi(2);
                let z = &mut strength[j * N + i];
                *z = z.max((-q / (2. * w * w)).exp());
            }
        }
    }
    for (i, h) in base.iter_mut().enumerate() {
        if *h > 98 && strength[i] > 0.01 {
            let relief = fb((i % N) as f32, (i / N) as f32, s.seed);
            *h = (*h as f32 + strength[i] * s.power * (135. + relief * 90.)).min(255.) as u8;
        }
    }
}
pub fn edit(mut base: Vec<u8>, stroke: &Stroke) -> Result<Vec<u8>, String> {
    stroke.validate()?;
    if base.len() != N * N {
        return Err("地形尺寸不正确".into());
    }
    match stroke.tool {
        Tool::Land | Tool::Sea => coast(&mut base, stroke),
        _ => ridge(&mut base, stroke),
    }
    Ok(base)
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reproducible() {
        assert_eq!(islands(13, 10, 1.), islands(13, 10, 1.));
        assert_ne!(islands(13, 10, 1.), islands(14, 10, 1.))
    }
    #[test]
    fn shoreline_and_ridge() {
        let mut stroke = Stroke {
            tool: Tool::Land,
            points: vec![[50., 50.], [400., 50.], [400., 400.], [50., 400.]],
            power: 0.6,
            scale: 1.,
            seed: 1,
        };
        let land = edit(vec![35; N * N], &stroke).unwrap();
        let center = 200 * N + 200;
        assert!(land[center] > 98 && land[0] < 98);
        stroke.tool = Tool::Ridge;
        stroke.points = vec![[0., 200.], [350., 200.]];
        let raised = edit(land.clone(), &stroke).unwrap();
        assert!(raised[center] > land[center]);
        assert_eq!(raised[200 * N], land[200 * N]);
        stroke.points.clear();
        assert!(edit(land, &stroke).is_err());
    }
}

#[test]
fn preview_matches_full_grid() {
    let full = globe(765, 2, 4, 99);
    let small = globe_grid::<800, 450>(765, 2, 4, 99);
    for i in 0..800 * 450 {
        let j = (i / 800 * 4 * 3200 + i % 800 * 4) * 4;
        assert_eq!(&small[i * 4..i * 4 + 4], &full[j..j + 4]);
    }
}

#[test]
fn falling_sea_only_exposes_shallower_ground() {
    let low = globe_grid::<400, 225>(514, 0, -30, 106);
    let high = globe_grid::<400, 225>(514, 0, 20, 106);
    let mut exposed = 0;
    for (a, b) in low.chunks_exact(4).zip(high.chunks_exact(4)) {
        assert!(a[0] >= b[0]);
        if a[0] >= 128 && b[0] < 128 {
            assert!(b[0] >= 66);
            exposed += 1;
        }
    }
    assert!(exposed > 0);
}
