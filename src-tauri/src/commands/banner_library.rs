use serde::Serialize;
use std::path::Path;

const LIBRARY_EXTENSION: &str = "png";

#[derive(Debug, thiserror::Error)]
pub enum BannerError {
    #[error("banner folder is not readable: {0}")]
    Folder(#[from] std::io::Error),
    #[error("banner image could not be processed: {0}")]
    Image(#[from] image::ImageError),
    #[error("texture size {width}x{height} is outside 1..={max}")]
    InvalidSize { width: u32, height: u32, max: u32 },
    #[error("board {width}x{height} at {x},{y} does not fit the {texture_width}x{texture_height} texture")]
    InvalidRegion {
        x: u32,
        y: u32,
        width: u32,
        height: u32,
        texture_width: u32,
        texture_height: u32,
    },
    #[error("background colour must look like #RRGGBB, got {0:?}")]
    InvalidColor(String),
    #[error("not a banner preview: {0}")]
    NotAPreview(String),
    #[error("no local data folder available to store rendered banners")]
    NoDataDir,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BannerEntry {
    pub id: String,
    pub name: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    /// When the file was last written, in seconds, so the library can show the newest first.
    pub modified: u64,
}

fn is_library_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(LIBRARY_EXTENSION))
}

/// Lists the PNG banners directly inside `folder`, sorted by name. Unreadable images are skipped
/// so one bad file does not hide the rest of the library.
pub fn scan_banners(folder: &Path) -> Result<Vec<BannerEntry>, BannerError> {
    let mut entries: Vec<BannerEntry> = std::fs::read_dir(folder)?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| path.is_file() && is_library_image(path))
        .filter_map(|path| {
            let (width, height) = image::image_dimensions(&path).ok()?;
            let id = path.file_stem()?.to_string_lossy().into_owned();
            let modified = std::fs::metadata(&path)
                .and_then(|m| m.modified())
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_secs());
            Some(BannerEntry {
                name: id.clone(),
                id,
                path: path.to_string_lossy().into_owned(),
                width,
                height,
                modified,
            })
        })
        .collect();
    entries.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(entries)
}

#[tauri::command]
pub fn scan_banner_library(folder: String) -> Result<Vec<BannerEntry>, String> {
    scan_banners(Path::new(&folder)).map_err(|e| e.to_string())
}

/// The design a banner was made from lives beside it as `name.recipe.json`, so the banner can be
/// opened again in the Studio. It is not a PNG, so the library scan never lists it.
fn recipe_path(banner: &Path) -> std::path::PathBuf {
    banner.with_extension("recipe.json")
}

pub fn write_recipe(banner: &Path, recipe: &str) -> Result<(), BannerError> {
    std::fs::write(recipe_path(banner), recipe)?;
    Ok(())
}

pub fn read_recipe(banner: &Path) -> Option<String> {
    std::fs::read_to_string(recipe_path(banner)).ok()
}

#[tauri::command]
pub fn save_banner_recipe(path: String, recipe: String) -> Result<(), String> {
    write_recipe(Path::new(&path), &recipe).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn load_banner_recipe(path: String) -> Option<String> {
    read_recipe(Path::new(&path))
}

/// The folder banners are saved in when none was chosen, if it exists. It lets the library find
/// itself again when the app has forgotten which folder it was using.
#[tauri::command]
pub fn default_banner_folder() -> Option<String> {
    crate::commands::banner_cache::default_library_dir()
        .ok()
        .filter(|dir| dir.is_dir())
        .map(|dir| dir.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use tempfile::tempdir;

    const OPAQUE: u8 = 255;

    fn write_png(path: &Path, width: u32, height: u32, alpha: u8) {
        RgbaImage::from_pixel(width, height, Rgba([200, 10, 10, alpha]))
            .save(path)
            .expect("write fixture");
    }

    #[test]
    fn scan_lists_only_png_files_sorted_with_sizes() {
        let dir = tempdir().expect("tempdir");
        write_png(&dir.path().join("b_board.png"), 40, 10, OPAQUE);
        write_png(&dir.path().join("a_board.PNG"), 8, 4, OPAQUE);
        std::fs::write(dir.path().join("notes.txt"), "x").expect("write");
        std::fs::write(dir.path().join("broken.png"), "not an image").expect("write");

        let found = scan_banners(dir.path()).expect("scan");

        let summary: Vec<_> = found
            .iter()
            .map(|b| (b.id.as_str(), b.width, b.height))
            .collect();
        assert_eq!(summary, vec![("a_board", 8, 4), ("b_board", 40, 10)]);
    }

    #[test]
    fn a_recipe_sits_beside_its_banner_and_is_not_listed() {
        let dir = tempdir().expect("tempdir");
        write_png(&dir.path().join("a.png"), 8, 4, OPAQUE);
        assert_eq!(read_recipe(&dir.path().join("a.png")), None);

        write_recipe(&dir.path().join("a.png"), "{\"fit\":\"cover\"}").expect("write");

        assert_eq!(
            read_recipe(&dir.path().join("a.png")).as_deref(),
            Some("{\"fit\":\"cover\"}")
        );
        assert_eq!(scan_banners(dir.path()).expect("scan").len(), 1);
    }

    #[test]
    fn scan_errors_when_folder_is_missing() {
        let dir = tempdir().expect("tempdir");
        let result = scan_banners(&dir.path().join("missing"));
        assert!(matches!(result, Err(BannerError::Folder(_))));
    }

    #[test]
    fn commands_report_errors_as_strings() {
        assert!(scan_banner_library("/definitely/not/here".into()).is_err());
    }
}
