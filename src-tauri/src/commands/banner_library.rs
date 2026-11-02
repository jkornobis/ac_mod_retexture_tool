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
            Some(BannerEntry {
                name: id.clone(),
                id,
                path: path.to_string_lossy().into_owned(),
                width,
                height,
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
