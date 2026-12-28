import React, { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  ClipboardCopy,
  FolderOpen,
  FolderSearch,
  Keyboard,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { KlipprLogoMark } from "../components/KlipprIcons";
import type { UpdateCheckResult } from "../lib/updater";
import {
  DEFAULT_AREA_SHORTCUT,
  DEFAULT_SCROLL_SHORTCUT,
  formatShortcutForDisplay,
  type AppSettings,
  type ThemeMode,
} from "../types/settings";

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  appVersion: string;
  updateResult: UpdateCheckResult | null;
  isCheckingUpdates: boolean;
  isInstallingUpdate: boolean;
  onCheckUpdates: () => void;
  onInstallUpdate: () => void;
  onDownloadUpdate: (url: string) => void;
  onUpdate: (patch: Partial<AppSettings>) => Promise<string | null>;
  onOpenFolder: () => void;
  onCopyDiagnostics: () => void;
  onShowOnboarding: () => void;
  onClose: () => void;
}

const RETENTION_OPTIONS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "50", value: 50 },
  { label: "100", value: 100 },
  { label: "250", value: 250 },
  { label: "Unlimited", value: 0 },
];

interface ToggleRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const THEME_OPTIONS: ReadonlyArray<{
  id: ThemeMode;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onChange,
}) => (
  <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
    <div className="space-y-0.5">
      <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
        {title}
      </div>
      <div className="text-[11px] leading-relaxed text-slate-500 dark:text-zinc-400">
        {description}
      </div>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
        checked
          ? "border-sky-500/50 bg-sky-500 dark:border-sky-400/50"
          : "border-slate-300 bg-slate-200 dark:border-white/12 dark:bg-zinc-800"
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4" : "translate-x-0.5"
        }`}
      />
    </button>
  </label>
);

/** Converts a KeyboardEvent into a cross-platform Tauri accelerator using physical `event.code`
 * so Option+Number on macOS maps cleanly to `Alt+2` instead of dead/symbol characters like `™`. */
function keyboardEventToAccelerator(event: KeyboardEvent): string | null {
  const mods: string[] = [];
  if (event.metaKey || event.ctrlKey) mods.push("CommandOrControl");
  if (event.shiftKey) mods.push("Shift");
  if (event.altKey) mods.push("Alt");

  if (mods.length === 0) return null;

  const code = event.code;
  let mainKey: string | null = null;
  if (/^Digit[0-9]$/.test(code)) {
    mainKey = code.replace("Digit", "");
  } else if (/^Key[A-Z]$/.test(code)) {
    mainKey = code.replace("Key", "");
  } else if (/^F([1-9]|1[0-2])$/.test(code)) {
    mainKey = code;
  } else if (code === "Space") {
    mainKey = "Space";
  }

  if (!mainKey) return null;
  return [...mods, mainKey].join("+");
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  appVersion,
  updateResult,
  isCheckingUpdates,
  isInstallingUpdate,
  onCheckUpdates,
  onInstallUpdate,
  onDownloadUpdate,
  onUpdate,
  onOpenFolder,
  onCopyDiagnostics,
  onShowOnboarding,
  onClose,
}) => {
  const [recordingField, setRecordingField] = useState<
    "areaShortcut" | "scrollShortcut" | null
  >(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setRecordingField(null);
      setShortcutError(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!recordingField) return;

    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        setRecordingField(null);
        return;
      }

      const accel = keyboardEventToAccelerator(event);
      if (!accel) return;

      const field = recordingField;
      setRecordingField(null);
      setShortcutError(null);
      void onUpdate({ [field]: accel }).then((err) => {
        if (err) {
          setShortcutError(err);
        }
      });
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onUpdate, recordingField]);

  if (!isOpen) return null;

  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");
  const modKey = isMac ? "Cmd" : "Ctrl";
  const altKey = isMac ? "Option" : "Alt";

  const handleChooseFolder = async () => {
    try {
      const selected = await open({
        title: "Choose Screenshots Folder",
        directory: true,
        multiple: false,
        defaultPath: settings.saveFolder || undefined,
      });
      if (typeof selected === "string" && selected.trim().length > 0) {
        void onUpdate({ saveFolder: selected });
      }
    } catch (err) {
      console.error("[klippr] folder selection failed:", err);
    }
  };

  const handleResetShortcuts = () => {
    setShortcutError(null);
    void onUpdate({
      areaShortcut: DEFAULT_AREA_SHORTCUT,
      scrollShortcut: DEFAULT_SCROLL_SHORTCUT,
    }).then((err) => {
      if (err) setShortcutError(err);
    });
  };

  const shortcutsModified =
    settings.areaShortcut !== DEFAULT_AREA_SHORTCUT ||
    settings.scrollShortcut !== DEFAULT_SCROLL_SHORTCUT;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="klippr-settings-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 backdrop-blur-xs sm:p-4 dark:bg-black/65"
      onClick={onClose}
    >
      <div
        className="animate-pill-pop w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/12 dark:bg-[#131722]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Signature Branded Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-white/10">
          <div className="flex items-center gap-3">
            <KlipprLogoMark className="h-9 w-9 shrink-0 shadow-sm" />
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="klippr-settings-title"
                  className="text-sm font-semibold tracking-tight text-slate-900 dark:text-zinc-100"
                >
                  Klippr Settings
                </h2>
                <span className="rounded-full bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold text-sky-600 tabular-nums dark:bg-sky-400/15 dark:text-sky-300">
                  v{appVersion}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                Theme, global shortcuts, capture workflow &amp; updates
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            className="klippr-press flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[74vh] space-y-4 overflow-y-auto px-4 py-3.5">
          {/* Appearance Section */}
          <div>
            <h3 className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Appearance
            </h3>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-white/8 dark:bg-zinc-900/60">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = settings.theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void onUpdate({ theme: option.id })}
                    className={`klippr-press flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium ${
                      active
                        ? "bg-white text-sky-600 shadow-xs ring-1 ring-slate-200 dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none dark:ring-sky-400/40"
                        : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{option.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Global Shortcuts Section */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
                <Keyboard className="h-3 w-3" />
                Global Shortcuts
              </h3>
              {shortcutsModified && (
                <button
                  type="button"
                  onClick={handleResetShortcuts}
                  className="flex items-center gap-1 text-[10px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  Reset defaults
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <div className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Capture Area
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Click badge, then press a new modifier + key combo
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShortcutError(null);
                    setRecordingField(
                      recordingField === "areaShortcut" ? null : "areaShortcut",
                    );
                  }}
                  className={`klippr-press min-w-[92px] rounded-lg border px-2.5 py-1.5 text-center font-mono text-xs font-semibold ${
                    recordingField === "areaShortcut"
                      ? "border-sky-500 bg-sky-500/15 text-sky-600 ring-2 ring-sky-500/30 dark:border-sky-400 dark:text-sky-300"
                      : "border-slate-200 bg-white text-slate-800 hover:border-sky-400/60 dark:border-white/12 dark:bg-zinc-950/80 dark:text-zinc-100"
                  }`}
                >
                  {recordingField === "areaShortcut"
                    ? "Press keys…"
                    : formatShortcutForDisplay(settings.areaShortcut, isMac)}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 py-2.5">
                <div>
                  <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Scrolling Capture
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Captures tall web pages, docs, and chats
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShortcutError(null);
                    setRecordingField(
                      recordingField === "scrollShortcut"
                        ? null
                        : "scrollShortcut",
                    );
                  }}
                  className={`klippr-press min-w-[92px] rounded-lg border px-2.5 py-1.5 text-center font-mono text-xs font-semibold ${
                    recordingField === "scrollShortcut"
                      ? "border-sky-500 bg-sky-500/15 text-sky-600 ring-2 ring-sky-500/30 dark:border-sky-400 dark:text-sky-300"
                      : "border-slate-200 bg-white text-slate-800 hover:border-sky-400/60 dark:border-white/12 dark:bg-zinc-950/80 dark:text-zinc-100"
                  }`}
                >
                  {recordingField === "scrollShortcut"
                    ? "Press keys…"
                    : formatShortcutForDisplay(settings.scrollShortcut, isMac)}
                </button>
              </div>
            </div>

            {shortcutError && (
              <p className="mt-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                {shortcutError}
              </p>
            )}
          </div>

          {/* Workflow Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Capture &amp; Clipboard Workflow
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title={`Close editor after copying (${modKey}+C)`}
                description="Automatically hides the editor window right after copying so you can paste immediately."
                checked={settings.closeOnCopy}
                onChange={(closeOnCopy) => void onUpdate({ closeOnCopy })}
              />
              <ToggleRow
                title="Instant copy (skip editor)"
                description={`Copies every capture directly to the clipboard without opening the editor. Hold ${altKey} while releasing to open the editor for a capture.`}
                checked={settings.instantCopySkipEditor}
                onChange={(instantCopySkipEditor) =>
                  void onUpdate({ instantCopySkipEditor })
                }
              />
              <ToggleRow
                title="Copy at 1× logical resolution (Retina)"
                description="Downscales Retina / HiDPI captures to standard 1× size on copy so screenshots look normal-sized in Slack, Notion, and Teams."
                checked={settings.copyAt1x}
                onChange={(copyAt1x) => void onUpdate({ copyAt1x })}
              />
            </div>
          </div>

          {/* Local Storage & History Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Local Folder &amp; History
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title="Auto-save screenshots to folder"
                description="Automatically saves every capture as a full-resolution PNG in your local Klippr folder."
                checked={settings.autoSave}
                onChange={(autoSave) => void onUpdate({ autoSave })}
              />

              <div className="py-2.5">
                <div className="mb-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100">
                  Screenshots folder
                </div>
                <div className="flex items-center gap-1.5">
                  <div
                    title={settings.saveFolder}
                    className="flex-1 truncate rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:border-white/10 dark:bg-zinc-950/80 dark:text-zinc-300"
                  >
                    {settings.saveFolder || "~/Pictures/Klippr"}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleChooseFolder()}
                    title="Choose folder"
                    className="klippr-press flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <FolderSearch className="h-3.5 w-3.5" />
                    <span>Change</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenFolder}
                    title="Open folder in Finder / Explorer"
                    aria-label="Open folder"
                    className="klippr-press flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <ToggleRow
                title="Show recent captures sidebar"
                description="Displays date-grouped screenshots from your folder on the left side of the editor."
                checked={settings.showSidebar}
                onChange={(showSidebar) => void onUpdate({ showSidebar })}
              />

              <div className="flex items-center justify-between gap-3 py-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Auto-cleanup retention
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Keep the newest auto-saved Klippr PNGs and prune older ones automatically
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 dark:border-white/10 dark:bg-zinc-950/80">
                  {RETENTION_OPTIONS.map((opt) => {
                    const active = settings.historyRetentionCount === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          void onUpdate({ historyRetentionCount: opt.value })
                        }
                        className={`klippr-press rounded-md px-2 py-1 text-[10px] font-semibold ${
                          active
                            ? "bg-sky-500/15 text-sky-600 dark:bg-sky-500/22 dark:text-sky-300"
                            : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Startup, Editor & Updates */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Startup, Defaults &amp; Updates
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title="Launch at login"
                description="Start Klippr silently in your menu bar / system tray when your computer boots."
                checked={settings.launchAtLogin}
                onChange={(launchAtLogin) =>
                  void onUpdate({ launchAtLogin })
                }
              />
              <ToggleRow
                title="Remember last used tool & style"
                description="Reopens the editor with your last active tool, color, stroke width, text size, and highlight option."
                checked={settings.rememberLastTool}
                onChange={(rememberLastTool) =>
                  void onUpdate({ rememberLastTool })
                }
              />
              <ToggleRow
                title="Check for updates on launch"
                description="Checks GitHub Releases automatically when Klippr starts and alerts you when a new version is ready."
                checked={settings.checkUpdatesOnLaunch}
                onChange={(checkUpdatesOnLaunch) =>
                  void onUpdate({ checkUpdatesOnLaunch })
                }
              />

              {/* Update Check Action Row */}
              <div className="flex items-center justify-between gap-3 py-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Version v{appVersion}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {updateResult?.updateAvailable ? (
                      <span className="font-medium text-emerald-600 dark:text-emerald-400">
                        Update available: {updateResult.latestVersion}
                      </span>
                    ) : updateResult ? (
                      "You're up to date"
                    ) : (
                      "GitHub Releases update check"
                    )}
                  </div>
                </div>

                {updateResult?.updateAvailable ? (
                  updateResult.nativeUpdate ? (
                    <button
                      type="button"
                      disabled={isInstallingUpdate}
                      onClick={onInstallUpdate}
                      className="klippr-press flex h-7 items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:text-zinc-950 dark:hover:bg-emerald-400"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${isInstallingUpdate ? "animate-spin" : ""}`}
                      />
                      <span>
                        {isInstallingUpdate ? "Updating…" : "Install & Restart"}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onDownloadUpdate(updateResult.downloadUrl)}
                      className="klippr-press flex h-7 items-center gap-1.5 rounded-lg bg-emerald-500 px-2.5 text-[11px] font-semibold text-white hover:bg-emerald-600 dark:text-zinc-950 dark:hover:bg-emerald-400"
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      <span>Download</span>
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    disabled={isCheckingUpdates}
                    onClick={onCheckUpdates}
                    className="klippr-press flex h-7 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isCheckingUpdates ? "animate-spin" : ""}`}
                    />
                    <span>{isCheckingUpdates ? "Checking…" : "Check Now"}</span>
                  </button>
                )}
              </div>

              {/* Support & Diagnostics Row */}
              <div className="flex items-center justify-between gap-3 py-2.5">
                <div className="space-y-0.5">
                  <div className="text-xs font-medium text-slate-900 dark:text-zinc-100">
                    Support &amp; Onboarding
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                    Copy privacy-safe diagnostics or replay setup guide
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onShowOnboarding}
                    title="Open welcome & permission wizard"
                    className="klippr-press flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <Sparkles className="h-3 w-3 text-sky-500" />
                    <span>Guide</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCopyDiagnostics}
                    title="Copy privacy-safe OS & display info for bug reports"
                    className="klippr-press flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <ClipboardCopy className="h-3 w-3" />
                    <span>Diagnostics</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-white/10 dark:bg-zinc-950/40">
          <span className="text-[11px] text-slate-500 dark:text-zinc-500">
            Changes save automatically
          </span>
          <button
            type="button"
            onClick={onClose}
            className="klippr-press rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-600 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
