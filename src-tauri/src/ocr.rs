//! Native, offline, zero-bloat on-device OCR.
//! - macOS: Apple Vision (`VNRecognizeTextRequest`) via `objc2` (100% offline, ~0 KB overhead).
//! - Windows: Built-in WinRT `Windows.Media.Ocr.OcrEngine` via silent PowerShell bridge.

/// Extracts text lines from an encoded PNG image buffer.
pub fn recognize_text_png(png_bytes: &[u8]) -> Result<String, String> {
    if png_bytes.is_empty() {
        return Err("Empty image payload for OCR.".to_string());
    }

    #[cfg(target_os = "macos")]
    {
        recognize_text_macos(png_bytes)
    }

    #[cfg(target_os = "windows")]
    {
        recognize_text_windows(png_bytes)
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = png_bytes;
        Err("On-device OCR is currently supported on macOS and Windows.".to_string())
    }
}

#[cfg(target_os = "macos")]
fn recognize_text_macos(png_bytes: &[u8]) -> Result<String, String> {
    use objc2::rc::{autoreleasepool, Retained};
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::{msg_send, sel};
    use objc2_foundation::{NSArray, NSData, NSDictionary, NSError, NSString};

    #[link(name = "Vision", kind = "framework")]
    extern "C" {}

    autoreleasepool(|_| {
        let req_cls = AnyClass::get(c"VNRecognizeTextRequest")
            .ok_or_else(|| "Apple Vision framework is unavailable on this macOS version.".to_string())?;
        let handler_cls = AnyClass::get(c"VNImageRequestHandler")
            .ok_or_else(|| "VNImageRequestHandler class is unavailable.".to_string())?;

        let data = NSData::with_bytes(png_bytes);
        let options: Retained<NSDictionary<NSString, AnyObject>> = NSDictionary::new();

        let request: Retained<AnyObject> = unsafe {
            let alloc: *mut AnyObject = msg_send![req_cls, alloc];
            let init_ptr: *mut AnyObject = msg_send![alloc, init];
            Retained::from_raw(init_ptr)
                .ok_or_else(|| "Failed to initialize VNRecognizeTextRequest.".to_string())?
        };

        // VNRequestTextRecognitionLevelAccurate = 0
        unsafe {
            let _: () = msg_send![&request, setRecognitionLevel: 0isize];
            let _: () = msg_send![&request, setUsesLanguageCorrection: true];

            // Available on macOS 13+; guard cleanly so macOS 12 never throws.
            let supports_auto_lang: bool =
                msg_send![&request, respondsToSelector: sel!(setAutomaticallyDetectsLanguage:)];
            if supports_auto_lang {
                let _: () = msg_send![&request, setAutomaticallyDetectsLanguage: true];
            }
        }

        let handler: Retained<AnyObject> = unsafe {
            let alloc: *mut AnyObject = msg_send![handler_cls, alloc];
            let init_ptr: *mut AnyObject =
                msg_send![alloc, initWithData: &*data, options: &*options];
            Retained::from_raw(init_ptr)
                .ok_or_else(|| "Failed to initialize VNImageRequestHandler.".to_string())?
        };

        let requests = NSArray::from_retained_slice(&[request.clone()]);
        let mut err_ptr: *mut NSError = std::ptr::null_mut();

        let ok: bool = unsafe {
            msg_send![&handler, performRequests: &*requests, error: &mut err_ptr]
        };

        if !ok {
            if !err_ptr.is_null() {
                let err = unsafe { &*err_ptr };
                return Err(format!("Vision OCR failed: {}", err.localizedDescription()));
            }
            return Err("Vision OCR failed with an unknown error.".to_string());
        }

        let results: Option<Retained<NSArray<AnyObject>>> =
            unsafe { msg_send![&request, results] };
        let Some(observations) = results else {
            return Ok(String::new());
        };

        let mut lines = Vec::with_capacity(observations.len());
        for i in 0..observations.len() {
            let obs = observations.objectAtIndex(i);
            let candidates: Option<Retained<NSArray<AnyObject>>> =
                unsafe { msg_send![&*obs, topCandidates: 1usize] };
            if let Some(cands) = candidates {
                if !cands.is_empty() {
                    let best = cands.objectAtIndex(0);
                    let text: Option<Retained<NSString>> = unsafe { msg_send![&*best, string] };
                    if let Some(ns_str) = text {
                        let line = ns_str.to_string();
                        if !line.trim().is_empty() {
                            lines.push(line);
                        }
                    }
                }
            }
        }

        Ok(lines.join("\n"))
    })
}

#[cfg(target_os = "windows")]
fn recognize_text_windows(png_bytes: &[u8]) -> Result<String, String> {
    use std::os::windows::process::CommandExt;
    use std::time::{SystemTime, UNIX_EPOCH};

    const CREATE_NO_WINDOW: u32 = 0x08000000;

    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let temp_path = std::env::temp_dir().join(format!(
        "klippr-ocr-{}-{stamp}.png",
        std::process::id()
    ));

    std::fs::write(&temp_path, png_bytes)
        .map_err(|e| format!("Failed to write temporary OCR image: {e}"))?;

    let ps_script = r#"
$ErrorActionPreference = 'Stop'
$ImgPath = $env:KLIPPR_OCR_IMAGE_PATH
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($WinRtTask, $ResultType) {
  $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
  $netTask = $asTask.Invoke($null, @($WinRtTask))
  $netTask.Wait(-1) | Out-Null
  $netTask.Result
}
[Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
[Windows.Graphics.Imaging.BitmapDecoder,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
$file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImgPath)) ([Windows.Storage.StorageFile])
$stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if ($null -eq $engine) { throw 'Windows OCR engine unavailable for current profile languages.' }
$result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
($result.Lines | ForEach-Object { $_.Text }) -join "`n"
"#;

    let output = std::process::Command::new("powershell.exe")
        .creation_flags(CREATE_NO_WINDOW)
        .env("KLIPPR_OCR_IMAGE_PATH", &temp_path)
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            ps_script,
        ])
        .output();

    let _ = std::fs::remove_file(&temp_path);

    let output = output.map_err(|e| format!("Failed to invoke Windows OCR: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "Windows OCR failed.".to_string()
        } else {
            format!("Windows OCR failed: {stderr}")
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
}

#[cfg(all(test, target_os = "macos"))]
mod tests {
    use super::*;
    use crate::capture::encode_fast_png;
    use image::{Rgba, RgbaImage};

    #[test]
    fn macos_vision_ocr_runs_cleanly_on_blank_image() {
        let blank = RgbaImage::from_pixel(120, 40, Rgba([255, 255, 255, 255]));
        let png = encode_fast_png(&blank).expect("encode png");
        let text = recognize_text_png(&png).expect("vision ocr succeeds");
        assert!(text.is_empty());
    }
}
