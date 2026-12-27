//! Lightweight, zero-dependency cross-platform single-instance guard.
//! Uses a local loopback listener whose port + random token are stored in
//! `<app_config_dir>/klippr.instance`. A second launch signals the running
//! instance to focus/show the editor and exits cleanly without spawning
//! duplicate tray icons or conflicting global shortcuts.

use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

const INSTANCE_FILE: &str = "klippr.instance";

fn instance_file_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join(INSTANCE_FILE))
}

fn generate_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    format!("klippr-{}-{nanos:x}", std::process::id())
}

/// Attempts to acquire the single-instance lock for this user session.
/// Returns `Ok(true)` if this process is the primary instance (and starts a background
/// listener invoking `on_second_instance`), or `Ok(false)` if an existing instance was
/// woken and this process should exit cleanly.
pub fn acquire_or_focus_existing<F>(app: &AppHandle, on_second_instance: F) -> bool
where
    F: Fn(AppHandle) + Send + Sync + 'static,
{
    let Some(lock_path) = instance_file_path(app) else {
        return true;
    };

    // 1. Check if an existing instance is alive and responsive.
    if let Ok(raw) = fs::read_to_string(&lock_path) {
        if let Some((port_str, token)) = raw.trim().split_once(':') {
            if let Ok(port) = port_str.parse::<u16>() {
                let addr = SocketAddr::from(([127, 0, 0, 1], port));
                if let Ok(mut stream) =
                    TcpStream::connect_timeout(&addr, Duration::from_millis(200))
                {
                    let _ = stream.set_write_timeout(Some(Duration::from_millis(200)));
                    let _ = stream.set_read_timeout(Some(Duration::from_millis(200)));
                    if writeln!(stream, "{token}").is_ok() {
                        let _ = stream.flush();
                        let mut reply = String::new();
                        let mut reader = BufReader::new(stream);
                        if reader.read_line(&mut reply).is_ok() && reply.trim() == "OK" {
                            eprintln!(
                                "[klippr] existing instance detected on port {port}; focusing it and exiting."
                            );
                            return false;
                        }
                    }
                }
            }
        }
    }

    // 2. No live instance responded — become the primary instance.
    let Ok(listener) = TcpListener::bind("127.0.0.1:0") else {
        return true;
    };
    let Ok(local_addr) = listener.local_addr() else {
        return true;
    };

    let token = generate_token();
    if let Some(parent) = lock_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let _ = fs::write(&lock_path, format!("{}:{token}", local_addr.port()));

    let handle = app.clone();
    std::thread::spawn(move || {
        for incoming in listener.incoming().flatten() {
            let _ = incoming.set_read_timeout(Some(Duration::from_millis(250)));
            let _ = incoming.set_write_timeout(Some(Duration::from_millis(250)));
            let mut reader = BufReader::new(incoming);
            let mut line = String::new();
            if reader.read_line(&mut line).is_ok() && line.trim() == token {
                let mut stream = reader.into_inner();
                let _ = writeln!(stream, "OK");
                let _ = stream.flush();
                on_second_instance(handle.clone());
            }
        }
    });

    true
}

/// Cleans up the instance lock file on clean app shutdown.
pub fn cleanup_instance_file(app: &AppHandle) {
    if let Some(path) = instance_file_path(app) {
        let _ = fs::remove_file(path);
    }
}
