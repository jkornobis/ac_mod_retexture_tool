use serde::Serialize;
use std::path::Path;

use crate::commands::banner_cache::flags_dir;
use crate::commands::banner_library::BannerError;

/// Images older versions generated into the folder. The tool makes none any more, so they are
/// removed when found; a PNG the user adds stays.
const GENERATED: [&str; 28] = [
    "red-white-navy-bands",
    "black-red-gold-bands",
    "blue-and-gold-bands",
    "green-white-red-bands",
    "navy-white-red-bands",
    "red-black-bands",
    "black-and-white-bands",
    "red-white-navy-diagonal",
    "black-gold-diagonal",
    "red-racing-stripe",
    "navy-racing-stripe",
    "white-racing-stripe",
    "wavy-split-blue-white",
    "split-red-white",
    "chevron-red-white",
    "quarters-black-yellow",
    "wavy-stripes-blue-white",
    "wavy-stripes-red-yellow",
    "stripes-black-white",
    "diagonal-black-yellow",
    "chequered",
    "racing-stripe-red",
    "neon-racing-cyan-magenta",
    "neon-racing-lime-orange",
    "neon-curves-night",
    "neon-cyan-magenta",
    "neon-orange-yellow",
    "neon-green-blue",
];

#[derive(Debug, Serialize, PartialEq)]
pub struct FlagPreset {
    pub name: String,
    pub path: String,
}

/// Lists every PNG in the folder, after removing the images older versions generated there.
pub fn ensure_presets(dir: &Path) -> Result<Vec<FlagPreset>, BannerError> {
    std::fs::create_dir_all(dir)?;
    for name in GENERATED {
        let path = dir.join(format!("{name}.png"));
        if path.exists() {
            std::fs::remove_file(path)?;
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
    use image::RgbaImage;
    use tempfile::tempdir;

    #[test]
    fn lists_a_png_the_user_adds_and_ignores_other_files() {
        let dir = tempdir().expect("dir");
        RgbaImage::new(4, 4)
            .save(dir.path().join("my-flag.png"))
            .expect("png");
        std::fs::write(dir.path().join("notes.txt"), b"x").expect("txt");

        let presets = ensure_presets(dir.path()).expect("presets");

        assert_eq!(presets.len(), 1);
        assert_eq!(presets[0].name, "my-flag");
    }

    #[test]
    fn removes_the_images_an_older_version_generated() {
        let dir = tempdir().expect("dir");
        let old = dir.path().join("neon-curves-night.png");
        RgbaImage::new(2, 2).save(&old).expect("png");

        let presets = ensure_presets(dir.path()).expect("presets");

        assert!(!old.exists());
        assert!(presets.is_empty());
    }

    #[test]
    fn a_missing_folder_is_created_and_lists_nothing() {
        let dir = tempdir().expect("dir");

        let presets = ensure_presets(&dir.path().join("flags")).expect("presets");

        assert!(presets.is_empty());
    }
}
