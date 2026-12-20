"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { cn } from "@/lib/utils";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}

/**
 * Thumb-friendly Bottom Sheet on mobile (< md), clean elevated dialog on desktop (>= md).
 * Automatically locks Lenis smooth scroll and protects inner scroll with `data-lenis-prevent`.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  description,
  children,
  className,
}: BottomSheetProps) {
  const acquireScrollLock = useWorkspaceStore((s) => s.acquireScrollLock);
  const releaseScrollLock = useWorkspaceStore((s) => s.releaseScrollLock);
  const lockedRef = useRef(false);

  useEffect(() => {
    if (open && !lockedRef.current) {
      acquireScrollLock();
      lockedRef.current = true;
    } else if (!open && lockedRef.current) {
      releaseScrollLock();
      lockedRef.current = false;
    }
    return () => {
      if (lockedRef.current) {
        releaseScrollLock();
        lockedRef.current = false;
      }
    };
  }, [open, acquireScrollLock, releaseScrollLock]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] cursor-default"
      />

      {/* Sheet Container */}
      <div
        className={cn(
          "relative z-10 w-full md:max-w-lg max-h-[88dvh] flex flex-col bg-surface border-t md:border border-border rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden safe-bottom",
          className
        )}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1">
          <div className="h-1.5 w-10 rounded-full bg-border" />
        </div>

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 py-3.5 border-b border-border">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">
              {title}
            </h2>
            {description && (
              <p className="text-xs text-ink-muted mt-0.5">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[44px] min-w-[44px] -mr-2 -my-2 flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Inner Scroll Body (protected from Lenis hijacking) */}
        <div
          data-lenis-prevent=""
          className="flex-1 overflow-y-auto overscroll-contain px-5 py-4"
        >
          {children}
        </div>
      </div>
    </div>
  );
}