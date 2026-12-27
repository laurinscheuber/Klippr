import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  Copy,
  Download,
  Loader2,
  PanelLeft,
  Plus,
  Redo2,
  Settings,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  IconArrow,
  IconBeautify,
  IconCaptureArea,
  IconCaptureFull,
  IconCaptureScroll,
  IconCrop,
  IconEllipse,
  IconHighlighter,
  IconMosaicBlur,
  IconOcr,
  IconPen,
  IconPin,
  IconRect,
  IconSelect,
  IconStepCounter,
  IconText,
  KlipprLogoMark,
  type KlipprIconProps,
} from "../components/KlipprIcons";
import type { ExportFormat, ToolType } from "../types/annotations";
import { formatShortcutForDisplay } from "../types/settings";

interface ToolbarProps {
  showSidebar: boolean;
  onToggleSidebar: () => void;
  activeTool: ToolType;
  onSelectTool: (tool: ToolType) => void;
  beautifyEnabled: boolean;
  onToggleBeautify: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
  onRunOcr: () => void;
  isRunningOcr: boolean;
  onPin: () => void;
  onCopy: () => void;
  onSave: (format?: ExportFormat) => void;
  onTriggerAreaCapture: () => void;
  onTriggerScrollCapture: () => void;
  onTriggerFullscreenCapture: () => void;
  areaShortcut: string;
  scrollShortcut: string;
  onOpenSettings: () => void;
  onClose: () => void;
  isExporting: boolean;
  hasImage: boolean;
}

interface ToolButtonDef {
  id: ToolType;
  label: string;
  shortcut: string;
  icon: React.FC<KlipprIconProps>;
}

const TOOL_BUTTONS: readonly ToolButtonDef[] = [
  { id: "select", label: "Select & Move", shortcut: "V", icon: IconSelect },
  { id: "arrow", label: "Arrow", shortcut: "A", icon: IconArrow },
  { id: "rect", label: "Rectangle / Highlight", shortcut: "R", icon: IconRect },
  { id: "ellipse", label: "Circle / Ellipse", shortcut: "E", icon: IconEllipse },
  { id: "pen", label: "Freehand Pen", shortcut: "P", icon: IconPen },
  {
    id: "highlighter",
    label: "Highlighter Marker",
    shortcut: "H",
    icon: IconHighlighter,
  },
  {
    id: "step",
    label: "Step Counter (1, 2, 3…)",
    shortcut: "N",
    icon: IconStepCounter,
  },
  {
    id: "text",
    label: "Text (click to type or edit)",
    shortcut: "T",
    icon: IconText,
  },
  {
    id: "blur",
    label: "Blur / Redact (Mosaic or Solid)",
    shortcut: "B",
    icon: IconMosaicBlur,
  },
  { id: "crop", label: "Crop Image", shortcut: "C", icon: IconCrop },
];

export const Toolbar: React.FC<ToolbarProps> = ({
  showSidebar,
  onToggleSidebar,
  activeTool,
  onSelectTool,
  beautifyEnabled,
  onToggleBeautify,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  hasSelection,
  onDeleteSelected,
  onRunOcr,
  isRunningOcr,
  onPin,
  onCopy,
  onSave,
  onTriggerAreaCapture,
  onTriggerScrollCapture,
  onTriggerFullscreenCapture,
  areaShortcut,
  scrollShortcut,
  onOpenSettings,
  onClose,
  isExporting,
  hasImage,
}) => {
  const [captureMenuOpen, setCaptureMenuOpen] = useState(false);
  const [saveMenuOpen, setSaveMenuOpen] = useState(false);
  const captureMenuRef = useRef<HTMLDivElement | null>(null);
  const saveMenuRef = useRef<HTMLDivElement | null>(null);

  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");
  const modKey = isMac ? "⌘" : "Ctrl+";

  useEffect(() => {
    if (!captureMenuOpen && !saveMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        captureMenuOpen &&
        captureMenuRef.current &&
        !captureMenuRef.current.contains(e.target as Node)
      ) {
        setCaptureMenuOpen(false);
      }
      if (
        saveMenuOpen &&
        saveMenuRef.current &&
        !saveMenuRef.current.contains(e.target as Node)
      ) {
        setSaveMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setCaptureMenuOpen(false);
        setSaveMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [captureMenuOpen, saveMenuOpen]);

  return (
    <header
      role="toolbar"
      aria-label="Klippr editor toolbar"
      className="relative z-40 flex h-13 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2.5 backdrop-blur-xl select-none sm:px-3 dark:border-white/10 dark:bg-[#121622]/96"
    >
      {/* Left: Klippr Brand Mark + Sidebar Toggle + New Capture Dropdown */}
      <div
        role="group"
        aria-label="Navigation and new capture"
        className="flex shrink-0 items-center gap-1.5"
      >
        <div
          className="hidden items-center gap-1.5 pr-0.5 sm:flex"
          title="Klippr"
        >
          <KlipprLogoMark className="h-6 w-6 shrink-0" />
        </div>

        <button
          type="button"
          aria-pressed={showSidebar}
          aria-label={showSidebar ? "Hide recent captures" : "Show recent captures"}
          title={showSidebar ? "Hide recent captures" : "Show recent captures"}
          onClick={onToggleSidebar}
          className={`klippr-press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
            showSidebar
              ? "bg-slate-200/80 text-slate-900 dark:bg-white/10 dark:text-zinc-100"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/6 dark:hover:text-zinc-100"
          }`}
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <div ref={captureMenuRef} className="relative">
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={captureMenuOpen}
            title="New capture"
            onClick={() => setCaptureMenuOpen((prev) => !prev)}
            className="klippr-press flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-100/80 px-2 text-xs font-medium text-slate-700 hover:border-sky-400/50 hover:bg-sky-500/8 hover:text-sky-700 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:border-sky-400/40 dark:hover:bg-sky-500/12 dark:hover:text-sky-300"
          >
            <Plus className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400" />
            <span className="hidden lg:inline">New</span>
            <ChevronDown className="h-3 w-3 opacity-60" />
          </button>

          {captureMenuOpen && (
            <div
              role="menu"
              aria-label="New capture options"
              className="animate-pill-pop absolute left-0 top-10 z-50 w-56 rounded-xl border border-slate-200 bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/12 dark:bg-[#141926]/98"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaptureMenuOpen(false);
                  onTriggerAreaCapture();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span className="flex items-center gap-2">
                  <IconCaptureArea className="h-4 w-4 text-slate-600 dark:text-zinc-300" />
                  Capture Area
                </span>
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/8 dark:text-zinc-400">
                  {formatShortcutForDisplay(areaShortcut, isMac)}
                </kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaptureMenuOpen(false);
                  onTriggerScrollCapture();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span className="flex items-center gap-2">
                  <IconCaptureScroll className="h-4 w-4 text-slate-600 dark:text-zinc-300" />
                  Scrolling Snip
                </span>
                <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/8 dark:text-zinc-400">
                  {formatShortcutForDisplay(scrollShortcut, isMac)}
                </kbd>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setCaptureMenuOpen(false);
                  onTriggerFullscreenCapture();
                }}
                className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span className="flex items-center gap-2">
                  <IconCaptureFull className="h-4 w-4 text-slate-600 dark:text-zinc-300" />
                  Capture Fullscreen
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center: Custom Klippr Duotone Tool Dock + History Controls */}
      <div className="no-scrollbar flex min-w-0 flex-1 items-center justify-center gap-1.5 overflow-x-auto py-1">
        <div
          role="group"
          aria-label="Annotation tools"
          className="flex shrink-0 items-center gap-0.5 rounded-xl border border-slate-200/90 bg-slate-100/85 p-0.5 dark:border-white/10 dark:bg-[#0c101a]/90"
        >
          {TOOL_BUTTONS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            const disabled = !hasImage && tool.id === "crop";
            return (
              <button
                key={tool.id}
                type="button"
                disabled={disabled}
                aria-pressed={active}
                aria-label={`${tool.label} (${tool.shortcut})`}
                title={`${tool.label} (${tool.shortcut})`}
                onClick={() => onSelectTool(tool.id)}
                className={`klippr-press flex h-8 w-8 items-center justify-center rounded-lg transition-colors disabled:pointer-events-none disabled:opacity-35 ${
                  active
                    ? "bg-white text-sky-600 shadow-xs ring-1 ring-sky-500/45 dark:bg-sky-500/18 dark:text-sky-300 dark:shadow-none dark:ring-sky-400/45"
                    : "text-slate-500 hover:bg-white/80 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/6 dark:hover:text-zinc-100"
                }`}
              >
                <Icon className="h-[17px] w-[17px]" active={active} />
              </button>
            );
          })}
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px shrink-0 bg-slate-200 dark:bg-white/10"
        />

        {/* Undo / Redo / Delete */}
        <div
          role="group"
          aria-label="Edit history"
          className="flex shrink-0 items-center gap-0.5"
        >
          <button
            type="button"
            aria-label={`Undo (${modKey}Z)`}
            title={`Undo (${modKey}Z)`}
            disabled={!canUndo}
            onClick={onUndo}
            className="klippr-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/8"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            aria-label={`Redo (${modKey}Shift+Z)`}
            title={`Redo (${modKey}Shift+Z)`}
            disabled={!canRedo}
            onClick={onRedo}
            className="klippr-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:pointer-events-none disabled:opacity-30 dark:text-zinc-300 dark:hover:bg-white/8"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          {hasSelection && (
            <button
              type="button"
              aria-label="Delete selected annotation"
              title="Delete selected (Delete / Backspace)"
              onClick={onDeleteSelected}
              className="klippr-press ml-0.5 flex h-8 w-8 items-center justify-center rounded-lg text-red-500 hover:bg-red-500/12 dark:text-red-400 dark:hover:bg-red-500/15"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Power Actions (Beautify, OCR, Pin) + Export + Settings */}
      <div
        role="group"
        aria-label="Export and actions"
        className="flex shrink-0 items-center gap-1 sm:gap-1.5"
      >
        <div className="flex items-center gap-0.5 rounded-lg border border-slate-200/80 bg-slate-100/70 p-0.5 dark:border-white/8 dark:bg-white/4">
          <button
            type="button"
            disabled={!hasImage}
            aria-pressed={beautifyEnabled}
            aria-label="Toggle Beautify backdrop frame"
            title="Beautify Backdrop & Shadow (G)"
            onClick={onToggleBeautify}
            className={`klippr-press flex h-7 w-7 items-center justify-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-35 ${
              beautifyEnabled
                ? "bg-white text-sky-600 shadow-xs ring-1 ring-sky-500/40 dark:bg-sky-500/20 dark:text-sky-300 dark:shadow-none dark:ring-sky-400/40"
                : "text-slate-500 hover:bg-white hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
            }`}
          >
            <IconBeautify className="h-4 w-4" active={beautifyEnabled} />
          </button>

          <button
            type="button"
            disabled={!hasImage || isRunningOcr}
            aria-label="Extract text from image (OCR)"
            title="Copy Text from Screenshot (OCR · O)"
            onClick={onRunOcr}
            className="klippr-press flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            {isRunningOcr ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500 dark:text-sky-400" />
            ) : (
              <IconOcr className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            disabled={!hasImage || isExporting}
            aria-label="Pin screenshot floating on screen"
            title={`Pin Floating on Screen (${modKey}P)`}
            onClick={onPin}
            className="klippr-press flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white hover:text-slate-900 disabled:pointer-events-none disabled:opacity-35 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            <IconPin className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={isExporting || !hasImage}
          onClick={onCopy}
          title={`Copy to Clipboard (${modKey}C)`}
          className="klippr-press flex h-8 items-center gap-1.5 rounded-lg bg-sky-500 px-2.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.3)] hover:bg-sky-600 disabled:pointer-events-none disabled:opacity-40 sm:px-3 dark:bg-sky-400 dark:text-slate-950 dark:shadow-[0_2px_12px_rgba(56,189,248,0.28)] dark:hover:bg-sky-300"
        >
          <Copy className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Copy</span>
        </button>

        {/* Split Save Button: PNG default + JPEG / WebP format picker */}
        <div ref={saveMenuRef} className="relative flex items-center">
          <button
            type="button"
            disabled={isExporting || !hasImage}
            onClick={() => onSave("png")}
            title={`Save as PNG (${modKey}S)`}
            className="klippr-press flex h-8 items-center gap-1.5 rounded-l-lg border border-r-0 border-slate-200 bg-slate-100 pl-2 pr-1.5 text-xs font-medium text-slate-800 hover:bg-slate-200/80 disabled:pointer-events-none disabled:opacity-40 sm:pl-2.5 dark:border-white/12 dark:bg-zinc-800/90 dark:text-zinc-100 dark:hover:bg-zinc-700/90"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden xl:inline">Save</span>
          </button>
          <button
            type="button"
            disabled={isExporting || !hasImage}
            aria-haspopup="menu"
            aria-expanded={saveMenuOpen}
            aria-label="Export format options"
            title="Save as PNG, JPEG, or WebP"
            onClick={() => setSaveMenuOpen((prev) => !prev)}
            className="klippr-press flex h-8 w-5 items-center justify-center rounded-r-lg border border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-40 dark:border-white/12 dark:bg-zinc-800/90 dark:text-zinc-400 dark:hover:bg-zinc-700/90 dark:hover:text-zinc-100"
          >
            <ChevronDown className="h-3 w-3" />
          </button>

          {saveMenuOpen && (
            <div
              role="menu"
              aria-label="Export format"
              className="animate-pill-pop absolute right-0 top-10 z-50 w-44 rounded-xl border border-slate-200 bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-white/12 dark:bg-[#141926]/98"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSaveMenuOpen(false);
                  onSave("png");
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span>Save as PNG</span>
                <span className="text-[10px] text-slate-400">Lossless</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSaveMenuOpen(false);
                  onSave("jpeg");
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span>Save as JPEG</span>
                <span className="text-[10px] text-slate-400">Small</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setSaveMenuOpen(false);
                  onSave("webp");
                }}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-zinc-100 dark:hover:bg-white/8"
              >
                <span>Save as WebP</span>
                <span className="text-[10px] text-slate-400">Modern</span>
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label={`Settings (${modKey},)`}
          title={`Settings (${modKey},)`}
          className="klippr-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close editor (Esc)"
          title="Close editor (Esc)"
          className="klippr-press flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
