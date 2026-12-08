import React, { useEffect, useRef, useState } from "react";
import { Copy, FolderOpen, Image as ImageIcon, Trash2 } from "lucide-react";
import { getHistoryThumbnailBlobUrl } from "../lib/ipc";
import type { HistoryItem } from "../types/capture";

interface HistorySidebarProps {
  items: HistoryItem[];
  activeFilename: string | null;
  onSelectItem: (filename: string) => void;
  onCopyItem: (filename: string) => void;
  onDeleteItem: (filename: string) => void;
  onOpenFolder: () => void;
  onCloseOverlay?: () => void;
}

function formatTimestamp(ms: number): string {
  if (!ms) return "";
  const date = new Date(ms);
  const now = new Date();
  const isToday =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const time = date.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  if (isToday) {
    return time;
  }

  const day = date.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
  return `${day}, ${time}`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

interface ThumbnailCardProps {
  item: HistoryItem;
  isActive: boolean;
  onSelect: () => void;
  onCopy: () => void;
  onDelete: () => void;
}

const ThumbnailCard: React.FC<ThumbnailCardProps> = ({
  item,
  isActive,
  onSelect,
  onCopy,
  onDelete,
}) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const url = await getHistoryThumbnailBlobUrl(item.filename);
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        if (urlRef.current) {
          URL.revokeObjectURL(urlRef.current);
        }
        urlRef.current = url;
        setThumbUrl(url);
      } catch {
        // Ignore transient read errors if a file was just removed.
      }
    };

    void load();

    return () => {
      active = false;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [item.filename, item.createdMs, item.sizeBytes]);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative cursor-pointer overflow-hidden rounded-lg border p-1.5 transition-colors ${
        isActive
          ? "border-sky-500/70 bg-sky-500/10 ring-1 ring-sky-500/25 dark:border-sky-400/70 dark:bg-sky-500/12 dark:ring-sky-400/30"
          : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-white/8 dark:bg-zinc-900/65 dark:hover:border-white/18 dark:hover:bg-zinc-900"
      }`}
    >
      {/* Thumbnail preview */}
      <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-slate-200/70 dark:bg-zinc-950">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.filename}
            draggable={false}
            className="h-full w-full object-cover select-none"
          />
        ) : (
          <ImageIcon className="h-4 w-4 text-slate-400 dark:text-zinc-700" />
        )}

        {/* Quick hover actions */}
        <div className="absolute right-1 top-1 flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            title="Copy screenshot to clipboard"
            onClick={(e) => {
              e.stopPropagation();
              onCopy();
            }}
            className="flex h-6 w-6 items-center justify-center rounded bg-slate-900/80 text-white shadow hover:bg-sky-500 hover:text-white dark:bg-zinc-950/85 dark:text-zinc-200 dark:hover:text-zinc-950"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Delete screenshot"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            className="flex h-6 w-6 items-center justify-center rounded bg-slate-900/80 text-white shadow hover:bg-red-500 dark:bg-zinc-950/85 dark:text-zinc-300 dark:hover:text-white"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Metadata footer */}
      <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5 text-[10px] text-slate-500 dark:text-zinc-400">
        <span className="truncate font-medium text-slate-700 dark:text-zinc-300">
          {formatTimestamp(item.createdMs)}
        </span>
        <span className="shrink-0 tabular-nums text-slate-400 dark:text-zinc-500">
          {formatSize(item.sizeBytes)}
        </span>
      </div>
    </div>
  );
};

export const HistorySidebar: React.FC<HistorySidebarProps> = ({
  items,
  activeFilename,
  onSelectItem,
  onCopyItem,
  onDeleteItem,
  onOpenFolder,
  onCloseOverlay,
}) => {
  return (
    <>
      {/* Backdrop on narrow viewports (< md) where sidebar slides over canvas */}
      {onCloseOverlay && (
        <div
          className="fixed inset-x-0 bottom-0 top-13 z-20 bg-slate-950/35 backdrop-blur-[1px] md:hidden"
          onClick={onCloseOverlay}
        />
      )}

      <aside className="fixed bottom-0 left-0 top-13 z-30 flex w-48 shrink-0 flex-col border-r border-slate-200 bg-slate-50 shadow-xl select-none md:static md:z-auto md:w-44 md:shadow-none lg:w-48 dark:border-white/10 dark:bg-[#11141c]">
        {/* Header */}
        <div className="flex h-10 shrink-0 items-center justify-between border-b border-slate-200/80 px-3 dark:border-white/8">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-300">
              Recent
            </span>
            <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 tabular-nums dark:bg-white/8 dark:text-zinc-400">
              {items.length}
            </span>
          </div>

          <button
            type="button"
            title="Open screenshots folder"
            onClick={onOpenFolder}
            className="flex h-6 w-6 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/8 dark:hover:text-zinc-100"
          >
            <FolderOpen className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Scrollable thumbnail list */}
        <div className="flex-1 space-y-2 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-2 py-8 text-center">
              <ImageIcon className="mb-2 h-6 w-6 text-slate-300 dark:text-zinc-700" />
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-400">
                No captures yet
              </p>
              <p className="mt-1 text-[11px] text-slate-400 dark:text-zinc-500">
                Screenshots auto-save here for quick access.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <ThumbnailCard
                key={item.filename}
                item={item}
                isActive={item.filename === activeFilename}
                onSelect={() => {
                  onSelectItem(item.filename);
                  if (window.innerWidth < 768) {
                    onCloseOverlay?.();
                  }
                }}
                onCopy={() => onCopyItem(item.filename)}
                onDelete={() => onDeleteItem(item.filename)}
              />
            ))
          )}
        </div>
      </aside>
    </>
  );
};
