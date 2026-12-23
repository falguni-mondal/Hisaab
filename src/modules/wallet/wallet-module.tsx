"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  ArrowLeftRight,
  BarChart3,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Layers,
  List,
  Pencil,
  Plus,
  Target,
  Trash2,
  Import,
  Wallet as WalletIcon,
} from "lucide-react";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { formatCurrency } from "@/lib/money";
import { QuickEntrySheet } from "@/modules/wallet/quick-entry-sheet";
import { SmartImportSheet } from "@/modules/wallet/smart-import-sheet";
import { WalletAnalytics } from "@/modules/wallet/wallet-analytics";
import { WalletGoalsAutopay } from "@/modules/wallet/wallet-goals-autopay";
import {
  exportWalletCsv,
  exportWalletExcel,
  exportWalletPdf,
  type PassbookRow,
} from "@/modules/wallet/wallet-exports";
import { cn, formatDisplayDate } from "@/lib/utils";
import type { Paise, Wallet, WalletTransaction, WalletType } from "@/types/hisaab";

export function WalletModule() {
  const activeWalletId = useWorkspaceStore((s) => s.activeWalletId);
  const setActiveWalletId = useWorkspaceStore((s) => s.setActiveWalletId);
  const locale = useWorkspaceStore((s) => s.locale);

  const [view, setView] = useState<"ledger" | "analytics" | "goals">("ledger");
  const [entryOpen, setEntryOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<WalletTransaction | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [walletSheetOpen, setWalletSheetOpen] = useState(false);
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null);
  const [walletName, setWalletName] = useState("");
  const [walletType, setWalletType] = useState<WalletType>("upi");
  const [openingCapital, setOpeningCapital] = useState<Paise>(0);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const wallets =
    useLiveQuery(
      () =>
        getLocalDb()
          .wallets.filter((w) => !w.deletedAt && !w.archived)
          .toArray(),
      []
    ) ?? [];

  const transactions =
    useLiveQuery(
      () =>
        getLocalDb()
          .walletTransactions.filter((t) => !t.deletedAt)
          .toArray(),
      []
    ) ?? [];

  const budgets =
    useLiveQuery(
      () => getLocalDb().walletBudgets.filter((b) => !b.deletedAt).toArray(),
      []
    ) ?? [];

  const recurringRules =
    useLiveQuery(
      () =>
        getLocalDb()
          .recurringRules.filter((r) => !r.deletedAt)
          .toArray(),
      []
    ) ?? [];

  const savingsGoals =
    useLiveQuery(
      () =>
        getLocalDb()
          .savingsGoals.filter((g) => !g.deletedAt)
          .toArray(),
      []
    ) ?? [];

  const walletMap = useMemo(
    () => new Map(wallets.map((w) => [w.id, w])),
    [wallets]
  );

  // Per-wallet exact balance (Opening Capital + Income - Expense +/- Transfers)
  const balanceByWallet = useMemo(() => {
    const map = new Map<string, Paise>();
    for (const w of wallets) {
      map.set(w.id, w.openingCapital);
    }
    for (const tx of transactions) {
      if (tx.type === "income") {
        map.set(tx.walletId, (map.get(tx.walletId) || 0) + tx.amount);
      } else if (tx.type === "expense") {
        map.set(tx.walletId, (map.get(tx.walletId) || 0) - tx.amount);
      } else if (tx.type === "transfer") {
        map.set(tx.walletId, (map.get(tx.walletId) || 0) - tx.amount);
        if (tx.toWalletId) {
          map.set(tx.toWalletId, (map.get(tx.toWalletId) || 0) + tx.amount);
        }
      }
    }
    return map;
  }, [wallets, transactions]);

  // Guard against stale activeWalletId (e.g., if a wallet was archived/deleted)
  const effectiveWalletId =
    activeWalletId && walletMap.has(activeWalletId) ? activeWalletId : null;

  const scopedWallets = effectiveWalletId
    ? wallets.filter((w) => w.id === effectiveWalletId)
    : wallets;

  const activeWalletIds = useMemo(
    () => new Set(wallets.map((w) => w.id)),
    [wallets]
  );

  const scopedTransactions = useMemo(
    () =>
      transactions.filter((tx) => {
        if (!effectiveWalletId) {
          if (tx.type === "transfer") {
            return (
              activeWalletIds.has(tx.walletId) ||
              (tx.toWalletId !== null &&
                tx.toWalletId !== undefined &&
                activeWalletIds.has(tx.toWalletId))
            );
          }
          return activeWalletIds.has(tx.walletId);
        }
        return tx.walletId === effectiveWalletId || tx.toWalletId === effectiveWalletId;
      }),
    [transactions, effectiveWalletId, activeWalletIds]
  );

  const scopedBalance = scopedWallets.reduce(
    (acc, w) => acc + (balanceByWallet.get(w.id) || 0),
    0
  );

  // Chronological passbook rows with live running balance
  const { passbookRows, totalIncome, totalExpense } = useMemo(() => {
    const relevant = [...scopedTransactions].sort(
      (a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt
    );

    let running = scopedWallets.reduce((acc, w) => acc + w.openingCapital, 0);
    let inc = 0;
    let exp = 0;

    const computed: PassbookRow[] = relevant.map((tx) => {
      if (tx.type === "income") {
        running += tx.amount;
        inc += tx.amount;
      } else if (tx.type === "expense") {
        running -= tx.amount;
        exp += tx.amount;
      } else if (tx.type === "transfer") {
        if (effectiveWalletId) {
          if (tx.walletId === effectiveWalletId) running -= tx.amount;
          if (tx.toWalletId === effectiveWalletId) running += tx.amount;
        } else {
          if (activeWalletIds.has(tx.walletId)) running -= tx.amount;
          if (tx.toWalletId && activeWalletIds.has(tx.toWalletId)) {
            running += tx.amount;
          }
        }
      }

      const wName = walletMap.get(tx.walletId)?.name ?? "Wallet";
      const toName = tx.toWalletId ? walletMap.get(tx.toWalletId)?.name : null;
      return {
        tx,
        walletName: toName ? `${wName} → ${toName}` : wName,
        runningBalance: running,
      };
    });

    return {
      passbookRows: computed.reverse(),
      totalIncome: inc,
      totalExpense: exp,
    };
  }, [scopedTransactions, effectiveWalletId, scopedWallets, walletMap, activeWalletIds]);

  const openCreateWallet = () => {
    setEditingWallet(null);
    setWalletName("");
    setWalletType("upi");
    setOpeningCapital(0);
    setWalletError(null);
    setWalletSheetOpen(true);
  };

  const openEditWallet = (w: Wallet) => {
    setEditingWallet(w);
    setWalletName(w.name);
    setWalletType(w.type);
    setOpeningCapital(w.openingCapital);
    setWalletError(null);
    setWalletSheetOpen(true);
  };

  const handleSaveWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletName.trim()) {
      setWalletError("Enter a wallet name (e.g., Primary Bank, Cash Pocket).");
      return;
    }
    setWalletError(null);
    const db = getLocalDb();

    if (editingWallet) {
      await db.wallets.update(editingWallet.id, {
        name: walletName.trim(),
        type: walletType,
        openingCapital,
        ...touchSyncMeta(),
      });
    } else {
      const id = crypto.randomUUID();
      await db.wallets.put({
        ...createSyncMeta(),
        id,
        name: walletName.trim(),
        type: walletType,
        openingCapital,
        currency: "INR",
        color: "#0D9488",
        archived: false,
      });
      setActiveWalletId(id);
    }
    setWalletSheetOpen(false);
  };

  const handleDeleteWallet = async (w: Wallet) => {
    const ok = await confirmAction({
      title: `Delete "${w.name}"?`,
      message:
        "Its past transactions will remain in your history unless deleted separately.",
      confirmLabel: "Delete Wallet",
      destructive: true,
    });
    if (!ok) return;
    await softDeleteRecord(getLocalDb().wallets, w.id);
    if (activeWalletId === w.id) {
      setActiveWalletId(null);
    }
    setEditingWallet(null);
    setWalletSheetOpen(false);
    showToast({
      message: `Deleted wallet "${w.name}"`,
      onUndo: () => restoreSoftDeletedRecord(getLocalDb().wallets, w.id),
    });
  };

  const handleDeleteTransaction = async (tx: WalletTransaction) => {
    await softDeleteRecord(getLocalDb().walletTransactions, tx.id);
    showToast({
      message: `Deleted ${tx.category} entry`,
      onUndo: () =>
        restoreSoftDeletedRecord(getLocalDb().walletTransactions, tx.id),
    });
  };

  const activeTitle = effectiveWalletId
    ? walletMap.get(effectiveWalletId)?.name ?? "Wallet"
    : "All Wallets";

  const runExport = async (kind: "pdf" | "xlsx" | "csv") => {
    setExporting(true);
    try {
      const chronoRows = [...passbookRows].reverse();
      if (kind === "csv") await exportWalletCsv(activeTitle, chronoRows);
      if (kind === "xlsx") await exportWalletExcel(activeTitle, chronoRows);
      if (kind === "pdf") {
        await exportWalletPdf(
          activeTitle,
          scopedWallets,
          chronoRows,
          { balance: scopedBalance, income: totalIncome, expense: totalExpense },
          locale
        );
      }
    } catch (err) {
      showToast({
        message:
          err instanceof Error
            ? err.message
            : `Failed to export ${kind.toUpperCase()} file.`,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">Wallet</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CustomDropdown
            label="Wallets"
            icon={<WalletIcon className="h-3.5 w-3.5 text-accent" />}
            badge={wallets.length}
            activeDot={effectiveWalletId !== null}
            items={[
              {
                id: "all-wallets",
                label: "All Wallets",
                sublabel: formatCurrency(
                  wallets.reduce((a, w) => a + (balanceByWallet.get(w.id) || 0), 0),
                  { locale }
                ),
                selected: effectiveWalletId === null,
                onSelect: () => setActiveWalletId(null),
              },
              ...wallets.map((w) => ({
                id: w.id,
                label: w.name,
                sublabel: formatCurrency(balanceByWallet.get(w.id) || 0, { locale }),
                selected: effectiveWalletId === w.id,
                actionIcon: <Edit3 className="h-3.5 w-3.5" />,
                actionLabel: `Edit ${w.name}`,
                onAction: () => openEditWallet(w),
                onSelect: () => setActiveWalletId(w.id),
              })),
              {
                id: "new-wallet",
                label: "New Wallet",
                icon: <Plus className="h-3.5 w-3.5 text-accent" />,
                dividerBefore: true,
                onSelect: openCreateWallet,
              },
            ]}
          />

          <CustomDropdown
            label="Views"
            icon={<Layers className="h-3.5 w-3.5 text-accent" />}
            activeDot={view !== "ledger"}
            items={[
              {
                id: "ledger",
                label: "Ledger",
                icon: <List className="h-3.5 w-3.5" />,
                selected: view === "ledger",
                onSelect: () => setView("ledger"),
              },
              {
                id: "analytics",
                label: "Analytics",
                icon: <BarChart3 className="h-3.5 w-3.5" />,
                selected: view === "analytics",
                onSelect: () => setView("analytics"),
              },
              {
                id: "goals",
                label: "Goals & AutoPay",
                icon: <Target className="h-3.5 w-3.5" />,
                selected: view === "goals",
                onSelect: () => setView("goals"),
              },
            ]}
          />

          <button
            type="button"
            disabled={wallets.length === 0}
            title={wallets.length === 0 ? "Create a wallet first" : "Import SMS or CSV"}
            onClick={() => setImportOpen(true)}
            className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-ink text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer hover:border-accent/50"
          >
            <Import className="h-3.5 w-3.5 text-accent" />
            <span className="hidden sm:inline">SMS / CSV</span>
          </button>

          <button
            type="button"
            disabled={wallets.length === 0}
            title={wallets.length === 0 ? "Create a wallet first" : "Add wallet entry"}
            onClick={() => {
              setEditingTransaction(null);
              setEntryOpen(true);
            }}
            className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Add Entry
          </button>
        </div>
      </div>

      {/* Empty Onboarding Guard */}
      {wallets.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
            <WalletIcon className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-ink">
            Create your first Wallet with Opening Capital
          </h2>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Setting an Opening Capital baseline ensures your running balance is always accurate and never drops into misleading negatives.
          </p>
          <button
            type="button"
            onClick={openCreateWallet}
            className="min-h-[44px] px-5 rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
          >
            + Create First Wallet
          </button>
        </div>
      ) : (
        <>
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
              <p className="text-xs text-ink-muted truncate">{activeTitle} Balance</p>
              <PrivacyAmount
                paise={scopedBalance}
                className="text-2xl font-bold text-ink mt-1 block truncate"
              />
            </div>
            <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
              <p className="text-xs text-ink-muted truncate">Total Income</p>
              <PrivacyAmount
                paise={totalIncome}
                showSign
                className="text-xl font-bold text-income mt-1 block truncate"
              />
            </div>
            <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
              <p className="text-xs text-ink-muted truncate">Total Expense</p>
              <PrivacyAmount
                paise={-totalExpense}
                className="text-xl font-bold text-expense mt-1 block truncate"
              />
            </div>
          </div>

          {view === "analytics" ? (
            <WalletAnalytics
              totalBalance={scopedBalance}
              transactions={scopedTransactions}
              budgets={budgets}
              recurringRules={recurringRules.filter((r) => r.active)}
              wallets={wallets}
            />
          ) : view === "goals" ? (
            <WalletGoalsAutopay
              wallets={wallets}
              transactions={transactions}
              recurringRules={recurringRules}
              savingsGoals={savingsGoals}
            />
          ) : (
            <div className="rounded-2xl bg-surface border border-border overflow-hidden">
              <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-ink">
                  Passbook ({passbookRows.length} entries)
                </h2>
                <CustomDropdown
                  label={exporting ? "Exporting..." : "Export"}
                  icon={<Download className="h-3.5 w-3.5 text-accent" />}
                  size="sm"
                  variant="canvas"
                  align="right"
                  disabled={exporting || passbookRows.length === 0}
                  items={[
                    {
                      id: "pdf",
                      label: "PDF Passbook",
                      icon: <FileText className="h-3.5 w-3.5 text-accent" />,
                      onSelect: () => void runExport("pdf"),
                    },
                    {
                      id: "xlsx",
                      label: "Excel (.xlsx)",
                      icon: <FileSpreadsheet className="h-3.5 w-3.5 text-income" />,
                      onSelect: () => void runExport("xlsx"),
                    },
                    {
                      id: "csv",
                      label: "CSV (.csv)",
                      icon: <Download className="h-3.5 w-3.5 text-ink-muted" />,
                      onSelect: () => void runExport("csv"),
                    },
                  ]}
                />
              </div>

              {passbookRows.length === 0 ? (
                <div className="p-8 text-center text-xs text-ink-muted">
                  No transactions yet. Tap <strong>+ Add Entry</strong> to log your first entry.
                </div>
              ) : (
                <>
                  {/* Desktop Table (>= md) */}
                  <div data-lenis-prevent="" className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-canvas/80 text-ink-muted border-b border-border">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">Date</th>
                          <th className="py-2.5 px-4 font-semibold">Category &amp; Note</th>
                          <th className="py-2.5 px-4 font-semibold">Wallet / Mode</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                          <th className="py-2.5 px-4 font-semibold text-right">Balance</th>
                          <th className="py-2.5 px-3" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {passbookRows.map(({ tx, walletName, runningBalance }) => (
                          <tr key={tx.id} className="hover:bg-canvas/50">
                            <td className="py-3 px-4 font-mono text-ink-muted whitespace-nowrap">
                              {formatDisplayDate(tx.date)}
                            </td>
                            <td className="py-3 px-4">
                              <div className="font-semibold text-ink flex items-center gap-1.5">
                                {tx.type === "transfer" && (
                                  <ArrowLeftRight className="h-3.5 w-3.5 text-accent" />
                                )}
                                {tx.category}
                              </div>
                              {tx.note && (
                                <div className="text-ink-muted text-[11px]">{tx.note}</div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-ink-muted">
                              {walletName} ·{" "}
                              <span className="uppercase font-mono text-[10px]">
                                {tx.paymentMode}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <PrivacyAmount
                                paise={tx.type === "expense" ? -tx.amount : tx.amount}
                                showSign={tx.type === "income"}
                                className={cn(
                                  "font-semibold",
                                  tx.type === "income"
                                    ? "text-income"
                                    : tx.type === "expense"
                                      ? "text-expense"
                                      : "text-accent"
                                )}
                              />
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <PrivacyAmount paise={runningBalance} className="text-ink-muted" />
                            </td>
                            <td className="py-3 px-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTransaction(tx);
                                    setEntryOpen(true);
                                  }}
                                  aria-label="Edit entry"
                                  title="Edit entry"
                                  className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTransaction(tx)}
                                  aria-label="Delete entry"
                                  title="Delete entry"
                                  className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Ledger Cards (< md) */}
                  <div className="md:hidden divide-y divide-border/60">
                    {passbookRows.map(({ tx, walletName, runningBalance }) => (
                      <div key={tx.id} className="p-3.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-ink truncate">
                            {tx.category}
                          </div>
                          <div className="text-[11px] text-ink-muted truncate">
                            {formatDisplayDate(tx.date)} · {walletName} · {tx.paymentMode.toUpperCase()}
                          </div>
                          {tx.note && (
                            <div className="text-[11px] text-ink-muted truncate">
                              {tx.note}
                            </div>
                          )}
                        </div>
                        <div className="text-right shrink-0 flex items-center gap-2">
                          <div>
                            <PrivacyAmount
                              paise={tx.type === "expense" ? -tx.amount : tx.amount}
                              showSign={tx.type === "income"}
                              className={cn(
                                "text-sm font-bold block",
                                tx.type === "income"
                                  ? "text-income"
                                  : tx.type === "expense"
                                    ? "text-expense"
                                    : "text-accent"
                              )}
                            />
                            <PrivacyAmount
                              paise={runningBalance}
                              className="text-[10px] text-ink-muted"
                            />
                          </div>
                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTransaction(tx);
                                setEntryOpen(true);
                              }}
                              aria-label="Edit entry"
                              className="min-h-[36px] min-w-[32px] flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTransaction(tx)}
                              aria-label="Delete entry"
                              className="min-h-[36px] min-w-[32px] flex items-center justify-center text-ink-muted hover:text-expense cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}

      {/* Create / Edit Wallet Sheet (Opening Capital Guard) */}
      <BottomSheet
        open={walletSheetOpen}
        onClose={() => setWalletSheetOpen(false)}
        title={editingWallet ? "Edit Wallet & Opening Capital" : "Create Wallet"}
        description="Editing Opening Capital cleanly recalculates your entire running balance."
      >
        <form onSubmit={(e) => void handleSaveWallet(e)} className="space-y-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Wallet Name</span>
            <input
              type="text"
              required
              value={walletName}
              onChange={(e) => {
                setWalletName(e.target.value);
                if (walletError) setWalletError(null);
              }}
              placeholder="e.g., Primary Bank, Cash Pocket, UPI"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Account Type</span>
            <select
              value={walletType}
              onChange={(e) => setWalletType(e.target.value as WalletType)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            >
              <option value="upi">UPI</option>
              <option value="bank">Bank Account</option>
              <option value="cash">Cash</option>
              <option value="business">Business Petty Cash</option>
              <option value="savings">Savings</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Opening Capital Baseline
            </span>
            <MoneyInput
              valuePaise={openingCapital}
              onChangePaise={setOpeningCapital}
              placeholder="e.g., 25000.00"
            />
          </label>

          {walletError && (
            <p className="text-xs font-medium text-expense">{walletError}</p>
          )}

          <div className="flex items-center gap-2">
            {editingWallet && (
              <button
                type="button"
                onClick={() => void handleDeleteWallet(editingWallet)}
                className="min-h-[48px] px-4 rounded-2xl border border-expense/40 text-expense text-xs font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
            )}
            <button
              type="submit"
              className="flex-1 min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
            >
              {editingWallet ? "Update Wallet" : "Create Wallet"}
            </button>
          </div>
        </form>
      </BottomSheet>

      <QuickEntrySheet
        open={entryOpen}
        onClose={() => {
          setEntryOpen(false);
          setEditingTransaction(null);
        }}
        wallets={wallets}
        defaultWalletId={effectiveWalletId}
        editingTransaction={editingTransaction}
      />

      <SmartImportSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        wallets={wallets}
        defaultWalletId={activeWalletId}
        existingTransactions={transactions}
      />
    </section>
  );
}