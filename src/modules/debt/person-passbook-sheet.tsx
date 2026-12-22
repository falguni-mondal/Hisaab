"use client";

import { useState } from "react";
import { CheckCircle2, FileText, Globe, MessageCircle, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { createSyncMeta, getLocalDb, softDeleteRecord, touchSyncMeta } from "@/lib/dexie";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { computeDebtEntry } from "@/modules/debt/interest-engine";
import {
  buildWhatsAppReminderUrl,
  type ReminderLanguage,
} from "@/modules/debt/whatsapp-reminder";
import { exportContactDebtPdf } from "@/modules/debt/debt-exports";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  DebtContact,
  DebtEntry,
  DebtPayment,
  Paise,
  PaymentMode,
  Wallet,
} from "@/types/hisaab";

interface PersonPassbookSheetProps {
  contact: DebtContact | null;
  onClose: () => void;
  entries: DebtEntry[];
  payments: DebtPayment[];
  wallets: Wallet[];
  onAddEntryForContact: (contactId: string) => void;
  onEditContact: (contact: DebtContact) => void;
  onDeleteContact: (contact: DebtContact) => void;
  onEditEntry: (entry: DebtEntry) => void;
}

export function PersonPassbookSheet({
  contact,
  onClose,
  entries,
  payments,
  wallets,
  onAddEntryForContact,
  onEditContact,
  onDeleteContact,
  onEditEntry,
}: PersonPassbookSheetProps) {
  const locale = useWorkspaceStore((s) => s.locale);
  const [lang, setLang] = useState<ReminderLanguage>("en");
  const [payingEntryId, setPayingEntryId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<Paise>(0);
  const [payMode, setPayMode] = useState<PaymentMode>("upi");
  const [payNote, setPayNote] = useState("");
  const [logToWalletId, setLogToWalletId] = useState<string>("");

  if (!contact) return null;

  const personEntries = entries
    .filter((e) => e.contactId === contact.id)
    .sort((a, b) => b.startDate.localeCompare(a.startDate));

  const personPayments = payments
    .filter((p) => p.contactId === contact.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  let netReceive = 0;
  let netPay = 0;
  for (const e of personEntries) {
    const c = computeDebtEntry(e, personPayments);
    if (e.direction === "receive") netReceive += c.remainingPaise;
    else netPay += c.remainingPaise;
  }
  const netBalance = netReceive - netPay;

  const handleRecordPayment = async (entry: DebtEntry) => {
    if (payAmount <= 0) return;
    const db = getLocalDb();
    const today = getLocalIsoDate();
    const paymentId = crypto.randomUUID();
    const compBefore = computeDebtEntry(entry, personPayments);
    const willSettle = payAmount >= compBefore.remainingPaise;

    await db.transaction(
      "rw",
      [db.debtPayments, db.debtEntries, db.walletTransactions],
      async () => {
        await db.debtPayments.put({
          ...createSyncMeta(),
          id: paymentId,
          debtEntryId: entry.id,
          contactId: contact.id,
          amount: payAmount,
          date: today,
          paymentMode: payMode,
          note: payNote.trim() || (willSettle ? "Final settlement" : "Partial payment"),
          linkedWalletId: logToWalletId || null,
        });

        if (willSettle) {
          await db.debtEntries.update(entry.id, {
            settled: true,
            settledAt: today,
            ...touchSyncMeta(),
          });
        }

        if (logToWalletId) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: logToWalletId,
            type: entry.direction === "receive" ? "income" : "expense",
            amount: payAmount,
            category: entry.direction === "receive" ? "Refunds" : "Family Support",
            paymentMode: payMode,
            note: `Udhaar ${entry.direction === "receive" ? "received from" : "paid to"} ${contact.name}`,
            date: today,
            sourceRefId: `debt-payment:${paymentId}`,
          });
        }
      }
    );

    setPayingEntryId(null);
    setPayAmount(0);
    setPayNote("");
  };

  const handleToggleSettled = async (entry: DebtEntry) => {
    const db = getLocalDb();
    if (entry.settled) {
      await db.debtEntries.update(entry.id, {
        settled: false,
        settledAt: null,
        ...touchSyncMeta(),
      });
    } else {
      await db.debtEntries.update(entry.id, {
        settled: true,
        settledAt: getLocalIsoDate(),
        ...touchSyncMeta(),
      });
    }
  };

  const handleDeleteEntry = async (entry: DebtEntry) => {
    const label = entry.note || "Udhaar entry";
    if (!window.confirm(`Delete "${label}" and its payment history?`)) {
      return;
    }
    const db = getLocalDb();
    await db.transaction(
      "rw",
      [db.debtEntries, db.debtPayments, db.walletTransactions],
      async () => {
        const entryPayments = await db.debtPayments
          .where("debtEntryId")
          .equals(entry.id)
          .toArray();
        for (const p of entryPayments) {
          await softDeleteRecord(db.debtPayments, p.id);
          const linkedTx = await db.walletTransactions
            .where("sourceRefId")
            .equals(`debt-payment:${p.id}`)
            .first();
          if (linkedTx) {
            await softDeleteRecord(db.walletTransactions, linkedTx.id);
          }
        }
        await softDeleteRecord(db.debtEntries, entry.id);
      }
    );
  };

  const handleDeletePayment = async (entry: DebtEntry, payment: DebtPayment) => {
    if (!window.confirm("Delete this payment record?")) return;
    const db = getLocalDb();
    await db.transaction(
      "rw",
      [db.debtPayments, db.debtEntries, db.walletTransactions],
      async () => {
        await softDeleteRecord(db.debtPayments, payment.id);
        const linkedTx = await db.walletTransactions
          .where("sourceRefId")
          .equals(`debt-payment:${payment.id}`)
          .first();
        if (linkedTx) {
          await softDeleteRecord(db.walletTransactions, linkedTx.id);
        }
        if (entry.settled) {
          const remainingPayments = personPayments.filter(
            (p) => p.id !== payment.id && p.debtEntryId === entry.id
          );
          const recomputed = computeDebtEntry(
            { ...entry, settled: false, settledAt: null },
            remainingPayments
          );
          if (recomputed.remainingPaise > 0) {
            await db.debtEntries.update(entry.id, {
              settled: false,
              settledAt: null,
              ...touchSyncMeta(),
            });
          }
        }
      }
    );
  };

  const openWhatsApp = () => {
    const pending = Math.abs(netBalance);
    const url = buildWhatsAppReminderUrl({
      phone: contact.phone,
      contactName: contact.name,
      pendingPaise: pending,
      upiId: contact.upiId,
      language: lang,
      locale,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <BottomSheet
      open={Boolean(contact)}
      onClose={onClose}
      title={contact.name}
      description={`${contact.phone || "No phone"} · ${contact.upiId || "No UPI ID"}`}
    >
      <div className="space-y-4">
        {/* Net Balance + Quick Actions */}
        <div className="rounded-2xl bg-canvas border border-border p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] text-ink-muted">
                {netBalance >= 0 ? "Net To Receive" : "Net To Pay"}
              </p>
              <PrivacyAmount
                paise={Math.abs(netBalance)}
                className={cn(
                  "text-xl font-bold mt-0.5",
                  netBalance > 0
                    ? "text-income"
                    : netBalance < 0
                      ? "text-expense"
                      : "text-ink"
                )}
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              <button
                type="button"
                onClick={() => onEditContact(contact)}
                aria-label={`Edit ${contact.name}`}
                title="Edit person"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-surface border border-border text-ink-muted hover:text-ink flex items-center justify-center cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteContact(contact)}
                aria-label={`Delete ${contact.name}`}
                title="Delete person"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-surface border border-border text-ink-muted hover:text-expense flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void exportContactDebtPdf(contact, personEntries, personPayments, locale)
                }
                className="min-h-[38px] px-2.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-accent" /> PDF
              </button>
              <button
                type="button"
                onClick={() => onAddEntryForContact(contact.id)}
                className="min-h-[38px] px-3 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Entry
              </button>
            </div>
          </div>

          {/* 1-Tap Multilingual WhatsApp Reminder */}
          {netBalance > 0 && (
            <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
              <CustomDropdown
                label="Language"
                icon={<Globe className="h-3.5 w-3.5 text-accent" />}
                size="sm"
                items={[
                  {
                    id: "en",
                    label: "English",
                    selected: lang === "en",
                    onSelect: () => setLang("en"),
                  },
                  {
                    id: "hi",
                    label: "हिन्दी (Hindi)",
                    selected: lang === "hi",
                    onSelect: () => setLang("hi"),
                  },
                  {
                    id: "bn",
                    label: "বাংলা (Bengali)",
                    selected: lang === "bn",
                    onSelect: () => setLang("bn"),
                  },
                ]}
              />
              <button
                type="button"
                onClick={openWhatsApp}
                className="min-h-[36px] px-3 rounded-xl bg-income text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp Reminder
              </button>
            </div>
          )}
        </div>

        {/* Entries List + Inline Partial Payment Recorder */}
        <div className="space-y-2.5">
          <h3 className="font-display text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Entries ({personEntries.length})
          </h3>
          {personEntries.map((entry) => {
            const comp = computeDebtEntry(entry, personPayments);
            const entryTimeline = personPayments.filter(
              (p) => p.debtEntryId === entry.id
            );
            const isPaying = payingEntryId === entry.id;

            return (
              <div
                key={entry.id}
                className="rounded-2xl bg-canvas border border-border p-3.5 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase",
                          entry.direction === "receive"
                            ? "bg-income/15 text-income"
                            : "bg-expense/15 text-expense"
                        )}
                      >
                        {entry.direction === "receive" ? "To Receive" : "To Pay"}
                      </span>
                      {comp.agingBadge && (
                        <span className="px-2 py-0.5 rounded-md bg-pending/15 text-pending text-[10px] font-bold">
                          {comp.agingBadge} overdue
                        </span>
                      )}
                      {(entry.settled || comp.remainingPaise === 0) && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-income">
                          <CheckCircle2 className="h-3 w-3" /> Settled
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-ink mt-1">
                      {entry.note || "Udhaar entry"}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {entry.startDate}
                      {entry.interestMode !== "none"
                        ? ` · ${entry.interestRate}%/${entry.interestPeriod === "monthly" ? "mo" : "yr"} (${entry.interestMode})`
                        : ""}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <PrivacyAmount
                      paise={comp.remainingPaise}
                      className="text-sm font-bold text-ink block"
                    />
                    <span className="text-[10px] text-ink-muted">
                      of <PrivacyAmount paise={comp.totalDuePaise} />
                    </span>
                  </div>
                </div>

                {/* Partial Payment Timeline */}
                {entryTimeline.length > 0 && (
                  <div className="pl-3 border-l-2 border-accent/30 space-y-1">
                    {entryTimeline.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-ink-muted"
                      >
                        <span className="min-w-0 truncate">
                          {p.date} · {p.paymentMode.toUpperCase()} · {p.note}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <PrivacyAmount paise={p.amount} className="font-semibold text-income" />
                          <button
                            type="button"
                            onClick={() => void handleDeletePayment(entry, p)}
                            aria-label="Delete payment"
                            title="Delete payment"
                            className="p-1 text-ink-muted hover:text-expense cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Entry Controls (Open & Settled) */}
                {isPaying && !entry.settled && comp.remainingPaise > 0 ? (
                  <div className="pt-2 border-t border-border space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <MoneyInput
                        valuePaise={payAmount}
                        onChangePaise={setPayAmount}
                        placeholder="Amount"
                      />
                      <select
                        value={payMode}
                        onChange={(e) => setPayMode(e.target.value as PaymentMode)}
                        className="min-h-[44px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                      >
                        <option value="upi">UPI</option>
                        <option value="cash">Cash</option>
                        <option value="bank">Bank</option>
                      </select>
                    </div>

                    {wallets.length > 0 && (
                      <select
                        value={logToWalletId}
                        onChange={(e) => setLogToWalletId(e.target.value)}
                        className="w-full min-h-[40px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                      >
                        <option value="">Don&apos;t auto-log in Wallet</option>
                        {wallets.map((w) => (
                          <option key={w.id} value={w.id}>
                            Auto-{entry.direction === "receive" ? "credit" : "debit"} Wallet: {w.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <input
                      type="text"
                      value={payNote}
                      onChange={(e) => setPayNote(e.target.value)}
                      placeholder="Payment note (optional)"
                      className="w-full min-h-[40px] rounded-xl bg-surface border border-border px-3 text-xs text-ink"
                    />

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPayingEntryId(null)}
                        className="min-h-[36px] px-3 rounded-lg text-xs text-ink-muted cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRecordPayment(entry)}
                        className="min-h-[36px] px-3.5 rounded-lg bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
                      >
                        Save Payment
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/60">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {!entry.settled && comp.remainingPaise > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayingEntryId(entry.id);
                            setPayAmount(comp.remainingPaise);
                          }}
                          className="min-h-[34px] px-3 rounded-lg bg-accent/15 text-accent text-xs font-semibold cursor-pointer"
                        >
                          + Payment
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleToggleSettled(entry)}
                        className={cn(
                          "min-h-[34px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1 cursor-pointer",
                          entry.settled
                            ? "bg-surface border-border text-ink-muted hover:text-ink"
                            : "bg-income/10 border-income/30 text-income"
                        )}
                      >
                        {entry.settled ? (
                          <>
                            <RotateCcw className="h-3 w-3" /> Reopen
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> Mark Settled
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditEntry(entry)}
                        aria-label="Edit debt entry"
                        title="Edit entry"
                        className="p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteEntry(entry)}
                        aria-label="Delete debt entry"
                        title="Delete entry"
                        className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </BottomSheet>
  );
}