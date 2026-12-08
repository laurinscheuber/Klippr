import { invoke } from "@tauri-apps/api/core";
import type {
  CaptureMetadata,
  CropSelection,
  EditorImageMetadata,
  HistoryItem,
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

export async function getEditorState(): Promise<EditorImageMetadata | null> {
  return invoke<EditorImageMetadata | null>("get_editor_state");
}

export async function getEditorImageBlobUrl(): Promise<string> {
  const bytes = await invoke<ArrayBuffer | number[]>("get_editor_image");
  return toBlobUrl(bytes, "image/png");
}

export async function copyToClipboard(pngBase64: string): Promise<void> {
  return invoke<void>("copy_to_clipboard", { pngBase64 });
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

export async function listHistory(limit = 40): Promise<HistoryItem[]> {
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
