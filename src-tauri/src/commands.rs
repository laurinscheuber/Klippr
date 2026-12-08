use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use tauri::ipc::Response;
use tauri::{AppHandle, Emitter, LogicalSize, Manager, Position, Size, State, Theme};
#[cfg(target_os = "macos")]
use tauri_plugin_dialog::MessageDialogButtons;
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::capture::{
    capture_active_monitor, copy_png_base64_to_clipboard, copy_rgba_to_clipboard,
    crop_rgba_high_dpi, decode_png_base64, encode_fast_png, CapturedMonitor,
};
use crate::history::{
    build_thumbnail_jpeg, delete_history_file, list_recent_captures, open_folder_in_os,
    resolve_safe_history_path, save_capture_to_folder, HistoryItem,
};
use crate::settings::{ensure_folder_exists, persist_settings, AppSettings};
use crate::state::{
    AppState, CaptureMetadata, CropSelection, EditorCapture, EditorImageMetadata, ScreenCapture,
};

pub const EVENT_OVERLAY_CAPTURE_READY: &str = "overlay:capture-ready";
pub const EVENT_OVERLAY_CLEAR: &str = "overlay:clear";
pub const EVENT_EDITOR_IMAGE_READY: &str = "editor:image-ready";
pub const EVENT_EDITOR_OPEN_SETTINGS: &str = "editor:open-settings";
pub const EVENT_HISTORY_UPDATED: &str = "history:updated";
pub const EVENT_SETTINGS_UPDATED: &str = "settings:updated";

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

/// Captures the active monitor, stores the frozen frame in `AppState`, positions and shows
/// the fullscreen `overlay` window over that monitor, and notifies the overlay frontend.
pub async fn start_area_capture(app: AppHandle) -> Result<CaptureMetadata, String> {
    let state = app.state::<AppState>();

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
        monitor_x: captured.logical_pos.x.round() as i32,
        monitor_y: captured.logical_pos.y.round() as i32,
        logical_width: captured.logical_size.width,
        logical_height: captured.logical_size.height,
        physical_width: captured.rgba.width(),
        physical_height: captured.rgba.height(),
        scale_factor: captured.scale_factor,
    };

    eprintln!(
        "[klippr] captured area frame #{capture_id}: {}x{} physical ({}x{} logical @ {}x)",
        metadata.physical_width,
        metadata.physical_height,
        metadata.logical_width.round(),
        metadata.logical_height.round(),
        metadata.scale_factor
    );

    {
        let mut guard = state
            .inner
            .lock()
            .map_err(|_| "Application state lock poisoned".to_string())?;
        guard.screen_capture = Some(ScreenCapture {
            metadata: metadata.clone(),
            rgba: captured.rgba,
            png_bytes: captured.png_bytes,
        });
    }

    let overlay = app
        .get_webview_window("overlay")
        .ok_or_else(|| "Overlay window not found".to_string())?;

    // IMPORTANT on macOS: resize BEFORE setting top-left position, because NSWindow
    // `setContentSize` anchors the bottom-left corner and would otherwise push the window upward.
    let _ = overlay.set_visible_on_all_workspaces(true);
    let _ = overlay.set_size(Size::Physical(captured.tauri_size));
    let _ = overlay.set_position(Position::Physical(captured.tauri_pos));
    let _ = overlay.set_always_on_top(true);

    overlay
        .show()
        .map_err(|e| format!("Failed to show overlay window: {e}"))?;
    let _ = overlay.set_position(Position::Physical(captured.tauri_pos));
    let _ = overlay.set_focus();
    let _ = overlay.emit(EVENT_OVERLAY_CAPTURE_READY, &metadata);

    Ok(metadata)
}

/// Captures the active monitor and either copies directly to clipboard (instant copy mode)
/// or opens it in the Annotation Editor.
pub async fn start_fullscreen_capture(app: AppHandle) -> Result<EditorImageMetadata, String> {
    let state = app.state::<AppState>();
    let settings = state.settings()?;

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
    let save_folder = PathBuf::from(&settings.save_folder);
    let skip_editor = settings.instant_copy_skip_editor;

    let (png_bytes, saved_item) = tauri::async_runtime::spawn_blocking(move || {
        let saved = if auto_save {
            match save_capture_to_folder(&save_folder, &captured.png_bytes) {
                Ok(item) => Some(item),
                Err(err) => {
                    eprintln!("[klippr] auto-save failed: {err}");
                    None
                }
            }
        } else {
            None
        };

        if skip_editor {
            copy_rgba_to_clipboard(&captured.rgba)?;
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

/// Opens the Editor window cleanly (used by tray "Open Recent Captures" and "Settings").
pub fn show_editor_window(app: &AppHandle, open_settings_modal: bool) -> Result<(), String> {
    let state = app.state::<AppState>();
    let settings = state.settings()?;

    // If no capture is loaded yet, auto-load the most recent capture from the save folder.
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
            copy_rgba_to_clipboard(&cropped)?;
        }

        let bytes = encode_fast_png(&cropped)?;
        let saved = if auto_save {
            match save_capture_to_folder(&save_folder, &bytes) {
                Ok(item) => Some(item),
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
pub async fn copy_to_clipboard(png_base64: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || copy_png_base64_to_clipboard(&png_base64))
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

pub fn apply_editor_theme(app: &AppHandle, theme: &str) {
    if let Some(editor) = app.get_webview_window("editor") {
        let native_theme = match theme {
            "light" => Some(Theme::Light),
            "dark" => Some(Theme::Dark),
            _ => None, // Follow OS system appearance
        };
        let _ = editor.set_theme(native_theme);
    }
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

    let folder = PathBuf::from(&settings.save_folder);
    ensure_folder_exists(&folder)?;
    persist_settings(&app, &settings)?;
    apply_editor_theme(&app, &settings.theme);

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
