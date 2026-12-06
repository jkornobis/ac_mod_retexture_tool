use base64::engine::general_purpose;
use base64::Engine;
use image::imageops::FilterType;
use serde::Serialize;
use std::io::Cursor;
use std::path::Path;

const THUMBNAIL_MAX: u32 = 256;
const PREVIEW_LARGEST: u32 = 4096;
const PREVIEW_FILENAME: &str = "preview.png";

fn validate_relative_filename(filename: &str) -> Result<(), String> {
    if filename.contains('\\') {
        return Err("filename must not contain backslashes".to_string());
    }
    if filename.starts_with('/') {
        return Err("filename must be relative".to_string());
    }
    let path = Path::new(filename);
    if path.is_absolute() {
        return Err("filename must be relative".to_string());
    }
    if path
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("filename must not contain '..' segments".to_string());
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackLayoutHero {
    pub label: String,
    pub filename: String,
    pub url: Option<String>,
}

fn read_png_as_data_url(path: &Path) -> Result<String, String> {
    let data = std::fs::read(path).map_err(|e| e.to_string())?;
    let b64 = general_purpose::STANDARD.encode(&data);
    Ok(format!("data:image/png;base64,{b64}"))
}

#[tauri::command]
pub fn list_track_hero_images(mod_path: String) -> Result<Vec<TrackLayoutHero>, String> {
    let root = Path::new(&mod_path);

    // Single-layout: preview.png in root or ui/
    let flat = [
        root.join(PREVIEW_FILENAME),
        root.join("ui").join(PREVIEW_FILENAME),
    ];
    for path in &flat {
        if path.exists() {
            let url = read_png_as_data_url(path).ok();
            return Ok(vec![TrackLayoutHero {
                label: "Loading screen".to_string(),
                filename: PREVIEW_FILENAME.to_string(),
                url,
            }]);
        }
    }

    // Multi-layout: ui/<layout>/preview.png
    let ui_path = root.join("ui");
    if ui_path.is_dir() {
        let mut layout_entries: Vec<_> = std::fs::read_dir(&ui_path)
            .map_err(|e| e.to_string())?
            .flatten()
            .filter(|e| e.path().is_dir())
            .collect();
        layout_entries.sort_by_key(|e| e.file_name());

        if !layout_entries.is_empty() {
            let mut results = Vec::new();
            for entry in layout_entries {
                let sub = entry.path();
                let layout = sub
                    .file_name()
                    .unwrap_or_default()
                    .to_string_lossy()
                    .to_string();
                let candidate = sub.join(PREVIEW_FILENAME);
                let url = if candidate.exists() {
                    read_png_as_data_url(&candidate).ok()
                } else {
                    None
                };
                results.push(TrackLayoutHero {
                    label: format!("Loading screen ({layout})"),
                    filename: format!("ui/{layout}/{PREVIEW_FILENAME}"),
                    url,
                });
            }
            return Ok(results);
        }
    }

    // Fallback: no image found
    Ok(vec![TrackLayoutHero {
        label: "Loading screen".to_string(),
        filename: PREVIEW_FILENAME.to_string(),
        url: None,
    }])
}

#[tauri::command]
pub fn get_track_hero_image(mod_path: String, filename: String) -> Result<Option<String>, String> {
    validate_relative_filename(&filename)?;
    let root = Path::new(&mod_path);
    let flat = [root.join(&filename), root.join("ui").join(&filename)];
    if let Some(path) = flat.iter().find(|p| p.exists()) {
        return Ok(Some(read_png_as_data_url(path)?));
    }
    let ui_path = root.join("ui");
    if ui_path.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&ui_path) {
            for entry in entries.flatten() {
                let sub = entry.path();
                if sub.is_dir() {
                    let candidate = sub.join(&filename);
                    if candidate.exists() {
                        return Ok(Some(read_png_as_data_url(&candidate)?));
                    }
                }
            }
        }
    }
    Ok(None)
}

#[tauri::command]
pub fn extract_track_hero_image(
    mod_path: String,
    filename: String,
    output_path: String,
) -> Result<(), String> {
    validate_relative_filename(&filename)?;
    let src = Path::new(&mod_path).join(&filename);
    let dst = Path::new(&output_path);
    std::fs::copy(&src, dst).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
pub fn preview_replacement_image(
    image_path: String,
    max_side: Option<u32>,
) -> Result<String, String> {
    let img = image::open(&image_path).map_err(|e| e.to_string())?;
    // A small thumbnail by default; a big picture on screen asks for more, so it stays sharp.
    let side = max_side.map_or(THUMBNAIL_MAX, |m| m.clamp(THUMBNAIL_MAX, PREVIEW_LARGEST));
    let resized = if img.width() <= side && img.height() <= side {
        img
    } else {
        img.resize(side, side, FilterType::Lanczos3)
    };
    let mut png_bytes: Vec<u8> = Vec::new();
    resized
        .write_to(&mut Cursor::new(&mut png_bytes), image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    let b64 = general_purpose::STANDARD.encode(&png_bytes);
    Ok(format!("data:image/png;base64,{b64}"))
}

fn mime_for_path(path: &str) -> &'static str {
    let lower = path.to_lowercase();
    if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".bmp") {
        "image/bmp"
    } else {
        "image/jpeg"
    }
}

const ALLOWED_IMAGE_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", "dds"];
const MAX_IMAGE_BYTES: u64 = 64 * 1024 * 1024;

// AC skin preview files can have no extension (raw JPEG without `.jpg`)
const ALLOWED_PREVIEW_EXTS: &[&str] = &["png", "jpg", "jpeg", "webp", "bmp", ""];

#[tauri::command]
pub fn read_car_preview(image_path: String, ac_path: String) -> Result<String, String> {
    let canonical_ac =
        std::fs::canonicalize(&ac_path).map_err(|e| format!("invalid AC path: {e}"))?;
    let canonical_img =
        std::fs::canonicalize(&image_path).map_err(|_| format!("image not found: {image_path}"))?;
    if !canonical_img.starts_with(&canonical_ac) {
        return Err("path escapes AC directory".to_string());
    }
    let ext = canonical_img
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !ALLOWED_PREVIEW_EXTS.contains(&ext.as_str()) {
        return Err(format!("unsupported file type: {ext}"));
    }
    let size = std::fs::metadata(&canonical_img)
        .map_err(|e| e.to_string())?
        .len();
    if size > 10 * 1024 * 1024 {
        return Err(format!("image too large: {size} bytes (max 10 MB)"));
    }
    let bytes = std::fs::read(&canonical_img).map_err(|e| e.to_string())?;
    let mime = match ext.as_str() {
        "jpg" | "jpeg" | "" => "image/jpeg",
        "png" => "image/png",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => "image/jpeg",
    };
    let b64 = general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}

#[tauri::command]
pub fn load_replacement_full(image_path: String) -> Result<String, String> {
    let path = Path::new(&image_path);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    if !ALLOWED_IMAGE_EXTS.contains(&ext.as_str()) {
        return Err(format!("unsupported file type: {ext}"));
    }
    let size = std::fs::metadata(&image_path)
        .map_err(|e| e.to_string())?
        .len();
    if size > MAX_IMAGE_BYTES {
        return Err(format!("file too large: {size} bytes (max 64 MB)"));
    }
    let bytes = std::fs::read(&image_path).map_err(|e| e.to_string())?;
    let mime = mime_for_path(&image_path);
    let b64 = general_purpose::STANDARD.encode(&bytes);
    Ok(format!("data:{mime};base64,{b64}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageBuffer, Rgba};
    use std::io::Write;

    fn write_red_png(path: &std::path::Path) {
        let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_fn(64, 64, |_, _| Rgba([255, 0, 0, 255]));
        DynamicImage::ImageRgba8(img).save(path).unwrap();
    }

    #[test]
    fn validate_relative_filename_accepts_safe_paths() {
        assert!(validate_relative_filename("preview.png").is_ok());
        assert!(validate_relative_filename("ui/boot/preview.png").is_ok());
    }

    #[test]
    fn validate_relative_filename_rejects_absolute_paths() {
        assert!(validate_relative_filename("/etc/passwd").is_err());
    }

    #[test]
    fn validate_relative_filename_rejects_parent_traversal() {
        assert!(validate_relative_filename("../../etc/passwd").is_err());
    }

    #[test]
    fn validate_relative_filename_rejects_backslashes() {
        assert!(validate_relative_filename("..\\..\\secret").is_err());
    }

    #[test]
    fn get_track_hero_image_rejects_absolute_filename() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let result = get_track_hero_image(
            tmp_dir.path().to_string_lossy().to_string(),
            "/etc/passwd".to_string(),
        );
        assert!(result.is_err());
    }

    #[test]
    fn get_track_hero_image_returns_image_from_ui_layout_subdir() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let layout_dir = tmp_dir.path().join("ui").join("boot");
        std::fs::create_dir_all(&layout_dir).unwrap();
        let file_path = layout_dir.join("preview.png");
        write_red_png(&file_path);

        let result = get_track_hero_image(
            tmp_dir.path().to_string_lossy().to_string(),
            "preview.png".to_string(),
        );
        assert!(result.is_ok());
        assert!(result.unwrap().is_some());
    }

    #[test]
    fn get_track_hero_image_returns_none_when_file_missing() {
        let result =
            get_track_hero_image("/nonexistent/path".to_string(), "preview.png".to_string());
        assert!(result.is_ok());
        assert!(result.unwrap().is_none());
    }

    #[test]
    fn get_track_hero_image_returns_data_url_when_found() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("preview.png");
        write_red_png(&file_path);

        let result = get_track_hero_image(
            tmp_dir.path().to_string_lossy().to_string(),
            "preview.png".to_string(),
        );
        assert!(result.is_ok());
        let url = result.unwrap().unwrap();
        assert!(url.starts_with("data:image/png;base64,"));
    }

    #[test]
    fn extract_track_hero_image_copies_file() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let src_path = tmp_dir.path().join("preview.png");
        write_red_png(&src_path);

        let dst_path = tmp_dir.path().join("output.png");

        let result = extract_track_hero_image(
            tmp_dir.path().to_string_lossy().to_string(),
            "preview.png".to_string(),
            dst_path.to_string_lossy().to_string(),
        );
        assert!(result.is_ok());
        assert!(dst_path.exists());
    }

    #[test]
    fn extract_track_hero_image_fails_when_source_missing() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let dst_path = tmp_dir.path().join("output.png");

        let result = extract_track_hero_image(
            tmp_dir.path().to_string_lossy().to_string(),
            "nonexistent.png".to_string(),
            dst_path.to_string_lossy().to_string(),
        );
        assert!(result.is_err());
    }

    #[test]
    fn preview_replacement_image_returns_data_url() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("test.png");
        write_red_png(&file_path);

        let result = preview_replacement_image(file_path.to_string_lossy().to_string(), None);
        assert!(result.is_ok());
        let url = result.unwrap();
        assert!(url.starts_with("data:image/png;base64,"));
    }

    #[test]
    fn mime_for_path_detects_png() {
        assert_eq!(mime_for_path("image.PNG"), "image/png");
        assert_eq!(mime_for_path("image.png"), "image/png");
    }

    #[test]
    fn mime_for_path_detects_jpeg() {
        assert_eq!(mime_for_path("image.jpg"), "image/jpeg");
        assert_eq!(mime_for_path("image.jpeg"), "image/jpeg");
        assert_eq!(mime_for_path("image.JPG"), "image/jpeg");
    }

    #[test]
    fn mime_for_path_detects_gif_webp_bmp() {
        assert_eq!(mime_for_path("image.gif"), "image/gif");
        assert_eq!(mime_for_path("image.webp"), "image/webp");
        assert_eq!(mime_for_path("image.bmp"), "image/bmp");
    }

    #[test]
    fn mime_for_path_defaults_to_jpeg_for_unknown() {
        assert_eq!(mime_for_path("image.tiff"), "image/jpeg");
        assert_eq!(mime_for_path("image"), "image/jpeg");
    }

    #[test]
    fn load_replacement_full_returns_png_data_url() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("test.png");
        write_red_png(&file_path);

        let result = load_replacement_full(file_path.to_string_lossy().to_string());
        assert!(result.is_ok());
        assert!(result.unwrap().starts_with("data:image/png;base64,"));
    }

    #[test]
    fn load_replacement_full_returns_jpeg_data_url_for_jpg() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("test.jpg");
        let bytes = b"fake jpeg bytes";
        std::fs::write(&file_path, bytes).unwrap();

        let result = load_replacement_full(file_path.to_string_lossy().to_string());
        assert!(result.is_ok());
        assert!(result.unwrap().starts_with("data:image/jpeg;base64,"));
    }

    #[test]
    fn load_replacement_full_fails_for_missing_file() {
        let result = load_replacement_full("/nonexistent/path/image.png".to_string());
        assert!(result.is_err());
    }

    #[test]
    fn load_replacement_full_rejects_disallowed_extension() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("secrets.txt");
        std::fs::write(&file_path, b"secret").unwrap();
        let result = load_replacement_full(file_path.to_string_lossy().to_string());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("unsupported file type"));
    }

    #[test]
    fn load_replacement_full_rejects_no_extension() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("noext");
        std::fs::write(&file_path, b"data").unwrap();
        let result = load_replacement_full(file_path.to_string_lossy().to_string());
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("unsupported file type"));
    }

    #[test]
    fn preview_replacement_image_fails_for_invalid_file() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("not_an_image.txt");
        let mut f = std::fs::File::create(&file_path).unwrap();
        f.write_all(b"not image data").unwrap();

        let result = preview_replacement_image(file_path.to_string_lossy().to_string(), None);
        assert!(result.is_err());
    }

    #[test]
    fn preview_keeps_a_wide_picture_sharp_when_asked() {
        let tmp_dir = tempfile::tempdir().unwrap();
        let file_path = tmp_dir.path().join("wide.png");
        image::RgbaImage::from_pixel(2048, 256, image::Rgba([200, 10, 10, 255]))
            .save(&file_path)
            .unwrap();
        let path = file_path.to_string_lossy().to_string();

        let decode = |url: String| {
            let data = general_purpose::STANDARD
                .decode(url.trim_start_matches("data:image/png;base64,"))
                .unwrap();
            image::load_from_memory(&data).unwrap()
        };
        let small = decode(preview_replacement_image(path.clone(), None).unwrap());
        let sharp = decode(preview_replacement_image(path, Some(2048)).unwrap());

        assert_eq!(small.width(), 256);
        assert_eq!(sharp.width(), 2048);
    }
}
