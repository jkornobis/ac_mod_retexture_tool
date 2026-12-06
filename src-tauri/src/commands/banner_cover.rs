//! Covers an old sponsor with a colour block and puts a see-through logo on it, so the real
//! surface around it stays.

use image::imageops::{self, FilterType};
use image::{Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::Path;
use tauri::State;

use crate::commands::banner_cache::{previews_dir, prune_dir, PREVIEWS_KEPT};
use crate::commands::banner_library::BannerError;
use crate::commands::banner_parts::{detect_boards, Region};
use crate::commands::banner_render::{
    load_stock, place, safe_name, FitMode, Placement, StockSource,
};
use crate::commands::banner_sign::{see_through, sign_at, SeeThrough};
use crate::commands::banner_tint::{tint, LogoColor};
use crate::commands::banner_wear::{at_size, is_cutout, lay_dirt};
use crate::commands::texture::Kn5Cache;

const MIN_LOGO_SCALE: f64 = 0.05;

/// One sponsor to hide: where, in what colour, and the logo to put on the block.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CoverPatch {
    pub region: Region,
    /// `#rrggbb`; left out, it is taken from the edge of the box.
    pub color: Option<String>,
    pub logo_path: Option<String>,
    /// How much of the box the logo fills, 0 to 1.
    pub scale: f64,
    /// The picture at `logo_path` is a whole banner that fills the box.
    #[serde(default)]
    pub whole: bool,
    /// The Studio's logo colours: as drawn, inverted or white.
    #[serde(default)]
    pub logo_color: LogoColor,
    /// How a whole banner fills the box: stretched, kept whole inside it, or filling it with the
    /// overflow cut off. The box is only a mask over the picture.
    #[serde(default = "stretch")]
    pub fit: FitMode,
    /// Where the picture sits in the box when it does not fill it exactly: 0 is left or top,
    /// 1 right or bottom.
    #[serde(default = "middle")]
    pub align_x: f64,
    #[serde(default = "middle")]
    pub align_y: f64,
}

fn stretch() -> FitMode {
    FitMode::Stretch
}

fn middle() -> f64 {
    0.5
}

/// Where a space left over round (or an overflow past) a picture is shared: `align` of it comes first.
fn offset(space: u32, size: u32, align: f64) -> i64 {
    ((f64::from(space) - f64::from(size)) * align.clamp(0.0, 1.0)).round() as i64
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoveredTexture {
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// The colour used for each patch, in the same order.
    pub colors: Vec<String>,
    /// For each patch, whether it sat on a see-through spot, where no block is drawn.
    pub cutouts: Vec<bool>,
}

pub struct Covered {
    pub image: RgbaImage,
    pub colors: Vec<String>,
    pub cutouts: Vec<bool>,
}

fn parse_colour(hex: &str) -> Result<[u8; 3], BannerError> {
    let invalid = || BannerError::InvalidColor(hex.to_string());
    let digits = hex.strip_prefix('#').ok_or_else(invalid)?;
    if digits.len() != 6 || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(invalid());
    }
    let channel = |i: usize| u8::from_str_radix(&digits[i..i + 2], 16).map_err(|_| invalid());
    Ok([channel(0)?, channel(2)?, channel(4)?])
}

/// The middle value of the ring just inside the box edge. It lies on the sign's own ground,
/// even when the box is drawn right up to the next sign.
pub fn edge_colour(image: &RgbaImage, region: Region) -> [u8; 3] {
    let gap = (image.width() / 300)
        .max(2)
        .min(region.width.min(region.height) / 6);
    let (left, top) = (region.x + gap, region.y + gap);
    let right = region.x + region.width - 1 - gap;
    let bottom = region.y + region.height - 1 - gap;
    let mut channels = [Vec::new(), Vec::new(), Vec::new()];
    let mut take = |x: u32, y: u32| {
        let pixel = image.get_pixel(x, y);
        for (c, values) in channels.iter_mut().enumerate() {
            values.push(pixel.0[c]);
        }
    };
    for i in 0..=40 {
        let x = left + (right - left) * i / 40;
        let y = top + (bottom - top) * i / 40;
        take(x, top);
        take(x, bottom);
        take(left, y);
        take(right, y);
    }
    channels.map(|mut values| {
        values.sort_unstable();
        values[values.len() / 2]
    })
}

fn picture(path: &str, colour: LogoColor) -> Result<RgbaImage, BannerError> {
    let mut art = image::open(Path::new(path))?.to_rgba8();
    tint(&mut art, colour);
    Ok(art)
}

/// The logo as it fills `scale` of a space, without its see-through margin.
fn fitted(path: &str, patch: &CoverPatch, (w, h): (u32, u32)) -> Result<RgbaImage, BannerError> {
    let art = trimmed(&picture(path, patch.logo_color)?);
    let fit = (f64::from(w) / f64::from(art.width())).min(f64::from(h) / f64::from(art.height()))
        * patch.scale.clamp(MIN_LOGO_SCALE, 1.0);
    let size = |side: u32| ((f64::from(side) * fit).round() as u32).max(1);
    Ok(imageops::resize(
        &art,
        size(art.width()),
        size(art.height()),
        FilterType::Lanczos3,
    ))
}

/// A whole banner as the box shows it, with where it starts against the box's top left corner.
/// That is negative when the banner overflows, since the box only masks it.
fn stretched(path: &str, patch: &CoverPatch) -> Result<(RgbaImage, i64, i64), BannerError> {
    Ok(place(
        &picture(path, patch.logo_color)?,
        (patch.region.width, patch.region.height),
        patch.fit,
        Placement {
            align_x: patch.align_x,
            align_y: patch.align_y,
            scale: 1.0,
        },
    ))
}

/// The logo without its see-through margin, so the size slider means the visible logo.
fn trimmed(logo: &RgbaImage) -> RgbaImage {
    let mut bounds: Option<(u32, u32, u32, u32)> = None;
    for (x, y, pixel) in logo.enumerate_pixels() {
        if pixel.0[3] > 0 {
            let (a, b, c, d) = bounds.unwrap_or((x, y, x, y));
            bounds = Some((a.min(x), b.min(y), c.max(x), d.max(y)));
        }
    }
    match bounds {
        Some((a, b, c, d)) => imageops::crop_imm(logo, a, b, c - a + 1, d - b + 1).to_image(),
        None => logo.clone(),
    }
}

fn block(patch: &CoverPatch, colour: [u8; 3]) -> Result<RgbaImage, BannerError> {
    let (w, h) = (patch.region.width, patch.region.height);
    let mut out = RgbaImage::from_pixel(w, h, Rgba([colour[0], colour[1], colour[2], 255]));
    match &patch.logo_path {
        Some(path) if patch.whole => {
            let (art, dx, dy) = stretched(path, patch)?;
            imageops::overlay(&mut out, &art, dx, dy);
        }
        Some(path) => {
            let art = fitted(path, patch, (w, h))?;
            let dx = offset(w, art.width(), patch.align_x);
            let dy = offset(h, art.height(), patch.align_y);
            imageops::overlay(&mut out, &art, dx, dy);
        }
        None => {}
    }
    Ok(out)
}

/// On a see-through spot there is no block: the old logo is removed and the new picture takes
/// its place, never painting over the surface around the spot.
fn swap_cutout(
    canvas: &mut RgbaImage,
    stock: &RgbaImage,
    patch: &CoverPatch,
    spot: &SeeThrough,
) -> Result<(), BannerError> {
    let region = patch.region;
    let index = |x: u32, y: u32| (y as usize) * (region.width as usize) + x as usize;
    // The colour the sheet mostly hides where it shows nothing. Some views ignore the
    // transparency, so no trace of the old logo may stay in the hidden colour.
    let mut hidden: [Vec<u8>; 3] = [Vec::new(), Vec::new(), Vec::new()];
    for y in 0..region.height {
        for x in 0..region.width {
            let pixel = stock.get_pixel(region.x + x, region.y + y);
            if pixel.0[3] == 0 {
                for (c, values) in hidden.iter_mut().enumerate() {
                    values.push(pixel.0[c]);
                }
            }
        }
    }
    let [r, g, b] = hidden.map(|mut values| {
        values.sort_unstable();
        values.get(values.len() / 2).copied().unwrap_or(0)
    });
    // Everything in the box that is not the surface around the spot goes, faint edges included.
    for y in 0..region.height {
        for x in 0..region.width {
            if !spot.kept[index(x, y)] {
                canvas.put_pixel(region.x + x, region.y + y, Rgba([r, g, b, 0]));
            }
        }
    }
    let Some(path) = &patch.logo_path else {
        return Ok(());
    };
    let (art, left, top) = if patch.whole {
        let (art, dx, dy) = stretched(path, patch)?;
        (art, i64::from(region.x) + dx, i64::from(region.y) + dy)
    } else {
        let place = spot.place;
        let art = fitted(path, patch, (place.width, place.height))?;
        let dx = offset(place.width, art.width().min(place.width), patch.align_x);
        let dy = offset(place.height, art.height().min(place.height), patch.align_y);
        (art, i64::from(place.x) + dx, i64::from(place.y) + dy)
    };
    let (box_left, box_top) = (i64::from(region.x), i64::from(region.y));
    let (box_right, box_bottom) = (
        box_left + i64::from(region.width),
        box_top + i64::from(region.height),
    );
    for (ax, ay, pixel) in art.enumerate_pixels() {
        let (x, y) = (left + i64::from(ax), top + i64::from(ay));
        // The box is a mask: whatever of the picture falls outside it is left out.
        let in_box = x >= box_left && y >= box_top && x < box_right && y < box_bottom;
        if pixel.0[3] > 0
            && in_box
            && !spot.kept[index((x - box_left) as u32, (y - box_top) as u32)]
        {
            canvas.put_pixel(x as u32, y as u32, *pixel);
        }
    }
    Ok(())
}

/// Draws every patch on top of `base` (or the stock). A solid box gets a block, lays the stock
/// dirt back and keeps the stock transparency unless the texture is itself a cut-out; a
/// see-through spot only has its old logo swapped.
pub fn cover_texture(
    stock: &RgbaImage,
    base: Option<&RgbaImage>,
    patches: &[CoverPatch],
) -> Result<Covered, BannerError> {
    let size = stock.dimensions();
    let boards = detect_boards(stock);
    let keeps_alpha = !is_cutout(stock);
    let mut canvas = at_size(base.unwrap_or(stock), size);
    let mut colors = Vec::new();
    let mut cutouts = Vec::new();
    let mut spots = Vec::new();
    for patch in patches {
        let region = patch.region;
        if !region.fits_in(size.0, size.1) {
            return Err(BannerError::InvalidRegion {
                x: region.x,
                y: region.y,
                width: region.width,
                height: region.height,
                texture_width: size.0,
                texture_height: size.1,
            });
        }
        let colour = match &patch.color {
            Some(hex) => parse_colour(hex)?,
            None => edge_colour(stock, region),
        };
        colors.push(format!(
            "#{:02x}{:02x}{:02x}",
            colour[0], colour[1], colour[2]
        ));
        let spot = see_through(stock, region);
        cutouts.push(spot.is_some());
        if let Some(spot) = spot {
            swap_cutout(&mut canvas, stock, patch, &spot)?;
            spots.push(region);
            continue;
        }
        imageops::replace(
            &mut canvas,
            &block(patch, colour)?,
            i64::from(region.x),
            i64::from(region.y),
        );
        lay_dirt(&mut canvas, stock, &boards, region);
    }
    if keeps_alpha {
        // The stock transparency holds everywhere but on the spots whose shape was changed.
        let in_spot = |x: u32, y: u32| {
            spots.iter().any(|r: &Region| {
                (r.x..r.x + r.width).contains(&x) && (r.y..r.y + r.height).contains(&y)
            })
        };
        for (x, y, pixel) in canvas.enumerate_pixels_mut() {
            if !in_spot(x, y) {
                pixel.0[3] = stock.get_pixel(x, y).0[3];
            }
        }
    }
    Ok(Covered {
        image: canvas,
        colors,
        cutouts,
    })
}

/// The box around the sign at one point of a texture, for covering it in one click.
#[tauri::command]
pub fn find_sign(
    x: u32,
    y: u32,
    stock: StockSource,
    cache: State<'_, Kn5Cache>,
) -> Result<Option<Region>, String> {
    Ok(sign_at(&load_stock(&stock, &cache)?, x, y))
}

#[tauri::command]
pub fn cover_sponsor(
    patches: Vec<CoverPatch>,
    stock: StockSource,
    base_path: Option<String>,
    texture_name: String,
    cache: State<'_, Kn5Cache>,
) -> Result<CoveredTexture, String> {
    let stock = load_stock(&stock, &cache)?;
    let base = base_path
        .as_deref()
        .map(|path| image::open(path).map(|i| i.to_rgba8()))
        .transpose()
        .map_err(|e| e.to_string())?;
    let covered = cover_texture(&stock, base.as_ref(), &patches).map_err(|e| e.to_string())?;
    let canvas = covered.image;
    let out_dir = previews_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&out_dir).map_err(|e| e.to_string())?;
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_nanos());
    let out = out_dir.join(format!("cover__{}_{stamp}.png", safe_name(&texture_name)));
    canvas.save(&out).map_err(|e| e.to_string())?;
    // Housekeeping must never fail a render that worked.
    let _ = prune_dir(&out_dir, PREVIEWS_KEPT, &out);
    Ok(CoveredTexture {
        path: out.to_string_lossy().into_owned(),
        width: canvas.width(),
        height: canvas.height(),
        colors: covered.colors,
        cutouts: covered.cutouts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    const RED: Rgba<u8> = Rgba([140, 30, 41, 253]);

    /// A red sign with a white "sponsor" in the middle, on a grey wall.
    fn wall() -> RgbaImage {
        RgbaImage::from_fn(300, 200, |x, y| {
            if !(20..280).contains(&x) || !(40..160).contains(&y) {
                Rgba([150, 150, 148, 253])
            } else if (80..220).contains(&x) && (80..120).contains(&y) {
                Rgba([235, 235, 235, 253])
            } else {
                RED
            }
        })
    }

    fn patch(logo_path: Option<String>, color: Option<&str>) -> CoverPatch {
        CoverPatch {
            region: Region {
                x: 40,
                y: 60,
                width: 220,
                height: 80,
            },
            color: color.map(str::to_string),
            logo_path,
            scale: 0.5,
            whole: false,
            logo_color: LogoColor::Original,
            fit: FitMode::Stretch,
            align_x: 0.5,
            align_y: 0.5,
        }
    }

    #[test]
    fn the_block_takes_the_ground_colour_and_leaves_the_wall_alone() {
        let stock = wall();

        let covered = cover_texture(&stock, None, &[patch(None, None)]).unwrap();
        let (out, colours) = (covered.image, covered.colors);

        assert_eq!(colours, vec!["#8c1e29".to_string()]);
        assert_eq!(*out.get_pixel(150, 100), RED);
        assert_eq!(out.get_pixel(5, 5), stock.get_pixel(5, 5));
        assert_eq!(out.get_pixel(30, 50), stock.get_pixel(30, 50));
    }

    #[test]
    fn the_logo_sits_in_the_middle_of_the_block_without_its_margin() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("logo.png");
        RgbaImage::from_fn(100, 100, |x, y| {
            let inside = (25..75).contains(&x) && (25..75).contains(&y);
            Rgba([0, 255, 0, if inside { 255 } else { 0 }])
        })
        .save(&path)
        .unwrap();
        let logo = Some(path.to_string_lossy().into_owned());

        let out = cover_texture(&wall(), None, &[patch(logo, Some("#000000"))])
            .unwrap()
            .image;

        // Half of an 80 pixel tall box: a 40 pixel square in the middle.
        assert_eq!(out.get_pixel(150, 100).0, [0, 255, 0, 253]);
        assert_eq!(out.get_pixel(133, 83).0, [0, 255, 0, 253]);
        assert_eq!(out.get_pixel(125, 100).0, [0, 0, 0, 253]);
    }

    #[test]
    fn covers_are_added_on_top_of_what_is_already_queued() {
        let queued = RgbaImage::from_pixel(300, 200, Rgba([1, 2, 3, 255]));

        let out = cover_texture(&wall(), Some(&queued), &[patch(None, Some("#102030"))])
            .unwrap()
            .image;

        assert_eq!(out.get_pixel(5, 5).0, [1, 2, 3, 253]);
        assert_eq!(out.get_pixel(150, 100).0, [16, 32, 48, 253]);
    }

    #[test]
    fn a_whole_banner_fills_the_box_and_nothing_more() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("banner.png");
        RgbaImage::from_pixel(40, 10, Rgba([0, 255, 0, 255]))
            .save(&path)
            .unwrap();
        let mut whole = patch(Some(path.to_string_lossy().into_owned()), None);
        whole.whole = true;
        let stock = wall();

        let out = cover_texture(&stock, None, &[whole]).unwrap().image;

        assert_eq!(out.get_pixel(40, 60).0, [0, 255, 0, 253]);
        assert_eq!(out.get_pixel(259, 139).0, [0, 255, 0, 253]);
        assert_eq!(out.get_pixel(39, 60), stock.get_pixel(39, 60));
        assert_eq!(out.get_pixel(260, 139), stock.get_pixel(260, 139));
    }

    #[test]
    fn a_whole_banner_can_fill_the_box_and_be_moved_inside_it() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("banner.png");
        // A banner twice as wide as the box: left half green, right half blue.
        RgbaImage::from_fn(440, 80, |x, _| {
            if x < 220 {
                Rgba([0, 255, 0, 255])
            } else {
                Rgba([0, 0, 255, 255])
            }
        })
        .save(&path)
        .unwrap();
        let mut whole = patch(Some(path.to_string_lossy().into_owned()), None);
        whole.whole = true;
        whole.fit = FitMode::Cover;
        let stock = wall();

        whole.align_x = 0.0;
        let left = cover_texture(&stock, None, &[whole.clone()]).unwrap().image;
        whole.align_x = 1.0;
        let right = cover_texture(&stock, None, &[whole]).unwrap().image;

        // The box is only a mask: moving the banner shows another part of it.
        assert_eq!(left.get_pixel(150, 100).0, [0, 255, 0, 253]);
        assert_eq!(right.get_pixel(150, 100).0, [0, 0, 255, 253]);
        assert_eq!(left.get_pixel(39, 100), stock.get_pixel(39, 100));
        assert_eq!(right.get_pixel(260, 100), stock.get_pixel(260, 100));
    }

    #[test]
    fn a_logo_can_be_moved_inside_its_block() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("logo.png");
        RgbaImage::from_pixel(40, 40, Rgba([0, 255, 0, 255]))
            .save(&path)
            .unwrap();
        let mut moved = patch(Some(path.to_string_lossy().into_owned()), Some("#000000"));
        moved.align_x = 0.0;
        moved.align_y = 0.0;

        let out = cover_texture(&wall(), None, &[moved]).unwrap().image;

        // Half of an 80 pixel tall box, pushed to its top left corner.
        assert_eq!(out.get_pixel(45, 65).0, [0, 255, 0, 253]);
        assert_eq!(out.get_pixel(150, 100).0, [0, 0, 0, 253]);
    }

    #[test]
    fn an_inverted_black_logo_is_white_and_its_see_through_ground_stays() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("black.png");
        RgbaImage::from_fn(100, 100, |x, y| {
            let ring = (20..80).contains(&x) && (20..80).contains(&y);
            let hole = (40..60).contains(&x) && (40..60).contains(&y);
            Rgba([0, 0, 0, if ring && !hole { 255 } else { 0 }])
        })
        .save(&path)
        .unwrap();
        let mut over = patch(Some(path.to_string_lossy().into_owned()), Some("#1a2252"));
        over.logo_color = LogoColor::Inverted;
        over.scale = 1.0;

        let out = cover_texture(&wall(), None, &[over]).unwrap().image;

        assert_eq!(out.get_pixel(115, 100).0, [255, 255, 255, 253]);
        assert_eq!(out.get_pixel(150, 100).0, [26, 34, 82, 253]);
    }

    #[test]
    fn a_see_through_spot_swaps_the_old_logo_with_no_block() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("logo.png");
        RgbaImage::from_pixel(10, 10, Rgba([0, 255, 0, 255]))
            .save(&path)
            .unwrap();
        // A wall, a see-through window in it, and a wide old logo in the window.
        let stock = RgbaImage::from_fn(300, 200, |x, y| {
            if (100..180).contains(&x) && (80..120).contains(&y) {
                Rgba([196, 167, 22, 255])
            } else if (40..240).contains(&x) && (30..170).contains(&y) {
                Rgba([0, 0, 0, 0])
            } else {
                Rgba([150, 150, 148, 255])
            }
        });
        let mut over = patch(Some(path.to_string_lossy().into_owned()), None);
        over.region = Region {
            x: 30,
            y: 20,
            width: 220,
            height: 160,
        };
        over.scale = 1.0;

        let covered = cover_texture(&stock, None, &[over]).unwrap();
        let out = covered.image;

        assert_eq!(covered.cutouts, vec![true]);
        // The new square logo sits where the old one was, as tall as it was.
        assert_eq!(out.get_pixel(140, 100).0, [0, 255, 0, 255]);
        assert_eq!(out.get_pixel(105, 100).0, [0, 0, 0, 0]);
        assert_eq!(out.get_pixel(60, 40).0, [0, 0, 0, 0]);
        assert_eq!(out.get_pixel(35, 25), stock.get_pixel(35, 25));
    }

    #[test]
    fn a_box_outside_the_texture_and_a_bad_colour_are_refused() {
        let mut outside = patch(None, None);
        outside.region.x = 200;

        assert!(cover_texture(&wall(), None, &[outside]).is_err());
        assert!(cover_texture(&wall(), None, &[patch(None, Some("red"))]).is_err());
    }
}
