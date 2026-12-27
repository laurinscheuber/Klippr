use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use image::imageops;
use tauri::ipc::Response;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, Position, Size, State, Theme,
    WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::capture::{
    capture_active_monitor, capture_region_on_display, copy_rgba_to_clipboard,
    copy_text_to_clipboard as copy_os_text_to_clipboard, crop_rgba_high_dpi, decode_png_base64,
    downscale_rgba_for_1x, encode_fast_png, selection_to_physical_bounds, CapturedMonitor,
};
use crate::history::{
    build_thumbnail_jpeg, delete_history_file, enforce_history_retention, list_recent_captures,
    open_folder_in_os, resolve_safe_history_path, reveal_file_in_os, save_capture_to_folder,
    HistoryItem,
};
use crate::ocr::recognize_text_png;
use crate::settings::{
    ensure_folder_exists, persist_settings, AppSettings, DEFAULT_AREA_SHORTCUT,
    DEFAULT_SCROLL_SHORTCUT,
};
use crate::state::{
    AppState, CaptureMetadata, CropSelection, EditorCapture, EditorImageMetadata, PinCapture,
    ScreenCapture, ScrollProgress, ScrollSession, SystemStatus,
};
use crate::stitch::{ScrollStitcher, StitchOutcome};

pub const EVENT_OVERLAY_CAPTURE_READY: &str = "overlay:capture-ready";
pub const EVENT_OVERLAY_CLEAR: &str = "overlay:clear";
pub const EVENT_EDITOR_IMAGE_READY: &str = "editor:image-ready";
pub const EVENT_EDITOR_OPEN_SETTINGS: &str = "editor:open-settings";
pub const EVENT_EDITOR_CHECK_UPDATES: &str = "editor:check-updates";
pub const EVENT_HISTORY_UPDATED: &str = "history:updated";
pub const EVENT_SETTINGS_UPDATED: &str = "settings:updated";
pub const EVENT_SCROLL_PROGRESS: &str = "scroll:progress";

pub fn notify_error(app: &AppHandle, title: &str, message: &str) {
    #[cfg(target_os = "macos")]
    if let Some(clean_msg) = message.strip_prefix(crate::macos_capture::SCREEN_RECORDING_DENIED_PREFIX)
    {
        eprintln!("[klippr] Screen Recording permission missing");
        app.dialog()
            .message(clean_msg)
            .title("Screen Recording Permission Required")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Open System Settings".to_string(),
                "Cancel".to_string(),
            ))
            .show(|open_settings| {
                if open_settings {
                    crate::macos_capture::open_screen_recording_settings();
                }
            });
        return;
    }

    eprintln!("[klippr] {title}: {message}");
    app.dialog()
        .message(message)
        .title(title)
        .kind(MessageDialogKind::Error)
        .show(|_| {});
}

pub fn apply_editor_theme(app: &AppHandle, theme: &str) {
    if let Some(editor) = app.get_webview_window("editor") {
        let native_theme = match theme {
            "light" => Some(Theme::Light),
            "dark" => Some(Theme::Dark),
            _ => None,
        };
        let _ = editor.set_theme(native_theme);
    }
}

pub fn sync_autostart(app: &AppHandle, enabled: bool) {
    let autolaunch = app.autolaunch();
    let result = if enabled {
        autolaunch.enable()
    } else {
        autolaunch.disable()
    };
    if let Err(err) = result {
        eprintln!("[klippr] autostart sync (enabled={enabled}) warning: {err}");
    }
}

pub fn open_url_in_browser(url: &str) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Only http/https URLs can be opened.".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", url])
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {e}"))?;
    }

    Ok(())
}

/// Captures the active monitor and opens the selection overlay in `"area"` or `"scroll"` mode.
pub async fn start_capture_with_mode(
    app: AppHandle,
    mode: &str,
) -> Result<CaptureMetadata, String> {
    let state = app.state::<AppState>();

    // Cancel any stale scroll session cleanly before starting a fresh capture.
    stop_active_scroll_session(&app);

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        if guard.is_capturing {
            return Err("A screen capture is already in progress.".to_string());
        }
        guard.is_capturing = true;
    }

    if let Some(overlay) = app.get_webview_window("overlay") {
        if overlay.is_visible().unwrap_or(false) {
            let _ = overlay.hide();
            let _ = overlay.emit(EVENT_OVERLAY_CLEAR, ());
            let _ = tauri::async_runtime::spawn_blocking(|| {
                std::thread::sleep(Duration::from_millis(50));
            })
            .await;
        }
    }

    let app_for_capture = app.clone();
    let captured_result =
        tauri::async_runtime::spawn_blocking(move || capture_active_monitor(&app_for_capture))
            .await
            .map_err(|e| format!("Capture task failed: {e}"))?;

    if let Ok(mut guard) = state.inner.lock() {
        guard.is_capturing = false;
    }

    let captured: CapturedMonitor = captured_result?;

    let capture_id = state.next_id()?;
    let metadata = CaptureMetadata {
        capture_id,
        mode: mode.to_string(),
        monitor_x: captured.logical_pos.x.round() as i32,
        monitor_y: captured.logical_pos.y.round() as i32,
        logical_width: captured.logical_size.width,
        logical_height: captured.logical_size.height,
        physical_width: captured.rgba.width(),
        physical_height: captured.rgba.height(),
        scale_factor: captured.scale_factor,
        windows: captured.windows,
    };

    eprintln!(
        "[klippr] captured {mode} frame #{capture_id}: {}x{} physical ({}x{} logical @ {}x)",
        metadata.physical_width,
        metadata.physical_height,
        metadata.logical_width.round(),
        metadata.logical_height.round(),
        metadata.scale_factor
    );

    let monitor_pos = captured.tauri_pos;
    let monitor_size = captured.tauri_size;

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.screen_capture = Some(ScreenCapture {
            display_id: captured.display_id,
            metadata: metadata.clone(),
            rgba: captured.rgba,
            png_bytes: captured.png_bytes,
        });
    }

    let overlay = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;

    let _ = overlay.set_visible_on_all_workspaces(true);
    let _ = overlay.set_size(Size::Physical(monitor_size));
    let _ = overlay.set_position(Position::Physical(monitor_pos));
    let _ = overlay.set_always_on_top(true);

    overlay
        .show()
        .map_err(|e| format!("Failed to show overlay window: {e}"))?;
    let _ = overlay.set_position(Position::Physical(monitor_pos));
    let _ = overlay.set_focus();
    let _ = overlay.emit(EVENT_OVERLAY_CAPTURE_READY, &metadata);

    Ok(metadata)
}

pub async fn start_area_capture(app: AppHandle) -> Result<CaptureMetadata, String> {
    start_capture_with_mode(app, "area").await
}

pub async fn start_scroll_capture(app: AppHandle) -> Result<CaptureMetadata, String> {
    start_capture_with_mode(app, "scroll").await
}

/// Captures the active monitor and either copies directly to clipboard (instant copy mode)
/// or opens it in the Annotation Editor.
pub async fn start_fullscreen_capture(app: AppHandle) -> Result<EditorImageMetadata, String> {
    let state = app.state::<AppState>();
    let settings = state.settings()?;

    stop_active_scroll_session(&app);

    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
        let _ = overlay.emit(EVENT_OVERLAY_CLEAR, ());
    }

    let app_for_capture = app.clone();
    let captured =
        tauri::async_runtime::spawn_blocking(move || capture_active_monitor(&app_for_capture))
            .await
            .map_err(|e| format!("Fullscreen capture task failed: {e}"))??;

    let capture_id = state.next_id()?;
    let physical_width = captured.rgba.width();
    let physical_height = captured.rgba.height();
    let logical_width = captured.logical_size.width;
    let logical_height = captured.logical_size.height;
    let scale_factor = captured.scale_factor;

    let auto_save = settings.auto_save;
    let retention = settings.history_retention_count;
    let save_folder = PathBuf::from(&settings.save_folder);
    let skip_editor = settings.instant_copy_skip_editor;
    let copy_at_1x = settings.copy_at_1x;

    let (png_bytes, saved_item) = tauri::async_runtime::spawn_blocking(move || {
        let saved = if auto_save {
            match save_capture_to_folder(&save_folder, &captured.png_bytes) {
                Ok(item) => {
                    let _ = enforce_history_retention(&save_folder, retention);
                    Some(item)
                }
                Err(err) => {
                    eprintln!("[klippr] auto-save failed: {err}");
                    None
                }
            }
        } else {
            None
        };

        if skip_editor {
            if copy_at_1x && scale_factor > 1.05 {
                let scaled = downscale_rgba_for_1x(&captured.rgba, scale_factor);
                copy_rgba_to_clipboard(&scaled)?;
            } else {
                copy_rgba_to_clipboard(&captured.rgba)?;
            }
        }

        Ok::<(Vec<u8>, Option<HistoryItem>), String>((captured.png_bytes, saved))
    })
    .await
    .map_err(|e| format!("Fullscreen post-processing failed: {e}"))??;

    let editor_meta = EditorImageMetadata {
        capture_id,
        physical_width,
        physical_height,
        logical_width,
        logical_height,
        scale_factor,
        filename: saved_item.as_ref().map(|i| i.filename.clone()),
        file_path: saved_item.as_ref().map(|i| i.path.clone()),
    };

    if saved_item.is_some() {
        let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    }

    if skip_editor {
        eprintln!("[klippr] instant-copied fullscreen capture #{capture_id} to clipboard");
        return Ok(editor_meta);
    }

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.screen_capture = None;
        guard.is_capturing = false;
        guard.editor_capture = Some(EditorCapture {
            metadata: editor_meta.clone(),
            png_bytes,
        });
    }

    open_editor_window(&app, &editor_meta, settings.show_sidebar)?;
    Ok(editor_meta)
}

fn stop_active_scroll_session(app: &AppHandle) {
    if let Some(hud) = app.get_webview_window("scroll_hud") {
        let _ = hud.hide();
    }
    let state = app.state::<AppState>();
    if let Ok(mut guard) = state.inner.lock() {
        if let Some(session) = guard.scroll_session.take() {
            session.stop_flag.store(true, Ordering::SeqCst);
        }
    };
}

/// Opens the Editor window cleanly (used by tray "Open Recent Captures" and "Settings").
pub fn show_editor_window(app: &AppHandle, open_settings_modal: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    let settings = state.settings()?;

    let has_loaded = state
        .inner
        .lock()
        .map(|g| g.editor_capture.is_some())
        .unwrap_or(false);

    if !has_loaded {
        let folder = PathBuf::from(&settings.save_folder);
        if let Some(latest) = list_recent_captures(&folder, 1).into_iter().next() {
            if let Ok(meta) = load_history_file_into_state(app, &folder, &latest.filename) {
                open_editor_window(app, &meta, settings.show_sidebar)?;
                if open_settings_modal {
                    if let Some(editor) = app.get_webview_window("editor") {
                        let _ = editor.emit(EVENT_EDITOR_OPEN_SETTINGS, ());
                    }
                }
                return Ok(());
            }
        }
    }

    let editor = app
        .get_webview_window("editor")
        .ok_or_else(|| "Editor window not found".to_string())?;

    let _ = editor.unminimize();
    editor
        .show()
        .map_err(|e| format!("Failed to show editor window: {e}"))?;
    let _ = editor.set_focus();
    let _ = editor.emit(EVENT_HISTORY_UPDATED, ());

    if open_settings_modal {
        let _ = editor.emit(EVENT_EDITOR_OPEN_SETTINGS, ());
    }

    Ok(())
}

pub fn trigger_update_check(app: &AppHandle) {
    if let Some(editor) = app.get_webview_window("editor") {
        let _ = editor.emit(EVENT_EDITOR_CHECK_UPDATES, true);
    }
}

fn open_editor_window(
    app: &AppHandle,
    meta: &EditorImageMetadata,
    show_sidebar: bool,
) -> Result<(), String> {
    let editor = app
        .get_webview_window("editor")
        .ok_or_else(|| "Editor window not found".to_string())?;

    let (max_w, max_h) = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let s = m.scale_factor().max(1.0);
            let sz = m.size();
            ((sz.width as f64 / s) * 0.88, (sz.height as f64 / s) * 0.88)
        })
        .unwrap_or((1280.0, 820.0));

    let sidebar_extra = if show_sidebar { 200.0 } else { 0.0 };
    let min_w = if show_sidebar { 860.0 } else { 720.0 };
    let target_w = (meta.logical_width + 96.0 + sidebar_extra).clamp(min_w, max_w.max(min_w));
    let target_h = (meta.logical_height + 156.0).clamp(520.0, max_h.max(520.0));

    let _ = editor.set_size(Size::Logical(LogicalSize::new(target_w, target_h)));
    let _ = editor.center();
    let _ = editor.unminimize();
    editor
        .show()
        .map_err(|e| format!("Failed to show editor window: {e}"))?;
    let _ = editor.set_focus();
    let _ = editor.emit(EVENT_EDITOR_IMAGE_READY, meta);

    Ok(())
}

fn load_history_file_into_state(
    app: &AppHandle,
    folder: &PathBuf,
    filename: &str,
) -> Result<EditorImageMetadata, String> {
    let full_path = resolve_safe_history_path(folder, filename)?;
    let png_bytes = fs::read(&full_path)
        .map_err(|e| format!("Failed to read '{}': {e}", full_path.display()))?;

    let decoded = image::load_from_memory(&png_bytes)
        .map_err(|e| format!("Failed to decode '{}': {e}", full_path.display()))?;
    let physical_width = decoded.width();
    let physical_height = decoded.height();

    let scale_factor = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|m| m.scale_factor().max(1.0))
        .unwrap_or(2.0);

    let state = app.state::<AppState>();
    let capture_id = state.next_id()?;
    let meta = EditorImageMetadata {
        capture_id,
        physical_width,
        physical_height,
        logical_width: physical_width as f64 / scale_factor,
        logical_height: physical_height as f64 / scale_factor,
        scale_factor,
        filename: Some(filename.to_string()),
        file_path: Some(full_path.to_string_lossy().into_owned()),
    };

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.editor_capture = Some(EditorCapture {
            metadata: meta.clone(),
            png_bytes,
        });
    }

    Ok(meta)
}

#[tauri::command]
pub async fn capture_screen(app: AppHandle) -> Result<CaptureMetadata, String> {
    start_area_capture(app).await
}

#[tauri::command]
pub fn get_capture_state(state: State<'_, AppState>) -> Result<Option<CaptureMetadata>, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    Ok(guard.screen_capture.as_ref().map(|s| s.metadata.clone()))
}

#[tauri::command]
pub fn get_capture_image(state: State<'_, AppState>) -> Result<Response, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    let capture = guard
        .screen_capture
        .as_ref()
        .ok_or_else(|| "No active screen capture available".to_string())?;
    Ok(Response::new(capture.png_bytes.clone()))
}

#[tauri::command]
pub fn show_overlay(app: AppHandle) -> Result<(), String> {
    if let Some(overlay) = app.get_webview_window("overlay") {
        overlay
            .show()
            .map_err(|e| format!("Failed to show overlay window: {e}"))?;
        let _ = overlay.set_always_on_top(true);
        let _ = overlay.set_focus();
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_capture(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
        let _ = overlay.emit(EVENT_OVERLAY_CLEAR, ());
    }
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    guard.screen_capture = None;
    guard.is_capturing = false;
    Ok(())
}

#[tauri::command]
pub async fn crop_image(
    app: AppHandle,
    selection: CropSelection,
) -> Result<EditorImageMetadata, String> {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
        let _ = overlay.emit(EVENT_OVERLAY_CLEAR, ());
    }

    let state = app.state::<AppState>();
    let settings = state.settings()?;
    let skip_editor = settings.instant_copy_skip_editor && !selection.force_open_editor;
    let auto_save = settings.auto_save;
    let retention = settings.history_retention_count;
    let copy_at_1x = settings.copy_at_1x;
    let save_folder = PathBuf::from(&settings.save_folder);

    let screen_capture = {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.is_capturing = false;
        guard
            .screen_capture
            .take()
            .ok_or_else(|| "No captured screen image available to crop".to_string())?
    };

    let (mut editor_meta, png_bytes, saved_item) = tauri::async_runtime::spawn_blocking(move || {
        let (cropped, meta) =
            crop_rgba_high_dpi(&screen_capture.rgba, &screen_capture.metadata, &selection)?;

        if skip_editor {
            if copy_at_1x && meta.scale_factor > 1.05 {
                let scaled = downscale_rgba_for_1x(&cropped, meta.scale_factor);
                copy_rgba_to_clipboard(&scaled)?;
            } else {
                copy_rgba_to_clipboard(&cropped)?;
            }
        }

        let bytes = encode_fast_png(&cropped)?;
        let saved = if auto_save {
            match save_capture_to_folder(&save_folder, &bytes) {
                Ok(item) => {
                    let _ = enforce_history_retention(&save_folder, retention);
                    Some(item)
                }
                Err(err) => {
                    eprintln!("[klippr] auto-save failed: {err}");
                    None
                }
            }
        } else {
            None
        };

        Ok::<(EditorImageMetadata, Vec<u8>, Option<HistoryItem>), String>((meta, bytes, saved))
    })
    .await
    .map_err(|e| format!("Crop task failed: {e}"))??;

    editor_meta.filename = saved_item.as_ref().map(|i| i.filename.clone());
    editor_meta.file_path = saved_item.as_ref().map(|i| i.path.clone());

    if saved_item.is_some() {
        let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    }

    if skip_editor {
        eprintln!(
            "[klippr] instant-copied cropped area ({}x{}) to clipboard",
            editor_meta.physical_width, editor_meta.physical_height
        );
        return Ok(editor_meta);
    }

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.editor_capture = Some(EditorCapture {
            metadata: editor_meta.clone(),
            png_bytes,
        });
    }

    open_editor_window(&app, &editor_meta, settings.show_sidebar)?;
    Ok(editor_meta)
}

/// Begins an interactive Scrolling Capture session on the user-selected region.
/// Hides the fullscreen overlay so the user can scroll normally, displays the compact
/// floating `scroll_hud` pill outside the capture bounds, and stitches newly revealed
/// frames in real time on a background thread.
#[tauri::command]
pub async fn begin_scrolling_capture(
    app: AppHandle,
    selection: CropSelection,
) -> Result<ScrollProgress, String> {
    if let Some(overlay) = app.get_webview_window("overlay") {
        let _ = overlay.hide();
        let _ = overlay.emit(EVENT_OVERLAY_CLEAR, ());
    }

    stop_active_scroll_session(&app);

    let state = app.state::<AppState>();
    let screen_capture = {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.is_capturing = false;
        guard
            .screen_capture
            .take()
            .ok_or_else(|| "No screen capture available for scrolling capture".to_string())?
    };

    let (crop_x, crop_y, crop_w, crop_h, dpr) = selection_to_physical_bounds(
        screen_capture.rgba.width(),
        screen_capture.rgba.height(),
        screen_capture.metadata.scale_factor,
        &selection,
    )?;

    let first_frame = imageops::crop_imm(&screen_capture.rgba, crop_x, crop_y, crop_w, crop_h)
        .to_image();

    let session_id = state.next_id()?;
    let initial_progress = ScrollProgress {
        session_id,
        physical_width: crop_w,
        physical_height: crop_h,
        logical_width: (crop_w as f64 / dpr).round().max(1.0) as u32,
        logical_height: (crop_h as f64 / dpr).round().max(1.0) as u32,
        frames: 1,
        warning: None,
        max_reached: false,
    };

    let stop_flag = Arc::new(AtomicBool::new(false));
    let stitcher = Arc::new(Mutex::new(Some(ScrollStitcher::new(first_frame, dpr))));

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.scroll_session = Some(ScrollSession {
            session_id,
            stop_flag: stop_flag.clone(),
            stitcher: stitcher.clone(),
            scale_factor: dpr,
            force_open_editor: selection.force_open_editor,
            progress: initial_progress.clone(),
        });
    }

    // Position the compact floating HUD outside the selected region using the captured monitor's
    // exact logical origin & bounds (handles negative secondary monitor coordinates cleanly).
    if let Some(hud) = app.get_webview_window("scroll_hud") {
        let hud_w = 410.0;
        let hud_h = 64.0;
        let mon_x = screen_capture.metadata.monitor_x as f64;
        let mon_y = screen_capture.metadata.monitor_y as f64;
        let mon_w = screen_capture.metadata.logical_width.max(hud_w + 24.0);
        let mon_h = screen_capture.metadata.logical_height.max(hud_h + 64.0);

        let sel_center_x = mon_x + selection.x + selection.width / 2.0;
        let hud_x = (sel_center_x - hud_w / 2.0)
            .clamp(mon_x + 12.0, (mon_x + mon_w - hud_w - 12.0).max(mon_x + 12.0));

        let above_y = mon_y + selection.y - hud_h - 14.0;
        let below_y = mon_y + selection.y + selection.height + 14.0;
        let hud_y = if above_y >= mon_y + 38.0 {
            above_y
        } else if below_y + hud_h <= mon_y + mon_h - 16.0 {
            below_y
        } else {
            mon_y + 44.0
        };

        let _ = hud.set_visible_on_all_workspaces(true);
        let _ = hud.set_size(Size::Logical(LogicalSize::new(hud_w, hud_h)));
        let _ = hud.set_position(Position::Logical(LogicalPosition::new(hud_x, hud_y)));
        let _ = hud.set_always_on_top(true);
        // Intentionally do NOT steal focus so trackpad/wheel/keyboard scrolling works directly
        // inside the user's underlying browser or app.
        let _ = hud.show();
        let _ = hud.emit(EVENT_SCROLL_PROGRESS, &initial_progress);
    }

    // Spawn background capture + real-time stitch loop (~6-7 FPS).
    let app_loop = app.clone();
    let display_id = screen_capture.display_id;
    std::thread::spawn(move || {
        // Give the overlay a brief moment to finish hiding before polling live frames.
        std::thread::sleep(Duration::from_millis(140));

        while !stop_flag.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(140));
            if stop_flag.load(Ordering::Relaxed) {
                break;
            }

            let frame = match capture_region_on_display(
                &app_loop, display_id, crop_x, crop_y, crop_w, crop_h,
            ) {
                Ok(img) => img,
                Err(err) => {
                    eprintln!("[klippr] scroll capture tick error: {err}");
                    continue;
                }
            };

            let outcome_opt = {
                let Ok(mut guard) = stitcher.lock() else {
                    break;
                };
                guard.as_mut().map(|s| (s.width(), s.push_frame(frame)))
            };

            let Some((width, outcome)) = outcome_opt else {
                break;
            };

            let next_progress = match outcome {
                StitchOutcome::Unchanged => None,
                StitchOutcome::Stitched {
                    total_height,
                    frames,
                } => Some(ScrollProgress {
                    session_id,
                    physical_width: width,
                    physical_height: total_height,
                    logical_width: (width as f64 / dpr).round().max(1.0) as u32,
                    logical_height: (total_height as f64 / dpr).round().max(1.0) as u32,
                    frames,
                    warning: None,
                    max_reached: false,
                }),
                StitchOutcome::TooFast => {
                    let state = app_loop.state::<AppState>();
                    let prev = state
                        .inner
                        .lock()
                        .ok()
                        .and_then(|g| g.scroll_session.as_ref().map(|s| s.progress.clone()));
                    prev.map(|mut p| {
                        p.warning = Some("Scroll slightly slower".to_string());
                        p
                    })
                }
                StitchOutcome::MaxHeightReached {
                    total_height,
                    frames,
                } => {
                    stop_flag.store(true, Ordering::SeqCst);
                    Some(ScrollProgress {
                        session_id,
                        physical_width: width,
                        physical_height: total_height,
                        logical_width: (width as f64 / dpr).round().max(1.0) as u32,
                        logical_height: (total_height as f64 / dpr).round().max(1.0) as u32,
                        frames,
                        warning: Some("Max height reached — click Done".to_string()),
                        max_reached: true,
                    })
                }
            };

            if let Some(progress) = next_progress {
                {
                    let state = app_loop.state::<AppState>();
                    if let Ok(mut guard) = state.inner.lock() {
                        if let Some(sess) = guard.scroll_session.as_mut() {
                            if sess.session_id == session_id {
                                sess.progress = progress.clone();
                            }
                        }
                    };
                }
                if let Some(hud) = app_loop.get_webview_window("scroll_hud") {
                    let _ = hud.emit(EVENT_SCROLL_PROGRESS, &progress);
                }
            }
        }
    });

    Ok(initial_progress)
}

#[tauri::command]
pub fn get_scroll_progress(state: State<'_, AppState>) -> Result<Option<ScrollProgress>, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    Ok(guard.scroll_session.as_ref().map(|s| s.progress.clone()))
}

#[tauri::command]
pub fn cancel_scrolling_capture(app: AppHandle) -> Result<(), String> {
    stop_active_scroll_session(&app);
    Ok(())
}

#[tauri::command]
pub async fn finish_scrolling_capture(app: AppHandle) -> Result<EditorImageMetadata, String> {
    if let Some(hud) = app.get_webview_window("scroll_hud") {
        let _ = hud.hide();
    }

    let state = app.state::<AppState>();
    let settings = state.settings()?;

    let session = {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard
            .scroll_session
            .take()
            .ok_or_else(|| "No active scrolling capture session.".to_string())?
    };

    session.stop_flag.store(true, Ordering::SeqCst);

    let stitcher = {
        let mut guard = session
            .stitcher
            .lock()
            .map_err(|_| "Scroll stitcher lock poisoned".to_string())?;
        guard
            .take()
            .ok_or_else(|| "Scroll stitcher already finalized.".to_string())?
    };

    let dpr = session.scale_factor;
    let skip_editor = settings.instant_copy_skip_editor && !session.force_open_editor;
    let auto_save = settings.auto_save;
    let retention = settings.history_retention_count;
    let copy_at_1x = settings.copy_at_1x;
    let save_folder = PathBuf::from(&settings.save_folder);
    let capture_id = state.next_id()?;

    let (editor_meta, png_bytes, saved_item) = tauri::async_runtime::spawn_blocking(move || {
        let final_rgba = stitcher.finalize()?;
        let phys_w = final_rgba.width();
        let phys_h = final_rgba.height();

        if skip_editor {
            if copy_at_1x && dpr > 1.05 {
                let scaled = downscale_rgba_for_1x(&final_rgba, dpr);
                copy_rgba_to_clipboard(&scaled)?;
            } else {
                copy_rgba_to_clipboard(&final_rgba)?;
            }
        }

        let bytes = encode_fast_png(&final_rgba)?;
        let saved = if auto_save {
            match save_capture_to_folder(&save_folder, &bytes) {
                Ok(item) => {
                    let _ = enforce_history_retention(&save_folder, retention);
                    Some(item)
                }
                Err(err) => {
                    eprintln!("[klippr] scroll auto-save failed: {err}");
                    None
                }
            }
        } else {
            None
        };

        let meta = EditorImageMetadata {
            capture_id,
            physical_width: phys_w,
            physical_height: phys_h,
            logical_width: phys_w as f64 / dpr,
            logical_height: phys_h as f64 / dpr,
            scale_factor: dpr,
            filename: saved.as_ref().map(|i| i.filename.clone()),
            file_path: saved.as_ref().map(|i| i.path.clone()),
        };

        Ok::<(EditorImageMetadata, Vec<u8>, Option<HistoryItem>), String>((meta, bytes, saved))
    })
    .await
    .map_err(|e| format!("Scroll finalize task failed: {e}"))??;

    if saved_item.is_some() {
        let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    }

    if skip_editor {
        eprintln!(
            "[klippr] instant-copied scrolling capture ({}x{}) to clipboard",
            editor_meta.physical_width, editor_meta.physical_height
        );
        return Ok(editor_meta);
    }

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.editor_capture = Some(EditorCapture {
            metadata: editor_meta.clone(),
            png_bytes,
        });
    }

    open_editor_window(&app, &editor_meta, settings.show_sidebar)?;
    Ok(editor_meta)
}

#[tauri::command]
pub fn get_editor_state(state: State<'_, AppState>) -> Result<Option<EditorImageMetadata>, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    Ok(guard.editor_capture.as_ref().map(|e| e.metadata.clone()))
}

#[tauri::command]
pub fn get_editor_image(state: State<'_, AppState>) -> Result<Response, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    let capture = guard
        .editor_capture
        .as_ref()
        .ok_or_else(|| "No editor image loaded".to_string())?;
    Ok(Response::new(capture.png_bytes.clone()))
}

#[tauri::command]
pub async fn copy_to_clipboard(
    state: State<'_, AppState>,
    png_base64: String,
    scale_factor: Option<f64>,
) -> Result<(), String> {
    let copy_at_1x = state.settings().map(|s| s.copy_at_1x).unwrap_or(false);
    let dpr = scale_factor.unwrap_or(1.0);

    tauri::async_runtime::spawn_blocking(move || {
        let png_bytes = decode_png_base64(&png_base64)?;
        let decoded = image::load_from_memory(&png_bytes)
            .map_err(|e| format!("Failed to decode PNG image: {e}"))?
            .to_rgba8();

        if copy_at_1x && dpr > 1.05 {
            let scaled = downscale_rgba_for_1x(&decoded, dpr);
            copy_rgba_to_clipboard(&scaled)
        } else {
            copy_rgba_to_clipboard(&decoded)
        }
    })
    .await
    .map_err(|e| format!("Clipboard task failed: {e}"))?
}

#[tauri::command]
pub async fn overwrite_history_item(
    app: AppHandle,
    state: State<'_, AppState>,
    filename: String,
    png_base64: String,
) -> Result<(), String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);

    tauri::async_runtime::spawn_blocking(move || {
        let path = resolve_safe_history_path(&folder, &filename)?;
        let bytes = decode_png_base64(&png_base64)?;
        fs::write(&path, bytes)
            .map_err(|e| format!("Failed to update '{}': {e}", path.display()))
    })
    .await
    .map_err(|e| format!("Update history task failed: {e}"))??;

    let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    Ok(())
}

#[tauri::command]
pub fn close_editor(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Some(editor) = app.get_webview_window("editor") {
        let _ = editor.hide();
    }
    let mut guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    guard.editor_capture = None;
    Ok(())
}

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    state.settings()
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    mut settings: AppSettings,
) -> Result<AppSettings, String> {
    if settings.save_folder.trim().is_empty() {
        settings.save_folder = crate::settings::default_save_folder(&app)
            .to_string_lossy()
            .into_owned();
    }
    if settings.area_shortcut.trim().is_empty() {
        settings.area_shortcut = DEFAULT_AREA_SHORTCUT.to_string();
    }
    if settings.scroll_shortcut.trim().is_empty() {
        settings.scroll_shortcut = DEFAULT_SCROLL_SHORTCUT.to_string();
    }

    let prev_settings = state.settings()?;
    let shortcuts_changed = prev_settings.area_shortcut != settings.area_shortcut
        || prev_settings.scroll_shortcut != settings.scroll_shortcut;

    if shortcuts_changed {
        if let Err(err) = crate::shortcuts::apply_shortcuts(
            &app,
            &settings.area_shortcut,
            &settings.scroll_shortcut,
        ) {
            // Roll back to previously working shortcuts so hotkeys stay alive.
            let _ = crate::shortcuts::apply_shortcuts(
                &app,
                &prev_settings.area_shortcut,
                &prev_settings.scroll_shortcut,
            );
            return Err(err);
        }
        crate::tray::update_tray_shortcuts(
            &app,
            &settings.area_shortcut,
            &settings.scroll_shortcut,
        );
    }

    let folder = PathBuf::from(&settings.save_folder);
    ensure_folder_exists(&folder)?;
    if settings.history_retention_count > 0
        && settings.history_retention_count != prev_settings.history_retention_count
    {
        let _ = enforce_history_retention(&folder, settings.history_retention_count);
    }
    persist_settings(&app, &settings)?;
    apply_editor_theme(&app, &settings.theme);
    sync_autostart(&app, settings.launch_at_login);

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.settings = settings.clone();
    }

    let _ = app.emit(EVENT_SETTINGS_UPDATED, &settings);
    let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    Ok(settings)
}

#[tauri::command]
pub async fn list_history(
    state: State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<HistoryItem>, String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);
    let max_items = limit.unwrap_or(40).clamp(1, 200);

    tauri::async_runtime::spawn_blocking(move || list_recent_captures(&folder, max_items))
        .await
        .map_err(|e| format!("Failed to list screenshots: {e}"))
}

#[tauri::command]
pub async fn get_history_thumbnail(
    state: State<'_, AppState>,
    filename: String,
) -> Result<Response, String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);

    let jpeg = tauri::async_runtime::spawn_blocking(move || {
        build_thumbnail_jpeg(&folder, &filename, 320)
    })
    .await
    .map_err(|e| format!("Thumbnail task failed: {e}"))??;

    Ok(Response::new(jpeg))
}

#[tauri::command]
pub async fn load_history_item(
    app: AppHandle,
    state: State<'_, AppState>,
    filename: String,
) -> Result<EditorImageMetadata, String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);
    let app_clone = app.clone();

    let meta = tauri::async_runtime::spawn_blocking(move || {
        load_history_file_into_state(&app_clone, &folder, &filename)
    })
    .await
    .map_err(|e| format!("Load history task failed: {e}"))??;

    if let Some(editor) = app.get_webview_window("editor") {
        let _ = editor.emit(EVENT_EDITOR_IMAGE_READY, &meta);
    }

    Ok(meta)
}

#[tauri::command]
pub async fn delete_history_item(
    app: AppHandle,
    state: State<'_, AppState>,
    filename: String,
) -> Result<(), String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);

    tauri::async_runtime::spawn_blocking(move || delete_history_file(&folder, &filename))
        .await
        .map_err(|e| format!("Delete task failed: {e}"))??;

    let _ = app.emit(EVENT_HISTORY_UPDATED, ());
    Ok(())
}

#[tauri::command]
pub async fn copy_history_item(
    state: State<'_, AppState>,
    filename: String,
) -> Result<(), String> {
    let settings = state.settings()?;
    let folder = PathBuf::from(&settings.save_folder);

    tauri::async_runtime::spawn_blocking(move || {
        let path = resolve_safe_history_path(&folder, &filename)?;
        let bytes =
            fs::read(&path).map_err(|e| format!("Failed to read '{}': {e}", path.display()))?;
        let rgba = image::load_from_memory(&bytes)
            .map_err(|e| format!("Failed to decode '{}': {e}", path.display()))?
            .to_rgba8();
        copy_rgba_to_clipboard(&rgba)
    })
    .await
    .map_err(|e| format!("Copy history task failed: {e}"))?
}

#[tauri::command]
pub fn open_save_folder(state: State<'_, AppState>) -> Result<(), String> {
    let settings = state.settings()?;
    open_folder_in_os(&PathBuf::from(&settings.save_folder))
}

#[tauri::command]
pub fn reveal_history_item(state: State<'_, AppState>, filename: String) -> Result<(), String> {
    let settings = state.settings()?;
    reveal_file_in_os(&PathBuf::from(&settings.save_folder), &filename)
}

#[tauri::command]
pub fn copy_text_to_clipboard(text: String) -> Result<(), String> {
    copy_os_text_to_clipboard(&text)
}

#[tauri::command]
pub async fn extract_text_from_image(png_base64: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let png_bytes = decode_png_base64(&png_base64)?;
        recognize_text_png(&png_bytes)
    })
    .await
    .map_err(|e| format!("OCR task failed: {e}"))?
}

async fn hide_editor_before_capture(app: &AppHandle) {
    if let Some(editor) = app.get_webview_window("editor") {
        if editor.is_visible().unwrap_or(false) {
            let _ = editor.hide();
            let _ = tauri::async_runtime::spawn_blocking(|| {
                std::thread::sleep(Duration::from_millis(160));
            })
            .await;
        }
    }
}

#[tauri::command]
pub async fn trigger_area_capture(app: AppHandle) -> Result<CaptureMetadata, String> {
    hide_editor_before_capture(&app).await;
    start_area_capture(app).await
}

#[tauri::command]
pub async fn trigger_scroll_capture(app: AppHandle) -> Result<CaptureMetadata, String> {
    hide_editor_before_capture(&app).await;
    start_scroll_capture(app).await
}

#[tauri::command]
pub async fn trigger_fullscreen_capture(app: AppHandle) -> Result<EditorImageMetadata, String> {
    hide_editor_before_capture(&app).await;
    start_fullscreen_capture(app).await
}

#[tauri::command]
pub async fn create_pin_window(
    app: AppHandle,
    state: State<'_, AppState>,
    png_base64: String,
    logical_width: f64,
    logical_height: f64,
    scale_factor: Option<f64>,
) -> Result<String, String> {
    let png_bytes = tauri::async_runtime::spawn_blocking(move || decode_png_base64(&png_base64))
        .await
        .map_err(|e| format!("Pin image decode failed: {e}"))??;

    let pin_id = state.next_id()?;
    let label = format!("pin-{pin_id}");
    let dpr = scale_factor.unwrap_or(2.0).max(1.0);

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.pinned_images.insert(
            label.clone(),
            PinCapture {
                png_bytes,
                scale_factor: dpr,
            },
        );
    }

    // Fit nicely on screen while preserving aspect ratio.
    let src_w = logical_width.max(120.0);
    let src_h = logical_height.max(80.0);
    let max_w = 680.0;
    let max_h = 520.0;
    let fit_scale = (max_w / src_w).min(max_h / src_h).min(1.0);
    let win_w = (src_w * fit_scale).clamp(180.0, max_w).round();
    let win_h = (src_h * fit_scale).clamp(110.0, max_h).round();

    let url = WebviewUrl::App(format!("pin.html?id={label}").into());
    let pin_win = WebviewWindowBuilder::new(&app, &label, url)
        .title("Klippr Pin")
        .inner_size(win_w, win_h)
        .min_inner_size(140.0, 90.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(true)
        .shadow(true)
        .skip_taskbar(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to create pinned window: {e}"))?;

    let _ = pin_win.set_visible_on_all_workspaces(true);
    let _ = pin_win.show();
    let _ = pin_win.set_focus();

    Ok(label)
}

#[tauri::command]
pub fn get_pin_image(state: State<'_, AppState>, pin_id: String) -> Result<Response, String> {
    let guard = state
        .inner
        .lock()
        .map_err(|_| "Application state lock poisoned".to_string())?;
    let pin = guard
        .pinned_images
        .get(&pin_id)
        .ok_or_else(|| format!("Pinned image '{pin_id}' not found."))?;
    Ok(Response::new(pin.png_bytes.clone()))
}

#[tauri::command]
pub async fn copy_pin_image(state: State<'_, AppState>, pin_id: String) -> Result<(), String> {
    let (bytes, dpr, copy_1x) = {
        let guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        let pin = guard
            .pinned_images
            .get(&pin_id)
            .ok_or_else(|| format!("Pinned image '{pin_id}' not found."))?;
        (
            pin.png_bytes.clone(),
            pin.scale_factor,
            guard.settings.copy_at_1x,
        )
    };

    tauri::async_runtime::spawn_blocking(move || {
        let rgba = image::load_from_memory(&bytes)
            .map_err(|e| format!("Failed to decode pinned PNG: {e}"))?
            .to_rgba8();
        if copy_1x && dpr > 1.05 {
            let scaled = downscale_rgba_for_1x(&rgba, dpr);
            copy_rgba_to_clipboard(&scaled)
        } else {
            copy_rgba_to_clipboard(&rgba)
        }
    })
    .await
    .map_err(|e| format!("Copy pin task failed: {e}"))?
}

#[tauri::command]
pub fn close_pin_window(
    app: AppHandle,
    state: State<'_, AppState>,
    pin_id: String,
) -> Result<(), String> {
    if let Ok(mut guard) = state.inner.lock() {
        guard.pinned_images.remove(&pin_id);
    };
    if let Some(win) = app.get_webview_window(&pin_id) {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
pub fn get_app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[tauri::command]
pub fn get_system_status(app: AppHandle) -> SystemStatus {
    #[cfg(target_os = "macos")]
    let screen_recording_granted = crate::macos_capture::has_screen_recording_permission();
    #[cfg(not(target_os = "macos"))]
    let screen_recording_granted = true;

    let monitors = app.available_monitors().unwrap_or_default();
    let displays_summary: Vec<String> = monitors
        .iter()
        .enumerate()
        .map(|(idx, m)| {
            let sz = m.size();
            let pos = m.position();
            let sf = m.scale_factor();
            format!(
                "Display {}: {}x{} @ {:.2}x (origin {}, {})",
                idx + 1,
                sz.width,
                sz.height,
                sf,
                pos.x,
                pos.y
            )
        })
        .collect();

    SystemStatus {
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        screen_recording_granted,
        display_count: monitors.len(),
        displays_summary,
    }
}

#[tauri::command]
pub fn open_screen_recording_settings_cmd() {
    #[cfg(target_os = "macos")]
    {
        let _ = crate::macos_capture::request_screen_recording_permission();
        crate::macos_capture::open_screen_recording_settings();
    }
}

/// Generates a privacy-safe diagnostics summary (zero usernames, file paths, or personal data)
/// for bug reports.
#[tauri::command]
pub fn get_diagnostics_info(app: AppHandle, state: State<'_, AppState>) -> String {
    let status = get_system_status(app);
    let settings = state.settings().unwrap_or_default();
    let displays = if status.displays_summary.is_empty() {
        "  (none reported)".to_string()
    } else {
        status
            .displays_summary
            .iter()
            .map(|d| format!("  - {d}"))
            .collect::<Vec<_>>()
            .join("\n")
    };

    format!(
        "Klippr Diagnostics (privacy-safe)\n\
         - Version: v{}\n\
         - OS / Arch: {} / {}\n\
         - Screen Recording Permission: {}\n\
         - Displays ({}):\n{}\n\
         - Theme: {} | 1x Copy: {} | Instant Copy: {} | Auto-Save: {} (limit: {}) | Autostart: {}\n\
         - Shortcuts: Area={}, Scroll={}",
        status.app_version,
        status.platform,
        status.arch,
        if status.screen_recording_granted {
            "Granted"
        } else {
            "Not granted"
        },
        status.display_count,
        displays,
        settings.theme,
        settings.copy_at_1x,
        settings.instant_copy_skip_editor,
        settings.auto_save,
        if settings.history_retention_count == 0 {
            "unlimited".to_string()
        } else {
            settings.history_retention_count.to_string()
        },
        settings.launch_at_login,
        settings.area_shortcut,
        settings.scroll_shortcut,
    )
}

#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), String> {
    open_url_in_browser(&url)
}

#[tauri::command]
pub fn prompt_update_dialog(
    app: AppHandle,
    current_version: String,
    latest_version: String,
    download_url: String,
    is_up_to_date: bool,
) {
    if is_up_to_date {
        app.dialog()
            .message(format!(
                "You're running the latest version of Klippr (v{current_version})."
            ))
            .title("Klippr is Up to Date")
            .kind(MessageDialogKind::Info)
            .show(|_| {});
        return;
    }

    let url = download_url.clone();
    app.dialog()
        .message(format!(
            "Klippr {latest_version} is available (you currently have v{current_version}).\n\n\
             Click Download Update to open the installer in your browser."
        ))
        .title("Klippr Update Available")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Download Update".to_string(),
            "Later".to_string(),
        ))
        .show(move |confirmed| {
            if confirmed {
                let _ = open_url_in_browser(&url);
            }
        });
}
