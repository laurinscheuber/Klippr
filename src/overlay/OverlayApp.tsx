import React, { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  beginScrollingCapture,
  cancelCapture,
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

export const OverlayApp: React.FC = () => {
  const [capture, setCapture] = useState<CaptureMetadata | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [instantCopyMode, setInstantCopyMode] = useState(false);

  // Refs for zero-lag 120fps GPU-composited crosshair & selection updates (zero React re-renders on pointermove).
  const captureRef = useRef<CaptureMetadata | null>(null);
  const imageUrlRef = useRef<string | null>(null);
  const activeCaptureIdRef = useRef<number | null>(null);
  const dragStartRef = useRef<Point | null>(null);
  const isSubmittingRef = useRef(false);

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

  const hideCrosshair = useCallback(() => {
    if (hLineRef.current) hLineRef.current.style.opacity = "0";
    if (vLineRef.current) vLineRef.current.style.opacity = "0";
  }, []);

  const hideSelectionDom = useCallback(() => {
    if (selGroupRef.current) selGroupRef.current.style.display = "none";
    if (idleVeilRef.current) idleVeilRef.current.style.display = "block";
    if (hintPillRef.current) hintPillRef.current.style.display = "block";
  }, []);

  const clearOverlayState = useCallback(() => {
    if (imageUrlRef.current) {
      URL.revokeObjectURL(imageUrlRef.current);
      imageUrlRef.current = null;
    }
    activeCaptureIdRef.current = null;
    captureRef.current = null;
    dragStartRef.current = null;
    isSubmittingRef.current = false;
    hideCrosshair();
    hideSelectionDom();
    setImageUrl(null);
    setIsImageLoaded(false);
    setCapture(null);
  }, [hideCrosshair, hideSelectionDom]);

  const loadCapture = useCallback(
    async (meta: CaptureMetadata) => {
      if (activeCaptureIdRef.current === meta.captureId && imageUrlRef.current) {
        return;
      }
      activeCaptureIdRef.current = meta.captureId;
      captureRef.current = meta;
      dragStartRef.current = null;
      isSubmittingRef.current = false;
      hideCrosshair();
      hideSelectionDom();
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
    [hideCrosshair, hideSelectionDom],
  );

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        void handleCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleCancel]);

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

  // Direct GPU DOM update for selection cutout & dimension badge — zero React re-renders.
  const paintSelectionDom = useCallback((rect: SelectionRect) => {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const cap = captureRef.current;
    const scaleX = cap ? cap.physicalWidth / vw : window.devicePixelRatio || 1;
    const scaleY = cap ? cap.physicalHeight / vh : window.devicePixelRatio || 1;

    if (selGroupRef.current) selGroupRef.current.style.display = "block";
    if (idleVeilRef.current) idleVeilRef.current.style.display = "none";
    if (hintPillRef.current) hintPillRef.current.style.display = "none";

    const bottom = rect.y + rect.height;
    const right = rect.x + rect.width;

    // Four lightweight dimmed backdrop bands around the cutout (avoids expensive huge box-shadow).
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

    if (badgeRef.current) {
      const badgeEstW = 118;
      const badgeEstH = 28;
      const placeBelow = rect.y < badgeEstH + 12;
      const badgeTop = placeBelow
        ? Math.min(bottom + 8, vh - badgeEstH - 8)
        : rect.y - badgeEstH - 8;
      const badgeLeft = Math.min(Math.max(rect.x, 8), Math.max(8, vw - badgeEstW - 8));
      badgeRef.current.style.transform = `translate3d(${badgeLeft}px, ${badgeTop}px, 0)`;
    }
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isSubmittingRef.current || !captureRef.current) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const start: Point = { x: event.clientX, y: event.clientY };
    dragStartRef.current = start;
    hideCrosshair();
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isSubmittingRef.current) return;
    const x = event.clientX;
    const y = event.clientY;

    const dragStart = dragStartRef.current;
    if (!dragStart) {
      // GPU-composited hairline crosshair tracking — zero React re-render, zero layout reflow.
      if (hLineRef.current) {
        hLineRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
        hLineRef.current.style.opacity = "1";
      }
      if (vLineRef.current) {
        vLineRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
        vLineRef.current.style.opacity = "1";
      }
      return;
    }

    const rect = computeRect(dragStart, { x, y }, event.shiftKey);
    if (rect.width > 1 || rect.height > 1) {
      paintSelectionDom(rect);
    }
  };

  const handlePointerUp = async (event: React.PointerEvent<HTMLDivElement>) => {
    const dragStart = dragStartRef.current;
    const activeCapture = captureRef.current;
    if (!dragStart || isSubmittingRef.current || !activeCapture) return;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const finalRect = computeRect(
      dragStart,
      { x: event.clientX, y: event.clientY },
      event.shiftKey,
    );
    dragStartRef.current = null;

    if (
      finalRect.width < MIN_SELECTION_PX ||
      finalRect.height < MIN_SELECTION_PX
    ) {
      hideSelectionDom();
      return;
    }

    isSubmittingRef.current = true;
    const selectionPayload = {
      x: finalRect.x,
      y: finalRect.y,
      width: finalRect.width,
      height: finalRect.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      devicePixelRatio:
        window.devicePixelRatio || activeCapture.scaleFactor || 1,
      forceOpenEditor: event.altKey,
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
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    void handleCancel();
  };

  return (
    <div
      className="fixed inset-0 h-screen w-screen cursor-crosshair overflow-hidden select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(e) => void handlePointerUp(e)}
      onPointerLeave={hideCrosshair}
      onContextMenu={handleContextMenu}
    >
      {/* Frozen desktop screenshot pinned on its own GPU texture layer */}
      {imageUrl && (
        <img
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
        className="pointer-events-none fixed inset-0 bg-black/25"
      />

      {/* Zero-lag GPU-composited precision crosshair guides */}
      <div
        ref={hLineRef}
        style={{
          opacity: 0,
          willChange: "transform",
          transform: "translate3d(0, -10px, 0)",
        }}
        className="pointer-events-none fixed left-0 top-0 right-0 h-px bg-white/45"
      />
      <div
        ref={vLineRef}
        style={{
          opacity: 0,
          willChange: "transform",
          transform: "translate3d(-10px, 0, 0)",
        }}
        className="pointer-events-none fixed bottom-0 left-0 top-0 w-px bg-white/45"
      />

      {/* Subtle instruction pill before dragging */}
      <div
        ref={hintPillRef}
        style={{ display: isImageLoaded && capture ? "block" : "none" }}
        className="pointer-events-none fixed left-1/2 top-5 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-zinc-950/85 px-3.5 py-1.5 text-xs font-medium text-zinc-200 shadow-lg backdrop-blur-md"
      >
        {capture?.mode === "scroll" ? (
          <>
            <span className="font-semibold text-emerald-400">Scrolling Capture</span>{" "}
            &middot; Drag to select scrollable region &middot;{" "}
            <span className="text-zinc-400">Esc to cancel</span>
          </>
        ) : instantCopyMode ? (
          <>
            Drag to copy immediately &middot; Hold{" "}
            <span className="text-sky-400">Option/Alt</span> to open editor
            &middot; <span className="text-zinc-400">Esc to cancel</span>
          </>
        ) : (
          <>
            Drag to select area &middot; Hold{" "}
            <span className="text-sky-400">Shift</span> for square &middot;{" "}
            <span className="text-zinc-400">Esc to cancel</span>
          </>
        )}
      </div>

      {/* Active selection cutout, 4-quadrant GPU dimmed backdrop & live W x H badge */}
      <div
        ref={selGroupRef}
        style={{ display: "none" }}
        className="pointer-events-none fixed inset-0"
      >
        <div
          ref={maskTopRef}
          className="fixed left-0 right-0 top-0 bg-black/48"
        />
        <div
          ref={maskBottomRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 right-0 top-0 bg-black/48"
        />
        <div
          ref={maskLeftRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 bg-black/48"
        />
        <div
          ref={maskRightRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 bg-black/48"
        />

        <div
          ref={selBorderRef}
          style={{ willChange: "transform" }}
          className={`fixed left-0 top-0 border shadow-[0_0_0_1px_rgba(0,0,0,0.65)] ${
            capture?.mode === "scroll" ? "border-emerald-400" : "border-sky-400"
          }`}
        >
          <span className="absolute -left-0.5 -top-0.5 h-2.5 w-2.5 border-l-2 border-t-2 border-white" />
          <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 border-r-2 border-t-2 border-white" />
          <span className="absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 border-b-2 border-l-2 border-white" />
          <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 border-b-2 border-r-2 border-white" />
        </div>

        <div
          ref={badgeRef}
          style={{ willChange: "transform" }}
          className="fixed left-0 top-0 z-20 flex items-center gap-1.5 rounded-md border border-white/15 bg-zinc-950/90 px-2.5 py-1 text-xs font-medium tracking-tight text-zinc-100 shadow-lg backdrop-blur-md tabular-nums"
        >
          <span ref={badgeTextRef}>0 &times; 0</span>
          <span className="text-[10px] text-zinc-400">px</span>
        </div>
      </div>
    </div>
  );
};
