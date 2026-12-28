import React, { useEffect, useRef } from "react";
import {
  ArrowDownToLine,
  ExternalLink,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { KlipprLogoMark } from "../components/KlipprIcons";
import type { UpdateCheckResult } from "../lib/updater";

export interface UpdateInstallState {
  active: boolean;
  percent: number | null;
  stage: "downloading" | "installing";
  error: string | null;
}

interface UpdateModalProps {
  isOpen: boolean;
  updateResult: UpdateCheckResult | null;
  installState: UpdateInstallState;
  onInstallNow: () => void;
  onDownloadManual: (url: string) => void;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  isOpen,
  updateResult,
  installState,
  onInstallNow,
  onDownloadManual,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && updateResult?.updateAvailable) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, updateResult]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = "";
      if (!installState.active) {
        onClose();
      }
    };
    const handleCancel = (e: Event) => {
      if (installState.active) {
        e.preventDefault();
      }
    };
    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
    };
  }, [installState.active, onClose]);

  if (!isOpen || !updateResult?.updateAvailable) return null;

  const canAutoInstall = updateResult.nativeUpdate !== null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="klippr-update-title"
      className="klippr-dialog"
      onClick={(e) => {
        if (e.target === dialogRef.current && !installState.active) {
          onClose();
        }
      }}
    >
      <div className="animate-pill-pop w-full max-w-[430px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/14 dark:bg-[#131722]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-white/10">
          <div className="flex items-center gap-3">
            <KlipprLogoMark className="h-9 w-9 shrink-0 shadow-sm" />
            <div>
              <h1
                id="klippr-update-title"
                className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
              >
                Klippr {updateResult.latestVersion} Available
              </h1>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                v{updateResult.currentVersion} &rarr; {updateResult.latestVersion}
                {canAutoInstall
                  ? " · Signed in-app update ready"
                  : " · Direct installer download"}
              </p>
            </div>
          </div>

          {!installState.active && (
            <button
              type="button"
              aria-label="Close update dialog"
              onClick={onClose}
              className="klippr-press flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="space-y-3 px-4 py-4">
          {updateResult.releaseNotes ? (
            <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed whitespace-pre-line text-slate-700 dark:border-white/10 dark:bg-[#0b0e16] dark:text-zinc-300">
              {updateResult.releaseNotes}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
              A newer version of Klippr is ready with improvements, polish, and
              bug fixes.
            </p>
          )}

          {/* Live Download & Install Progress */}
          {installState.active && (
            <div className="space-y-1.5 rounded-xl border border-sky-500/25 bg-sky-500/8 p-3">
              <div className="flex items-center justify-between text-[11px] font-medium text-sky-700 dark:text-sky-300">
                <span className="flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {installState.stage === "installing"
                    ? "Installing update & restarting Klippr…"
                    : "Downloading signed update…"}
                </span>
                {installState.percent !== null && (
                  <span className="tabular-nums">{installState.percent}%</span>
                )}
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-150 dark:bg-sky-400"
                  style={{
                    width:
                      installState.percent !== null
                        ? `${installState.percent}%`
                        : "65%",
                  }}
                />
              </div>
            </div>
          )}

          {installState.error && (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] font-medium text-red-600 dark:text-red-300">
              {installState.error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-white/10 dark:bg-zinc-950/40">
          <button
            type="button"
            disabled={installState.active}
            onClick={onClose}
            className="klippr-press rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/70 disabled:opacity-40 dark:text-zinc-400 dark:hover:bg-white/8"
          >
            Later
          </button>

          <div className="flex items-center gap-2">
            {canAutoInstall && (
              <button
                type="button"
                disabled={installState.active}
                onClick={() => onDownloadManual(updateResult.downloadUrl)}
                className="klippr-press flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <ExternalLink className="h-3 w-3" />
                <span>Release Page</span>
              </button>
            )}

            {canAutoInstall ? (
              <button
                type="button"
                autoFocus
                disabled={installState.active}
                onClick={onInstallNow}
                className="klippr-press flex h-8 items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.3)] hover:bg-sky-600 disabled:opacity-50 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${installState.active ? "animate-spin" : ""}`}
                />
                <span>
                  {installState.active ? "Updating…" : "Install & Restart"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                autoFocus
                onClick={() => onDownloadManual(updateResult.downloadUrl)}
                className="klippr-press flex h-8 items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 text-xs font-semibold text-white shadow-[0_2px_10px_rgba(14,165,233,0.3)] hover:bg-sky-600 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                <span>Download Update</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </dialog>
  );
};
