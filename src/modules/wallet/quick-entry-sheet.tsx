"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { createSyncMeta, getLocalDb } from "@/lib/dexie";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  parseQuickEntry,
} from "@/modules/wallet/nl-parser";
import { cn } from "@/lib/utils";
import type { Paise, PaymentMode, Wallet } from "@/types/hisaab";

interface QuickEntrySheetProps {
  open: boolean;
  onClose: () => void;
  wallets: Wallet[];
  defaultWalletId: string | null;
}

export function QuickEntrySheet({
  open,
  onClose,
  wallets,
  defaultWalletId,
}: QuickEntrySheetProps) {
  const [nlText, setNlText] = useState("");
  const [type, setType] = useState<"expense" | "income" | "transfer">("expense");
  const [walletId, setWalletId] = useState(defaultWalletId || wallets[0]?.id || "");
  const [toWalletId, setToWalletId] = useState(wallets[1]?.id || "");
  const [amountPaise, setAmountPaise] = useState<Paise>(0);
  const [category, setCategory] = useState<string>("Food");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("upi");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setWalletId(defaultWalletId || wallets[0]?.id || "");
      const alt = wallets.find((w) => w.id !== (defaultWalletId || wallets[0]?.id));
      setToWalletId(alt?.id || "");
      setError(null);
    }
  }, [open, defaultWalletId, wallets]);

  const handleNlChange = (value: string) => {
    setNlText(value);
    const parsed = parseQuickEntry(value);
    if (!parsed) return;
    setType(parsed.type);
    setAmountPaise(parsed.amountPaise);
    setCategory(parsed.category);
    setPaymentMode(parsed.paymentMode);
    setNote(parsed.note);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!walletId) {
      setError("Select a wallet first.");
      return;
    }
    if (amountPaise <= 0) {
      setError("Enter an amount greater than ₹0.");
      return;
    }
    if (type === "transfer") {
      if (!toWalletId || toWalletId === walletId) {
        setError("Select a different destination wallet for transfer.");
        return;
      }
    }

    await getLocalDb().walletTransactions.put({
      ...createSyncMeta(),
      walletId,
      toWalletId: type === "transfer" ? toWalletId : null,
      type,
      amount: amountPaise,
      category: type === "transfer" ? "Inter-Wallet Transfer" : category.trim() || "Other",
      paymentMode,
      note: note.trim(),
      date,
    });

    setNlText("");
    setAmountPaise(0);
    setNote("");
    onClose();
  };

  const categories = type === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const modes: PaymentMode[] = ["upi", "cash", "bank", "card", "other"];

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="New Wallet Entry"
      description="Type naturally (e.g., 180 biryani food upi) or fill fields below."
    >
      <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
        {/* Natural-Language Quick Auto-Fill */}
        <div className="relative">
          <Sparkles className="h-4 w-4 text-accent absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={nlText}
            onChange={(e) => handleNlChange(e.target.value)}
            placeholder="Quick parse: 180 biryani food upi  or  +50000 salary bank"
            className="w-full min-h-[44px] rounded-xl bg-accent/10 border border-accent/30 pl-10 pr-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </div>

        {/* Type Segmented Control */}
        <div className="grid grid-cols-3 gap-1.5">
          {(["expense", "income", "transfer"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setType(t);
                if (t === "income") setCategory("Salary");
                if (t === "expense") setCategory("Food");
              }}
              className={cn(
                "min-h-[42px] rounded-xl border text-xs font-semibold capitalize cursor-pointer",
                type === t
                  ? t === "income"
                    ? "bg-income text-white border-income"
                    : t === "expense"
                      ? "bg-expense text-white border-expense"
                      : "bg-accent text-accent-fg border-accent"
                  : "bg-canvas text-ink-muted border-border"
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Amount & Date */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">Amount</span>
            <MoneyInput valuePaise={amountPaise} onChangePaise={setAmountPaise} />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">Date</span>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>
        </div>

        {/* Wallet / Transfer Destination */}
        <div className={cn("grid gap-3", type === "transfer" ? "grid-cols-2" : "grid-cols-1")}>
          <label className="space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              {type === "transfer" ? "From Wallet" : "Wallet"}
            </span>
            <select
              value={walletId}
              onChange={(e) => setWalletId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            >
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </label>

          {type === "transfer" && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">To Wallet</span>
              <select
                value={toWalletId}
                onChange={(e) => setToWalletId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                <option value="">Select destination</option>
                {wallets
                  .filter((w) => w.id !== walletId)
                  .map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>

        {/* Category Picker */}
        {type !== "transfer" && (
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink-muted">Category</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={cn(
                    "px-2.5 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer",
                    category === cat
                      ? "bg-accent text-accent-fg border-accent"
                      : "bg-canvas text-ink-muted border-border"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Payment Mode */}
        <div className="space-y-1.5">
          <span className="text-xs font-medium text-ink-muted">Mode</span>
          <div className="grid grid-cols-5 gap-1.5">
            {modes.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setPaymentMode(m)}
                className={cn(
                  "min-h-[38px] rounded-xl text-[11px] font-semibold uppercase border cursor-pointer",
                  paymentMode === m
                    ? "bg-accent text-accent-fg border-accent"
                    : "bg-canvas text-ink-muted border-border"
                )}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Note */}
        <label className="block space-y-1">
          <span className="text-xs font-medium text-ink-muted">Note</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional description..."
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
        </label>

        {error && <p className="text-xs text-expense font-medium">{error}</p>}

        <button
          type="submit"
          className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
        >
          Save Entry
        </button>
      </form>
    </BottomSheet>
  );
}