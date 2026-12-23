"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Delete, Lock } from "lucide-react";
import { gsap } from "gsap";
import {
  hasLocalPin,
  hasLocalPinSync,
  verifyLocalPin,
} from "@/lib/vault-crypto";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { useWorkspaceStore } from "@/stores/workspace-store";

const SESSION_UNLOCK_KEY = "hisaab-pin-unlocked";

interface PinLockOverlayProps {
  locked: boolean;
  onUnlock: () => void;
}

export function PinLockOverlay({ locked, onUnlock }: PinLockOverlayProps) {
  const [rendered, setRendered] = useState(locked);
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const acquireScrollLock = useWorkspaceStore((s) => s.acquireScrollLock);
  const releaseScrollLock = useWorkspaceStore((s) => s.releaseScrollLock);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (locked) {
      setRendered(true);
    }
  }, [locked]);

  useEffect(() => {
    if (!rendered) return;
    acquireScrollLock();
    return () => releaseScrollLock();
  }, [rendered, acquireScrollLock, releaseScrollLock]);

  useLayoutEffect(() => {
    if (!rendered || !backdropRef.current || !cardRef.current) return;

    if (locked) {
      gsap.killTweensOf([backdropRef.current, cardRef.current]);
      gsap.fromTo(
        backdropRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 0.2, ease: "power2.out" }
      );
      gsap.fromTo(
        cardRef.current,
        { opacity: 0, scale: 0.94, y: 14 },
        { opacity: 1, scale: 1, y: 0, duration: 0.28, ease: "power3.out" }
      );
    } else {
      gsap.killTweensOf([backdropRef.current, cardRef.current]);
      gsap.to(cardRef.current, {
        opacity: 0,
        scale: 0.95,
        y: -8,
        duration: 0.2,
        ease: "power2.in",
      });
      gsap.to(backdropRef.current, {
        opacity: 0,
        duration: 0.22,
        ease: "power2.in",
        onComplete: () => setRendered(false),
      });
    }
  }, [locked, rendered]);

  const shakeCard = () => {
    if (!cardRef.current) return;
    gsap.fromTo(
      cardRef.current,
      { x: -10 },
      { x: 0, duration: 0.4, ease: "elastic.out(1, 0.3)" }
    );
  };

  const handleSubmit = async (candidate: string) => {
    if (candidate.length < 4 || checking) return;
    setChecking(true);
    setError(null);
    const ok = await verifyLocalPin(candidate);
    setChecking(false);

    if (ok) {
      void triggerHaptic("light");
      sessionStorage.setItem(SESSION_UNLOCK_KEY, "1");
      document.documentElement.removeAttribute("data-pin-locked");
      setPin("");
      onUnlock();
    } else {
      void triggerHaptic("medium");
      setError("Incorrect PIN");
      setPin("");
      shakeCard();
    }
  };

  useEffect(() => {
    if (!locked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key) && pin.length < 6) {
        setError(null);
        setPin((prev) => prev + e.key);
      } else if (e.key === "Backspace") {
        setError(null);
        setPin((prev) => prev.slice(0, -1));
      } else if (e.key === "Enter") {
        if (pin.length >= 4) {
          void handleSubmit(pin);
        } else {
          setError("Enter at least 4 digits");
          shakeCard();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked, pin]);

  if (!rendered) return null;

  const digits = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

  return (
    <div
      ref={backdropRef}
      data-lenis-prevent=""
      role="dialog"
      aria-modal="true"
      aria-label="Unlock Hisaab"
      className="fixed inset-0 z-50 bg-canvas/98 backdrop-blur-md flex items-center justify-center p-6 safe-top safe-bottom"
    >
      <div
        ref={cardRef}
        className="w-full max-w-xs rounded-3xl bg-surface border border-border p-6 shadow-2xl text-center space-y-5"
      >
        <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
          <Lock className="h-6 w-6" />
        </div>

        <div>
          <h2 className="font-display text-xl font-bold text-ink">
            Unlock Hisaab
          </h2>
          <p className="text-xs text-ink-muted mt-1">
            Enter your 4–6 digit PIN
          </p>
        </div>

        {/* PIN Dots */}
        <div className="flex items-center justify-center gap-2.5 h-6">
          {Array.from({ length: Math.max(4, pin.length) }, (_, idx) => (
            <span
              key={idx}
              className={`h-3 w-3 rounded-full transition-all ${
                idx < pin.length ? "bg-accent scale-110" : "bg-border"
              }`}
            />
          ))}
        </div>

        {error ? (
          <p role="alert" className="text-xs font-medium text-expense">{error}</p>
        ) : pin.length > 0 && pin.length < 4 ? (
          <p className="text-[11px] text-ink-muted">
            Enter at least 4 digits ({pin.length}/4)
          </p>
        ) : null}

        {/* Keypad */}
        <div className="grid grid-cols-3 gap-2.5">
          {digits.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                if (pin.length < 6) {
                  void triggerHaptic("light");
                  setPin((prev) => prev + d);
                }
              }}
              className="min-h-[52px] rounded-2xl bg-canvas border border-border font-mono text-lg font-semibold text-ink active:scale-95 transition-transform cursor-pointer"
            >
              {d}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              setPin((prev) => prev.slice(0, -1));
            }}
            aria-label="Backspace"
            className="min-h-[52px] rounded-2xl bg-canvas border border-border flex items-center justify-center text-ink-muted active:scale-95 transition-transform cursor-pointer"
          >
            <Delete className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              if (pin.length < 6) {
                void triggerHaptic("light");
                setPin((prev) => prev + "0");
              }
            }}
            className="min-h-[52px] rounded-2xl bg-canvas border border-border font-mono text-lg font-semibold text-ink active:scale-95 transition-transform cursor-pointer"
          >
            0
          </button>

          <button
            type="button"
            disabled={pin.length < 4 || checking}
            onClick={() => void handleSubmit(pin)}
            className="min-h-[52px] rounded-2xl bg-accent text-accent-fg text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-transform cursor-pointer"
          >
            {checking ? "..." : "OK"}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * 0ms PIN lock state hook:
 * - Synchronously engages lock before browser paint via localStorage mirror flag
 * - Verifies authoritative hash in Dexie in the background and self-heals the flag
 */
export function usePinLockState() {
  const [pinEnabled, setPinEnabled] = useState(false);
  const [locked, setLocked] = useState(false);

  // Synchronous pre-paint check on client mount (0ms delay, hydration-safe)
  useLayoutEffect(() => {
    const quickActive = hasLocalPinSync();
    if (quickActive) {
      setPinEnabled(true);
      const unlockedInSession = sessionStorage.getItem(SESSION_UNLOCK_KEY) === "1";
      if (!unlockedInSession) {
        setLocked(true);
      } else {
        document.documentElement.removeAttribute("data-pin-locked");
      }
    }
  }, []);

  const refreshPinState = async () => {
    const enabled = await hasLocalPin();
    setPinEnabled(enabled);
    if (enabled && sessionStorage.getItem(SESSION_UNLOCK_KEY) !== "1") {
      setLocked(true);
    } else if (!enabled) {
      setLocked(false);
      document.documentElement.removeAttribute("data-pin-locked");
    }
  };

  useEffect(() => {
    void refreshPinState();
  }, []);

  const lockNow = () => {
    if (!pinEnabled) return;
    void triggerHaptic("light");
    sessionStorage.removeItem(SESSION_UNLOCK_KEY);
    setLocked(true);
  };

  const unlock = () => {
    document.documentElement.removeAttribute("data-pin-locked");
    setLocked(false);
  };

  return {
    pinEnabled,
    locked,
    unlock,
    lockNow,
    refreshPinState,
  };
}