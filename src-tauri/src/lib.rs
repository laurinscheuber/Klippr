mod capture;
mod commands;
mod history;
#[cfg(target_os = "macos")]
mod macos_capture;
mod settings;
mod shortcuts;
mod state;
mod tray;

use state::AppState;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .manage(AppState::default())
        .setup(|app| {
            #[cfg(target_os = "macos")]
            app.set_activation_policy(tauri::ActivationPolicy::Accessory);

            // Load persisted settings and auto-create the local screenshots folder.
            let loaded_settings = settings::load_settings(app.handle());
            commands::apply_editor_theme(app.handle(), &loaded_settings.theme);
            eprintln!(
                "[klippr] save folder: {} (auto_save={}, close_on_copy={}, skip_editor={}, theme={})",
                loaded_settings.save_folder,
                loaded_settings.auto_save,
                loaded_settings.close_on_copy,
                loaded_settings.instant_copy_skip_editor,
                loaded_settings.theme
            );
            {
                let state = app.state::<AppState>();
                if let Ok(mut guard) = state.inner.lock() {
                    guard.settings = loaded_settings;
                };
            }

            tray::setup_tray(app.handle())?;
            shortcuts::register_shortcuts(app.handle());

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();

                let label = window.label();
                let state = window.app_handle().state::<AppState>();
                if let Ok(mut guard) = state.inner.lock() {
                    if label == "overlay" {
                        guard.screen_capture = None;
                        guard.is_capturing = false;
                    } else if label == "editor" {
                        guard.editor_capture = None;
                    }
                };
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::capture_screen,
            commands::get_capture_state,
            commands::get_capture_image,
            commands::show_overlay,
            commands::cancel_capture,
            commands::crop_image,
            commands::get_editor_state,
            commands::get_editor_image,
            commands::copy_to_clipboard,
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Klippr");
}
