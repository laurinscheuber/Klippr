import React from "react";
import {
  ArrowUpRight,
  Copy,
  Download,
  Droplet,
  MousePointer2,
  PanelLeft,
  Redo2,
  Settings,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from "lucide-react";
import {
  COLOR_SWATCHES,
  STROKE_WIDTHS,
  TEXT_SIZE_PRESETS,
  type Annotation,
  type ToolType,
} from "../types/annotations";

interface ToolbarProps {
  showSidebar: boolean;
  onToggleSidebar: () => void;
  activeTool: ToolType;
  selectedAnnotationType: Annotation["type"] | null;
  onSelectTool: (tool: ToolType) => void;
  color: string;
  onSelectColor: (color: string) => void;
  strokeWidth: number;
  onSelectStrokeWidth: (width: number) => void;
  textSize: number;
  onSelectTextSize: (fontSize: number) => void;
  rectHighlight: boolean;
  onToggleRectHighlight: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  onCopy: () => void;
  onSave: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
  isExporting: boolean;
  hasImage: boolean;
  dimensionsLabel: string | null;
}

interface ToolButtonDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.FC<{ className?: string }>;
}

const TOOL_BUTTONS: readonly ToolButtonDef[] = [
  { id: "select", label: "Select & Move", shortcut: "V", icon: MousePointer2 },
  { id: "arrow", label: "Arrow", shortcut: "A", icon: ArrowUpRight },
  { id: "rect", label: "Rectangle / Highlight", shortcut: "R", icon: Square },
  { id: "text", label: "Text (click to type or edit)", shortcut: "T", icon: Type },
  { id: "blur", label: "Blur / Pixelate (drag to redact)", shortcut: "B", icon: Droplet },
];

export const Toolbar: React.FC<ToolbarProps> = ({
  showSidebar,
  onToggleSidebar,
  activeTool,
  selectedAnnotationType,
  onSelectTool,
  color,
  onSelectColor,
  strokeWidth,
  onSelectStrokeWidth,
  textSize,
  onSelectTextSize,
  rectHighlight,
  onToggleRectHighlight,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasSelection,
  onDeleteSelected,
  onCopy,
  onSave,
  onOpenSettings,
  onClose,
  isExporting,
  hasImage,
  dimensionsLabel,
}) => {
  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");
  const modKey = isMac ? "⌘" : "Ctrl+";

  const isTextContext =
    activeTool === "text" || selectedAnnotationType === "text";

  return (
    <header className="flex h-13 shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-[#141720] px-3 select-none">
      {/* Left: Sidebar Toggle + Annotation Tools */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          title={showSidebar ? "Hide recent captures" : "Show recent captures"}
          onClick={onToggleSidebar}
          className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
            showSidebar
              ? "bg-white/10 text-zinc-100"
              : "text-zinc-400 hover:bg-white/6 hover:text-zinc-100"
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div className="mx-1 h-5 w-px bg-white/10" />

        <div className="flex items-center gap-0.5 rounded-lg border border-white/8 bg-zinc-900/80 p-0.5">
          {TOOL_BUTTONS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={`${tool.label} (${tool.shortcut})`}
                onClick={() => onSelectTool(tool.id)}
                className={`flex h-8 w-8 items-center justify-center rounded-md transition-colors ${
                  active
                    ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40"
                    : "text-zinc-400 hover:bg-white/6 hover:text-zinc-100"
                }`}
              >
                <Icon className="h-4 w-4" />
              </button>
            );
          })}
        </div>

        <div className="mx-1.5 h-5 w-px bg-white/10" />

        {/* Color Swatches (preventDefault keeps live inline text focused when recoloring) */}
        <div className="flex items-center gap-1.5" aria-label="Color picker">
          {COLOR_SWATCHES.map((swatch) => {
            const active = color.toLowerCase() === swatch.value.toLowerCase();
            return (
              <button
                key={swatch.value}
                type="button"
                title={swatch.name}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onSelectColor(swatch.value)}
                className={`flex h-5 w-5 items-center justify-center rounded-full transition-transform ${
                  active
                    ? "scale-110 ring-2 ring-sky-400 ring-offset-2 ring-offset-[#141720]"
                    : "hover:scale-110"
                }`}
              >
                <span
                  className="h-4 w-4 rounded-full border border-white/25"
                  style={{ backgroundColor: swatch.value }}
                />
              </button>
            );
          })}
        </div>

        <div className="mx-1.5 h-5 w-px bg-white/10" />

        {/* Contextual Size Control: S / M / L / XL for Text, Stroke Width Dots for Shapes/Blur */}
        {isTextContext ? (
          <div
            className="flex items-center gap-0.5 rounded-lg border border-white/8 bg-zinc-900/80 p-0.5"
            aria-label="Text size"
          >
            {TEXT_SIZE_PRESETS.map((preset) => {
              const active = Math.abs(textSize - preset.fontSize) <= 2;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={`Text size ${preset.label} (${preset.fontSize}px) — or drag text corners to resize freely`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelectTextSize(preset.fontSize)}
                  className={`flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40"
                      : "text-zinc-400 hover:bg-white/6 hover:text-zinc-100"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div
            className="flex items-center gap-0.5 rounded-lg border border-white/8 bg-zinc-900/80 p-0.5"
            aria-label="Stroke width"
          >
            {STROKE_WIDTHS.map((width) => {
              const active = strokeWidth === width;
              const dotSize = Math.min(12, Math.max(4, width + 2));
              return (
                <button
                  key={width}
                  type="button"
                  title={
                    activeTool === "blur"
                      ? `Blur block size ${width}`
                      : `Stroke ${width}px`
                  }
                  onClick={() => onSelectStrokeWidth(width)}
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                    active
                      ? "bg-white/12 text-white"
                      : "text-zinc-400 hover:bg-white/6"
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

        {/* Highlight fill toggle when Rectangle tool is active */}
        {activeTool === "rect" && (
          <button
            type="button"
            title="Toggle subtle highlight fill inside rectangle"
            onClick={onToggleRectHighlight}
            className={`ml-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
              rectHighlight
                ? "border-sky-400/40 bg-sky-500/20 text-sky-300"
                : "border-white/10 bg-zinc-900/80 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Highlight
          </button>
        )}

        <div className="mx-1.5 h-5 w-px bg-white/10" />

        {/* Undo / Redo / Delete */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={`Undo (${modKey}Z)`}
            disabled={!canUndo}
            onClick={onUndo}
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-white/8 disabled:pointer-events-none disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={`Redo (${modKey}Shift+Z)`}
            disabled={!canRedo}
            onClick={onRedo}
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-300 transition-colors hover:bg-white/8 disabled:pointer-events-none disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          {hasSelection && (
            <button
              type="button"
              title="Delete selected (Delete / Backspace)"
              onClick={onDeleteSelected}
              className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-md text-red-400 transition-colors hover:bg-red-500/15"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Dimensions + Export Actions + Settings */}
      <div className="flex items-center gap-1.5">
        {dimensionsLabel && (
          <span className="hidden rounded-md border border-white/8 bg-zinc-900/70 px-2 py-1 text-[11px] font-medium text-zinc-400 tabular-nums xl:inline-block">
            {dimensionsLabel}
          </span>
        )}

        <button
          type="button"
          disabled={isExporting || !hasImage}
          onClick={onCopy}
          title={`Copy to Clipboard (${modKey}C)`}
          className="flex h-8 items-center gap-1.5 rounded-md bg-sky-500 px-3 text-xs font-semibold text-zinc-950 shadow-sm transition-colors hover:bg-sky-400 disabled:pointer-events-none disabled:opacity-40"
        >
          <Copy className="h-3.5 w-3.5" />
          <span>Copy</span>
        </button>

        <button
          type="button"
          disabled={isExporting || !hasImage}
          onClick={onSave}
          title={`Save as PNG (${modKey}S)`}
          className="flex h-8 items-center gap-1.5 rounded-md border border-white/12 bg-zinc-800/90 px-3 text-xs font-medium text-zinc-100 transition-colors hover:bg-zinc-700/90 disabled:pointer-events-none disabled:opacity-40"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Save</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={`Settings (${modKey},)`}
          className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          title="Close editor (Esc)"
          className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
