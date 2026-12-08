use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::commands::{notify_error, start_area_capture};

pub const CAPTURE_AREA_SHORTCUT: &str = "CommandOrControl+Shift+2";

pub fn register_shortcuts(app: &AppHandle) {
    let shortcut = match CAPTURE_AREA_SHORTCUT.parse::<Shortcut>() {
        Ok(s) => s,
        Err(err) => {
            eprintln!("[klippr] invalid shortcut '{CAPTURE_AREA_SHORTCUT}': {err}");
            return;
        }
    };

    match app
        .global_shortcut()
        .on_shortcut(shortcut, move |app_handle, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                eprintln!("[klippr] global shortcut triggered: {CAPTURE_AREA_SHORTCUT}");
                let handle = app_handle.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(err) = start_area_capture(handle.clone()).await {
                        notify_error(&handle, "Klippr Capture Failed", &err);
                    }
                });
            }
        }) {
        Ok(()) => {
            eprintln!("[klippr] registered global shortcut: {CAPTURE_AREA_SHORTCUT}");
        }
        Err(err) => {
            eprintln!(
                "[klippr] failed to register global shortcut '{CAPTURE_AREA_SHORTCUT}': {err}"
            );
        }
    }
}
