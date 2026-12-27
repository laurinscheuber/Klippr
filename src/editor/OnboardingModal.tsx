import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  IconCaptureArea,
  IconCaptureScroll,
  KlipprLogoMark,
} from "../components/KlipprIcons";
import { getSystemStatus, openScreenRecordingSettings } from "../lib/ipc";
import type { SystemStatus } from "../types/capture";
import {
  formatShortcutForDisplay,
  type AppSettings,
} from "../types/settings";

interface OnboardingModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<string | null>;
  onCompleteAndCapture: () => void;
  onComplete: () => void;
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  settings,
  onUpdateSettings,
  onCompleteAndCapture,
  onComplete,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [status, setStatus] = useState<SystemStatus | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");

  const refreshStatus = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const s = await getSystemStatus();
      setStatus(s);
    } catch (err) {
      console.error("[klippr] get_system_status failed:", err);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen) {
      if (!dialog.open) {
        dialog.showModal();
      }
      void refreshStatus();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, refreshStatus]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = "";
      onComplete();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onComplete]);

  if (!isOpen) return null;

  const permissionGranted = status ? status.screenRecordingGranted : !isMac;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="klippr-onboarding-title"
      className="klippr-dialog"
    >
      <div className="animate-pill-pop w-full max-w-[460px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/14 dark:bg-[#121622]">
        {/* Branded Hero Header */}
        <div className="relative overflow-hidden border-b border-slate-200 px-6 pb-5 pt-6 text-center dark:border-white/10">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-sky-500/12 to-transparent" />
          <div className="relative mx-auto mb-3 flex h-14 w-14 items-center justify-center">
            <div className="absolute -inset-3 rounded-full bg-sky-500/20 blur-xl" />
            <KlipprLogoMark className="relative h-14 w-14 drop-shadow-lg" />
          </div>
          <h1
            id="klippr-onboarding-title"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white"
          >
            Welcome to Klippr
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
            Klippr runs quietly in your {isMac ? "menu bar" : "system tray"} — always
            one shortcut away with zero background bloat.
          </p>
        </div>

        {/* Setup Cards */}
        <div className="space-y-3.5 px-5 py-4">
          {/* Step 1: macOS Screen Recording Status */}
          {isMac && (
            <div
              className={`rounded-xl border p-3.5 ${
                permissionGranted
                  ? "border-emerald-500/30 bg-emerald-500/8"
                  : "border-amber-500/35 bg-amber-500/8"
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {permissionGranted ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                  )}
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                      {permissionGranted
                        ? "Screen Recording Permission Granted"
                        : "Enable Screen Recording (Required on macOS)"}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600 dark:text-zinc-400">
                      {permissionGranted
                        ? "You're ready to capture sharp Retina screenshots and scrolling snips."
                        : "Allow Klippr under Privacy & Security → Screen & System Audio Recording, then restart Klippr once."}
                    </p>
                  </div>
                </div>
              </div>

              {!permissionGranted && (
                <div className="mt-3 flex items-center gap-2 pl-6">
                  <button
                    type="button"
                    onClick={() => void openScreenRecordingSettings()}
                    className="klippr-press flex h-7 items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>Open System Settings</span>
                  </button>
                  <button
                    type="button"
                    disabled={isRefreshing}
                    onClick={() => void refreshStatus()}
                    className="klippr-press flex h-7 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-white/12 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`}
                    />
                    <span>Re-check</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Step 2: Core Hotkeys */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/8 dark:bg-zinc-900/55">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100">
                <IconCaptureArea className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                <span>Capture Area</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <kbd className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-white/12 dark:bg-zinc-950 dark:text-sky-300">
                  {formatShortcutForDisplay(settings.areaShortcut, isMac)}
                </kbd>
                <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                  Space to snap
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 dark:border-white/8 dark:bg-zinc-900/55">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-zinc-100">
                <IconCaptureScroll className="h-4 w-4 text-sky-500 dark:text-sky-400" />
                <span>Scrolling Snip</span>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <kbd className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-white/12 dark:bg-zinc-950 dark:text-sky-300">
                  {formatShortcutForDisplay(settings.scrollShortcut, isMac)}
                </kbd>
                <span className="text-[10px] text-slate-400 dark:text-zinc-500">
                  Tall pages
                </span>
              </div>
            </div>
          </div>

          {/* Step 3: Launch at Login Quick Toggle */}
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5 dark:border-white/8 dark:bg-zinc-900/55">
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-zinc-100">
                Launch Klippr at login
              </div>
              <div className="text-[11px] text-slate-500 dark:text-zinc-400">
                Stay ready in the {isMac ? "menu bar" : "system tray"} after restart
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.launchAtLogin}
              onClick={() =>
                void onUpdateSettings({ launchAtLogin: !settings.launchAtLogin })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                settings.launchAtLogin
                  ? "border-sky-500/50 bg-sky-500 dark:border-sky-400/50"
                  : "border-slate-300 bg-slate-200 dark:border-white/12 dark:bg-zinc-800"
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                  settings.launchAtLogin ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </button>
          </label>
        </div>

        {/* Footer CTAs */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-3.5 dark:border-white/10 dark:bg-zinc-950/40">
          <button
            type="button"
            onClick={onComplete}
            className="klippr-press rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            Open Editor
          </button>
          <button
            type="button"
            autoFocus
            onClick={onCompleteAndCapture}
            className="klippr-press flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.3)] hover:bg-sky-600 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Take First Capture</span>
          </button>
        </div>
      </div>
    </dialog>
  );
};
