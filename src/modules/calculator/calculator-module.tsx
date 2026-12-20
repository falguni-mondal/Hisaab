"use client";

import { useState } from "react";
import { Banknote, Calculator, Percent } from "lucide-react";
import { PaperTape } from "@/modules/calculator/paper-tape";
import { CashCounter } from "@/modules/calculator/cash-counter";
import { FinancialModes } from "@/modules/calculator/financial-modes";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { formatCurrency } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ModuleId, Paise } from "@/types/hisaab";

type CalcSubTab = "tape" | "cash" | "financial";

export function CalculatorModule() {
  const [subTab, setSubTab] = useState<CalcSubTab>("tape");
  const [sendPayload, setSendPayload] = useState<{
    paise: Paise;
    label: string;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  const handleDispatch = async (target: ModuleId) => {
    if (!sendPayload) return;
    // Copy exact amount cleanly; Phase 11 wires direct form auto-fill per module
    try {
      await navigator.clipboard.writeText((sendPayload.paise / 100).toFixed(2));
    } catch {
      // Ignore clipboard permission denials
    }
    setSendPayload(null);
    setActiveTab(target);
    setToast(
      `Ready in ${target.toUpperCase()} (${formatCurrency(sendPayload.paise)} copied)`
    );
    setTimeout(() => setToast(null), 2600);
  };

  const modes: { id: CalcSubTab; label: string; icon: typeof Calculator }[] = [
    { id: "tape", label: "Paper Tape", icon: Calculator },
    { id: "cash", label: "Cash Counter", icon: Banknote },
    { id: "financial", label: "GST / EMI / SIP", icon: Percent },
  ];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Smart Calculator
          </h1>
          <p className="text-xs text-ink-muted">
            Editable paper tape, Indian cash counter &amp; offline financial suite
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-surface border border-border rounded-2xl p-1">
          {modes.map((m) => {
            const Icon = m.icon;
            const active = subTab === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSubTab(m.id)}
                className={cn(
                  "min-h-[38px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer",
                  active
                    ? "bg-accent text-accent-fg shadow-xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {toast && (
        <div className="rounded-xl bg-accent/15 border border-accent/30 px-3.5 py-2 text-xs font-medium text-accent">
          {toast}
        </div>
      )}

      {/* Keep all 3 sub-modes mounted so switching between Cash Counter & Tape never resets state */}
      <div className={cn(subTab === "tape" ? "block" : "hidden")}>
        <PaperTape
          onSendAmount={(paise, label) => setSendPayload({ paise, label })}
        />
      </div>
      <div className={cn(subTab === "cash" ? "block" : "hidden")}>
        <CashCounter
          onSendAmount={(paise, label) => setSendPayload({ paise, label })}
        />
      </div>
      <div className={cn(subTab === "financial" ? "block" : "hidden")}>
        <FinancialModes
          onSendAmount={(paise, label) => setSendPayload({ paise, label })}
        />
      </div>

      <BottomSheet
        open={Boolean(sendPayload)}
        onClose={() => setSendPayload(null)}
        title="Send Calculated Total"
        description={sendPayload?.label}
      >
        {sendPayload && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-canvas border border-border p-4 text-center">
              <p className="text-xs text-ink-muted">Amount to send</p>
              <PrivacyAmount
                paise={sendPayload.paise}
                className="text-2xl font-bold text-accent mt-1"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { id: "wallet", label: "Wallet Entry" },
                  { id: "debt", label: "Udhaar Ledger" },
                  { id: "chanda", label: "Chanda Book" },
                  { id: "trip", label: "Trip Expense" },
                ] as const
              ).map((dest) => (
                <button
                  key={dest.id}
                  type="button"
                  onClick={() => void handleDispatch(dest.id)}
                  className="min-h-[48px] rounded-xl bg-surface border border-border hover:border-accent text-xs font-semibold text-ink cursor-pointer"
                >
                  {dest.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}