import React, { useEffect, useRef, useState } from "react";
import { Check, Copy, X } from "lucide-react";
import { IconOcr } from "../components/KlipprIcons";

interface OcrModalProps {
  text: string | null;
  onCopyText: (text: string) => Promise<void>;
  onClose: () => void;
}

export const OcrModal: React.FC<OcrModalProps> = ({
  text,
  onCopyText,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [editedText, setEditedText] = useState("");
  const [justCopied, setJustCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (text !== null) {
      setEditedText(text);
      setJustCopied(true);
      const timer = window.setTimeout(() => setJustCopied(false), 1800);
      if (!dialog.open) {
        dialog.showModal();
      }
      return () => window.clearTimeout(timer);
    }

    if (dialog.open) {
      dialog.close();
    }
    return undefined;
  }, [text]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, [onClose]);

  if (text === null) return null;

  const lineCount = editedText
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0).length;

  const handleCopy = async () => {
    await onCopyText(editedText);
    setJustCopied(true);
    window.setTimeout(() => setJustCopied(false), 1500);
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="klippr-ocr-title"
      className="klippr-dialog"
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          onClose();
        }
      }}
    >
      <div className="animate-pill-pop w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/14 dark:bg-[#131722]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/12 text-sky-600 dark:bg-sky-400/15 dark:text-sky-300">
              <IconOcr className="h-4 w-4" active />
            </span>
            <div>
              <h1
                id="klippr-ocr-title"
                className="text-sm font-semibold text-slate-900 dark:text-zinc-100"
              >
                Recognized Text (On-Device OCR)
              </h1>
              <p className="text-[11px] text-slate-500 tabular-nums dark:text-zinc-400">
                {lineCount} {lineCount === 1 ? "line" : "lines"} &middot;{" "}
                {editedText.length} characters &middot; Automatically copied to
                clipboard
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close OCR preview"
            onClick={onClose}
            className="klippr-press flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Selectable & Editable Text Body */}
        <div className="p-4">
          <textarea
            value={editedText}
            onChange={(e) => setEditedText(e.target.value)}
            rows={8}
            spellCheck={false}
            aria-label="Extracted text"
            className="w-full select-text resize-y rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-sky-500 dark:border-white/12 dark:bg-[#0b0e16] dark:text-zinc-100 dark:focus:border-sky-400"
          />
          <p className="mt-2 text-[11px] text-slate-500 dark:text-zinc-400">
            Tip: Highlight any single URL or line to copy just that selection, or
            click Copy All.
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-white/10 dark:bg-zinc-950/40">
          <button
            type="button"
            onClick={onClose}
            className="klippr-press rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/12 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            Close
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => void handleCopy()}
            className="klippr-press flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-600 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
          >
            {justCopied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy All</span>
              </>
            )}
          </button>
        </div>
      </div>
    </dialog>
  );
};
