"use client";

import { useLayoutEffect, useRef } from "react";
import {
  BookOpen,
  Calculator,
  FileText,
  HandCoins,
  Plane,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { gsap } from "gsap";
import { Flip } from "gsap/Flip";
import { useNetWorthSummary } from "@/components/shell/net-worth-pulse";
import { HisaabLogo } from "@/components/ui/hisaab-logo";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { cn } from "@/lib/utils";
import type { ModuleId } from "@/types/hisaab";

gsap.registerPlugin(Flip);

export interface NavItem {
  id: ModuleId;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: "wallet", label: "Wallet", shortLabel: "Wallet", icon: Wallet },
  { id: "invoice", label: "Invoice", shortLabel: "Invoice", icon: FileText },
  { id: "debt", label: "Udhaar", shortLabel: "Udhaar", icon: HandCoins },
  { id: "calculator", label: "Calc", shortLabel: "Calc", icon: Calculator },
  { id: "chanda", label: "Books", shortLabel: "Books", icon: BookOpen },
  { id: "trip", label: "Trip", shortLabel: "Trip", icon: Plane },
];

interface LiquidPillNavProps {
  activeTab: ModuleId;
  onSelectTab: (tab: ModuleId) => void;
  onOpenPulse?: () => void;
}

export function LiquidPillNav({
  activeTab,
  onSelectTab,
  onOpenPulse,
}: LiquidPillNavProps) {
  const pulse = useNetWorthSummary();
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const desktopNavRef = useRef<HTMLElement | null>(null);
  const flipStateRef = useRef<Flip.FlipState | null>(null);

  const handleSelect = (nextTab: ModuleId) => {
    if (nextTab === activeTab) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!prefersReducedMotion) {
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const container = isDesktop ? desktopNavRef.current : mobileNavRef.current;
      const pill = container?.querySelector<HTMLElement>("[data-liquid-pill]");
      if (pill) {
        flipStateRef.current = Flip.getState(pill);
      }
    }

    onSelectTab(nextTab);
  };

  useLayoutEffect(() => {
    if (!flipStateRef.current) return;
    const state = flipStateRef.current;
    flipStateRef.current = null;

    const isDesktop = window.matchMedia("(min-width: 768px)").matches;
    const container = isDesktop ? desktopNavRef.current : mobileNavRef.current;
    const pill = container?.querySelector<HTMLElement>("[data-liquid-pill]");
    if (!pill) return;

    Flip.from(state, {
      targets: pill,
      duration: 0.42,
      ease: "back.out(1.2)",
      absolute: true,
    });
  }, [activeTab]);

  return (
    <>
      {/* Desktop Left Rail (>= md) */}
      <aside
        ref={desktopNavRef}
        aria-label="Primary Navigation"
        className="hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 md:w-60 bg-surface border-r border-border px-3 pb-5 z-30 safe-top safe-bottom"
      >
        <div className="px-3 pt-6 mb-6">
          <HisaabLogo size={30} showWordmark />
          <p className="text-xs text-ink-muted mt-1.5">Smart Finance Suite</p>
        </div>

        <nav className="flex flex-col gap-1.5 flex-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-2xl text-sm font-medium transition-colors cursor-pointer select-none",
                  isActive
                    ? "text-accent-fg"
                    : "text-ink-muted hover:text-ink hover:bg-canvas/80"
                )}
              >
                {isActive && (
                  <span
                    data-liquid-pill=""
                    data-flip-id="hisaab-desktop-pill"
                    className="absolute inset-0 rounded-2xl bg-accent shadow-sm"
                  />
                )}
                <Icon className="relative z-10 h-5 w-5 shrink-0" />
                <span className="relative z-10 font-display tracking-tight">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 pt-3 border-t border-border">
          {onOpenPulse && (
            <button
              type="button"
              onClick={onOpenPulse}
              className="w-full rounded-2xl bg-canvas border border-border hover:border-accent/50 px-3 py-2.5 text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-accent">
                <span className="flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" /> Net Worth
                </span>
                <span>Pulse →</span>
              </div>
              <PrivacyAmount
                paise={pulse.netWorth}
                className="font-display text-sm font-bold text-ink mt-0.5 block"
              />
            </button>
          )}
          <div className="px-3 text-[11px] text-ink-muted">
            Offline-First · Local Vault
          </div>
        </div>
      </aside>

      {/* Mobile Floating Liquid Pill Dock (< md) */}
      <nav
        ref={mobileNavRef}
        aria-label="Primary Navigation"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 px-3 pb-3 safe-bottom pointer-events-none"
      >
        <div className="pointer-events-auto mx-auto max-w-md rounded-full bg-surface/95 backdrop-blur-md border border-border shadow-lg px-1.5 py-1.5 flex items-center justify-between gap-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center min-w-[48px] min-h-[46px] flex-1 rounded-full px-1 py-1 transition-colors select-none",
                  isActive ? "text-accent-fg" : "text-ink-muted"
                )}
              >
                {isActive && (
                  <span
                    data-liquid-pill=""
                    data-flip-id="hisaab-mobile-pill"
                    className="absolute inset-0 rounded-full bg-accent shadow-sm"
                  />
                )}
                <Icon className="relative z-10 h-4 w-4 shrink-0" />
                <span className="relative z-10 text-[10px] font-medium leading-tight mt-0.5 font-display">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}