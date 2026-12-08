export const EVENT_OVERLAY_CAPTURE_READY = "overlay:capture-ready";
export const EVENT_OVERLAY_CLEAR = "overlay:clear";
export const EVENT_EDITOR_IMAGE_READY = "editor:image-ready";
export const EVENT_EDITOR_OPEN_SETTINGS = "editor:open-settings";
export const EVENT_HISTORY_UPDATED = "history:updated";
export const EVENT_SETTINGS_UPDATED = "settings:updated";

export interface CaptureMetadata {
  captureId: number;
  monitorX: number;
  monitorY: number;
  logicalWidth: number;
  logicalHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  scaleFactor: number;
}

export interface EditorImageMetadata {
  captureId: number;
  physicalWidth: number;
  physicalHeight: number;
  logicalWidth: number;
  logicalHeight: number;
  scaleFactor: number;
  filename: string | null;
  filePath: string | null;
}

export interface CropSelection {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  forceOpenEditor: boolean;
}

export interface HistoryItem {
  filename: string;
  path: string;
  createdMs: number;
  sizeBytes: number;
}
