use tauri::AppHandle;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::commands::{notify_error, start_area_capture, start_scroll_capture};

pub const CAPTURE_AREA_SHORTCUT: &str = "CommandOrControl+Shift+2";
pub const CAPTURE_SCROLL_SHORTCUT: &str = "CommandOrControl+Alt+2";

pub fn register_shortcuts(app: &AppHandle) {
    register_one(app, CAPTURE_AREA_SHORTCUT, |handle| async move {
        start_area_capture(handle).await.map(|_| ())
    });

    register_one(app, CAPTURE_SCROLL_SHORTCUT, |handle| async move {
        start_scroll_capture(handle).await.map(|_| ())
    });
}

fn register_one<F, Fut>(app: &AppHandle, accelerator: &'static str, action: F)
where
    F: Fn(AppHandle) -> Fut + Send + Sync + Clone + 'static,
    Fut: std::future::Future<Output = Result<(), String>> + Send + 'static,
{
    let shortcut = match accelerator.parse::<Shortcut>() {
        Ok(s) => s,
        Err(err) => {
            eprintln!("[klippr] invalid shortcut '{accelerator}': {err}");
            return;
        }
    };

    match app
        .global_shortcut()
        .on_shortcut(shortcut, move |app_handle, _shortcut, event| {
            if event.state() == ShortcutState::Pressed {
                eprintln!("[klippr] global shortcut triggered: {accelerator}");
                let handle = app_handle.clone();
                let run = action.clone();
                tauri::async_runtime::spawn(async move {
                    if let Err(err) = run(handle.clone()).await {
                        notify_error(&handle, "Klippr Capture Failed", &err);
                    }
                });
            }
        }) {
        Ok(()) => {
            eprintln!("[klippr] registered global shortcut: {accelerator}");
        }
        Err(err) => {
            eprintln!("[klippr] failed to register global shortcut '{accelerator}': {err}");
        }
    }
}
