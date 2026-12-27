use std::ffi::c_void;
use std::ptr::NonNull;
use std::sync::mpsc::sync_channel;
use std::time::Duration;

use block2::RcBlock;
use image::RgbaImage;
use objc2::rc::Retained;
use objc2::runtime::AnyClass;
use objc2::AnyThread;
use objc2_core_foundation::{CFRetained, CGPoint, CGRect, CGSize};
use objc2_core_graphics::{
    CGBitmapContextCreate, CGColorSpace, CGContext, CGDirectDisplayID, CGImage, CGImageAlphaInfo,
    CGImageByteOrderInfo, CGPreflightScreenCaptureAccess, CGRequestScreenCaptureAccess,
};
use objc2_foundation::{NSArray, NSError};
use objc2_screen_capture_kit::{
    SCContentFilter, SCScreenshotManager, SCShareableContent, SCStreamConfiguration, SCWindow,
};

const CAPTURE_TIMEOUT: Duration = Duration::from_secs(5);

pub const SCREEN_RECORDING_DENIED_PREFIX: &str = "MACOS_SCREEN_RECORDING_DENIED:";

/// Non-prompting check for macOS Screen Recording TCC permission (safe for onboarding UI).
pub fn has_screen_recording_permission() -> bool {
    CGPreflightScreenCaptureAccess()
}

/// Triggers the native macOS Screen Recording permission registration prompt.
pub fn request_screen_recording_permission() -> bool {
    CGRequestScreenCaptureAccess()
}

/// Checks macOS Screen Recording TCC authorization before capturing.
/// When denied, calls `CGRequestScreenCaptureAccess()` so macOS registers the app in
/// System Settings → Privacy & Security → Screen & System Audio Recording, and returns
/// an actionable error instead of letting macOS silently produce a blank/gray image.
pub fn ensure_screen_recording_permission() -> Result<(), String> {
    if CGPreflightScreenCaptureAccess() {
        return Ok(());
    }

    let _ = CGRequestScreenCaptureAccess();
    Err(format!(
        "{SCREEN_RECORDING_DENIED_PREFIX}Screen Recording permission is required on macOS.\n\n\
         Enable Klippr under Privacy & Security → Screen & System Audio Recording, then quit \
         and reopen the app.\n\n\
         Just updated Klippr? Select Klippr in the list, click − (minus) to remove the stale \
         entry, click + to re-add Klippr.app, then restart."
    ))
}

/// Opens macOS System Settings directly to the Screen & System Audio Recording pane.
pub fn open_screen_recording_settings() {
    let _ = std::process::Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture")
        .spawn();
}

/// Captures the target display using Apple's modern ScreenCaptureKit `SCScreenshotManager`
/// (macOS 14+, required on macOS 15+ where `CGWindowListCreateImage` is obsoleted).
/// Returns `Ok(None)` on macOS 12–13 so the caller can fall back to `xcap`.
pub fn capture_display_sck(
    display_id: u32,
    pixel_width: usize,
    pixel_height: usize,
) -> Result<Option<RgbaImage>, String> {
    // SCScreenshotManager was introduced in macOS 14.0.
    if AnyClass::get(c"SCScreenshotManager").is_none() {
        return Ok(None);
    }

    let content = fetch_shareable_content()?;
    let displays = unsafe { content.displays() };
    if displays.is_empty() {
        return Err("ScreenCaptureKit returned no displays.".to_string());
    }

    let target_display = displays
        .iter()
        .find(|d| unsafe { d.displayID() } == display_id as CGDirectDisplayID)
        .or_else(|| displays.iter().next())
        .ok_or_else(|| "No matching display found in ScreenCaptureKit.".to_string())?;

    let empty_windows: Retained<NSArray<SCWindow>> = NSArray::new();
    let filter = unsafe {
        SCContentFilter::initWithDisplay_excludingWindows(
            SCContentFilter::alloc(),
            &target_display,
            &empty_windows,
        )
    };

    let config = unsafe { SCStreamConfiguration::new() };
    unsafe {
        if pixel_width > 0 && pixel_height > 0 {
            config.setWidth(pixel_width);
            config.setHeight(pixel_height);
        }
        config.setShowsCursor(false);
    }

    let cg_image = capture_cg_image(&filter, &config)?;
    let rgba = cg_image_to_rgba(&cg_image)?;
    Ok(Some(rgba))
}

fn fetch_shareable_content() -> Result<Retained<SCShareableContent>, String> {
    let (tx, rx) = sync_channel::<Result<Retained<SCShareableContent>, String>>(1);

    let handler = RcBlock::new(
        move |content: *mut SCShareableContent, error: *mut NSError| {
            let res = if !error.is_null() {
                let err = unsafe { &*error };
                Err(format!(
                    "ScreenCaptureKit failed to enumerate displays: {}",
                    err.localizedDescription()
                ))
            } else if content.is_null() {
                Err("ScreenCaptureKit returned empty shareable content.".to_string())
            } else {
                unsafe { Retained::retain(content) }
                    .ok_or_else(|| "Failed to retain SCShareableContent.".to_string())
            };
            let _ = tx.send(res);
        },
    );

    unsafe {
        SCShareableContent::getShareableContentWithCompletionHandler(&handler);
    }

    rx.recv_timeout(CAPTURE_TIMEOUT)
        .map_err(|_| "Timed out waiting for ScreenCaptureKit displays.".to_string())?
}

fn capture_cg_image(
    filter: &SCContentFilter,
    config: &SCStreamConfiguration,
) -> Result<CFRetained<CGImage>, String> {
    let (tx, rx) = sync_channel::<Result<CFRetained<CGImage>, String>>(1);

    let handler = RcBlock::new(move |image: *mut CGImage, error: *mut NSError| {
        let res = if !error.is_null() {
            let err = unsafe { &*error };
            Err(format!(
                "ScreenCaptureKit screenshot failed: {}",
                err.localizedDescription()
            ))
        } else if let Some(ptr) = NonNull::new(image) {
            // Retain the CGImage before the completion handler returns.
            Ok(unsafe { CFRetained::retain(ptr) })
        } else {
            Err("ScreenCaptureKit returned a null screenshot image.".to_string())
        };
        let _ = tx.send(res);
    });

    unsafe {
        SCScreenshotManager::captureImageWithFilter_configuration_completionHandler(
            filter,
            config,
            Some(&handler),
        );
    }

    rx.recv_timeout(CAPTURE_TIMEOUT)
        .map_err(|_| "Timed out waiting for ScreenCaptureKit screenshot.".to_string())?
}

/// Renders any `CGImage` (SDR BGRA, HDR RGhA, Display P3, etc.) into a clean 8-bit RGBA buffer.
fn cg_image_to_rgba(cg_image: &CGImage) -> Result<RgbaImage, String> {
    let width = CGImage::width(Some(cg_image));
    let height = CGImage::height(Some(cg_image));
    if width == 0 || height == 0 {
        return Err("Captured CGImage has zero dimensions.".to_string());
    }

    let bytes_per_row = width * 4;
    let mut buffer = vec![0u8; bytes_per_row * height];

    let color_space = CGColorSpace::new_device_rgb()
        .ok_or_else(|| "Failed to create RGB color space.".to_string())?;

    let bitmap_info = CGImageAlphaInfo::PremultipliedLast.0 | CGImageByteOrderInfo::Order32Big.0;

    let context = unsafe {
        CGBitmapContextCreate(
            buffer.as_mut_ptr().cast::<c_void>(),
            width,
            height,
            8,
            bytes_per_row,
            Some(&color_space),
            bitmap_info,
        )
    }
    .ok_or_else(|| "Failed to create CoreGraphics bitmap context.".to_string())?;

    let rect = CGRect::new(
        CGPoint::new(0.0, 0.0),
        CGSize::new(width as f64, height as f64),
    );
    CGContext::draw_image(Some(&context), rect, Some(cg_image));

    // Un-premultiply RGB channels when alpha is between 1..254 (desktop frames are opaque 255).
    for px in buffer.chunks_exact_mut(4) {
        let a = px[3];
        if a > 0 && a < 255 {
            let a_u16 = a as u16;
            px[0] = ((px[0] as u16 * 255) / a_u16).min(255) as u8;
            px[1] = ((px[1] as u16 * 255) / a_u16).min(255) as u8;
            px[2] = ((px[2] as u16 * 255) / a_u16).min(255) as u8;
        }
    }

    RgbaImage::from_raw(width as u32, height as u32, buffer)
        .ok_or_else(|| "Failed to construct RgbaImage from CGImage buffer.".to_string())
}
