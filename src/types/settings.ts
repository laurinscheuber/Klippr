import type { ToolType } from "./annotations";

export type ThemeMode = "light" | "dark" | "system";

export const DEFAULT_AREA_SHORTCUT = "CommandOrControl+Shift+2";
export const DEFAULT_SCROLL_SHORTCUT = "CommandOrControl+Alt+2";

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
  areaShortcut: string;
  scrollShortcut: string;
  hasCompletedOnboarding: boolean;
  historyRetentionCount: number;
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
  areaShortcut: DEFAULT_AREA_SHORTCUT,
  scrollShortcut: DEFAULT_SCROLL_SHORTCUT,
  hasCompletedOnboarding: true,
  historyRetentionCount: 100,
};

export function isValidThemeMode(value: string): value is ThemeMode {
  return value === "light" || value === "dark" || value === "system";
}

export function isValidToolType(value: string): value is ToolType {
  return (
    value === "select" ||
    value === "arrow" ||
    value === "rect" ||
    value === "ellipse" ||
    value === "pen" ||
    value === "highlighter" ||
    value === "step" ||
    value === "text" ||
    value === "blur"
  );
}

/** Formats an accelerator string (e.g. "CommandOrControl+Shift+2") for the current OS UI. */
export function formatShortcutForDisplay(
  accelerator: string,
  isMac: boolean,
): string {
  if (!accelerator) return "";
  const parts = accelerator.split("+").map((p) => p.trim()).filter(Boolean);
  if (isMac) {
    return parts
      .map((part) => {
        switch (part.toLowerCase()) {
          case "commandorcontrol":
          case "cmdorctrl":
          case "super":
          case "meta":
          case "command":
          case "cmd":
            return "⌘";
          case "shift":
            return "⇧";
          case "alt":
          case "option":
            return "⌥";
          case "control":
          case "ctrl":
            return "⌃";
          default:
            return part.toUpperCase();
        }
      })
      .join("");
  }

  return parts
    .map((part) => {
      switch (part.toLowerCase()) {
        case "commandorcontrol":
        case "cmdorctrl":
          return "Ctrl";
        case "alt":
        case "option":
          return "Alt";
        case "shift":
          return "Shift";
        default:
          return part.toUpperCase();
      }
    })
    .join("+");
}
