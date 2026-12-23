"use client";

import { useMemo, useState } from "react";
import {
  Check,
  CheckCheck,
  Download,
  Filter,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserPlus,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  SettlePartialSheet,
  type SettlePartialItem,
} from "@/components/ui/settle-partial-sheet";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { formatCurrency } from "@/lib/money";
import type { ReceiptLang } from "@/modules/chanda/book-config";
import {
  buildMembershipReminderUrl,
  computeMembershipStats,
  getCellStatus,
  getExpectedPeriodFee,
  getPeriodsForYear,
  type BillingPeriod,
} from "@/modules/chanda/membership-engine";
import { cn, getLocalIsoDate } from "@/lib/utils";
import type {
  BillingCycle,
  ChandaBook,
  ChandaEntry,
  ChandaMember,
  ChandaMembershipPayment,
  NumberingLocale,
  Paise,
  PaymentMode,
} from "@/types/hisaab";

interface MembershipGridProps {
  book: ChandaBook;
  year: number;
  members: readonly ChandaMember[];
  payments: readonly ChandaMembershipPayment[];
  ledgerEntries: readonly ChandaEntry[];
  collectorName: string;
  receiptLang: ReceiptLang;
  locale: NumberingLocale;
  onLogAudit: (action: string, summary: string, actor?: string) => Promise<void>;
}

export function MembershipGrid({
  book,
  year,
  members,
  payments,
  ledgerEntries,
  collectorName,
  receiptLang,
  locale,
  onLogAudit,
}: MembershipGridProps) {
  const [search, setSearch] = useState("");
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [focusPeriodKey, setFocusPeriodKey] = useState<string>("any");
  const [showInactive, setShowInactive] = useState(false);

  // Member Add/Edit Sheet
  const [memberSheetOpen, setMemberSheetOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<ChandaMember | null>(null);
  const [mName, setMName] = useState("");
  const [mPhone, setMPhone] = useState("");
  const [mFee, setMFee] = useState<Paise>(book.defaultFee || 0);
  const [mActive, setMActive] = useState(true);
  const [memberError, setMemberError] = useState<string | null>(null);

  // Payment Cell Edit Sheet
  const [cellTarget, setCellTarget] = useState<{
    member: ChandaMember;
    period: BillingPeriod;
    payment?: ChandaMembershipPayment;
  } | null>(null);
  const [cellPaid, setCellPaid] = useState<Paise>(0);
  const [cellMode, setCellMode] = useState<PaymentMode>("cash");
  const [cellDate, setCellDate] = useState(() => getLocalIsoDate());
  const [settlePartialOpen, setSettlePartialOpen] = useState(false);

  const periods = useMemo(
    () => getPeriodsForYear(year, book.billingCycle),
    [year, book.billingCycle]
  );

  const stats = useMemo(
    () => computeMembershipStats(members, payments, year, book.billingCycle),
    [members, payments, year, book.billingCycle]
  );

  const paymentMap = useMemo(() => {
    const map = new Map<string, ChandaMembershipPayment>();
    for (const p of payments) {
      if (p.year === year && p.deletedAt === null) {
        map.set(`${p.memberId}::${p.periodKey}`, p);
      }
    }
    return map;
  }, [payments, year]);

  const partialSlots = useMemo(() => {
    const list: Array<{
      payment: ChandaMembershipPayment;
      member: ChandaMember;
      period: BillingPeriod;
      slotExpected: Paise;
      waived: Paise;
    }> = [];
    for (const member of members) {
      const expectedFee = getExpectedPeriodFee(
        member.monthlyFee,
        book.billingCycle
      );
      for (const period of periods) {
        const payment = paymentMap.get(`${member.id}::${period.key}`);
        if (!payment || payment.paidAmount <= 0) continue;
        const slotExpected =
          payment.expectedAmount > 0 ? payment.expectedAmount : expectedFee;
        if (payment.paidAmount < slotExpected) {
          list.push({
            payment,
            member,
            period,
            slotExpected,
            waived: slotExpected - payment.paidAmount,
          });
        }
      }
    }
    return list;
  }, [members, periods, paymentMap, book.billingCycle]);

  const partialSettleItems = useMemo<SettlePartialItem[]>(
    () =>
      partialSlots.map((slot) => ({
        id: slot.payment.id,
        title: slot.member.name,
        subtitle: `${slot.period.fullLabel}${slot.member.phone ? ` · ${slot.member.phone}` : ""}`,
        originalAmount: slot.slotExpected,
        paidAmount: slot.payment.paidAmount,
        waivedAmount: slot.waived,
      })),
    [partialSlots, year]
  );

  const handleSettlePartialSlots = async (selectedIds: string[]) => {
    const idSet = new Set(selectedIds);
    const targets = partialSlots.filter((s) => idSet.has(s.payment.id));
    if (targets.length === 0) return;

    const snapshots = targets.map((s) => ({
      id: s.payment.id,
      prevExpected: s.payment.expectedAmount,
      paid: s.payment.paidAmount,
      waived: s.waived,
    }));
    const totalWaived = snapshots.reduce((sum, x) => sum + x.waived, 0);
    const db = getLocalDb();

    // Only adjust each slot's expectedAmount; member.monthlyFee stays untouched for future periods
    await Promise.all(
      snapshots.map((item) =>
        db.chandaMembershipPayments.update(item.id, {
          expectedAmount: item.paid,
          ...touchSyncMeta(),
        })
      )
    );

    await onLogAudit(
      "edit_entry",
      `Settled ${snapshots.length} partial membership ${snapshots.length === 1 ? "slot" : "slots"} as Full Paid (waived ${formatCurrency(totalWaived, { locale })})`,
      collectorName
    );

    showToast({
      message: `Marked ${snapshots.length} membership ${snapshots.length === 1 ? "slot" : "slots"} as Full Paid (waived ${formatCurrency(totalWaived, { locale })})`,
      onUndo: async () => {
        await Promise.all(
          snapshots.map((item) =>
            db.chandaMembershipPayments.update(item.id, {
              expectedAmount: item.prevExpected,
              ...touchSyncMeta(),
            })
          )
        );
        await onLogAudit(
          "edit_entry",
          `Undid partial-to-full membership settlement for ${snapshots.length} ${snapshots.length === 1 ? "slot" : "slots"}`,
          collectorName
        );
      },
    });
  };

  const visibleMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((member) => {
      if (!showInactive && !member.active) return false;
      if (
        q &&
        !member.name.toLowerCase().includes(q) &&
        !member.phone.toLowerCase().includes(q) &&
        !String(member.serialNo).includes(q)
      ) {
        return false;
      }

      if (unpaidOnly) {
        const expected = getExpectedPeriodFee(member.monthlyFee, book.billingCycle);
        if (focusPeriodKey !== "any") {
          const p = paymentMap.get(`${member.id}::${focusPeriodKey}`);
          return getCellStatus(p, expected) !== "paid";
        }
        return periods.some((per) => {
          const p = paymentMap.get(`${member.id}::${per.key}`);
          return getCellStatus(p, expected) !== "paid";
        });
      }
      return true;
    });
  }, [
    members,
    showInactive,
    search,
    unpaidOnly,
    focusPeriodKey,
    book.billingCycle,
    paymentMap,
    periods,
  ]);

  const handleCycleChange = async (cycle: BillingCycle) => {
    if (cycle === book.billingCycle) return;
    await getLocalDb().chandaBooks.update(book.id, {
      billingCycle: cycle,
      ...touchSyncMeta(),
    });
    setFocusPeriodKey("any");
  };

  const openAddMember = () => {
    setEditingMember(null);
    setMName("");
    setMPhone("");
    setMFee(book.defaultFee || 0);
    setMActive(true);
    setMemberSheetOpen(true);
  };

  const openEditMember = (member: ChandaMember) => {
    setEditingMember(member);
    setMName(member.name);
    setMPhone(member.phone);
    setMFee(member.monthlyFee);
    setMActive(member.active);
    setMemberError(null);
    setMemberSheetOpen(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = mName.trim();
    if (!name) {
      setMemberError("Enter a member name.");
      return;
    }
    setMemberError(null);
    const db = getLocalDb();

    if (editingMember) {
      await db.chandaMembers.update(editingMember.id, {
        name,
        phone: mPhone.trim(),
        monthlyFee: mFee,
        active: mActive,
        ...touchSyncMeta(),
      });
      await onLogAudit(
        "edit_entry",
        `Updated member "${name}" (monthly fee ${formatCurrency(mFee, { locale })})`
      );
    } else {
      const maxSerial = members.reduce(
        (acc, item) => Math.max(acc, item.serialNo || 0),
        0
      );
      const next: ChandaMember = {
        ...createSyncMeta(),
        bookId: book.id,
        serialNo: maxSerial + 1,
        name,
        phone: mPhone.trim(),
        monthlyFee: mFee,
        active: mActive,
      };
      await db.chandaMembers.add(next);
      await onLogAudit(
        "add_entry",
        `Added member "${name}" (${formatCurrency(mFee, { locale })}/mo)`
      );
    }
    setMemberSheetOpen(false);
  };

  const handleDeleteMember = async (member: ChandaMember) => {
    const ok = await confirmAction({
      title: `Remove "${member.name}"?`,
      message: "They will be removed from the member directory.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    await softDeleteRecord(getLocalDb().chandaMembers, member.id);
    await onLogAudit("delete_entry", `Removed member "${member.name}"`);
    setMemberSheetOpen(false);
    showToast({
      message: `Removed "${member.name}"`,
      onUndo: () =>
        restoreSoftDeletedRecord(getLocalDb().chandaMembers, member.id),
    });
  };

  /** 1-tap import of unique names from the Chanda Ledger into Member Directory. */
  const handleImportFromLedger = async () => {
    const existingNames = new Set(
      members.map((m) => m.name.trim().toLowerCase())
    );
    const toAdd: ChandaMember[] = [];
    let serial = members.reduce((acc, m) => Math.max(acc, m.serialNo || 0), 0);

    for (const entry of ledgerEntries) {
      const norm = entry.name.trim().toLowerCase();
      if (!norm || existingNames.has(norm)) continue;
      existingNames.add(norm);
      serial += 1;
      toAdd.push({
        ...createSyncMeta(),
        bookId: book.id,
        serialNo: serial,
        name: entry.name.trim(),
        phone: entry.phone ?? "",
        monthlyFee: book.defaultFee || entry.payToAmount || 0,
        active: true,
      });
    }

    if (toAdd.length === 0) {
      showToast({ message: "All ledger names are already in the Membership Directory." });
      return;
    }
    await getLocalDb().chandaMembers.bulkAdd(toAdd);
    await onLogAudit(
      "add_entry",
      `Imported ${toAdd.length} member(s) from ledger into Membership Directory`
    );
    showToast({ message: `Imported ${toAdd.length} member(s) from ledger`, tone: "success" });
  };

  /**
   * 1-tap cell interaction:
   * - Unpaid cell -> immediately marks Paid for expected fee (zero friction).
   * - Paid/Partial cell -> opens detail sheet to edit partial amount, mode, or reset to Unpaid.
   */
  const handleCellTap = async (member: ChandaMember, period: BillingPeriod) => {
    const existing = paymentMap.get(`${member.id}::${period.key}`);
    const expectedFee = getExpectedPeriodFee(member.monthlyFee, book.billingCycle);
    const status = getCellStatus(existing, expectedFee);

    if (status === "unpaid" && expectedFee > 0) {
      const db = getLocalDb();
      const today = getLocalIsoDate();
      if (existing) {
        await db.chandaMembershipPayments.update(existing.id, {
          expectedAmount: expectedFee,
          paidAmount: expectedFee,
          paidDate: today,
          paymentMode: "cash",
          collectorName: collectorName.trim() || "Committee",
          ...touchSyncMeta(),
        });
      } else {
        const record: ChandaMembershipPayment = {
          ...createSyncMeta(),
          bookId: book.id,
          memberId: member.id,
          year,
          periodKey: period.key,
          expectedAmount: expectedFee,
          paidAmount: expectedFee,
          paidDate: today,
          paymentMode: "cash",
          collectorName: collectorName.trim() || "Committee",
        };
        await db.chandaMembershipPayments.add(record);
      }
      await onLogAudit(
        "collect",
        `Membership ${period.fullLabel}: ${member.name} paid ${formatCurrency(expectedFee, { locale })}`
      );
      return;
    }

    setCellTarget({ member, period, payment: existing });
    setCellPaid(existing ? existing.paidAmount : expectedFee);
    setCellMode(existing?.paymentMode ?? "cash");
    setCellDate(existing?.paidDate ?? getLocalIsoDate());
  };

  const handleSaveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cellTarget) return;
    const { member, period, payment } = cellTarget;
    const expectedFee = getExpectedPeriodFee(member.monthlyFee, book.billingCycle);
    const db = getLocalDb();

    if (payment) {
      await db.chandaMembershipPayments.update(payment.id, {
        expectedAmount: expectedFee,
        paidAmount: Math.max(0, cellPaid),
        paidDate: cellPaid > 0 ? cellDate : null,
        paymentMode: cellMode,
        collectorName: collectorName.trim() || "Committee",
        ...touchSyncMeta(),
      });
    } else if (cellPaid > 0) {
      await db.chandaMembershipPayments.add({
        ...createSyncMeta(),
        bookId: book.id,
        memberId: member.id,
        year,
        periodKey: period.key,
        expectedAmount: expectedFee,
        paidAmount: Math.max(0, cellPaid),
        paidDate: cellDate,
        paymentMode: cellMode,
        collectorName: collectorName.trim() || "Committee",
      });
    }

    await onLogAudit(
      cellPaid > 0 ? "collect" : "edit_entry",
      `Membership ${period.fullLabel} (${member.name}): set paid to ${formatCurrency(cellPaid, { locale })}`
    );
    setCellTarget(null);
  };

  const handleSendReminder = (member: ChandaMember) => {
    const expected = getExpectedPeriodFee(member.monthlyFee, book.billingCycle);
    const unpaidLabels: string[] = [];
    let totalDue = 0;

    for (const period of periods) {
      const p = paymentMap.get(`${member.id}::${period.key}`);
      const slotExpected = p && p.expectedAmount > 0 ? p.expectedAmount : expected;
      const paid = p ? p.paidAmount : 0;
      const due = Math.max(0, slotExpected - paid);
      if (due > 0) {
        unpaidLabels.push(period.shortLabel);
        totalDue += due;
      }
    }

    if (totalDue <= 0) {
      showToast({ message: `${member.name} has no unpaid dues for ${year}.` });
      return;
    }
    const url = buildMembershipReminderUrl({
      book,
      member,
      year,
      unpaidLabels,
      totalDue,
      lang: receiptLang,
      locale,
    });
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const importableCount = useMemo(() => {
    const existing = new Set(members.map((m) => m.name.trim().toLowerCase()));
    const unique = new Set<string>();
    for (const e of ledgerEntries) {
      const n = e.name.trim().toLowerCase();
      if (n && !existing.has(n)) unique.add(n);
    }
    return unique.size;
  }, [members, ledgerEntries]);

  return (
    <div className="space-y-4">
      {/* Compliance & Collection KPI Strip */}
      <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Membership Grid · {year}
            </h2>
            <p className="text-xs text-ink-muted">
              Tap any unpaid cell to mark paid instantly; tap a paid cell to edit
              partial payment or reset.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {partialSlots.length > 0 && (
              <button
                type="button"
                onClick={() => setSettlePartialOpen(true)}
                className="min-h-[36px] px-3 rounded-xl bg-income/12 border border-income/30 text-xs font-semibold text-income hover:bg-income/20 flex items-center gap-1.5 cursor-pointer transition-colors"
                title="Convert selected partial membership slots to Full Paid without changing future monthly fees"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Settle Partial ({partialSlots.length})</span>
              </button>
            )}

            {/* Billing Cycle Switcher (includes Fixed one-time amount) */}
            <div className="inline-flex flex-wrap rounded-xl bg-canvas border border-border p-0.5 text-xs font-semibold">
              {(["monthly", "quarterly", "yearly", "fixed"] as const).map((cycle) => (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => void handleCycleChange(cycle)}
                  className={cn(
                    "min-h-[34px] px-2.5 sm:px-3 rounded-lg capitalize transition-colors cursor-pointer",
                    book.billingCycle === cycle
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {cycle}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Compliance Rate</div>
            <div className="font-mono text-base sm:text-lg font-bold text-accent mt-0.5 truncate">
              {stats.compliancePct}%
              <span className="text-xs font-normal text-ink-muted ml-1.5">
                ({stats.paidSlots}/{stats.totalSlots})
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Collected ({year})</div>
            <PrivacyAmount
              paise={stats.totalCollected}
              omitZeroPaise
              className="text-sm sm:text-base font-bold text-income mt-0.5 block truncate"
            />
          </div>
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Pending Dues</div>
            <PrivacyAmount
              paise={stats.totalDue}
              omitZeroPaise
              className="text-sm sm:text-base font-bold text-expense mt-0.5 block truncate"
            />
          </div>
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Active Members</div>
            <div className="font-mono text-base sm:text-lg font-bold text-ink mt-0.5 truncate">
              {stats.activeMemberCount}
            </div>
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search member name, phone, or #..."
            className="w-full min-h-[44px] rounded-xl bg-surface border border-border pl-10 pr-3.5 text-sm text-ink placeholder:text-ink-muted/60 focus:outline-none focus:ring-2 focus:ring-accent/40"
          />
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setUnpaidOnly((v) => !v)}
            className={cn(
              "min-h-[44px] px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer",
              unpaidOnly
                ? "bg-expense text-white border-expense"
                : "bg-surface text-ink border-border hover:border-expense/60"
            )}
          >
            <Filter className="h-3.5 w-3.5" />
            Unpaid Only
          </button>

          {unpaidOnly && periods.length > 1 && (
            <select
              value={focusPeriodKey}
              onChange={(e) => setFocusPeriodKey(e.target.value)}
              aria-label="Filter unpaid period"
              className="min-h-[44px] rounded-xl bg-surface border border-border px-2.5 text-xs font-medium text-ink"
            >
              <option value="any">Any period</option>
              {periods.map((p) => (
                <option key={p.key} value={p.key}>
                  Unpaid in {p.shortLabel}
                </option>
              ))}
            </select>
          )}

          {importableCount > 0 && (
            <button
              type="button"
              onClick={() => void handleImportFromLedger()}
              className="min-h-[44px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-accent hover:bg-canvas flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Import Ledger ({importableCount})
            </button>
          )}

          <button
            type="button"
            onClick={openAddMember}
            className="min-h-[44px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <UserPlus className="h-4 w-4" />
            Add Member
          </button>
        </div>
      </div>

      {/* Member × Period Matrix */}
      {visibleMembers.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-dashed border-border p-10 text-center space-y-2">
          <p className="text-sm font-medium text-ink">
            {members.length === 0
              ? "No members in this book yet"
              : unpaidOnly
                ? "All matching members are fully paid!"
                : "No members match your search"}
          </p>
          <p className="text-xs text-ink-muted">
            Add club or society members manually or import directly from your
            ledger entries.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-surface border border-border overflow-hidden shadow-xs">
          <div data-lenis-prevent="" className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-border bg-canvas/80 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  <th className="sticky left-0 z-10 bg-canvas py-3 pl-3.5 pr-3 min-w-[175px] border-r border-border">
                    Member
                  </th>
                  {periods.map((p) => (
                    <th
                      key={p.key}
                      className="py-3 px-2 text-center min-w-[66px]"
                    >
                      {p.shortLabel}
                    </th>
                  ))}
                  <th className="py-3 px-3 text-right min-w-[110px]">
                    Paid / Due
                  </th>
                  <th className="py-3 pr-3 pl-2 text-right min-w-[88px]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMembers.map((member) => {
                  const expectedFee = getExpectedPeriodFee(
                    member.monthlyFee,
                    book.billingCycle
                  );
                  let rowPaid = 0;
                  let rowDue = 0;

                  for (const period of periods) {
                    const pay = paymentMap.get(`${member.id}::${period.key}`);
                    const exp =
                      pay && pay.expectedAmount > 0
                        ? pay.expectedAmount
                        : expectedFee;
                    const paid = pay ? pay.paidAmount : 0;
                    rowPaid += paid;
                    rowDue += Math.max(0, exp - paid);
                  }

                  return (
                    <tr
                      key={member.id}
                      className={cn(
                        "border-b border-border/70 hover:bg-canvas/40",
                        !member.active && "opacity-55"
                      )}
                    >
                      {/* Sticky Member Name */}
                      <td className="sticky left-0 z-10 bg-surface py-2.5 pl-3.5 pr-3 border-r border-border">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-ink-muted">
                            #{member.serialNo}
                          </span>
                          <span className="font-semibold text-xs text-ink truncate max-w-[130px]">
                            {member.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-ink-muted mt-0.5">
                          <PrivacyAmount
                            paise={expectedFee}
                            omitZeroPaise
                            className="text-[11px]"
                          />
                          /
                          {book.billingCycle === "fixed"
                            ? "fixed"
                            : book.billingCycle === "monthly"
                              ? "mo"
                              : book.billingCycle === "quarterly"
                                ? "qtr"
                                : "yr"}
                        </div>
                      </td>

                      {/* Period Cells */}
                      {periods.map((period) => {
                        const payment = paymentMap.get(
                          `${member.id}::${period.key}`
                        );
                        const status = getCellStatus(payment, expectedFee);
                        return (
                          <td key={period.key} className="py-2 px-1.5 text-center">
                            <button
                              type="button"
                              onClick={() => void handleCellTap(member, period)}
                              title={`${member.name} · ${period.fullLabel} (${status})`}
                              className={cn(
                                "min-h-[40px] min-w-[48px] w-full rounded-xl text-[11px] font-semibold flex items-center justify-center transition-colors cursor-pointer border",
                                status === "paid"
                                  ? "bg-income/15 border-income/30 text-income hover:bg-income/25"
                                  : status === "partial"
                                    ? "bg-warning/15 border-warning/35 text-warning hover:bg-warning/25"
                                    : "bg-canvas border-border text-ink-muted hover:border-accent hover:text-accent"
                              )}
                            >
                              {status === "paid" ? (
                                <Check className="h-4 w-4" />
                              ) : status === "partial" && payment ? (
                                <span className="font-mono text-[10px]">
                                  ₹{Math.round(payment.paidAmount / 100)}
                                </span>
                              ) : (
                                "—"
                              )}
                            </button>
                          </td>
                        );
                      })}

                      {/* Row Totals */}
                      <td className="py-2.5 px-3 text-right">
                        <div className="text-xs font-semibold text-income">
                          <PrivacyAmount paise={rowPaid} omitZeroPaise />
                        </div>
                        {rowDue > 0 && (
                          <div className="text-[11px] text-expense">
                            Due <PrivacyAmount paise={rowDue} omitZeroPaise />
                          </div>
                        )}
                      </td>

                      {/* Member Actions */}
                      <td className="py-2.5 pr-3 pl-2">
                        <div className="flex items-center justify-end gap-1">
                          {rowDue > 0 && (
                            <button
                              type="button"
                              onClick={() => handleSendReminder(member)}
                              title="Send WhatsApp dues reminder"
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-income hover:bg-income/12 cursor-pointer"
                            >
                              <MessageCircle className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditMember(member)}
                            title="Edit member"
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {members.some((m) => !m.active) && (
        <button
          type="button"
          onClick={() => setShowInactive((v) => !v)}
          className="text-xs font-medium text-ink-muted hover:text-ink cursor-pointer"
        >
          {showInactive ? "Hide inactive members" : "Show inactive members"}
        </button>
      )}

      {/* Add / Edit Member Sheet */}
      <BottomSheet
        open={memberSheetOpen}
        onClose={() => setMemberSheetOpen(false)}
        title={editingMember ? "Edit Member" : "Add Club / Society Member"}
      >
        <form onSubmit={(e) => void handleSaveMember(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Member Name *
            </span>
            <input
              type="text"
              required
              value={mName}
              onChange={(e) => {
                setMName(e.target.value);
                if (memberError) setMemberError(null);
              }}
              placeholder="e.g. Anirban Ghosh"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                WhatsApp Phone
              </span>
              <input
                type="tel"
                inputMode="tel"
                value={mPhone}
                onChange={(e) => setMPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 font-mono text-sm text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                {book.billingCycle === "fixed"
                  ? "Fixed Amount (₹)"
                  : book.billingCycle === "yearly"
                    ? "Annual Fee (base / mo ₹)"
                    : "Base Monthly Fee (₹)"}
              </span>
              <MoneyInput valuePaise={mFee} onChangePaise={setMFee} />
            </label>
          </div>

          <label className="flex items-center gap-2.5 pt-1 cursor-pointer">
            <input
              type="checkbox"
              checked={mActive}
              onChange={(e) => setMActive(e.target.checked)}
              className="h-4 w-4 accent-accent rounded"
            />
            <span className="text-xs text-ink">
              Active member (included in compliance rate)
            </span>
          </label>

          {memberError && (
            <p className="text-xs font-medium text-expense">{memberError}</p>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            {editingMember ? (
              <button
                type="button"
                onClick={() => void handleDeleteMember(editingMember)}
                className="min-h-[44px] px-3.5 rounded-xl bg-expense/12 text-expense text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
                Delete
              </button>
            ) : (
              <div />
            )}
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              {editingMember ? "Save Member" : "Add Member"}
            </button>
          </div>
        </form>
      </BottomSheet>

      {/* Payment Cell Detail Sheet */}
      <BottomSheet
        open={cellTarget !== null}
        onClose={() => setCellTarget(null)}
        title={
          cellTarget
            ? `${cellTarget.member.name} · ${cellTarget.period.fullLabel}`
            : "Update Payment"
        }
        description={
          cellTarget
            ? `Expected fee: ${formatCurrency(
                getExpectedPeriodFee(
                  cellTarget.member.monthlyFee,
                  book.billingCycle
                ),
                { locale }
              )}`
            : undefined
        }
      >
        <form onSubmit={(e) => void handleSaveCell(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Paid Amount (set ₹0 to mark Unpaid)
            </span>
            <MoneyInput valuePaise={cellPaid} onChangePaise={setCellPaid} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Date</span>
              <input
                type="date"
                value={cellDate}
                onChange={(e) => setCellDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Mode</span>
              <select
                value={cellMode}
                onChange={(e) => setCellMode(e.target.value as PaymentMode)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank</option>
                <option value="card">Card</option>
              </select>
            </label>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCellPaid(0)}
              className="min-h-[44px] px-3.5 rounded-xl bg-expense/12 text-expense text-xs font-semibold cursor-pointer"
            >
              Mark Unpaid
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
            >
              Save Slot
            </button>
          </div>
        </form>
      </BottomSheet>

      <SettlePartialSheet
        open={settlePartialOpen}
        onClose={() => setSettlePartialOpen(false)}
        title="Settle Partial Membership Slots"
        subtitle="Match each selected slot's expected fee to what was actually paid. Future billing periods keep the regular fee."
        originalLabel="Slot Fee"
        items={partialSettleItems}
        onConfirm={handleSettlePartialSlots}
      />
    </div>
  );
}