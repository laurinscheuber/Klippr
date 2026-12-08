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
  if (!toast) return null;

  const isError = toast.variant === "error";

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-fade-in">
      <div
        className={`flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium shadow-xl backdrop-blur-md ${
          isError
            ? "border-red-500/30 bg-red-50 text-red-900 dark:bg-red-950/90 dark:text-red-100"
            : "border-emerald-500/30 bg-white/95 text-slate-900 dark:border-emerald-400/25 dark:bg-zinc-900/95 dark:text-zinc-100"
        }`}
      >
        {isError ? (
          <AlertCircle className="h-3.5 w-3.5 text-red-500 dark:text-red-400" />
        ) : (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        )}
        <span>{toast.text}</span>
      </div>
    </div>
  );
};
