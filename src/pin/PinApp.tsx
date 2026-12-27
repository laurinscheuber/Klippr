import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Eye, X } from "lucide-react";
import { KlipprReticleIcon } from "../components/KlipprIcons";
import { closePinWindow, copyPinImage, getPinImageBlobUrl } from "../lib/ipc";

const OPACITY_STEPS = [1, 0.72, 0.42] as const;

export const PinApp: React.FC = () => {
  const pinId = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("id") ?? "";
  }, []);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [opacityIdx, setOpacityIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pinId) return;
    let mounted = true;

    void getPinImageBlobUrl(pinId)
      .then((url) => {
        if (!mounted) {
          URL.revokeObjectURL(url);
          return;
        }
        urlRef.current = url;
        setImageUrl(url);
      })
      .catch((err) => {
        console.error("[klippr] failed to load pinned image:", err);
      });

    return () => {
      mounted = false;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [pinId]);

  const handleClose = useCallback(() => {
    if (!pinId) return;
    void closePinWindow(pinId).catch(() => {});
  }, [pinId]);

  const handleCopy = useCallback(async () => {
    if (!pinId) return;
    try {
      await copyPinImage(pinId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch (err) {
      console.error("[klippr] copy_pin_image failed:", err);
    }
  }, [pinId]);

  const handleCycleOpacity = useCallback(() => {
    setOpacityIdx((prev) => (prev + 1) % OPACITY_STEPS.length);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopy();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClose, handleCopy]);

  const opacity = OPACITY_STEPS[opacityIdx];

  return (
    <div
      style={{ opacity }}
      className="group relative flex h-screen w-screen items-center justify-center overflow-hidden rounded-xl border border-sky-400/45 bg-[#0b0e16]/92 shadow-[0_14px_40px_rgba(0,0,0,0.65)] transition-opacity select-none"
      onDoubleClick={handleClose}
    >
      {/* Entire pinned canvas acts as a smooth drag region */}
      <div
        data-tauri-drag-region
        className="flex h-full w-full cursor-grab items-center justify-center active:cursor-grabbing"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt="Pinned Klippr screenshot"
            draggable={false}
            data-tauri-drag-region
            className="h-full w-full object-contain select-none"
          />
        ) : (
          <div className="flex items-center gap-2 text-xs text-zinc-400">
            <KlipprReticleIcon className="h-4 w-4 animate-pulse text-sky-400" />
            <span>Loading pin…</span>
          </div>
        )}
      </div>

      {/* Hover / Focus-Within Floating Mini Action Pill */}
      <div className="absolute right-2 top-2 flex items-center gap-1 rounded-lg border border-white/15 bg-[#0b0e16]/88 p-1 opacity-0 shadow-lg backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
        <button
          type="button"
          onClick={handleCycleOpacity}
          title={`Opacity ${Math.round(opacity * 100)}% (click to cycle)`}
          aria-label="Cycle pin opacity"
          className="klippr-press flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium text-zinc-200 hover:bg-white/12"
        >
          <Eye className="h-3 w-3 text-sky-400" />
          <span className="tabular-nums">{Math.round(opacity * 100)}%</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopy()}
          title="Copy pinned image"
          aria-label="Copy pinned image"
          className="klippr-press flex h-6 w-6 items-center justify-center rounded-md text-zinc-200 hover:bg-sky-500 hover:text-zinc-950"
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>

        <button
          type="button"
          onClick={handleClose}
          title="Unpin & close (Esc or double-click)"
          aria-label="Close pinned image"
          className="klippr-press flex h-6 w-6 items-center justify-center rounded-md text-zinc-300 hover:bg-red-500 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
