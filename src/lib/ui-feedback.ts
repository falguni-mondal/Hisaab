"use client";

import { useSyncExternalStore } from "react";
import { triggerHaptic } from "@/lib/capacitor-bridge";

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

export interface ActiveConfirm extends ConfirmOptions {
  id: string;
  resolve: (value: boolean) => void;
}

export type ToastTone = "info" | "success" | "error";

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  undoLabel: string;
  onUndo?: () => void | Promise<void>;
}

interface FeedbackState {
  confirm: ActiveConfirm | null;
  toasts: ToastItem[];
}

let state: FeedbackState = {
  confirm: null,
  toasts: [],
};

const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return state;
}

export function useFeedbackState(): FeedbackState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function isConfirmDialogOpen(): boolean {
  return state.confirm !== null;
}

/**
 * Imperative, promise-based in-app confirmation dialog.
 * Replaces native window.confirm() which renders jarring system dialogs in Android APK WebView.
 */
export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  // Never leave a previous confirm promise dangling
  if (state.confirm) {
    state.confirm.resolve(false);
  }

  void triggerHaptic("medium");

  return new Promise<boolean>((resolve) => {
    state = {
      ...state,
      confirm: {
        ...options,
        id: `confirm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        resolve,
      },
    };
    emit();
  });
}

export function resolveConfirm(result: boolean) {
  const current = state.confirm;
  if (!current) return;
  state = { ...state, confirm: null };
  emit();
  current.resolve(result);
}

/**
 * Lightweight global toast with optional 4.5s Undo action for soft-deletes.
 */
export function showToast(options: ToastOptions): string {
  const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const durationMs = options.durationMs ?? (options.onUndo ? 4500 : 2800);

  const item: ToastItem = {
    id,
    message: options.message,
    tone: options.tone ?? "info",
    undoLabel: options.undoLabel ?? "Undo",
    onUndo: options.onUndo,
  };

  // Cap stack to 3 most recent toasts on mobile
  const nextToasts = [...state.toasts, item];
  while (nextToasts.length > 3) {
    const evicted = nextToasts.shift();
    if (evicted) {
      const t = timers.get(evicted.id);
      if (t) {
        clearTimeout(t);
        timers.delete(evicted.id);
      }
    }
  }

  state = { ...state, toasts: nextToasts };
  emit();

  const timer = setTimeout(() => {
    dismissToast(id);
  }, durationMs);
  timers.set(id, timer);

  return id;
}

export function dismissToast(id: string) {
  const t = timers.get(id);
  if (t) {
    clearTimeout(t);
    timers.delete(id);
  }
  if (!state.toasts.some((item) => item.id === id)) return;
  state = {
    ...state,
    toasts: state.toasts.filter((item) => item.id !== id),
  };
  emit();
}

export async function triggerToastUndo(id: string) {
  const target = state.toasts.find((item) => item.id === id);
  if (!target?.onUndo) return;
  dismissToast(id);
  try {
    await target.onUndo();
    void triggerHaptic("light");
    showToast({ message: "Restored", tone: "success", durationMs: 2200 });
  } catch {
    showToast({ message: "Could not undo action", tone: "error", durationMs: 2800 });
  }
}
