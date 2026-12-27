use std::path::PathBuf;
use std::time::Duration;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Manager};

use crate::commands::{
    notify_error, show_editor_window, start_area_capture, start_fullscreen_capture,
    start_scroll_capture, trigger_update_check,
};
use crate::history::open_folder_in_os;
use crate::state::AppState;

const MENU_CAPTURE_AREA: &str = "capture_area";
const MENU_CAPTURE_SCROLL: &str = "capture_scroll";
const MENU_CAPTURE_FULLSCREEN: &str = "capture_fullscreen";
const MENU_OPEN_EDITOR: &str = "open_editor";
const MENU_OPEN_FOLDER: &str = "open_folder";
const MENU_SETTINGS: &str = "settings";
const MENU_CHECK_UPDATES: &str = "check_updates";
const MENU_QUIT: &str = "quit";

pub fn format_area_menu_label(shortcut: &str) -> String {
    format!(
        "Capture Area ({})",
        crate::shortcuts::format_shortcut_label(shortcut)
    )
}

pub fn format_scroll_menu_label(shortcut: &str) -> String {
    format!(
        "Capture Scrolling ({})",
        crate::shortcuts::format_shortcut_label(shortcut)
    )
}

/// Updates tray menu shortcut labels live when the user rebinds global hotkeys in Settings.
pub fn update_tray_shortcuts(app: &AppHandle, area_shortcut: &str, scroll_shortcut: &str) {
    let state = app.state::<AppState>();
    let (area_item, scroll_item) = match state.inner.lock() {
        Ok(guard) => (guard.tray_area_item.clone(), guard.tray_scroll_item.clone()),
        Err(_) => return,
    };

    if let Some(item) = area_item {
        let _ = item.set_text(format_area_menu_label(area_shortcut));
    }
    if let Some(item) = scroll_item {
        let _ = item.set_text(format_scroll_menu_label(scroll_shortcut));
    }
}

pub fn setup_tray(app: &AppHandle, area_shortcut: &str, scroll_shortcut: &str) -> tauri::Result<()> {
    let area_label = format_area_menu_label(area_shortcut);
    let scroll_label = format_scroll_menu_label(scroll_shortcut);

    let capture_area_item =
        MenuItem::with_id(app, MENU_CAPTURE_AREA, area_label, true, None::<&str>)?;
    let capture_scroll_item =
        MenuItem::with_id(app, MENU_CAPTURE_SCROLL, scroll_label, true, None::<&str>)?;

    {
        let state = app.state::<AppState>();
        if let Ok(mut guard) = state.inner.lock() {
            guard.tray_area_item = Some(capture_area_item.clone());
            guard.tray_scroll_item = Some(capture_scroll_item.clone());
        };
    }
    let capture_fullscreen_item = MenuItem::with_id(
        app,
        MENU_CAPTURE_FULLSCREEN,
        "Capture Fullscreen",
        true,
        None::<&str>,
    )?;
    let sep_1 = PredefinedMenuItem::separator(app)?;
    let open_editor_item =
        MenuItem::with_id(app, MENU_OPEN_EDITOR, "Open Editor & History", true, None::<&str>)?;
    let open_folder_item = MenuItem::with_id(
        app,
        MENU_OPEN_FOLDER,
        "Open Screenshots Folder",
        true,
        None::<&str>,
    )?;
    let settings_item = MenuItem::with_id(app, MENU_SETTINGS, "Settings…", true, None::<&str>)?;
    let check_updates_item = MenuItem::with_id(
        app,
        MENU_CHECK_UPDATES,
        "Check for Updates…",
        true,
        None::<&str>,
    )?;
    let sep_2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "Quit", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &capture_area_item,
            &capture_scroll_item,
            &capture_fullscreen_item,
            &sep_1,
            &open_editor_item,
            &open_folder_item,
            &settings_item,
            &check_updates_item,
            &sep_2,
            &quit_item,
        ],
    )?;

    let builder = TrayIconBuilder::with_id("klippr-tray")
        .tooltip("Klippr — Screenshot & Annotation")
        .menu(&menu)
        .show_menu_on_left_click(true);

    #[cfg(target_os = "macos")]
    let builder = builder.icon_templated(tauri::include_image!("icons/tray-icon.png"));
    #[cfg(not(target_os = "macos"))]
    let builder = builder.icon(tauri::include_image!("icons/32x32.png"));

    builder
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_CAPTURE_AREA => {
                eprintln!("[klippr] tray menu: Capture Area");
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = tauri::async_runtime::spawn_blocking(|| {
                        std::thread::sleep(Duration::from_millis(120));
                    })
                    .await;
                    if let Err(err) = start_area_capture(app_handle.clone()).await {
                        notify_error(&app_handle, "Klippr Capture Failed", &err);
                    }
                });
            }
            MENU_CAPTURE_SCROLL => {
                eprintln!("[klippr] tray menu: Capture Scrolling");
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = tauri::async_runtime::spawn_blocking(|| {
                        std::thread::sleep(Duration::from_millis(120));
                    })
                    .await;
                    if let Err(err) = start_scroll_capture(app_handle.clone()).await {
                        notify_error(&app_handle, "Klippr Capture Failed", &err);
                    }
                });
            }
            MENU_CAPTURE_FULLSCREEN => {
                eprintln!("[klippr] tray menu: Capture Fullscreen");
                let app_handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = tauri::async_runtime::spawn_blocking(|| {
                        std::thread::sleep(Duration::from_millis(120));
                    })
                    .await;
                    if let Err(err) = start_fullscreen_capture(app_handle.clone()).await {
                        notify_error(&app_handle, "Klippr Capture Failed", &err);
                    }
                });
            }
            MENU_OPEN_EDITOR => {
                if let Err(err) = show_editor_window(app, false) {
                    notify_error(app, "Klippr Error", &err);
                }
            }
            MENU_OPEN_FOLDER => {
                let state = app.state::<AppState>();
                if let Ok(settings) = state.settings() {
                    if let Err(err) = open_folder_in_os(&PathBuf::from(&settings.save_folder)) {
                        notify_error(app, "Klippr Error", &err);
                    }
                }
            }
            MENU_SETTINGS => {
                if let Err(err) = show_editor_window(app, true) {
                    notify_error(app, "Klippr Error", &err);
                }
            }
            MENU_CHECK_UPDATES => {
                trigger_update_check(app);
            }
            MENU_QUIT => {
                app.exit(0);
            }
            _ => {}
        })
        .build(app)?;

    Ok(())
}
