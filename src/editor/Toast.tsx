import React from "react";
import { AlertCircle, Check } from "lucide-react";

export interface ToastMessage {
  id: number;
  text: string;
  variant: "success" | "error";
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  const isError = toast?.variant === "error";

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed left-1/2 top-16 z-50 -translate-x-1/2"
    >
      {toast && (
        <div
          key={toast.id}
          className={`animate-fade-in flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-xl backdrop-blur-xl ${
            isError
              ? "border-red-500/35 bg-red-50/95 text-red-900 dark:bg-red-950/92 dark:text-red-100"
              : "border-sky-500/30 bg-white/95 text-slate-900 dark:border-sky-400/25 dark:bg-[#111624]/95 dark:text-zinc-100"
          }`}
        >
          {isError ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-500 dark:text-red-400" />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
};
