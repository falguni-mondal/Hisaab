"use client";

import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { ArrowRightLeft, CheckCircle2 } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import { formatCurrency, splitPaiseEvenly } from "@/lib/money";
import {
  BOOK_TYPE_CONFIG,
  generateNextReceiptNo,
} from "@/modules/chanda/book-config";
import { TRIP_CATEGORIES } from "@/modules/trip/settlement-engine";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { cn } from "@/lib/utils";
import type {
  ChandaEntry,
  DebtContact,
  DebtDirection,
  DebtEntry,
  Paise,
  PaymentMode,
  SavingsGoal,
  TripExpense,
  WalletTransaction,
} from "@/types/hisaab";

export function BridgeReceiverSheet() {
  const bridgeIntent = useWorkspaceStore((s) => s.bridgeIntent);
  const clearBridgeIntent = useWorkspaceStore((s) => s.clearBridgeIntent);
  const locale = useWorkspaceStore((s) => s.locale);

  const wallets = useLiveQuery(async () => {
    const all = await getLocalDb().wallets.toArray();
    return all.filter((w) => w.deletedAt === null && !w.archived);
  }, []);

  const debtContacts = useLiveQuery(async () => {
    const all = await getLocalDb().debtContacts.toArray();
    return all
      .filter((c) => c.deletedAt === null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);

  const chandaBooks = useLiveQuery(async () => {
    const all = await getLocalDb().chandaBooks.toArray();
    return all
      .filter((b) => b.deletedAt === null)
      .sort((a, b) => b.year - a.year || b.updatedAt - a.updatedAt);
  }, []);

  const trips = useLiveQuery(async () => {
    const all = await getLocalDb().trips.toArray();
    return all
      .filter((t) => t.deletedAt === null)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
  }, []);

  const savingsGoals = useLiveQuery(async () => {
    const all = await getLocalDb().savingsGoals.toArray();
    return all
      .filter((g) => g.deletedAt === null)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, []);

  // Shared form state
  const [amountPaise, setAmountPaise] = useState<Paise>(0);
  const [note, setNote] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mode, setMode] = useState<PaymentMode>("upi");

  // Wallet fields
  const [walletId, setWalletId] = useState("");
  const [walletType, setWalletType] = useState<"expense" | "income">("expense");
  const [walletCategory, setWalletCategory] = useState("General");

  // Debt fields
  const [contactId, setContactId] = useState("");
  const [newContactName, setNewContactName] = useState("");
  const [debtDirection, setDebtDirection] = useState<DebtDirection>("receive");

  // Chanda fields
  const [bookId, setBookId] = useState("");
  const [donorName, setDonorName] = useState("");

  // Trip fields
  const [tripId, setTripId] = useState("");
  const [tripTitle, setTripTitle] = useState("");
  const [tripCategory, setTripCategory] =
    useState<TripExpense["category"]>("food");

  // Savings Goal fields
  const [goalAction, setGoalAction] = useState<"create" | "contribute">("create");
  const [goalId, setGoalId] = useState("");
  const [newGoalTitle, setNewGoalTitle] = useState("");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bridgeIntent) return;
    setAmountPaise(bridgeIntent.amountPaise);
    setNote(bridgeIntent.note);
    setTripTitle(bridgeIntent.note || "Calculated Expense");
    setNewGoalTitle(bridgeIntent.note || "Savings Target");
    setDate(new Date().toISOString().slice(0, 10));
    setError(null);
  }, [bridgeIntent]);

  useEffect(() => {
    if (wallets?.length && !walletId) setWalletId(wallets[0].id);
  }, [wallets, walletId]);

  useEffect(() => {
    if (debtContacts?.length && !contactId) setContactId(debtContacts[0].id);
  }, [debtContacts, contactId]);

  useEffect(() => {
    if (chandaBooks?.length && !bookId) setBookId(chandaBooks[0].id);
  }, [chandaBooks, bookId]);

  useEffect(() => {
    if (trips?.length && !tripId) setTripId(trips[0].id);
  }, [trips, tripId]);

  useEffect(() => {
    if (savingsGoals?.length && !goalId) setGoalId(savingsGoals[0].id);
  }, [savingsGoals, goalId]);

  if (!bridgeIntent) return null;

  const targetTitle: Record<typeof bridgeIntent.target, string> = {
    wallet: "Save to Wallet",
    debt: "Save to Udhaar Ledger",
    chanda: "Save to Books Entry",
    trip: "Save to Trip Expense",
    goal: "Save to Savings Goal",
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (amountPaise <= 0) {
      setError("Amount must be greater than ₹0.");
      return;
    }

    setSaving(true);
    const db = getLocalDb();
    try {
      if (bridgeIntent.target === "wallet") {
        const targetWallet = walletId || wallets?.[0]?.id;
        if (!targetWallet) {
          setError("Create a wallet first in the Wallet tab.");
          return;
        }
        const tx: WalletTransaction = {
          ...createSyncMeta(),
          walletId: targetWallet,
          toWalletId: null,
          type: walletType,
          amount: amountPaise,
          category: walletCategory.trim() || "General",
          paymentMode: mode,
          note: note.trim(),
          date,
        };
        await db.walletTransactions.add(tx);
      } else if (bridgeIntent.target === "debt") {
        let resolvedContactId = contactId;
        if (!resolvedContactId || resolvedContactId === "__new__") {
          const cleanName = newContactName.trim();
          if (!cleanName) {
            setError("Select a contact or enter a new person name.");
            return;
          }
          const created: DebtContact = {
            ...createSyncMeta(),
            name: cleanName,
            phone: "",
            upiId: "",
            notes: "",
          };
          await db.debtContacts.add(created);
          resolvedContactId = created.id;
        }
        const entry: DebtEntry = {
          ...createSyncMeta(),
          contactId: resolvedContactId,
          direction: debtDirection,
          principalAmount: amountPaise,
          interestMode: "none",
          interestRate: 0,
          interestPeriod: "monthly",
          startDate: date,
          dueDate: null,
          note: note.trim() || "From Smart Calculator",
          settled: false,
        };
        await db.debtEntries.add(entry);
      } else if (bridgeIntent.target === "chanda") {
        const book = chandaBooks?.find((b) => b.id === bookId) ?? chandaBooks?.[0];
        if (!book) {
          setError("Create a book first in the Chanda tab.");
          return;
        }
        const cleanDonor = donorName.trim();
        if (!cleanDonor) {
          setError(`Enter ${BOOK_TYPE_CONFIG[book.bookType].entryLabel}.`);
          return;
        }
        const existing = (
          await db.chandaEntries.where("bookId").equals(book.id).toArray()
        ).filter((r) => r.deletedAt === null && r.year === book.year);
        const maxSerial = existing.reduce(
          (acc, r) => Math.max(acc, r.serialNo || 0),
          0
        );
        const receiptNo = generateNextReceiptNo(book, existing);
        const entry: ChandaEntry = {
          ...createSyncMeta(),
          bookId: book.id,
          year: book.year,
          serialNo: maxSerial + 1,
          name: cleanDonor,
          payToAmount: amountPaise,
          paidAmount: amountPaise,
          date,
          receiptNo,
          paymentMode: mode,
          collectorName: "Calculator Bridge",
          note: note.trim(),
        };
        await db.chandaEntries.add(entry);
        await db.chandaAuditLogs.add({
          ...createSyncMeta(),
          bookId: book.id,
          action: "add_entry",
          actorName: "Calculator Bridge",
          summary: `Added "${cleanDonor}" (${formatCurrency(amountPaise, { locale })}, ${receiptNo})`,
        });
      } else if (bridgeIntent.target === "trip") {
        const trip = trips?.find((t) => t.id === tripId) ?? trips?.[0];
        if (!trip) {
          setError("Create a trip first in the Trip tab.");
          return;
        }
        const members = (
          await db.tripMembers.where("tripId").equals(trip.id).toArray()
        ).filter((m) => m.deletedAt === null);
        if (members.length === 0) {
          setError("Add at least 1 member to this trip first.");
          return;
        }
        const splits = splitPaiseEvenly(amountPaise, members.length);
        const expense: TripExpense = {
          ...createSyncMeta(),
          tripId: trip.id,
          title: tripTitle.trim() || "Trip Expense",
          category: tripCategory,
          totalAmount: amountPaise,
          paidFromKitty: trip.kittyEnabled,
          payers: trip.kittyEnabled
            ? []
            : [{ memberId: members[0].id, amount: amountPaise }],
          splitMethod: "equal",
          shares: members.map((m, idx) => ({
            memberId: m.id,
            amount: splits[idx],
          })),
          date,
          note: note.trim(),
        };
        await db.tripExpenses.add(expense);
      } else if (bridgeIntent.target === "goal") {
        if (goalAction === "contribute" && savingsGoals && savingsGoals.length > 0) {
          const targetGoal =
            savingsGoals.find((g) => g.id === goalId) ?? savingsGoals[0];
          await db.savingsGoals.update(targetGoal.id, {
            savedAmount: targetGoal.savedAmount + amountPaise,
            ...touchSyncMeta(),
          });
        } else {
          const cleanTitle = newGoalTitle.trim();
          if (!cleanTitle) {
            setError("Enter a title for the new savings goal.");
            return;
          }
          const created: SavingsGoal = {
            ...createSyncMeta(),
            title: cleanTitle,
            targetAmount: amountPaise,
            savedAmount: 0,
            targetDate: null,
            linkedWalletId: wallets?.[0]?.id ?? null,
            color: "#0D9488",
            note: note.trim(),
          };
          await db.savingsGoals.put(created);
        }
      }

      clearBridgeIntent();
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={Boolean(bridgeIntent)}
      onClose={clearBridgeIntent}
      title={targetTitle[bridgeIntent.target]}
      description={
        bridgeIntent.source === "trip"
          ? "Pre-filled directly from Trip Settlement"
          : "Pre-filled directly from Smart Calculator"
      }
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        <div className="flex items-center gap-2 rounded-xl bg-accent/10 border border-accent/25 px-3 py-2 text-xs text-accent font-medium">
          <ArrowRightLeft className="h-4 w-4 shrink-0" />
          <span>
            Bridged{" "}
            <strong className="font-mono">
              {formatCurrency(bridgeIntent.amountPaise, { locale })}
            </strong>{" "}
            from {bridgeIntent.note || "Calculator"}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Amount</span>
            <MoneyInput
              valuePaise={amountPaise}
              onChangePaise={setAmountPaise}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
            />
          </label>
        </div>

        {/* WALLET TARGET */}
        {bridgeIntent.target === "wallet" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(["expense", "income"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setWalletType(t)}
                  className={cn(
                    "min-h-[42px] rounded-xl text-xs font-semibold capitalize border cursor-pointer",
                    walletType === t
                      ? t === "income"
                        ? "bg-income text-white border-income"
                        : "bg-expense text-white border-expense"
                      : "bg-canvas text-ink-muted border-border"
                  )}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">Wallet</span>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                >
                  {(wallets ?? []).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Category
                </span>
                <input
                  type="text"
                  value={walletCategory}
                  onChange={(e) => setWalletCategory(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
            </div>
          </div>
        )}

        {/* DEBT TARGET */}
        {bridgeIntent.target === "debt" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "receive", label: "To Receive (You Lent)" },
                  { id: "pay", label: "To Pay (You Borrowed)" },
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDebtDirection(d.id)}
                  className={cn(
                    "min-h-[42px] rounded-xl text-xs font-semibold border cursor-pointer",
                    debtDirection === d.id
                      ? d.id === "receive"
                        ? "bg-income text-white border-income"
                        : "bg-expense text-white border-expense"
                      : "bg-canvas text-ink-muted border-border"
                  )}
                >
                  {d.label}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Person</span>
              <select
                value={contactId}
                onChange={(e) => setContactId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                {(debtContacts ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
                <option value="__new__">+ New Contact</option>
              </select>
            </label>

            {(!contactId || contactId === "__new__") && (
              <input
                type="text"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                placeholder="Enter new contact name *"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            )}
          </div>
        )}

        {/* CHANDA TARGET */}
        {bridgeIntent.target === "chanda" && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Book</span>
              <select
                value={bookId}
                onChange={(e) => setBookId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                {(chandaBooks ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title} ({b.year})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Donor / Entry Name *
              </span>
              <input
                type="text"
                required
                value={donorName}
                onChange={(e) => setDonorName(e.target.value)}
                placeholder="e.g. Subrata Banerjee"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>
          </div>
        )}

        {/* TRIP TARGET */}
        {bridgeIntent.target === "trip" && (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Trip</span>
              <select
                value={tripId}
                onChange={(e) => setTripId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                {(trips ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Expense Title
                </span>
                <input
                  type="text"
                  value={tripTitle}
                  onChange={(e) => setTripTitle(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Category
                </span>
                <select
                  value={tripCategory}
                  onChange={(e) =>
                    setTripCategory(e.target.value as TripExpense["category"])
                  }
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                >
                  {TRIP_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-[11px] text-ink-muted">
              Splits evenly across all trip members (you can fine-tune in the Trip
              tab anytime).
            </p>
          </div>
        )}

        {/* SAVINGS GOAL TARGET */}
        {bridgeIntent.target === "goal" && (
          <div className="space-y-3">
            {savingsGoals && savingsGoals.length > 0 && (
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas border border-border p-1">
                <button
                  type="button"
                  onClick={() => setGoalAction("create")}
                  className={cn(
                    "min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer",
                    goalAction === "create"
                      ? "bg-accent text-accent-fg"
                      : "text-ink-muted"
                  )}
                >
                  New Goal Target
                </button>
                <button
                  type="button"
                  onClick={() => setGoalAction("contribute")}
                  className={cn(
                    "min-h-[36px] rounded-lg text-xs font-semibold cursor-pointer",
                    goalAction === "contribute"
                      ? "bg-accent text-accent-fg"
                      : "text-ink-muted"
                  )}
                >
                  Add to Existing
                </button>
              </div>
            )}

            {goalAction === "contribute" &&
            savingsGoals &&
            savingsGoals.length > 0 ? (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Savings Goal
                </span>
                <select
                  value={goalId}
                  onChange={(e) => setGoalId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                >
                  {savingsGoals.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  New Goal Title *
                </span>
                <input
                  type="text"
                  required
                  value={newGoalTitle}
                  onChange={(e) => setNewGoalTitle(e.target.value)}
                  placeholder="e.g. Emergency Fund, SIP Target"
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
            )}
          </div>
        )}

        {(bridgeIntent.target === "wallet" || bridgeIntent.target === "chanda") && (
          <div className="grid grid-cols-4 gap-1.5">
            {(["upi", "cash", "bank", "card"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "min-h-[38px] rounded-xl text-[11px] font-semibold uppercase border cursor-pointer",
                  mode === m
                    ? "bg-accent text-white border-accent"
                    : "bg-canvas text-ink-muted border-border"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        )}

        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink-muted">Note</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
          />
        </label>

        {error && <p className="text-xs font-semibold text-expense">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <CheckCircle2 className="h-4 w-4" />
          {saving ? "Saving..." : targetTitle[bridgeIntent.target]}
        </button>
      </form>
    </BottomSheet>
  );
}