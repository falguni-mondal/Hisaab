"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { gsap } from "gsap";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { isConfirmDialogOpen } from "@/lib/ui-feedback";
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
 * Module-level stack of currently open BottomSheets.
 * Guarantees deterministic z-index ordering (50, 54, 58...) safely below
 * CustomDropdown (70), ToastViewport (90), and ConfirmDialog (95),
 * and ensures Escape closes only the topmost open sheet.
 */
const openSheetStack: string[] = [];

function pushSheet(id: string): number {
  const existing = openSheetStack.indexOf(id);
  if (existing !== -1) openSheetStack.splice(existing, 1);
  openSheetStack.push(id);
  return openSheetStack.length - 1;
}

function removeSheet(id: string) {
  const idx = openSheetStack.indexOf(id);
  if (idx !== -1) openSheetStack.splice(idx, 1);
}

function isTopSheet(id: string): boolean {
  return (
    openSheetStack.length > 0 &&
    openSheetStack[openSheetStack.length - 1] === id
  );
}

/**
 * Native-feel GSAP-animated Bottom Sheet on mobile (< md) with swipe-down-to-dismiss,
 * and smooth spring-scaled dialog on desktop (>= md).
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
  const sheetId = useId();
  const acquireScrollLock = useWorkspaceStore((s) => s.acquireScrollLock);
  const releaseScrollLock = useWorkspaceStore((s) => s.releaseScrollLock);
  const lockedRef = useRef(false);

  const [rendered, setRendered] = useState(open);
  const [stackDepth, setStackDepth] = useState(0);
  const backdropRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Mobile swipe-to-dismiss tracking
  const dragStartYRef = useRef<number | null>(null);
  const dragDeltaYRef = useRef(0);

  useEffect(() => {
    if (open) {
      setStackDepth(pushSheet(sheetId));
      setRendered(true);
      void triggerHaptic("light");
    } else {
      removeSheet(sheetId);
    }
    return () => {
      removeSheet(sheetId);
    };
  }, [open, sheetId]);

  useEffect(() => {
    if (rendered && !lockedRef.current) {
      acquireScrollLock();
      lockedRef.current = true;
    } else if (!rendered && lockedRef.current) {
      releaseScrollLock();
      lockedRef.current = false;
    }
    return () => {
      if (lockedRef.current) {
        releaseScrollLock();
        lockedRef.current = false;
      }
    };
  }, [rendered, acquireScrollLock, releaseScrollLock]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isConfirmDialogOpen()) return;
      if (!isTopSheet(sheetId)) return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, sheetId]);

  useLayoutEffect(() => {
    if (!rendered || !backdropRef.current || !panelRef.current) return;

    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const backdrop = backdropRef.current;
    const panel = panelRef.current;

    gsap.killTweensOf([backdrop, panel]);

    if (open) {
      gsap.fromTo(
        backdrop,
        { opacity: 0 },
        { opacity: 1, duration: 0.24, ease: "power2.out" }
      );

      if (isDesktop) {
        gsap.fromTo(
          panel,
          { opacity: 0, scale: 0.94, y: 18 },
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.3,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      } else {
        gsap.fromTo(
          panel,
          { yPercent: 100, opacity: 0.96 },
          {
            yPercent: 0,
            y: 0,
            opacity: 1,
            duration: 0.36,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      }
    } else {
      gsap.to(backdrop, {
        opacity: 0,
        duration: 0.2,
        ease: "power2.in",
      });

      if (isDesktop) {
        gsap.to(panel, {
          opacity: 0,
          scale: 0.95,
          y: 12,
          duration: 0.2,
          ease: "power2.in",
          onComplete: () => setRendered(false),
        });
      } else {
        gsap.to(panel, {
          yPercent: 100,
          duration: 0.24,
          ease: "power2.in",
          onComplete: () => setRendered(false),
        });
      }
    }
  }, [open, rendered]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.matchMedia("(min-width: 768px)").matches) return;
    dragStartYRef.current = e.touches[0]?.clientY ?? null;
    dragDeltaYRef.current = 0;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (dragStartYRef.current === null || !panelRef.current) return;
    const currentY = e.touches[0]?.clientY ?? dragStartYRef.current;
    const delta = Math.max(0, currentY - dragStartYRef.current);
    dragDeltaYRef.current = delta;
    gsap.set(panelRef.current, { y: delta });
  };

  const handleTouchEnd = () => {
    if (dragStartYRef.current === null || !panelRef.current) return;
    const delta = dragDeltaYRef.current;
    dragStartYRef.current = null;
    dragDeltaYRef.current = 0;

    if (delta > 90) {
      onClose();
    } else {
      gsap.to(panelRef.current, {
        y: 0,
        duration: 0.25,
        ease: "power3.out",
        clearProps: "transform",
      });
    }
  };

  if (!rendered) return null;

  const zIndex = Math.min(66, 50 + stackDepth * 4);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ zIndex }}
      className="fixed inset-0 flex items-end md:items-center justify-center"
    >
      {/* Backdrop */}
      <button
        ref={backdropRef}
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px] cursor-default will-change-[opacity]"
      />

      {/* Sheet Container */}
      <div
        ref={panelRef}
        className={cn(
          "relative z-10 w-full md:max-w-lg max-h-[88dvh] flex flex-col bg-surface border-t md:border border-border rounded-t-3xl md:rounded-3xl shadow-2xl overflow-hidden safe-bottom will-change-transform",
          className
        )}
      >
        {/* Mobile grab handle + Header (swipe-down target on mobile) */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="touch-none select-none"
        >
          <div className="md:hidden flex justify-center pt-2.5 pb-1">
            <div className="h-1.5 w-10 rounded-full bg-border" />
          </div>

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
