use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use chrono::Local;
use image::codecs::jpeg::JpegEncoder;
use image::imageops::FilterType;
use image::ColorType;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryItem {
    pub filename: String,
    pub path: String,
    pub created_ms: u64,
    pub size_bytes: u64,
}

/// Validates a plain filename (prevents path traversal outside the save folder).
pub fn resolve_safe_history_path(folder: &Path, filename: &str) -> Result<PathBuf, String> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
    {
        return Err("Invalid screenshot filename.".to_string());
    }
    Ok(folder.join(filename))
}

/// Auto-saves a captured PNG into `folder` using a collision-free local timestamp filename.
pub fn save_capture_to_folder(folder: &Path, png_bytes: &[u8]) -> Result<HistoryItem, String> {
    fs::create_dir_all(folder)
        .map_err(|e| format!("Failed to create save folder '{}': {e}", folder.display()))?;

    let stamp = Local::now().format("%Y%m%d-%H%M%S").to_string();
    let mut candidate = format!("Klippr-{stamp}.png");
    let mut full_path = folder.join(&candidate);
    let mut suffix: u32 = 1;

    while full_path.exists() {
        candidate = format!("Klippr-{stamp}-{suffix}.png");
        full_path = folder.join(&candidate);
        suffix += 1;
    }

    fs::write(&full_path, png_bytes)
        .map_err(|e| format!("Failed to write screenshot '{}': {e}", full_path.display()))?;

    let created_ms = fs::metadata(&full_path)
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0);

    Ok(HistoryItem {
        filename: candidate,
        path: full_path.to_string_lossy().into_owned(),
        created_ms,
        size_bytes: png_bytes.len() as u64,
    })
}

/// Lists recent PNG screenshots in `folder`, sorted newest first.
pub fn list_recent_captures(folder: &Path, limit: usize) -> Vec<HistoryItem> {
    let Ok(entries) = fs::read_dir(folder) else {
        return Vec::new();
    };

    let mut items: Vec<HistoryItem> = entries
        .filter_map(|entry| entry.ok())
        .filter_map(|entry| {
            let path = entry.path();
            if !path.is_file() {
                return None;
            }
            let ext = path.extension()?.to_str()?.to_ascii_lowercase();
            if ext != "png" {
                return None;
            }
            let filename = path.file_name()?.to_str()?.to_string();
            let meta = entry.metadata().ok()?;
            let created_ms = meta
                .modified()
                .ok()
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0);

            Some(HistoryItem {
                filename,
                path: path.to_string_lossy().into_owned(),
                created_ms,
                size_bytes: meta.len(),
            })
        })
        .collect();

    items.sort_by(|a, b| {
        b.created_ms
            .cmp(&a.created_ms)
            .then_with(|| b.filename.cmp(&a.filename))
    });
    items.truncate(limit);
    items
}

/// Generates a lightweight JPEG thumbnail (~8-15 KB) for crisp, fast sidebar scrolling.
pub fn build_thumbnail_jpeg(
    folder: &Path,
    filename: &str,
    max_width: u32,
) -> Result<Vec<u8>, String> {
    let full_path = resolve_safe_history_path(folder, filename)?;
    let raw = fs::read(&full_path)
        .map_err(|e| format!("Failed to read screenshot '{}': {e}", full_path.display()))?;

    let decoded = image::load_from_memory(&raw)
        .map_err(|e| format!("Failed to decode screenshot '{}': {e}", full_path.display()))?;

    let (w, h) = (decoded.width(), decoded.height());
    let resized = if w > max_width && max_width > 0 {
        let target_h = ((h as f64) * (max_width as f64 / w as f64))
            .round()
            .max(1.0) as u32;
        decoded.resize_exact(max_width, target_h, FilterType::Triangle)
    } else {
        decoded
    };

    let rgb = resized.to_rgb8();
    let mut out = Vec::with_capacity(16 * 1024);
    let mut encoder = JpegEncoder::new_with_quality(Cursor::new(&mut out), 82);
    encoder
        .encode(rgb.as_raw(), rgb.width(), rgb.height(), ColorType::Rgb8.into())
        .map_err(|e| format!("Failed to encode thumbnail JPEG: {e}"))?;

    Ok(out)
}

pub fn delete_history_file(folder: &Path, filename: &str) -> Result<(), String> {
    let full_path = resolve_safe_history_path(folder, filename)?;
    if full_path.exists() {
        fs::remove_file(&full_path)
            .map_err(|e| format!("Failed to delete '{}': {e}", full_path.display()))?;
    }
    Ok(())
}

pub fn open_folder_in_os(folder: &Path) -> Result<(), String> {
    fs::create_dir_all(folder)
        .map_err(|e| format!("Failed to create folder '{}': {e}", folder.display()))?;

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(folder)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(folder)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(folder)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
    }

    Ok(())
}

/// Reveals a specific captured screenshot inside Finder / Windows Explorer.
pub fn reveal_file_in_os(folder: &Path, filename: &str) -> Result<(), String> {
    let full_path = resolve_safe_history_path(folder, filename)?;
    if !full_path.exists() {
        return open_folder_in_os(folder);
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-R")
            .arg(&full_path)
            .spawn()
            .map_err(|e| format!("Failed to reveal in Finder: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(format!("/select,{}", full_path.display()))
            .spawn()
            .map_err(|e| format!("Failed to reveal in Explorer: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        open_folder_in_os(folder)?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_path_traversal_filenames() {
        let dir = Path::new("/tmp/klippr-test");
        assert!(resolve_safe_history_path(dir, "../secret.png").is_err());
        assert!(resolve_safe_history_path(dir, "sub/file.png").is_err());
        assert!(resolve_safe_history_path(dir, "sub\\file.png").is_err());
        assert!(resolve_safe_history_path(dir, "").is_err());
        assert!(resolve_safe_history_path(dir, "Klippr-20261208-154500.png").is_ok());
    }
}
