//! What the stock texture carries that a new banner has to live with: the dirt along the foot
//! of a weathered sign, the see-through shape of a cut-out logo, and parts that are not signs.

use image::imageops::{self, FilterType};
use image::RgbaImage;

use crate::commands::banner_parts::Region;

/// Dirt is only looked for in this bottom share of a part.
const GRIME_ZONE: f64 = 0.30;
/// Colour distance from the sign's ground at which dirt starts to show, and is fully kept.
const GRIME_LOW: f32 = 18.0;
const GRIME_HIGH: f32 = 55.0;
/// How far from the ground a pixel must be to count as part of a mark.
const MARK_STEP: f32 = GRIME_LOW + 8.0;
/// A loose mark smaller than this share of the part is a speck of dirt.
const SPECK_SHARE: f64 = 0.002;
/// This share of fully see-through pixels, next to as much solid ones, makes a cut-out.
const CUTOUT_SHARE: f64 = 0.05;
const CLEAR_ALPHA: u8 = 8;
const SOLID_ALPHA: u8 = 247;
const FLAT_STEP: f32 = 30.0;
const FLAT_SHARE: f64 = 0.97;
const GREY_SATURATION: f64 = 0.08;
const GREY_SPREAD: f64 = 30.0;
/// A colour needs this much between its strongest and weakest channel for its hue to mean
/// something: below it, the pixel (or the ground) counts as grey.
const GROUND_COLOURED: f32 = 40.0;
const PIXEL_COLOURED: f32 = 20.0;
/// Hue gap from the ground, in degrees: up to the first it is the sign's own paint, faded or
/// scratched; from the second it is fully dirt.
const PAINT_HUE: f32 = 10.0;
const DIRT_HUE: f32 = 30.0;
/// The hues of mud and grass. On a ground in this range, hue cannot tell paint from dirt, so
/// every mark is kept.
const EARTH_HUES: std::ops::RangeInclusive<f32> = 20.0..=160.0;

/// The most common colour of a part: the ground the artwork sits on.
pub fn ground(image: &RgbaImage) -> [f32; 3] {
    let code = |p: &[u8; 4]| {
        (usize::from(p[0] >> 4) << 8) | (usize::from(p[1] >> 4) << 4) | usize::from(p[2] >> 4)
    };
    let mut counts = vec![0_u32; 4096];
    for pixel in image.pixels() {
        counts[code(&pixel.0)] += 1;
    }
    let top = (0..counts.len()).max_by_key(|&i| counts[i]).unwrap_or(0);
    let mut sums = [0_f64; 3];
    let mut found = 0_u32;
    for pixel in image.pixels().filter(|p| code(&p.0) == top) {
        for (c, sum) in sums.iter_mut().enumerate() {
            *sum += f64::from(pixel.0[c]);
        }
        found += 1;
    }
    sums.map(|s| (s / f64::from(found.max(1))) as f32)
}

fn distance(pixel: &image::Rgba<u8>, from: [f32; 3]) -> f32 {
    (0..3)
        .map(|c| (f32::from(pixel.0[c]) - from[c]).abs())
        .sum()
}

/// The hue of a colour in degrees, with the gap between its strongest and weakest channel.
fn hue([r, g, b]: [f32; 3]) -> (f32, f32) {
    let high = r.max(g).max(b);
    let chroma = high - r.min(g).min(b);
    if chroma <= 0.0 {
        return (0.0, 0.0);
    }
    let sixth = if high <= r {
        ((g - b) / chroma).rem_euclid(6.0)
    } else if high <= g {
        (b - r) / chroma + 2.0
    } else {
        (r - g) / chroma + 4.0
    };
    (sixth * 60.0, chroma)
}

/// How much of a mark is dirt rather than the old sign's paint (0 to 1). Faded paint keeps the
/// ground's hue, and laying it back would bring the old sponsor's colour onto the new banner.
fn not_paint(pixel: &image::Rgba<u8>, ground: [f32; 3]) -> f32 {
    let (theirs, ground_chroma) = hue(ground);
    let [r, g, b, _] = pixel.0;
    let (mine, chroma) = hue([r, g, b].map(f32::from));
    if ground_chroma < GROUND_COLOURED || EARTH_HUES.contains(&theirs) || chroma < PIXEL_COLOURED {
        return 1.0;
    }
    let apart = (mine - theirs).abs();
    let gap = apart.min(360.0 - apart);
    ((gap - PAINT_HUE) / (DIRT_HUE - PAINT_HUE)).clamp(0.0, 1.0)
}

/// The connected pieces (eight ways) of a mask, as lists of pixel indexes.
fn pieces(mask: &[bool], width: usize) -> Vec<Vec<usize>> {
    let height = mask.len() / width.max(1);
    let mut seen = vec![false; mask.len()];
    let mut out = Vec::new();
    for start in 0..mask.len() {
        if !mask[start] || seen[start] {
            continue;
        }
        seen[start] = true;
        let mut found = vec![start];
        let mut next = 0;
        while next < found.len() {
            let (x, y) = (found[next] % width, found[next] / width);
            next += 1;
            for ny in y.saturating_sub(1)..=(y + 1).min(height - 1) {
                for nx in x.saturating_sub(1)..=(x + 1).min(width - 1) {
                    let at = ny * width + nx;
                    if mask[at] && !seen[at] {
                        seen[at] = true;
                        found.push(at);
                    }
                }
            }
        }
        out.push(found);
    }
    out
}

fn dilate(mask: &mut [bool], width: usize, steps: u32) {
    for _ in 0..steps {
        let before = mask.to_vec();
        for (at, _) in before.iter().enumerate().filter(|(_, &on)| on) {
            let x = at % width;
            if x > 0 {
                mask[at - 1] = true;
            }
            if x + 1 < width {
                mask[at + 1] = true;
            }
            if at >= width {
                mask[at - width] = true;
            }
            if at + width < mask.len() {
                mask[at + width] = true;
            }
        }
    }
}

/// How strongly each pixel of one part is dirt (0 to 1), or `None` when the part is not
/// weathered. Dirt differs from the ground in the bottom zone and either grows from the foot of
/// the sign or is a loose speck. Anything reaching down from above the zone is artwork. A
/// straight, even foot line is paint, so the strip must be ragged to count. Marks in the
/// ground's own hue are the old paint and are left out.
pub fn part_grime(part: &RgbaImage) -> Option<Vec<f32>> {
    let (width, height) = (part.width() as usize, part.height() as usize);
    let zone_top = (height as f64 * (1.0 - GRIME_ZONE)) as usize;
    let zone_height = height - zone_top;
    if width == 0 || zone_height == 0 {
        return None;
    }
    let from = ground(part);
    let far: Vec<f32> = (zone_top..height)
        .flat_map(|y| (0..width).map(move |x| (x, y)))
        .map(|(x, y)| distance(part.get_pixel(x as u32, y as u32), from))
        .collect();
    let marks: Vec<bool> = far.iter().map(|&d| d > MARK_STEP).collect();
    let foot = zone_height.saturating_sub((height / 60).max(4));
    let speck_limit = (SPECK_SHARE * (width * height) as f64) as usize;
    let mut strip = vec![false; marks.len()];
    let mut specks = Vec::new();
    for piece in pieces(&marks, width) {
        // Pieces are found from their first pixel, so it is the highest one.
        if piece[0] < width {
            continue;
        }
        if piece.iter().any(|&at| at / width >= foot) {
            piece.iter().for_each(|&at| strip[at] = true);
        } else if piece.len() < speck_limit {
            specks.extend(piece);
        }
    }
    let reach: Vec<f64> = (0..width)
        .filter_map(|x| (0..zone_height).find(|&y| strip[y * width + x]))
        .map(|top| (zone_height - top) as f64)
        .collect();
    if (reach.len() as f64) < width as f64 * 0.5 {
        return None;
    }
    let mean = reach.iter().sum::<f64>() / reach.len() as f64;
    let spread =
        (reach.iter().map(|r| (r - mean).powi(2)).sum::<f64>() / reach.len() as f64).sqrt();
    if spread < (height as f64 * 0.008).max(2.0) {
        return None;
    }
    let mut keep = strip;
    specks.into_iter().for_each(|at| keep[at] = true);
    dilate(&mut keep, width, 2);
    let mut weight = vec![0.0_f32; width * height];
    for (i, (&d, &on)) in far.iter().zip(&keep).enumerate() {
        if on {
            let at = zone_top * width + i;
            let pixel = part.get_pixel((at % width) as u32, (at / width) as u32);
            weight[at] = ((d - GRIME_LOW) / (GRIME_HIGH - GRIME_LOW)).clamp(0.0, 1.0)
                * not_paint(pixel, from);
        }
    }
    Some(weight)
}

fn overlap(a: Region, b: Region) -> Option<Region> {
    let x = a.x.max(b.x);
    let y = a.y.max(b.y);
    let right = (a.x + a.width).min(b.x + b.width);
    let bottom = (a.y + a.height).min(b.y + b.height);
    (right > x && bottom > y).then(|| Region {
        x,
        y,
        width: right - x,
        height: bottom - y,
    })
}

/// Lays the stock's dirt back over the canvas. Dirt is judged board by board, since each sign
/// has its own foot, and only what falls inside `clip` is touched. Both pictures must be the
/// same size.
pub fn lay_dirt(canvas: &mut RgbaImage, stock: &RgbaImage, boards: &[Region], clip: Region) {
    for &board in boards {
        let Some(touched) = overlap(board, clip) else {
            continue;
        };
        let part =
            imageops::crop_imm(stock, board.x, board.y, board.width, board.height).to_image();
        let Some(weight) = part_grime(&part) else {
            continue;
        };
        for y in touched.y..touched.y + touched.height {
            for x in touched.x..touched.x + touched.width {
                let w = weight[((y - board.y) * board.width + (x - board.x)) as usize];
                if w <= 0.0 {
                    continue;
                }
                let dirt = stock.get_pixel(x, y);
                let under = canvas.get_pixel_mut(x, y);
                for c in 0..3 {
                    under.0[c] = (f32::from(under.0[c]) * (1.0 - w) + f32::from(dirt.0[c]) * w)
                        .round() as u8;
                }
            }
        }
    }
}

/// The stock at the size of the texture, so dirt and shape line up with the render.
pub fn at_size(stock: &RgbaImage, (width, height): (u32, u32)) -> RgbaImage {
    if stock.dimensions() == (width, height) {
        stock.clone()
    } else {
        imageops::resize(stock, width, height, FilterType::Triangle)
    }
}

/// A logo cut out on a see-through ground. An alpha channel that is empty or full everywhere
/// is a mask the track uses for something else, not a shape.
pub fn is_cutout(image: &RgbaImage) -> bool {
    let total = f64::from(image.width() * image.height()).max(1.0);
    let share =
        |keep: fn(u8) -> bool| image.pixels().filter(|p| keep(p.0[3])).count() as f64 / total;
    share(|a| a < CLEAR_ALPHA) > CUTOUT_SHARE && share(|a| a > SOLID_ALPHA) > CUTOUT_SHARE
}

/// A part with nothing to sell: one flat colour, or soft grey like a concrete block.
pub fn is_plain(part: &RgbaImage) -> bool {
    let total = f64::from(part.width() * part.height()).max(1.0);
    let from = ground(part);
    let flat = part
        .pixels()
        .filter(|p| distance(p, from) <= FLAT_STEP)
        .count() as f64;
    if flat / total > FLAT_SHARE {
        return true;
    }
    let (mut saturation, mut sum, mut squares) = (0.0, 0.0, 0.0);
    for pixel in part.pixels() {
        let [r, g, b, _] = pixel.0;
        let high = r.max(g).max(b);
        saturation += f64::from(high - r.min(g).min(b)) / f64::from(high.max(1));
        let grey = (f64::from(r) + f64::from(g) + f64::from(b)) / 3.0;
        sum += grey;
        squares += grey * grey;
    }
    let spread = (squares / total - (sum / total).powi(2)).max(0.0).sqrt();
    saturation / total < GREY_SATURATION && spread < GREY_SPREAD
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const NAVY: Rgba<u8> = Rgba([31, 38, 90, 255]);
    const DIRT: Rgba<u8> = Rgba([110, 95, 70, 255]);

    /// A navy sign with a ragged dirt strip along its foot and a yellow logo in the middle.
    fn weathered() -> RgbaImage {
        RgbaImage::from_fn(200, 100, |x, y| {
            let top = 88 + (x / 10 % 3) * 3;
            if y >= top {
                DIRT
            } else if (30..60).contains(&y) && (50..150).contains(&x) {
                Rgba([210, 180, 20, 255])
            } else {
                NAVY
            }
        })
    }

    fn whole(image: &RgbaImage) -> Region {
        Region {
            x: 0,
            y: 0,
            width: image.width(),
            height: image.height(),
        }
    }

    #[test]
    fn the_ragged_foot_is_dirt_and_the_logo_is_not() {
        let weight = part_grime(&weathered()).expect("weathered");

        assert!(weight[99 * 200 + 5] > 0.9);
        assert!(weight[45 * 200 + 100] < 0.01);
        assert!(weight[10 * 200 + 10] < 0.01);
    }

    #[test]
    fn faded_paint_of_the_old_sign_is_not_laid_back_but_grass_is() {
        let red = Rgba([178, 4, 49, 255]);
        let faded = Rgba([168, 45, 68, 255]);
        let grass = Rgba([70, 85, 45, 255]);
        let sign = RgbaImage::from_fn(200, 100, |x, y| {
            let top = 88 + (x / 10 % 3) * 3;
            if y >= top && x < 100 {
                grass
            } else if y >= top {
                faded
            } else {
                red
            }
        });

        let weight = part_grime(&sign).expect("weathered");

        assert!(weight[99 * 200 + 5] > 0.9);
        assert!(weight[99 * 200 + 150] < 0.01);
    }

    #[test]
    fn on_a_sign_the_colour_of_mud_every_mark_is_kept() {
        let yellow = Rgba([148, 125, 27, 255]);
        let grime = Rgba([105, 90, 35, 255]);
        let sign = RgbaImage::from_fn(200, 100, |x, y| {
            if y >= 88 + (x / 10 % 3) * 3 {
                grime
            } else {
                yellow
            }
        });

        let weight = part_grime(&sign).expect("weathered");

        assert!(weight[99 * 200 + 5] > 0.9);
    }

    #[test]
    fn a_straight_painted_foot_line_is_not_dirt() {
        let sign = RgbaImage::from_fn(200, 100, |_, y| if y >= 90 { DIRT } else { NAVY });

        assert!(part_grime(&sign).is_none());
    }

    #[test]
    fn dirt_is_laid_back_over_a_new_banner_inside_the_clip_only() {
        let stock = weathered();
        let mut canvas = RgbaImage::from_pixel(200, 100, Rgba([255, 255, 255, 255]));
        let clip = Region {
            x: 0,
            y: 0,
            width: 100,
            height: 100,
        };

        lay_dirt(&mut canvas, &stock, &[whole(&stock)], clip);

        assert_eq!(*canvas.get_pixel(5, 99), DIRT);
        assert_eq!(canvas.get_pixel(5, 10).0, [255, 255, 255, 255]);
        assert_eq!(canvas.get_pixel(150, 99).0, [255, 255, 255, 255]);
    }

    #[test]
    fn a_cut_out_has_both_see_through_and_solid_pixels() {
        let logo = RgbaImage::from_fn(100, 100, |x, _| {
            Rgba([200, 0, 0, if x < 30 { 0 } else { 255 }])
        });
        let empty_mask = RgbaImage::from_pixel(100, 100, Rgba([200, 0, 0, 0]));
        let solid = RgbaImage::from_pixel(100, 100, Rgba([200, 0, 0, 253]));

        assert!(is_cutout(&logo));
        assert!(!is_cutout(&empty_mask));
        assert!(!is_cutout(&solid));
    }

    #[test]
    fn flat_colour_and_soft_grey_are_plain_but_a_sign_is_not() {
        let flat = RgbaImage::from_pixel(100, 50, Rgba([181, 60, 68, 255]));
        let concrete = RgbaImage::from_fn(100, 50, |x, y| {
            let g = if y < 12 {
                168
            } else {
                128 + ((x + y) % 5) as u8
            };
            Rgba([g, g, g, 255])
        });

        assert!(is_plain(&flat));
        assert!(is_plain(&concrete));
        assert!(!is_plain(&weathered()));
    }
}
