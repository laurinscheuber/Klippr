mod capture;
mod commands;
mod history;
#[cfg(target_os = "macos")]
mod macos_capture;
mod ocr;
mod settings;
mod shortcuts;
mod single_instance;
mod state;
mod stitch;
mod tray;

use std::sync::atomic::Ordering;

use state::AppState;
use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(AppState::default())
        .setup(|app| {
            // Single-instance guard: if another Klippr instance is already running, focus its
            // editor and exit cleanly instead of spawning duplicate tray icons.
            let is_primary =
                single_instance::acquire_or_focus_existing(app.handle(), |handle| {
                    let _ = commands::show_editor_window(&handle, false);
                });
            if !is_primary {
                std::process::exit(0);
            }

            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            let loaded_settings = settings::load_settings(app.handle());
            commands::apply_editor_theme(app.handle(), &loaded_settings.theme);
            commands::sync_autostart(app.handle(), loaded_settings.launch_at_login);

            let area_shortcut = loaded_settings.area_shortcut.clone();
            let scroll_shortcut = loaded_settings.scroll_shortcut.clone();
            let show_onboarding = !loaded_settings.has_completed_onboarding;

            eprintln!(
                "[klippr] save folder: {} (auto_save={}, retention={}, close_on_copy={}, skip_editor={}, theme={}, copy_1x={}, autostart={})",
                loaded_settings.save_folder,
                loaded_settings.auto_save,
                loaded_settings.history_retention_count,
                loaded_settings.close_on_copy,
                loaded_settings.instant_copy_skip_editor,
                loaded_settings.theme,
                loaded_settings.copy_at_1x,
                loaded_settings.launch_at_login
            );
            {
                let state = app.state::<AppState>();
                if let Ok(mut guard) = state.inner.lock() {
                    guard.settings = loaded_settings;
                };
            }

            tray::setup_tray(app.handle(), &area_shortcut, &scroll_shortcut)?;
            shortcuts::register_shortcuts_startup(app.handle(), &area_shortcut, &scroll_shortcut);

            // On first launch, show the Editor window so the user immediately sees the
            // Welcome & Permission Onboarding Wizard instead of wondering if Klippr started.
            if show_onboarding {
                let _ = commands::show_editor_window(app.handle(), false);
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            let label = window.label();
            match event {
                tauri::WindowEvent::CloseRequested { api, .. } => {
                    if matches!(label, "overlay" | "editor" | "scroll_hud") {
                        api.prevent_close();
                        let _ = window.hide();

                        let state = window.app_handle().state::<AppState>();
                        if let Ok(mut guard) = state.inner.lock() {
                            if label == "overlay" {
                                guard.screen_capture = None;
                                guard.is_capturing = false;
                            } else if label == "editor" {
                                guard.editor_capture = None;
                            } else if label == "scroll_hud" {
                                if let Some(session) = guard.scroll_session.take() {
                                    session.stop_flag.store(true, Ordering::SeqCst);
                                }
                            }
                        };
                    }
                }
                tauri::WindowEvent::Destroyed => {
                    if label.starts_with("pin-") {
                        let state = window.app_handle().state::<AppState>();
                        if let Ok(mut guard) = state.inner.lock() {
                            guard.pinned_images.remove(label);
                        };
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::capture_screen,
            commands::get_capture_state,
            commands::get_capture_image,
            commands::show_overlay,
            commands::cancel_capture,
            commands::crop_image,
            commands::begin_scrolling_capture,
            commands::get_scroll_progress,
            commands::finish_scrolling_capture,
            commands::cancel_scrolling_capture,
            commands::get_editor_state,
            commands::get_editor_image,
            commands::copy_to_clipboard,
            commands::copy_text_to_clipboard,
            commands::extract_text_from_image,
            commands::trigger_area_capture,
            commands::trigger_scroll_capture,
            commands::trigger_fullscreen_capture,
            commands::create_pin_window,
            commands::get_pin_image,
            commands::copy_pin_image,
            commands::close_pin_window,
            commands::overwrite_history_item,
            commands::close_editor,
            commands::get_settings,
            commands::update_settings,
            commands::list_history,
            commands::get_history_thumbnail,
            commands::load_history_item,
            commands::delete_history_item,
            commands::copy_history_item,
            commands::open_save_folder,
            commands::reveal_history_item,
            commands::get_app_version,
            commands::get_system_status,
            commands::open_screen_recording_settings_cmd,
            commands::get_diagnostics_info,
            commands::open_external_url,
            commands::prompt_update_dialog,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Klippr");

    app.run(|app_handle, event| match event {
        #[cfg(target_os = "macos")]
        tauri::RunEvent::Reopen {
            has_visible_windows: false,
            ..
        } => {
            let _ = commands::show_editor_window(app_handle, false);
        }
        tauri::RunEvent::Exit => {
            single_instance::cleanup_instance_file(app_handle);
        }
        _ => {}
    });
}
