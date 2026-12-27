import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { KlipprReticleIcon } from "../components/KlipprIcons";
import {
  beginScrollingCapture,
  cancelCapture,
  copyTextToClipboard,
  cropImage,
  getCaptureImageBlobUrl,
  getCaptureState,
  getSettings,
} from "../lib/ipc";
import {
  EVENT_OVERLAY_CAPTURE_READY,
  EVENT_OVERLAY_CLEAR,
  EVENT_SETTINGS_UPDATED,
  type CaptureMetadata,
  type WindowRect,
} from "../types/capture";
import type { AppSettings } from "../types/settings";

interface Point {
  x: number;
  y: number;
}

interface SelectionRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const MIN_SELECTION_PX = 4;
const LOUPE_GRID = 11; // 11x11 odd pixel grid -> exact center pixel
const LOUPE_CELL = 10; // 110x110 canvas

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => n.toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export const OverlayApp: React.FC = () => {
  const [capture, setCapture] = useState<CaptureMetadata | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [instantCopyMode, setInstantCopyMode] = useState(false);
  const [windowSnapActive, setWindowSnapActive] = useState(false);
  const [copiedHexBanner, setCopiedHexBanner] = useState<string | null>(null);

  // Refs for zero-lag 120fps GPU-composited crosshair, loupe & selection updates.
  const captureRef = useRef<CaptureMetadata | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const activeCaptureIdRef = useRef<number | null>(null);
  const imgElRef = useRef<HTMLImageElement | null>(null);

  const dragStartRef = useRef<Point | null>(null);
  const currentRectRef = useRef<SelectionRect | null>(null);
  const lastPointerRef = useRef<Point | null>(null);
  const spaceHeldRef = useRef(false);
  const windowSnapRef = useRef(false);
  const snappedWindowRef = useRef<WindowRect | null>(null);
  const loupeEnabledRef = useRef(true);
  const currentHexRef = useRef<string>("#38BDF8");
  const isSubmittingRef = useRef(false);

  // Tiny offscreen 1x1 sampler canvas so we never allocate per-frame ImageData
  const samplerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const samplerCtxRef = useRef<CanvasRenderingContext2D | null>(null);

  // Direct DOM refs
  const hLineRef = useRef<HTMLDivElement | null>(null);
  const vLineRef = useRef<HTMLDivElement | null>(null);
  const idleVeilRef = useRef<HTMLDivElement | null>(null);
  const hintPillRef = useRef<HTMLDivElement | null>(null);

  const selGroupRef = useRef<HTMLDivElement | null>(null);
  const maskTopRef = useRef<HTMLDivElement | null>(null);
  const maskBottomRef = useRef<HTMLDivElement | null>(null);
  const maskLeftRef = useRef<HTMLDivElement | null>(null);
  const maskRightRef = useRef<HTMLDivElement | null>(null);
  const selBorderRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const badgeTextRef = useRef<HTMLSpanElement | null>(null);
  const badgeWindowRef = useRef<HTMLSpanElement | null>(null);

  const loupeBoxRef = useRef<HTMLDivElement | null>(null);
  const loupeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loupeSwatchRef = useRef<HTMLSpanElement | null>(null);
  const loupeHexRef = useRef<HTMLSpanElement | null>(null);
  const loupeCoordRef = useRef<HTMLDivElement | null>(null);

  const hideCrosshair = useCallback(() => {
    if (hLineRef.current) hLineRef.current.style.opacity = "0";
    if (vLineRef.current) vLineRef.current.style.opacity = "0";
  }, []);

  const hideLoupe = useCallback(() => {
    if (loupeBoxRef.current) loupeBoxRef.current.style.opacity = "0";
  }, []);

  const hideSelectionDom = useCallback(() => {
    if (selGroupRef.current) selGroupRef.current.style.display = "none";
    if (idleVeilRef.current) idleVeilRef.current.style.display = "block";
    if (hintPillRef.current) hintPillRef.current.style.display = "flex";
    if (badgeWindowRef.current) {
      badgeWindowRef.current.textContent = "";
      badgeWindowRef.current.style.display = "none";
    }
  }, []);

  const clearOverlayState = useCallback(() => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
    activeCaptureIdRef.current = null;
    captureRef.current = null;
    dragStartRef.current = null;
    currentRectRef.current = null;
    lastPointerRef.current = null;
    spaceHeldRef.current = false;
    windowSnapRef.current = false;
    snappedWindowRef.current = null;
    isSubmittingRef.current = false;
    hideCrosshair();
    hideLoupe();
    hideSelectionDom();
    setWindowSnapActive(false);
    setCopiedHexBanner(null);
    setImageUrl(null);
    setIsImageLoaded(false);
    setCapture(null);
  }, [hideCrosshair, hideLoupe, hideSelectionDom]);

  const loadCapture = useCallback(
    async (meta: CaptureMetadata) => {
      if (activeCaptureIdRef.current === meta.captureId && imageUrlRef.current) {
        return;
      }
      activeCaptureIdRef.current = meta.captureId;
      captureRef.current = meta;
      dragStartRef.current = null;
      currentRectRef.current = null;
      spaceHeldRef.current = false;
      windowSnapRef.current = false;
      snappedWindowRef.current = null;
      isSubmittingRef.current = false;
      hideCrosshair();
      hideLoupe();
      hideSelectionDom();
      setWindowSnapActive(false);
      setCopiedHexBanner(null);
      setIsImageLoaded(false);
      setCapture(meta);

      try {
        const url = await getCaptureImageBlobUrl();
        if (activeCaptureIdRef.current !== meta.captureId) {
          URL.revokeObjectURL(url);
          return;
        }
        if (imageUrlRef.current) {
          URL.revokeObjectURL(imageUrlRef.current);
        }
        imageUrlRef.current = url;
        setImageUrl(url);
      } catch (err) {
        console.error("[klippr] failed to load captured screen image:", err);
        await cancelCapture().catch(() => {});
      }
    },
    [hideCrosshair, hideLoupe, hideSelectionDom],
  );

  useEffect(() => {
    // Initialize lightweight 1x1 sampler canvas once.
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    samplerCanvasRef.current = c;
    samplerCtxRef.current = c.getContext("2d", { willReadFrequently: true });
  }, []);

  useEffect(() => {
    let mounted = true;
    const unlisteners: Array<() => void> = [];

    const init = async () => {
      const unlistenReady = await listen<CaptureMetadata>(
        EVENT_OVERLAY_CAPTURE_READY,
        (event) => {
          if (mounted) {
            void loadCapture(event.payload);
          }
        },
      );
      unlisteners.push(unlistenReady);

      const unlistenClear = await listen(EVENT_OVERLAY_CLEAR, () => {
        if (mounted) {
          clearOverlayState();
        }
      });
      unlisteners.push(unlistenClear);

      const unlistenSettings = await listen<AppSettings>(
        EVENT_SETTINGS_UPDATED,
        (event) => {
          if (mounted) {
            setInstantCopyMode(event.payload.instantCopySkipEditor);
          }
        },
      );
      unlisteners.push(unlistenSettings);

      const currentSettings = await getSettings().catch(() => null);
      if (mounted && currentSettings) {
        setInstantCopyMode(currentSettings.instantCopySkipEditor);
      }

      const existing = await getCaptureState().catch(() => null);
      if (mounted && existing) {
        void loadCapture(existing);
      }
    };

    void init();

    return () => {
      mounted = false;
      for (const unlisten of unlisteners) {
        unlisten();
      }
      if (imageUrlRef.current) {
        URL.revokeObjectURL(imageUrlRef.current);
        imageUrlRef.current = null;
      }
    };
  }, [clearOverlayState, loadCapture]);

  const handleCancel = useCallback(async () => {
    if (isSubmittingRef.current) return;
    clearOverlayState();
    await cancelCapture().catch((err) => {
      console.error("[klippr] cancel_capture failed:", err);
    });
  }, [clearOverlayState]);

  const computeRect = useCallback(
    (start: Point, current: Point, lockSquare: boolean): SelectionRect => {
      let dx = current.x - start.x;
      let dy = current.y - start.y;

      if (lockSquare) {
        const size = Math.max(Math.abs(dx), Math.abs(dy));
        dx = Math.sign(dx || 1) * size;
        dy = Math.sign(dy || 1) * size;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const endX = Math.min(Math.max(start.x + dx, 0), vw);
      const endY = Math.min(Math.max(start.y + dy, 0), vh);

      return {
        x: Math.min(start.x, endX),
        y: Math.min(start.y, endY),
        width: Math.abs(endX - start.x),
        height: Math.abs(endY - start.y),
      };
    },
    [],
  );

  // Direct GPU DOM update for selection cutout, Klippr viewfinder brackets & badge — zero React re-renders.
  const paintSelectionDom = useCallback(
    (rect: SelectionRect, windowLabel?: string) => {
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const cap = captureRef.current;
      const scaleX = cap ? cap.physicalWidth / vw : window.devicePixelRatio || 1;
      const scaleY = cap ? cap.physicalHeight / vh : window.devicePixelRatio || 1;

      if (selGroupRef.current) selGroupRef.current.style.display = "block";
      if (idleVeilRef.current) idleVeilRef.current.style.display = "none";
      if (hintPillRef.current && !windowLabel) {
        hintPillRef.current.style.display = "none";
      }

      const bottom = rect.y + rect.height;
      const right = rect.x + rect.width;

      if (maskTopRef.current) {
        maskTopRef.current.style.height = `${rect.y}px`;
      }
      if (maskBottomRef.current) {
        maskBottomRef.current.style.transform = `translate3d(0, ${bottom}px, 0)`;
        maskBottomRef.current.style.height = `${Math.max(0, vh - bottom)}px`;
      }
      if (maskLeftRef.current) {
        maskLeftRef.current.style.transform = `translate3d(0, ${rect.y}px, 0)`;
        maskLeftRef.current.style.width = `${rect.x}px`;
        maskLeftRef.current.style.height = `${rect.height}px`;
      }
      if (maskRightRef.current) {
        maskRightRef.current.style.transform = `translate3d(${right}px, ${rect.y}px, 0)`;
        maskRightRef.current.style.width = `${Math.max(0, vw - right)}px`;
        maskRightRef.current.style.height = `${rect.height}px`;
      }

      if (selBorderRef.current) {
        selBorderRef.current.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
        selBorderRef.current.style.width = `${rect.width}px`;
        selBorderRef.current.style.height = `${rect.height}px`;
      }

      const physW = Math.max(1, Math.round(rect.width * scaleX));
      const physH = Math.max(1, Math.round(rect.height * scaleY));
      if (badgeTextRef.current) {
        badgeTextRef.current.textContent = `${physW} × ${physH}`;
      }

      if (badgeWindowRef.current) {
        if (windowLabel) {
          badgeWindowRef.current.textContent = windowLabel;
          badgeWindowRef.current.style.display = "inline-block";
        } else {
          badgeWindowRef.current.textContent = "";
          badgeWindowRef.current.style.display = "none";
        }
      }

      if (badgeRef.current) {
        const badgeEstW = windowLabel ? 240 : 124;
        const badgeEstH = 30;
        const placeBelow = rect.y < badgeEstH + 14;
        const badgeTop = placeBelow
          ? Math.min(bottom + 10, vh - badgeEstH - 8)
          : rect.y - badgeEstH - 10;
        const badgeLeft = Math.min(
          Math.max(rect.x, 8),
          Math.max(8, vw - badgeEstW - 8),
        );
        badgeRef.current.style.transform = `translate3d(${badgeLeft}px, ${badgeTop}px, 0)`;
      }
    },
    [],
  );

  // Zero-alloc GPU pixel magnifier & live HEX eyedropper update.
  const updateLoupe = useCallback((clientX: number, clientY: number) => {
    const loupeBox = loupeBoxRef.current;
    const loupeCanvas = loupeCanvasRef.current;
    const img = imgElRef.current;
    const cap = captureRef.current;

    if (
      !loupeEnabledRef.current ||
      windowSnapRef.current ||
      !loupeBox ||
      !loupeCanvas ||
      !img ||
      !img.complete ||
      img.naturalWidth === 0 ||
      !cap
    ) {
      if (loupeBox) loupeBox.style.opacity = "0";
      return;
    }

    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const scaleX = img.naturalWidth / vw;
    const scaleY = img.naturalHeight / vh;
    const px = Math.min(
      img.naturalWidth - 1,
      Math.max(0, Math.floor(clientX * scaleX)),
    );
    const py = Math.min(
      img.naturalHeight - 1,
      Math.max(0, Math.floor(clientY * scaleY)),
    );

    const ctx = loupeCanvas.getContext("2d");
    if (ctx) {
      const half = Math.floor(LOUPE_GRID / 2);
      ctx.fillStyle = "#090c14";
      ctx.fillRect(0, 0, LOUPE_GRID * LOUPE_CELL, LOUPE_GRID * LOUPE_CELL);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        img,
        px - half,
        py - half,
        LOUPE_GRID,
        LOUPE_GRID,
        0,
        0,
        LOUPE_GRID * LOUPE_CELL,
        LOUPE_GRID * LOUPE_CELL,
      );

      // Subtle pixel gridlines
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      for (let i = 1; i < LOUPE_GRID; i++) {
        const pos = i * LOUPE_CELL + 0.5;
        ctx.beginPath();
        ctx.moveTo(pos, 0);
        ctx.lineTo(pos, LOUPE_GRID * LOUPE_CELL);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, pos);
        ctx.lineTo(LOUPE_GRID * LOUPE_CELL, pos);
        ctx.stroke();
      }

      // Signature Klippr cyan target pixel highlight
      const centerPos = half * LOUPE_CELL;
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(centerPos + 0.75, centerPos + 0.75, LOUPE_CELL - 1.5, LOUPE_CELL - 1.5);
    }

    // Read center pixel exact HEX color
    const sCtx = samplerCtxRef.current;
    if (sCtx) {
      sCtx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);
      const pixel = sCtx.getImageData(0, 0, 1, 1).data;
      const hex = rgbToHex(pixel[0], pixel[1], pixel[2]);
      currentHexRef.current = hex;
      if (loupeSwatchRef.current) {
        loupeSwatchRef.current.style.backgroundColor = hex;
      }
      if (loupeHexRef.current) {
        loupeHexRef.current.textContent = hex;
      }
    }

    if (loupeCoordRef.current) {
      loupeCoordRef.current.textContent = `${px}, ${py}`;
    }

    // Smart corner placement so the loupe never clips off-screen or blocks the cursor
    const boxW = 128;
    const boxH = 166;
    const offset = 20;
    const left =
      clientX + offset + boxW > vw - 10
        ? Math.max(10, clientX - offset - boxW)
        : clientX + offset;
    const top =
      clientY + offset + boxH > vh - 10
        ? Math.max(10, clientY - offset - boxH)
        : clientY + offset;

    loupeBox.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    loupeBox.style.opacity = "1";
  }, []);

  const findWindowAtPoint = useCallback((x: number, y: number): WindowRect | null => {
    const wins = captureRef.current?.windows;
    if (!wins || wins.length === 0) return null;
    for (const w of wins) {
      if (x >= w.x && x <= w.x + w.width && y >= w.y && y <= w.y + w.height) {
        return w;
      }
    }
    return null;
  }, []);

  const submitSelection = useCallback(
    async (finalRect: SelectionRect, forceOpenEditor: boolean) => {
      const activeCapture = captureRef.current;
      if (!activeCapture || isSubmittingRef.current) return;

      isSubmittingRef.current = true;
      hideLoupe();
      const selectionPayload = {
        x: finalRect.x,
        y: finalRect.y,
        width: finalRect.width,
        height: finalRect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        devicePixelRatio:
          window.devicePixelRatio || activeCapture.scaleFactor || 1,
        forceOpenEditor,
      };

      try {
        if (activeCapture.mode === "scroll") {
          await beginScrollingCapture(selectionPayload);
        } else {
          await cropImage(selectionPayload);
        }
        clearOverlayState();
      } catch (err) {
        console.error("[klippr] selection submit failed:", err);
        isSubmittingRef.current = false;
        hideSelectionDom();
      }
    },
    [clearOverlayState, hideLoupe, hideSelectionDom],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void handleCancel();
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        if (dragStartRef.current) {
          // Hold Space while dragging -> reposition the active selection box!
          spaceHeldRef.current = true;
        } else if (!event.repeat) {
          // Tap Space before dragging -> toggle Smart Window Snap mode!
          const hasWindows = (captureRef.current?.windows?.length ?? 0) > 0;
          if (!hasWindows) return;

          const nextSnap = !windowSnapRef.current;
          windowSnapRef.current = nextSnap;
          setWindowSnapActive(nextSnap);

          if (nextSnap) {
            hideCrosshair();
            hideLoupe();
            const pt = lastPointerRef.current;
            const hit = pt
              ? findWindowAtPoint(pt.x, pt.y)
              : captureRef.current?.windows?.[0] ?? null;
            snappedWindowRef.current = hit;
            if (hit) {
              paintSelectionDom(hit, hit.appName || hit.title);
            }
          } else {
            snappedWindowRef.current = null;
            hideSelectionDom();
            if (lastPointerRef.current) {
              updateLoupe(lastPointerRef.current.x, lastPointerRef.current.y);
            }
          }
        }
        return;
      }

      // Press C while hovering to copy exact HEX color from the pixel loupe!
      if (
        (event.key === "c" || event.key === "C") &&
        !dragStartRef.current &&
        !isSubmittingRef.current
      ) {
        event.preventDefault();
        const hex = currentHexRef.current;
        isSubmittingRef.current = true;
        hideLoupe();
        void copyTextToClipboard(hex)
          .then(() => {
            setCopiedHexBanner(hex);
            window.setTimeout(() => {
              clearOverlayState();
              void cancelCapture().catch(() => {});
            }, 520);
          })
          .catch(() => {
            isSubmittingRef.current = false;
          });
        return;
      }

      // Press L to toggle the pixel magnifier loupe visibility.
      if ((event.key === "l" || event.key === "L") && !event.repeat) {
        loupeEnabledRef.current = !loupeEnabledRef.current;
        if (!loupeEnabledRef.current) {
          hideLoupe();
        } else if (lastPointerRef.current) {
          updateLoupe(lastPointerRef.current.x, lastPointerRef.current.y);
        }
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        spaceHeldRef.current = false;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [
    clearOverlayState,
    findWindowAtPoint,
    handleCancel,
    hideCrosshair,
    hideLoupe,
    hideSelectionDom,
    paintSelectionDom,
    updateLoupe,
  ]);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isSubmittingRef.current || !captureRef.current) {
      return;
    }

    // In Smart Window Snap mode, one click captures the highlighted window cleanly.
    if (windowSnapRef.current && snappedWindowRef.current) {
      void submitSelection(snappedWindowRef.current, event.altKey);
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    const start: Point = { x: event.clientX, y: event.clientY };
    dragStartRef.current = start;
    lastPointerRef.current = start;
    currentRectRef.current = { x: start.x, y: start.y, width: 0, height: 0 };
    hideCrosshair();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isSubmittingRef.current) return;
    const x = event.clientX;
    const y = event.clientY;
    const prev = lastPointerRef.current;
    lastPointerRef.current = { x, y };

    // Window Snap hover highlighting
    if (windowSnapRef.current && !dragStartRef.current) {
      const hit = findWindowAtPoint(x, y);
      if (hit !== snappedWindowRef.current) {
        snappedWindowRef.current = hit;
        if (hit) {
          paintSelectionDom(hit, hit.appName || hit.title);
        } else {
          hideSelectionDom();
        }
      }
      return;
    }

    const dragStart = dragStartRef.current;
    if (!dragStart) {
      // GPU-composited hairline crosshair tracking — zero React re-render.
      if (hLineRef.current) {
        hLineRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
        hLineRef.current.style.opacity = "1";
      }
      if (vLineRef.current) {
        vLineRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
        vLineRef.current.style.opacity = "1";
      }
      updateLoupe(x, y);
      return;
    }

    // Hold Space while dragging to smoothly reposition the entire selection box!
    if (spaceHeldRef.current && prev && currentRectRef.current) {
      const dx = x - prev.x;
      const dy = y - prev.y;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cur = currentRectRef.current;
      const nextX = Math.min(Math.max(0, cur.x + dx), Math.max(0, vw - cur.width));
      const nextY = Math.min(Math.max(0, cur.y + dy), Math.max(0, vh - cur.height));
      const shiftedX = nextX - cur.x;
      const shiftedY = nextY - cur.y;

      dragStartRef.current = {
        x: dragStart.x + shiftedX,
        y: dragStart.y + shiftedY,
      };
      const nextRect: SelectionRect = {
        x: nextX,
        y: nextY,
        width: cur.width,
        height: cur.height,
      };
      currentRectRef.current = nextRect;
      paintSelectionDom(nextRect);
      hideLoupe();
      return;
    }

    const rect = computeRect(dragStart, { x, y }, event.shiftKey);
    currentRectRef.current = rect;
    if (rect.width > 1 || rect.height > 1) {
      paintSelectionDom(rect);
    }
    updateLoupe(x, y);
  };

  const handlePointerUp = async (event: React.PointerEvent<HTMLDivElement>) => {
    const dragStart = dragStartRef.current;
    const activeCapture = captureRef.current;
    if (!dragStart || isSubmittingRef.current || !activeCapture) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const finalRect =
      spaceHeldRef.current && currentRectRef.current
        ? currentRectRef.current
        : computeRect(
            dragStart,
            { x: event.clientX, y: event.clientY },
            event.shiftKey,
          );
    dragStartRef.current = null;
    currentRectRef.current = null;
    spaceHeldRef.current = false;

    if (
      finalRect.width < MIN_SELECTION_PX ||
      finalRect.height < MIN_SELECTION_PX
    ) {
      hideSelectionDom();
      return;
    }

    await submitSelection(finalRect, event.altKey);
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    void handleCancel();
  };

  const isScrollMode = capture?.mode === "scroll";
  const hasSnappableWindows = (capture?.windows?.length ?? 0) > 0;

  return (
    <div
      className={`fixed inset-0 h-screen w-screen overflow-hidden select-none ${
        windowSnapActive ? "cursor-pointer" : "cursor-crosshair"
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => void handlePointerUp(e)}
      onPointerLeave={() => {
        hideCrosshair();
        hideLoupe();
      }}
      onContextMenu={handleContextMenu}
    >
      {/* Frozen desktop screenshot pinned on its own GPU texture layer */}
      {imageUrl && (
        <img
          ref={imgElRef}
          src={imageUrl}
          alt=""
          draggable={false}
          onLoad={() => setIsImageLoaded(true)}
          style={{
            willChange: "transform",
            transform: "translateZ(0)",
          }}
          className={`pointer-events-none fixed inset-0 h-full w-full object-fill select-none ${
            isImageLoaded ? "opacity-100" : "opacity-0"
          }`}
        />
      )}

      {/* Uniform dimmed veil before dragging starts */}
      <div
        ref={idleVeilRef}
        style={{ display: isImageLoaded && capture ? "block" : "none" }}
        className="pointer-events-none fixed inset-0 bg-black/26"
      />

      {/* Zero-lag GPU-composited precision crosshair guides */}
      <div
        ref={hLineRef}
        style={{
          opacity: 0,
          willChange: "transform",
          transform: "translate3d(0, -10px, 0)",
        }}
        className="pointer-events-none fixed left-0 right-0 top-0 h-px bg-sky-300/55"
      />
      <div
        ref={vLineRef}
        style={{
          opacity: 0,
          willChange: "transform",
          transform: "translate3d(-10px, 0, 0)",
        }}
        className="pointer-events-none fixed bottom-0 left-0 top-0 w-px bg-sky-300/55"
      />

      {/* Signature Branded Klippr Instruction Pill */}
      <div
        ref={hintPillRef}
        style={{ display: isImageLoaded && capture ? "flex" : "none" }}
        className="pointer-events-none fixed left-1/2 top-5 z-20 -translate-x-1/2 items-center gap-2 rounded-full border border-white/15 bg-[#0c101a]/88 px-3.5 py-1.5 text-xs font-medium text-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-xl"
      >
        <KlipprReticleIcon className="h-3.5 w-3.5 shrink-0 text-white" />
        {windowSnapActive ? (
          <span>
            <span className="font-semibold text-sky-400">Window Snap</span>{" "}
            &middot; Click a window to capture &middot;{" "}
            <span className="text-zinc-400">Space for freeform &middot; Esc</span>
          </span>
        ) : isScrollMode ? (
          <span>
            <span className="font-semibold text-emerald-400">
              Scrolling Capture
            </span>{" "}
            &middot; Drag scrollable region &middot;{" "}
            {hasSnappableWindows && (
              <>
                <span className="text-sky-300">Space</span> snap window &middot;{" "}
              </>
            )}
            <span className="text-zinc-400">Esc</span>
          </span>
        ) : instantCopyMode ? (
          <span>
            Drag to copy &middot; <span className="text-sky-400">Space</span>{" "}
            {hasSnappableWindows ? "snap / move" : "move"} &middot;{" "}
            <span className="text-sky-400">C</span> color &middot;{" "}
            <span className="text-sky-400">Alt</span> editor
          </span>
        ) : (
          <span>
            Drag to clip &middot; <span className="text-sky-400">Space</span>{" "}
            {hasSnappableWindows ? "window snap / move" : "reposition"} &middot;{" "}
            <span className="text-sky-400">Shift</span> square &middot;{" "}
            <span className="text-sky-400">C</span> copy HEX &middot;{" "}
            <span className="text-zinc-400">Esc</span>
          </span>
        )}
      </div>

      {/* Copied HEX Confirmation Banner */}
      {copiedHexBanner && (
        <div className="pointer-events-none fixed left-1/2 top-1/2 z-40 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2.5 rounded-xl border border-white/20 bg-[#0c101a]/95 px-4 py-2.5 text-sm font-semibold text-white shadow-2xl backdrop-blur-xl">
          <span
            className="h-4 w-4 rounded-full border border-white/40"
            style={{ backgroundColor: copiedHexBanner }}
          />
          <span>Copied {copiedHexBanner}</span>
        </div>
      )}

      {/* Active selection cutout, 4-quadrant GPU dimmed backdrop & Klippr Viewfinder Frame */}
      <div
        ref={selGroupRef}
        style={{ display: "none" }}
        className="pointer-events-none fixed inset-0"
      >
        <div
          ref={maskTopRef}
          className="fixed left-0 right-0 top-0 bg-black/50"
        />
        <div
          ref={maskBottomRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 right-0 top-0 bg-black/50"
        />
        <div
          ref={maskLeftRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 bg-black/50"
        />
        <div
          ref={maskRightRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 bg-black/50"
        />

        {/* Signature Klippr Viewfinder Selection Border */}
        <div
          ref={selBorderRef}
          style={{ willChange: "transform" }}
          className={`fixed left-0 top-0 border ${
            isScrollMode
              ? "border-emerald-400/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6),0_0_24px_rgba(52,211,153,0.18)]"
              : "border-sky-400/90 shadow-[0_0_0_1px_rgba(0,0,0,0.6),0_0_24px_rgba(56,189,248,0.18)]"
          }`}
        >
          {/* Rounded Klippr Viewfinder Corner Brackets */}
          <span className="absolute -left-[2px] -top-[2px] h-3.5 w-3.5 rounded-tl-[4px] border-l-[2.5px] border-t-[2.5px] border-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
          <span className="absolute -right-[2px] -top-[2px] h-3.5 w-3.5 rounded-tr-[4px] border-r-[2.5px] border-t-[2.5px] border-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
          <span className="absolute -bottom-[2px] -left-[2px] h-3.5 w-3.5 rounded-bl-[4px] border-b-[2.5px] border-l-[2.5px] border-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
          <span className="absolute -bottom-[2px] -right-[2px] h-3.5 w-3.5 rounded-br-[4px] border-b-[2.5px] border-r-[2.5px] border-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]" />
        </div>

        {/* Live Dimensions + Window Snap Label Badge */}
        <div
          ref={badgeRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 z-20 flex items-center gap-2 rounded-lg border border-white/15 bg-[#0c101a]/92 px-2.5 py-1 text-xs font-semibold tracking-tight text-zinc-100 shadow-xl backdrop-blur-md tabular-nums"
        >
          <span
            ref={badgeWindowRef}
            style={{ display: "none" }}
            className="max-w-[140px] truncate border-r border-white/15 pr-2 text-[11px] font-medium text-sky-300"
          />
          <span ref={badgeTextRef}>0 &times; 0</span>
          <span className="text-[10px] font-normal text-zinc-400">px</span>
        </div>
      </div>

      {/* Zero-lag Pixel Magnifier Loupe + Live HEX Eyedropper */}
      <div
        ref={loupeBoxRef}
        style={{
          opacity: 0,
          willChange: "transform",
          transform: "translate3d(-300px, -300px, 0)",
        }}
        className="pointer-events-none fixed left-0 top-0 z-30 w-[128px] overflow-hidden rounded-xl border border-white/20 bg-[#0c101a]/94 p-2 shadow-[0_14px_38px_rgba(0,0,0,0.65)] backdrop-blur-xl"
      >
        <div className="overflow-hidden rounded-lg border border-white/15 bg-black">
          <canvas
            ref={loupeCanvasRef}
            width={LOUPE_GRID * LOUPE_CELL}
            height={LOUPE_GRID * LOUPE_CELL}
            className="block h-[110px] w-[110px]"
          />
        </div>
        <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px] tabular-nums">
          <div className="flex items-center gap-1.5">
            <span
              ref={loupeSwatchRef}
              className="h-2.5 w-2.5 rounded-full border border-white/35"
              style={{ backgroundColor: "#38BDF8" }}
            />
            <span
              ref={loupeHexRef}
              className="font-mono font-semibold text-zinc-100"
            >
              #38BDF8
            </span>
          </div>
          <span className="rounded bg-white/10 px-1 py-0.5 text-[9px] font-medium text-sky-300">
            C
          </span>
        </div>
        <div
          ref={loupeCoordRef}
          className="mt-0.5 text-[9px] font-mono text-zinc-400 tabular-nums"
        >
          0, 0
        </div>
      </div>
    </div>
  );
};
