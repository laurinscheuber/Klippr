import React, { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { AlertTriangle, Check, GripVertical, X } from "lucide-react";
import {
  cancelScrollingCapture,
  finishScrollingCapture,
  getScrollProgress,
} from "../lib/ipc";
import {
  EVENT_SCROLL_PROGRESS,
  type ScrollProgress,
} from "../types/capture";

export const ScrollHudApp: React.FC = () => {
  const [progress, setProgress] = useState<ScrollProgress | null>(null);
  const [isFinishing, setIsFinishing] = useState(false);

  useEffect(() => {
    let mounted = true;
    let unlisten: (() => void) | null = null;

    const init = async () => {
      unlisten = await listen<ScrollProgress>(
        EVENT_SCROLL_PROGRESS,
        (event) => {
          if (mounted) {
            setIsFinishing(false);
            setProgress(event.payload);
          }
        },
      );

      const current = await getScrollProgress().catch(() => null);
      if (mounted && current) {
        setProgress(current);
      }
    };

    void init();

    return () => {
      mounted = false;
      unlisten?.();
    };
  }, []);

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
      <div className="flex h-12 w-full items-center justify-between gap-2.5 rounded-2xl border border-white/15 bg-zinc-950/92 px-3 text-zinc-100 shadow-[0_12px_36px_rgba(0,0,0,0.6)] backdrop-blur-xl">
        {/* Draggable handle + Live status */}
        <div
          data-tauri-drag-region
          className="flex min-w-0 flex-1 cursor-grab items-center gap-2 active:cursor-grabbing"
        >
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-tight text-zinc-100 tabular-nums">
              <span>{dimsText}</span>
              {progress && (
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300">
                  {progress.frames}f
                </span>
              )}
            </div>
            {progress?.warning ? (
              <div className="flex items-center gap-1 truncate text-[10px] font-medium text-amber-300">
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span className="truncate">{progress.warning}</span>
              </div>
            ) : (
              <div className="truncate text-[10px] text-zinc-400">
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
            className="flex h-8 items-center gap-1 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-zinc-950 shadow-sm transition-colors hover:bg-emerald-400 disabled:opacity-50"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{isFinishing ? "Saving…" : "Done"}</span>
          </button>

          <button
            type="button"
            disabled={isFinishing}
            onClick={() => void handleCancel()}
            title="Cancel scrolling capture (Esc)"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-zinc-900 text-zinc-400 transition-colors hover:bg-white/10 hover:text-zinc-100 disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
