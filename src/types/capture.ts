export const EVENT_OVERLAY_CAPTURE_READY = "overlay:capture-ready";
export const EVENT_OVERLAY_CLEAR = "overlay:clear";
export const EVENT_EDITOR_IMAGE_READY = "editor:image-ready";
export const EVENT_EDITOR_OPEN_SETTINGS = "editor:open-settings";
export const EVENT_EDITOR_CHECK_UPDATES = "editor:check-updates";
export const EVENT_HISTORY_UPDATED = "history:updated";
export const EVENT_SETTINGS_UPDATED = "settings:updated";
export const EVENT_SCROLL_PROGRESS = "scroll:progress";

export type CaptureMode = "area" | "scroll";

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  appName: string;
}

export interface CaptureMetadata {
  captureId: number;
  mode: CaptureMode;
  monitorX: number;
  monitorY: number;
  logicalWidth: number;
  logicalHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  scaleFactor: number;
  windows?: WindowRect[];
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

export interface ScrollProgress {
  sessionId: number;
  physicalWidth: number;
  physicalHeight: number;
  logicalWidth: number;
  logicalHeight: number;
  frames: number;
  warning: string | null;
  maxReached: boolean;
}

export interface HistoryItem {
  filename: string;
  path: string;
  createdMs: number;
  sizeBytes: number;
}

export interface SystemStatus {
  platform: string;
  arch: string;
  appVersion: string;
  screenRecordingGranted: boolean;
  displayCount: number;
  displaysSummary: string[];
}
