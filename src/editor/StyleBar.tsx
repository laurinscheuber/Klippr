import React, { useState } from "react";
import { Check, RotateCcw, Sparkles, X } from "lucide-react";
import {
  BEAUTIFY_BACKDROPS,
  COLOR_SWATCHES,
  STROKE_WIDTHS,
  TEXT_SIZE_PRESETS,
  type Annotation,
  type BeautifyConfig,
  type CropRect,
  type RedactMode,
  type ToolType,
} from "../types/annotations";

export type CropAspectRatio = "free" | "16:9" | "4:3" | "1:1";

interface StyleBarProps {
  hasImage: boolean;
  activeTool: ToolType;
  selectedAnnotationType: Annotation["type"] | null;
  color: string;
  onSelectColor: (color: string) => void;
  strokeWidth: number;
  onSelectStrokeWidth: (width: number) => void;
  textSize: number;
  onSelectTextSize: (fontSize: number) => void;
  textBadge: boolean;
  onToggleTextBadge: () => void;
  rectHighlight: boolean;
  onToggleRectHighlight: () => void;
  redactMode: RedactMode;
  onSelectRedactMode: (mode: RedactMode) => void;
  nextStepNumber: number;
  onResetStepNumber: () => void;
  beautify: BeautifyConfig;
  onChangeBeautify: (patch: Partial<BeautifyConfig>) => void;
  cropRect: CropRect | null;
  cropAspect: CropAspectRatio;
  onSelectCropAspect: (aspect: CropAspectRatio) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
}

const PADDING_PRESETS: ReadonlyArray<{ label: string; value: number }> = [
  { label: "S", value: 24 },
  { label: "M", value: 44 },
  { label: "L", value: 72 },
];

const BLUR_LABELS = ["Fine", "Med", "Coarse", "Heavy"] as const;

export const StyleBar: React.FC<StyleBarProps> = ({
  hasImage,
  activeTool,
  selectedAnnotationType,
  color,
  onSelectColor,
  strokeWidth,
  onSelectStrokeWidth,
  textSize,
  onSelectTextSize,
  textBadge,
  onToggleTextBadge,
  rectHighlight,
  onToggleRectHighlight,
  redactMode,
  onSelectRedactMode,
  nextStepNumber,
  onResetStepNumber,
  beautify,
  onChangeBeautify,
  cropRect,
  cropAspect,
  onSelectCropAspect,
  onApplyCrop,
  onCancelCrop,
}) => {
  const [preferBackdropTab, setPreferBackdropTab] = useState(false);

  if (!hasImage) return null;

  // 1. Dedicated Crop Action Pill
  if (activeTool === "crop") {
    const w = cropRect ? Math.round(cropRect.width) : 0;
    const h = cropRect ? Math.round(cropRect.height) : 0;
    return (
      <div className="pointer-events-none fixed bottom-10 left-1/2 z-30 -translate-x-1/2 px-3">
        <div className="animate-pill-pop pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/94 px-3 py-1.5 shadow-[0_14px_38px_rgba(15,23,42,0.18)] backdrop-blur-xl dark:border-white/14 dark:bg-[#131826]/94 dark:shadow-[0_18px_46px_rgba(0,0,0,0.65)]">
          <span className="text-xs font-semibold text-slate-700 tabular-nums dark:text-zinc-200">
            {w} &times; {h} px
          </span>

          <span className="h-4 w-px bg-slate-200 dark:bg-white/12" />

          <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6">
            {(["free", "16:9", "4:3", "1:1"] as CropAspectRatio[]).map(
              (ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onSelectCropAspect(ratio)}
                  className={`klippr-press rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                    cropAspect === ratio
                      ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                      : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {ratio}
                </button>
              ),
            )}
          </div>

          <span className="h-4 w-px bg-slate-200 dark:bg-white/12" />

          <button
            type="button"
            onClick={onApplyCrop}
            className="klippr-press flex h-7 items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-xs font-semibold text-white hover:bg-sky-600 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Apply</span>
          </button>

          <button
            type="button"
            onClick={onCancelCrop}
            className="klippr-press flex h-7 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-white/12 dark:text-zinc-300 dark:hover:bg-white/8"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    );
  }

  const isToolStylable =
    activeTool !== "select" || selectedAnnotationType !== null;
  const showBackdropControls =
    beautify.enabled && (preferBackdropTab || !isToolStylable);

  if (!isToolStylable && !beautify.enabled) {
    return null;
  }

  const isTextContext =
    activeTool === "text" || selectedAnnotationType === "text";
  const isBlurContext =
    activeTool === "blur" || selectedAnnotationType === "blur";
  const isStepContext =
    activeTool === "step" || selectedAnnotationType === "step";
  const isRectOrEllipseContext =
    activeTool === "rect" ||
    activeTool === "ellipse" ||
    selectedAnnotationType === "rect" ||
    selectedAnnotationType === "ellipse";

  return (
    <div className="pointer-events-none fixed bottom-10 left-1/2 z-30 max-w-[calc(100vw-24px)] -translate-x-1/2">
      <div className="animate-pill-pop no-scrollbar pointer-events-auto flex items-center gap-2 overflow-x-auto rounded-2xl border border-slate-200/90 bg-white/94 px-3 py-1.5 shadow-[0_14px_38px_rgba(15,23,42,0.16)] backdrop-blur-xl dark:border-white/14 dark:bg-[#131826]/94 dark:shadow-[0_18px_46px_rgba(0,0,0,0.65)]">
        {/* Compact switch when both a drawing tool AND Beautify backdrop are active */}
        {beautify.enabled && isToolStylable && (
          <>
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6">
              <button
                type="button"
                onClick={() => setPreferBackdropTab(false)}
                className={`klippr-press rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  !showBackdropControls
                    ? "bg-white text-slate-900 shadow-xs dark:bg-white/12 dark:text-white dark:shadow-none"
                    : "text-slate-500 hover:text-slate-800 dark:text-zinc-400"
                }`}
              >
                Tool
              </button>
              <button
                type="button"
                onClick={() => setPreferBackdropTab(true)}
                className={`klippr-press flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  showBackdropControls
                    ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                    : "text-slate-500 hover:text-slate-800 dark:text-zinc-400"
                }`}
              >
                <Sparkles className="h-3 w-3" />
                Backdrop
              </button>
            </div>
            <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-white/12" />
          </>
        )}

        {showBackdropControls ? (
          /* Beautify Backdrop & Frame Controls */
          <>
            <div
              className="flex shrink-0 items-center gap-1.5"
              aria-label="Backdrop gradient"
            >
              {BEAUTIFY_BACKDROPS.map((bg) => {
                const active = beautify.backdropId === bg.id;
                return (
                  <button
                    key={bg.id}
                    type="button"
                    title={bg.name}
                    aria-label={`${bg.name} backdrop`}
                    aria-pressed={active}
                    onClick={() => onChangeBeautify({ backdropId: bg.id })}
                    className={`klippr-press h-5 w-5 rounded-full border border-slate-900/15 transition-transform dark:border-white/20 ${
                      active
                        ? "scale-110 ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-sky-400 dark:ring-offset-[#131826]"
                        : "hover:scale-110"
                    }`}
                    style={{ background: bg.css }}
                  />
                );
              })}
            </div>

            <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-white/12" />

            <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6">
              {PADDING_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  title={`Padding ${p.label}`}
                  onClick={() => onChangeBeautify({ padding: p.value })}
                  className={`klippr-press h-6 min-w-6 rounded-md px-1.5 text-[11px] font-semibold ${
                    beautify.padding === p.value
                      ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                      : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              aria-pressed={beautify.radius > 0}
              onClick={() =>
                onChangeBeautify({ radius: beautify.radius > 0 ? 0 : 14 })
              }
              className={`klippr-press shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                beautify.radius > 0
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-300"
                  : "border-slate-200 text-slate-500 dark:border-white/10 dark:text-zinc-400"
              }`}
            >
              Rounded
            </button>

            <button
              type="button"
              aria-pressed={beautify.shadow}
              onClick={() => onChangeBeautify({ shadow: !beautify.shadow })}
              className={`klippr-press shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                beautify.shadow
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-300"
                  : "border-slate-200 text-slate-500 dark:border-white/10 dark:text-zinc-400"
              }`}
            >
              Shadow
            </button>
          </>
        ) : (
          /* Tool-specific Style Controls */
          <>
            {/* Color Swatches (hidden for Mosaic Blur) */}
            {!isBlurContext && (
              <>
                <div
                  className="flex shrink-0 items-center gap-1.5"
                  aria-label="Color picker"
                >
                  {COLOR_SWATCHES.map((swatch) => {
                    const active =
                      color.toLowerCase() === swatch.value.toLowerCase();
                    return (
                      <button
                        key={swatch.value}
                        type="button"
                        title={swatch.name}
                        aria-label={swatch.name}
                        aria-pressed={active}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onSelectColor(swatch.value)}
                        className={`flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                          active
                            ? "scale-110 ring-2 ring-sky-500 ring-offset-2 ring-offset-white dark:ring-sky-400 dark:ring-offset-[#131826]"
                            : "hover:scale-110"
                        }`}
                      >
                        <span
                          className="h-4 w-4 rounded-full border border-slate-900/20 dark:border-white/25"
                          style={{ backgroundColor: swatch.value }}
                        />
                      </button>
                    );
                  })}
                </div>
                <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-white/12" />
              </>
            )}

            {/* Text Size & Pill Toggle */}
            {isTextContext && (
              <>
                <div
                  className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6"
                  aria-label="Text size"
                >
                  {TEXT_SIZE_PRESETS.map((preset) => {
                    const active = Math.abs(textSize - preset.fontSize) <= 2;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={`Text size ${preset.label} (${preset.fontSize}px)`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onSelectTextSize(preset.fontSize)}
                        className={`klippr-press flex h-6 min-w-6 items-center justify-center rounded-md px-1.5 text-[11px] font-semibold ${
                          active
                            ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                            : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  aria-pressed={textBadge}
                  title="Toggle crisp pill background behind text"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onToggleTextBadge}
                  className={`klippr-press shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                    textBadge
                      ? "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-300"
                      : "border-slate-200 text-slate-500 hover:text-slate-900 dark:border-white/10 dark:text-zinc-400 dark:hover:text-zinc-200"
                  }`}
                >
                  Pill
                </button>
              </>
            )}

            {/* Step Counter Info + Reset */}
            {isStepContext && (
              <div className="flex shrink-0 items-center gap-2">
                <span className="text-[11px] font-medium text-slate-600 tabular-nums dark:text-zinc-300">
                  Next:{" "}
                  <strong className="text-sky-600 dark:text-sky-400">
                    #{nextStepNumber}
                  </strong>
                </span>
                {nextStepNumber > 1 && (
                  <button
                    type="button"
                    title="Reset step counter back to #1"
                    onClick={onResetStepNumber}
                    className="klippr-press flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/8"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Reset
                  </button>
                )}
              </div>
            )}

            {/* Blur / Solid Redact Controls */}
            {isBlurContext && (
              <>
                <div
                  className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6"
                  aria-label="Redaction style"
                >
                  {(["mosaic", "solid"] as RedactMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={redactMode === mode}
                      onClick={() => onSelectRedactMode(mode)}
                      className={`klippr-press rounded-md px-2 py-0.5 text-[11px] font-medium capitalize ${
                        redactMode === mode
                          ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                          : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>

                {redactMode === "mosaic" && (
                  <>
                    <span className="h-4 w-px shrink-0 bg-slate-200 dark:bg-white/12" />
                    <div
                      className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6"
                      aria-label="Mosaic block size"
                    >
                      {STROKE_WIDTHS.map((width, idx) => {
                        const active = strokeWidth === width;
                        return (
                          <button
                            key={width}
                            type="button"
                            onClick={() => onSelectStrokeWidth(width)}
                            className={`klippr-press rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              active
                                ? "bg-white text-sky-600 shadow-xs dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none"
                                : "text-slate-500 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                            }`}
                          >
                            {BLUR_LABELS[idx] ?? `${width}`}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {/* Stroke Width Dots (Arrow / Rect / Pen / Highlighter) */}
            {!isTextContext && !isBlurContext && !isStepContext && (
              <div
                className="flex shrink-0 items-center gap-0.5 rounded-lg bg-slate-100 p-0.5 dark:bg-white/6"
                aria-label="Stroke width"
              >
                {STROKE_WIDTHS.map((width) => {
                  const active = strokeWidth === width;
                  const dotSize = Math.min(12, Math.max(4, width + 2));
                  return (
                    <button
                      key={width}
                      type="button"
                      title={`Stroke ${width}px`}
                      aria-label={`Stroke width ${width}`}
                      aria-pressed={active}
                      onClick={() => onSelectStrokeWidth(width)}
                      className={`klippr-press flex h-6 w-6 items-center justify-center rounded-md ${
                        active
                          ? "bg-white text-slate-900 shadow-xs dark:bg-white/14 dark:text-white dark:shadow-none"
                          : "text-slate-500 hover:bg-white/70 dark:text-zinc-400 dark:hover:bg-white/6"
                      }`}
                    >
                      <span
                        className="rounded-full bg-current"
                        style={{ width: dotSize, height: dotSize }}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Highlight fill toggle for Rectangle / Ellipse */}
            {isRectOrEllipseContext && (
              <button
                type="button"
                aria-pressed={rectHighlight}
                title="Toggle subtle highlight fill inside shape"
                onClick={onToggleRectHighlight}
                className={`klippr-press shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                  rectHighlight
                    ? "border-sky-500/40 bg-sky-500/12 text-sky-700 dark:border-sky-400/40 dark:bg-sky-500/20 dark:text-sky-300"
                    : "border-slate-200 text-slate-500 hover:text-slate-900 dark:border-white/10 dark:text-zinc-400 dark:hover:text-zinc-200"
                }`}
              >
                Highlight
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
};
