use std::path::{Path, PathBuf};

use crate::commands::banner_library::BannerError;

const OUTPUT_DIR_NAME: &str = "ac-mod-toolkit";
const OUTPUT_SUBDIR: &str = "banners";
const PREVIEW_DIR: &str = "previews";
const APPLIED_DIR: &str = "applied";
const FLAGS_DIR: &str = "flags";
const LIBRARY_DIR: &str = "library";

fn root() -> Result<PathBuf, BannerError> {
    dirs::data_local_dir()
        .map(|d| d.join(OUTPUT_DIR_NAME).join(OUTPUT_SUBDIR))
        .ok_or(BannerError::NoDataDir)
}

/// Scratch renders made while the picker is open; emptied when it closes.
pub fn previews_dir() -> Result<PathBuf, BannerError> {
    Ok(root()?.join(PREVIEW_DIR))
}

/// Built-in flag backgrounds, written once and kept.
pub fn flags_dir() -> Result<PathBuf, BannerError> {
    Ok(root()?.join(FLAGS_DIR))
}

/// Where saved banners go when the user has not chosen a library folder of their own.
pub fn default_library_dir() -> Result<PathBuf, BannerError> {
    Ok(root()?.join(LIBRARY_DIR))
}

/// Renders a user has applied. Queued replacements point here, so these must outlive previews.
fn applied_dir() -> Result<PathBuf, BannerError> {
    Ok(root()?.join(APPLIED_DIR))
}

/// Copies a preview render into `applied_dir` and returns the new path. Only files that sit
/// directly inside `previews_dir` may be kept, so this cannot be used to copy arbitrary files.
pub fn keep_render(
    render: &Path,
    previews_dir: &Path,
    applied_dir: &Path,
) -> Result<PathBuf, BannerError> {
    let not_a_preview = || BannerError::NotAPreview(render.to_string_lossy().into_owned());
    let canonical = std::fs::canonicalize(render).map_err(|_| not_a_preview())?;
    let previews = std::fs::canonicalize(previews_dir).map_err(|_| not_a_preview())?;
    if canonical.parent() != Some(previews.as_path()) || !canonical.is_file() {
        return Err(not_a_preview());
    }
    std::fs::create_dir_all(applied_dir)?;
    let target = applied_dir.join(canonical.file_name().ok_or_else(not_a_preview)?);
    std::fs::copy(&canonical, &target)?;
    Ok(target)
}

/// Removes the files directly inside `dir`. A folder that does not exist yet is already empty.
pub fn clear_dir(dir: &Path) -> Result<(), BannerError> {
    let entries = match std::fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e.into()),
    };
    for path in entries.filter_map(Result::ok).map(|e| e.path()) {
        if path.is_file() {
            std::fs::remove_file(path)?;
        }
    }
    Ok(())
}

/// How many scratch renders are kept while the picker is open.
pub const PREVIEWS_KEPT: usize = 30;

/// Removes the oldest files in `dir` until `keep` remain, never touching `spare`. Every slider
/// position writes its own picture, so without this a long session fills the disk.
pub fn prune_dir(dir: &Path, keep: usize, spare: &Path) -> Result<(), BannerError> {
    let mut files: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(dir)?
        .filter_map(Result::ok)
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_file()))
        .filter_map(|entry| {
            let modified = entry.metadata().ok()?.modified().ok()?;
            Some((modified, entry.path()))
        })
        .collect();
    files.sort_by_key(|file| std::cmp::Reverse(file.0));
    for (_, path) in files.into_iter().skip(keep) {
        if path != spare {
            let _ = std::fs::remove_file(path);
        }
    }
    Ok(())
}

#[tauri::command]
pub fn keep_banner_render(path: String) -> Result<String, String> {
    let kept = previews_dir()
        .and_then(|previews| keep_render(Path::new(&path), &previews, &applied_dir()?))
        .map_err(|e| e.to_string())?;
    Ok(kept.to_string_lossy().into_owned())
}

#[derive(Debug, serde::Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SavedBanner {
    pub path: String,
    pub folder: String,
}

/// Saves a finished render into the library folder (the default one when none is given), so it
/// shows up in the picker next time.
#[tauri::command]
pub fn save_banner_to_library(path: String, folder: Option<String>) -> Result<SavedBanner, String> {
    let library = match folder {
        Some(dir) => Ok(PathBuf::from(dir)),
        None => default_library_dir(),
    }
    .map_err(|e| e.to_string())?;
    let saved = previews_dir()
        .and_then(|previews| keep_render(Path::new(&path), &previews, &library))
        .map_err(|e| e.to_string())?;
    Ok(SavedBanner {
        path: saved.to_string_lossy().into_owned(),
        folder: library.to_string_lossy().into_owned(),
    })
}

#[tauri::command]
pub fn clear_banner_previews() -> Result<(), String> {
    previews_dir()
        .and_then(|dir| clear_dir(&dir))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn saving_something_that_is_not_a_preview_is_refused() {
        let result =
            save_banner_to_library("/definitely/not/here.png".into(), Some("/tmp/x".into()));

        assert!(result.is_err());
    }

    #[test]
    fn keep_copies_a_preview_into_the_applied_folder() {
        let dir = tempdir().expect("tempdir");
        let previews = dir.path().join("previews");
        std::fs::create_dir_all(&previews).expect("mkdir");
        std::fs::write(previews.join("a.png"), "art").expect("write");

        let kept = keep_render(
            &previews.join("a.png"),
            &previews,
            &dir.path().join("applied"),
        )
        .expect("keep");

        assert_eq!(kept, dir.path().join("applied").join("a.png"));
        assert_eq!(std::fs::read_to_string(kept).expect("read"), "art");
    }

    #[test]
    fn keep_survives_clearing_the_previews() {
        let dir = tempdir().expect("tempdir");
        let previews = dir.path().join("previews");
        std::fs::create_dir_all(&previews).expect("mkdir");
        std::fs::write(previews.join("a.png"), "art").expect("write");
        let kept = keep_render(
            &previews.join("a.png"),
            &previews,
            &dir.path().join("applied"),
        )
        .expect("keep");

        clear_dir(&previews).expect("clear");

        assert!(kept.exists());
        assert!(!previews.join("a.png").exists());
    }

    #[test]
    fn keep_refuses_files_outside_the_previews_folder() {
        let dir = tempdir().expect("tempdir");
        let previews = dir.path().join("previews");
        std::fs::create_dir_all(&previews).expect("mkdir");
        let outside = dir.path().join("secret.txt");
        std::fs::write(&outside, "x").expect("write");

        let result = keep_render(&outside, &previews, &dir.path().join("applied"));

        assert!(matches!(result, Err(BannerError::NotAPreview(_))));
    }

    #[test]
    fn keep_refuses_a_folder_and_a_missing_file() {
        let dir = tempdir().expect("tempdir");
        let previews = dir.path().join("previews");
        std::fs::create_dir_all(previews.join("nested")).expect("mkdir");
        let applied = dir.path().join("applied");

        for target in [previews.join("nested"), previews.join("gone.png")] {
            let result = keep_render(&target, &previews, &applied);
            assert!(matches!(result, Err(BannerError::NotAPreview(_))));
        }
    }

    #[test]
    fn keep_refuses_when_the_previews_folder_does_not_exist() {
        let dir = tempdir().expect("tempdir");
        let file = dir.path().join("a.png");
        std::fs::write(&file, "x").expect("write");

        let result = keep_render(
            &file,
            &dir.path().join("previews"),
            &dir.path().join("applied"),
        );

        assert!(matches!(result, Err(BannerError::NotAPreview(_))));
    }

    #[test]
    fn prune_keeps_the_newest_files_and_spares_the_one_asked() {
        let dir = tempfile::tempdir().expect("dir");
        let make = |name: &str, age_secs: u64| {
            let path = dir.path().join(name);
            std::fs::write(&path, b"x").expect("write");
            let when = std::time::SystemTime::now() - std::time::Duration::from_secs(age_secs);
            std::fs::File::options()
                .write(true)
                .open(&path)
                .expect("open")
                .set_modified(when)
                .expect("time");
            path
        };
        let oldest = make("oldest.png", 400);
        make("old.png", 300);
        make("mid.png", 200);
        make("new.png", 100);

        prune_dir(dir.path(), 2, &oldest).expect("prune");

        let left: Vec<String> = std::fs::read_dir(dir.path())
            .expect("dir")
            .map(|e| e.expect("entry").file_name().to_string_lossy().into_owned())
            .collect();
        assert!(left.contains(&"new.png".to_string()));
        assert!(left.contains(&"mid.png".to_string()));
        assert!(
            left.contains(&"oldest.png".to_string()),
            "the spared file stays"
        );
        assert!(!left.contains(&"old.png".to_string()));
    }

    #[test]
    fn clear_removes_files_but_leaves_folders_alone() {
        let dir = tempdir().expect("tempdir");
        std::fs::write(dir.path().join("a.png"), "x").expect("write");
        std::fs::create_dir_all(dir.path().join("keep")).expect("mkdir");

        clear_dir(dir.path()).expect("clear");

        assert!(!dir.path().join("a.png").exists());
        assert!(dir.path().join("keep").is_dir());
    }

    #[test]
    fn clear_treats_a_missing_folder_as_empty() {
        let dir = tempdir().expect("tempdir");
        assert!(clear_dir(&dir.path().join("never-made")).is_ok());
    }

    #[test]
    fn clear_reports_a_path_that_is_not_a_folder() {
        let dir = tempdir().expect("tempdir");
        let file = dir.path().join("plain.txt");
        std::fs::write(&file, "x").expect("write");
        assert!(matches!(clear_dir(&file), Err(BannerError::Folder(_))));
    }

    #[test]
    fn commands_report_errors_as_strings() {
        assert!(keep_banner_render("/definitely/not/here.png".into()).is_err());
    }
}
