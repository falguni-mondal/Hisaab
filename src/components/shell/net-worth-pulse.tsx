"use client";

import { useLiveQuery } from "dexie-react-hooks";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  FileText,
  HandCoins,
  Plane,
  Search,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { getLocalDb } from "@/lib/dexie";
import { cn, getLocalIsoDate } from "@/lib/utils";
import { computeDebtEntry } from "@/modules/debt/interest-engine";
import type { ModuleId, Paise } from "@/types/hisaab";

export interface NetWorthSummary {
  liquidCash: Paise;
  udhaarReceive: Paise;
  udhaarPay: Paise;
  unpaidInvoicesPaise: Paise;
  unpaidInvoicesCount: number;
  overdueInvoicesCount: number;
  agingDebtCount: number;
  netWorth: Paise;
  income30d: Paise;
  expense30d: Paise;
  savings30d: Paise;
  savingsRatePct: number | null;
  walletCount: number;
  activeTripsCount: number;
  booksCount: number;
}

const EMPTY_SUMMARY: NetWorthSummary = {
  liquidCash: 0,
  udhaarReceive: 0,
  udhaarPay: 0,
  unpaidInvoicesPaise: 0,
  unpaidInvoicesCount: 0,
  overdueInvoicesCount: 0,
  agingDebtCount: 0,
  netWorth: 0,
  income30d: 0,
  expense30d: 0,
  savings30d: 0,
  savingsRatePct: null,
  walletCount: 0,
  activeTripsCount: 0,
  booksCount: 0,
};

export function useNetWorthSummary(): NetWorthSummary {
  return (
    useLiveQuery(async (): Promise<NetWorthSummary> => {
      const db = getLocalDb();
      const [
        wallets,
        transactions,
        invoices,
        debtContacts,
        debtEntries,
        debtPayments,
        trips,
        books,
      ] = await Promise.all([
        db.wallets.filter((w) => !w.deletedAt && !w.archived).toArray(),
        db.walletTransactions.filter((t) => !t.deletedAt).toArray(),
        db.invoices.filter((i) => !i.deletedAt).toArray(),
        db.debtContacts.filter((c) => !c.deletedAt).toArray(),
        db.debtEntries.filter((e) => !e.deletedAt).toArray(),
        db.debtPayments.filter((p) => !p.deletedAt).toArray(),
        db.trips.filter((t) => !t.deletedAt).toArray(),
        db.chandaBooks.filter((b) => !b.deletedAt).toArray(),
      ]);

      // 1. Liquid Cash across active wallets
      const activeWalletIds = new Set(wallets.map((w) => w.id));
      const activeContactIds = new Set(debtContacts.map((c) => c.id));
      const balanceByWallet = new Map<string, Paise>();
      for (const w of wallets) {
        balanceByWallet.set(w.id, w.openingCapital);
      }

      const today = new Date();
      const todayIso = getLocalIsoDate(today);
      const cutoffDate = new Date(today);
      cutoffDate.setDate(cutoffDate.getDate() - 30);
      const cutoffIso = getLocalIsoDate(cutoffDate);

      let income30d: Paise = 0;
      let expense30d: Paise = 0;

      for (const tx of transactions) {
        if (tx.type === "income") {
          if (activeWalletIds.has(tx.walletId)) {
            balanceByWallet.set(
              tx.walletId,
              (balanceByWallet.get(tx.walletId) || 0) + tx.amount
            );
            if (tx.date >= cutoffIso && tx.date <= todayIso) {
              income30d += tx.amount;
            }
          }
        } else if (tx.type === "expense") {
          if (activeWalletIds.has(tx.walletId)) {
            balanceByWallet.set(
              tx.walletId,
              (balanceByWallet.get(tx.walletId) || 0) - tx.amount
            );
            if (tx.date >= cutoffIso && tx.date <= todayIso) {
              expense30d += tx.amount;
            }
          }
        } else if (tx.type === "transfer") {
          if (activeWalletIds.has(tx.walletId)) {
            balanceByWallet.set(
              tx.walletId,
              (balanceByWallet.get(tx.walletId) || 0) - tx.amount
            );
          }
          if (tx.toWalletId && activeWalletIds.has(tx.toWalletId)) {
            balanceByWallet.set(
              tx.toWalletId,
              (balanceByWallet.get(tx.toWalletId) || 0) + tx.amount
            );
          }
        }
      }

      let liquidCash: Paise = 0;
      for (const bal of balanceByWallet.values()) {
        liquidCash += bal;
      }

      // 2. Unpaid / Partial Invoices Receivable
      let unpaidInvoicesPaise: Paise = 0;
      let unpaidInvoicesCount = 0;
      let overdueInvoicesCount = 0;
      for (const inv of invoices) {
        const paid = Math.min(inv.paidAmount ?? 0, inv.grandTotal);
        const due = Math.max(0, inv.grandTotal - paid);
        if (due > 0 && inv.status !== "paid") {
          unpaidInvoicesPaise += due;
          unpaidInvoicesCount += 1;
          if (inv.status === "overdue" || (inv.dueDate && inv.dueDate < todayIso)) {
            overdueInvoicesCount += 1;
          }
        }
      }

      // 3. Udhaar Receivables & Payables (with accrued interest)
      let udhaarReceive: Paise = 0;
      let udhaarPay: Paise = 0;
      let agingDebtCount = 0;
      const nowMs = Date.now();
      for (const entry of debtEntries) {
        if (!activeContactIds.has(entry.contactId)) continue;
        const comp = computeDebtEntry(entry, debtPayments, nowMs);
        if (entry.direction === "receive") {
          udhaarReceive += comp.remainingPaise;
        } else {
          udhaarPay += comp.remainingPaise;
        }
        if (comp.agingBadge === "30d" || comp.agingBadge === "60d+") {
          agingDebtCount += 1;
        }
      }

      const netWorth =
        liquidCash + udhaarReceive + unpaidInvoicesPaise - udhaarPay;
      const savings30d = income30d - expense30d;
      const savingsRatePct =
        income30d > 0 ? Math.round((savings30d / income30d) * 100) : null;

      return {
        liquidCash,
        udhaarReceive,
        udhaarPay,
        unpaidInvoicesPaise,
        unpaidInvoicesCount,
        overdueInvoicesCount,
        agingDebtCount,
        netWorth,
        income30d,
        expense30d,
        savings30d,
        savingsRatePct,
        walletCount: wallets.length,
        activeTripsCount: trips.length,
        booksCount: books.length,
      };
    }, []) ?? EMPTY_SUMMARY
  );
}

interface NetWorthPulseSheetProps {
  open: boolean;
  onClose: () => void;
  onNavigateTab: (tab: ModuleId) => void;
  onOpenSearch: () => void;
}

export function NetWorthPulseSheet({
  open,
  onClose,
  onNavigateTab,
  onOpenSearch,
}: NetWorthPulseSheetProps) {
  const pulse = useNetWorthSummary();

  const jumpTo = (tab: ModuleId) => {
    onClose();
    onNavigateTab(tab);
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Net-Worth Pulse"
      description="Live offline rollup across Wallets, Invoices, and Udhaar."
      className="md:max-w-xl"
    >
      <div className="space-y-4">
        {/* Hero Net Worth Card */}
        <div className="rounded-2xl bg-gradient-to-br from-accent/14 via-surface to-surface border border-accent/30 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-accent flex items-center gap-1.5">
              <TrendingUp className="h-3.5 w-3.5" />
              True Net Worth
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSearch();
              }}
              className="min-h-[30px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="h-3 w-3 text-accent" />
              Search All
            </button>
          </div>
          <PrivacyAmount
            paise={pulse.netWorth}
            className={cn(
              "font-display text-3xl font-bold block",
              pulse.netWorth < 0 ? "text-expense" : "text-ink"
            )}
          />
          <p className="text-[11px] text-ink-muted">
            Liquid Cash + Invoice Dues + Udhaar Receivables − Udhaar Payables
          </p>
        </div>

        {/* 4-Tile Assets & Liabilities Breakdown */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => jumpTo("wallet")}
            className="rounded-2xl bg-canvas border border-border hover:border-accent/50 p-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span className="flex items-center gap-1 font-medium">
                <Wallet className="h-3.5 w-3.5 text-accent" />
                Liquid Cash
              </span>
              <span>{pulse.walletCount}w</span>
            </div>
            <PrivacyAmount
              paise={pulse.liquidCash}
              className="text-base font-bold text-ink mt-1 block"
            />
          </button>

          <button
            type="button"
            onClick={() => jumpTo("invoice")}
            className="rounded-2xl bg-canvas border border-border hover:border-accent/50 p-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span className="flex items-center gap-1 font-medium">
                <FileText className="h-3.5 w-3.5 text-accent" />
                Invoice Dues
              </span>
              <span>{pulse.unpaidInvoicesCount} open</span>
            </div>
            <PrivacyAmount
              paise={pulse.unpaidInvoicesPaise}
              className="text-base font-bold text-pending mt-1 block"
            />
          </button>

          <button
            type="button"
            onClick={() => jumpTo("debt")}
            className="rounded-2xl bg-canvas border border-border hover:border-income/50 p-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1 text-[11px] text-ink-muted font-medium">
              <ArrowDownLeft className="h-3.5 w-3.5 text-income" />
              Udhaar To Receive
            </div>
            <PrivacyAmount
              paise={pulse.udhaarReceive}
              className="text-base font-bold text-income mt-1 block"
            />
          </button>

          <button
            type="button"
            onClick={() => jumpTo("debt")}
            className="rounded-2xl bg-canvas border border-border hover:border-expense/50 p-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-1 text-[11px] text-ink-muted font-medium">
              <ArrowUpRight className="h-3.5 w-3.5 text-expense" />
              Udhaar To Pay
            </div>
            <PrivacyAmount
              paise={pulse.udhaarPay}
              className="text-base font-bold text-expense mt-1 block"
            />
          </button>
        </div>

        {/* 30-Day Cashflow & Savings */}
        <div className="rounded-2xl bg-canvas border border-border p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-ink">
              Last 30 Days Cashflow
            </span>
            {pulse.savingsRatePct !== null && (
              <span
                className={cn(
                  "px-2 py-0.5 rounded-md text-[10px] font-bold",
                  pulse.savingsRatePct >= 0
                    ? "bg-income/15 text-income"
                    : "bg-expense/15 text-expense"
                )}
              >
                {pulse.savingsRatePct >= 0
                  ? `Saved ${pulse.savingsRatePct}%`
                  : `Deficit ${Math.abs(pulse.savingsRatePct)}%`}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="min-w-0 overflow-hidden">
              <span className="text-[11px] text-ink-muted block truncate">Income</span>
              <PrivacyAmount
                paise={pulse.income30d}
                omitZeroPaise
                className="text-[11px] sm:text-xs font-bold text-income block truncate"
              />
            </div>
            <div className="min-w-0 overflow-hidden">
              <span className="text-[11px] text-ink-muted block truncate">Expense</span>
              <PrivacyAmount
                paise={pulse.expense30d}
                omitZeroPaise
                className="text-[11px] sm:text-xs font-bold text-expense block truncate"
              />
            </div>
            <div className="min-w-0 overflow-hidden">
              <span className="text-[11px] text-ink-muted block truncate">Net</span>
              <PrivacyAmount
                paise={pulse.savings30d}
                omitZeroPaise
                className={cn(
                  "text-[11px] sm:text-xs font-bold block truncate",
                  pulse.savings30d >= 0 ? "text-ink" : "text-expense"
                )}
              />
            </div>
          </div>
        </div>

        {/* Actionable Alerts (only shown when attention needed) */}
        {(pulse.overdueInvoicesCount > 0 || pulse.agingDebtCount > 0) && (
          <div className="space-y-2">
            {pulse.overdueInvoicesCount > 0 && (
              <button
                type="button"
                onClick={() => jumpTo("invoice")}
                className="w-full rounded-xl bg-expense/10 border border-expense/25 px-3 py-2.5 flex items-center justify-between text-xs text-expense font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {pulse.overdueInvoicesCount} overdue invoice
                  {pulse.overdueInvoicesCount === 1 ? "" : "s"} awaiting payment
                </span>
                <span>Open →</span>
              </button>
            )}
            {pulse.agingDebtCount > 0 && (
              <button
                type="button"
                onClick={() => jumpTo("debt")}
                className="w-full rounded-xl bg-warning/10 border border-warning/25 px-3 py-2.5 flex items-center justify-between text-xs text-warning font-semibold cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <HandCoins className="h-4 w-4 shrink-0" />
                  {pulse.agingDebtCount} aging Udhaar entr
                  {pulse.agingDebtCount === 1 ? "y" : "ies"} (30d+ overdue)
                </span>
                <span>Open →</span>
              </button>
            )}
          </div>
        )}

        {/* Quick Module Counts */}
        <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-ink-muted">
          <button
            type="button"
            onClick={() => jumpTo("chanda")}
            className="flex-1 min-h-[38px] rounded-xl bg-canvas border border-border hover:border-accent/50 px-3 flex items-center justify-center gap-1.5 font-semibold text-ink cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 text-accent" />
            {pulse.booksCount} Book{pulse.booksCount === 1 ? "" : "s"}
          </button>
          <button
            type="button"
            onClick={() => jumpTo("trip")}
            className="flex-1 min-h-[38px] rounded-xl bg-canvas border border-border hover:border-accent/50 px-3 flex items-center justify-center gap-1.5 font-semibold text-ink cursor-pointer"
          >
            <Plane className="h-3.5 w-3.5 text-accent" />
            {pulse.activeTripsCount} Trip{pulse.activeTripsCount === 1 ? "" : "s"}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
