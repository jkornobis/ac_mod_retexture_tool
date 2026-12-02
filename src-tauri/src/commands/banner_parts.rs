use image::imageops::{self, FilterType};
use image::RgbaImage;
use serde::{Deserialize, Serialize};

use crate::commands::banner_wear::is_plain;

const MAX_SIDE: u32 = 1024;
/// A pixel row (or column) counts as a seam when this share of it changes colour sharply.
const SEAM_SHARE: f64 = 0.8;
/// The summed colour change between neighbouring pixels that counts as "sharp".
const SEAM_STEP: i32 = 45;
/// A band shorter than this is a fragment, not a board.
const MIN_BAND: f64 = 100.0;
/// A column narrower than this share of the picture is not a board.
const MIN_COLUMN_SHARE: f64 = 0.2;

/// A rectangle of a texture, in its own pixels.
#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Region {
    pub x: u32,
    pub y: u32,
    pub width: u32,
    pub height: u32,
}

impl Region {
    pub fn fits_in(self, width: u32, height: u32) -> bool {
        self.width > 0
            && self.height > 0
            && self.x.saturating_add(self.width) <= width
            && self.y.saturating_add(self.height) <= height
    }
}

/// How far two neighbouring pixels differ, summed over the colour channels.
fn step(a: &image::Rgba<u8>, b: &image::Rgba<u8>) -> i32 {
    (0..3)
        .map(|c| (i32::from(a.0[c]) - i32::from(b.0[c])).abs())
        .sum()
}

/// Positions (in the small image) where a seam runs across the whole of one axis, kept only
/// when the piece they close is at least `min_piece` long.
fn cuts(image: &RgbaImage, horizontal: bool, min_piece: f64) -> Vec<u32> {
    let (w, h) = image.dimensions();
    let (along, across) = if horizontal { (h, w) } else { (w, h) };
    let mut edges = vec![0_u32];
    for i in 1..=along {
        let is_end = i == along;
        let is_seam = !is_end && {
            let sharp = (0..across)
                .filter(|&j| {
                    let (p, q) = if horizontal {
                        (image.get_pixel(j, i - 1), image.get_pixel(j, i))
                    } else {
                        (image.get_pixel(i - 1, j), image.get_pixel(i, j))
                    };
                    step(p, q) > SEAM_STEP
                })
                .count();
            sharp as f64 / f64::from(across) > SEAM_SHARE
        };
        let last = edges[edges.len() - 1];
        if (is_seam || is_end) && f64::from(i - last) >= min_piece {
            edges.push(i);
        }
    }
    if let Some(end) = edges.last_mut() {
        *end = along;
    }
    edges
}

/// Finds the boards packed into a texture: horizontal bands cut at full-width seams, and, only
/// for a texture that is a single band, wide columns cut at full-height seams. A texture with
/// no packed boards comes back as one region, the whole texture.
pub fn detect_boards(image: &RgbaImage) -> Vec<Region> {
    let (width, height) = image.dimensions();
    let scale = (f64::from(MAX_SIDE) / f64::from(width.max(height))).min(1.0);
    let small_w = ((f64::from(width) * scale) as u32).max(1);
    let small_h = ((f64::from(height) * scale) as u32).max(1);
    let small = imageops::resize(image, small_w, small_h, FilterType::Triangle);
    let back = |v: u32, full: u32, small_len: u32| {
        if v >= small_len {
            full
        } else {
            (f64::from(v) / scale).round() as u32
        }
    };

    let rows = cuts(&small, true, MIN_BAND * scale);
    let mut out = Vec::new();
    for pair in rows.windows(2) {
        let (y0, y1) = (
            back(pair[0], height, small_h),
            back(pair[1], height, small_h),
        );
        out.push(Region {
            x: 0,
            y: y0,
            width,
            height: y1 - y0,
        });
    }
    if out.len() == 1 {
        let columns = cuts(&small, false, f64::from(small_w) * MIN_COLUMN_SHARE);
        if columns.len() > 2 {
            out = columns
                .windows(2)
                .map(|pair| {
                    let (x0, x1) = (back(pair[0], width, small_w), back(pair[1], width, small_w));
                    Region {
                        x: x0,
                        y: 0,
                        width: x1 - x0,
                        height,
                    }
                })
                .collect();
        }
    }
    out
}

/// How alike two plain blocks must be, pixel shape for pixel shape, to be one template.
const SAME_LAYOUT: f64 = 0.98;
/// A block flatter than this matches every other flat block, so it proves nothing.
const MIN_TEXTURE: f64 = 4.0;

fn greys(image: &RgbaImage, region: Region) -> Vec<f64> {
    imageops::crop_imm(image, region.x, region.y, region.width, region.height)
        .to_image()
        .pixels()
        .map(|p| (f64::from(p.0[0]) + f64::from(p.0[1]) + f64::from(p.0[2])) / 3.0)
        .collect()
}

fn mean_and_spread(values: &[f64]) -> (f64, f64) {
    let count = values.len().max(1) as f64;
    let mean = values.iter().sum::<f64>() / count;
    let spread = (values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / count).sqrt();
    (mean, spread)
}

fn correlation(a: &[f64], b: &[f64]) -> f64 {
    let ((ma, sa), (mb, sb)) = (mean_and_spread(a), mean_and_spread(b));
    if a.len() != b.len() || sa < MIN_TEXTURE || sb < MIN_TEXTURE {
        return 0.0;
    }
    let sum: f64 = a.iter().zip(b).map(|(x, y)| (x - ma) * (y - mb)).sum();
    sum / (a.len() as f64 * sa * sb)
}

/// Gives a sheet the cuts of another sheet built on the same template: both the same size, both
/// ending in the same plain block. Cuts that would leave a fragment are not taken.
pub fn share_cuts(
    image: &RgbaImage,
    boards: &[Region],
    other: &RgbaImage,
    other_boards: &[Region],
) -> Vec<Region> {
    let (Some(&last), Some(&theirs)) = (boards.last(), other_boards.last()) else {
        return boards.to_vec();
    };
    let one_template = image.dimensions() == other.dimensions()
        && boards.len() > 1
        && last == theirs
        && last.width == image.width()
        && is_plain(&imageops::crop_imm(image, last.x, last.y, last.width, last.height).to_image())
        && correlation(&greys(image, last), &greys(other, theirs)) >= SAME_LAYOUT;
    if !one_template {
        return boards.to_vec();
    }
    let mut edges: Vec<u32> = boards.iter().map(|r| r.y).collect();
    edges.push(image.height());
    for cut in other_boards.iter().map(|r| r.y) {
        if edges
            .iter()
            .all(|&e| f64::from(cut.abs_diff(e)) >= MIN_BAND)
        {
            edges.push(cut);
            edges.sort_unstable();
        }
    }
    edges
        .windows(2)
        .map(|pair| Region {
            x: 0,
            y: pair[0],
            width: image.width(),
            height: pair[1] - pair[0],
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    fn band(image: &mut RgbaImage, y0: u32, y1: u32, colour: [u8; 3]) {
        for y in y0..y1 {
            for x in 0..image.width() {
                image.put_pixel(x, y, Rgba([colour[0], colour[1], colour[2], 255]));
            }
        }
    }

    #[test]
    fn a_plain_texture_is_one_region() {
        let image = RgbaImage::from_pixel(200, 300, Rgba([10, 10, 10, 255]));

        let regions = detect_boards(&image);

        assert_eq!(regions.len(), 1);
        assert_eq!(
            regions[0],
            Region {
                x: 0,
                y: 0,
                width: 200,
                height: 300
            }
        );
    }

    #[test]
    fn stacked_boards_are_cut_at_the_seams() {
        let mut image = RgbaImage::new(200, 400);
        band(&mut image, 0, 150, [250, 200, 0]);
        band(&mut image, 150, 300, [0, 0, 0]);
        band(&mut image, 300, 400, [0, 120, 40]);

        let regions = detect_boards(&image);

        let rows: Vec<(u32, u32)> = regions.iter().map(|r| (r.y, r.height)).collect();
        assert_eq!(rows, vec![(0, 150), (150, 150), (300, 100)]);
        assert!(regions.iter().all(|r| r.x == 0 && r.width == 200));
    }

    #[test]
    fn a_seam_leaving_a_fragment_is_ignored() {
        let mut image = RgbaImage::new(200, 400);
        band(&mut image, 0, 380, [250, 200, 0]);
        band(&mut image, 380, 400, [0, 0, 0]);

        assert_eq!(detect_boards(&image).len(), 1);
    }

    #[test]
    fn side_by_side_boards_are_cut_when_the_texture_is_one_band() {
        let mut image = RgbaImage::from_pixel(400, 100, Rgba([250, 200, 0, 255]));
        for y in 0..100 {
            for x in 200..400 {
                image.put_pixel(x, y, Rgba([0, 0, 0, 255]));
            }
        }

        let regions = detect_boards(&image);

        let columns: Vec<(u32, u32)> = regions.iter().map(|r| (r.x, r.width)).collect();
        assert_eq!(columns, vec![(0, 200), (200, 200)]);
    }

    /// Two signs over a concrete block; a strong seam between the signs only when asked.
    fn template(top: [u8; 3], bottom: [u8; 3]) -> RgbaImage {
        let mut image = RgbaImage::new(200, 400);
        band(&mut image, 0, 150, top);
        band(&mut image, 150, 300, bottom);
        for y in 300..400 {
            for x in 0..200 {
                let g = if y < 320 { 170 } else { 125 };
                image.put_pixel(x, y, Rgba([g, g, g, 255]));
            }
        }
        image
    }

    #[test]
    fn a_sheet_of_the_same_template_borrows_the_cut_it_could_not_find() {
        let hidden = template([31, 38, 90], [31, 38, 90]);
        let clear = template([200, 0, 40], [0, 90, 40]);
        let own = detect_boards(&hidden);

        let shared = share_cuts(&hidden, &own, &clear, &detect_boards(&clear));

        assert_eq!(own.len(), 2);
        let rows: Vec<(u32, u32)> = shared.iter().map(|r| (r.y, r.height)).collect();
        assert_eq!(rows, vec![(0, 150), (150, 150), (300, 100)]);
    }

    #[test]
    fn a_sheet_with_a_different_bottom_block_keeps_its_own_cuts() {
        let hidden = template([31, 38, 90], [31, 38, 90]);
        let mut other = template([200, 0, 40], [0, 90, 40]);
        for y in 300..400 {
            for x in 0..200 {
                let g = if x < 100 { 170 } else { 125 };
                other.put_pixel(x, y, Rgba([g, g, g, 255]));
            }
        }
        let own = detect_boards(&hidden);

        assert_eq!(
            share_cuts(&hidden, &own, &other, &detect_boards(&other)),
            own
        );
    }

    #[test]
    fn a_region_must_lie_inside_the_texture() {
        let region = Region {
            x: 10,
            y: 0,
            width: 50,
            height: 20,
        };

        assert!(region.fits_in(60, 20));
        assert!(!region.fits_in(59, 20));
        assert!(!Region {
            x: 0,
            y: 0,
            width: 0,
            height: 5
        }
        .fits_in(10, 10));
    }
}
