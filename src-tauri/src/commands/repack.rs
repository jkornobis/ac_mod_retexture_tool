use crate::converters::dds;
use crate::errors::AppError;
use crate::models::repack::{RepackOptions, TextureReplacementOpt};
use crate::parsers::kn5::Kn5File;
use std::collections::HashMap;
use std::io::Write;
use std::path::Path;
use tauri::{AppHandle, Emitter};

/// Locates a KN5 file inside `copy_root` that corresponds to `original_kn5_path`.
///
/// Tries relative-path matching first (correct when multiple KN5 files share
/// the same filename across sub-directories), then falls back to a
/// case-insensitive filename scan.
pub(crate) fn find_kn5_in_copy(
    copy_root: &Path,
    original_kn5_path: &str,
    original_mod_root: &str,
) -> Result<std::path::PathBuf, AppError> {
    let kn5_name = Path::new(original_kn5_path)
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_string();

    let norm = |p: &str| p.to_lowercase().replace('\\', "/");
    let mod_norm = norm(original_mod_root);
    let mod_norm = mod_norm.trim_end_matches('/');
    let orig_norm = norm(original_kn5_path);

    if let Some(stripped) = orig_norm.strip_prefix(mod_norm) {
        let rel = stripped.trim_matches('/');
        let rel_path: std::path::PathBuf = rel.split('/').filter(|s| !s.is_empty()).collect();
        let candidate = copy_root.join(&rel_path);
        if candidate.exists() {
            return Ok(candidate);
        }
    }

    walkdir::WalkDir::new(copy_root)
        .into_iter()
        .filter_map(|e| e.ok())
        .find(|e| {
            e.file_type().is_file()
                && e.file_name()
                    .to_string_lossy()
                    .eq_ignore_ascii_case(&kn5_name)
        })
        .map(|e| e.path().to_path_buf())
        .ok_or_else(|| AppError::NotFound(format!("KN5 not found: {kn5_name}")))
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), AppError> {
    std::fs::create_dir_all(dst)?;
    for entry in walkdir::WalkDir::new(src)
        .min_depth(1)
        .into_iter()
        .filter_map(|e| e.ok())
    {
        let rel = entry.path().strip_prefix(src).unwrap();
        let target = dst.join(rel);
        if entry.file_type().is_dir() {
            std::fs::create_dir_all(&target)?;
        } else {
            if let Some(parent) = target.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

fn update_json_file(path: &Path, opts: &RepackOptions) -> Result<(), AppError> {
    let content = std::fs::read_to_string(path)?;
    let mut json: serde_json::Value =
        crate::parsers::parse_ui_json(&content).map_err(|e| AppError::Serialize(e.to_string()))?;
    if let Some(obj) = json.as_object_mut() {
        obj.insert(
            "name".to_string(),
            serde_json::Value::String(opts.meta.name.clone()),
        );
        obj.insert(
            "author".to_string(),
            serde_json::Value::String(opts.meta.author.clone()),
        );
        obj.insert(
            "version".to_string(),
            serde_json::Value::String(opts.meta.version.clone()),
        );
        obj.insert(
            "description".to_string(),
            serde_json::Value::String(opts.meta.description.clone()),
        );
        if let Some(car) = &opts.car_meta {
            obj.insert(
                "brand".to_string(),
                serde_json::Value::String(car.brand.clone()),
            );
            obj.insert(
                "class".to_string(),
                serde_json::Value::String(car.car_class.clone()),
            );
            obj.insert("bhp".to_string(), serde_json::json!(car.bhp));
            obj.insert("weight".to_string(), serde_json::json!(car.weight));
        }
        if let Some(track) = &opts.track_meta {
            obj.insert(
                "country".to_string(),
                serde_json::Value::String(track.country.clone()),
            );
            obj.insert("length".to_string(), serde_json::json!(track.length));
            obj.insert("pitboxes".to_string(), serde_json::json!(track.pitboxes));
        }
    }
    let updated =
        serde_json::to_string_pretty(&json).map_err(|e| AppError::Serialize(e.to_string()))?;
    std::fs::write(path, updated)?;
    Ok(())
}

fn find_and_update_json(dir: &Path, filename: &str, opts: &RepackOptions) -> Result<(), AppError> {
    let flat = [dir.join(filename), dir.join("ui").join(filename)];
    let mut found: Vec<std::path::PathBuf> = flat.iter().filter(|p| p.exists()).cloned().collect();

    let ui_path = dir.join("ui");
    if ui_path.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&ui_path) {
            for entry in entries.flatten() {
                let sub = entry.path();
                if sub.is_dir() {
                    let candidate = sub.join(filename);
                    if candidate.exists() {
                        found.push(candidate);
                    }
                }
            }
        }
    }

    for path in &found {
        update_json_file(path, opts)?;
    }
    Ok(())
}

pub(crate) fn patch_kn5(
    copied_kn5_path: &Path,
    replacements: &[&TextureReplacementOpt],
) -> Result<(), AppError> {
    let mut kn5 = Kn5File::open(copied_kn5_path)?;
    for r in replacements {
        let png_data = std::fs::read(&r.source_path)?;
        let texture_data = if r.original_format == "PNG" {
            png_data
        } else {
            let img = image::load_from_memory(&png_data)
                .map_err(|e| AppError::ImageDecode(e.to_string()))?;
            dds::encode_from_image(&img, &r.original_format)?
        };
        kn5.replace_texture_data(&r.texture_name, texture_data)?;
    }
    kn5.save(copied_kn5_path)?;
    Ok(())
}

fn create_zip_archive(
    src_dir: &Path,
    output_path: &Path,
    progress_cb: &dyn Fn(&str, u32, u32),
) -> Result<(), AppError> {
    let file = std::fs::File::create(output_path)?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .compression_level(Some(6));

    let files: Vec<_> = walkdir::WalkDir::new(src_dir)
        .into_iter()
        .filter_map(|e| e.ok())
        .filter(|e| e.file_type().is_file())
        .collect();

    let total = files.len() as u32;
    let mut last_pct: u32 = 0;

    for (i, entry) in files.iter().enumerate() {
        let rel = entry.path().strip_prefix(src_dir).unwrap();
        let name = rel.to_string_lossy().replace('\\', "/");
        zip.start_file(&name, options)
            .map_err(|e| AppError::Serialize(e.to_string()))?;
        let data = std::fs::read(entry.path())?;
        zip.write_all(&data)?;

        let pct = ((i as u64 + 1) * 100)
            .checked_div(total as u64)
            .unwrap_or(100) as u32;
        if pct != last_pct || i == files.len() - 1 {
            last_pct = pct;
            progress_cb("Archiving mod", i as u32 + 1, total);
        }
    }

    zip.finish()
        .map_err(|e| AppError::Serialize(e.to_string()))?;
    Ok(())
}

pub fn repack_mod_inner(
    opts: &RepackOptions,
    progress_cb: &dyn Fn(&str, u32, u32),
) -> Result<(), AppError> {
    let mod_path = Path::new(&opts.mod_path);
    let new_folder_name = opts.meta.folder_name.trim();

    let temp_dir = tempfile::tempdir()?;
    let copy_dst = temp_dir.path().join(new_folder_name);

    progress_cb("Copying files", 1, 4);
    copy_dir_recursive(mod_path, &copy_dst)?;

    progress_cb("Updating metadata", 2, 4);
    find_and_update_json(&copy_dst, "ui_car.json", opts)?;
    find_and_update_json(&copy_dst, "ui_track.json", opts)?;

    let mut kn5_groups: HashMap<String, Vec<&TextureReplacementOpt>> = HashMap::new();
    let mut skin_replacements: Vec<&TextureReplacementOpt> = Vec::new();
    let mut hero_replacements: Vec<&TextureReplacementOpt> = Vec::new();

    for r in &opts.replacements {
        if let Some(kn5) = &r.kn5_file {
            kn5_groups.entry(kn5.clone()).or_default().push(r);
        } else if r.skin_folder.is_some() {
            skin_replacements.push(r);
        } else if r.hero_image_path.is_some() {
            hero_replacements.push(r);
        }
    }

    let kn5_total = kn5_groups.len() as u32;
    let grand_total = 2 + kn5_total + 1;

    for (step_i, (original_kn5_path, replacements)) in kn5_groups.iter().enumerate() {
        let kn5_name = Path::new(original_kn5_path)
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .to_string();

        progress_cb(
            &format!("Recompiling textures in {kn5_name}"),
            3 + step_i as u32,
            grand_total,
        );

        let copied_kn5_path = find_kn5_in_copy(&copy_dst, original_kn5_path, &opts.mod_path)?;
        patch_kn5(&copied_kn5_path, replacements)?;
    }

    for r in &skin_replacements {
        if let Some(skin_folder) = &r.skin_folder {
            let dst = copy_dst
                .join("skins")
                .join(skin_folder)
                .join(&r.texture_name);
            let png_data = std::fs::read(&r.source_path)?;
            let img = image::load_from_memory(&png_data)
                .map_err(|e| AppError::ImageDecode(e.to_string()))?;
            let dds_data = dds::encode_from_image(&img, &r.original_format)?;
            std::fs::write(&dst, dds_data)?;
        }
    }

    for r in &hero_replacements {
        if let Some(hero_path) = &r.hero_image_path {
            let dst = copy_dst.join(hero_path);
            if let Some(parent) = dst.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::copy(&r.source_path, &dst)?;
        }
    }

    let output_path = Path::new(&opts.output_path);
    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    create_zip_archive(temp_dir.path(), output_path, progress_cb)?;

    Ok(())
}

#[tauri::command]
pub async fn repack_mod(app: AppHandle, opts: RepackOptions) -> Result<(), String> {
    repack_mod_inner(&opts, &|label, current, total| {
        let _ = app.emit(
            "repack-progress",
            serde_json::json!({
                "label": label,
                "current": current,
                "total": total,
            }),
        );
    })
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::mod_info::ModMeta;
    use image::{DynamicImage, ImageBuffer, Rgba};
    use image_dds::{dds_from_image, ImageFormat, Mipmaps, Quality};

    fn make_mod_meta(folder_name: &str) -> ModMeta {
        ModMeta {
            name: "Test Mod".to_string(),
            folder_name: folder_name.to_string(),
            author: "Tester".to_string(),
            version: "2.0".to_string(),
            description: "Updated desc".to_string(),
        }
    }

    fn make_tiny_png_bytes() -> Vec<u8> {
        let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_fn(4, 4, |_, _| Rgba([0, 128, 255, 255]));
        let mut buf = Vec::new();
        DynamicImage::ImageRgba8(img)
            .write_to(&mut std::io::Cursor::new(&mut buf), image::ImageFormat::Png)
            .unwrap();
        buf
    }

    fn make_tiny_dds() -> Vec<u8> {
        let img: ImageBuffer<Rgba<u8>, Vec<u8>> =
            ImageBuffer::from_fn(4, 4, |_, _| Rgba([255, 0, 0, 255]));
        let rgba = DynamicImage::ImageRgba8(img).to_rgba8();
        let dds = dds_from_image(
            &rgba,
            ImageFormat::BC1RgbaUnorm,
            Quality::Fast,
            Mipmaps::Disabled,
        )
        .unwrap();
        let mut out = Vec::new();
        dds.write(&mut out).unwrap();
        out
    }

    fn build_minimal_kn5(texture_name: &str, dds_data: &[u8]) -> Vec<u8> {
        use std::io::Write as _;
        let mut buf: Vec<u8> = Vec::new();
        buf.write_all(b"sc6969").unwrap();
        buf.write_all(&5u32.to_le_bytes()).unwrap();
        buf.write_all(&1u32.to_le_bytes()).unwrap();
        buf.write_all(&1u32.to_le_bytes()).unwrap();
        buf.write_all(&(texture_name.len() as u32).to_le_bytes())
            .unwrap();
        buf.write_all(texture_name.as_bytes()).unwrap();
        buf.write_all(&(dds_data.len() as u32).to_le_bytes())
            .unwrap();
        buf.write_all(dds_data).unwrap();
        buf
    }

    fn extract_zip(zip_path: &Path, dst: &Path) {
        let file = std::fs::File::open(zip_path).unwrap();
        let mut archive = zip::ZipArchive::new(file).unwrap();
        archive.extract(dst).unwrap();
    }

    #[test]
    fn test_copy_dir_recursive_creates_structure() {
        let src = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(src.path().join("sub")).unwrap();
        std::fs::write(src.path().join("root.txt"), b"root").unwrap();
        std::fs::write(src.path().join("sub").join("child.txt"), b"child").unwrap();

        let dst = tempfile::tempdir().unwrap();
        let target = dst.path().join("copy");
        copy_dir_recursive(src.path(), &target).unwrap();

        assert!(target.join("root.txt").exists());
        assert!(target.join("sub").join("child.txt").exists());
        assert_eq!(std::fs::read(target.join("root.txt")).unwrap(), b"root");
        assert_eq!(
            std::fs::read(target.join("sub").join("child.txt")).unwrap(),
            b"child"
        );
    }

    #[test]
    fn test_find_kn5_in_copy_relative_path_match() {
        let mod_dir = tempfile::tempdir().unwrap();
        let copy_dir = tempfile::tempdir().unwrap();

        std::fs::create_dir_all(mod_dir.path().join("sub")).unwrap();
        std::fs::create_dir_all(copy_dir.path().join("sub")).unwrap();
        std::fs::write(mod_dir.path().join("sub").join("track.kn5"), b"kn5a").unwrap();
        std::fs::write(copy_dir.path().join("sub").join("track.kn5"), b"kn5b").unwrap();

        let original_path = mod_dir.path().join("sub").join("track.kn5");
        let result = find_kn5_in_copy(
            copy_dir.path(),
            original_path.to_str().unwrap(),
            mod_dir.path().to_str().unwrap(),
        )
        .unwrap();

        assert_eq!(result, copy_dir.path().join("sub").join("track.kn5"));
    }

    #[test]
    fn test_find_kn5_in_copy_picks_correct_subdir_when_duplicate_filename() {
        let mod_dir = tempfile::tempdir().unwrap();
        let copy_dir = tempfile::tempdir().unwrap();

        // Two subdirs each with a file named "cleanup.kn5"
        std::fs::create_dir_all(mod_dir.path().join("ext1")).unwrap();
        std::fs::create_dir_all(mod_dir.path().join("ext2")).unwrap();
        std::fs::create_dir_all(copy_dir.path().join("ext1")).unwrap();
        std::fs::create_dir_all(copy_dir.path().join("ext2")).unwrap();
        std::fs::write(mod_dir.path().join("ext1").join("cleanup.kn5"), b"ext1").unwrap();
        std::fs::write(mod_dir.path().join("ext2").join("cleanup.kn5"), b"ext2").unwrap();
        std::fs::write(
            copy_dir.path().join("ext1").join("cleanup.kn5"),
            b"copy_ext1",
        )
        .unwrap();
        std::fs::write(
            copy_dir.path().join("ext2").join("cleanup.kn5"),
            b"copy_ext2",
        )
        .unwrap();

        // Should pick ext2/cleanup.kn5 (not ext1)
        let original_path = mod_dir.path().join("ext2").join("cleanup.kn5");
        let result = find_kn5_in_copy(
            copy_dir.path(),
            original_path.to_str().unwrap(),
            mod_dir.path().to_str().unwrap(),
        )
        .unwrap();

        assert_eq!(result, copy_dir.path().join("ext2").join("cleanup.kn5"));
        let data = std::fs::read(&result).unwrap();
        assert_eq!(data, b"copy_ext2");
    }

    #[test]
    fn test_find_kn5_in_copy_fallback_when_path_mismatch() {
        let mod_dir = tempfile::tempdir().unwrap();
        let copy_dir = tempfile::tempdir().unwrap();

        std::fs::write(copy_dir.path().join("track.kn5"), b"found").unwrap();

        // original_mod_root doesn't match original_kn5_path prefix → fallback search
        let result = find_kn5_in_copy(
            copy_dir.path(),
            "/completely/different/path/track.kn5",
            mod_dir.path().to_str().unwrap(),
        )
        .unwrap();

        assert_eq!(result, copy_dir.path().join("track.kn5"));
    }

    #[test]
    fn test_repack_mod_inner_patches_correct_kn5_with_duplicate_names() {
        let mod_dir = tempfile::tempdir().unwrap();
        let dds_data = make_tiny_dds();

        // Two subdirs each with a "track.kn5" — target is ext2
        std::fs::create_dir_all(mod_dir.path().join("ext1")).unwrap();
        std::fs::create_dir_all(mod_dir.path().join("ext2")).unwrap();
        let kn5_ext1 = mod_dir.path().join("ext1").join("track.kn5");
        let kn5_ext2 = mod_dir.path().join("ext2").join("track.kn5");
        std::fs::write(&kn5_ext1, build_minimal_kn5("body.dds", &dds_data)).unwrap();
        std::fs::write(&kn5_ext2, build_minimal_kn5("body.dds", &dds_data)).unwrap();

        let png_dir = tempfile::tempdir().unwrap();
        let png_path = png_dir.path().join("body.png");
        std::fs::write(&png_path, make_tiny_png_bytes()).unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("out.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("test_mod"),
            car_meta: None,
            track_meta: None,
            replacements: vec![TextureReplacementOpt {
                texture_id: "t1".to_string(),
                source_path: png_path.to_string_lossy().to_string(),
                kn5_file: Some(kn5_ext2.to_string_lossy().to_string()),
                texture_name: "body.dds".to_string(),
                skin_folder: None,
                original_format: "BC1".to_string(),
                hero_image_path: None,
            }],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        // ext1 should be byte-identical (not patched)
        let out_ext1 = extract_dir
            .path()
            .join("test_mod")
            .join("ext1")
            .join("track.kn5");
        assert_eq!(
            std::fs::read(&out_ext1).unwrap(),
            build_minimal_kn5("body.dds", &dds_data)
        );

        // ext2 should differ (patched with new DDS)
        let out_ext2 = extract_dir
            .path()
            .join("test_mod")
            .join("ext2")
            .join("track.kn5");
        let kn5 = crate::parsers::kn5::Kn5File::open(&out_ext2).unwrap();
        let tex = kn5.get_texture_data("body.dds").unwrap();
        assert!(tex.starts_with(b"DDS "), "patched texture should be DDS");
    }

    #[test]
    fn test_find_and_update_json_updates_car_fields() {
        let dir = tempfile::tempdir().unwrap();
        let original = r#"{"name":"Old Name","author":"Old Author","version":"1.0","description":"old","brand":"OldBrand","class":"GT2","bhp":400.0,"weight":1200.0}"#;
        std::fs::write(dir.path().join("ui_car.json"), original).unwrap();

        let opts = RepackOptions {
            mod_path: dir.path().to_string_lossy().to_string(),
            output_path: "/tmp/out.zip".to_string(),
            meta: make_mod_meta("test_mod"),
            car_meta: Some(crate::models::mod_info::CarMeta {
                brand: "NewBrand".to_string(),
                car_class: "GT3".to_string(),
                bhp: 550.0,
                weight: 1300.0,
            }),
            track_meta: None,
            replacements: vec![],
        };

        find_and_update_json(dir.path(), "ui_car.json", &opts).unwrap();

        let updated: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(dir.path().join("ui_car.json")).unwrap())
                .unwrap();
        assert_eq!(updated["name"], "Test Mod");
        assert_eq!(updated["author"], "Tester");
        assert_eq!(updated["version"], "2.0");
        assert_eq!(updated["brand"], "NewBrand");
        assert_eq!(updated["class"], "GT3");
    }

    #[test]
    fn test_find_and_update_json_in_ui_subdir() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("ui").join("layout")).unwrap();
        let original = r#"{"name":"Old","country":"France","length":4000.0,"pitboxes":20}"#;
        std::fs::write(
            dir.path().join("ui").join("layout").join("ui_track.json"),
            original,
        )
        .unwrap();

        let opts = RepackOptions {
            mod_path: dir.path().to_string_lossy().to_string(),
            output_path: "/tmp/out.zip".to_string(),
            meta: make_mod_meta("test_track"),
            car_meta: None,
            track_meta: Some(crate::models::mod_info::TrackMeta {
                country: "Italy".to_string(),
                length: 5000.0,
                pitboxes: 30,
            }),
            replacements: vec![],
        };

        find_and_update_json(dir.path(), "ui_track.json", &opts).unwrap();

        let updated: serde_json::Value = serde_json::from_str(
            &std::fs::read_to_string(dir.path().join("ui").join("layout").join("ui_track.json"))
                .unwrap(),
        )
        .unwrap();
        assert_eq!(updated["name"], "Test Mod");
        assert_eq!(updated["country"], "Italy");
        assert_eq!(updated["pitboxes"], 30);
    }

    #[test]
    fn test_repack_mod_inner_creates_archive() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::write(
            mod_dir.path().join("ui_car.json"),
            r#"{"name":"Car","author":"A","version":"1.0","description":""}"#,
        )
        .unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("car_mod.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("test_car"),
            car_meta: None,
            track_meta: None,
            replacements: vec![],
        };

        let steps: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(vec![]);
        repack_mod_inner(&opts, &|label, _, _| {
            steps.lock().unwrap().push(label.to_string());
        })
        .unwrap();

        assert!(out_path.exists());
        assert!(out_path.metadata().unwrap().len() > 0);

        let collected = steps.into_inner().unwrap();
        assert!(collected.iter().any(|s| s.contains("Copying")));
        assert!(collected.iter().any(|s| s.contains("metadata")));
        assert!(collected.iter().any(|s| s.contains("Archiving")));
    }

    #[test]
    fn test_repack_mod_inner_metadata_updated_in_archive() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::write(
            mod_dir.path().join("ui_car.json"),
            r#"{"name":"Old Car","author":"Old","version":"0.1","description":""}"#,
        )
        .unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("car_mod.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("updated_car"),
            car_meta: None,
            track_meta: None,
            replacements: vec![],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();
        assert!(out_path.exists());

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        let json_path = extract_dir.path().join("updated_car").join("ui_car.json");
        assert!(json_path.exists(), "ui_car.json missing in archive");
        let json: serde_json::Value =
            serde_json::from_str(&std::fs::read_to_string(json_path).unwrap()).unwrap();
        assert_eq!(json["name"], "Test Mod");
        assert_eq!(json["author"], "Tester");
        assert_eq!(json["version"], "2.0");
    }

    #[test]
    fn test_repack_mod_inner_patches_kn5() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::write(
            mod_dir.path().join("ui_car.json"),
            r#"{"name":"Car","author":"A","version":"1.0","description":""}"#,
        )
        .unwrap();

        let dds_data = make_tiny_dds();
        let kn5_bytes = build_minimal_kn5("body.dds", &dds_data);
        let kn5_path = mod_dir.path().join("car.kn5");
        std::fs::write(&kn5_path, &kn5_bytes).unwrap();

        let png_dir = tempfile::tempdir().unwrap();
        let png_path = png_dir.path().join("body.png");
        std::fs::write(&png_path, make_tiny_png_bytes()).unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("car_mod.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("car_patched"),
            car_meta: None,
            track_meta: None,
            replacements: vec![TextureReplacementOpt {
                texture_id: "tex_1".to_string(),
                source_path: png_path.to_string_lossy().to_string(),
                kn5_file: Some(kn5_path.to_string_lossy().to_string()),
                texture_name: "body.dds".to_string(),
                skin_folder: None,
                original_format: "BC1".to_string(),
                hero_image_path: None,
            }],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();
        assert!(out_path.exists());

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        let patched_kn5 = extract_dir.path().join("car_patched").join("car.kn5");
        assert!(patched_kn5.exists());
        let kn5 = Kn5File::open(&patched_kn5).unwrap();
        let tex_data = kn5.get_texture_data("body.dds").unwrap();
        assert!(
            tex_data.starts_with(b"DDS "),
            "patched texture should be DDS"
        );
    }

    #[test]
    fn test_repack_mod_inner_unchanged_kn5_preserved() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::write(
            mod_dir.path().join("ui_car.json"),
            r#"{"name":"Car","author":"A","version":"1.0","description":""}"#,
        )
        .unwrap();

        let dds_data = make_tiny_dds();
        let kn5_bytes = build_minimal_kn5("unchanged.dds", &dds_data);
        let kn5_path = mod_dir.path().join("unchanged.kn5");
        std::fs::write(&kn5_path, &kn5_bytes).unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("car_mod.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("car_unchanged"),
            car_meta: None,
            track_meta: None,
            replacements: vec![],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        let extracted_kn5 = extract_dir
            .path()
            .join("car_unchanged")
            .join("unchanged.kn5");
        assert!(extracted_kn5.exists());
        let extracted_bytes = std::fs::read(&extracted_kn5).unwrap();
        assert_eq!(
            extracted_bytes, kn5_bytes,
            "unchanged KN5 must be byte-identical"
        );
    }

    #[test]
    fn test_repack_mod_inner_copies_hero_image() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(mod_dir.path().join("ui")).unwrap();
        std::fs::write(
            mod_dir.path().join("ui_track.json"),
            r#"{"name":"Track","author":"A","version":"1.0","description":""}"#,
        )
        .unwrap();
        let original_png = make_tiny_png_bytes();
        std::fs::write(mod_dir.path().join("ui").join("preview.png"), &original_png).unwrap();

        let new_png = make_tiny_png_bytes();
        let new_png_file = tempfile::NamedTempFile::new().unwrap();
        std::fs::write(new_png_file.path(), &new_png).unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("track_mod.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("test_track"),
            car_meta: None,
            track_meta: None,
            replacements: vec![TextureReplacementOpt {
                texture_id: "hero_1".to_string(),
                source_path: new_png_file.path().to_string_lossy().to_string(),
                kn5_file: None,
                texture_name: "preview.png".to_string(),
                skin_folder: None,
                original_format: "PNG".to_string(),
                hero_image_path: Some("ui/preview.png".to_string()),
            }],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();
        assert!(out_path.exists());

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        let hero_path = extract_dir
            .path()
            .join("test_track")
            .join("ui")
            .join("preview.png");
        assert!(hero_path.exists(), "hero image missing in archive");
        let extracted_bytes = std::fs::read(&hero_path).unwrap();
        assert_eq!(
            extracted_bytes, new_png,
            "hero image content should match replacement"
        );
    }

    #[test]
    fn test_patch_kn5_png_format_stored_verbatim() {
        let mod_dir = tempfile::tempdir().unwrap();
        std::fs::write(
            mod_dir.path().join("ui_track.json"),
            r#"{"name":"Track","author":"A","version":"1.0","description":""}"#,
        )
        .unwrap();

        let png_bytes = make_tiny_png_bytes();
        let kn5_bytes = build_minimal_kn5("overlay.png", &png_bytes);
        let kn5_path = mod_dir.path().join("track.kn5");
        std::fs::write(&kn5_path, &kn5_bytes).unwrap();

        let new_png = make_tiny_png_bytes();
        let src_dir = tempfile::tempdir().unwrap();
        let src_path = src_dir.path().join("overlay.png");
        std::fs::write(&src_path, &new_png).unwrap();

        let out_dir = tempfile::tempdir().unwrap();
        let out_path = out_dir.path().join("track.zip");

        let opts = RepackOptions {
            mod_path: mod_dir.path().to_string_lossy().to_string(),
            output_path: out_path.to_string_lossy().to_string(),
            meta: make_mod_meta("track_png"),
            car_meta: None,
            track_meta: None,
            replacements: vec![TextureReplacementOpt {
                texture_id: "tex_png".to_string(),
                source_path: src_path.to_string_lossy().to_string(),
                kn5_file: Some(kn5_path.to_string_lossy().to_string()),
                texture_name: "overlay.png".to_string(),
                skin_folder: None,
                original_format: "PNG".to_string(),
                hero_image_path: None,
            }],
        };

        repack_mod_inner(&opts, &|_, _, _| {}).unwrap();

        let extract_dir = tempfile::tempdir().unwrap();
        extract_zip(&out_path, extract_dir.path());

        let patched_kn5 = extract_dir.path().join("track_png").join("track.kn5");
        assert!(patched_kn5.exists());
        let kn5 = Kn5File::open(&patched_kn5).unwrap();
        let tex_data = kn5.get_texture_data("overlay.png").unwrap();
        assert!(
            tex_data.starts_with(b"\x89PNG"),
            "PNG texture should be stored as PNG, not re-encoded as DDS"
        );
    }

    #[test]
    fn test_create_zip_archive_emits_progress() {
        let src = tempfile::tempdir().unwrap();
        for i in 0..5 {
            std::fs::write(src.path().join(format!("file{i}.txt")), b"data").unwrap();
        }
        let out = tempfile::NamedTempFile::new().unwrap();
        let progress_events: std::sync::Mutex<Vec<(u32, u32)>> = std::sync::Mutex::new(vec![]);

        create_zip_archive(src.path(), out.path(), &|_, current, total| {
            progress_events.lock().unwrap().push((current, total));
        })
        .unwrap();

        let events = progress_events.into_inner().unwrap();
        assert!(!events.is_empty());
        let last = events.last().unwrap();
        assert_eq!(last.0, last.1, "final event should have current == total");
    }
}
