"use client";

import { useState } from "react";
import { BellRing, Check, Plus, Trash2 } from "lucide-react";
import { createSyncMeta, getLocalDb, softDeleteRecord, touchSyncMeta } from "@/lib/dexie";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { EXPENSE_CATEGORIES } from "@/modules/wallet/nl-parser";
import { cn, getLocalIsoDate, getLocalMonthKey } from "@/lib/utils";
import type {
  Paise,
  RecurringRule,
  Wallet,
  WalletBudget,
  WalletTransaction,
} from "@/types/hisaab";

interface WalletAnalyticsProps {
  totalBalance: Paise;
  transactions: WalletTransaction[];
  budgets: WalletBudget[];
  recurringRules: RecurringRule[];
  wallets: Wallet[];
}

export function WalletAnalytics({
  totalBalance,
  transactions,
  budgets,
  recurringRules,
  wallets,
}: WalletAnalyticsProps) {
  const [avgPeriod, setAvgPeriod] = useState<"daily" | "monthly" | "yearly">("monthly");

  // Budget form state
  const [budgetCat, setBudgetCat] = useState<string>("Food");
  const [budgetLimit, setBudgetLimit] = useState<Paise>(0);
  const [budgetError, setBudgetError] = useState<string | null>(null);

  // Recurring rule form state
  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState<Paise>(0);
  const [recDay, setRecDay] = useState("5");
  const [recCat, setRecCat] = useState<string>("Subscriptions");
  const [recError, setRecError] = useState<string | null>(null);

  const now = new Date();
  const currentMonthKey = getLocalMonthKey(now); // YYYY-MM (local)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dayOfMonth = Math.max(1, now.getDate());
  const daysLeft = Math.max(1, daysInMonth - dayOfMonth + 1);

  // Exclude transfers & opening capital from income/expense analytics
  const monthTxs = transactions.filter(
    (t) => t.date.startsWith(currentMonthKey) && (t.type === "income" || t.type === "expense")
  );
  const monthIncome = monthTxs
    .filter((t) => t.type === "income")
    .reduce((acc, t) => acc + t.amount, 0);
  const monthExpense = monthTxs
    .filter((t) => t.type === "expense")
    .reduce((acc, t) => acc + t.amount, 0);

  const dailyBurn = Math.round(monthExpense / dayOfMonth);
  const dailyIncome = Math.round(monthIncome / dayOfMonth);

  const avgIncome =
    avgPeriod === "daily"
      ? dailyIncome
      : avgPeriod === "monthly"
        ? monthIncome
        : monthIncome * 12;
  const avgExpense =
    avgPeriod === "daily"
      ? dailyBurn
      : avgPeriod === "monthly"
        ? monthExpense
        : monthExpense * 12;

  const savingsRate =
    monthIncome > 0 ? ((monthIncome - monthExpense) / monthIncome) * 100 : 0;

  const runwayDays =
    dailyBurn > 0 ? Math.max(0, Math.floor(totalBalance / dailyBurn)) : null;

  const activeBudgets = budgets.filter((b) => b.monthKey === currentMonthKey);
  const totalBudgetLimit = activeBudgets.reduce((acc, b) => acc + b.monthlyLimit, 0);
  const remainingBudget =
    totalBudgetLimit > 0
      ? Math.max(0, totalBudgetLimit - monthExpense)
      : Math.max(0, monthIncome - monthExpense);
  const dailySafeToSpend = Math.round(remainingBudget / daysLeft);

  const spentByCategory = new Map<string, Paise>();
  for (const tx of monthTxs) {
    if (tx.type === "expense") {
      spentByCategory.set(tx.category, (spentByCategory.get(tx.category) || 0) + tx.amount);
    }
  }

  const handleSaveBudget = async () => {
    if (budgetLimit <= 0) {
      setBudgetError("Enter a monthly limit greater than ₹0.");
      return;
    }
    setBudgetError(null);
    const db = getLocalDb();
    const existing = activeBudgets.find((b) => b.category === budgetCat);
    if (existing) {
      await db.walletBudgets.update(existing.id, {
        monthlyLimit: budgetLimit,
        ...touchSyncMeta(),
      });
    } else {
      await db.walletBudgets.put({
        ...createSyncMeta(),
        category: budgetCat,
        monthlyLimit: budgetLimit,
        monthKey: currentMonthKey,
      });
    }
    setBudgetLimit(0);
  };

  const handleAddRecurring = async () => {
    if (!wallets[0]) {
      setRecError("Create a wallet first before adding a recurring reminder.");
      return;
    }
    if (!recTitle.trim()) {
      setRecError("Enter a reminder title (e.g., Broadband).");
      return;
    }
    if (recAmount <= 0) {
      setRecError("Enter an amount greater than ₹0.");
      return;
    }
    setRecError(null);
    await getLocalDb().recurringRules.put({
      ...createSyncMeta(),
      walletId: wallets[0].id,
      title: recTitle.trim(),
      type: "expense",
      amount: recAmount,
      category: recCat,
      paymentMode: "upi",
      dayOfMonth: Math.max(1, Math.min(28, Number.parseInt(recDay, 10) || 1)),
      active: true,
      lastTriggeredMonth: null,
    });
    setRecTitle("");
    setRecAmount(0);
  };

  const handleLogRecurring = async (rule: RecurringRule) => {
    const db = getLocalDb();
    await db.transaction("rw", [db.walletTransactions, db.recurringRules], async () => {
      await db.walletTransactions.put({
        ...createSyncMeta(),
        walletId: rule.walletId,
        type: rule.type,
        amount: rule.amount,
        category: rule.category,
        paymentMode: rule.paymentMode,
        note: `${rule.title} (Recurring)`,
        date: getLocalIsoDate(),
        sourceRefId: `recurring:${rule.id}:${currentMonthKey}`,
      });
      await db.recurringRules.update(rule.id, {
        lastTriggeredMonth: currentMonthKey,
        ...touchSyncMeta(),
      });
    });
  };

  return (
    <div className="space-y-4">
      {/* Selective Averages & Burn Rate */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-ink">
            Burn Rate &amp; Selective Averages
          </h2>
          <div className="flex gap-1 bg-canvas border border-border rounded-xl p-1">
            {(["daily", "monthly", "yearly"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setAvgPeriod(p)}
                className={cn(
                  "px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer",
                  avgPeriod === p
                    ? "bg-accent text-accent-fg"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="rounded-xl bg-canvas border border-border p-3">
            <p className="text-[11px] text-ink-muted capitalize">{avgPeriod} Avg Income</p>
            <PrivacyAmount paise={avgIncome} className="text-sm font-bold text-income mt-1" />
          </div>
          <div className="rounded-xl bg-canvas border border-border p-3">
            <p className="text-[11px] text-ink-muted capitalize">{avgPeriod} Avg Expense</p>
            <PrivacyAmount paise={avgExpense} className="text-sm font-bold text-expense mt-1" />
          </div>
          <div className="rounded-xl bg-canvas border border-border p-3">
            <p className="text-[11px] text-ink-muted">Daily Safe-to-Spend</p>
            <PrivacyAmount paise={dailySafeToSpend} className="text-sm font-bold text-accent mt-1" />
          </div>
          <div className="rounded-xl bg-canvas border border-border p-3">
            <p className="text-[11px] text-ink-muted">Savings Rate</p>
            <p className="font-mono text-sm font-bold text-ink mt-1">
              {savingsRate.toFixed(1)}%
            </p>
          </div>
          <div className="rounded-xl bg-canvas border border-border p-3 col-span-2 lg:col-span-1">
            <p className="text-[11px] text-ink-muted">Runway</p>
            <p className="font-mono text-sm font-bold text-ink mt-1">
              {runwayDays === null ? "∞ days" : `${runwayDays} days`}
            </p>
          </div>
        </div>
      </div>

      {/* Category Budgets (80% amber / 100% red) */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-ink">
          Monthly Category Budgets ({currentMonthKey})
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            value={budgetCat}
            onChange={(e) => setBudgetCat(e.target.value)}
            className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <MoneyInput
            valuePaise={budgetLimit}
            onChangePaise={(v) => {
              setBudgetLimit(v);
              if (budgetError) setBudgetError(null);
            }}
            placeholder="Monthly limit"
          />
          <button
            type="button"
            onClick={() => void handleSaveBudget()}
            className="min-h-[44px] rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Set Budget
          </button>
        </div>
        {budgetError && (
          <p className="text-xs font-medium text-expense">{budgetError}</p>
        )}

        {activeBudgets.length === 0 ? (
          <p className="text-xs text-ink-muted">No category budgets set for this month yet.</p>
        ) : (
          <div className="space-y-3 pt-1">
            {activeBudgets.map((b) => {
              const spent = spentByCategory.get(b.category) || 0;
              const pct = b.monthlyLimit > 0 ? Math.round((spent / b.monthlyLimit) * 100) : 0;
              const barColor =
                pct >= 100 ? "bg-expense" : pct >= 80 ? "bg-pending" : "bg-accent";
              return (
                <div key={b.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-ink">{b.category}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-ink-muted">
                        <PrivacyAmount paise={spent} /> / <PrivacyAmount paise={b.monthlyLimit} /> ({pct}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => void softDeleteRecord(getLocalDb().walletBudgets, b.id)}
                        className="text-ink-muted hover:text-expense cursor-pointer"
                        aria-label={`Delete ${b.category} budget`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-canvas overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all", barColor)}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recurring / Subscription Reminders */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-3">
        <h2 className="font-display text-sm font-semibold text-ink flex items-center gap-1.5">
          <BellRing className="h-4 w-4 text-accent" />
          Recurring &amp; Subscription Reminders
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={recTitle}
            onChange={(e) => {
              setRecTitle(e.target.value);
              if (recError) setRecError(null);
            }}
            placeholder="Title (e.g., Broadband)"
            className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />
          <MoneyInput
            valuePaise={recAmount}
            onChangePaise={(v) => {
              setRecAmount(v);
              if (recError) setRecError(null);
            }}
            placeholder="Amount"
          />
          <div className="flex gap-1.5">
            <select
              value={recCat}
              onChange={(e) => setRecCat(e.target.value)}
              className="flex-1 min-h-[44px] rounded-xl bg-canvas border border-border px-2 text-xs text-ink"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="numeric"
              value={recDay}
              onChange={(e) => setRecDay(e.target.value.replace(/\D/g, ""))}
              title="Day of month (1-28)"
              placeholder="Day"
              className="w-14 min-h-[44px] rounded-xl bg-canvas border border-border px-2 text-center font-mono text-xs text-ink"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleAddRecurring()}
            className="min-h-[44px] rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
          >
            Add Reminder
          </button>
        </div>
        {recError && (
          <p className="text-xs font-medium text-expense">{recError}</p>
        )}

        {recurringRules.length > 0 && (
          <div className="divide-y divide-border/60">
            {recurringRules.map((rule) => {
              const loggedThisMonth = rule.lastTriggeredMonth === currentMonthKey;
              return (
                <div
                  key={rule.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-ink">{rule.title}</p>
                    <p className="text-ink-muted">
                      Day {rule.dayOfMonth} · {rule.category} · <PrivacyAmount paise={rule.amount} />
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {loggedThisMonth ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-income/10 text-income font-semibold">
                        <Check className="h-3.5 w-3.5" /> Logged
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleLogRecurring(rule)}
                        className="min-h-[34px] px-3 rounded-lg bg-accent text-accent-fg font-semibold cursor-pointer"
                      >
                        Log Now
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void softDeleteRecord(getLocalDb().recurringRules, rule.id)}
                      className="text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}