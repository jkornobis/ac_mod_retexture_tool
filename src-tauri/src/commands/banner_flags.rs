use image::{Rgba, RgbaImage};
use serde::Serialize;
use std::path::Path;

use crate::commands::banner_cache::flags_dir;
use crate::commands::banner_library::BannerError;

const WIDTH: u32 = 2048;
const HEIGHT: u32 = 1024;
const OPAQUE: u8 = 255;
const CHECK_COLUMNS: u32 = 16;
const BAND_COUNT: u32 = 3;
const STRIPE_START: f64 = 0.42;
const STRIPE_END: f64 = 0.58;
const STRIPE_EDGE: f64 = 0.01;

#[derive(Clone, Copy)]
enum Pattern {
    /// Equal bands stacked top to bottom.
    Horizontal,
    /// Equal bands side by side.
    Vertical,
    /// Equal bands running corner to corner.
    Diagonal,
    /// A chequered flag in the first two colours.
    Checkered,
    /// A plain field with a stripe down the middle in the second colour, edged by the third.
    Racing,
}

struct Preset {
    name: &'static str,
    pattern: Pattern,
    colours: [[u8; 3]; 3],
}

const RED: [u8; 3] = [214, 40, 40];
const WHITE: [u8; 3] = [255, 255, 255];
const NAVY: [u8; 3] = [29, 53, 87];
const BLACK: [u8; 3] = [17, 17, 17];
const GOLD: [u8; 3] = [255, 206, 0];
const GREEN: [u8; 3] = [0, 146, 70];
const BLUE: [u8; 3] = [0, 87, 183];

const fn preset(name: &'static str, pattern: Pattern, colours: [[u8; 3]; 3]) -> Preset {
    Preset {
        name,
        pattern,
        colours,
    }
}

const PRESETS: [Preset; 12] = [
    preset(
        "red-white-navy-bands",
        Pattern::Horizontal,
        [RED, WHITE, NAVY],
    ),
    preset(
        "Black red gold bands",
        Pattern::Horizontal,
        [BLACK, RED, GOLD],
    ),
    preset(
        "Blue and gold bands",
        Pattern::Horizontal,
        [BLUE, GOLD, BLUE],
    ),
    preset(
        "green-white-red-bands",
        Pattern::Vertical,
        [GREEN, WHITE, RED],
    ),
    preset(
        "Navy white red bands",
        Pattern::Vertical,
        [NAVY, WHITE, RED],
    ),
    preset(
        "Black and white bands",
        Pattern::Vertical,
        [BLACK, WHITE, BLACK],
    ),
    preset(
        "red-white-navy-diagonal",
        Pattern::Diagonal,
        [RED, WHITE, NAVY],
    ),
    preset(
        "Black gold diagonal",
        Pattern::Diagonal,
        [BLACK, GOLD, BLACK],
    ),
    preset("chequered", Pattern::Checkered, [BLACK, WHITE, BLACK]),
    preset("red-racing-stripe", Pattern::Racing, [RED, WHITE, BLACK]),
    preset("Navy racing stripe", Pattern::Racing, [NAVY, GOLD, WHITE]),
    preset("White racing stripe", Pattern::Racing, [WHITE, RED, NAVY]),
];

fn pixel(colour: [u8; 3]) -> Rgba<u8> {
    Rgba([colour[0], colour[1], colour[2], OPAQUE])
}

fn band_of(position: f64) -> usize {
    ((position * f64::from(BAND_COUNT)) as usize).min(BAND_COUNT as usize - 1)
}

fn colour_at(preset: &Preset, x: u32, y: u32) -> [u8; 3] {
    let u = f64::from(x) / f64::from(WIDTH);
    let v = f64::from(y) / f64::from(HEIGHT);
    match preset.pattern {
        Pattern::Horizontal => preset.colours[band_of(v)],
        Pattern::Vertical => preset.colours[band_of(u)],
        Pattern::Diagonal => preset.colours[band_of((u + v) / 2.0)],
        Pattern::Checkered => {
            let cell = WIDTH / CHECK_COLUMNS;
            preset.colours[((x / cell + y / cell) % 2) as usize]
        }
        Pattern::Racing => {
            if !(STRIPE_START..STRIPE_END).contains(&u) {
                preset.colours[0]
            } else if (u - STRIPE_START).min(STRIPE_END - u) < STRIPE_EDGE {
                preset.colours[2]
            } else {
                preset.colours[1]
            }
        }
    }
}

fn draw(preset: &Preset) -> RgbaImage {
    RgbaImage::from_fn(WIDTH, HEIGHT, |x, y| pixel(colour_at(preset, x, y)))
}

fn file_name(preset: &Preset) -> String {
    let slug: String = preset
        .name
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    format!("{slug}.png")
}

#[derive(Debug, Serialize, PartialEq)]
pub struct FlagPreset {
    pub name: String,
    pub path: String,
}

/// Writes any built-in image missing from `dir`, then lists every PNG there, so a texture the
/// user drops into the folder shows up beside the built-in ones.
pub fn ensure_presets(dir: &Path) -> Result<Vec<FlagPreset>, BannerError> {
    std::fs::create_dir_all(dir)?;
    for preset in &PRESETS {
        let path = dir.join(file_name(preset));
        if !path.exists() {
            draw(preset).save(&path)?;
        }
    }
    let mut found: Vec<FlagPreset> = std::fs::read_dir(dir)?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .is_some_and(|e| e.eq_ignore_ascii_case("png"))
        })
        .map(|path| FlagPreset {
            name: path
                .file_stem()
                .map_or_else(String::new, |s| s.to_string_lossy().into_owned()),
            path: path.to_string_lossy().into_owned(),
        })
        .collect();
    found.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(found)
}

#[tauri::command]
pub fn list_flag_presets() -> Result<Vec<FlagPreset>, String> {
    let dir = flags_dir().map_err(|e| e.to_string())?;
    ensure_presets(&dir).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn pixel_at(path: &str, x: u32, y: u32) -> Rgba<u8> {
        *image::open(path).expect("open").to_rgba8().get_pixel(x, y)
    }

    fn path_of(dir: &Path, name: &str) -> String {
        ensure_presets(dir)
            .expect("presets")
            .into_iter()
            .find(|p| p.name == name)
            .expect("preset")
            .path
    }

    #[test]
    fn creates_every_preset_as_a_full_size_image() {
        let dir = tempdir().expect("dir");

        let presets = ensure_presets(dir.path()).expect("presets");

        assert_eq!(presets.len(), PRESETS.len());
        for preset in &presets {
            let size = image::image_dimensions(&preset.path).expect("size");
            assert_eq!(size, (WIDTH, HEIGHT), "{}", preset.name);
        }
    }

    #[test]
    fn horizontal_bands_run_top_to_bottom() {
        let dir = tempdir().expect("dir");
        let path = path_of(dir.path(), "red-white-navy-bands");

        assert_eq!(pixel_at(&path, 10, 10), pixel(RED));
        assert_eq!(pixel_at(&path, 10, HEIGHT / 2), pixel(WHITE));
        assert_eq!(pixel_at(&path, 10, HEIGHT - 10), pixel(NAVY));
    }

    #[test]
    fn vertical_bands_run_left_to_right() {
        let dir = tempdir().expect("dir");
        let path = path_of(dir.path(), "green-white-red-bands");

        assert_eq!(pixel_at(&path, 10, 10), pixel(GREEN));
        assert_eq!(pixel_at(&path, WIDTH / 2, 10), pixel(WHITE));
        assert_eq!(pixel_at(&path, WIDTH - 10, 10), pixel(RED));
    }

    #[test]
    fn diagonal_bands_change_along_the_corner_to_corner_line() {
        let dir = tempdir().expect("dir");
        let path = path_of(dir.path(), "red-white-navy-diagonal");

        assert_eq!(pixel_at(&path, 0, 0), pixel(RED));
        assert_eq!(pixel_at(&path, WIDTH - 1, HEIGHT - 1), pixel(NAVY));
    }

    #[test]
    fn chequered_alternates_neighbouring_squares() {
        let dir = tempdir().expect("dir");
        let path = path_of(dir.path(), "chequered");
        let cell = WIDTH / CHECK_COLUMNS;

        assert_eq!(pixel_at(&path, 1, 1), pixel(BLACK));
        assert_eq!(pixel_at(&path, cell + 1, 1), pixel(WHITE));
        assert_eq!(pixel_at(&path, cell + 1, cell + 1), pixel(BLACK));
    }

    #[test]
    fn racing_stripe_runs_down_the_middle() {
        let dir = tempdir().expect("dir");
        let path = path_of(dir.path(), "red-racing-stripe");

        assert_eq!(pixel_at(&path, 10, 10), pixel(RED));
        assert_eq!(pixel_at(&path, WIDTH / 2, 10), pixel(WHITE));
    }

    #[test]
    fn leaves_an_existing_image_alone() {
        let dir = tempdir().expect("dir");
        ensure_presets(dir.path()).expect("first");
        let marker = dir.path().join(file_name(&PRESETS[0]));
        std::fs::write(&marker, b"edited").expect("write");

        ensure_presets(dir.path()).expect("second");

        assert_eq!(std::fs::read(&marker).expect("read"), b"edited");
    }

    #[test]
    fn lists_a_png_the_user_adds_and_ignores_other_files() {
        let dir = tempdir().expect("dir");
        RgbaImage::new(4, 4)
            .save(dir.path().join("my-flag.png"))
            .expect("png");
        std::fs::write(dir.path().join("notes.txt"), b"x").expect("txt");

        let presets = ensure_presets(dir.path()).expect("presets");

        assert_eq!(presets.len(), PRESETS.len() + 1);
        assert!(presets.iter().any(|p| p.name == "my-flag"));
    }

    #[test]
    fn every_preset_has_its_own_file_name() {
        let mut names: Vec<_> = PRESETS.iter().map(file_name).collect();
        names.sort();
        names.dedup();

        assert_eq!(names.len(), PRESETS.len());
    }
}
