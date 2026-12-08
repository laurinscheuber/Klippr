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
          ? "border-sky-400/70 bg-sky-500/12 ring-1 ring-sky-400/30"
          : "border-white/8 bg-zinc-900/65 hover:border-white/18 hover:bg-zinc-900"
      }`}
    >
      {/* Thumbnail preview */}
      <div className="relative flex aspect-video w-full items-center justify-center overflow-hidden rounded-md bg-zinc-950">
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={item.filename}
            draggable={false}
            className="h-full w-full object-cover select-none"
          />
        ) : (
          <ImageIcon className="h-4 w-4 text-zinc-700" />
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
            className="flex h-6 w-6 items-center justify-center rounded bg-zinc-950/85 text-zinc-200 shadow hover:bg-sky-500 hover:text-zinc-950"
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
            className="flex h-6 w-6 items-center justify-center rounded bg-zinc-950/85 text-zinc-300 shadow hover:bg-red-500 hover:text-white"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Metadata footer */}
      <div className="mt-1.5 flex items-center justify-between gap-1 px-0.5 text-[10px] text-zinc-400">
        <span className="truncate font-medium text-zinc-300">
          {formatTimestamp(item.createdMs)}
        </span>
        <span className="shrink-0 tabular-nums text-zinc-500">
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
}) => {
  return (
    <aside className="flex w-48 shrink-0 flex-col border-r border-white/10 bg-[#11141c] select-none">
      {/* Header */}
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-white/8 px-3">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold tracking-wide text-zinc-300 uppercase">
            Recent
          </span>
          <span className="rounded-full bg-white/8 px-1.5 py-0.5 text-[10px] font-medium text-zinc-400 tabular-nums">
            {items.length}
          </span>
        </div>

        <button
          type="button"
          title="Open screenshots folder"
          onClick={onOpenFolder}
          className="flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-white/8 hover:text-zinc-100"
        >
          <FolderOpen className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable thumbnail list */}
      <div className="flex-1 space-y-2 overflow-y-auto p-2">
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-2 py-8 text-center">
            <ImageIcon className="mb-2 h-6 w-6 text-zinc-700" />
            <p className="text-xs font-medium text-zinc-400">No captures yet</p>
            <p className="mt-1 text-[11px] text-zinc-500">
              Screenshots auto-save here for quick access.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <ThumbnailCard
              key={item.filename}
              item={item}
              isActive={item.filename === activeFilename}
              onSelect={() => onSelectItem(item.filename)}
              onCopy={() => onCopyItem(item.filename)}
              onDelete={() => onDeleteItem(item.filename)}
            />
          ))
        )}
      </div>
    </aside>
  );
};
