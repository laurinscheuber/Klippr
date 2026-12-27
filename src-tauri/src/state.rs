use std::collections::HashMap;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use image::RgbaImage;
use serde::{Deserialize, Serialize};
use tauri::menu::MenuItem;
use tauri::Wry;

use crate::settings::AppSettings;
use crate::stitch::ScrollStitcher;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemStatus {
    pub platform: String,
    pub arch: String,
    pub app_version: String,
    pub screen_recording_granted: bool,
    pub display_count: usize,
    pub displays_summary: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub title: String,
    pub app_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureMetadata {
    pub capture_id: u64,
    pub mode: String,
    pub monitor_x: i32,
    pub monitor_y: i32,
    pub logical_width: f64,
    pub logical_height: f64,
    pub physical_width: u32,
    pub physical_height: u32,
    pub scale_factor: f64,
    #[serde(default)]
    pub windows: Vec<WindowRect>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EditorImageMetadata {
    pub capture_id: u64,
    pub physical_width: u32,
    pub physical_height: u32,
    pub logical_width: f64,
    pub logical_height: f64,
    pub scale_factor: f64,
    pub filename: Option<String>,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CropSelection {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub viewport_width: f64,
    pub viewport_height: f64,
    pub device_pixel_ratio: f64,
    #[serde(default)]
    pub force_open_editor: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScrollProgress {
    pub session_id: u64,
    pub physical_width: u32,
    pub physical_height: u32,
    pub logical_width: u32,
    pub logical_height: u32,
    pub frames: u32,
    pub warning: Option<String>,
    pub max_reached: bool,
}

pub struct ScreenCapture {
    pub display_id: Option<u32>,
    pub metadata: CaptureMetadata,
    pub rgba: RgbaImage,
    pub png_bytes: Vec<u8>,
}

pub struct EditorCapture {
    pub metadata: EditorImageMetadata,
    pub png_bytes: Vec<u8>,
}

pub struct PinCapture {
    pub png_bytes: Vec<u8>,
    pub scale_factor: f64,
}

pub struct ScrollSession {
    pub session_id: u64,
    pub stop_flag: Arc<AtomicBool>,
    pub stitcher: Arc<Mutex<Option<ScrollStitcher>>>,
    pub scale_factor: f64,
    pub force_open_editor: bool,
    pub progress: ScrollProgress,
}

#[derive(Default)]
pub struct AppStateInner {
    pub next_capture_id: u64,
    pub screen_capture: Option<ScreenCapture>,
    pub editor_capture: Option<EditorCapture>,
    pub scroll_session: Option<ScrollSession>,
    pub pinned_images: HashMap<String, PinCapture>,
    pub tray_area_item: Option<MenuItem<Wry>>,
    pub tray_scroll_item: Option<MenuItem<Wry>>,
    pub is_capturing: bool,
    pub settings: AppSettings,
}

#[derive(Default)]
pub struct AppState {
    pub inner: Mutex<AppStateInner>,
}

impl AppState {
    pub fn next_id(&self) -> Result<u64, String> {
        let mut guard = self
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.next_capture_id += 1;
        Ok(guard.next_capture_id)
    }

    pub fn settings(&self) -> Result<AppSettings, String> {
        let guard = self
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        Ok(guard.settings.clone())
    }
}
