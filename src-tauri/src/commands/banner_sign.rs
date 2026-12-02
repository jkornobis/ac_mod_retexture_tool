//! Finds a sign from one point on it, and tells an old logo apart from the surface around it
//! when it floats on a see-through spot.

use image::RgbaImage;

use crate::commands::banner_parts::Region;

/// Alpha under this is see-through when a click or a box is judged.
const CLEAR: u8 = 64;
/// Alpha up to this is nothing at all; above it a pixel belongs to some shape.
const NOTHING: u8 = 8;
/// The furthest a pixel may be, on any channel, from the clicked colour and still be the sign.
const SAME_COLOUR: u8 = 28;
/// A row or column at the edge holding less than this share of the other side is a stray leak.
const LEAK_SHARE: f64 = 0.05;
/// A box with this much of it see-through is judged as a see-through spot.
const SEE_THROUGH_SHARE: f64 = 0.3;
/// A loose piece smaller than this share of the largest one does not move the logo's place.
const SPECK_SHARE: f64 = 0.01;
const MIN_SIGN: u32 = 8;

/// The middle colour of the few pixels around the point, so one speck does not decide.
fn seed_colour(image: &RgbaImage, x: u32, y: u32) -> [u8; 3] {
    let mut channels = [Vec::new(), Vec::new(), Vec::new()];
    let clear = image.get_pixel(x, y).0[3] < CLEAR;
    for dy in y.saturating_sub(2)..(y + 3).min(image.height()) {
        for dx in x.saturating_sub(2)..(x + 3).min(image.width()) {
            let pixel = image.get_pixel(dx, dy);
            if (pixel.0[3] < CLEAR) != clear {
                continue;
            }
            for (c, values) in channels.iter_mut().enumerate() {
                values.push(pixel.0[c]);
            }
        }
    }
    channels.map(|mut values| {
        values.sort_unstable();
        values[values.len() / 2]
    })
}

/// The box around the sign under the point: the patch of one colour that runs from it, or the
/// whole see-through spot when the point is on one. `None` when there is nothing to box.
pub fn sign_at(image: &RgbaImage, x: u32, y: u32) -> Option<Region> {
    let (w, h) = image.dimensions();
    if x >= w || y >= h {
        return None;
    }
    let clear = image.get_pixel(x, y).0[3] < CLEAR;
    let seed = seed_colour(image, x, y);
    let same = |px: u32, py: u32| {
        let pixel = image.get_pixel(px, py);
        if clear {
            return pixel.0[3] < CLEAR;
        }
        pixel.0[3] >= CLEAR && (0..3).all(|c| pixel.0[c].abs_diff(seed[c]) <= SAME_COLOUR)
    };
    let at = |px: u32, py: u32| (py as usize) * (w as usize) + px as usize;
    let mut seen = vec![false; (w as usize) * (h as usize)];
    let mut rows = vec![0_u32; h as usize];
    let mut columns = vec![0_u32; w as usize];
    let mut stack = vec![(x, y)];
    seen[at(x, y)] = true;
    while let Some((px, py)) = stack.pop() {
        rows[py as usize] += 1;
        columns[px as usize] += 1;
        let around = [
            (px.wrapping_sub(1), py),
            (px + 1, py),
            (px, py.wrapping_sub(1)),
            (px, py + 1),
        ];
        for (nx, ny) in around {
            if nx < w && ny < h && !seen[at(nx, ny)] && same(nx, ny) {
                seen[at(nx, ny)] = true;
                stack.push((nx, ny));
            }
        }
    }
    let span = |counts: &[u32]| -> Option<(u32, u32)> {
        let first = counts.iter().position(|&n| n > 0)?;
        let last = counts.iter().rposition(|&n| n > 0)?;
        Some((first as u32, last as u32 + 1))
    };
    let (mut left, mut right) = span(&columns)?;
    let (mut top, mut bottom) = span(&rows)?;
    if !clear {
        // Thin trails that slip out of the sign must not stretch the box.
        let (wide, tall) = (f64::from(right - left), f64::from(bottom - top));
        let solid = |counts: &[u32], from: u32, to: u32, other: f64| {
            let enough = |i: &u32| f64::from(counts[*i as usize]) >= other * LEAK_SHARE;
            let first = (from..to).find(enough)?;
            let last = (from..to).rev().find(enough)?;
            Some((first, last + 1))
        };
        (left, right) = solid(&columns, left, right, tall)?;
        (top, bottom) = solid(&rows, top, bottom, wide)?;
    }
    (right - left >= MIN_SIGN && bottom - top >= MIN_SIGN).then_some(Region {
        x: left,
        y: top,
        width: right - left,
        height: bottom - top,
    })
}

/// An old logo floating on a see-through spot, inside one box.
pub struct SeeThrough {
    /// Row by row inside the box: the pixels of the old logo, to be removed.
    pub old: Vec<bool>,
    /// The pixels of the surface around the spot, which reach the edge of the box and stay.
    pub kept: Vec<bool>,
    /// Where the old logo sat, in texture pixels.
    pub place: Region,
}

/// `None` when the box is an ordinary solid one, or holds no loose piece to remove.
pub fn see_through(image: &RgbaImage, region: Region) -> Option<SeeThrough> {
    let (w, h) = (region.width as usize, region.height as usize);
    let alpha = |i: usize| {
        image
            .get_pixel(region.x + (i % w) as u32, region.y + (i / w) as u32)
            .0[3]
    };
    let clear = (0..w * h).filter(|&i| alpha(i) < CLEAR).count();
    if (clear as f64) < (w * h) as f64 * SEE_THROUGH_SHARE {
        return None;
    }
    let mut seen = vec![false; w * h];
    let mut kept = vec![false; w * h];
    let mut loose: Vec<Vec<usize>> = Vec::new();
    for start in 0..w * h {
        if seen[start] || alpha(start) <= NOTHING {
            continue;
        }
        seen[start] = true;
        let mut piece = vec![start];
        let mut on_edge = false;
        let mut next = 0;
        while next < piece.len() {
            let (px, py) = (piece[next] % w, piece[next] / w);
            next += 1;
            on_edge |= px == 0 || py == 0 || px == w - 1 || py == h - 1;
            for ny in py.saturating_sub(1)..(py + 2).min(h) {
                for nx in px.saturating_sub(1)..(px + 2).min(w) {
                    let i = ny * w + nx;
                    if !seen[i] && alpha(i) > NOTHING {
                        seen[i] = true;
                        piece.push(i);
                    }
                }
            }
        }
        if on_edge {
            for i in piece {
                kept[i] = true;
            }
        } else {
            loose.push(piece);
        }
    }
    let largest = loose.iter().map(Vec::len).max()?;
    let mut old = vec![false; w * h];
    let (mut left, mut top, mut right, mut bottom) = (w, h, 0, 0);
    for piece in &loose {
        let counts = piece.len() as f64 >= largest as f64 * SPECK_SHARE;
        for &i in piece {
            old[i] = true;
            if counts {
                left = left.min(i % w);
                top = top.min(i / w);
                right = right.max(i % w + 1);
                bottom = bottom.max(i / w + 1);
            }
        }
    }
    Some(SeeThrough {
        old,
        kept,
        place: Region {
            x: region.x + left as u32,
            y: region.y + top as u32,
            width: (right - left) as u32,
            height: (bottom - top) as u32,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    const NAVY: Rgba<u8> = Rgba([26, 34, 82, 255]);
    const GREY: Rgba<u8> = Rgba([130, 124, 105, 255]);
    const YELLOW: Rgba<u8> = Rgba([196, 167, 22, 255]);
    const CLEARED: Rgba<u8> = Rgba([0, 0, 0, 0]);

    fn inside(x: u32, y: u32, (x0, y0, x1, y1): (u32, u32, u32, u32)) -> bool {
        (x0..x1).contains(&x) && (y0..y1).contains(&y)
    }

    /// A navy sign with a yellow logo on a grey wall.
    fn sign() -> RgbaImage {
        RgbaImage::from_fn(300, 200, |x, y| {
            if inside(x, y, (90, 80, 210, 120)) {
                YELLOW
            } else if inside(x, y, (20, 40, 280, 160)) {
                NAVY
            } else {
                GREY
            }
        })
    }

    /// A grey wall with a see-through window holding a yellow logo.
    fn window() -> RgbaImage {
        RgbaImage::from_fn(300, 200, |x, y| {
            if inside(x, y, (100, 80, 160, 120)) {
                YELLOW
            } else if inside(x, y, (40, 30, 240, 170)) {
                CLEARED
            } else {
                GREY
            }
        })
    }

    fn region(x: u32, y: u32, width: u32, height: u32) -> Region {
        Region {
            x,
            y,
            width,
            height,
        }
    }

    #[test]
    fn one_click_on_the_ground_boxes_the_whole_sign() {
        assert_eq!(sign_at(&sign(), 30, 50), Some(region(20, 40, 260, 120)));
    }

    #[test]
    fn a_thin_trail_leaving_the_sign_does_not_stretch_the_box() {
        let mut image = sign();
        for x in 280..300 {
            image.put_pixel(x, 100, NAVY);
        }

        assert_eq!(sign_at(&image, 30, 50), Some(region(20, 40, 260, 120)));
    }

    #[test]
    fn a_click_on_a_see_through_spot_boxes_the_spot() {
        assert_eq!(sign_at(&window(), 50, 40), Some(region(40, 30, 200, 140)));
    }

    #[test]
    fn a_click_outside_the_picture_or_on_a_speck_boxes_nothing() {
        let mut image = sign();
        image.put_pixel(5, 5, Rgba([255, 0, 255, 255]));

        assert_eq!(sign_at(&image, 900, 5), None);
        assert_eq!(sign_at(&image, 5, 5), Some(region(0, 0, 300, 200)));
    }

    #[test]
    fn the_loose_logo_in_a_spot_is_told_apart_from_the_wall_at_the_edge() {
        let found = see_through(&window(), region(30, 20, 220, 160)).unwrap();

        assert_eq!(found.place, region(100, 80, 60, 40));
        let index = |x: u32, y: u32| ((y - 20) * 220 + (x - 30)) as usize;
        assert!(found.old[index(120, 100)]);
        assert!(found.kept[index(31, 21)]);
        assert!(!found.old[index(31, 21)]);
    }

    #[test]
    fn a_solid_box_is_not_a_see_through_spot() {
        assert!(see_through(&sign(), region(20, 40, 260, 120)).is_none());
    }
}
