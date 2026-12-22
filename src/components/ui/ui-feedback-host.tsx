"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, Info, RotateCcw, X } from "lucide-react";
import {
  dismissToast,
  resolveConfirm,
  triggerToastUndo,
  useFeedbackState,
} from "@/lib/ui-feedback";
import { cn } from "@/lib/utils";

/**
 * Global host for in-app confirmation dialogs (z-95) and toast/undo notifications (z-90).
 * Mounted once in RootLayout so any module can call confirmAction() or showToast().
 */
export function UiFeedbackHost() {
  const { confirm, toasts } = useFeedbackState();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!confirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        resolveConfirm(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [confirm]);

  if (!mounted) return null;

  return createPortal(
    <>
      {/* Toast Viewport */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          aria-atomic="false"
          className="fixed inset-x-0 bottom-20 md:bottom-6 z-[90] flex flex-col items-center gap-2 px-4 pointer-events-none"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={cn(
                "pointer-events-auto flex items-center gap-2.5 max-w-md w-full sm:w-auto rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-md transition-all",
                toast.tone === "error"
                  ? "bg-surface border-expense/40 text-ink"
                  : toast.tone === "success"
                  ? "bg-surface border-income/40 text-ink"
                  : "bg-surface border-border text-ink"
              )}
            >
              {toast.tone === "error" ? (
                <AlertTriangle className="h-4 w-4 text-expense shrink-0" />
              ) : toast.tone === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-income shrink-0" />
              ) : (
                <Info className="h-4 w-4 text-accent shrink-0" />
              )}

              <span className="flex-1 text-xs font-medium text-ink leading-snug">
                {toast.message}
              </span>

              {toast.onUndo && (
                <button
                  type="button"
                  onClick={() => void triggerToastUndo(toast.id)}
                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  {toast.undoLabel}
                </button>
              )}

              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="min-h-[30px] min-w-[30px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* In-App Confirmation Dialog */}
      {confirm && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="hisaab-confirm-title"
          aria-describedby="hisaab-confirm-message"
          data-lenis-prevent=""
          className="fixed inset-0 z-[95] flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Cancel confirmation"
            onClick={() => resolveConfirm(false)}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px] cursor-default"
          />

          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-surface border border-border p-5 shadow-2xl space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "h-10 w-10 rounded-2xl flex items-center justify-center shrink-0",
                  confirm.destructive !== false
                    ? "bg-expense/12 text-expense"
                    : "bg-accent/12 text-accent"
                )}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="hisaab-confirm-title"
                  className="font-display text-base font-semibold text-ink leading-snug"
                >
                  {confirm.title}
                </h3>
                <p
                  id="hisaab-confirm-message"
                  className="mt-1 text-xs text-ink-muted leading-relaxed"
                >
                  {confirm.message}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="min-h-[44px] rounded-2xl bg-canvas border border-border px-4 text-sm font-medium text-ink hover:bg-border/30 transition-colors cursor-pointer"
              >
                {confirm.cancelLabel ?? "Cancel"}
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className={cn(
                  "min-h-[44px] rounded-2xl px-4 text-sm font-semibold transition-opacity hover:opacity-95 cursor-pointer",
                  confirm.destructive !== false
                    ? "bg-expense text-white"
                    : "bg-accent text-accent-fg"
                )}
              >
                {confirm.confirmLabel ??
                  (confirm.destructive !== false ? "Delete" : "Confirm")}
              </button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body
  );
}
