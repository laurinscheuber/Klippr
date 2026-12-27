import React from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type { ToolType } from "../types/annotations";

interface StatusBarProps {
  physicalWidth: number | null;
  physicalHeight: number | null;
  scaleFactor: number;
  activeTool: ToolType;
  beautifyEnabled: boolean;
  zoom: number | null; // null = Auto-Fit
  effectiveZoomPercent: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomResetFit: () => void;
  onZoomActual: () => void;
}

const TOOL_HINTS: Record<ToolType, string> = {
  select: "Click to select · Drag handles to resize · Double-click text to edit",
  arrow: "Drag to draw arrow · Hold Shift to snap 45°",
  rect: "Drag to draw frame · Toggle Highlight in style pill",
  ellipse: "Drag to draw circle/ellipse · Toggle Highlight in style pill",
  pen: "Drag to sketch freehand · Smooth rounded strokes",
  highlighter: "Drag to highlight text or code cleanly",
  step: "Click anywhere to stamp numbered 1, 2, 3… step badges",
  text: "Click to type directly · Drag corners to resize",
  blur: "Drag over sensitive info for mosaic redaction",
  crop: "Drag crop handles · Press Enter to apply · Esc to cancel",
};

export const StatusBar: React.FC<StatusBarProps> = ({
  physicalWidth,
  physicalHeight,
  scaleFactor,
  activeTool,
  beautifyEnabled,
  zoom,
  effectiveZoomPercent,
  onZoomIn,
  onZoomOut,
  onZoomResetFit,
  onZoomActual,
}) => {
  const hasImage = physicalWidth !== null && physicalHeight !== null;

  return (
    <footer className="flex h-7 shrink-0 items-center justify-between gap-3 border-t border-slate-200/90 bg-white/95 px-3 text-[11px] text-slate-500 select-none dark:border-white/8 dark:bg-[#10131c] dark:text-zinc-400">
      {/* Left: Physical dimensions + DPI + Beautify badge */}
      <div className="flex min-w-0 items-center gap-2 tabular-nums">
        {hasImage ? (
          <>
            <span className="font-medium text-slate-700 dark:text-zinc-300">
              {physicalWidth} &times; {physicalHeight} px
            </span>
            {scaleFactor > 1.05 && (
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-white/6 dark:text-zinc-400">
                @{Number(scaleFactor.toFixed(1))}x
              </span>
            )}
            {beautifyEnabled && (
              <span className="hidden rounded bg-sky-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-sky-600 sm:inline-block dark:bg-sky-400/15 dark:text-sky-300">
                Backdrop On
              </span>
            )}
          </>
        ) : (
          <span>Ready to capture</span>
        )}
      </div>

      {/* Center: Contextual subtle shortcut hint */}
      <div className="hidden min-w-0 truncate text-center text-[11px] text-slate-400 lg:block dark:text-zinc-500">
        {hasImage ? TOOL_HINTS[activeTool] : "Klippr · Fast Native Capture"}
      </div>

      {/* Right: Interactive Zoom Controls */}
      <div className="flex shrink-0 items-center gap-1 tabular-nums">
        {hasImage && (
          <>
            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom out (⌘/Ctrl −)"
              aria-label="Zoom out"
              className="klippr-press flex h-5 w-5 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
            >
              <Minus className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={zoom === null ? onZoomActual : onZoomResetFit}
              title={
                zoom === null
                  ? "Click for 100% actual size (⌘/Ctrl 0)"
                  : "Click to fit viewport (⌘/Ctrl 0)"
              }
              className="klippr-press min-w-[44px] rounded px-1.5 py-0.5 text-center text-[10px] font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-300 dark:hover:bg-white/8 dark:hover:text-white"
            >
              {zoom === null ? `Fit · ${effectiveZoomPercent}%` : `${effectiveZoomPercent}%`}
            </button>
            <button
              type="button"
              onClick={onZoomIn}
              title="Zoom in (⌘/Ctrl +)"
              aria-label="Zoom in"
              className="klippr-press flex h-5 w-5 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
            >
              <Plus className="h-3 w-3" />
            </button>
            {zoom !== null && (
              <button
                type="button"
                onClick={onZoomResetFit}
                title="Fit to window"
                aria-label="Fit to window"
                className="klippr-press ml-0.5 flex h-5 w-5 items-center justify-center rounded text-sky-600 hover:bg-sky-500/12 dark:text-sky-400 dark:hover:bg-sky-400/15"
              >
                <Maximize2 className="h-2.5 w-2.5" />
              </button>
            )}
          </>
        )}
      </div>
    </footer>
  );
};
