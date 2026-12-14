import type { ToolType } from "./annotations";

export type ThemeMode = "light" | "dark" | "system";

export interface AppSettings {
  autoSave: boolean;
  saveFolder: string;
  closeOnCopy: boolean;
  instantCopySkipEditor: boolean;
  showSidebar: boolean;
  rememberLastTool: boolean;
  lastTool: ToolType;
  lastColor: string;
  lastStrokeWidth: number;
  lastTextSize: number;
  lastRectHighlight: boolean;
  theme: ThemeMode;
  copyAt1x: boolean;
  launchAtLogin: boolean;
  checkUpdatesOnLaunch: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  autoSave: true,
  saveFolder: "",
  closeOnCopy: true,
  instantCopySkipEditor: false,
  showSidebar: true,
  rememberLastTool: true,
  lastTool: "arrow",
  lastColor: "#ef4444",
  lastStrokeWidth: 4,
  lastTextSize: 20,
  lastRectHighlight: false,
  theme: "dark",
  copyAt1x: false,
  launchAtLogin: false,
  checkUpdatesOnLaunch: true,
};

export function isValidThemeMode(value: string): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export function isValidToolType(value: string): value is ToolType {
  return (
    value === "select" ||
    value === "arrow" ||
    value === "rect" ||
    value === "text" ||
    value === "blur"
  );
}
