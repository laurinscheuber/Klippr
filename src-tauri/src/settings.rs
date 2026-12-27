use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager};

pub const DEFAULT_AREA_SHORTCUT: &str = "CommandOrControl+Shift+2";
pub const DEFAULT_SCROLL_SHORTCUT: &str = "CommandOrControl+Alt+2";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub auto_save: bool,
    pub save_folder: String,
    pub close_on_copy: bool,
    pub instant_copy_skip_editor: bool,
    pub show_sidebar: bool,
    pub remember_last_tool: bool,
    pub last_tool: String,
    pub last_color: String,
    pub last_stroke_width: u32,
    pub last_text_size: u32,
    pub last_rect_highlight: bool,
    pub theme: String,
    pub copy_at_1x: bool,
    pub launch_at_login: bool,
    pub check_updates_on_launch: bool,
    pub area_shortcut: String,
    pub scroll_shortcut: String,
    pub has_completed_onboarding: bool,
    /// Maximum number of auto-saved PNG captures to keep (`0` = unlimited).
    pub history_retention_count: u32,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            auto_save: true,
            save_folder: String::new(),
            close_on_copy: true,
            instant_copy_skip_editor: false,
            show_sidebar: true,
            remember_last_tool: true,
            last_tool: "arrow".to_string(),
            last_color: "#ef4444".to_string(),
            last_stroke_width: 4,
            last_text_size: 20,
            last_rect_highlight: false,
            theme: "dark".to_string(),
            copy_at_1x: false,
            launch_at_login: false,
            check_updates_on_launch: true,
            area_shortcut: DEFAULT_AREA_SHORTCUT.to_string(),
            scroll_shortcut: DEFAULT_SCROLL_SHORTCUT.to_string(),
            has_completed_onboarding: false,
            history_retention_count: 100,
        }
    }
}

pub fn default_save_folder(app: &AppHandle) -> PathBuf {
    app.path()
        .picture_dir()
        .map(|p| p.join("Klippr"))
        .or_else(|_| app.path().app_data_dir().map(|p| p.join("captures")))
        .unwrap_or_else(|_| std::env::temp_dir().join("Klippr"))
}

pub fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve config directory: {e}"))?;
    Ok(dir.join("settings.json"))
}

pub fn ensure_folder_exists(path: &Path) -> Result<(), String> {
    fs::create_dir_all(path)
        .map_err(|e| format!("Failed to create folder '{}': {e}", path.display()))
}

pub fn load_settings(app: &AppHandle) -> AppSettings {
    let fallback_folder = default_save_folder(app);
    let existing_raw = settings_file_path(app)
        .ok()
        .and_then(|path| fs::read_to_string(path).ok());

    let had_existing_settings = existing_raw.is_some();
    let raw_mentions_onboarding = existing_raw
        .as_deref()
        .map(|s| s.contains("hasCompletedOnboarding"))
        .unwrap_or(false);

    let mut settings = existing_raw
        .and_then(|raw| serde_json::from_str::<AppSettings>(&raw).ok())
        .unwrap_or_default();

    // Existing upgraders from v0.1–v0.3 already set up Klippr; only show the
    // welcome wizard automatically on brand-new installations.
    if had_existing_settings && !raw_mentions_onboarding {
        settings.has_completed_onboarding = true;
    }

    if settings.save_folder.trim().is_empty() {
        settings.save_folder = fallback_folder.to_string_lossy().into_owned();
    }
    if settings.area_shortcut.trim().is_empty() {
        settings.area_shortcut = DEFAULT_AREA_SHORTCUT.to_string();
    }
    if settings.scroll_shortcut.trim().is_empty() {
        settings.scroll_shortcut = DEFAULT_SCROLL_SHORTCUT.to_string();
    }

    let folder = PathBuf::from(&settings.save_folder);
    if let Err(err) = ensure_folder_exists(&folder) {
        eprintln!("[klippr] warning: {err}");
    }

    let _ = persist_settings(app, &settings);
    settings
}

pub fn persist_settings(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = settings_file_path(app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory: {e}"))?;
    }
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to save settings file: {e}"))?;
    Ok(())
}
