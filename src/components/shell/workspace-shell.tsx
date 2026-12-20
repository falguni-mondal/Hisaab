"use client";

import { useRef, useState } from "react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { useSmoothScroll } from "@/components/providers/smooth-scroll-provider";
import { LiquidPillNav, NAV_ITEMS } from "@/components/shell/liquid-pill-nav";
import { TopBar } from "@/components/shell/top-bar";
import { SettingsSheet } from "@/components/shell/settings-sheet";
import {
  PinLockOverlay,
  usePinLockState,
} from "@/components/shell/pin-lock-overlay";
import { cn } from "@/lib/utils";
import type { ModuleId } from "@/types/hisaab";
import { CalculatorModule } from "@/modules/calculator/calculator-module";
import { WalletModule } from "@/modules/wallet/wallet-module";
import { DebtModule } from "@/modules/debt/debt-module";
import { InvoiceModule } from "@/modules/invoice/invoice-module";
import { ChandaModule } from "@/modules/chanda/chanda-module";
import { TripModule } from "@/modules/trip/trip-module";

export function WorkspaceShell() {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  const { getScrollY, scrollToY, refreshScrollTrigger } = useSmoothScroll();
  const scrollPositionsRef = useRef<Partial<Record<ModuleId, number>>>({});

  const [settingsOpen, setSettingsOpen] = useState(false);
  const { pinEnabled, locked, unlock, lockNow, refreshPinState } =
    usePinLockState();

  const handleSelectTab = (nextTab: ModuleId) => {
    if (nextTab === activeTab) return;

    scrollPositionsRef.current[activeTab] = getScrollY();
    setActiveTab(nextTab);

    requestAnimationFrame(() => {
      const savedY = scrollPositionsRef.current[nextTab] ?? 0;
      scrollToY(savedY, true);
      refreshScrollTrigger();
    });
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <LiquidPillNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      <div className="md:pl-60 min-h-dvh flex flex-col">
        <TopBar
          pinEnabled={pinEnabled}
          onLockNow={lockNow}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Keep-Alive Mounted Modules (All 6 Live) */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-6 pt-5 pb-28 md:pb-10">
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <div
                key={item.id}
                role="tabpanel"
                aria-hidden={!isActive}
                className={cn(isActive ? "block" : "hidden")}
              >
                {item.id === "wallet" ? (
                  <WalletModule />
                ) : item.id === "invoice" ? (
                  <InvoiceModule />
                ) : item.id === "debt" ? (
                  <DebtModule />
                ) : item.id === "calculator" ? (
                  <CalculatorModule />
                ) : item.id === "chanda" ? (
                  <ChandaModule />
                ) : (
                  <TripModule />
                )}
              </div>
            );
          })}
        </main>
      </div>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        pinEnabled={pinEnabled}
        onPinChanged={refreshPinState}
      />

      <PinLockOverlay locked={locked} onUnlock={unlock} />
    </div>
  );
}