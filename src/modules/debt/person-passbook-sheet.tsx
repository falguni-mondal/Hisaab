"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  FileText,
  Globe,
  MessageCircle,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { computeDebtEntry } from "@/modules/debt/interest-engine";
import {
  buildWhatsAppReminderUrl,
  type ReminderLanguage,
} from "@/modules/debt/whatsapp-reminder";
import { exportContactDebtPdf } from "@/modules/debt/debt-exports";
import { cn, formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import type {
  DebtContact,
  DebtDirection,
  DebtEntry,
  DebtPayment,
  InterestMode,
  InterestPeriod,
  Paise,
  PaymentMode,
  Wallet,
} from "@/types/hisaab";

type PassbookSubView = "passbook" | "edit-person" | "new-entry" | "edit-entry";

interface PersonPassbookSheetProps {
  contact: DebtContact | null;
  onClose: () => void;
  entries: DebtEntry[];
  payments: DebtPayment[];
  wallets: Wallet[];
  onDeleteContact: (contact: DebtContact) => void;
}

export function PersonPassbookSheet({
  contact,
  onClose,
  entries,
  payments,
  wallets,
  onDeleteContact,
}: PersonPassbookSheetProps) {
  const locale = useWorkspaceStore((s) => s.locale);
  const [subView, setSubView] = useState<PassbookSubView>("passbook");
  const [lang, setLang] = useState<ReminderLanguage>("en");

  // Inline payment recorder state
  const [payingEntryId, setPayingEntryId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState<Paise>(0);
  const [payMode, setPayMode] = useState<PaymentMode>("upi");
  const [payNote, setPayNote] = useState("");
  const [logToWalletId, setLogToWalletId] = useState<string>("");
  const [payError, setPayError] = useState<string | null>(null);

  // In-sheet Edit Person form state
  const [pName, setPName] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pUpi, setPUpi] = useState("");

  // In-sheet New / Edit Entry form state
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [eDirection, setEDirection] = useState<DebtDirection>("receive");
  const [eAmount, setEAmount] = useState<Paise>(0);
  const [eStartDate, setEStartDate] = useState(() => getLocalIsoDate());
  const [eDueDate, setEDueDate] = useState("");
  const [eInterestMode, setEInterestMode] = useState<InterestMode>("none");
  const [eInterestRate, setEInterestRate] = useState("2");
  const [eInterestPeriod, setEInterestPeriod] =
    useState<InterestPeriod>("monthly");
  const [eNote, setENote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Reset sub-view whenever switching contact or closing sheet
  useEffect(() => {
    setSubView("passbook");
    setPayingEntryId(null);
    setEditingEntryId(null);
  }, [contact?.id]);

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

  const openEditPersonView = () => {
    setPName(contact.name);
    setPPhone(contact.phone);
    setPUpi(contact.upiId);
    setSubView("edit-person");
  };

  const openNewEntryView = () => {
    setEditingEntryId(null);
    setEDirection("receive");
    setEAmount(0);
    setEStartDate(getLocalIsoDate());
    setEDueDate("");
    setEInterestMode("none");
    setEInterestRate("2");
    setEInterestPeriod("monthly");
    setENote("");
    setSubView("new-entry");
  };

  const openEditEntryView = (entry: DebtEntry) => {
    setEditingEntryId(entry.id);
    setEDirection(entry.direction);
    setEAmount(entry.principalAmount);
    setEStartDate(entry.startDate);
    setEDueDate(entry.dueDate ?? "");
    setEInterestMode(entry.interestMode);
    setEInterestRate(String(entry.interestRate || 2));
    setEInterestPeriod(entry.interestPeriod);
    setENote(entry.note);
    setPayingEntryId(null);
    setSubView("edit-entry");
  };

  const handleSavePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (!pName.trim()) {
      setFormError("Please enter a name.");
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      await getLocalDb().debtContacts.update(contact.id, {
        name: pName.trim(),
        phone: pPhone.trim(),
        upiId: pUpi.trim(),
        ...touchSyncMeta(),
      });
      showToast({ message: "Person updated", tone: "success" });
      setSubView("passbook");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    if (eAmount <= 0) {
      setFormError("Enter a principal amount greater than ₹0.");
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const db = getLocalDb();
      const rate =
        eInterestMode === "none" ? 0 : Number.parseFloat(eInterestRate) || 0;

      if (subView === "edit-entry" && editingEntryId) {
        const existingEntry = await db.debtEntries.get(editingEntryId);
        const entryPayments = await db.debtPayments
          .where("debtEntryId")
          .equals(editingEntryId)
          .filter((p) => p.deletedAt === null)
          .toArray();
        let nextSettled = existingEntry?.settled ?? false;
        let nextSettledAt = existingEntry?.settledAt ?? null;
        if (existingEntry) {
          const candidate: DebtEntry = {
            ...existingEntry,
            direction: eDirection,
            principalAmount: eAmount,
            interestMode: eInterestMode,
            interestRate: rate,
            interestPeriod: eInterestPeriod,
            startDate: eStartDate,
            dueDate: eDueDate || null,
            note: eNote.trim(),
          };
          const comp = computeDebtEntry(candidate, entryPayments);
          nextSettled = comp.remainingPaise <= 0;
          nextSettledAt = nextSettled
            ? existingEntry.settledAt || getLocalIsoDate()
            : null;
        }
        await db.debtEntries.update(editingEntryId, {
          direction: eDirection,
          principalAmount: eAmount,
          interestMode: eInterestMode,
          interestRate: rate,
          interestPeriod: eInterestPeriod,
          startDate: eStartDate,
          dueDate: eDueDate || null,
          note: eNote.trim(),
          settled: nextSettled,
          settledAt: nextSettledAt,
          ...touchSyncMeta(),
        });
        showToast({ message: "Udhaar entry updated", tone: "success" });
      } else {
        await db.debtEntries.put({
          ...createSyncMeta(),
          contactId: contact.id,
          direction: eDirection,
          principalAmount: eAmount,
          interestMode: eInterestMode,
          interestRate: rate,
          interestPeriod: eInterestPeriod,
          startDate: eStartDate,
          dueDate: eDueDate || null,
          note: eNote.trim(),
          settled: false,
          settledAt: null,
        });
        showToast({ message: "Udhaar entry saved", tone: "success" });
      }

      setEditingEntryId(null);
      setSubView("passbook");
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (entry: DebtEntry) => {
    if (payAmount <= 0) {
      setPayError("Enter a payment amount greater than ₹0.");
      return;
    }
    setPayError(null);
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
          note:
            payNote.trim() ||
            (willSettle ? "Final settlement" : "Partial payment"),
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
            category:
              entry.direction === "receive" ? "Refunds" : "Family Support",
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
    const ok = await confirmAction({
      title: `Delete "${label}"?`,
      message: "This hides the entry along with its linked payment records.",
      confirmLabel: "Delete Entry",
      destructive: true,
    });
    if (!ok) return;
    const db = getLocalDb();
    const deletedPaymentIds: string[] = [];
    const deletedWalletTxIds: string[] = [];
    await db.transaction(
      "rw",
      [db.debtEntries, db.debtPayments, db.walletTransactions],
      async () => {
        const entryPayments = (await db.debtPayments
          .where("debtEntryId")
          .equals(entry.id)
          .toArray()).filter((p) => p.deletedAt === null);
        for (const p of entryPayments) {
          await softDeleteRecord(db.debtPayments, p.id);
          deletedPaymentIds.push(p.id);
          const linkedTx = await db.walletTransactions
            .where("sourceRefId")
            .equals(`debt-payment:${p.id}`)
            .first();
          if (linkedTx && linkedTx.deletedAt === null) {
            await softDeleteRecord(db.walletTransactions, linkedTx.id);
            deletedWalletTxIds.push(linkedTx.id);
          }
        }
        await softDeleteRecord(db.debtEntries, entry.id);
      }
    );
    showToast({
      message: `Deleted "${label}"`,
      onUndo: async () => {
        await db.transaction(
          "rw",
          [db.debtEntries, db.debtPayments, db.walletTransactions],
          async () => {
            await restoreSoftDeletedRecord(db.debtEntries, entry.id);
            for (const pid of deletedPaymentIds) {
              await restoreSoftDeletedRecord(db.debtPayments, pid);
            }
            for (const txId of deletedWalletTxIds) {
              await restoreSoftDeletedRecord(db.walletTransactions, txId);
            }
          }
        );
      },
    });
  };

  const handleDeletePayment = async (
    entry: DebtEntry,
    payment: DebtPayment
  ) => {
    const ok = await confirmAction({
      title: "Delete payment record?",
      message:
        "This removes the payment from this Udhaar entry and any linked Wallet record.",
      confirmLabel: "Delete Payment",
      destructive: true,
    });
    if (!ok) return;
    const db = getLocalDb();
    let deletedLinkedTxId: string | null = null;
    const wasSettled = entry.settled;
    const prevSettledAt = entry.settledAt;
    await db.transaction(
      "rw",
      [db.debtPayments, db.debtEntries, db.walletTransactions],
      async () => {
        await softDeleteRecord(db.debtPayments, payment.id);
        const linkedTx = await db.walletTransactions
          .where("sourceRefId")
          .equals(`debt-payment:${payment.id}`)
          .first();
        if (linkedTx && linkedTx.deletedAt === null) {
          await softDeleteRecord(db.walletTransactions, linkedTx.id);
          deletedLinkedTxId = linkedTx.id;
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
    showToast({
      message: "Payment record deleted",
      onUndo: async () => {
        await db.transaction(
          "rw",
          [db.debtPayments, db.debtEntries, db.walletTransactions],
          async () => {
            await restoreSoftDeletedRecord(db.debtPayments, payment.id);
            if (deletedLinkedTxId) {
              await restoreSoftDeletedRecord(
                db.walletTransactions,
                deletedLinkedTxId
              );
            }
            if (wasSettled) {
              await db.debtEntries.update(entry.id, {
                settled: true,
                settledAt: prevSettledAt,
                ...touchSyncMeta(),
              });
            }
          }
        );
      },
    });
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

  const sheetTitle =
    subView === "edit-person"
      ? "Edit Person"
      : subView === "edit-entry"
        ? "Edit Udhaar Entry"
        : subView === "new-entry"
          ? `New Entry · ${contact.name}`
          : contact.name;

  const sheetDescription =
    subView === "passbook"
      ? `${contact.phone || "No phone"} · ${contact.upiId || "No UPI ID"}`
      : subView === "edit-person"
        ? "Update name, phone, or UPI ID for WhatsApp reminders."
        : "Changes recalculate interest and net balance immediately.";

  return (
    <BottomSheet
      open={Boolean(contact)}
      onClose={onClose}
      title={sheetTitle}
      description={sheetDescription}
    >
      {subView !== "passbook" ? (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSubView("passbook")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent hover:underline cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to {contact.name}&apos;s Passbook
          </button>

          {subView === "edit-person" ? (
            <form
              onSubmit={(e) => void handleSavePerson(e)}
              className="space-y-3.5"
            >
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Full Name
                </span>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="e.g., Rahul Sharma"
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Phone (for WhatsApp)
                </span>
                <input
                  type="tel"
                  value={pPhone}
                  onChange={(e) => setPPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Your UPI ID (optional)
                </span>
                <input
                  type="text"
                  value={pUpi}
                  onChange={(e) => setPUpi(e.target.value)}
                  placeholder="name@upi"
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                />
              </label>
              {formError && (
                <p className="text-xs font-medium text-expense">{formError}</p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setSubView("passbook");
                  }}
                  className="min-h-[46px] px-4 rounded-2xl bg-canvas border border-border text-xs font-semibold text-ink-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[46px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold disabled:opacity-55 cursor-pointer"
                >
                  {saving ? "Updating..." : "Update Person"}
                </button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={(e) => void handleSaveEntry(e)}
              className="space-y-3.5"
            >
              <div className="grid grid-cols-2 gap-2">
                {(["receive", "pay"] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => setEDirection(dir)}
                    className={cn(
                      "min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer",
                      eDirection === dir
                        ? dir === "receive"
                          ? "bg-income text-white border-income"
                          : "bg-expense text-white border-expense"
                        : "bg-canvas text-ink-muted border-border"
                    )}
                  >
                    {dir === "receive"
                      ? "I Gave (To Receive)"
                      : "I Took (To Pay)"}
                  </button>
                ))}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Principal Amount
                </span>
                <MoneyInput valuePaise={eAmount} onChangePaise={setEAmount} />
              </label>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ink-muted">
                    Start Date
                  </span>
                  <input
                    type="date"
                    value={eStartDate}
                    onChange={(e) => setEStartDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-medium text-ink-muted">
                    Due Date (optional)
                  </span>
                  <input
                    type="date"
                    value={eDueDate}
                    onChange={(e) => setEDueDate(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
                  />
                </label>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <select
                  value={eInterestMode}
                  onChange={(e) =>
                    setEInterestMode(e.target.value as InterestMode)
                  }
                  className="min-h-[42px] rounded-xl bg-canvas border border-border px-2 text-xs text-ink"
                >
                  <option value="none">No Interest</option>
                  <option value="simple">Simple</option>
                  <option value="compound">Compound</option>
                </select>
                {eInterestMode !== "none" && (
                  <>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={eInterestRate}
                      onChange={(e) => setEInterestRate(e.target.value)}
                      placeholder="Rate %"
                      className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 font-mono text-xs text-ink"
                    />
                    <select
                      value={eInterestPeriod}
                      onChange={(e) =>
                        setEInterestPeriod(e.target.value as InterestPeriod)
                      }
                      className="min-h-[42px] rounded-xl bg-canvas border border-border px-2 text-xs text-ink"
                    >
                      <option value="monthly">% / month</option>
                      <option value="yearly">% / year</option>
                    </select>
                  </>
                )}
              </div>

              <input
                type="text"
                value={eNote}
                onChange={(e) => setENote(e.target.value)}
                placeholder="Note (e.g., Bike repair advance)"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              />

              {formError && (
                <p className="text-xs font-medium text-expense">{formError}</p>
              )}
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setSubView("passbook");
                  }}
                  className="min-h-[46px] px-4 rounded-2xl bg-canvas border border-border text-xs font-semibold text-ink-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[46px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold disabled:opacity-55 cursor-pointer"
                >
                  {saving
                    ? "Saving..."
                    : subView === "edit-entry"
                      ? "Update Udhaar Entry"
                      : "Save Udhaar Entry"}
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {/* Net Balance + Quick Actions */}
          <div className="rounded-2xl bg-canvas border border-border p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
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
                  onClick={openEditPersonView}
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
                    void exportContactDebtPdf(
                      contact,
                      personEntries,
                      personPayments,
                      locale
                    )
                  }
                  className="min-h-[38px] px-2.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-accent" /> PDF
                </button>
                <button
                  type="button"
                  onClick={openNewEntryView}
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
                          {entry.direction === "receive"
                            ? "To Receive"
                            : "To Pay"}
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
                        {formatDisplayDate(entry.startDate)}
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
                            {formatDisplayDate(p.date)} · {p.paymentMode.toUpperCase()} · {p.note}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <PrivacyAmount
                              paise={p.amount}
                              className="font-semibold text-income"
                            />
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
                          onChangePaise={(v) => {
                            setPayAmount(v);
                            if (payError) setPayError(null);
                          }}
                          placeholder="Amount"
                        />
                        <select
                          value={payMode}
                          onChange={(e) =>
                            setPayMode(e.target.value as PaymentMode)
                          }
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
                              Auto-
                              {entry.direction === "receive"
                                ? "credit"
                                : "debit"}{" "}
                              Wallet: {w.name}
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

                      {payError && (
                        <p className="text-xs font-medium text-expense">{payError}</p>
                      )}
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPayingEntryId(null);
                            setPayError(null);
                          }}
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
                              setPayError(null);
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
                          onClick={() => openEditEntryView(entry)}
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
      )}
    </BottomSheet>
  );
}
