use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::commands::{notify_error, start_area_capture, start_scroll_capture};

/// Formats an accelerator string (e.g. `"CommandOrControl+Shift+2"`) into a clean platform label.
pub fn format_shortcut_label(accelerator: &str) -> String {
    #[cfg(target_os = "macos")]
    {
        accelerator
            .replace("CommandOrControl", "Cmd")
            .replace("Alt", "Option")
    }
    #[cfg(not(target_os = "macos"))]
    {
        accelerator.replace("CommandOrControl", "Ctrl")
    }
}

/// Validates and applies both global shortcuts dynamically (used at startup and when settings change).
pub fn apply_shortcuts(
    app: &AppHandle,
    area_accelerator: &str,
    scroll_accelerator: &str,
) -> Result<(), String> {
    let area_trimmed = area_accelerator.trim();
    let scroll_trimmed = scroll_accelerator.trim();

    if area_trimmed.is_empty() || scroll_trimmed.is_empty() {
        return Err("Shortcuts cannot be empty.".to_string());
    }

    if area_trimmed.eq_ignore_ascii_case(scroll_trimmed) {
        return Err("Area Capture and Scrolling Capture shortcuts must be different.".to_string());
    }

    let area_shortcut = area_trimmed
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid Area Capture shortcut '{area_trimmed}': {e}"))?;
    let scroll_shortcut = scroll_trimmed
        .parse::<Shortcut>()
        .map_err(|e| format!("Invalid Scrolling Capture shortcut '{scroll_trimmed}': {e}"))?;

    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    let area_label = area_trimmed.to_string();
    manager
        .on_shortcut(area_shortcut, move |app_handle, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                eprintln!("[klippr] global shortcut triggered (area): {area_label}");
                let handle = app_handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(err) = start_area_capture(handle.clone()).await {
                        notify_error(&handle, "Klippr Capture Failed", &err);
                    }
                });
            }
        })
        .map_err(|e| format!("Could not register Area shortcut '{area_trimmed}': {e}"))?;

    let scroll_label = scroll_trimmed.to_string();
    if let Err(err) = manager.on_shortcut(scroll_shortcut, move |app_handle, _shortcut, event| {
        if event.state() == ShortcutState::Pressed {
            eprintln!("[klippr] global shortcut triggered (scroll): {scroll_label}");
            let handle = app_handle.clone();
            tauri::async_runtime::spawn(async move {
                if let Err(err) = start_scroll_capture(handle.clone()).await {
                    notify_error(&handle, "Klippr Capture Failed", &err);
                }
            });
        }
    }) {
        let _ = manager.unregister_all();
        return Err(format!(
            "Could not register Scrolling shortcut '{scroll_trimmed}': {err}"
        ));
    }

    eprintln!(
        "[klippr] registered global shortcuts: area='{area_trimmed}', scroll='{scroll_trimmed}'"
    );
    Ok(())
}

/// Best-effort startup registration that logs any OS hotkey conflicts without crashing launch.
pub fn register_shortcuts_startup(app: &AppHandle, area_accelerator: &str, scroll_accelerator: &str) {
    if let Err(err) = apply_shortcuts(app, area_accelerator, scroll_accelerator) {
        eprintln!("[klippr] warning registering global shortcuts on startup: {err}");
    }
}
