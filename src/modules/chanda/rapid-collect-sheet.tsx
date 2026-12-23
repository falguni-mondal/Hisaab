"use client";

import { useMemo, useRef, useState } from "react";
import { CheckCircle2, MessageCircle, Plus, Search, Zap } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import { formatCurrency } from "@/lib/money";
import {
  BOOK_TYPE_CONFIG,
  generateNextReceiptNo,
  getEntryDue,
} from "@/modules/chanda/book-config";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  ChandaBook,
  ChandaEntry,
  NumberingLocale,
  Paise,
  PaymentMode,
} from "@/types/hisaab";

interface RapidCollectSheetProps {
  open: boolean;
  onClose: () => void;
  book: ChandaBook;
  entries: readonly ChandaEntry[];
  collectorName: string;
  onCollectorNameChange: (name: string) => void;
  locale: NumberingLocale;
  onLogAudit: (action: string, summary: string, actor: string) => Promise<void>;
  onSendWhatsApp: (entry: ChandaEntry) => void;
}

const MODES: PaymentMode[] = ["cash", "upi", "bank"];

export function RapidCollectSheet({
  open,
  onClose,
  book,
  entries,
  collectorName,
  onCollectorNameChange,
  locale,
  onLogAudit,
  onSendWhatsApp,
}: RapidCollectSheetProps) {
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const [tab, setTab] = useState<"pending" | "walkin">("pending");
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("cash");
  const [query, setQuery] = useState("");
  const [partialEntryId, setPartialEntryId] = useState<string | null>(null);
  const [partialPaise, setPartialPaise] = useState<Paise>(0);
  const [lastCollected, setLastCollected] = useState<ChandaEntry | null>(null);

  // Walk-in rapid form
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [walkName, setWalkName] = useState("");
  const [walkPhone, setWalkPhone] = useState("");
  const [walkAmount, setWalkAmount] = useState<Paise>(book.defaultFee || 0);
  const [walkNote, setWalkNote] = useState("");
  const [saving, setSaving] = useState(false);

  const pendingEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (getEntryDue(e) <= 0) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        (e.phone ?? "").toLowerCase().includes(q) ||
        String(e.serialNo).includes(q)
      );
    });
  }, [entries, query]);

  const handleCollectExisting = async (entry: ChandaEntry, addPaise: Paise) => {
    if (addPaise <= 0) return;
    setSaving(true);
    try {
      const db = getLocalDb();
      const today = getLocalIsoDate();
      const nextPaid = entry.paidAmount + addPaise;
      const receiptNo =
        entry.receiptNo || generateNextReceiptNo(book, entries);
      const actor = collectorName.trim() || "Collector";

      const updates = {
        paidAmount: nextPaid,
        date: today,
        paymentMode,
        collectorName: actor,
        receiptNo,
        ...touchSyncMeta(),
      };

      await db.chandaEntries.update(entry.id, updates);
      const updatedEntry: ChandaEntry = { ...entry, ...updates };
      setLastCollected(updatedEntry);
      setPartialEntryId(null);
      setPartialPaise(0);

      await onLogAudit(
        "collect",
        `Collected ${formatCurrency(addPaise, { locale })} from ${entry.name} (${receiptNo}, ${paymentMode.toUpperCase()})`,
        actor
      );
    } finally {
      setSaving(false);
    }
  };

  const handleWalkInSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = walkName.trim();
    if (!trimmed || walkAmount <= 0) return;
    setSaving(true);
    try {
      const db = getLocalDb();
      const today = getLocalIsoDate();
      const maxSerial = entries.reduce(
        (acc, item) => Math.max(acc, item.serialNo || 0),
        0
      );
      const receiptNo = generateNextReceiptNo(book, entries);
      const actor = collectorName.trim() || "Collector";

      const newEntry: ChandaEntry = {
        ...createSyncMeta(),
        bookId: book.id,
        year: book.year,
        serialNo: maxSerial + 1,
        name: trimmed,
        phone: walkPhone.trim() || undefined,
        payToAmount: walkAmount,
        paidAmount: walkAmount,
        date: today,
        receiptNo,
        paymentMode,
        collectorName: actor,
        note: walkNote.trim(),
      };

      await db.chandaEntries.add(newEntry);
      setLastCollected(newEntry);
      setWalkName("");
      setWalkPhone("");
      setWalkNote("");
      setWalkAmount(book.defaultFee || 0);

      await onLogAudit(
        "rapid_add",
        `Walk-in ${trimmed}: ${formatCurrency(walkAmount, { locale })} (${receiptNo}, ${paymentMode.toUpperCase()})`,
        actor
      );

      requestAnimationFrame(() => nameInputRef.current?.focus());
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Door-to-Door Rapid Collect"
      description={`${book.title} (${book.year}) · Auto-receipts enabled`}
      className="md:max-w-xl"
    >
      <div className="space-y-4">
        {/* Sticky Collector & Mode Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-2xl bg-canvas border border-border p-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-ink-muted">
              Collector Name
            </span>
            <input
              type="text"
              value={collectorName}
              onChange={(e) => onCollectorNameChange(e.target.value)}
              placeholder="Your name"
              className="w-full min-h-[40px] rounded-xl bg-surface border border-border px-3 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>
          <div className="space-y-1">
            <span className="text-[11px] font-medium text-ink-muted">
              Default Mode
            </span>
            <div className="grid grid-cols-3 gap-1">
              {MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMode(m)}
                  className={cn(
                    "min-h-[40px] rounded-xl text-xs font-semibold uppercase transition-colors cursor-pointer",
                    paymentMode === m
                      ? "bg-accent text-white"
                      : "bg-surface border border-border text-ink-muted hover:text-ink"
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Instant Receipt Banner for Last Collection */}
        {lastCollected && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-income/10 border border-income/30 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-income truncate">
                Recorded {lastCollected.name} · {lastCollected.receiptNo}
              </p>
              <p className="text-[11px] text-ink-muted">
                Total paid:{" "}
                <PrivacyAmount paise={lastCollected.paidAmount} omitZeroPaise />
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSendWhatsApp(lastCollected)}
              className="shrink-0 min-h-[40px] px-3 rounded-xl bg-income text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp Receipt
            </button>
          </div>
        )}

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas p-1 border border-border">
          <button
            type="button"
            onClick={() => setTab("pending")}
            className={cn(
              "min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              tab === "pending"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Zap className="h-3.5 w-3.5 text-accent" />
            Pending List ({pendingEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("walkin")}
            className={cn(
              "min-h-[42px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              tab === "walkin"
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Plus className="h-3.5 w-3.5 text-accent" />
            New Walk-in
          </button>
        </div>

        {tab === "pending" ? (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search pending ${meta.entryLabel.toLowerCase()} or #...`}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </div>

            {pendingEntries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-ink-muted">
                No pending entries match your search.
              </div>
            ) : (
              <div className="space-y-2">
                {pendingEntries.map((entry) => {
                  const due = getEntryDue(entry);
                  const isPartialOpen = partialEntryId === entry.id;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-2xl bg-canvas border border-border p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-ink-muted">
                              #{entry.serialNo}
                            </span>
                            <span className="font-semibold text-sm text-ink truncate">
                              {entry.name}
                            </span>
                          </div>
                          <div className="text-xs text-ink-muted">
                            {meta.dueLabel}:{" "}
                            <PrivacyAmount
                              paise={due}
                              omitZeroPaise
                              className="text-expense font-semibold"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleCollectExisting(entry, due)}
                            className="min-h-[42px] px-3 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Full
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPartialEntryId(isPartialOpen ? null : entry.id);
                              setPartialPaise(due);
                            }}
                            className="min-h-[42px] px-2.5 rounded-xl bg-surface border border-border text-xs font-medium text-ink cursor-pointer"
                          >
                            Part
                          </button>
                        </div>
                      </div>

                      {isPartialOpen && (
                        <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                          <MoneyInput
                            valuePaise={partialPaise}
                            onChangePaise={setPartialPaise}
                            className="flex-1"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={saving || partialPaise <= 0}
                            title={partialPaise <= 0 ? "Enter an amount greater than ₹0" : undefined}
                            onClick={() =>
                              void handleCollectExisting(entry, partialPaise)
                            }
                            className="min-h-[44px] px-4 rounded-xl bg-income text-white text-xs font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            Save
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleWalkInSave(e)} className="space-y-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                {meta.entryLabel} *
              </span>
              <input
                ref={nameInputRef}
                type="text"
                required
                value={walkName}
                onChange={(e) => setWalkName(e.target.value)}
                placeholder={meta.namePlaceholder}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Amount Collected *
                </span>
                <MoneyInput
                  valuePaise={walkAmount}
                  onChangePaise={setWalkAmount}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  WhatsApp Phone (Optional)
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  value={walkPhone}
                  onChange={(e) => setWalkPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm font-mono text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Note (Optional)
              </span>
              <input
                type="text"
                value={walkNote}
                onChange={(e) => setWalkNote(e.target.value)}
                placeholder="House #, flat, or remark"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
              />
            </label>

            {!saving && (!walkName.trim() || walkAmount <= 0) && (
              <p className="text-xs text-ink-muted">
                {!walkName.trim()
                  ? `Enter a ${meta.entryLabel.toLowerCase()} name above to save.`
                  : "Enter an amount greater than ₹0 to save."}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || !walkName.trim() || walkAmount <= 0}
              className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Zap className="h-4 w-4" />
              Save & Ready for Next House
            </button>
          </form>
        )}
      </div>
    </BottomSheet>
  );
}