import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { save } from "@tauri-apps/plugin-dialog";
import { writeFile } from "@tauri-apps/plugin-fs";
import {
  IconCaptureArea,
  IconCaptureFull,
  IconCaptureScroll,
  KlipprLogoMark,
} from "../components/KlipprIcons";
import {
  closeEditor,
  copyHistoryItem,
  copyTextToClipboard,
  copyToClipboard,
  createPinWindow,
  deleteHistoryItem,
  extractTextFromImage,
  getAppVersion,
  getDiagnosticsInfo,
  getEditorImageBlobUrl,
  getEditorState,
  getSettings,
  listHistory,
  loadHistoryItem,
  openExternalUrl,
  openSaveFolder,
  overwriteHistoryItem,
  promptUpdateDialog,
  revealHistoryItem,
  triggerAreaCapture,
  triggerFullscreenCapture,
  triggerScrollCapture,
  updateSettings,
} from "../lib/ipc";
import {
  checkForLatestRelease,
  installNativeUpdate,
  type UpdateCheckResult,
} from "../lib/updater";
import { useHistory } from "../hooks/useHistory";
import {
  COLOR_SWATCHES,
  DEFAULT_BEAUTIFY,
  type Annotation,
  type BeautifyConfig,
  type CropRect,
  type ExportFormat,
  type RedactMode,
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
  formatShortcutForDisplay,
  isValidThemeMode,
  isValidToolType,
  type AppSettings,
} from "../types/settings";
import {
  AnnotationCanvas,
  type AnnotationCanvasHandle,
} from "./AnnotationCanvas";
import { HistorySidebar } from "./HistorySidebar";
import { OcrModal } from "./OcrModal";
import { OnboardingModal } from "./OnboardingModal";
import { SettingsModal } from "./SettingsModal";
import { StatusBar } from "./StatusBar";
import { StyleBar, type CropAspectRatio } from "./StyleBar";
import { Toast, type ToastMessage } from "./Toast";
import { Toolbar } from "./Toolbar";
import { UpdateModal, type UpdateInstallState } from "./UpdateModal";

const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4] as const;

interface CanvasSnapshot {
  annotations: Annotation[];
  image: HTMLImageElement | null;
  metadata: EditorImageMetadata | null;
  wasCropped: boolean;
}

const EMPTY_SNAPSHOT: CanvasSnapshot = {
  annotations: [],
  image: null,
  metadata: null,
  wasCropped: false,
};

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] ?? dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function buildDefaultFilename(format: ExportFormat = "png"): string {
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
  const ext = format === "jpeg" ? "jpg" : format;
  return `Klippr-${stamp}.${ext}`;
}

function replaceExtension(filename: string, format: ExportFormat): string {
  const ext = format === "jpeg" ? "jpg" : format;
  return filename.replace(/\.[^.]+$/, `.${ext}`);
}

function makeAspectCropRect(
  imgW: number,
  imgH: number,
  aspect: CropAspectRatio,
): CropRect {
  const inset = 0.06;
  const maxW = Math.max(24, Math.round(imgW * (1 - inset * 2)));
  const maxH = Math.max(24, Math.round(imgH * (1 - inset * 2)));

  if (aspect === "free") {
    return {
      x: Math.round((imgW - maxW) / 2),
      y: Math.round((imgH - maxH) / 2),
      width: maxW,
      height: maxH,
    };
  }

  const ratio = aspect === "16:9" ? 16 / 9 : aspect === "4:3" ? 4 / 3 : 1;

  let w = maxW;
  let h = Math.round(w / ratio);
  if (h > maxH) {
    h = maxH;
    w = Math.round(h * ratio);
  }

  return {
    x: Math.max(0, Math.round((imgW - w) / 2)),
    y: Math.max(0, Math.round((imgH - h) / 2)),
    width: Math.max(24, Math.min(imgW, w)),
    height: Math.max(24, Math.min(imgH, h)),
  };
}

export const EditorApp: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState<string>("0.4.1");
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(
    null,
  );
  const [isCheckingUpdates, setIsCheckingUpdates] = useState(false);
  const [updateInstallState, setUpdateInstallState] =
    useState<UpdateInstallState>({
      active: false,
      percent: null,
      stage: "downloading",
      error: null,
    });

  const [activeTool, setActiveTool] = useState<ToolType>("arrow");
  const [color, setColor] = useState<string>(COLOR_SWATCHES[0].value);
  const [strokeWidth, setStrokeWidth] = useState<number>(4);
  const [textSize, setTextSize] = useState<number>(20);
  const [textBadge, setTextBadge] = useState<boolean>(false);
  const [rectHighlight, setRectHighlight] = useState<boolean>(false);
  const [redactMode, setRedactMode] = useState<RedactMode>("mosaic");
  const [nextStepNumber, setNextStepNumber] = useState<number>(1);
  const [beautify, setBeautify] = useState<BeautifyConfig>(DEFAULT_BEAUTIFY);
  const [zoom, setZoom] = useState<number | null>(null);
  const [effectiveZoomPercent, setEffectiveZoomPercent] = useState<number>(100);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspectRatio>("free");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isEditingText, setIsEditingText] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [isRunningOcr, setIsRunningOcr] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Unified Undo/Redo history covering BOTH annotations and Post-Capture Crop!
  const {
    state: canvasState,
    set: setCanvasState,
    undo,
    redo,
    reset: resetHistory,
    canUndo,
    canRedo,
  } = useHistory<CanvasSnapshot>(EMPTY_SNAPSHOT);

  const annotations = canvasState.annotations;
  const baseImage = canvasState.image;
  const metadata = canvasState.metadata;
  const wasCropped = canvasState.wasCropped;

  const setAnnotations = useCallback(
    (updater: Annotation[] | ((prev: Annotation[]) => Annotation[])) => {
      setCanvasState((prev) => ({
        ...prev,
        annotations:
          typeof updater === "function" ? updater(prev.annotations) : updater,
      }));
    },
    [setCanvasState],
  );

  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const prevToolBeforeCropRef = useRef<ToolType>("arrow");
  const canvasRef = useRef<AnnotationCanvasHandle | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const activeCaptureIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const closeAfterCopyTimerRef = useRef<number | null>(null);

  const isMac =
    typeof navigator !== "undefined" &&
    navigator.platform.toUpperCase().includes("MAC");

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
      }, 2200);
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
    async (patch: Partial<AppSettings>): Promise<string | null> => {
      const prev = settingsRef.current;
      const next: AppSettings = { ...prev, ...patch };
      settingsRef.current = next;
      setSettings(next);
      try {
        const persisted = await updateSettings(next);
        settingsRef.current = persisted;
        setSettings(persisted);
        return null;
      } catch (err) {
        settingsRef.current = prev;
        setSettings(prev);
        const msg = typeof err === "string" ? err : String(err);
        showToast(msg, "error");
        return msg;
      }
    },
    [showToast],
  );

  const refreshHistory = useCallback(async () => {
    try {
      const items = await listHistory(60);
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
      setSelectedId(null);
      setNextStepNumber(1);
      setZoom(null);
      setCropRect(null);
      setBeautify((prev) => ({ ...prev, enabled: false }));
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
          resetHistory({
            annotations: [],
            image: img,
            metadata: meta,
            wasCropped: false,
          });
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
        if (result.updateAvailable) {
          // Signed in-app update: show our native 1-click UpdateModal with progress bar!
          if (result.nativeUpdate) {
            setUpdateInstallState({
              active: false,
              percent: null,
              stage: "downloading",
              error: null,
            });
            setIsUpdateModalOpen(true);
            const win = getCurrentWindow();
            void win.unminimize().catch(() => {});
            void win.show().catch(() => {});
            void win.setFocus().catch(() => {});
          } else {
            // Fallback when latest.json isn't published yet: prompt download dialog.
            await promptUpdateDialog({
              currentVersion: result.currentVersion,
              latestVersion: result.latestVersion,
              downloadUrl: result.downloadUrl,
              isUpToDate: false,
            });
          }
        } else if (interactive) {
          await promptUpdateDialog({
            currentVersion: result.currentVersion,
            latestVersion: result.latestVersion,
            downloadUrl: result.downloadUrl,
            isUpToDate: true,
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

  const handleInstallNativeUpdate = useCallback(async () => {
    const native = updateResult?.nativeUpdate;
    if (!native || updateInstallState.active) return;

    setIsSettingsOpen(false);
    setIsUpdateModalOpen(true);
    setUpdateInstallState({
      active: true,
      percent: 0,
      stage: "downloading",
      error: null,
    });

    try {
      await installNativeUpdate(native, (percent, stage) => {
        setUpdateInstallState({
          active: true,
          percent,
          stage,
          error: null,
        });
      });
    } catch (err) {
      console.error("[klippr] in-app update install failed:", err);
      setUpdateInstallState({
        active: false,
        percent: null,
        stage: "downloading",
        error:
          typeof err === "string"
            ? err
            : err instanceof Error
              ? err.message
              : "Update installation failed. You can download it manually from the release page.",
      });
    }
  }, [updateInstallState.active, updateResult]);

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    const init = async () => {
      const version = await getAppVersion().catch(() => "0.4.1");
      if (mounted) {
        setAppVersion(version);
      }

      const loaded = await getSettings().catch(() => null);
      if (mounted && loaded) {
        settingsRef.current = loaded;
        setSettings(loaded);
        applyToolSettings(loaded);
        if (!loaded.hasCompletedOnboarding) {
          setIsOnboardingOpen(true);
        }
        if (loaded.checkUpdatesOnLaunch) {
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
      if (tool === "crop") {
        if (!baseImage) return;
        if (activeTool !== "crop") {
          prevToolBeforeCropRef.current = activeTool;
        }
        setSelectedId(null);
        setCropAspect("free");
        setCropRect(
          makeAspectCropRect(
            baseImage.naturalWidth || baseImage.width,
            baseImage.naturalHeight || baseImage.height,
            "free",
          ),
        );
        setActiveTool("crop");
        return;
      }

      setCropRect(null);
      setActiveTool(tool);
      if (tool !== "select") {
        setSelectedId(null);
      }
      if (settingsRef.current.rememberLastTool && isValidToolType(tool)) {
        void patchSettings({ lastTool: tool });
      }
    },
    [activeTool, baseImage, patchSettings],
  );

  const handleSelectCropAspect = useCallback(
    (aspect: CropAspectRatio) => {
      setCropAspect(aspect);
      if (!baseImage) return;
      setCropRect(
        makeAspectCropRect(
          baseImage.naturalWidth || baseImage.width,
          baseImage.naturalHeight || baseImage.height,
          aspect,
        ),
      );
    },
    [baseImage],
  );

  const handleCancelCrop = useCallback(() => {
    setCropRect(null);
    setActiveTool(prevToolBeforeCropRef.current || "arrow");
  }, []);

  // Post-Capture Crop recorded inside Undo/Redo history so Cmd/Ctrl+Z cleanly reverses crops!
  const handleApplyCrop = useCallback(() => {
    if (!baseImage || !metadata || !cropRect) return;
    const cx = Math.max(0, Math.round(cropRect.x));
    const cy = Math.max(0, Math.round(cropRect.y));
    const cw = Math.max(16, Math.round(cropRect.width));
    const ch = Math.max(16, Math.round(cropRect.height));

    const offscreen = document.createElement("canvas");
    offscreen.width = cw;
    offscreen.height = ch;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(baseImage, cx, cy, cw, ch, 0, 0, cw, ch);
    const croppedDataUrl = offscreen.toDataURL("image/png");

    const nextImg = new window.Image();
    nextImg.onload = () => {
      const dpr = Math.max(1, metadata.scaleFactor);
      const nextMeta: EditorImageMetadata = {
        ...metadata,
        physicalWidth: cw,
        physicalHeight: ch,
        logicalWidth: cw / dpr,
        logicalHeight: ch / dpr,
      };

      setCanvasState((prev) => ({
        image: nextImg,
        metadata: nextMeta,
        wasCropped: true,
        annotations: prev.annotations.map((ann) => {
          if (ann.type === "arrow") {
            const [x1, y1, x2, y2] = ann.points;
            return {
              ...ann,
              points: [x1 - cx, y1 - cy, x2 - cx, y2 - cy],
            };
          }
          if (ann.type === "pen" || ann.type === "highlighter") {
            return {
              ...ann,
              points: ann.points.map((v, i) => v - (i % 2 === 0 ? cx : cy)),
            };
          }
          return {
            ...ann,
            x: ann.x - cx,
            y: ann.y - cy,
          };
        }),
      }));

      setCropRect(null);
      setZoom(null);
      setActiveTool(prevToolBeforeCropRef.current || "arrow");
      showToast(`Cropped to ${cw} × ${ch} px (${isMac ? "⌘Z" : "Ctrl+Z"} to undo)`);
    };
    nextImg.src = croppedDataUrl;
  }, [baseImage, cropRect, isMac, metadata, setCanvasState, showToast]);

  const handleToggleRectHighlight = useCallback(() => {
    setRectHighlight((prev) => {
      const next = !prev;
      if (settingsRef.current.rememberLastTool) {
        void patchSettings({ lastRectHighlight: next });
      }
      if (selectedId) {
        setAnnotations((items) =>
          items.map((item) =>
            item.id === selectedId &&
            (item.type === "rect" || item.type === "ellipse")
              ? {
                  ...item,
                  fill: next ? `${item.stroke}26` : "transparent",
                }
              : item,
          ),
        );
      }
      return next;
    });
  }, [patchSettings, selectedId, setAnnotations]);

  const handleSelectRedactMode = useCallback(
    (nextMode: RedactMode) => {
      setRedactMode(nextMode);
      if (selectedId) {
        setAnnotations((items) =>
          items.map((item) =>
            item.id === selectedId && item.type === "blur"
              ? { ...item, mode: nextMode }
              : item,
          ),
        );
      }
    },
    [selectedId, setAnnotations],
  );

  const handleToggleTextBadge = useCallback(() => {
    setTextBadge((prev) => {
      const next = !prev;
      if (selectedId) {
        setAnnotations((items) =>
          items.map((item) =>
            item.id === selectedId && item.type === "text"
              ? { ...item, badge: next }
              : item,
          ),
        );
      }
      return next;
    });
  }, [selectedId, setAnnotations]);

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
        void patchSettings({ lastTextSize: nextLogicalSize });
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
        void patchSettings({ lastColor: nextColor });
      }
      if (!selectedId) return;
      setAnnotations((prev) =>
        prev.map((item) => {
          if (item.id !== selectedId) return item;
          if (
            item.type === "arrow" ||
            item.type === "pen" ||
            item.type === "highlighter"
          ) {
            return { ...item, stroke: nextColor };
          }
          if (item.type === "rect" || item.type === "ellipse") {
            const hasFill = item.fill !== "transparent";
            return {
              ...item,
              stroke: nextColor,
              fill: hasFill ? `${nextColor}26` : "transparent",
            };
          }
          if (item.type === "text" || item.type === "step") {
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
        void patchSettings({ lastStrokeWidth: nextWidth });
      }
      if (!selectedId || !metadata) return;
      const dpr = Math.max(1, metadata.scaleFactor);
      const scaled = Math.max(1, Math.round(nextWidth * dpr));
      setAnnotations((prev) =>
        prev.map((item) => {
          if (item.id !== selectedId) return item;
          if (
            item.type === "arrow" ||
            item.type === "rect" ||
            item.type === "ellipse" ||
            item.type === "pen"
          ) {
            return { ...item, strokeWidth: scaled };
          }
          if (item.type === "highlighter") {
            return { ...item, strokeWidth: Math.round(scaled * 3.8) };
          }
          if (item.type === "blur") {
            return {
              ...item,
              pixelSize: Math.round((10 + nextWidth * 2) * dpr),
            };
          }
          return item;
        }),
      );
    },
    [metadata, patchSettings, selectedId, setAnnotations],
  );

  // Zoom controls
  const handleZoomIn = useCallback(() => {
    setZoom((current) => {
      const base = current ?? effectiveZoomPercent / 100;
      const next = ZOOM_STEPS.find((z) => z > base + 0.05);
      return next ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
    });
  }, [effectiveZoomPercent]);

  const handleZoomOut = useCallback(() => {
    setZoom((current) => {
      const base = current ?? effectiveZoomPercent / 100;
      const reversed = [...ZOOM_STEPS].reverse();
      const next = reversed.find((z) => z < base - 0.05);
      return next ?? ZOOM_STEPS[0];
    });
  }, [effectiveZoomPercent]);

  const handleWheelZoom = useCallback(
    (deltaY: number) => {
      if (deltaY < 0) handleZoomIn();
      else if (deltaY > 0) handleZoomOut();
    },
    [handleZoomIn, handleZoomOut],
  );

  const handleClose = useCallback(async () => {
    if (closeAfterCopyTimerRef.current !== null) {
      window.clearTimeout(closeAfterCopyTimerRef.current);
      closeAfterCopyTimerRef.current = null;
    }
    setIsSettingsOpen(false);
    setOcrText(null);
    setSelectedId(null);
    setCropRect(null);
    resetHistory(EMPTY_SNAPSHOT);
    activeCaptureIdRef.current = null;
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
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

      if (
        (annotations.length > 0 || beautify.enabled || wasCropped) &&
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
    beautify.enabled,
    handleClose,
    isExporting,
    metadata?.filename,
    metadata?.scaleFactor,
    showToast,
    wasCropped,
  ]);

  const handleSave = useCallback(
    async (format: ExportFormat = "png") => {
      if (!canvasRef.current || isExporting) return;
      canvasRef.current.commitPendingText();
      setIsExporting(true);
      try {
        const dataUrl = canvasRef.current.exportImageDataUrl(format, 0.92);
        if (!dataUrl) {
          showToast("Nothing to save yet", "error");
          return;
        }

        const filterMeta =
          format === "jpeg"
            ? { name: "JPEG Image", extensions: ["jpg", "jpeg"] }
            : format === "webp"
              ? { name: "WebP Image", extensions: ["webp"] }
              : { name: "PNG Image", extensions: ["png"] };

        const defaultName = metadata?.filename
          ? replaceExtension(metadata.filename, format)
          : buildDefaultFilename(format);

        const filePath = await save({
          title: `Save Screenshot (${format.toUpperCase()})`,
          defaultPath: defaultName,
          filters: [filterMeta],
        });

        if (!filePath) return;

        const bytes = dataUrlToUint8Array(dataUrl);
        await writeFile(filePath, bytes);
        showToast(`Saved ${format.toUpperCase()}`);
      } catch (err) {
        console.error("[klippr] save image failed:", err);
        showToast(`Failed to save ${format.toUpperCase()}`, "error");
      } finally {
        setIsExporting(false);
      }
    },
    [isExporting, metadata?.filename, showToast],
  );

  const handleRunOcr = useCallback(async () => {
    if (!canvasRef.current || isRunningOcr) return;
    setIsRunningOcr(true);
    try {
      const dataUrl = canvasRef.current.exportBaseForOcrDataUrl();
      if (!dataUrl) {
        showToast("Nothing to scan", "error");
        return;
      }
      const extracted = await extractTextFromImage(dataUrl);
      const trimmed = extracted.trim();
      if (!trimmed) {
        showToast("No readable text found", "error");
        return;
      }
      await copyTextToClipboard(trimmed);
      setOcrText(trimmed);
    } catch (err) {
      console.error("[klippr] OCR failed:", err);
      showToast(typeof err === "string" ? err : "OCR failed", "error");
    } finally {
      setIsRunningOcr(false);
    }
  }, [isRunningOcr, showToast]);

  const handlePin = useCallback(async () => {
    if (!canvasRef.current || !metadata || isExporting) return;
    canvasRef.current.commitPendingText();
    setIsExporting(true);
    try {
      const dataUrl = canvasRef.current.exportPngDataUrl();
      if (!dataUrl) return;
      const extraPad = beautify.enabled ? beautify.padding * 2 : 0;
      await createPinWindow({
        pngBase64: dataUrl,
        logicalWidth: metadata.logicalWidth + extraPad,
        logicalHeight: metadata.logicalHeight + extraPad,
        scaleFactor: metadata.scaleFactor,
      });
      showToast("Pinned floating on screen");
    } catch (err) {
      console.error("[klippr] create_pin_window failed:", err);
      showToast("Failed to pin screenshot", "error");
    } finally {
      setIsExporting(false);
    }
  }, [beautify.enabled, beautify.padding, isExporting, metadata, showToast]);

  const handleTriggerAreaCapture = useCallback(() => {
    void triggerAreaCapture().catch((err) => {
      console.error("[klippr] trigger_area_capture failed:", err);
      showToast(typeof err === "string" ? err : "Capture failed", "error");
    });
  }, [showToast]);

  const handleTriggerScrollCapture = useCallback(() => {
    void triggerScrollCapture().catch((err) => {
      console.error("[klippr] trigger_scroll_capture failed:", err);
      showToast(typeof err === "string" ? err : "Scroll capture failed", "error");
    });
  }, [showToast]);

  const handleTriggerFullscreenCapture = useCallback(() => {
    void triggerFullscreenCapture().catch((err) => {
      console.error("[klippr] trigger_fullscreen_capture failed:", err);
      showToast(typeof err === "string" ? err : "Fullscreen capture failed", "error");
    });
  }, [showToast]);

  const handleCompleteOnboarding = useCallback(() => {
    setIsOnboardingOpen(false);
    if (!settingsRef.current.hasCompletedOnboarding) {
      void patchSettings({ hasCompletedOnboarding: true });
    }
  }, [patchSettings]);

  const handleCompleteOnboardingAndCapture = useCallback(() => {
    handleCompleteOnboarding();
    handleTriggerAreaCapture();
  }, [handleCompleteOnboarding, handleTriggerAreaCapture]);

  const handleCopyDiagnostics = useCallback(async () => {
    try {
      const info = await getDiagnosticsInfo();
      await copyTextToClipboard(info);
      showToast("Copied privacy-safe diagnostics");
    } catch (err) {
      console.error("[klippr] copy diagnostics failed:", err);
      showToast("Failed to copy diagnostics", "error");
    }
  }, [showToast]);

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

  const handleRevealHistoryItem = useCallback(
    (filename: string) => {
      void revealHistoryItem(filename).catch((err) => {
        console.error("[klippr] reveal_history_item failed:", err);
        showToast("Failed to reveal file", "error");
      });
    },
    [showToast],
  );

  const handleDeleteHistoryItem = useCallback(
    async (filename: string) => {
      try {
        await deleteHistoryItem(filename);
        if (metadata?.filename === filename) {
          resetHistory(EMPTY_SNAPSHOT);
          activeCaptureIdRef.current = null;
        }
        void refreshHistory();
      } catch (err) {
        console.error("[klippr] delete_history_item failed:", err);
        showToast("Failed to delete screenshot", "error");
      }
    },
    [metadata?.filename, refreshHistory, resetHistory, showToast],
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

      if (isOnboardingOpen || isUpdateModalOpen || ocrText !== null) {
        return;
      }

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

      if (activeTool === "crop") {
        if (event.key === "Escape") {
          event.preventDefault();
          handleCancelCrop();
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          handleApplyCrop();
          return;
        }
      }

      if (event.key === "Escape") {
        event.preventDefault();
        void handleClose();
        return;
      }

      if (isMod && (event.key === "=" || event.key === "+")) {
        event.preventDefault();
        handleZoomIn();
        return;
      }

      if (isMod && event.key === "-") {
        event.preventDefault();
        handleZoomOut();
        return;
      }

      if (isMod && event.key === "0") {
        event.preventDefault();
        setZoom((z) => (z === null ? 1 : null));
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
        void handleSave("png");
        return;
      }

      if (isMod && key === "p") {
        event.preventDefault();
        void handlePin();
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
        else if (key === "e" || key === "4") handleSelectTool("ellipse");
        else if (key === "p" || key === "5") handleSelectTool("pen");
        else if (key === "h" || key === "6") handleSelectTool("highlighter");
        else if (key === "n" || key === "7") handleSelectTool("step");
        else if (key === "t" || key === "8") handleSelectTool("text");
        else if (key === "b" || key === "9") handleSelectTool("blur");
        else if (key === "c" || key === "0") handleSelectTool("crop");
        else if (key === "g" && baseImage) {
          setBeautify((prev) => ({ ...prev, enabled: !prev.enabled }));
        } else if (key === "o" && baseImage) {
          void handleRunOcr();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeTool,
    annotations,
    baseImage,
    handleApplyCrop,
    handleCancelCrop,
    handleClose,
    handleCopy,
    handleDeleteSelected,
    handlePin,
    handleRunOcr,
    handleSave,
    handleSelectTool,
    handleZoomIn,
    handleZoomOut,
    isEditingText,
    isOnboardingOpen,
    isSettingsOpen,
    isUpdateModalOpen,
    ocrText,
    redo,
    selectedId,
    undo,
  ]);

  const selectedAnnotation =
    annotations.find((item) => item.id === selectedId) ?? null;

  const activeLogicalTextSize =
    selectedAnnotation?.type === "text" && metadata
      ? Math.round(selectedAnnotation.fontSize / Math.max(1, metadata.scaleFactor))
      : textSize;

  const activeColor =
    selectedAnnotation?.type === "text" || selectedAnnotation?.type === "step"
      ? selectedAnnotation.fill
      : selectedAnnotation && "stroke" in selectedAnnotation
        ? selectedAnnotation.stroke
        : color;

  const activeTextBadge =
    selectedAnnotation?.type === "text" ? !!selectedAnnotation.badge : textBadge;

  const activeRedactMode: RedactMode =
    selectedAnnotation?.type === "blur"
      ? selectedAnnotation.mode ?? "mosaic"
      : redactMode;

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#090c13] dark:text-zinc-100">
      <Toolbar
        showSidebar={settings.showSidebar}
        onToggleSidebar={() =>
          void patchSettings({ showSidebar: !settings.showSidebar })
        }
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        beautifyEnabled={beautify.enabled}
        onToggleBeautify={() =>
          setBeautify((prev) => ({ ...prev, enabled: !prev.enabled }))
        }
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={undo}
        onRedo={redo}
        hasSelection={selectedId !== null}
        onDeleteSelected={handleDeleteSelected}
        onRunOcr={() => void handleRunOcr()}
        isRunningOcr={isRunningOcr}
        onPin={() => void handlePin()}
        onCopy={() => void handleCopy()}
        onSave={(format) => void handleSave(format)}
        onTriggerAreaCapture={handleTriggerAreaCapture}
        onTriggerScrollCapture={handleTriggerScrollCapture}
        onTriggerFullscreenCapture={handleTriggerFullscreenCapture}
        areaShortcut={settings.areaShortcut}
        scrollShortcut={settings.scrollShortcut}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onClose={() => void handleClose()}
        isExporting={isExporting}
        hasImage={baseImage !== null}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {settings.showSidebar && (
          <HistorySidebar
            items={historyItems}
            activeFilename={metadata?.filename ?? null}
            onSelectItem={(filename) => void handleSelectHistoryItem(filename)}
            onCopyItem={(filename) => void handleCopyHistoryItem(filename)}
            onRevealItem={handleRevealHistoryItem}
            onDeleteItem={(filename) => void handleDeleteHistoryItem(filename)}
            onNewCapture={handleTriggerAreaCapture}
            onOpenFolder={handleOpenFolder}
            onCloseOverlay={() => void patchSettings({ showSidebar: false })}
          />
        )}

        {baseImage && metadata ? (
          <AnnotationCanvas
            ref={canvasRef}
            baseImage={baseImage}
            scaleFactor={metadata.scaleFactor}
            activeTool={activeTool}
            color={activeColor}
            strokeWidth={strokeWidth}
            textSize={activeLogicalTextSize}
            textBadge={activeTextBadge}
            rectHighlight={rectHighlight}
            redactMode={activeRedactMode}
            nextStepNumber={nextStepNumber}
            onStepPlaced={() => setNextStepNumber((n) => n + 1)}
            beautify={beautify}
            zoom={zoom}
            onEffectiveZoomChange={setEffectiveZoomPercent}
            onWheelZoom={handleWheelZoom}
            cropRect={cropRect}
            cropAspect={cropAspect}
            onCropRectChange={setCropRect}
            annotations={annotations}
            selectedId={selectedId}
            onSelectId={setSelectedId}
            onAddAnnotation={handleAddAnnotation}
            onUpdateAnnotation={handleUpdateAnnotation}
            onDeleteAnnotation={handleDeleteAnnotation}
            onEditingTextChange={setIsEditingText}
          />
        ) : (
          /* Signature Branded Klippr Empty State with One-Click Capture Launchers */
          <div
            className="flex flex-1 flex-col items-center justify-center p-6 select-none"
            style={{
              backgroundImage:
                "radial-gradient(var(--canvas-dot) 1px, transparent 0)",
              backgroundSize: "20px 20px",
            }}
          >
            <div className="flex max-w-md flex-col items-center text-center">
              <div className="relative mb-4">
                <div className="absolute -inset-4 rounded-full bg-sky-500/18 blur-xl dark:bg-sky-400/15" />
                <KlipprLogoMark className="relative h-14 w-14 drop-shadow-lg" />
              </div>

              <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
                Capture something sharp
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
                Start a fresh capture below or pick a recent screenshot from the
                sidebar.
              </p>

              <div className="mt-6 grid w-full grid-cols-1 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={handleTriggerAreaCapture}
                  className="klippr-press group flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3.5 text-center shadow-xs hover:border-sky-400/60 hover:bg-sky-500/5 dark:border-white/10 dark:bg-[#131826]/90 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/10"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-sky-500/15 group-hover:text-sky-600 dark:bg-white/6 dark:text-zinc-200 dark:group-hover:text-sky-300">
                    <IconCaptureArea className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Area Capture
                  </span>
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/8 dark:text-zinc-400">
                    {formatShortcutForDisplay(settings.areaShortcut, isMac)}
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerScrollCapture}
                  className="klippr-press group flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3.5 text-center shadow-xs hover:border-sky-400/60 hover:bg-sky-500/5 dark:border-white/10 dark:bg-[#131826]/90 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/10"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-sky-500/15 group-hover:text-sky-600 dark:bg-white/6 dark:text-zinc-200 dark:group-hover:text-sky-300">
                    <IconCaptureScroll className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Scrolling Snip
                  </span>
                  <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/8 dark:text-zinc-400">
                    {formatShortcutForDisplay(settings.scrollShortcut, isMac)}
                  </kbd>
                </button>

                <button
                  type="button"
                  onClick={handleTriggerFullscreenCapture}
                  className="klippr-press group flex flex-col items-center gap-2 rounded-xl border border-slate-200 bg-white/95 p-3.5 text-center shadow-xs hover:border-sky-400/60 hover:bg-sky-500/5 dark:border-white/10 dark:bg-[#131826]/90 dark:hover:border-sky-400/50 dark:hover:bg-sky-500/10"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-sky-500/15 group-hover:text-sky-600 dark:bg-white/6 dark:text-zinc-200 dark:group-hover:text-sky-300">
                    <IconCaptureFull className="h-5 w-5" />
                  </span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-zinc-100">
                    Fullscreen
                  </span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-white/8 dark:text-zinc-400">
                    Instant
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Contextual Floating Style / Crop / Beautify Pill */}
        <StyleBar
          hasImage={baseImage !== null}
          activeTool={activeTool}
          selectedAnnotationType={selectedAnnotation?.type ?? null}
          color={activeColor}
          onSelectColor={handleSelectColor}
          strokeWidth={strokeWidth}
          onSelectStrokeWidth={handleSelectStrokeWidth}
          textSize={activeLogicalTextSize}
          onSelectTextSize={handleSelectTextSize}
          textBadge={activeTextBadge}
          onToggleTextBadge={handleToggleTextBadge}
          rectHighlight={rectHighlight}
          onToggleRectHighlight={handleToggleRectHighlight}
          redactMode={activeRedactMode}
          onSelectRedactMode={handleSelectRedactMode}
          nextStepNumber={nextStepNumber}
          onResetStepNumber={() => setNextStepNumber(1)}
          beautify={beautify}
          onChangeBeautify={(patch) =>
            setBeautify((prev) => ({ ...prev, ...patch }))
          }
          cropRect={cropRect}
          cropAspect={cropAspect}
          onSelectCropAspect={handleSelectCropAspect}
          onApplyCrop={handleApplyCrop}
          onCancelCrop={handleCancelCrop}
        />
      </div>

      <StatusBar
        physicalWidth={metadata?.physicalWidth ?? null}
        physicalHeight={metadata?.physicalHeight ?? null}
        scaleFactor={metadata?.scaleFactor ?? 1}
        activeTool={activeTool}
        beautifyEnabled={beautify.enabled}
        zoom={zoom}
        effectiveZoomPercent={effectiveZoomPercent}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomResetFit={() => setZoom(null)}
        onZoomActual={() => setZoom(1)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        appVersion={appVersion}
        updateResult={updateResult}
        isCheckingUpdates={isCheckingUpdates}
        isInstallingUpdate={updateInstallState.active}
        onCheckUpdates={() => void runUpdateCheck(true)}
        onInstallUpdate={() => void handleInstallNativeUpdate()}
        onDownloadUpdate={(url) => {
          void openExternalUrl(url).catch((err) => {
            console.error("[klippr] open_external_url failed:", err);
            showToast("Failed to open download URL", "error");
          });
        }}
        onUpdate={(patch) => patchSettings(patch)}
        onOpenFolder={handleOpenFolder}
        onCopyDiagnostics={() => void handleCopyDiagnostics()}
        onShowOnboarding={() => {
          setIsSettingsOpen(false);
          setIsOnboardingOpen(true);
        }}
        onClose={() => setIsSettingsOpen(false)}
      />

      <UpdateModal
        isOpen={isUpdateModalOpen}
        updateResult={updateResult}
        installState={updateInstallState}
        onInstallNow={() => void handleInstallNativeUpdate()}
        onDownloadManual={(url) => {
          void openExternalUrl(url).catch((err) => {
            console.error("[klippr] open_external_url failed:", err);
            showToast("Failed to open download URL", "error");
          });
        }}
        onClose={() => setIsUpdateModalOpen(false)}
      />

      <OnboardingModal
        isOpen={isOnboardingOpen}
        settings={settings}
        onUpdateSettings={patchSettings}
        onCompleteAndCapture={handleCompleteOnboardingAndCapture}
        onComplete={handleCompleteOnboarding}
      />

      <OcrModal
        text={ocrText}
        onCopyText={async (txt) => {
          await copyTextToClipboard(txt);
          showToast("Copied recognized text");
        }}
        onClose={() => setOcrText(null)}
      />

      <Toast toast={toast} />
    </div>
  );
};
