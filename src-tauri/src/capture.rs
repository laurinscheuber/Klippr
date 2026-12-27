use std::borrow::Cow;
use std::io::Cursor;

use arboard::{Clipboard, ImageData};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use image::codecs::png::{CompressionType, FilterType, PngEncoder};
use image::{imageops, ColorType, ImageEncoder, RgbaImage};
use tauri::{AppHandle, LogicalPosition, LogicalSize, PhysicalPosition, PhysicalSize};
use xcap::{Monitor as XcapMonitor, Window as XcapWindow};

use crate::state::{CaptureMetadata, CropSelection, EditorImageMetadata, WindowRect};

pub struct CapturedMonitor {
    pub display_id: Option<u32>,
    pub rgba: RgbaImage,
    pub png_bytes: Vec<u8>,
    pub tauri_pos: PhysicalPosition<i32>,
    pub tauri_size: PhysicalSize<u32>,
    pub logical_pos: LogicalPosition<f64>,
    pub logical_size: LogicalSize<f64>,
    pub scale_factor: f64,
    pub windows: Vec<WindowRect>,
}

/// Fast lossless PNG encoding tuned for low-latency screenshot transfer.
pub fn encode_fast_png(rgba: &RgbaImage) -> Result<Vec<u8>, String> {
    let mut buf = Vec::with_capacity((rgba.width() * rgba.height()) as usize);
    let encoder = PngEncoder::new_with_quality(
        Cursor::new(&mut buf),
        CompressionType::Fast,
        FilterType::NoFilter,
    );
    encoder
        .write_image(rgba.as_raw(), rgba.width(), rgba.height(), ColorType::Rgba8.into())
        .map_err(|e| format!("Failed to encode PNG: {e}"))?;
    Ok(buf)
}

/// Resolves the active monitor containing the cursor (falling back to primary monitor)
/// and captures its full-resolution frame (via ScreenCaptureKit on macOS 14+ and `xcap`
/// on Windows/Linux/older macOS).
pub fn capture_active_monitor(app: &AppHandle) -> Result<CapturedMonitor, String> {
    #[cfg(target_os = "macos")]
    crate::macos_capture::ensure_screen_recording_permission()?;

    let cursor_pos = app.cursor_position().ok();
    let tauri_monitors = app.available_monitors().unwrap_or_default();

    // Find the Tauri monitor under the cursor, if available.
    let active_tauri_monitor = cursor_pos
        .and_then(|cursor| {
            tauri_monitors.iter().find(|m| {
                let pos = m.position();
                let size = m.size();
                cursor.x >= pos.x as f64
                    && cursor.x < (pos.x as f64 + size.width as f64)
                    && cursor.y >= pos.y as f64
                    && cursor.y < (pos.y as f64 + size.height as f64)
            })
        })
        .cloned()
        .or_else(|| app.primary_monitor().ok().flatten())
        .or_else(|| tauri_monitors.into_iter().next());

    let xcap_monitors = XcapMonitor::all().map_err(|e| {
        format!(
            "Failed to enumerate displays ({e}). On macOS, ensure Screen Recording permission is granted."
        )
    })?;

    if xcap_monitors.is_empty() {
        return Err("No displays found to capture.".to_string());
    }

    let selected_xcap = select_matching_xcap_monitor(
        &xcap_monitors,
        active_tauri_monitor.as_ref(),
        cursor_pos,
    )?;

    let xcap_scale = selected_xcap
        .scale_factor()
        .ok()
        .map(|s| s as f64)
        .filter(|s| *s > 0.0);

    let scale_factor = active_tauri_monitor
        .as_ref()
        .map(|m| m.scale_factor())
        .filter(|s| *s > 0.0)
        .or(xcap_scale)
        .unwrap_or(1.0);

    #[cfg(target_os = "macos")]
    let rgba = {
        let display_id = selected_xcap.id().unwrap_or(0);
        let expected_w = active_tauri_monitor
            .as_ref()
            .map(|m| m.size().width as usize)
            .unwrap_or_else(|| {
                ((selected_xcap.width().unwrap_or(0) as f64) * scale_factor).round() as usize
            });
        let expected_h = active_tauri_monitor
            .as_ref()
            .map(|m| m.size().height as usize)
            .unwrap_or_else(|| {
                ((selected_xcap.height().unwrap_or(0) as f64) * scale_factor).round() as usize
            });

        match crate::macos_capture::capture_display_sck(display_id, expected_w, expected_h)? {
            Some(img) => img,
            None => selected_xcap.capture_image().map_err(|e| {
                format!(
                    "Failed to capture display ({e}). On macOS, grant Screen Recording permission in System Settings > Privacy & Security."
                )
            })?,
        }
    };

    #[cfg(not(target_os = "macos"))]
    let rgba = selected_xcap.capture_image().map_err(|e| {
        format!("Failed to capture display ({e}).")
    })?;

    let physical_width = rgba.width();
    let physical_height = rgba.height();

    let (tauri_pos, tauri_size) = if let Some(tm) = active_tauri_monitor.as_ref() {
        (*tm.position(), *tm.size())
    } else {
        let x = selected_xcap.x().unwrap_or(0);
        let y = selected_xcap.y().unwrap_or(0);
        (
            PhysicalPosition::new(x, y),
            PhysicalSize::new(physical_width, physical_height),
        )
    };

    let logical_pos = LogicalPosition::new(
        tauri_pos.x as f64 / scale_factor,
        tauri_pos.y as f64 / scale_factor,
    );
    let logical_size = LogicalSize::new(
        physical_width as f64 / scale_factor,
        physical_height as f64 / scale_factor,
    );

    let display_id = selected_xcap.id().ok();
    let png_bytes = encode_fast_png(&rgba)?;
    let windows = collect_monitor_windows(
        logical_pos.x,
        logical_pos.y,
        logical_size.width,
        logical_size.height,
        scale_factor,
    );

    Ok(CapturedMonitor {
        display_id,
        rgba,
        png_bytes,
        tauri_pos,
        tauri_size,
        logical_pos,
        logical_size,
        scale_factor,
        windows,
    })
}

/// Enumerates visible application windows intersecting the captured monitor in monitor-local
/// logical coordinates so the overlay can snap cleanly to windows.
fn collect_monitor_windows(
    mon_x: f64,
    mon_y: f64,
    mon_w: f64,
    mon_h: f64,
    scale_factor: f64,
) -> Vec<WindowRect> {
    let Ok(all_windows) = XcapWindow::all() else {
        return Vec::new();
    };

    let own_pid = std::process::id();
    let scale = scale_factor.max(1.0);
    let mut rects = Vec::new();

    for win in all_windows {
        if win.is_minimized().unwrap_or(false) {
            continue;
        }
        if win.pid().ok() == Some(own_pid) {
            continue;
        }

        let app_name = win.app_name().unwrap_or_default();
        if matches!(
            app_name.as_str(),
            "Klippr"
                | "Window Server"
                | "Dock"
                | "SystemUIServer"
                | "Control Center"
                | "Notification Center"
                | "Spotlight"
        ) {
            continue;
        }

        let (Ok(raw_x), Ok(raw_y), Ok(raw_w), Ok(raw_h)) =
            (win.x(), win.y(), win.width(), win.height())
        else {
            continue;
        };

        if raw_w == 0 || raw_h == 0 {
            continue;
        }

        #[cfg(target_os = "macos")]
        let (wx, wy, ww, wh) = (raw_x as f64, raw_y as f64, raw_w as f64, raw_h as f64);

        #[cfg(not(target_os = "macos"))]
        let (wx, wy, ww, wh) = (
            raw_x as f64 / scale,
            raw_y as f64 / scale,
            raw_w as f64 / scale,
            raw_h as f64 / scale,
        );

        #[cfg(target_os = "macos")]
        let _ = scale;

        // Clip window bounds against the captured monitor in monitor-local logical coordinates.
        let left = (wx - mon_x).max(0.0);
        let top = (wy - mon_y).max(0.0);
        let right = (wx + ww - mon_x).min(mon_w);
        let bottom = (wy + wh - mon_y).min(mon_h);

        let clipped_w = right - left;
        let clipped_h = bottom - top;

        if clipped_w < 48.0 || clipped_h < 48.0 {
            continue;
        }

        let title = win.title().unwrap_or_default();
        // Skip desktop wallpaper/root shells that cover the entire monitor without a window title.
        if title.trim().is_empty() && clipped_w >= mon_w * 0.98 && clipped_h >= mon_h * 0.98 {
            continue;
        }

        rects.push(WindowRect {
            x: left.round(),
            y: top.round(),
            width: clipped_w.round(),
            height: clipped_h.round(),
            title: if title.trim().is_empty() {
                app_name.clone()
            } else {
                title
            },
            app_name,
        });

        if rects.len() >= 40 {
            break;
        }
    }

    rects
}

fn select_matching_xcap_monitor<'a>(
    xcap_monitors: &'a [XcapMonitor],
    tauri_monitor: Option<&tauri::Monitor>,
    cursor_pos: Option<PhysicalPosition<f64>>,
) -> Result<&'a XcapMonitor, String> {
    // 1. Try matching by cursor coordinates (handles macOS logical coords and Windows physical coords).
    if let Some(cursor) = cursor_pos {
        let scale = tauri_monitor.map(|m| m.scale_factor()).unwrap_or(1.0);
        let logical_cx = (cursor.x / scale).round() as i32;
        let logical_cy = (cursor.y / scale).round() as i32;
        let physical_cx = cursor.x.round() as i32;
        let physical_cy = cursor.y.round() as i32;

        // Check physical coordinates first (Windows), then logical coordinates (macOS).
        for &(cx, cy) in &[(physical_cx, physical_cy), (logical_cx, logical_cy)] {
            if let Some(found) = xcap_monitors.iter().find(|m| {
                let (Ok(mx), Ok(my), Ok(mw), Ok(mh)) = (m.x(), m.y(), m.width(), m.height()) else {
                    return false;
                };
                cx >= mx && cx < mx + mw as i32 && cy >= my && cy < my + mh as i32
            }) {
                return Ok(found);
            }
        }
    }

    // 2. Try matching against Tauri monitor bounds.
    if let Some(tm) = tauri_monitor {
        let tpos = tm.position();
        let scale = tm.scale_factor();
        let lx = (tpos.x as f64 / scale).round() as i32;
        let ly = (tpos.y as f64 / scale).round() as i32;

        if let Some(found) = xcap_monitors.iter().find(|m| {
            let (Ok(mx), Ok(my)) = (m.x(), m.y()) else {
                return false;
            };
            (mx == tpos.x && my == tpos.y) || (mx == lx && my == ly)
        }) {
            return Ok(found);
        }
    }

    // 3. Fallback to primary monitor, then first monitor.
    if let Some(primary) = xcap_monitors
        .iter()
        .find(|m| m.is_primary().unwrap_or(false))
    {
        return Ok(primary);
    }

    xcap_monitors
        .first()
        .ok_or_else(|| "No monitor available.".to_string())
}

/// Crops the full-resolution `RgbaImage` accurately across Retina / fractional DPI displays.
pub fn crop_rgba_high_dpi(
    source: &RgbaImage,
    metadata: &CaptureMetadata,
    selection: &CropSelection,
) -> Result<(RgbaImage, EditorImageMetadata), String> {
    let img_w = source.width();
    let img_h = source.height();

    if img_w == 0 || img_h == 0 {
        return Err("Captured image is empty.".to_string());
    }

    // Map CSS viewport coordinates directly to physical image coordinates.
    // Using the exact viewport-to-image ratio prevents 1px drift on fractional DPI (e.g. 125%/150%)
    // or macOS scaled Retina resolutions while staying fully consistent with devicePixelRatio.
    let dpr = if selection.device_pixel_ratio > 0.0 {
        selection.device_pixel_ratio
    } else {
        metadata.scale_factor.max(1.0)
    };

    let scale_x = if selection.viewport_width > 0.0 {
        img_w as f64 / selection.viewport_width
    } else {
        dpr
    };
    let scale_y = if selection.viewport_height > 0.0 {
        img_h as f64 / selection.viewport_height
    } else {
        dpr
    };

    let raw_x = (selection.x * scale_x).round().max(0.0) as u32;
    let raw_y = (selection.y * scale_y).round().max(0.0) as u32;
    let raw_w = (selection.width * scale_x).round().max(1.0) as u32;
    let raw_h = (selection.height * scale_y).round().max(1.0) as u32;

    let crop_x = raw_x.min(img_w.saturating_sub(1));
    let crop_y = raw_y.min(img_h.saturating_sub(1));
    let crop_w = raw_w.min(img_w - crop_x).max(1);
    let crop_h = raw_h.min(img_h - crop_y).max(1);

    let cropped = imageops::crop_imm(source, crop_x, crop_y, crop_w, crop_h).to_image();

    let editor_meta = EditorImageMetadata {
        capture_id: metadata.capture_id,
        physical_width: cropped.width(),
        physical_height: cropped.height(),
        logical_width: cropped.width() as f64 / dpr,
        logical_height: cropped.height() as f64 / dpr,
        scale_factor: dpr,
        filename: None,
        file_path: None,
    };

    Ok((cropped, editor_meta))
}

/// Computes clamped physical pixel bounds `(x, y, width, height)` for a selection rectangle.
pub fn selection_to_physical_bounds(
    physical_w: u32,
    physical_h: u32,
    fallback_scale: f64,
    selection: &CropSelection,
) -> Result<(u32, u32, u32, u32, f64), String> {
    if physical_w == 0 || physical_h == 0 {
        return Err("Captured image is empty.".to_string());
    }

    let dpr = if selection.device_pixel_ratio > 0.0 {
        selection.device_pixel_ratio
    } else {
        fallback_scale.max(1.0)
    };

    let scale_x = if selection.viewport_width > 0.0 {
        physical_w as f64 / selection.viewport_width
    } else {
        dpr
    };
    let scale_y = if selection.viewport_height > 0.0 {
        physical_h as f64 / selection.viewport_height
    } else {
        dpr
    };

    let raw_x = (selection.x * scale_x).round().max(0.0) as u32;
    let raw_y = (selection.y * scale_y).round().max(0.0) as u32;
    let raw_w = (selection.width * scale_x).round().max(1.0) as u32;
    let raw_h = (selection.height * scale_y).round().max(1.0) as u32;

    let crop_x = raw_x.min(physical_w.saturating_sub(1));
    let crop_y = raw_y.min(physical_h.saturating_sub(1));
    let crop_w = raw_w.min(physical_w - crop_x).max(1);
    let crop_h = raw_h.min(physical_h - crop_y).max(1);

    Ok((crop_x, crop_y, crop_w, crop_h, dpr))
}

/// Captures a specific display by `display_id` (falling back to primary monitor) and returns
/// only the cropped physical rectangle `(x, y, width, height)`.
pub fn capture_region_on_display(
    app: &AppHandle,
    display_id: Option<u32>,
    crop_x: u32,
    crop_y: u32,
    crop_w: u32,
    crop_h: u32,
) -> Result<RgbaImage, String> {
    #[cfg(target_os = "macos")]
    crate::macos_capture::ensure_screen_recording_permission()?;

    let xcap_monitors = XcapMonitor::all()
        .map_err(|e| format!("Failed to enumerate displays ({e})."))?;
    let selected = display_id
        .and_then(|id| {
            xcap_monitors
                .iter()
                .find(|m| m.id().ok() == Some(id))
        })
        .or_else(|| {
            xcap_monitors
                .iter()
                .find(|m| m.is_primary().unwrap_or(false))
        })
        .or_else(|| xcap_monitors.first())
        .ok_or_else(|| "No monitor available.".to_string())?;

    #[cfg(target_os = "macos")]
    let full = {
        let scale_factor = selected
            .scale_factor()
            .ok()
            .map(|s| s as f64)
            .filter(|s| *s > 0.0)
            .unwrap_or(1.0);
        let id = selected.id().unwrap_or(0);
        let tauri_monitors = app.available_monitors().unwrap_or_default();
        let expected = tauri_monitors
            .iter()
            .find(|m| {
                let sz = m.size();
                let sc = m.scale_factor().max(1.0);
                let lw = (sz.width as f64 / sc).round() as u32;
                let lh = (sz.height as f64 / sc).round() as u32;
                selected.width().ok() == Some(lw) && selected.height().ok() == Some(lh)
            })
            .map(|m| (m.size().width as usize, m.size().height as usize))
            .unwrap_or_else(|| {
                (
                    ((selected.width().unwrap_or(0) as f64) * scale_factor).round() as usize,
                    ((selected.height().unwrap_or(0) as f64) * scale_factor).round() as usize,
                )
            });

        match crate::macos_capture::capture_display_sck(id, expected.0, expected.1)? {
            Some(img) => img,
            None => selected
                .capture_image()
                .map_err(|e| format!("Failed to capture display ({e})."))?,
        }
    };

    #[cfg(not(target_os = "macos"))]
    let full = {
        let _ = app;
        selected
            .capture_image()
            .map_err(|e| format!("Failed to capture display ({e})."))?
    };

    let cx = crop_x.min(full.width().saturating_sub(1));
    let cy = crop_y.min(full.height().saturating_sub(1));
    let cw = crop_w.min(full.width() - cx).max(1);
    let ch = crop_h.min(full.height() - cy).max(1);

    Ok(imageops::crop_imm(&full, cx, cy, cw, ch).to_image())
}

/// Downscales a Retina/HiDPI `RgbaImage` to 1x logical resolution using Lanczos3 resampling.
pub fn downscale_rgba_for_1x(rgba: &RgbaImage, scale_factor: f64) -> RgbaImage {
    if scale_factor <= 1.05 {
        return rgba.clone();
    }
    let target_w = (rgba.width() as f64 / scale_factor).round().max(1.0) as u32;
    let target_h = (rgba.height() as f64 / scale_factor).round().max(1.0) as u32;
    imageops::resize(rgba, target_w, target_h, imageops::FilterType::Lanczos3)
}

/// Copies an `RgbaImage` directly into the native OS clipboard via `arboard`.
pub fn copy_rgba_to_clipboard(rgba: &RgbaImage) -> Result<(), String> {
    let image_data = ImageData {
        width: rgba.width() as usize,
        height: rgba.height() as usize,
        bytes: Cow::Borrowed(rgba.as_raw()),
    };

    let mut clipboard =
        Clipboard::new().map_err(|e| format!("Failed to access system clipboard: {e}"))?;
    clipboard
        .set_image(image_data)
        .map_err(|e| format!("Failed to copy image to clipboard: {e}"))?;

    Ok(())
}

/// Copies plain UTF-8 text directly into the native OS clipboard via `arboard`.
pub fn copy_text_to_clipboard(text: &str) -> Result<(), String> {
    let mut clipboard =
        Clipboard::new().map_err(|e| format!("Failed to access system clipboard: {e}"))?;
    clipboard
        .set_text(text.to_string())
        .map_err(|e| format!("Failed to copy text to clipboard: {e}"))?;
    Ok(())
}

/// Decodes a base64 PNG payload (`raw` or `data:image/png;base64,...`) into PNG bytes.
pub fn decode_png_base64(png_base64: &str) -> Result<Vec<u8>, String> {
    let encoded = png_base64
        .split_once(',')
        .map(|(_, data)| data)
        .unwrap_or(png_base64)
        .trim();

    BASE64
        .decode(encoded)
        .map_err(|e| format!("Invalid base64 image payload: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn crop_retina_2x_maps_exact_physical_pixels() {
        let mut src = RgbaImage::from_pixel(2880, 1800, Rgba([10, 20, 30, 255]));
        // Paint a distinct marker pixel at physical (200, 400)
        src.put_pixel(200, 400, Rgba([255, 0, 128, 255]));

        let meta = CaptureMetadata {
            capture_id: 1,
            mode: "area".to_string(),
            monitor_x: 0,
            monitor_y: 0,
            logical_width: 1440.0,
            logical_height: 900.0,
            physical_width: 2880,
            physical_height: 1800,
            scale_factor: 2.0,
            windows: Vec::new(),
        };

        let sel = CropSelection {
            x: 100.0,
            y: 200.0,
            width: 300.0,
            height: 150.0,
            viewport_width: 1440.0,
            viewport_height: 900.0,
            device_pixel_ratio: 2.0,
            force_open_editor: false,
        };

        let (cropped, editor_meta) = crop_rgba_high_dpi(&src, &meta, &sel).expect("crop succeeds");
        assert_eq!(cropped.width(), 600);
        assert_eq!(cropped.height(), 300);
        assert_eq!(editor_meta.physical_width, 600);
        assert_eq!(editor_meta.physical_height, 300);
        assert_eq!(editor_meta.logical_width, 300.0);
        assert_eq!(editor_meta.logical_height, 150.0);
        assert_eq!(*cropped.get_pixel(0, 0), Rgba([255, 0, 128, 255]));
    }

    #[test]
    fn crop_fractional_dpi_and_edge_clamping_never_panics() {
        let src = RgbaImage::from_pixel(3840, 2160, Rgba([0, 0, 0, 255]));
        let meta = CaptureMetadata {
            capture_id: 2,
            mode: "area".to_string(),
            monitor_x: 0,
            monitor_y: 0,
            logical_width: 2560.0,
            logical_height: 1440.0,
            physical_width: 3840,
            physical_height: 2160,
            scale_factor: 1.5,
            windows: Vec::new(),
        };

        let sel = CropSelection {
            x: 2500.0,
            y: 1400.0,
            width: 200.0, // intentionally extends beyond right/bottom edges
            height: 200.0,
            viewport_width: 2560.0,
            viewport_height: 1440.0,
            device_pixel_ratio: 1.5,
            force_open_editor: false,
        };

        let (cropped, _) = crop_rgba_high_dpi(&src, &meta, &sel).expect("clamped crop succeeds");
        assert_eq!(cropped.width(), 90);
        assert_eq!(cropped.height(), 60);
    }
}
