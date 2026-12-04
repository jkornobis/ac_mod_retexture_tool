use image::imageops::{self, FilterType};
use image::{Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::State;

use crate::commands::banner_cache::{previews_dir, prune_dir, PREVIEWS_KEPT};
use crate::commands::banner_cloth::{shade, ClothStyle, Drape};
use crate::commands::banner_library::BannerError;
use crate::commands::banner_lines::{emboss, LineStyle};
use crate::commands::banner_parts::{detect_boards, share_cuts, Region};
use crate::commands::banner_pattern::{paint, Pattern};
use crate::commands::banner_tint::{tint, LogoColor};
use crate::commands::banner_wear::{at_size, is_plain, lay_dirt};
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

/// How a tall texture is worked on: laid flat so the logo reads along it, then turned back.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum Turn {
    /// Work on the texture as it is.
    #[default]
    None,
    /// Lay it flat, then turn the result a quarter clockwise.
    Cw,
    /// Lay it flat, then turn the result a quarter counter-clockwise.
    Ccw,
}

/// Which way up the logo goes when the texture is laid flat to be worked on.
#[derive(Debug, Clone, Copy, Default, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LogoTurn {
    /// A portrait logo ends up upright after the texture is turned back; a landscape one reads
    /// along the flag.
    #[default]
    Auto,
    /// Leave the logo as it is on the flat picture.
    Off,
    /// Turn the logo a quarter clockwise, whatever its shape.
    Rotate,
}

impl LogoTurn {
    fn label(self) -> &'static str {
        match self {
            LogoTurn::Auto => "auto",
            LogoTurn::Off => "off",
            LogoTurn::Rotate => "rotate",
        }
    }
}

impl Turn {
    fn label(self) -> &'static str {
        match self {
            Turn::None => "none",
            Turn::Cw => "cw",
            Turn::Ccw => "ccw",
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
    pub logo_color: LogoColor,
    pub logo_turn: LogoTurn,
    pub turn: Turn,
    /// How windy the cloth folds are, 0 to 1; `None` leaves the banner flat.
    pub cloth: Option<f64>,
    pub cloth_style: ClothStyle,
    /// How big the folds are and how they are drawn out.
    pub cloth_drape: Drape,
    pub lines: LineStyle,
    /// Lines in a full ribbon: more is denser.
    pub lines_count: u32,
    /// Slides the lines down by this share of the height; negative slides them up.
    pub lines_shift: f64,
    /// Whether the folds also cross the logo; otherwise the logo sits flat on the folded cloth.
    pub folds_over_logo: bool,
    /// An image laid over the backdrop and pattern, e.g. a flag, with its own fit and position.
    pub background: Option<&'a Path>,
    pub background_fit: FitMode,
    pub background_placement: Placement,
    /// A plain construction over the backdrop colour.
    pub pattern: Pattern,
    pub pattern_color: &'a str,
    pub pattern_cells: u32,
    pub texture_name: &'a str,
    /// Whether the result takes the stock's transparency over. The stock's dirt is kept either way.
    pub keep_alpha: bool,
    /// For a cut-out logo: the banner alone on a see-through ground, so it brings its own shape.
    pub own_shape: bool,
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

    fn logo_color_suffix(&self) -> String {
        match self.logo_color {
            LogoColor::Original => String::new(),
            color => format!("_logo-{}", color.label()),
        }
    }

    fn logo_turn_suffix(&self) -> String {
        match self.logo_turn {
            LogoTurn::Auto => String::new(),
            turn => format!("_logoturn-{}", turn.label()),
        }
    }

    /// Turns the logo so it ends up the right way up once a turned texture is turned back.
    fn orient(&self, art: RgbaImage) -> RgbaImage {
        let portrait = art.height() > art.width();
        match (self.logo_turn, self.turn, self.is_turned()) {
            (LogoTurn::Rotate, _, _) => imageops::rotate90(&art),
            (LogoTurn::Auto, Turn::Cw, true) if portrait => imageops::rotate270(&art),
            (LogoTurn::Auto, Turn::Ccw, true) if portrait => imageops::rotate90(&art),
            _ => art,
        }
    }

    fn turn_suffix(&self) -> String {
        match self.turn {
            Turn::None => String::new(),
            turn => format!("_turn-{}", turn.label()),
        }
    }

    /// The size the picture is composed at: a turned tall texture is worked on lying flat.
    fn work_size(&self) -> (u32, u32) {
        if self.turn != Turn::None && self.height > self.width {
            (self.height, self.width)
        } else {
            (self.width, self.height)
        }
    }

    fn is_turned(&self) -> bool {
        self.work_size() != (self.width, self.height)
    }

    fn cloth_suffix(&self) -> String {
        match self.cloth {
            None => String::new(),
            Some(windy) if self.folds_over_logo => {
                format!(
                    "_cloth-{}-{}{}-over",
                    self.cloth_style.label(),
                    percent(windy),
                    self.drape_tag()
                )
            }
            Some(windy) => format!(
                "_cloth-{}-{}{}",
                self.cloth_style.label(),
                percent(windy),
                self.drape_tag()
            ),
        }
    }

    /// Left out at the default so older file names stay as they were.
    fn drape_tag(&self) -> String {
        if self.cloth_drape == Drape::default() {
            return String::new();
        }
        format!(
            "-z{}-s{}",
            (self.cloth_drape.zoom * 100.0).round(),
            (self.cloth_drape.stretch * 100.0).round()
        )
    }

    fn lines_suffix(&self) -> String {
        match self.lines {
            LineStyle::None => String::new(),
            style => format!(
                "_lines-{}-{}-{}",
                style.label(),
                self.lines_count,
                (self.lines_shift * 100.0).round()
            ),
        }
    }

    fn pattern_suffix(&self) -> String {
        match self.pattern {
            Pattern::None => String::new(),
            pattern => format!(
                "_pat-{}-{}-{}",
                pattern.label(),
                self.pattern_color.trim_start_matches('#'),
                self.pattern_cells
            ),
        }
    }

    fn background_suffix(&self) -> String {
        self.background
            .and_then(Path::file_stem)
            .map_or_else(String::new, |s| {
                let place = match self.background_fit {
                    FitMode::Stretch => "stretch".to_string(),
                    fit => format!("{}-{}", fit.label(), self.background_placement.tag()),
                };
                format!("_bg-{}-{place}", safe_name(&s.to_string_lossy()))
            })
    }
}

fn percent(windy: f64) -> u32 {
    (windy.clamp(0.0, 1.0) * 100.0).round() as u32
}

/// Lays the cloth folds over the picture so far.
fn fold(canvas: &mut RgbaImage, spec: &RenderSpec) {
    if let Some(windy) = spec.cloth {
        shade(canvas, spec.cloth_style, windy, spec.cloth_drape);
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
pub(crate) fn place(
    art: &RgbaImage,
    (width, height): (u32, u32),
    fit: FitMode,
    placement: Placement,
) -> (RgbaImage, i64, i64) {
    let (target_w, target_h) = (f64::from(width), f64::from(height));
    let (art_w, art_h) = (f64::from(art.width()), f64::from(art.height()));
    let fitted = match fit {
        FitMode::Stretch => {
            let stretched = imageops::resize(art, width, height, FilterType::Lanczos3);
            return (stretched, 0, 0);
        }
        FitMode::Contain => (target_w / art_w).min(target_h / art_h),
        FitMode::Cover => (target_w / art_w).max(target_h / art_h),
    };
    let factor = fitted * placement.scale.clamp(MIN_SCALE, MAX_SCALE);
    let (w, h) = (scaled(art.width(), factor), scaled(art.height(), factor));
    let resized = imageops::resize(art, w, h, FilterType::Lanczos3);
    let dx = aligned_offset(width, w, placement.align_x);
    let dy = aligned_offset(height, h, placement.align_y);
    (resized, dx, dy)
}

pub(crate) fn safe_name(raw: &str) -> String {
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
    let mut canvas = draw(banner, spec)?;
    if let (Some(stock), false) = (stock, spec.own_shape) {
        let stock = at_size(stock, canvas.dimensions());
        let everything = Region {
            x: 0,
            y: 0,
            width: canvas.width(),
            height: canvas.height(),
        };
        lay_dirt(&mut canvas, &stock, &detect_boards(&stock), everything);
        if spec.keep_alpha {
            keep_stock_alpha(&mut canvas, &stock);
        }
    }
    save_render(banner, spec, &canvas, "", out_dir)
}

/// Makes the banner at the size of `spec`, before the stock transparency is applied.
fn draw(banner: &Path, spec: &RenderSpec) -> Result<RgbaImage, BannerError> {
    let backdrop = parse_backdrop(spec.backdrop)?;
    let valid = 1..=MAX_TEXTURE_SIDE;
    if !valid.contains(&spec.width) || !valid.contains(&spec.height) {
        return Err(BannerError::InvalidSize {
            width: spec.width,
            height: spec.height,
            max: MAX_TEXTURE_SIDE,
        });
    }
    let mut art = image::open(banner)?.to_rgba8();
    tint(&mut art, spec.logo_color);
    let art = spec.orient(art);
    let work = spec.work_size();
    if spec.own_shape {
        // A logo is never squeezed out of shape here, and nothing is drawn behind it.
        let fit = match spec.fit {
            FitMode::Stretch => FitMode::Contain,
            fit => fit,
        };
        let (placed, dx, dy) = place(&art, work, fit, spec.placement);
        let mut canvas = RgbaImage::from_pixel(work.0, work.1, Rgba([0, 0, 0, 0]));
        imageops::replace(&mut canvas, &placed, dx, dy);
        return Ok(turned_back(canvas, spec));
    }
    let (placed, dx, dy) = place(&art, work, spec.fit, spec.placement);
    let mut canvas = RgbaImage::from_pixel(work.0, work.1, backdrop);
    if spec.pattern != Pattern::None {
        paint(
            &mut canvas,
            spec.pattern,
            parse_backdrop(spec.pattern_color)?,
            spec.pattern_cells,
        );
    }
    emboss(&mut canvas, spec.lines, spec.lines_count, spec.lines_shift);
    if let Some(path) = spec.background {
        let flag = image::open(path)?.to_rgba8();
        let (laid, fx, fy) = place(&flag, work, spec.background_fit, spec.background_placement);
        imageops::overlay(&mut canvas, &laid, fx, fy);
    }
    if spec.folds_over_logo {
        imageops::overlay(&mut canvas, &placed, dx, dy);
        fold(&mut canvas, spec);
    } else {
        fold(&mut canvas, spec);
        imageops::overlay(&mut canvas, &placed, dx, dy);
    }
    Ok(turned_back(canvas, spec))
}

/// A tall texture is worked on lying flat; this stands it up again.
fn turned_back(canvas: RgbaImage, spec: &RenderSpec) -> RgbaImage {
    if !spec.is_turned() {
        return canvas;
    }
    match spec.turn {
        Turn::Ccw => imageops::rotate270(&canvas),
        _ => imageops::rotate90(&canvas),
    }
}

/// The stock's transparency belongs to the track geometry, so the result takes it over.
pub(crate) fn keep_stock_alpha(canvas: &mut RgbaImage, stock: &RgbaImage) {
    let alpha = if stock.dimensions() == canvas.dimensions() {
        stock.clone()
    } else {
        imageops::resize(stock, canvas.width(), canvas.height(), FilterType::Triangle)
    };
    for (pixel, original) in canvas.pixels_mut().zip(alpha.pixels()) {
        pixel.0[3] = original.0[3];
    }
}

/// Renders the banner into one board of the texture and leaves the rest of the texture as it is:
/// the texture comes from `base` (an earlier render of the same texture) or else the stock, so
/// several boards of one texture can be dressed one after another.
pub fn render_part_into(
    banner: &Path,
    spec: &RenderSpec,
    region: Region,
    texture: (u32, u32),
    base: Option<&RgbaImage>,
    stock: Option<&RgbaImage>,
    out_dir: &Path,
) -> Result<RenderedBanner, BannerError> {
    if !region.fits_in(texture.0, texture.1) {
        return Err(BannerError::InvalidRegion {
            x: region.x,
            y: region.y,
            width: region.width,
            height: region.height,
            texture_width: texture.0,
            texture_height: texture.1,
        });
    }
    let art = draw(banner, spec)?;
    let mut full = match base.or(stock) {
        Some(source) if source.dimensions() == texture => source.clone(),
        Some(source) => imageops::resize(source, texture.0, texture.1, FilterType::Triangle),
        None => RgbaImage::from_pixel(texture.0, texture.1, parse_backdrop(spec.backdrop)?),
    };
    imageops::replace(&mut full, &art, i64::from(region.x), i64::from(region.y));
    if let (Some(stock), false) = (stock, spec.own_shape) {
        let stock = at_size(stock, texture);
        lay_dirt(&mut full, &stock, &[region], region);
        if spec.keep_alpha {
            keep_stock_alpha(&mut full, &stock);
        }
    }
    let suffix = format!("_part-{}-{}", region.x, region.y);
    save_render(banner, spec, &full, &suffix, out_dir)
}

fn save_render(
    banner: &Path,
    spec: &RenderSpec,
    canvas: &RgbaImage,
    extra: &str,
    out_dir: &Path,
) -> Result<RenderedBanner, BannerError> {
    std::fs::create_dir_all(out_dir)?;
    let stem = banner
        .file_stem()
        .map_or_else(|| "banner".into(), |s| s.to_string_lossy());
    let shape = if spec.own_shape { "_cut" } else { "" };
    let name = format!(
        "{stem}__{}_{}x{}_{}_{}{}{}{}{}{}{}{}{}{}{shape}.png",
        safe_name(spec.texture_name),
        spec.width,
        spec.height,
        &spec.backdrop[1..],
        spec.fit.label(),
        spec.placement_suffix(),
        spec.logo_color_suffix(),
        spec.logo_turn_suffix(),
        spec.turn_suffix(),
        spec.cloth_suffix(),
        spec.lines_suffix(),
        spec.pattern_suffix(),
        spec.background_suffix(),
        extra
    );
    let out_path: PathBuf = out_dir.join(name);
    canvas.save(&out_path)?;
    Ok(RenderedBanner {
        path: out_path.to_string_lossy().into_owned(),
        width: canvas.width(),
        height: canvas.height(),
    })
}

pub(crate) fn load_stock(source: &StockSource, cache: &Kn5Cache) -> Result<RgbaImage, String> {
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

/// A board and what is known about it.
#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DetectedBoard {
    #[serde(flatten)]
    pub region: Region,
    /// Not a sign (blank or concrete), so it is left as it is unless asked.
    pub plain: bool,
    /// The whole texture is a cut-out logo: a new banner should bring its own shape.
    pub cutout: bool,
}

/// The boards of a texture. `siblings` are other textures of the same size: a sheet built on the
/// same template as one of them gets the cuts it could not find on its own.
pub fn describe_boards(image: &RgbaImage, siblings: &[RgbaImage]) -> Vec<DetectedBoard> {
    let mut boards = detect_boards(image);
    for sibling in siblings {
        boards = share_cuts(image, &boards, sibling, &detect_boards(sibling));
    }
    let cutout = crate::commands::banner_wear::is_cutout(image);
    let several = boards.len() > 1;
    boards
        .into_iter()
        .map(|region| DetectedBoard {
            region,
            plain: several
                && is_plain(
                    &imageops::crop_imm(image, region.x, region.y, region.width, region.height)
                        .to_image(),
                ),
            cutout,
        })
        .collect()
}

/// The boards packed into a texture, so a banner can be made for one of them.
#[tauri::command]
pub fn detect_texture_boards(
    stock: StockSource,
    siblings: Option<Vec<StockSource>>,
    cache: State<'_, Kn5Cache>,
) -> Result<Vec<DetectedBoard>, String> {
    let image = load_stock(&stock, &cache)?;
    // Only a sheet that ends in a plain block can share a layout, so others skip the decoding.
    let ends_plain = detect_boards(&image).last().is_some_and(|r| {
        r.height < image.height()
            && is_plain(&imageops::crop_imm(&image, r.x, r.y, r.width, r.height).to_image())
    });
    let siblings: Vec<RgbaImage> = if ends_plain {
        siblings
            .unwrap_or_default()
            .iter()
            .filter_map(|source| load_stock(source, &cache).ok())
            .filter(|other| other.dimensions() == image.dimensions())
            .collect()
    } else {
        Vec::new()
    };
    Ok(describe_boards(&image, &siblings))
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
    logo_color: LogoColor,
    logo_turn: LogoTurn,
    turn: Turn,
    cloth_windy: Option<f64>,
    cloth_style: ClothStyle,
    cloth_zoom: f64,
    cloth_stretch: f64,
    lines: LineStyle,
    lines_count: u32,
    lines_shift: f64,
    folds_over_logo: bool,
    pattern: Pattern,
    pattern_color: String,
    pattern_cells: u32,
    background_path: Option<String>,
    background_fit: FitMode,
    background_placement: Placement,
    texture_name: String,
    stock: Option<StockSource>,
    region: Option<Region>,
    base_path: Option<String>,
    keep_alpha: Option<bool>,
    own_shape: Option<bool>,
    cache: State<'_, Kn5Cache>,
) -> Result<RenderedBanner, String> {
    let stock_image = stock.as_ref().map(|s| load_stock(s, &cache)).transpose()?;
    let out_dir = previews_dir().map_err(|e| e.to_string())?;
    let (spec_width, spec_height) = region.map_or((width, height), |r| (r.width, r.height));
    let spec = RenderSpec {
        width: spec_width,
        height: spec_height,
        backdrop: &backdrop,
        fit,
        placement,
        logo_color,
        logo_turn,
        turn,
        cloth: cloth_windy,
        cloth_style,
        cloth_drape: Drape {
            zoom: cloth_zoom,
            stretch: cloth_stretch,
        },
        lines,
        lines_count,
        lines_shift,
        folds_over_logo,
        pattern,
        pattern_color: &pattern_color,
        pattern_cells,
        background: background_path.as_deref().map(Path::new),
        background_fit,
        background_placement,
        texture_name: &texture_name,
        keep_alpha: keep_alpha.unwrap_or(true),
        own_shape: own_shape.unwrap_or(false),
    };
    let rendered = match region {
        Some(region) => {
            let base = base_path
                .as_deref()
                .map(|path| image::open(path).map(|i| i.to_rgba8()))
                .transpose()
                .map_err(|e| e.to_string())?;
            render_part_into(
                Path::new(&banner_path),
                &spec,
                region,
                (width, height),
                base.as_ref(),
                stock_image.as_ref(),
                &out_dir,
            )
        }
        None => render_banner_into(
            Path::new(&banner_path),
            &spec,
            stock_image.as_ref(),
            &out_dir,
        ),
    }
    .map_err(|e| e.to_string())?;
    // Housekeeping must never fail a render that worked.
    let _ = prune_dir(&out_dir, PREVIEWS_KEPT, Path::new(&rendered.path));
    Ok(rendered)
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
            logo_color: LogoColor::Original,
            logo_turn: LogoTurn::Auto,
            turn: Turn::None,
            cloth: None,
            cloth_style: ClothStyle::Satin,
            cloth_drape: Drape::default(),
            lines: LineStyle::None,
            lines_count: crate::commands::banner_lines::DEFAULT_COUNT,
            lines_shift: 0.0,
            folds_over_logo: false,
            pattern: Pattern::None,
            pattern_color: "#000000",
            pattern_cells: 8,
            background: None,
            background_fit: FitMode::Cover,
            background_placement: Placement::default(),
            texture_name: "board.dds",
            keep_alpha: true,
            own_shape: false,
        }
    }

    #[test]
    fn a_weathered_stock_keeps_its_dirt_with_or_without_its_transparency() {
        let (dir, banner) = fixture("logo.png", 200, 100, OPAQUE);
        let dirt = Rgba([110, 95, 70, OPAQUE]);
        let stock = RgbaImage::from_fn(200, 100, |x, y| {
            if y >= 88 + (x / 10 % 3) * 3 {
                dirt
            } else {
                Rgba([31, 38, 90, OPAQUE])
            }
        });
        for keep_alpha in [true, false] {
            let mut spec = spec(200, 100, WHITE, FitMode::Stretch);
            spec.keep_alpha = keep_alpha;

            let out = render(&banner, &spec, Some(&stock), dir.path());

            assert_eq!(pixel_at(&out.path, 5, 99), dirt);
            assert_eq!(pixel_at(&out.path, 5, 10), RED);
        }
    }

    #[test]
    fn a_cut_out_banner_brings_its_own_shape_and_is_not_squeezed() {
        let (dir, banner) = fixture("square.png", 10, 10, OPAQUE);
        let stock = RgbaImage::from_pixel(40, 20, Rgba([1, 1, 1, OPAQUE]));
        let mut spec = spec(40, 20, "#000000", FitMode::Stretch);
        spec.own_shape = true;

        let out = render(&banner, &spec, Some(&stock), dir.path());

        assert_eq!(pixel_at(&out.path, 20, 10), RED);
        assert_eq!(pixel_at(&out.path, 2, 10).0[3], 0);
        assert!(out.path.ends_with("_cut.png"));
    }

    #[test]
    fn plain_parts_of_a_packed_sheet_are_marked() {
        let sheet = RgbaImage::from_fn(200, 300, |x, y| match y {
            0..150 if (50..150).contains(&x) && (50..100).contains(&y) => RED,
            0..150 => Rgba([250, 200, 0, OPAQUE]),
            _ => BLACK,
        });

        let boards = describe_boards(&sheet, &[]);

        assert_eq!(
            boards.iter().map(|b| b.plain).collect::<Vec<_>>(),
            vec![false, true]
        );
        assert!(boards.iter().all(|b| !b.cutout));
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
        assert!(out.path.ends_with("_bg-flag-cover-50-50-100.png"));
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
    fn the_logo_can_be_turned_white_or_inverted_and_gets_its_own_file() {
        let (dir, logo) = fixture("logo.png", 10, 10, OPAQUE);
        let plain = spec(10, 10, "#000000", FitMode::Stretch);
        let mut white = spec(10, 10, "#000000", FitMode::Stretch);
        white.logo_color = LogoColor::White;
        let mut inverted = spec(10, 10, "#000000", FitMode::Stretch);
        inverted.logo_color = LogoColor::Inverted;

        let original = render(&logo, &plain, None, dir.path());
        let whitened = render(&logo, &white, None, dir.path());
        let flipped = render(&logo, &inverted, None, dir.path());

        assert_eq!(pixel_at(&original.path, 5, 5), RED);
        assert_eq!(
            pixel_at(&whitened.path, 5, 5),
            Rgba([255, 255, 255, OPAQUE])
        );
        assert_eq!(pixel_at(&flipped.path, 5, 5), Rgba([55, 245, 245, OPAQUE]));
        assert!(whitened.path.contains("_logo-white"));
        assert!(flipped.path.contains("_logo-inverted"));
    }

    #[test]
    fn a_flag_is_placed_like_the_logo_and_the_colour_shows_around_it() {
        let (dir, logo) = fixture("logo.png", 4, 4, 0);
        let (_bg_dir, flag) = fixture("flag.png", 20, 20, OPAQUE);
        let mut spec = spec(40, 20, "#000000", FitMode::Contain);
        spec.background = Some(flag.as_path());
        spec.background_fit = FitMode::Contain;
        spec.background_placement.align_x = 0.0;

        let out = render(&logo, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 5, 10), RED);
        assert_eq!(pixel_at(&out.path, 30, 10), BLACK);
        assert!(out.path.contains("_bg-flag-contain-0-50-100"));
    }

    #[test]
    fn a_flag_gets_its_own_file_for_each_position() {
        let (dir, logo) = fixture("logo.png", 4, 4, 0);
        let (_bg_dir, flag) = fixture("flag.png", 20, 20, OPAQUE);
        let mut left = spec(40, 20, WHITE, FitMode::Contain);
        left.background = Some(flag.as_path());
        left.background_fit = FitMode::Contain;
        left.background_placement.align_x = 0.0;
        let mut right = spec(40, 20, WHITE, FitMode::Contain);
        right.background = Some(flag.as_path());
        right.background_fit = FitMode::Contain;
        right.background_placement.align_x = 1.0;

        let a = render(&logo, &left, None, dir.path());
        let b = render(&logo, &right, None, dir.path());

        assert_ne!(a.path, b.path);
    }

    #[test]
    fn a_tall_texture_can_be_laid_flat_then_turned_back() {
        let dir = tempdir().expect("dir");
        let logo = dir.path().join("logo.png");
        let mut art = RgbaImage::from_pixel(8, 4, RED);
        for x in 0..2 {
            for y in 0..4 {
                art.put_pixel(x, y, BLACK);
            }
        }
        art.save(&logo).expect("logo");
        let mut turned = spec(4, 8, WHITE, FitMode::Stretch);
        turned.turn = Turn::Cw;

        let out = render(&logo, &turned, None, dir.path());

        assert_eq!(image::image_dimensions(&out.path).expect("dims"), (4, 8));
        assert_eq!(pixel_at(&out.path, 2, 0), BLACK);
        assert_eq!(pixel_at(&out.path, 2, 7), RED);
        assert_eq!(pixel_at(&out.path, 0, 0), BLACK);
        assert!(out.path.contains("_turn-cw"));
    }

    fn tall_logo(dir: &Path) -> PathBuf {
        let logo = dir.join("tall.png");
        RgbaImage::from_pixel(4, 16, RED).save(&logo).expect("logo");
        logo
    }

    fn red_extent(path: &str) -> (u32, u32) {
        let image = image::open(path).expect("image").to_rgba8();
        let red: Vec<(u32, u32)> = image
            .enumerate_pixels()
            .filter(|(_, _, p)| p.0[0] > 150 && p.0[1] < 60)
            .map(|(x, y, _)| (x, y))
            .collect();
        let span = |pick: fn(&(u32, u32)) -> u32| {
            let values: Vec<u32> = red.iter().map(pick).collect();
            values.iter().max().copied().unwrap_or(0) - values.iter().min().copied().unwrap_or(0)
                + 1
        };
        (span(|p| p.0), span(|p| p.1))
    }

    #[test]
    fn a_portrait_logo_ends_up_upright_on_a_turned_flag() {
        let dir = tempdir().expect("dir");
        let logo = tall_logo(dir.path());
        let mut auto = spec(16, 64, WHITE, FitMode::Contain);
        auto.turn = Turn::Cw;
        let mut off = spec(16, 64, WHITE, FitMode::Contain);
        off.turn = Turn::Cw;
        off.logo_turn = LogoTurn::Off;

        let upright = render(&logo, &auto, None, dir.path());
        let sideways = render(&logo, &off, None, dir.path());

        let (w, h) = red_extent(&upright.path);
        assert!(h > w, "upright logo is {w}x{h}");
        let (w, h) = red_extent(&sideways.path);
        assert!(w > h, "sideways logo is {w}x{h}");
        assert!(sideways.path.contains("_logoturn-off"));
        assert!(!upright.path.contains("_logoturn"));
    }

    #[test]
    fn a_logo_can_be_turned_a_quarter_by_hand() {
        let dir = tempdir().expect("dir");
        let logo = tall_logo(dir.path());
        let mut rotated = spec(64, 16, WHITE, FitMode::Contain);
        rotated.logo_turn = LogoTurn::Rotate;

        let out = render(&logo, &rotated, None, dir.path());

        let (w, h) = red_extent(&out.path);
        assert!(w > h, "rotated logo is {w}x{h}");
        assert!(out.path.contains("_logoturn-rotate"));
    }

    #[test]
    fn turning_the_other_way_puts_the_logo_on_the_other_end() {
        let dir = tempdir().expect("dir");
        let logo = dir.path().join("logo.png");
        let mut art = RgbaImage::from_pixel(8, 4, RED);
        for x in 0..2 {
            for y in 0..4 {
                art.put_pixel(x, y, BLACK);
            }
        }
        art.save(&logo).expect("logo");
        let mut turned = spec(4, 8, WHITE, FitMode::Stretch);
        turned.turn = Turn::Ccw;

        let out = render(&logo, &turned, None, dir.path());

        assert_eq!(pixel_at(&out.path, 2, 7), BLACK);
        assert_eq!(pixel_at(&out.path, 2, 0), RED);
        assert!(out.path.contains("_turn-ccw"));
    }

    #[test]
    fn a_wide_texture_is_never_turned() {
        let (dir, logo) = fixture("logo.png", 8, 4, OPAQUE);
        let mut wide = spec(16, 8, WHITE, FitMode::Stretch);
        wide.turn = Turn::Cw;

        let out = render(&logo, &wide, None, dir.path());

        assert_eq!(image::image_dimensions(&out.path).expect("dims"), (16, 8));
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
    fn cloth_folds_darken_the_render_and_get_their_own_file() {
        let (dir, banner) = fixture("a.png", 64, 64, OPAQUE);
        let flat = spec(64, 64, WHITE, FitMode::Stretch);
        let mut folded = spec(64, 64, WHITE, FitMode::Stretch);
        folded.cloth = Some(1.0);
        folded.folds_over_logo = true;

        let plain = render(&banner, &flat, None, dir.path());
        let creased = render(&banner, &folded, None, dir.path());

        assert_ne!(plain.path, creased.path);
        assert!(creased.path.contains("_cloth-satin-100"));
        let darkest = (0..64)
            .map(|x| pixel_at(&creased.path, x, 30).0[0])
            .min()
            .expect("pixel");
        assert!(darkest < RED.0[0]);
    }

    #[test]
    fn lines_are_a_separate_layer_with_their_own_file() {
        let (dir, banner) = fixture("a.png", 64, 32, OPAQUE);
        let plain = spec(64, 32, "#102050", FitMode::Contain);
        let mut lined = spec(64, 32, "#102050", FitMode::Contain);
        lined.lines = LineStyle::Streams;
        lined.placement.scale = 0.2;

        let flat = render(&banner, &plain, None, dir.path());
        let with_lines = render(&banner, &lined, None, dir.path());

        assert!(with_lines.path.contains("_lines-streams"));
        assert_ne!(flat.path, with_lines.path);
    }

    #[test]
    fn a_zoomed_or_stretched_cloth_gets_its_own_file() {
        let (dir, banner) = fixture("a.png", 64, 32, OPAQUE);
        let mut base = spec(64, 32, WHITE, FitMode::Stretch);
        base.cloth = Some(0.5);
        let mut zoomed = spec(64, 32, WHITE, FitMode::Stretch);
        zoomed.cloth = Some(0.5);
        zoomed.cloth_drape = Drape {
            zoom: 2.0,
            stretch: 0.5,
        };

        let plain = render(&banner, &base, None, dir.path());
        let broad = render(&banner, &zoomed, None, dir.path());

        assert!(broad.path.contains("-z200-s50"));
        assert!(!plain.path.contains("-z"));
        assert_ne!(plain.path, broad.path);
    }

    #[test]
    fn the_logo_stays_flat_unless_the_folds_are_asked_to_cross_it() {
        let (dir, banner) = fixture("a.png", 64, 64, OPAQUE);
        let mut flat_logo = spec(64, 64, WHITE, FitMode::Stretch);
        flat_logo.cloth = Some(1.0);
        let mut folded_logo = spec(64, 64, WHITE, FitMode::Stretch);
        folded_logo.cloth = Some(1.0);
        folded_logo.folds_over_logo = true;

        let flat = render(&banner, &flat_logo, None, dir.path());
        let folded = render(&banner, &folded_logo, None, dir.path());

        assert!((0..64).all(|x| pixel_at(&flat.path, x, 30) == RED));
        assert!((0..64).any(|x| pixel_at(&folded.path, x, 30) != RED));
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

    fn render_in_part(
        banner: &Path,
        region: Region,
        texture: (u32, u32),
        base: Option<&RgbaImage>,
        stock: Option<&RgbaImage>,
        dir: &Path,
    ) -> Result<RenderedBanner, BannerError> {
        let spec = spec(region.width, region.height, WHITE, FitMode::Stretch);
        render_part_into(
            banner,
            &spec,
            region,
            texture,
            base,
            stock,
            &dir.join("out"),
        )
    }

    #[test]
    fn a_part_replaces_only_its_board_and_leaves_the_rest_stock() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let stock = RgbaImage::from_pixel(16, 32, Rgba([1, 2, 3, OPAQUE]));
        let region = Region {
            x: 0,
            y: 16,
            width: 16,
            height: 16,
        };

        let out = render_in_part(&banner, region, (16, 32), None, Some(&stock), dir.path())
            .expect("render");

        assert_eq!((out.width, out.height), (16, 32));
        assert_eq!(pixel_at(&out.path, 5, 5), Rgba([1, 2, 3, OPAQUE]));
        assert_eq!(pixel_at(&out.path, 5, 20), RED);
        assert!(out.path.contains("_part-0-16"));
    }

    #[test]
    fn a_second_part_is_added_to_the_first_one_through_the_base() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let stock = RgbaImage::from_pixel(16, 32, Rgba([1, 2, 3, OPAQUE]));
        let top = Region {
            x: 0,
            y: 0,
            width: 16,
            height: 16,
        };
        let bottom = Region {
            x: 0,
            y: 16,
            width: 16,
            height: 16,
        };
        let first =
            render_in_part(&banner, top, (16, 32), None, Some(&stock), dir.path()).expect("first");
        let base = image::open(&first.path).expect("open").to_rgba8();

        let second = render_in_part(
            &banner,
            bottom,
            (16, 32),
            Some(&base),
            Some(&stock),
            dir.path(),
        )
        .expect("second");

        assert_eq!(pixel_at(&second.path, 5, 5), RED);
        assert_eq!(pixel_at(&second.path, 5, 20), RED);
    }

    #[test]
    fn a_part_keeps_the_stock_transparency_everywhere() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let mut stock = RgbaImage::from_pixel(16, 16, Rgba([1, 2, 3, OPAQUE]));
        stock.put_pixel(2, 2, Rgba([1, 2, 3, 0]));
        let region = Region {
            x: 0,
            y: 0,
            width: 16,
            height: 8,
        };

        let out = render_in_part(&banner, region, (16, 16), None, Some(&stock), dir.path())
            .expect("render");

        assert_eq!(pixel_at(&out.path, 2, 2).0[3], 0);
    }

    #[test]
    fn a_part_outside_the_texture_is_refused() {
        let (dir, banner) = fixture("logo.png", 8, 8, OPAQUE);
        let region = Region {
            x: 8,
            y: 0,
            width: 16,
            height: 8,
        };

        let err = render_in_part(&banner, region, (16, 16), None, None, dir.path());

        assert!(matches!(err, Err(BannerError::InvalidRegion { .. })));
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

    #[test]
    fn a_pattern_is_painted_over_the_colour_and_gets_its_own_file() {
        let (dir, banner) = fixture("a.png", 8, 8, OPAQUE);
        let mut plain = spec(32, 16, WHITE, FitMode::Contain);
        plain.placement.scale = 0.1;
        let mut striped = spec(32, 16, WHITE, FitMode::Contain);
        striped.placement.scale = 0.1;
        striped.pattern = Pattern::Stripes;
        striped.pattern_color = "#000000";
        striped.pattern_cells = 8;

        let flat = render(&banner, &plain, None, dir.path());
        let out = render(&banner, &striped, None, dir.path());

        assert_ne!(flat.path, out.path);
        assert!(out.path.contains("_pat-stripes-000000-8"));
        assert_eq!(pixel_at(&out.path, 0, 0), Rgba([255, 255, 255, OPAQUE]));
        assert_eq!(pixel_at(&out.path, 5, 0), BLACK);
    }

    #[test]
    fn a_flag_that_does_not_cover_the_texture_leaves_the_pattern_showing() {
        let (dir, logo) = fixture("logo.png", 4, 4, 0);
        let (_bg_dir, flag) = fixture("flag.png", 10, 10, OPAQUE);
        let mut spec = spec(40, 10, WHITE, FitMode::Contain);
        spec.pattern = Pattern::Stripes;
        spec.pattern_color = "#000000";
        spec.pattern_cells = 4;
        spec.background = Some(flag.as_path());
        spec.background_fit = FitMode::Contain;
        spec.background_placement.align_x = 0.0;

        let out = render(&logo, &spec, None, dir.path());

        assert_eq!(pixel_at(&out.path, 5, 5), RED);
        assert_eq!(pixel_at(&out.path, 15, 5), BLACK);
    }

    #[test]
    fn rejects_a_malformed_pattern_colour() {
        let (dir, banner) = fixture("logo.png", 4, 4, OPAQUE);
        let mut spec = spec(4, 4, WHITE, FitMode::Stretch);
        spec.pattern = Pattern::Stripes;
        spec.pattern_color = "red";

        let result = render_banner_into(&banner, &spec, None, &dir.path().join("out"));

        assert!(matches!(result, Err(BannerError::InvalidColor(_))));
    }
}
