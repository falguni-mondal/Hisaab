"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { CheckCheck, FileSpreadsheet, Filter, HandCoins, Plus, Search, UserPlus, X } from "lucide-react";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { CustomDropdown } from "@/components/ui/custom-dropdown";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  SettlePartialSheet,
  type SettlePartialItem,
} from "@/components/ui/settle-partial-sheet";
import { computeDebtEntry, type AgingBadge } from "@/modules/debt/interest-engine";
import { PersonPassbookSheet } from "@/modules/debt/person-passbook-sheet";
import { exportDebtExcel } from "@/modules/debt/debt-exports";
import { formatCurrency } from "@/lib/money";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  DebtContact,
  DebtDirection,
  DebtEntry,
  InterestMode,
  InterestPeriod,
  Paise,
} from "@/types/hisaab";

export function DebtModule() {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "receive" | "pay">("all");
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [settlePartialOpen, setSettlePartialOpen] = useState(false);

  // Add / Edit Contact Sheet
  const [contactOpen, setContactOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<DebtContact | null>(null);
  const [cName, setCName] = useState("");
  const [cPhone, setCPhone] = useState("");
  const [cUpi, setCUpi] = useState("");
  const [contactError, setContactError] = useState<string | null>(null);

  // Add / Edit Debt Entry Sheet
  const [entryOpen, setEntryOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<DebtEntry | null>(null);
  const [eContactId, setEContactId] = useState("");
  const [eDirection, setEDirection] = useState<DebtDirection>("receive");
  const [eAmount, setEAmount] = useState<Paise>(0);
  const [eStartDate, setEStartDate] = useState(() => getLocalIsoDate());
  const [eDueDate, setEDueDate] = useState("");
  const [eInterestMode, setEInterestMode] = useState<InterestMode>("none");
  const [eInterestRate, setEInterestRate] = useState("2");
  const [eInterestPeriod, setEInterestPeriod] = useState<InterestPeriod>("monthly");
  const [eNote, setENote] = useState("");
  const [entryError, setEntryError] = useState<string | null>(null);

  const contacts =
    useLiveQuery(
      () => getLocalDb().debtContacts.filter((c) => !c.deletedAt).toArray(),
      []
    ) ?? [];

  const entries =
    useLiveQuery(
      () => getLocalDb().debtEntries.filter((e) => !e.deletedAt).toArray(),
      []
    ) ?? [];

  const payments =
    useLiveQuery(
      () => getLocalDb().debtPayments.filter((p) => !p.deletedAt).toArray(),
      []
    ) ?? [];

  const wallets =
    useLiveQuery(
      () =>
        getLocalDb()
          .wallets.filter((w) => !w.deletedAt && !w.archived)
          .toArray(),
      []
    ) ?? [];

  const { totalReceive, totalPay, personSummaries } = useMemo(() => {
    let receive = 0;
    let pay = 0;

    const summaries = contacts.map((contact) => {
      const cEntries = entries.filter((e) => e.contactId === contact.id);
      let cReceive = 0;
      let cPay = 0;
      let worstAging: AgingBadge = null;

      for (const e of cEntries) {
        const comp = computeDebtEntry(e, payments);
        if (e.direction === "receive") cReceive += comp.remainingPaise;
        else cPay += comp.remainingPaise;

        if (comp.agingBadge === "60d+") worstAging = "60d+";
        else if (comp.agingBadge === "30d" && worstAging !== "60d+") worstAging = "30d";
        else if (comp.agingBadge === "7d" && !worstAging) worstAging = "7d";
      }

      receive += cReceive;
      pay += cPay;

      return {
        contact,
        netPaise: cReceive - cPay,
        openCount: cEntries.filter((e) => !e.settled).length,
        worstAging,
      };
    });

    return {
      totalReceive: receive,
      totalPay: pay,
      personSummaries: summaries.sort((a, b) => Math.abs(b.netPaise) - Math.abs(a.netPaise)),
    };
  }, [contacts, entries, payments]);

  const partialDebts = useMemo(() => {
    const contactMap = new Map(contacts.map((c) => [c.id, c.name]));
    const list: Array<{
      entry: DebtEntry;
      contactName: string;
      totalDuePaise: Paise;
      paidPaise: Paise;
      waivedPaise: Paise;
    }> = [];
    for (const entry of entries) {
      if (entry.settled) continue;
      const comp = computeDebtEntry(entry, payments);
      if (comp.paidPaise > 0 && comp.remainingPaise > 0) {
        list.push({
          entry,
          contactName: contactMap.get(entry.contactId) ?? "Unknown",
          totalDuePaise: comp.totalDuePaise,
          paidPaise: comp.paidPaise,
          waivedPaise: comp.remainingPaise,
        });
      }
    }
    return list;
  }, [contacts, entries, payments]);

  const partialSettleItems = useMemo<SettlePartialItem[]>(
    () =>
      partialDebts.map((d) => ({
        id: d.entry.id,
        title: d.contactName,
        subtitle: `${d.entry.direction === "receive" ? "To Receive" : "To Pay"}${d.entry.note ? ` · ${d.entry.note}` : ""}`,
        originalAmount: d.totalDuePaise,
        paidAmount: d.paidPaise,
        waivedAmount: d.waivedPaise,
      })),
    [partialDebts]
  );

  const handleSettlePartialDebts = async (selectedIds: string[]) => {
    const idSet = new Set(selectedIds);
    const targets = partialDebts.filter((d) => idSet.has(d.entry.id));
    if (targets.length === 0) return;

    const snapshots = targets.map((d) => ({
      id: d.entry.id,
      prevPrincipal: d.entry.principalAmount,
      prevInterestMode: d.entry.interestMode,
      prevInterestRate: d.entry.interestRate,
      prevSettled: d.entry.settled,
      prevSettledAt: d.entry.settledAt,
      paidPaise: d.paidPaise,
      waivedPaise: d.waivedPaise,
    }));
    const totalWaived = snapshots.reduce((s, x) => s + x.waivedPaise, 0);
    const today = getLocalIsoDate();
    const db = getLocalDb();

    await Promise.all(
      snapshots.map((item) =>
        db.debtEntries.update(item.id, {
          principalAmount: item.paidPaise,
          interestMode: "none",
          interestRate: 0,
          settled: true,
          settledAt: today,
          ...touchSyncMeta(),
        })
      )
    );

    showToast({
      message: `Settled ${snapshots.length} partial Udhaar ${snapshots.length === 1 ? "entry" : "entries"} as Full Paid (waived ${formatCurrency(totalWaived)})`,
      onUndo: async () => {
        await Promise.all(
          snapshots.map((item) =>
            db.debtEntries.update(item.id, {
              principalAmount: item.prevPrincipal,
              interestMode: item.prevInterestMode,
              interestRate: item.prevInterestRate,
              settled: item.prevSettled,
              settledAt: item.prevSettledAt,
              ...touchSyncMeta(),
            })
          )
        );
      },
    });
  };

  const filteredSummaries = personSummaries.filter((s) => {
    if (search.trim() && !s.contact.name.toLowerCase().includes(search.toLowerCase())) {
      return false;
    }
    if (filter === "receive") return s.netPaise > 0;
    if (filter === "pay") return s.netPaise < 0;
    return true;
  });

  const selectedContact: DebtContact | null =
    contacts.find((c) => c.id === selectedContactId) ?? null;

  const openNewContact = () => {
    setEditingContact(null);
    setCName("");
    setCPhone("");
    setCUpi("");
    setContactOpen(true);
  };

  const openEditContact = (c: DebtContact) => {
    setEditingContact(c);
    setCName(c.name);
    setCPhone(c.phone);
    setCUpi(c.upiId);
    setContactOpen(true);
  };

  const handleDeleteContact = async (c: DebtContact) => {
    const ok = await confirmAction({
      title: `Delete "${c.name}"?`,
      message:
        "This hides the person along with all their Udhaar entries and payment history.",
      confirmLabel: "Delete Person",
      destructive: true,
    });
    if (!ok) return;
    const db = getLocalDb();
    const deletedEntryIds: string[] = [];
    const deletedPaymentIds: string[] = [];
    const deletedWalletTxIds: string[] = [];
    await db.transaction(
      "rw",
      [db.debtContacts, db.debtEntries, db.debtPayments, db.walletTransactions],
      async () => {
        const cEntries = (await db.debtEntries
          .where("contactId")
          .equals(c.id)
          .toArray()).filter((e) => e.deletedAt === null);
        const cPayments = (await db.debtPayments
          .where("contactId")
          .equals(c.id)
          .toArray()).filter((p) => p.deletedAt === null);
        for (const p of cPayments) {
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
        for (const entry of cEntries) {
          await softDeleteRecord(db.debtEntries, entry.id);
          deletedEntryIds.push(entry.id);
        }
        await softDeleteRecord(db.debtContacts, c.id);
      }
    );
    if (selectedContactId === c.id) {
      setSelectedContactId(null);
    }
    showToast({
      message: `Deleted "${c.name}"`,
      onUndo: async () => {
        await db.transaction(
          "rw",
          [db.debtContacts, db.debtEntries, db.debtPayments, db.walletTransactions],
          async () => {
            await restoreSoftDeletedRecord(db.debtContacts, c.id);
            for (const eid of deletedEntryIds) {
              await restoreSoftDeletedRecord(db.debtEntries, eid);
            }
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

  const openNewEntry = (contactId?: string) => {
    setEditingEntry(null);
    setEContactId(contactId || contacts[0]?.id || "");
    setEDirection("receive");
    setEAmount(0);
    setEStartDate(getLocalIsoDate());
    setEDueDate("");
    setEInterestMode("none");
    setEInterestRate("2");
    setEInterestPeriod("monthly");
    setENote("");
    setEntryError(null);
    setEntryOpen(true);
  };

  const openEditEntry = (entry: DebtEntry) => {
    setEditingEntry(entry);
    setEContactId(entry.contactId);
    setEDirection(entry.direction);
    setEAmount(entry.principalAmount);
    setEStartDate(entry.startDate);
    setEDueDate(entry.dueDate ?? "");
    setEInterestMode(entry.interestMode);
    setEInterestRate(String(entry.interestRate || 2));
    setEInterestPeriod(entry.interestPeriod);
    setENote(entry.note);
    setEntryError(null);
    setEntryOpen(true);
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim()) {
      setContactError("Enter a person's name.");
      return;
    }
    setContactError(null);
    const db = getLocalDb();
    if (editingContact) {
      await db.debtContacts.update(editingContact.id, {
        name: cName.trim(),
        phone: cPhone.trim(),
        upiId: cUpi.trim(),
        ...touchSyncMeta(),
      });
    } else {
      const id = crypto.randomUUID();
      await db.debtContacts.put({
        ...createSyncMeta(),
        id,
        name: cName.trim(),
        phone: cPhone.trim(),
        upiId: cUpi.trim(),
        notes: "",
      });
      setEContactId(id);
    }
    setEditingContact(null);
    setCName("");
    setCPhone("");
    setCUpi("");
    setContactOpen(false);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eContactId) {
      setEntryError("Select a person first.");
      return;
    }
    if (eAmount <= 0) {
      setEntryError("Enter a principal amount greater than ₹0.");
      return;
    }
    setEntryError(null);
    const db = getLocalDb();
    const rate =
      eInterestMode === "none" ? 0 : Number.parseFloat(eInterestRate) || 0;
    if (editingEntry) {
      const entryPayments = await db.debtPayments
        .where("debtEntryId")
        .equals(editingEntry.id)
        .filter((p) => p.deletedAt === null)
        .toArray();
      const candidate: DebtEntry = {
        ...editingEntry,
        contactId: eContactId,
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
      const nextSettled = comp.remainingPaise <= 0;
      const nextSettledAt = nextSettled
        ? editingEntry.settledAt || getLocalIsoDate()
        : null;

      await db.debtEntries.update(editingEntry.id, {
        contactId: eContactId,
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
    } else {
      await db.debtEntries.put({
        ...createSyncMeta(),
        contactId: eContactId,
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
    }
    setEditingEntry(null);
    setEAmount(0);
    setENote("");
    setEntryOpen(false);
  };

  return (
    <section className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Udhaar / Len-Den
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {partialDebts.length > 0 && (
            <button
              type="button"
              onClick={() => setSettlePartialOpen(true)}
              className="min-h-[42px] px-3 rounded-xl bg-income/12 border border-income/30 text-xs font-semibold text-income hover:bg-income/20 flex items-center gap-1.5 cursor-pointer transition-colors"
              title="Waive remaining balance on selected partially paid Udhaar entries and mark them settled"
            >
              <CheckCheck className="h-4 w-4" />
              <span>Settle Partial ({partialDebts.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={entries.length === 0}
            title={entries.length === 0 ? "Add at least 1 Udhaar entry to export" : "Export Udhaar ledger to Excel"}
            onClick={() =>
              void exportDebtExcel(contacts, entries, payments).catch((err) =>
                showToast({
                  message:
                    err instanceof Error
                      ? err.message
                      : "Failed to export Udhaar Excel file.",
                })
              )
            }
            className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <FileSpreadsheet className="h-4 w-4 text-income" /> Excel
          </button>
          <button
            type="button"
            onClick={openNewContact}
            className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="h-4 w-4 text-accent" /> Person
          </button>
          <button
            type="button"
            disabled={contacts.length === 0}
            title={contacts.length === 0 ? "Add a Person first" : "Add Udhaar entry"}
            onClick={() => openNewEntry()}
            className="min-h-[42px] px-3.5 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Udhaar
          </button>
        </div>
      </div>

      {/* Net Position Header */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
          <p className="text-xs text-ink-muted truncate">To Receive</p>
          <PrivacyAmount paise={totalReceive} className="text-xl font-bold text-income mt-1 block truncate" />
        </div>
        <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
          <p className="text-xs text-ink-muted truncate">To Pay</p>
          <PrivacyAmount paise={totalPay} className="text-xl font-bold text-expense mt-1 block truncate" />
        </div>
        <div className="rounded-2xl bg-surface border border-border p-4 min-w-0 overflow-hidden">
          <p className="text-xs text-ink-muted truncate">Net Position</p>
          <PrivacyAmount
            paise={totalReceive - totalPay}
            showSign
            className={cn(
              "text-xl font-bold mt-1 block truncate",
              totalReceive - totalPay >= 0 ? "text-income" : "text-expense"
            )}
          />
        </div>
      </div>

      {/* Filter & Search */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search person..."
            className="w-full min-h-[42px] rounded-xl bg-surface border border-border pl-10 pr-3 text-xs text-ink"
          />
        </div>
        <CustomDropdown
          label="Filter"
          icon={<Filter className="h-3.5 w-3.5 text-accent" />}
          activeDot={filter !== "all"}
          align="right"
          items={[
            {
              id: "all",
              label: "All People",
              selected: filter === "all",
              onSelect: () => setFilter("all"),
            },
            {
              id: "receive",
              label: "To Receive",
              selected: filter === "receive",
              onSelect: () => setFilter("receive"),
            },
            {
              id: "pay",
              label: "To Pay",
              selected: filter === "pay",
              onSelect: () => setFilter("pay"),
            },
          ]}
        />
      </div>

      {filter !== "all" && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="inline-flex items-center gap-1.5 min-h-[30px] px-3 rounded-full bg-accent/12 border border-accent/30 text-accent text-xs font-semibold hover:bg-accent/20 transition-colors cursor-pointer"
          >
            <span>Filter: {filter === "receive" ? "To Receive" : "To Pay"}</span>
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Person Passbook Cards */}
      {contacts.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
            <HandCoins className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-ink">
            Start your Udhaar / Len-Den Ledger
          </h2>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Add a contact once to track partial repayments, optional interest, aging badges, and 1-tap WhatsApp reminders.
          </p>
          <button
            type="button"
            onClick={openNewContact}
            className="min-h-[44px] px-5 rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
          >
            + Add First Person
          </button>
        </div>
      ) : filteredSummaries.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
          <p className="text-sm font-semibold text-ink">
            No matching people found
          </p>
          <p className="text-xs text-ink-muted">
            Try clearing your search or filter to view all {contacts.length} people.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setFilter("all");
            }}
            className="min-h-[40px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink hover:border-accent/50 transition-colors cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredSummaries.map(({ contact, netPaise, openCount, worstAging }) => (
            <button
              key={contact.id}
              type="button"
              onClick={() => setSelectedContactId(contact.id)}
              className="rounded-2xl bg-surface border border-border hover:border-accent/60 p-4 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-bold text-ink truncate">
                    {contact.name}
                  </span>
                  {worstAging && (
                    <span className="px-1.5 py-0.5 rounded-md bg-pending/15 text-pending text-[10px] font-bold shrink-0">
                      {worstAging}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                  {openCount} open {openCount === 1 ? "entry" : "entries"} · {contact.phone || "No phone"}
                </p>
              </div>
              <div className="text-right shrink-0">
                <PrivacyAmount
                  paise={Math.abs(netPaise)}
                  className={cn(
                    "text-base font-bold block",
                    netPaise > 0
                      ? "text-income"
                      : netPaise < 0
                        ? "text-expense"
                        : "text-ink-muted"
                  )}
                />
                <span className="text-[10px] text-ink-muted">
                  {netPaise > 0 ? "To Receive" : netPaise < 0 ? "To Pay" : "Settled"}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Add / Edit Person Sheet */}
      <BottomSheet
        open={contactOpen}
        onClose={() => {
          setContactOpen(false);
          setEditingContact(null);
        }}
        title={editingContact ? "Edit Person" : "Add Person"}
        description="Save phone & UPI ID for 1-tap WhatsApp reminders."
      >
        <form onSubmit={(e) => void handleSaveContact(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Full Name</span>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => {
                setCName(e.target.value);
                if (contactError) setContactError(null);
              }}
              placeholder="e.g., Rahul Sharma"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Phone (for WhatsApp)</span>
            <input
              type="tel"
              value={cPhone}
              onChange={(e) => setCPhone(e.target.value)}
              placeholder="10-digit mobile number"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Your UPI ID (optional)</span>
            <input
              type="text"
              value={cUpi}
              onChange={(e) => setCUpi(e.target.value)}
              placeholder="name@upi"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            />
          </label>
          {contactError && (
            <p className="text-xs font-medium text-expense">{contactError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editingContact ? "Update Person" : "Save Person"}
          </button>
        </form>
      </BottomSheet>

      {/* Add / Edit Udhaar Entry Sheet */}
      <BottomSheet
        open={entryOpen}
        onClose={() => {
          setEntryOpen(false);
          setEditingEntry(null);
        }}
        title={editingEntry ? "Edit Udhaar Entry" : "New Udhaar Entry"}
        description="Track formal or informal credit with optional interest."
      >
        <form onSubmit={(e) => void handleSaveEntry(e)} className="space-y-3.5">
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
                {dir === "receive" ? "I Gave (To Receive)" : "I Took (To Pay)"}
              </button>
            ))}
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Person</span>
            <select
              value={eContactId}
              onChange={(e) => setEContactId(e.target.value)}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
            >
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Principal Amount</span>
            <MoneyInput
              valuePaise={eAmount}
              onChangePaise={(v) => {
                setEAmount(v);
                if (entryError) setEntryError(null);
              }}
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Start Date</span>
              <input
                type="date"
                value={eStartDate}
                onChange={(e) => setEStartDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-ink-muted">Due Date (optional)</span>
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
              onChange={(e) => setEInterestMode(e.target.value as InterestMode)}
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
                  onChange={(e) => setEInterestPeriod(e.target.value as InterestPeriod)}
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

          {entryError && (
            <p className="text-xs font-medium text-expense">{entryError}</p>
          )}
          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            {editingEntry ? "Update Udhaar Entry" : "Save Udhaar Entry"}
          </button>
        </form>
      </BottomSheet>

      <PersonPassbookSheet
        contact={selectedContact}
        onClose={() => setSelectedContactId(null)}
        entries={entries}
        payments={payments}
        wallets={wallets}
        onDeleteContact={(c) => {
          void handleDeleteContact(c);
        }}
      />

      <SettlePartialSheet
        open={settlePartialOpen}
        onClose={() => setSettlePartialOpen(false)}
        title="Settle Partial Udhaar Entries"
        subtitle="Match principal to what was already paid, waive the remaining balance, and mark selected entries settled (stopping future interest)."
        originalLabel="Total Due"
        items={partialSettleItems}
        onConfirm={handleSettlePartialDebts}
      />
    </section>
  );
}