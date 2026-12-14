import React from "react";
import { open } from "@tauri-apps/plugin-dialog";
import {
  ArrowDownToLine,
  FolderOpen,
  FolderSearch,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  X,
} from "lucide-react";
import type { UpdateCheckResult } from "../lib/updater";
import type { AppSettings, ThemeMode } from "../types/settings";

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  appVersion: string;
  updateResult: UpdateCheckResult | null;
  isCheckingUpdates: boolean;
  onCheckUpdates: () => void;
  onDownloadUpdate: (url: string) => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onOpenFolder: () => void;
  onClose: () => void;
}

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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  appVersion,
  updateResult,
  isCheckingUpdates,
  onCheckUpdates,
  onDownloadUpdate,
  onUpdate,
  onOpenFolder,
  onClose,
}) => {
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
        onUpdate({ saveFolder: selected });
      }
    } catch (err) {
      console.error("[klippr] folder selection failed:", err);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-xs sm:p-4 dark:bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-white/12 dark:bg-[#161923]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
              Klippr Settings
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              Appearance, capture workflow, startup &amp; updates
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[76vh] space-y-4 overflow-y-auto px-4 py-3">
          {/* Appearance Section */}
          <div>
            <h3 className="mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Appearance
            </h3>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-100/80 p-1 dark:border-white/8 dark:bg-zinc-900/60">
              {THEME_OPTIONS.map((option) => {
                const Icon = option.icon;
                const active = settings.theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onUpdate({ theme: option.id })}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors ${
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

          {/* Workflow Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Capture &amp; Clipboard Workflow
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title={`Close editor after copying (${modKey}+C)`}
                description="Automatically hides the editor window right after copying so you can paste immediately."
                checked={settings.closeOnCopy}
                onChange={(closeOnCopy) => onUpdate({ closeOnCopy })}
              />
              <ToggleRow
                title="Instant copy (skip editor)"
                description={`Copies every capture directly to the clipboard without opening the editor. Hold ${altKey} while releasing to open the editor for a capture.`}
                checked={settings.instantCopySkipEditor}
                onChange={(instantCopySkipEditor) =>
                  onUpdate({ instantCopySkipEditor })
                }
              />
              <ToggleRow
                title="Copy at 1× logical resolution (Retina)"
                description="Downscales Retina / HiDPI captures to standard 1× size on copy so screenshots look normal-sized in Slack, Notion, and Teams."
                checked={settings.copyAt1x}
                onChange={(copyAt1x) => onUpdate({ copyAt1x })}
              />
            </div>
          </div>

          {/* Local Storage & History Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Local Folder &amp; History
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title="Auto-save screenshots to folder"
                description="Automatically saves every capture as a full-resolution PNG in your local Klippr folder."
                checked={settings.autoSave}
                onChange={(autoSave) => onUpdate({ autoSave })}
              />

              <div className="py-2.5">
                <div className="mb-1.5 text-xs font-medium text-slate-900 dark:text-zinc-100">
                  Screenshots folder
                </div>
                <div className="flex items-center gap-1.5">
                  <div
                    title={settings.saveFolder}
                    className="flex-1 truncate rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:border-white/10 dark:bg-zinc-950/80 dark:text-zinc-300"
                  >
                    {settings.saveFolder || "~/Pictures/Klippr"}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleChooseFolder()}
                    title="Choose folder"
                    className="flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-white px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <FolderSearch className="h-3.5 w-3.5" />
                    <span>Change</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenFolder}
                    title="Open folder in Finder / Explorer"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <ToggleRow
                title="Show recent captures sidebar"
                description="Displays recent screenshots from your folder on the left side of the editor."
                checked={settings.showSidebar}
                onChange={(showSidebar) => onUpdate({ showSidebar })}
              />
            </div>
          </div>

          {/* Startup, Editor & Updates */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase dark:text-zinc-500">
              Startup, Defaults &amp; Updates
            </h3>
            <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-slate-50/70 px-3 dark:divide-white/8 dark:border-white/8 dark:bg-zinc-900/50">
              <ToggleRow
                title="Launch at login"
                description="Start Klippr silently in your menu bar / system tray when your computer boots."
                checked={settings.launchAtLogin}
                onChange={(launchAtLogin) => onUpdate({ launchAtLogin })}
              />
              <ToggleRow
                title="Remember last used tool & style"
                description="Reopens the editor with your last active tool, color, stroke width, text size, and highlight option."
                checked={settings.rememberLastTool}
                onChange={(rememberLastTool) => onUpdate({ rememberLastTool })}
              />
              <ToggleRow
                title="Check for updates on launch"
                description="Checks GitHub Releases automatically when Klippr starts and alerts you when a new version is ready."
                checked={settings.checkUpdatesOnLaunch}
                onChange={(checkUpdatesOnLaunch) =>
                  onUpdate({ checkUpdatesOnLaunch })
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
                  <button
                    type="button"
                    onClick={() => onDownloadUpdate(updateResult.downloadUrl)}
                    className="flex h-7 items-center gap-1.5 rounded-md bg-emerald-500 px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-emerald-600 dark:text-zinc-950 dark:hover:bg-emerald-400"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    <span>Download</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isCheckingUpdates}
                    onClick={onCheckUpdates}
                    className="flex h-7 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isCheckingUpdates ? "animate-spin" : ""}`}
                    />
                    <span>{isCheckingUpdates ? "Checking…" : "Check Now"}</span>
                  </button>
                )}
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
            className="rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-600 dark:text-zinc-950 dark:hover:bg-sky-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
