import React from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, FolderSearch, X } from "lucide-react";
import type { AppSettings } from "../types/settings";

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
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

const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  description,
  checked,
  onChange,
}) => (
  <label className="flex cursor-pointer items-start justify-between gap-4 py-2.5">
    <div className="space-y-0.5">
      <div className="text-xs font-medium text-zinc-100">{title}</div>
      <div className="text-[11px] leading-relaxed text-zinc-400">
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
          ? "border-sky-400/50 bg-sky-500"
          : "border-white/12 bg-zinc-800"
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-xl border border-white/12 bg-[#161923] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Klippr Settings
            </h2>
            <p className="text-[11px] text-zinc-400">
              Capture workflow, clipboard behavior &amp; local storage
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="max-h-[75vh] space-y-4 overflow-y-auto px-4 py-3">
          {/* Workflow Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Capture &amp; Clipboard Workflow
            </h3>
            <div className="divide-y divide-white/8 rounded-lg border border-white/8 bg-zinc-900/50 px-3">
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
            </div>
          </div>

          {/* Local Storage & History Section */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Local Folder &amp; History
            </h3>
            <div className="divide-y divide-white/8 rounded-lg border border-white/8 bg-zinc-900/50 px-3">
              <ToggleRow
                title="Auto-save screenshots to folder"
                description="Automatically saves every capture as a PNG in your local Klippr folder."
                checked={settings.autoSave}
                onChange={(autoSave) => onUpdate({ autoSave })}
              />

              <div className="py-2.5">
                <div className="mb-1.5 text-xs font-medium text-zinc-100">
                  Screenshots folder
                </div>
                <div className="flex items-center gap-1.5">
                  <div
                    title={settings.saveFolder}
                    className="flex-1 truncate rounded-md border border-white/10 bg-zinc-950/80 px-2.5 py-1.5 font-mono text-[11px] text-zinc-300"
                  >
                    {settings.saveFolder || "~/Pictures/Klippr"}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleChooseFolder()}
                    title="Choose folder"
                    className="flex h-7 items-center gap-1 rounded-md border border-white/12 bg-zinc-800 px-2 text-[11px] font-medium text-zinc-200 transition-colors hover:bg-zinc-700"
                  >
                    <FolderSearch className="h-3.5 w-3.5" />
                    <span>Change</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenFolder}
                    title="Open folder in Finder / Explorer"
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/12 bg-zinc-800 text-zinc-200 transition-colors hover:bg-zinc-700"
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

          {/* Editor Preferences */}
          <div>
            <h3 className="mb-1 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase">
              Editor Defaults
            </h3>
            <div className="rounded-lg border border-white/8 bg-zinc-900/50 px-3">
              <ToggleRow
                title="Remember last used tool & style"
                description="Reopens the editor with your last active tool, color, stroke width, and rectangle highlight option."
                checked={settings.rememberLastTool}
                onChange={(rememberLastTool) => onUpdate({ rememberLastTool })}
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-zinc-950/40 px-4 py-2.5">
          <span className="text-[11px] text-zinc-500">
            Changes save automatically
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-sky-400"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
