use image::imageops::{self, FilterType};
use image::{Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::State;

use crate::commands::banner_blend::{composite, BlendMode};
use crate::commands::banner_cache::previews_dir;
use crate::commands::banner_library::BannerError;
use crate::commands::texture::{cached_texture_map, read_skin_dds, Kn5Cache};
use crate::converters::dds;

const MAX_TEXTURE_SIDE: u32 = 16384;
const OPAQUE: u8 = 255;
const HEX_DIGITS: usize = 6;
const HEX_RADIX: u32 = 16;
const MIN_SCALE: f64 = 0.1;
const MAX_SCALE: f64 = 4.0;

#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum FitMode {
    /// Squeeze the banner to the texture's exact shape.
    Stretch,
    /// Keep the banner's shape, centre it and fill the rest with the background.
    Contain,
    /// Keep the banner's shape, fill the texture and trim what overflows.
    Cover,
}

impl FitMode {
    fn label(self) -> &'static str {
        match self {
            FitMode::Stretch => "stretch",
            FitMode::Contain => "contain",
            FitMode::Cover => "cover",
        }
    }
}

/// Where to read the original texture from, so its transparency can be kept.
#[derive(Debug, Deserialize)]
#[serde(
    tag = "source",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum StockSource {
    Kn5 {
        kn5_path: String,
        texture_name: String,
    },
    Skin {
        mod_path: String,
        file_path: String,
    },
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct RenderedBanner {
    pub path: String,
    pub width: u32,
    pub height: u32,
}

/// Where the banner sits when it does not fill the texture, and how large it is. `align_x` and
/// `align_y` run from 0 (left, top) to 1 (right, bottom); `scale` multiplies the fitted size.
/// Stretch ignores both.
#[derive(Debug, Clone, Copy, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Placement {
    pub align_x: f64,
    pub align_y: f64,
    pub scale: f64,
}

impl Default for Placement {
    fn default() -> Self {
        Placement {
            align_x: 0.5,
            align_y: 0.5,
            scale: 1.0,
        }
    }
}

impl Placement {
    fn tag(self) -> String {
        format!(
            "{}-{}-{}",
            (self.align_x * 100.0).round(),
            (self.align_y * 100.0).round(),
            (self.scale * 100.0).round()
        )
    }
}

pub struct RenderSpec<'a> {
    pub width: u32,
    pub height: u32,
    pub backdrop: &'a str,
    pub fit: FitMode,
    pub placement: Placement,
    pub blend: BlendMode,
    /// An image that fills the texture in place of the plain `backdrop`, e.g. a flag.
    pub background: Option<&'a Path>,
    pub texture_name: &'a str,
}

fn parse_backdrop(hex: &str) -> Result<Rgba<u8>, BannerError> {
    let invalid = || BannerError::InvalidColor(hex.to_string());
    let digits = hex.strip_prefix('#').ok_or_else(invalid)?;
    if digits.len() != HEX_DIGITS || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(invalid());
    }
    let channel =
        |i: usize| u8::from_str_radix(&digits[i..i + 2], HEX_RADIX).map_err(|_| invalid());
    Ok(Rgba([channel(0)?, channel(2)?, channel(4)?, OPAQUE]))
}

impl RenderSpec<'_> {
    /// Stretch ignores placement, so it must not make two files for the same picture.
    fn placement_suffix(&self) -> String {
        match self.fit {
            FitMode::Stretch => String::new(),
            _ => format!("_{}", self.placement.tag()),
        }
    }

    fn blend_suffix(&self) -> String {
        match self.blend {
            BlendMode::Normal => String::new(),
            mode => format!("_{}", mode.label()),
        }
    }

    fn background_suffix(&self) -> String {
        self.background
            .and_then(Path::file_stem)
            .map_or_else(String::new, |s| {
                format!("_bg-{}", safe_name(&s.to_string_lossy()))
            })
    }
}

fn scaled(side: u32, factor: f64) -> u32 {
    ((f64::from(side) * factor).round() as u32).max(1)
}

fn aligned_offset(canvas: u32, size: u32, align: f64) -> i64 {
    ((f64::from(canvas) - f64::from(size)) * align.clamp(0.0, 1.0)).round() as i64
}

/// Sizes the banner for the chosen fit and returns it with the offset where it sits on the canvas.
/// An offset can be negative when the banner overflows; overlaying it trims what falls outside.
fn place(art: &RgbaImage, spec: &RenderSpec) -> (RgbaImage, i64, i64) {
    let (target_w, target_h) = (f64::from(spec.width), f64::from(spec.height));
    let (art_w, art_h) = (f64::from(art.width()), f64::from(art.height()));
    let fitted = match spec.fit {
        FitMode::Stretch => {
            let stretched = imageops::resize(art, spec.width, spec.height, FilterType::Lanczos3);
            return (stretched, 0, 0);
        }
        FitMode::Contain => (target_w / art_w).min(target_h / art_h),
        FitMode::Cover => (target_w / art_w).max(target_h / art_h),
    };
    let factor = fitted * spec.placement.scale.clamp(MIN_SCALE, MAX_SCALE);
    let (w, h) = (scaled(art.width(), factor), scaled(art.height(), factor));
    let resized = imageops::resize(art, w, h, FilterType::Lanczos3);
    let dx = aligned_offset(spec.width, w, spec.placement.align_x);
    let dy = aligned_offset(spec.height, h, spec.placement.align_y);
    (resized, dx, dy)
}

/// Fills the whole texture with the image, keeping its shape and trimming what overflows.
fn fill_canvas(image: &RgbaImage, width: u32, height: u32) -> RgbaImage {
    let factor = (f64::from(width) / f64::from(image.width()))
        .max(f64::from(height) / f64::from(image.height()));
    let resized = imageops::resize(
        image,
        scaled(image.width(), factor).max(width),
        scaled(image.height(), factor).max(height),
        FilterType::Lanczos3,
    );
    let x = (resized.width() - width) / 2;
    let y = (resized.height() - height) / 2;
    imageops::crop_imm(&resized, x, y, width, height).to_image()
}

fn safe_name(raw: &str) -> String {
    raw.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

/// Renders the banner at exactly the texture's size into `out_dir`. See-through areas and any
/// letterbox sit on `backdrop`; when `stock` is given its transparency becomes the result's, since
/// it belongs to the track geometry and not to the artwork.
pub fn render_banner_into(
    banner: &Path,
    spec: &RenderSpec,
    stock: Option<&RgbaImage>,
    out_dir: &Path,
) -> Result<RenderedBanner, BannerError> {
    let backdrop = parse_backdrop(spec.backdrop)?;
    let valid = 1..=MAX_TEXTURE_SIDE;
    if !valid.contains(&spec.width) || !valid.contains(&spec.height) {
        return Err(BannerError::InvalidSize {
            width: spec.width,
            height: spec.height,
            max: MAX_TEXTURE_SIDE,
        });
    }
    let art = image::open(banner)?.to_rgba8();
    let (placed, dx, dy) = place(&art, spec);
    let mut canvas = match spec.background {
        Some(path) => fill_canvas(&image::open(path)?.to_rgba8(), spec.width, spec.height),
        None => RgbaImage::from_pixel(spec.width, spec.height, backdrop),
    };
    composite(&mut canvas, &placed, dx, dy, spec.blend);
    if let Some(stock) = stock {
        let alpha = imageops::resize(stock, spec.width, spec.height, FilterType::Triangle);
        for (pixel, original) in canvas.pixels_mut().zip(alpha.pixels()) {
            pixel.0[3] = original.0[3];
        }
    }
    std::fs::create_dir_all(out_dir)?;
    let stem = banner
        .file_stem()
        .map_or_else(|| "banner".into(), |s| s.to_string_lossy());
    let name = format!(
        "{stem}__{}_{}x{}_{}_{}{}{}{}.png",
        safe_name(spec.texture_name),
        spec.width,
        spec.height,
        &spec.backdrop[1..],
        spec.fit.label(),
        spec.placement_suffix(),
        spec.blend_suffix(),
        spec.background_suffix()
    );
    let out_path: PathBuf = out_dir.join(name);
    canvas.save(&out_path)?;
    Ok(RenderedBanner {
        path: out_path.to_string_lossy().into_owned(),
        width: spec.width,
        height: spec.height,
    })
}

fn load_stock(source: &StockSource, cache: &Kn5Cache) -> Result<RgbaImage, String> {
    let bytes = match source {
        StockSource::Kn5 {
            kn5_path,
            texture_name,
        } => cached_texture_map(cache, kn5_path)?
            .get(&texture_name.to_ascii_lowercase())
            .cloned()
            .ok_or_else(|| format!("Not found: {texture_name}"))?,
        StockSource::Skin {
            mod_path,
            file_path,
        } => read_skin_dds(mod_path, file_path)?,
    };
    Ok(dds::decode_to_image(&bytes)
        .map_err(|e| e.to_string())?
        .to_rgba8())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn render_banner(
    banner_path: String,
    width: u32,
    height: u32,
    backdrop: String,
    fit: FitMode,
    placement: Placement,
    blend: BlendMode,
    background_path: Option<String>,
    texture_name: String,
    stock: Option<StockSource>,
    cache: State<'_, Kn5Cache>,
) -> Result<RenderedBanner, String> {
    let stock_image = stock.as_ref().map(|s| load_stock(s, &cache)).transpose()?;
    let out_dir = previews_dir().map_err(|e| e.to_string())?;
    let spec = RenderSpec {
        width,
        height,
        backdrop: &backdrop,
        fit,
        placement,
        blend,
        background: background_path.as_deref().map(Path::new),
        texture_name: &texture_name,
    };
    render_banner_into(
        Path::new(&banner_path),
        &spec,
        stock_image.as_ref(),
        &out_dir,
    )
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    const WHITE: &str = "#ffffff";
    const RED: Rgba<u8> = Rgba([200, 10, 10, OPAQUE]);
    const BLACK: Rgba<u8> = Rgba([0, 0, 0, OPAQUE]);

    fn spec(width: u32, height: u32, backdrop: &str, fit: FitMode) -> RenderSpec<'_> {
        RenderSpec {
            width,
            height,
            backdrop,
            fit,
            placement: Placement::default(),
            blend: BlendMode::Normal,
            background: None,
            texture_name: "board.dds",
        }
    }

    fn write_png(path: &Path, width: u32, height: u32, alpha: u8) {
        RgbaImage::from_pixel(width, height, Rgba([200, 10, 10, alpha]))
            .save(path)
            .expect("write fixture");
    }

    fn pixel_at(path: &str, x: u32, y: u32) -> Rgba<u8> {
        *image::open(path).expect("open").to_rgba8().get_pixel(x, y)
    }

    fn render(
        banner: &Path,
        spec: &RenderSpec,
        stock: Option<&RgbaImage>,
        dir: &Path,
    ) -> RenderedBanner {
        render_banner_into(banner, spec, stock, &dir.join("out")).expect("render")
    }

    fn fixture(name: &str, width: u32, height: u32, alpha: u8) -> (tempfile::TempDir, PathBuf) {
        let dir = tempdir().expect("tempdir");
        let banner = dir.path().join(name);
        write_png(&banner, width, height, alpha);
        (dir, banner)
    }

    #[test]
    fn stretch_fills_the_exact_texture_size() {
        let (dir, banner) = fixture("logo.png", 40, 10, OPAQUE);

        let spec = spec(64, 32, WHITE, FitMode::Stretch);
        let out = render(&banner, &spec, None, dir.path());

        assert_eq!(image::image_dimensions(&out.path).expect("dims"), (64, 32));
        assert!(out
            .path
            .ends_with("logo__board_dds_64x32_ffffff_stretch.png"));
        assert_eq!(pixel_at(&out.path, 0, 0), RED);
    }

    #[test]
    fn contain_keeps_the_shape_and_fills_the_rest_with_the_background() {
        let (dir, banner) = fixture("square.png", 10, 10, OPAQUE);

        let spec = spec(40, 20, "#000000", FitMode::Contain);
        let out = render(&banner, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 0, 10), BLACK);
        assert_eq!(pixel_at(&out.path, 20, 10), RED);
        assert_eq!(pixel_at(&out.path, 39, 10), BLACK);
    }

    #[test]
    fn a_background_image_replaces_the_plain_colour_behind_the_logo() {
        let (dir, logo) = fixture("logo.png", 10, 10, OPAQUE);
        let (_bg_dir, flag) = fixture("flag.png", 80, 40, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.placement.scale = 0.5;
        spec.background = Some(flag.as_path());

        let out = render(&logo, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 2, 2), RED);
        assert_eq!(pixel_at(&out.path, 20, 10), RED);
        assert!(out.path.ends_with("_bg-flag.png"));
    }

    #[test]
    fn a_background_of_another_shape_still_fills_the_texture() {
        let (dir, logo) = fixture("logo.png", 4, 4, OPAQUE);
        let (_bg_dir, tall) = fixture("tall.png", 10, 100, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.background = Some(tall.as_path());

        let out = render(&logo, &spec, None, dir.path());

        assert_eq!((out.width, out.height), (40, 20));
        assert_eq!(pixel_at(&out.path, 0, 0), RED);
        assert_eq!(pixel_at(&out.path, 39, 19), RED);
    }

    #[test]
    fn errors_when_the_background_is_not_an_image() {
        let (dir, logo) = fixture("logo.png", 4, 4, OPAQUE);
        let junk = dir.path().join("junk.png");
        std::fs::write(&junk, b"nope").expect("write");
        let mut spec = spec(8, 8, WHITE, FitMode::Contain);
        spec.background = Some(junk.as_path());

        assert!(render_banner_into(&logo, &spec, None, &dir.path().join("out")).is_err());
    }

    #[test]
    fn multiply_drops_the_white_box_around_a_logo_onto_the_background() {
        let dir = tempdir().expect("dir");
        let white_box = dir.path().join("box.png");
        RgbaImage::from_pixel(10, 10, Rgba([255, 255, 255, OPAQUE]))
            .save(&white_box)
            .expect("box");
        let (_bg_dir, flag) = fixture("flag.png", 40, 20, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Stretch);
        spec.background = Some(flag.as_path());
        spec.blend = BlendMode::Multiply;

        let out = render(&white_box, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 20, 10), RED);
        assert!(out.path.ends_with("_multiply_bg-flag.png"));
    }

    #[test]
    fn contain_sits_against_the_chosen_edge() {
        let (dir, banner) = fixture("a.png", 20, 20, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.placement.align_x = 0.0;

        let out = render(&banner, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 5, 10), RED);
        assert_eq!(pixel_at(&out.path, 30, 10), BLACK);
    }

    #[test]
    fn scale_shrinks_the_banner_around_its_anchor() {
        let (dir, banner) = fixture("a.png", 20, 20, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.placement.scale = 0.5;

        let out = render(&banner, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 20, 10), RED);
        assert_eq!(pixel_at(&out.path, 20, 2), BLACK);
        assert_eq!(pixel_at(&out.path, 12, 10), BLACK);
    }

    #[test]
    fn scale_and_alignment_are_kept_within_sane_bounds() {
        let (dir, banner) = fixture("a.png", 20, 20, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.placement = Placement {
            align_x: 9.0,
            align_y: -3.0,
            scale: 0.0,
        };

        let out = render(&banner, &spec, None, dir.path());

        assert_eq!((out.width, out.height), (40, 20));
    }

    #[test]
    fn each_placement_gets_its_own_file() {
        let (_dir, banner) = fixture("a.png", 20, 20, OPAQUE);
        let out = tempdir().expect("out");
        let centred = spec(40, 20, WHITE, FitMode::Contain);
        let mut left = spec(40, 20, WHITE, FitMode::Contain);
        left.placement.align_x = 0.0;

        let a = render_banner_into(&banner, &centred, None, out.path()).expect("a");
        let b = render_banner_into(&banner, &left, None, out.path()).expect("b");

        assert_ne!(a.path, b.path);
    }

    #[test]
    fn cover_fills_every_pixel_with_the_banner() {
        let (dir, banner) = fixture("square.png", 10, 10, OPAQUE);

        let spec = spec(40, 20, "#000000", FitMode::Cover);
        let out = render(&banner, &spec, None, dir.path());

        for (x, y) in [(0, 0), (39, 0), (0, 19), (39, 19), (20, 10)] {
            assert_eq!(pixel_at(&out.path, x, y), RED, "{x},{y}");
        }
    }

    #[test]
    fn cover_trims_a_banner_taller_than_the_texture() {
        let (dir, banner) = fixture("tall.png", 10, 40, OPAQUE);

        let spec = spec(20, 10, "#000000", FitMode::Cover);
        let out = render(&banner, &spec, None, dir.path());

        assert_eq!(image::image_dimensions(&out.path).expect("dims"), (20, 10));
        assert_eq!(pixel_at(&out.path, 10, 5), RED);
    }

    #[test]
    fn see_through_banner_sits_on_the_chosen_background() {
        let (dir, banner) = fixture("ghost.png", 4, 4, 0);

        for (hex, expected) in [
            (WHITE, [255, 255, 255]),
            ("#000000", [0, 0, 0]),
            ("#1A2b3C", [26, 43, 60]),
        ] {
            let spec = spec(4, 4, hex, FitMode::Stretch);
            let out = render(&banner, &spec, None, dir.path());
            let want = Rgba([expected[0], expected[1], expected[2], OPAQUE]);
            assert_eq!(pixel_at(&out.path, 0, 0), want, "{hex}");
        }
    }

    #[test]
    fn stock_transparency_becomes_the_result_transparency() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let mut stock = RgbaImage::from_pixel(8, 8, Rgba([1, 2, 3, OPAQUE]));
        stock.put_pixel(0, 0, Rgba([1, 2, 3, 0]));

        let spec = spec(8, 8, WHITE, FitMode::Stretch);
        let out = render(&banner, &spec, Some(&stock), dir.path());

        assert_eq!(pixel_at(&out.path, 0, 0).0[3], 0);
        assert_eq!(pixel_at(&out.path, 4, 4), RED);
    }

    #[test]
    fn stock_of_another_size_is_resampled_to_the_texture_size() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let stock = RgbaImage::from_pixel(4, 4, Rgba([1, 2, 3, 128]));

        let spec = spec(8, 8, WHITE, FitMode::Stretch);
        let out = render(&banner, &spec, Some(&stock), dir.path());

        assert_eq!(pixel_at(&out.path, 3, 3).0[3], 128);
    }

    #[test]
    fn each_option_gets_its_own_file() {
        let (dir, banner) = fixture("logo.png", 4, 4, OPAQUE);

        let specs = [
            spec(4, 4, WHITE, FitMode::Stretch),
            spec(4, 4, "#000000", FitMode::Stretch),
            spec(4, 4, WHITE, FitMode::Contain),
            RenderSpec {
                texture_name: "other.dds",
                ..spec(4, 4, WHITE, FitMode::Stretch)
            },
        ];
        let paths: Vec<String> = specs
            .iter()
            .map(|s| render(&banner, s, None, dir.path()).path)
            .collect();

        let unique: std::collections::HashSet<_> = paths.iter().collect();
        assert_eq!(unique.len(), paths.len());
    }

    #[test]
    fn rejects_malformed_background_colours() {
        let (dir, banner) = fixture("logo.png", 4, 4, OPAQUE);

        for hex in ["ffffff", "#fff", "#gggggg", "#ffffff00", ""] {
            let spec = spec(4, 4, hex, FitMode::Stretch);
            let result = render_banner_into(&banner, &spec, None, &dir.path().join("out"));
            assert!(matches!(result, Err(BannerError::InvalidColor(_))), "{hex}");
        }
    }

    #[test]
    fn rejects_zero_and_oversized_textures() {
        let (dir, banner) = fixture("logo.png", 4, 4, OPAQUE);

        for (w, h) in [(0, 4), (4, 0), (MAX_TEXTURE_SIDE + 1, 4)] {
            let spec = spec(w, h, WHITE, FitMode::Stretch);
            let result = render_banner_into(&banner, &spec, None, &dir.path().join("out"));
            assert!(
                matches!(result, Err(BannerError::InvalidSize { .. })),
                "{w}x{h}"
            );
        }
    }

    #[test]
    fn errors_when_the_banner_is_not_an_image() {
        let dir = tempdir().expect("tempdir");
        let banner = dir.path().join("bad.png");
        std::fs::write(&banner, "nope").expect("write");

        let spec = spec(4, 4, WHITE, FitMode::Stretch);
        let result = render_banner_into(&banner, &spec, None, &dir.path().join("out"));

        assert!(matches!(result, Err(BannerError::Image(_))));
    }

    #[test]
    fn stock_source_reports_missing_files() {
        let cache = Kn5Cache::default();
        let skin = StockSource::Skin {
            mod_path: "/no/mod".into(),
            file_path: "/no/mod/a.dds".into(),
        };
        let kn5 = StockSource::Kn5 {
            kn5_path: "/no/car.kn5".into(),
            texture_name: "a.dds".into(),
        };
        assert!(load_stock(&skin, &cache).is_err());
        assert!(load_stock(&kn5, &cache).is_err());
    }

    #[test]
    fn stock_source_reads_a_skin_dds_inside_the_mod() {
        use image_dds::{dds_from_image, ImageFormat, Mipmaps, Quality};
        let dir = tempdir().expect("tempdir");
        let file = dir.path().join("skin.dds");
        let img = RgbaImage::from_pixel(8, 8, Rgba([9, 9, 9, OPAQUE]));
        let dds = dds_from_image(
            &img,
            ImageFormat::BC1RgbaUnorm,
            Quality::Fast,
            Mipmaps::Disabled,
        )
        .expect("encode");
        let mut bytes = Vec::new();
        dds.write(&mut bytes).expect("write");
        std::fs::write(&file, bytes).expect("save");
        let source = StockSource::Skin {
            mod_path: dir.path().to_string_lossy().into_owned(),
            file_path: file.to_string_lossy().into_owned(),
        };

        let stock = load_stock(&source, &Kn5Cache::default()).expect("stock");

        assert_eq!(stock.dimensions(), (8, 8));
    }

    #[test]
    fn fit_mode_and_stock_source_parse_from_the_frontend_shape() {
        let fit: FitMode = serde_json::from_str("\"contain\"").expect("fit");
        assert_eq!(fit, FitMode::Contain);
        let json = r#"{"source":"kn5","kn5Path":"/a.kn5","textureName":"t.dds"}"#;
        let stock: StockSource = serde_json::from_str(json).expect("stock");
        assert!(matches!(stock, StockSource::Kn5 { .. }));
    }
}
