import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import {
  closeEditor,
  copyHistoryItem,
  copyToClipboard,
  deleteHistoryItem,
  getAppVersion,
  getEditorImageBlobUrl,
  getEditorState,
  getSettings,
  listHistory,
  loadHistoryItem,
  openExternalUrl,
  openSaveFolder,
  overwriteHistoryItem,
  promptUpdateDialog,
  updateSettings,
} from "../lib/ipc";
import {
  checkForLatestRelease,
  type UpdateCheckResult,
} from "../lib/updater";
import { useHistory } from "../hooks/useHistory";
import {
  COLOR_SWATCHES,
  type Annotation,
  type ToolType,
} from "../types/annotations";
import {
  EVENT_EDITOR_CHECK_UPDATES,
  EVENT_EDITOR_IMAGE_READY,
  EVENT_EDITOR_OPEN_SETTINGS,
  EVENT_HISTORY_UPDATED,
  EVENT_SETTINGS_UPDATED,
  type EditorImageMetadata,
  type HistoryItem,
} from "../types/capture";
import {
  DEFAULT_SETTINGS,
  isValidThemeMode,
  isValidToolType,
  type AppSettings,
} from "../types/settings";
import {
  AnnotationCanvas,
  type AnnotationCanvasHandle,
} from "./AnnotationCanvas";
import { HistorySidebar } from "./HistorySidebar";
import { SettingsModal } from "./SettingsModal";
import { Toast, type ToastMessage } from "./Toast";
import { Toolbar } from "./Toolbar";

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildDefaultFilename(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    "-",
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join("");
  return `Klippr-${stamp}.png`;
}

export const EditorApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [appVersion, setAppVersion] = useState<string>("0.2.0");
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(
    null,
  );
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);

  const [metadata, setMetadata] = useState<EditorImageMetadata | null>(null);
  const [baseImage, setBaseImage] = useState<HTMLImageElement | null>(null);
  const [activeTool, setActiveTool] = useState<ToolType>("arrow");
  const [color, setColor] = useState<string>(COLOR_SWATCHES[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [textSize, setTextSize] = useState<number>(20);
  const [rectHighlight, setRectHighlight] = useState<boolean>(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isEditingText, setIsEditingText] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const {
    state: annotations,
    set: setAnnotations,
    undo,
    redo,
    reset: resetHistory,
    canUndo,
    canRedo,
  } = useHistory<Annotation[]>([]);

  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const canvasRef = useRef<AnnotationCanvasHandle | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const activeCaptureIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const closeAfterCopyTimerRef = useRef<number | null>(null);

  // Apply Light / Dark / System theme to document root dynamically.
  useEffect(() => {
    const mode = isValidThemeMode(settings.theme) ? settings.theme : "dark";
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const syncClass = () => {
      const useDark = mode === "dark" || (mode === "system" && media.matches);
      root.classList.toggle("dark", useDark);
    };

    syncClass();
    if (mode === "system") {
      media.addEventListener("change", syncClass);
      return () => media.removeEventListener("change", syncClass);
    }
    return undefined;
  }, [settings.theme]);

  const showToast = useCallback(
    (text: string, variant: "success" | "error" = "success") => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, variant });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 2000);
    },
    [],
  );

  const applyToolSettings = useCallback((loaded: AppSettings) => {
    if (!loaded.rememberLastTool) return;
    if (isValidToolType(loaded.lastTool)) {
      setActiveTool(loaded.lastTool);
    }
    if (loaded.lastColor) {
      setColor(loaded.lastColor);
    }
    if (loaded.lastStrokeWidth > 0) {
      setStrokeWidth(loaded.lastStrokeWidth);
    }
    if (loaded.lastTextSize > 0) {
      setTextSize(loaded.lastTextSize);
    }
    setRectHighlight(loaded.lastRectHighlight);
  }, []);

  const patchSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      const next: AppSettings = { ...settingsRef.current, ...patch };
      settingsRef.current = next;
      setSettings(next);
      void updateSettings(next).catch((err) => {
        console.error("[klippr] update_settings failed:", err);
      });
    },
    [],
  );

  const refreshHistory = useCallback(async () => {
    try {
      const items = await listHistory(40);
      setHistoryItems(items);
    } catch (err) {
      console.error("[klippr] list_history failed:", err);
    }
  }, []);

  const loadEditorCapture = useCallback(
    async (meta: EditorImageMetadata) => {
      if (activeCaptureIdRef.current === meta.captureId && blobUrlRef.current) {
        return;
      }
      activeCaptureIdRef.current = meta.captureId;
      setMetadata(meta);
      setSelectedId(null);
      resetHistory([]);
      applyToolSettings(settingsRef.current);

      try {
        const url = await getEditorImageBlobUrl();
        if (activeCaptureIdRef.current !== meta.captureId) {
          URL.revokeObjectURL(url);
          return;
        }

        const img = new window.Image();
        img.decoding = "async";
        img.onload = () => {
          if (blobUrlRef.current) {
            URL.revokeObjectURL(blobUrlRef.current);
          }
          blobUrlRef.current = url;
          setBaseImage(img);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          showToast("Failed to decode screenshot image", "error");
        };
        img.src = url;
      } catch (err) {
        console.error("[klippr] failed to fetch editor image:", err);
        showToast("Failed to load screenshot", "error");
      }

      void refreshHistory();
    },
    [applyToolSettings, refreshHistory, resetHistory, showToast],
  );

  const runUpdateCheck = useCallback(
    async (interactive: boolean) => {
      setIsCheckingUpdates(true);
      try {
        const result = await checkForLatestRelease();
        setUpdateResult(result);
        if (result.updateAvailable || interactive) {
          await promptUpdateDialog({
            currentVersion: result.currentVersion,
            latestVersion: result.latestVersion,
            downloadUrl: result.downloadUrl,
            isUpToDate: !result.updateAvailable,
          });
        }
      } catch (err) {
        console.error("[klippr] update check failed:", err);
        if (interactive) {
          showToast("Could not check for updates", "error");
        }
      } finally {
        setIsCheckingUpdates(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    const init = async () => {
      const version = await getAppVersion().catch(() => "0.2.0");
      if (mounted) {
        setAppVersion(version);
      }

      // Load persisted settings first so initial tool & sidebar state match user preference.
      const loaded = await getSettings().catch(() => null);
      if (mounted && loaded) {
        settingsRef.current = loaded;
        setSettings(loaded);
        applyToolSettings(loaded);
        if (loaded.checkUpdatesOnLaunch) {
          // Run silent background update check shortly after launch.
          window.setTimeout(() => {
            if (mounted) {
              void runUpdateCheck(false);
            }
          }, 4000);
        }
      }

      unlisteners.push(
        await listen<EditorImageMetadata>(EVENT_EDITOR_IMAGE_READY, (event) => {
          if (mounted) {
            void loadEditorCapture(event.payload);
          }
        }),
      );

      unlisteners.push(
        await listen(EVENT_HISTORY_UPDATED, () => {
          if (mounted) {
            void refreshHistory();
          }
        }),
      );

      unlisteners.push(
        await listen<AppSettings>(EVENT_SETTINGS_UPDATED, (event) => {
          if (mounted) {
            settingsRef.current = event.payload;
            setSettings(event.payload);
          }
        }),
      );

      unlisteners.push(
        await listen(EVENT_EDITOR_OPEN_SETTINGS, () => {
          if (mounted) {
            setIsSettingsOpen(true);
          }
        }),
      );

      unlisteners.push(
        await listen(EVENT_EDITOR_CHECK_UPDATES, () => {
          if (mounted) {
            void runUpdateCheck(true);
          }
        }),
      );

      void refreshHistory();

      const existing = await getEditorState().catch(() => null);
      if (mounted && existing) {
        void loadEditorCapture(existing);
      }
    };

    void init();

    return () => {
      mounted = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (closeAfterCopyTimerRef.current !== null) {
        window.clearTimeout(closeAfterCopyTimerRef.current);
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [applyToolSettings, loadEditorCapture, refreshHistory, runUpdateCheck]);

  const handleSelectTool = useCallback(
    (tool: ToolType) => {
      setActiveTool(tool);
      if (tool !== "select") {
        setSelectedId(null);
      }
      if (settingsRef.current.rememberLastTool) {
        patchSettings({ lastTool: tool });
      }
    },
    [patchSettings],
  );

  const handleToggleRectHighlight = useCallback(() => {
    setRectHighlight((prev) => {
      const next = !prev;
      if (settingsRef.current.rememberLastTool) {
        patchSettings({ lastRectHighlight: next });
      }
      return next;
    });
  }, [patchSettings]);

  const handleAddAnnotation = useCallback(
    (annotation: Annotation) => {
      setAnnotations((prev) => [...prev, annotation]);
    },
    [setAnnotations],
  );

  const handleUpdateAnnotation = useCallback(
    (updated: Annotation) => {
      setAnnotations((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    },
    [setAnnotations],
  );

  const handleDeleteAnnotation = useCallback(
    (id: string) => {
      setAnnotations((prev) => prev.filter((item) => item.id !== id));
      setSelectedId((prev) => (prev === id ? null : prev));
    },
    [setAnnotations],
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    handleDeleteAnnotation(selectedId);
  }, [handleDeleteAnnotation, selectedId]);

  const handleSelectTextSize = useCallback(
    (nextLogicalSize: number) => {
      setTextSize(nextLogicalSize);
      if (settingsRef.current.rememberLastTool) {
        patchSettings({ lastTextSize: nextLogicalSize });
      }
      if (!selectedId || !metadata) return;
      const dpr = Math.max(1, metadata.scaleFactor);
      const scaledFont = Math.max(10, Math.round(nextLogicalSize * dpr));
      setAnnotations((prev) =>
        prev.map((item) =>
          item.id === selectedId && item.type === "text"
            ? { ...item, fontSize: scaledFont }
            : item,
        ),
      );
    },
    [metadata, patchSettings, selectedId, setAnnotations],
  );

  const handleSelectColor = useCallback(
    (nextColor: string) => {
      setColor(nextColor);
      if (settingsRef.current.rememberLastTool) {
        patchSettings({ lastColor: nextColor });
      }
      if (!selectedId) return;
      setAnnotations((prev) =>
        prev.map((item) => {
          if (item.id !== selectedId) return item;
          if (item.type === "arrow") {
            return { ...item, stroke: nextColor };
          }
          if (item.type === "rect") {
            const hasFill = item.fill !== "transparent";
            return {
              ...item,
              stroke: nextColor,
              fill: hasFill ? `${nextColor}26` : "transparent",
            };
          }
          if (item.type === "text") {
            return { ...item, fill: nextColor };
          }
          return item;
        }),
      );
    },
    [patchSettings, selectedId, setAnnotations],
  );

  const handleSelectStrokeWidth = useCallback(
    (nextWidth: number) => {
      setStrokeWidth(nextWidth);
      if (settingsRef.current.rememberLastTool) {
        patchSettings({ lastStrokeWidth: nextWidth });
      }
      if (!selectedId || !metadata) return;
      const dpr = Math.max(1, metadata.scaleFactor);
      const scaled = Math.max(1, Math.round(nextWidth * dpr));
      setAnnotations((prev) =>
        prev.map((item) => {
          if (item.id !== selectedId) return item;
          if (item.type === "arrow" || item.type === "rect") {
            return { ...item, strokeWidth: scaled };
          }
          if (item.type === "blur") {
            return {
              ...item,
              pixelSize: Math.round((8 + nextWidth * 1.5) * dpr),
            };
          }
          return item;
        }),
      );
    },
    [metadata, patchSettings, selectedId, setAnnotations],
  );

  const handleClose = useCallback(async () => {
    if (closeAfterCopyTimerRef.current !== null) {
      window.clearTimeout(closeAfterCopyTimerRef.current);
      closeAfterCopyTimerRef.current = null;
    }
    setIsSettingsOpen(false);
    setSelectedId(null);
    resetHistory([]);
    activeCaptureIdRef.current = null;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    setBaseImage(null);
    setMetadata(null);
    await closeEditor().catch((err) => {
      console.error("[klippr] close_editor failed:", err);
    });
  }, [resetHistory]);

  const handleCopy = useCallback(async () => {
    if (!canvasRef.current || isExporting) return;
    canvasRef.current.commitPendingText();
    setIsExporting(true);
    try {
      const dataUrl = canvasRef.current.exportPngDataUrl();
      if (!dataUrl) {
        showToast("Nothing to copy yet", "error");
        return;
      }
      await copyToClipboard(dataUrl, metadata?.scaleFactor);

      // Keep the auto-saved file in sync when user annotated/redacted it.
      if (
        annotations.length > 0 &&
        metadata?.filename &&
        settingsRef.current.autoSave
      ) {
        void overwriteHistoryItem(metadata.filename, dataUrl).catch((err) => {
          console.error("[klippr] failed to update saved screenshot:", err);
        });
      }

      showToast("Copied to clipboard");

      if (settingsRef.current.closeOnCopy) {
        closeAfterCopyTimerRef.current = window.setTimeout(() => {
          closeAfterCopyTimerRef.current = null;
          void handleClose();
        }, 220);
      }
    } catch (err) {
      console.error("[klippr] copy_to_clipboard failed:", err);
      showToast("Failed to copy to clipboard", "error");
    } finally {
      setIsExporting(false);
    }
  }, [
    annotations.length,
    handleClose,
    isExporting,
    metadata?.filename,
    metadata?.scaleFactor,
    showToast,
  ]);

  const handleSave = useCallback(async () => {
    if (!canvasRef.current || isExporting) return;
    canvasRef.current.commitPendingText();
    setIsExporting(true);
    try {
      const dataUrl = canvasRef.current.exportPngDataUrl();
      if (!dataUrl) {
        showToast("Nothing to save yet", "error");
        return;
      }

      const filePath = await save({
        title: "Save Screenshot",
        defaultPath: metadata?.filename ?? buildDefaultFilename(),
        filters: [{ name: "PNG Image", extensions: ["png"] }],
      });

      if (!filePath) return;

      const bytes = dataUrlToUint8Array(dataUrl);
      await writeFile(filePath, bytes);
      showToast("Saved PNG");
    } catch (err) {
      console.error("[klippr] save PNG failed:", err);
      showToast("Failed to save PNG", "error");
    } finally {
      setIsExporting(false);
    }
  }, [isExporting, metadata?.filename, showToast]);

  const handleSelectHistoryItem = useCallback(
    async (filename: string) => {
      try {
        const meta = await loadHistoryItem(filename);
        await loadEditorCapture(meta);
      } catch (err) {
        console.error("[klippr] load_history_item failed:", err);
        showToast("Failed to open screenshot", "error");
      }
    },
    [loadEditorCapture, showToast],
  );

  const handleCopyHistoryItem = useCallback(
    async (filename: string) => {
      try {
        await copyHistoryItem(filename);
        showToast("Copied to clipboard");
      } catch (err) {
        console.error("[klippr] copy_history_item failed:", err);
        showToast("Failed to copy screenshot", "error");
      }
    },
    [showToast],
  );

  const handleDeleteHistoryItem = useCallback(
    async (filename: string) => {
      try {
        await deleteHistoryItem(filename);
        if (metadata?.filename === filename) {
          setMetadata(null);
          setBaseImage(null);
          activeCaptureIdRef.current = null;
        }
        void refreshHistory();
      } catch (err) {
        console.error("[klippr] delete_history_item failed:", err);
        showToast("Failed to delete screenshot", "error");
      }
    },
    [metadata?.filename, refreshHistory, showToast],
  );

  const handleOpenFolder = useCallback(() => {
    void openSaveFolder().catch((err) => {
      console.error("[klippr] open_save_folder failed:", err);
      showToast("Failed to open folder", "error");
    });
  }, [showToast]);

  // Global keyboard shortcuts inside the Editor window.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isMod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();

      if (isSettingsOpen) {
        if (event.key === "Escape") {
          event.preventDefault();
          setIsSettingsOpen(false);
        }
        return;
      }

      if (isEditingText) {
        return;
      }

      if (isMod && key === ",") {
        event.preventDefault();
        setIsSettingsOpen(true);
        return;
      }

      if (event.key === "Escape") {
        event.preventDefault();
        void handleClose();
        return;
      }

      if (isMod && key === "z") {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }

      if (isMod && key === "y") {
        event.preventDefault();
        redo();
        return;
      }

      if (isMod && key === "c") {
        event.preventDefault();
        void handleCopy();
        return;
      }

      if (isMod && key === "s") {
        event.preventDefault();
        void handleSave();
        return;
      }

      if (event.key === "Enter" && selectedId) {
        const selected = annotations.find((a) => a.id === selectedId);
        if (selected?.type === "text") {
          event.preventDefault();
          canvasRef.current?.startEditingSelectedText();
          return;
        }
      }

      if (
        (event.key === "Delete" || event.key === "Backspace") &&
        selectedId
      ) {
        event.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (!isMod && !event.altKey) {
        if (key === "v" || key === "1") handleSelectTool("select");
        else if (key === "a" || key === "2") handleSelectTool("arrow");
        else if (key === "r" || key === "3") handleSelectTool("rect");
        else if (key === "t" || key === "4") handleSelectTool("text");
        else if (key === "b" || key === "5") handleSelectTool("blur");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    annotations,
    handleClose,
    handleCopy,
    handleDeleteSelected,
    handleSave,
    handleSelectTool,
    isEditingText,
    isSettingsOpen,
    redo,
    selectedId,
    undo,
  ]);

  const selectedAnnotation =
    annotations.find((item) => item.id === selectedId) ?? null;

  // Keep toolbar text size indicator synced when user selects or corner-resizes a text node.
  const activeLogicalTextSize =
    selectedAnnotation?.type === "text" && metadata
      ? Math.round(selectedAnnotation.fontSize / Math.max(1, metadata.scaleFactor))
      : textSize;

  const dimensionsLabel = metadata
    ? `${metadata.physicalWidth} × ${metadata.physicalHeight} px`
    : null;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0f1117] dark:text-zinc-100">
      <Toolbar
        showSidebar={settings.showSidebar}
        onToggleSidebar={() =>
          patchSettings({ showSidebar: !settings.showSidebar })
        }
        activeTool={activeTool}
        selectedAnnotationType={selectedAnnotation?.type ?? null}
        onSelectTool={handleSelectTool}
        color={
          selectedAnnotation?.type === "text"
            ? selectedAnnotation.fill
            : color
        }
        onSelectColor={handleSelectColor}
        strokeWidth={strokeWidth}
        onSelectStrokeWidth={handleSelectStrokeWidth}
        textSize={activeLogicalTextSize}
        onSelectTextSize={handleSelectTextSize}
        rectHighlight={rectHighlight}
        onToggleRectHighlight={handleToggleRectHighlight}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        hasSelection={selectedId !== null}
        onDeleteSelected={handleDeleteSelected}
        onCopy={() => void handleCopy()}
        onSave={() => void handleSave()}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onClose={() => void handleClose()}
        isExporting={isExporting}
        hasImage={baseImage !== null}
        dimensionsLabel={dimensionsLabel}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {settings.showSidebar && (
          <HistorySidebar
            items={historyItems}
            activeFilename={metadata?.filename ?? null}
            onSelectItem={(filename) => void handleSelectHistoryItem(filename)}
            onCopyItem={(filename) => void handleCopyHistoryItem(filename)}
            onDeleteItem={(filename) => void handleDeleteHistoryItem(filename)}
            onOpenFolder={handleOpenFolder}
            onCloseOverlay={() => patchSettings({ showSidebar: false })}
          />
        )}

        {baseImage && metadata ? (
          <AnnotationCanvas
            ref={canvasRef}
            baseImage={baseImage}
            scaleFactor={metadata.scaleFactor}
            activeTool={activeTool}
            color={color}
            strokeWidth={strokeWidth}
            textSize={textSize}
            rectHighlight={rectHighlight}
            annotations={annotations}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            onAddAnnotation={handleAddAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onEditingTextChange={setIsEditingText}
          />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 text-center text-slate-500 dark:text-zinc-500">
            <p className="text-sm font-medium text-slate-700 dark:text-zinc-400">
              No screenshot open
            </p>
            <p className="text-xs text-slate-500 dark:text-zinc-500">
              Press Cmd/Ctrl+Shift+2 to capture or pick a recent image from the
              left
            </p>
          </div>
        )}
      </div>

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        appVersion={appVersion}
        updateResult={updateResult}
        isCheckingUpdates={isCheckingUpdates}
        onCheckUpdates={() => void runUpdateCheck(true)}
        onDownloadUpdate={(url) => {
          void openExternalUrl(url).catch((err) => {
            console.error("[klippr] open_external_url failed:", err);
            showToast("Failed to open download URL", "error");
          });
        }}
        onUpdate={patchSettings}
        onOpenFolder={handleOpenFolder}
        onClose={() => setIsSettingsOpen(false)}
      />

      <Toast toast={toast} />
    </div>
  );
};
