"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  CheckCircle2,
  Pause,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { showToast } from "@/lib/ui-feedback";
import { cn, formatDisplayDate, getLocalIsoDate, getLocalMonthKey } from "@/lib/utils";
import { EXPENSE_CATEGORIES } from "@/modules/wallet/nl-parser";
import type {
  Paise,
  PaymentMode,
  RecurringRule,
  SavingsGoal,
  Wallet,
  WalletTransaction,
} from "@/types/hisaab";

const GOAL_COLORS = [
  "#0D9488",
  "#2563EB",
  "#7C3AED",
  "#D97706",
  "#E11D48",
  "#059669",
] as const;

interface WalletGoalsAutopayProps {
  wallets: Wallet[];
  transactions: WalletTransaction[];
  recurringRules: RecurringRule[];
  savingsGoals: SavingsGoal[];
}

interface DetectedCandidate {
  key: string;
  title: string;
  amount: Paise;
  category: string;
  paymentMode: PaymentMode;
  dayOfMonth: number;
  walletId: string;
  monthsSeen: number;
}

export function WalletGoalsAutopay({
  wallets,
  transactions,
  recurringRules,
  savingsGoals,
}: WalletGoalsAutopayProps) {
  const now = new Date();
  const currentMonthKey = getLocalMonthKey(now);
  const todayDay = now.getDate();

  // AutoPay / Subscription sheet state
  const [ruleOpen, setRuleOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RecurringRule | null>(null);
  const [ruleTitle, setRuleTitle] = useState("");
  const [ruleAmount, setRuleAmount] = useState<Paise>(0);
  const [ruleCategory, setRuleCategory] = useState<string>("Subscriptions");
  const [ruleMode, setRuleMode] = useState<PaymentMode>("upi");
  const [ruleDay, setRuleDay] = useState("5");
  const [ruleWalletId, setRuleWalletId] = useState(wallets[0]?.id ?? "");
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Savings Goal sheet state
  const [goalOpen, setGoalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | null>(null);
  const [goalTitle, setGoalTitle] = useState("");
  const [goalTarget, setGoalTarget] = useState<Paise>(0);
  const [goalSaved, setGoalSaved] = useState<Paise>(0);
  const [goalDate, setGoalDate] = useState("");
  const [goalWalletId, setGoalWalletId] = useState(wallets[0]?.id ?? "");
  const [goalColor, setGoalColor] = useState<string>(GOAL_COLORS[0]);
  const [goalError, setGoalError] = useState<string | null>(null);

  // Contribute sheet state
  const [contribGoal, setContribGoal] = useState<SavingsGoal | null>(null);
  const [contribAmount, setContribAmount] = useState<Paise>(0);
  const [contribDeductWallet, setContribDeductWallet] = useState(false);

  // Auto-detect recurring expense patterns from past wallet transactions
  const detectedCandidates = useMemo<DetectedCandidate[]>(() => {
    const trackedTitles = new Set(
      recurringRules.map((r) => r.title.trim().toLowerCase())
    );
    const groups = new Map<
      string,
      { months: Set<string>; latest: WalletTransaction }
    >();

    for (const tx of transactions) {
      if (tx.type !== "expense") continue;
      const label = (tx.note || tx.category).trim();
      if (!label) continue;
      const key = label.toLowerCase();
      if (trackedTitles.has(key)) continue;

      const ym = tx.date.slice(0, 7);
      const existing = groups.get(key);
      if (!existing) {
        groups.set(key, { months: new Set([ym]), latest: tx });
      } else {
        existing.months.add(ym);
        if (tx.date > existing.latest.date) existing.latest = tx;
      }
    }

    const out: DetectedCandidate[] = [];
    for (const [key, g] of groups.entries()) {
      if (g.months.size >= 2) {
        const day = Math.min(
          28,
          Math.max(1, Number.parseInt(g.latest.date.slice(8, 10), 10) || 1)
        );
        out.push({
          key,
          title: (g.latest.note || g.latest.category).trim(),
          amount: g.latest.amount,
          category: g.latest.category,
          paymentMode: g.latest.paymentMode,
          dayOfMonth: day,
          walletId: g.latest.walletId,
          monthsSeen: g.months.size,
        });
      }
    }
    return out.sort((a, b) => b.amount - a.amount).slice(0, 5);
  }, [transactions, recurringRules]);

  const activeExpenseRules = recurringRules.filter(
    (r) => r.active && r.type === "expense"
  );
  const monthlyFixedBurn = activeExpenseRules.reduce(
    (acc, r) => acc + r.amount,
    0
  );
  const pendingThisMonth = activeExpenseRules.filter(
    (r) => r.lastTriggeredMonth !== currentMonthKey
  );

  const totalGoalsSaved = savingsGoals.reduce(
    (acc, g) => acc + g.savedAmount,
    0
  );
  const totalGoalsTarget = savingsGoals.reduce(
    (acc, g) => acc + g.targetAmount,
    0
  );
  const overallGoalPct =
    totalGoalsTarget > 0
      ? Math.min(100, Math.round((totalGoalsSaved / totalGoalsTarget) * 100))
      : 0;

  const openNewRule = () => {
    setEditingRule(null);
    setRuleTitle("");
    setRuleAmount(0);
    setRuleCategory("Subscriptions");
    setRuleMode("upi");
    setRuleDay(String(Math.min(28, todayDay)));
    setRuleWalletId(wallets[0]?.id ?? "");
    setRuleError(null);
    setRuleOpen(true);
  };

  const openEditRule = (rule: RecurringRule) => {
    setEditingRule(rule);
    setRuleTitle(rule.title);
    setRuleAmount(rule.amount);
    setRuleCategory(rule.category);
    setRuleMode(rule.paymentMode);
    setRuleDay(String(rule.dayOfMonth));
    setRuleWalletId(rule.walletId || wallets[0]?.id || "");
    setRuleError(null);
    setRuleOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const wId = ruleWalletId || wallets[0]?.id;
    if (!ruleTitle.trim()) {
      setRuleError("Enter a subscription or AutoPay title.");
      return;
    }
    if (ruleAmount <= 0) {
      setRuleError("Enter a monthly amount greater than ₹0.");
      return;
    }
    if (!wId) {
      setRuleError("Create a wallet first to link this AutoPay rule.");
      return;
    }
    setRuleError(null);
    const day = Math.min(28, Math.max(1, Number.parseInt(ruleDay, 10) || 1));
    const db = getLocalDb();

    if (editingRule) {
      await db.recurringRules.update(editingRule.id, {
        walletId: wId,
        title: ruleTitle.trim(),
        amount: ruleAmount,
        category: ruleCategory,
        paymentMode: ruleMode,
        dayOfMonth: day,
        ...touchSyncMeta(),
      });
    } else {
      await db.recurringRules.put({
        ...createSyncMeta(),
        walletId: wId,
        title: ruleTitle.trim(),
        type: "expense",
        amount: ruleAmount,
        category: ruleCategory,
        paymentMode: ruleMode,
        dayOfMonth: day,
        active: true,
        lastTriggeredMonth: null,
      });
    }
    setEditingRule(null);
    setRuleOpen(false);
  };

  const handleTrackCandidate = async (cand: DetectedCandidate) => {
    await getLocalDb().recurringRules.put({
      ...createSyncMeta(),
      walletId: cand.walletId || wallets[0]?.id || "",
      title: cand.title,
      type: "expense",
      amount: cand.amount,
      category: cand.category,
      paymentMode: cand.paymentMode,
      dayOfMonth: cand.dayOfMonth,
      active: true,
      lastTriggeredMonth: null,
    });
  };

  const handleLogRuleNow = async (rule: RecurringRule) => {
    const db = getLocalDb();
    const sourceRefId = `recurring:${rule.id}:${currentMonthKey}`;
    await db.transaction(
      "rw",
      [db.walletTransactions, db.recurringRules],
      async () => {
        const exists = await db.walletTransactions
          .where("sourceRefId")
          .equals(sourceRefId)
          .filter((t) => t.deletedAt === null)
          .first();
        if (!exists) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: rule.walletId || wallets[0]?.id || "",
            toWalletId: null,
            type: rule.type,
            amount: rule.amount,
            category: rule.category,
            paymentMode: rule.paymentMode,
            note: `${rule.title} (AutoPay)`,
            date: getLocalIsoDate(),
            sourceRefId,
          });
        }
        await db.recurringRules.update(rule.id, {
          lastTriggeredMonth: currentMonthKey,
          ...touchSyncMeta(),
        });
      }
    );
  };

  const handleToggleRuleActive = async (rule: RecurringRule) => {
    await getLocalDb().recurringRules.update(rule.id, {
      active: !rule.active,
      ...touchSyncMeta(),
    });
  };

  const openCreateGoal = () => {
    setEditingGoal(null);
    setGoalTitle("");
    setGoalTarget(0);
    setGoalSaved(0);
    setGoalDate("");
    setGoalWalletId(wallets[0]?.id ?? "");
    setGoalColor(GOAL_COLORS[savingsGoals.length % GOAL_COLORS.length]);
    setGoalError(null);
    setGoalOpen(true);
  };

  const openEditGoal = (g: SavingsGoal) => {
    setEditingGoal(g);
    setGoalTitle(g.title);
    setGoalTarget(g.targetAmount);
    setGoalSaved(g.savedAmount);
    setGoalDate(g.targetDate ?? "");
    setGoalWalletId(g.linkedWalletId ?? wallets[0]?.id ?? "");
    setGoalColor(g.color || GOAL_COLORS[0]);
    setGoalError(null);
    setGoalOpen(true);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) {
      setGoalError("Enter a goal title.");
      return;
    }
    if (goalTarget <= 0) {
      setGoalError("Enter a target amount greater than ₹0.");
      return;
    }
    setGoalError(null);
    const db = getLocalDb();
    if (editingGoal) {
      await db.savingsGoals.update(editingGoal.id, {
        title: goalTitle.trim(),
        targetAmount: goalTarget,
        savedAmount: goalSaved,
        targetDate: goalDate || null,
        linkedWalletId: goalWalletId || null,
        color: goalColor,
        ...touchSyncMeta(),
      });
    } else {
      await db.savingsGoals.put({
        ...createSyncMeta(),
        title: goalTitle.trim(),
        targetAmount: goalTarget,
        savedAmount: goalSaved,
        targetDate: goalDate || null,
        linkedWalletId: goalWalletId || null,
        color: goalColor,
      });
    }
    setGoalOpen(false);
  };

  const handleConfirmContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal || contribAmount <= 0) return;
    const db = getLocalDb();
    await db.transaction(
      "rw",
      [db.savingsGoals, db.walletTransactions],
      async () => {
        await db.savingsGoals.update(contribGoal.id, {
          savedAmount: contribGoal.savedAmount + contribAmount,
          ...touchSyncMeta(),
        });

        const wId = contribGoal.linkedWalletId || wallets[0]?.id;
        if (contribDeductWallet && wId) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: wId,
            toWalletId: null,
            type: "expense",
            amount: contribAmount,
            category: "Other Expense",
            paymentMode: "upi",
            note: `Savings Goal: ${contribGoal.title}`,
            date: getLocalIsoDate(),
            sourceRefId: `goal-contrib:${contribGoal.id}:${Date.now()}`,
          });
        }
      }
    );
    setContribGoal(null);
    setContribAmount(0);
    setContribDeductWallet(false);
  };

  return (
    <div className="space-y-5">
      {/* ==================== 1. SAVINGS GOALS ==================== */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink flex items-center gap-1.5">
              <Target className="h-4 w-4 text-accent" />
              Savings Goals
            </h2>
            <p className="text-[11px] text-ink-muted">
              Earmark targets for Emergency Fund, Gadgets, Travel, or Festival
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateGoal}
            className="min-h-[38px] px-3 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> New Goal
          </button>
        </div>

        {savingsGoals.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl bg-canvas border border-border p-2.5 min-w-0 overflow-hidden">
              <span className="text-[10px] text-ink-muted block truncate">Saved</span>
              <PrivacyAmount
                paise={totalGoalsSaved}
                omitZeroPaise
                className="text-xs sm:text-sm font-bold text-income block truncate"
              />
            </div>
            <div className="rounded-xl bg-canvas border border-border p-2.5 min-w-0 overflow-hidden">
              <span className="text-[10px] text-ink-muted block truncate">Targets</span>
              <PrivacyAmount
                paise={totalGoalsTarget}
                omitZeroPaise
                className="text-xs sm:text-sm font-bold text-ink block truncate"
              />
            </div>
            <div className="rounded-xl bg-canvas border border-border p-2.5 min-w-0 overflow-hidden">
              <span className="text-[10px] text-ink-muted block truncate">Progress</span>
              <span className="font-mono text-xs sm:text-sm font-bold text-accent block truncate">
                {overallGoalPct}%
              </span>
            </div>
          </div>
        )}

        {savingsGoals.length === 0 ? (
          <div className="rounded-xl bg-canvas border border-dashed border-border p-6 text-center text-xs text-ink-muted">
            No savings goals yet. Create your first target to track progress offline.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {savingsGoals.map((goal) => {
              const pct =
                goal.targetAmount > 0
                  ? Math.min(
                      100,
                      Math.round((goal.savedAmount / goal.targetAmount) * 100)
                    )
                  : 0;
              const remaining = Math.max(0, goal.targetAmount - goal.savedAmount);
              const isDone = remaining === 0;

              let paceLabel: string | null = null;
              if (!isDone && goal.targetDate) {
                const msLeft =
                  new Date(goal.targetDate).getTime() - Date.now();
                const monthsLeft = Math.max(1, Math.ceil(msLeft / (30 * 86_400_000)));
                paceLabel = `${monthsLeft} mo left`;
              }

              return (
                <div
                  key={goal.id}
                  className="rounded-xl bg-canvas border border-border p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          style={{ backgroundColor: goal.color || "#0D9488" }}
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                        />
                        <h3 className="font-display text-sm font-bold text-ink truncate">
                          {goal.title}
                        </h3>
                      </div>
                      <p className="text-[11px] text-ink-muted mt-0.5">
                        {isDone
                          ? "Target reached!"
                          : goal.targetDate
                            ? `Target ${formatDisplayDate(goal.targetDate)}${paceLabel ? ` · ${paceLabel}` : ""}`
                            : "Open timeline"}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "font-mono text-xs font-bold px-2 py-0.5 rounded-md",
                        isDone
                          ? "bg-income/15 text-income"
                          : "bg-surface border border-border text-ink"
                      )}
                    >
                      {pct}%
                    </span>
                  </div>

                  {/* Progress Bar */}
                  <div className="h-2 rounded-full bg-surface border border-border/60 overflow-hidden">
                    <div
                      style={{
                        width: `${pct}%`,
                        backgroundColor: goal.color || "#0D9488",
                      }}
                      className="h-full rounded-full transition-all duration-300"
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs">
                    <PrivacyAmount
                      paise={goal.savedAmount}
                      className="font-bold text-ink"
                    />
                    <span className="text-[11px] text-ink-muted">
                      of <PrivacyAmount paise={goal.targetAmount} />
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                    <button
                      type="button"
                      onClick={() => {
                        setContribGoal(goal);
                        setContribAmount(0);
                        setContribDeductWallet(false);
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-accent text-accent-fg text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Savings
                    </button>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditGoal(goal)}
                        aria-label={`Edit ${goal.title}`}
                        className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void softDeleteRecord(
                            getLocalDb().savingsGoals,
                            goal.id
                          ).then(() => {
                            showToast({
                              message: `Deleted goal "${goal.title}"`,
                              onUndo: () =>
                                restoreSoftDeletedRecord(
                                  getLocalDb().savingsGoals,
                                  goal.id
                                ),
                            });
                          });
                        }}
                        aria-label={`Delete ${goal.title}`}
                        className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ==================== 2. SUBSCRIPTIONS & UPI AUTOPAY RADAR ==================== */}
      <div className="rounded-2xl bg-surface border border-border p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink flex items-center gap-1.5">
              <BellRing className="h-4 w-4 text-accent" />
              Subscriptions &amp; UPI AutoPay Radar
            </h2>
            <p className="text-[11px] text-ink-muted">
              Track monthly mandates, OTT, SIPs, Rent &amp; log in 1 tap without duplicates
            </p>
          </div>
          <button
            type="button"
            onClick={openNewRule}
            className="min-h-[38px] px-3 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" /> Add AutoPay
          </button>
        </div>

        {/* Radar Summary */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-canvas border border-border p-2.5">
            <span className="text-[10px] text-ink-muted block">
              Monthly Burn
            </span>
            <PrivacyAmount
              paise={monthlyFixedBurn}
              className="text-sm font-bold text-expense"
            />
          </div>
          <div className="rounded-xl bg-canvas border border-border p-2.5">
            <span className="text-[10px] text-ink-muted block">
              Yearly Run-Rate
            </span>
            <PrivacyAmount
              paise={monthlyFixedBurn * 12}
              className="text-sm font-bold text-ink"
            />
          </div>
          <div className="rounded-xl bg-canvas border border-border p-2.5">
            <span className="text-[10px] text-ink-muted block">
              Pending ({currentMonthKey})
            </span>
            <span className="font-mono text-sm font-bold text-pending">
              {pendingThisMonth.length}
            </span>
          </div>
        </div>

        {/* Auto-Detected Recurring Suggestions */}
        {detectedCandidates.length > 0 && (
          <div className="rounded-xl bg-accent/8 border border-accent/25 p-3 space-y-2">
            <div className="text-[11px] font-bold text-accent flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              Auto-Detected Recurring Spends
            </div>
            <div className="space-y-1.5">
              {detectedCandidates.map((cand) => (
                <div
                  key={cand.key}
                  className="flex items-center justify-between gap-2 text-xs bg-surface/90 border border-border rounded-lg px-2.5 py-2"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink truncate block">
                      {cand.title}
                    </span>
                    <span className="text-[10px] text-ink-muted">
                      Seen in {cand.monthsSeen} months · Day {cand.dayOfMonth}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PrivacyAmount
                      paise={cand.amount}
                      className="font-bold text-ink"
                    />
                    <button
                      type="button"
                      onClick={() => void handleTrackCandidate(cand)}
                      className="min-h-[28px] px-2.5 rounded-lg bg-accent text-accent-fg text-[11px] font-semibold cursor-pointer"
                    >
                      Track
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Active & Paused Rules */}
        {recurringRules.length === 0 ? (
          <div className="rounded-xl bg-canvas border border-dashed border-border p-6 text-center text-xs text-ink-muted">
            No subscriptions or AutoPay rules added yet.
          </div>
        ) : (
          <div className="divide-y divide-border/70 rounded-xl border border-border overflow-hidden">
            {recurringRules.map((rule) => {
              const loggedThisMonth =
                rule.lastTriggeredMonth === currentMonthKey;
              const diffDays = rule.dayOfMonth - todayDay;
              const dueBadge = loggedThisMonth
                ? { label: "Logged", cls: "bg-income/15 text-income" }
                : !rule.active
                  ? { label: "Paused", cls: "bg-canvas text-ink-muted" }
                  : diffDays === 0
                    ? { label: "Due today", cls: "bg-expense/15 text-expense" }
                    : diffDays < 0
                      ? {
                          label: `Overdue ${Math.abs(diffDays)}d`,
                          cls: "bg-expense/15 text-expense",
                        }
                      : {
                          label: `In ${diffDays}d`,
                          cls: "bg-pending/15 text-pending",
                        };

              return (
                <div
                  key={rule.id}
                  className={cn(
                    "p-3 flex flex-wrap items-center justify-between gap-2 bg-canvas/40",
                    !rule.active && "opacity-60"
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-ink truncate">
                        {rule.title}
                      </span>
                      <span
                        className={cn(
                          "px-1.5 py-0.5 rounded text-[10px] font-bold",
                          dueBadge.cls
                        )}
                      >
                        {dueBadge.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Day {rule.dayOfMonth} · {rule.category} ·{" "}
                      {rule.paymentMode.toUpperCase()}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <PrivacyAmount
                      paise={rule.amount}
                      className="text-xs font-bold text-ink mr-1"
                    />
                    {rule.active && !loggedThisMonth && (
                      <button
                        type="button"
                        onClick={() => void handleLogRuleNow(rule)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-income text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Log Now
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditRule(rule)}
                      aria-label={`Edit ${rule.title}`}
                      title="Edit rule"
                      className="p-1.5 rounded-lg bg-surface border border-border text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleRuleActive(rule)}
                      title={rule.active ? "Pause rule" : "Resume rule"}
                      className="p-1.5 rounded-lg bg-surface border border-border text-ink-muted hover:text-ink cursor-pointer"
                    >
                      {rule.active ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void softDeleteRecord(
                          getLocalDb().recurringRules,
                          rule.id
                        ).then(() => {
                          showToast({
                            message: `Deleted AutoPay "${rule.title}"`,
                            onUndo: () =>
                              restoreSoftDeletedRecord(
                                getLocalDb().recurringRules,
                                rule.id
                              ),
                          });
                        });
                      }}
                      aria-label={`Delete ${rule.title}`}
                      className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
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

      {/* Add / Edit AutoPay / Subscription Sheet */}
      <BottomSheet
        open={ruleOpen}
        onClose={() => {
          setRuleOpen(false);
          setEditingRule(null);
        }}
        title={editingRule ? "Edit Subscription / UPI AutoPay" : "Add Subscription / UPI AutoPay"}
        description="Tracked monthly on your Radar with 1-tap idempotent logging."
      >
        <form onSubmit={(e) => void handleSaveRule(e)} className="space-y-3.5">
          <input
            type="text"
            required
            value={ruleTitle}
            onChange={(e) => {
              setRuleTitle(e.target.value);
              if (ruleError) setRuleError(null);
            }}
            placeholder="e.g., Jio Fiber, Netflix, Mutual Fund SIP, Rent"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <MoneyInput
              valuePaise={ruleAmount}
              onChangePaise={(v) => {
                setRuleAmount(v);
                if (ruleError) setRuleError(null);
              }}
              placeholder="Monthly amount"
            />
            <input
              type="number"
              min={1}
              max={28}
              value={ruleDay}
              onChange={(e) => setRuleDay(e.target.value)}
              placeholder="Day of month (1-28)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={ruleCategory}
              onChange={(e) => setRuleCategory(e.target.value)}
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={ruleMode}
              onChange={(e) => setRuleMode(e.target.value as PaymentMode)}
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs uppercase text-ink"
            >
              {(["upi", "bank", "card", "cash", "other"] as const).map((m) => (
                <option key={m} value={m}>
                  {m.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
          {wallets.length > 0 && (
            <select
              value={ruleWalletId}
              onChange={(e) => setRuleWalletId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  Wallet: {w.name}
                </option>
              ))}
            </select>
          )}
          {ruleError && (
            <p className="text-xs font-medium text-expense">{ruleError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editingRule ? "Update AutoPay Rule" : "Save AutoPay Rule"}
          </button>
        </form>
      </BottomSheet>

      {/* Create / Edit Savings Goal Sheet */}
      <BottomSheet
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        title={editingGoal ? "Edit Savings Goal" : "New Savings Goal"}
      >
        <form onSubmit={(e) => void handleSaveGoal(e)} className="space-y-3.5">
          <input
            type="text"
            required
            value={goalTitle}
            onChange={(e) => {
              setGoalTitle(e.target.value);
              if (goalError) setGoalError(null);
            }}
            placeholder="Goal title (e.g., Emergency Fund, MacBook, Goa Trip)"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs text-ink-muted">Target Amount</span>
              <MoneyInput
                valuePaise={goalTarget}
                onChangePaise={(v) => {
                  setGoalTarget(v);
                  if (goalError) setGoalError(null);
                }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-ink-muted">Already Saved</span>
              <MoneyInput
                valuePaise={goalSaved}
                onChangePaise={setGoalSaved}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs text-ink-muted">
                Target Date (optional)
              </span>
              <input
                type="date"
                value={goalDate}
                onChange={(e) => setGoalDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs text-ink-muted">Linked Wallet</span>
              <select
                value={goalWalletId}
                onChange={(e) => setGoalWalletId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
              >
                <option value="">None</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-2">
            {GOAL_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setGoalColor(hex)}
                style={{ backgroundColor: hex }}
                className={cn(
                  "h-7 w-7 rounded-full border-2 cursor-pointer",
                  goalColor === hex ? "border-ink scale-110" : "border-white/70"
                )}
              />
            ))}
          </div>
          {goalError && (
            <p className="text-xs font-medium text-expense">{goalError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editingGoal ? "Update Goal" : "Create Goal"}
          </button>
        </form>
      </BottomSheet>

      {/* Add Contribution Sheet */}
      <BottomSheet
        open={Boolean(contribGoal)}
        onClose={() => setContribGoal(null)}
        title={
          contribGoal ? `Add Savings · ${contribGoal.title}` : "Add Savings"
        }
      >
        {contribGoal && (
          <form
            onSubmit={(e) => void handleConfirmContribution(e)}
            className="space-y-4"
          >
            <MoneyInput
              valuePaise={contribAmount}
              onChangePaise={setContribAmount}
              placeholder="Amount to add"
            />
            {wallets.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={contribDeductWallet}
                  onChange={(e) => setContribDeductWallet(e.target.checked)}
                />
                Also record as a Wallet expense entry
              </label>
            )}
            {contribAmount <= 0 && (
              <p className="text-xs text-ink-muted">
                Enter an amount greater than ₹0 to add to this goal.
              </p>
            )}
            <button
              type="submit"
              disabled={contribAmount <= 0}
              className="w-full min-h-[48px] rounded-2xl bg-income text-white font-display text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Add to Goal
            </button>
          </form>
        )}
      </BottomSheet>
    </div>
  );
}
