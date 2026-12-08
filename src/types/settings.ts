import type { ToolType } from "./annotations";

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
};

export function isValidToolType(value: string): value is ToolType {
  return (
    value === "select" ||
    value === "arrow" ||
    value === "rect" ||
    value === "text" ||
    value === "blur"
  );
}
