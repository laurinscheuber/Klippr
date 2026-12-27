import React, { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AlertTriangle, Check, GripVertical, X } from "lucide-react";
import { KlipprReticleIcon } from "../components/KlipprIcons";
import {
  cancelScrollingCapture,
  finishScrollingCapture,
  getScrollProgress,
  getSettings,
} from "../lib/ipc";
import {
  EVENT_SCROLL_PROGRESS,
  EVENT_SETTINGS_UPDATED,
  type ScrollProgress,
} from "../types/capture";
import { isValidThemeMode, type AppSettings } from "../types/settings";

export const ScrollHudApp: React.FC = () => {
  const [progress, setProgress] = useState<ScrollProgress | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  const applyTheme = useCallback((theme: string) => {
    const mode = isValidThemeMode(theme) ? theme : "dark";
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const useDark = mode === "dark" || (mode === "system" && prefersDark);
    document.documentElement.classList.toggle("dark", useDark);
  }, []);

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    const init = async () => {
      const s = await getSettings().catch(() => null);
      if (mounted && s) {
        applyTheme(s.theme);
      } else if (mounted) {
        applyTheme("dark");
      }

      unlisteners.push(
        await listen<AppSettings>(EVENT_SETTINGS_UPDATED, (event) => {
          if (mounted) applyTheme(event.payload.theme);
        }),
      );

      unlisteners.push(
        await listen<ScrollProgress>(EVENT_SCROLL_PROGRESS, (event) => {
          if (mounted) {
            setIsFinishing(false);
            setProgress(event.payload);
          }
        }),
      );

      const current = await getScrollProgress().catch(() => null);
      if (mounted && current) {
        setProgress(current);
      }
    };

    void init();

    return () => {
      mounted = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
    };
  }, [applyTheme]);

  const handleFinish = useCallback(async () => {
    if (isFinishing) return;
    setIsFinishing(true);
    try {
      await finishScrollingCapture();
    } catch (err) {
      console.error("[klippr] finish_scrolling_capture failed:", err);
      setIsFinishing(false);
    }
  }, [isFinishing]);

  const handleCancel = useCallback(async () => {
    if (isFinishing) return;
    await cancelScrollingCapture().catch((err) => {
      console.error("[klippr] cancel_scrolling_capture failed:", err);
    });
  }, [isFinishing]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void handleCancel();
      } else if (event.key === "Enter") {
        event.preventDefault();
        void handleFinish();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCancel, handleFinish]);

  const dimsText = progress
    ? `${progress.physicalWidth} × ${progress.physicalHeight} px`
    : "Preparing…";

  return (
    <div className="flex h-screen w-screen items-center justify-center bg-transparent p-1.5 select-none">
      <div className="flex h-12 w-full items-center justify-between gap-2.5 rounded-2xl border border-slate-200/95 bg-white/95 px-3 text-slate-900 shadow-[0_12px_36px_rgba(15,23,42,0.22)] backdrop-blur-xl dark:border-white/15 dark:bg-[#0d111c]/94 dark:text-zinc-100 dark:shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
        {/* Draggable handle + Branded Klippr Reticle Status */}
        <div
          data-tauri-drag-region
          className="flex min-w-0 flex-1 cursor-grab items-center gap-2 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-zinc-500" />
          <KlipprReticleIcon className="h-4 w-4 shrink-0 animate-pulse text-slate-800 dark:text-white" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-tight tabular-nums">
              <span>{dimsText}</span>
              {progress && (
                <span className="rounded bg-sky-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
                  {progress.frames}f
                </span>
              )}
            </div>
            {progress?.warning ? (
              <div className="flex items-center gap-1 truncate text-[10px] font-medium text-amber-600 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span className="truncate">{progress.warning}</span>
              </div>
            ) : (
              <div className="truncate text-[10px] text-slate-500 dark:text-zinc-400">
                Scroll down slowly &middot; Click Done when finished
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={isFinishing}
            onClick={() => void handleFinish()}
            className="klippr-press flex h-8 items-center gap-1 rounded-lg bg-sky-500 px-3 text-xs font-semibold text-white shadow-sm hover:bg-sky-600 disabled:opacity-50 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isFinishing ? "Saving…" : "Done"}</span>
          </button>

          <button
            type="button"
            disabled={isFinishing}
            onClick={() => void handleCancel()}
            title="Cancel scrolling capture (Esc)"
            aria-label="Cancel scrolling capture"
            className="klippr-press flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50 dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
