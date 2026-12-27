import { invoke } from "@tauri-apps/api/core";
import type {
  CaptureMetadata,
  CropSelection,
  EditorImageMetadata,
  HistoryItem,
  ScrollProgress,
  SystemStatus,
} from "../types/capture";
import type { AppSettings } from "../types/settings";

function toBlobUrl(
  payload: ArrayBuffer | Uint8Array | number[],
  mimeType: string,
): string {
  const part: BlobPart =
    payload instanceof ArrayBuffer ? payload : new Uint8Array(payload);
  const blob = new Blob([part], { type: mimeType });
  return URL.createObjectURL(blob);
}

export async function captureScreen(): Promise<CaptureMetadata> {
  return invoke<CaptureMetadata>("capture_screen");
}

export async function triggerAreaCapture(): Promise<CaptureMetadata> {
  return invoke<CaptureMetadata>("trigger_area_capture");
}

export async function triggerScrollCapture(): Promise<CaptureMetadata> {
  return invoke<CaptureMetadata>("trigger_scroll_capture");
}

export async function triggerFullscreenCapture(): Promise<EditorImageMetadata> {
  return invoke<EditorImageMetadata>("trigger_fullscreen_capture");
}

export async function getCaptureState(): Promise<CaptureMetadata | null> {
  return invoke<CaptureMetadata | null>("get_capture_state");
}

export async function getCaptureImageBlobUrl(): Promise<string> {
  const bytes = await invoke<ArrayBuffer | number[]>("get_capture_image");
  return toBlobUrl(bytes, "image/png");
}

export async function showOverlay(): Promise<void> {
  return invoke<void>("show_overlay");
}

export async function cancelCapture(): Promise<void> {
  return invoke<void>("cancel_capture");
}

export async function cropImage(
  selection: CropSelection,
): Promise<EditorImageMetadata> {
  return invoke<EditorImageMetadata>("crop_image", { selection });
}

export async function beginScrollingCapture(
  selection: CropSelection,
): Promise<ScrollProgress> {
  return invoke<ScrollProgress>("begin_scrolling_capture", { selection });
}

export async function getScrollProgress(): Promise<ScrollProgress | null> {
  return invoke<ScrollProgress | null>("get_scroll_progress");
}

export async function finishScrollingCapture(): Promise<EditorImageMetadata> {
  return invoke<EditorImageMetadata>("finish_scrolling_capture");
}

export async function cancelScrollingCapture(): Promise<void> {
  return invoke<void>("cancel_scrolling_capture");
}

export async function getEditorState(): Promise<EditorImageMetadata | null> {
  return invoke<EditorImageMetadata | null>("get_editor_state");
}

export async function getEditorImageBlobUrl(): Promise<string> {
  const bytes = await invoke<ArrayBuffer | number[]>("get_editor_image");
  return toBlobUrl(bytes, "image/png");
}

export async function copyToClipboard(
  pngBase64: string,
  scaleFactor?: number,
): Promise<void> {
  return invoke<void>("copy_to_clipboard", { pngBase64, scaleFactor });
}

export async function copyTextToClipboard(text: string): Promise<void> {
  return invoke<void>("copy_text_to_clipboard", { text });
}

export async function extractTextFromImage(pngBase64: string): Promise<string> {
  return invoke<string>("extract_text_from_image", { pngBase64 });
}

export async function createPinWindow(params: {
  pngBase64: string;
  logicalWidth: number;
  logicalHeight: number;
  scaleFactor?: number;
}): Promise<string> {
  return invoke<string>("create_pin_window", params);
}

export async function getPinImageBlobUrl(pinId: string): Promise<string> {
  const bytes = await invoke<ArrayBuffer | number[]>("get_pin_image", {
    pinId,
  });
  return toBlobUrl(bytes, "image/png");
}

export async function copyPinImage(pinId: string): Promise<void> {
  return invoke<void>("copy_pin_image", { pinId });
}

export async function closePinWindow(pinId: string): Promise<void> {
  return invoke<void>("close_pin_window", { pinId });
}

export async function overwriteHistoryItem(
  filename: string,
  pngBase64: string,
): Promise<void> {
  return invoke<void>("overwrite_history_item", { filename, pngBase64 });
}

export async function closeEditor(): Promise<void> {
  return invoke<void>("close_editor");
}

export async function getSettings(): Promise<AppSettings> {
  return invoke<AppSettings>("get_settings");
}

export async function updateSettings(
  settings: AppSettings,
): Promise<AppSettings> {
  return invoke<AppSettings>("update_settings", { settings });
}

export async function listHistory(limit = 60): Promise<HistoryItem[]> {
  return invoke<HistoryItem[]>("list_history", { limit });
}

export async function getHistoryThumbnailBlobUrl(
  filename: string,
): Promise<string> {
  const bytes = await invoke<ArrayBuffer | number[]>("get_history_thumbnail", {
    filename,
  });
  return toBlobUrl(bytes, "image/jpeg");
}

export async function loadHistoryItem(
  filename: string,
): Promise<EditorImageMetadata> {
  return invoke<EditorImageMetadata>("load_history_item", { filename });
}

export async function deleteHistoryItem(filename: string): Promise<void> {
  return invoke<void>("delete_history_item", { filename });
}

export async function copyHistoryItem(filename: string): Promise<void> {
  return invoke<void>("copy_history_item", { filename });
}

export async function openSaveFolder(): Promise<void> {
  return invoke<void>("open_save_folder");
}

export async function revealHistoryItem(filename: string): Promise<void> {
  return invoke<void>("reveal_history_item", { filename });
}

export async function getAppVersion(): Promise<string> {
  return invoke<string>("get_app_version");
}

export async function getSystemStatus(): Promise<SystemStatus> {
  return invoke<SystemStatus>("get_system_status");
}

export async function openScreenRecordingSettings(): Promise<void> {
  return invoke<void>("open_screen_recording_settings_cmd");
}

export async function getDiagnosticsInfo(): Promise<string> {
  return invoke<string>("get_diagnostics_info");
}

export async function openExternalUrl(url: string): Promise<void> {
  return invoke<void>("open_external_url", { url });
}

export async function promptUpdateDialog(params: {
  currentVersion: string;
  latestVersion: string;
  downloadUrl: string;
  isUpToDate: boolean;
}): Promise<void> {
  return invoke<void>("prompt_update_dialog", params);
}
