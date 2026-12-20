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
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { MoneyInput } from "@/components/ui/money-input";
import { cn } from "@/lib/utils";
import type { ModuleId, Paise } from "@/types/hisaab";
import { CalculatorModule } from "@/modules/calculator/calculator-module";
import { WalletModule } from "@/modules/wallet/wallet-module";
import { DebtModule } from "@/modules/debt/debt-module";
import { InvoiceModule } from "@/modules/invoice/invoice-module";
import { ChandaModule } from "@/modules/chanda/chanda-module";

function ModulePlaceholder({ id, label }: { id: ModuleId; label: string }) {
  const [samplePaise, setSamplePaise] = useState<Paise>(12500050);

  return (
    <section className="space-y-4">
      <div className="rounded-2xl bg-surface border border-border p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-2xl font-bold text-ink">
              {label}
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Module ready for build · ID:{" "}
              <code className="font-mono">{id}</code>
            </p>
          </div>
          <PrivacyAmount
            paise={samplePaise}
            className="text-lg font-semibold text-income"
          />
        </div>

        <label className="block space-y-1.5 max-w-xs">
          <span className="text-xs font-medium text-ink-muted">
            MoneyInput + PrivacyAmount Live Check
          </span>
          <MoneyInput valuePaise={samplePaise} onChangePaise={setSamplePaise} />
        </label>
      </div>
    </section>
  );
}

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

        {/* Keep-Alive Mounted Modules */}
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
                  <ModulePlaceholder id={item.id} label={item.label} />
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