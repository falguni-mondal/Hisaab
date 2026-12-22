import { formatCurrency, sumPaise } from "@/lib/money";
import type { ReceiptLang } from "@/modules/chanda/book-config";
import type {
  BillingCycle,
  ChandaBook,
  ChandaEntry,
  ChandaExpense,
  ChandaMember,
  ChandaMembershipPayment,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

export interface BillingPeriod {
  key: string; // "2026-01" | "2026-Q1" | "2026"
  shortLabel: string; // "Jan" | "Q1" | "2026"
  fullLabel: string; // "Jan 2026" | "Q1 2026" | "Year 2026"
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function getPeriodsForYear(
  year: number,
  cycle: BillingCycle
): BillingPeriod[] {
  if (cycle === "fixed") {
    return [{ key: `${year}-FIXED`, shortLabel: "Fixed", fullLabel: `Fixed ${year}` }];
  }
  if (cycle === "yearly") {
    return [{ key: String(year), shortLabel: String(year), fullLabel: `Year ${year}` }];
  }
  if (cycle === "quarterly") {
    return [1, 2, 3, 4].map((q) => ({
      key: `${year}-Q${q}`,
      shortLabel: `Q${q}`,
      fullLabel: `Q${q} ${year}`,
    }));
  }
  return MONTH_NAMES.map((m, idx) => ({
    key: `${year}-${String(idx + 1).padStart(2, "0")}`,
    shortLabel: m,
    fullLabel: `${m} ${year}`,
  }));
}

/** Converts a member's base fee into the expected amount for one billing slot. */
export function getExpectedPeriodFee(
  baseFee: Paise,
  cycle: BillingCycle
): Paise {
  const safe = Math.max(0, Math.trunc(baseFee));
  if (cycle === "fixed") return safe;
  if (cycle === "quarterly") return safe * 3;
  if (cycle === "yearly") return safe * 12;
  return safe;
}

export type CellStatus = "paid" | "partial" | "unpaid";

export function getCellStatus(
  payment: ChandaMembershipPayment | undefined,
  expectedFee: Paise
): CellStatus {
  if (!payment || payment.paidAmount <= 0) return "unpaid";
  const target = payment.expectedAmount > 0 ? payment.expectedAmount : expectedFee;
  if (target <= 0 || payment.paidAmount >= target) return "paid";
  return "partial";
}

export interface MembershipGridStats {
  activeMemberCount: number;
  totalSlots: number;
  paidSlots: number;
  partialSlots: number;
  unpaidSlots: number;
  compliancePct: number;
  totalExpected: Paise;
  totalCollected: Paise;
  totalDue: Paise;
}

export function computeMembershipStats(
  members: readonly ChandaMember[],
  payments: readonly ChandaMembershipPayment[],
  year: number,
  cycle: BillingCycle
): MembershipGridStats {
  const activeMembers = members.filter((m) => m.active);
  const periods = getPeriodsForYear(year, cycle);
  const payMap = new Map<string, ChandaMembershipPayment>();

  for (const p of payments) {
    if (p.year === year && p.deletedAt === null) {
      payMap.set(`${p.memberId}::${p.periodKey}`, p);
    }
  }

  let paidSlots = 0;
  let partialSlots = 0;
  let unpaidSlots = 0;
  let totalExpected = 0;
  let totalCollected = 0;
  let totalDue = 0;

  for (const member of activeMembers) {
    const expectedFee = getExpectedPeriodFee(member.monthlyFee, cycle);
    for (const period of periods) {
      const payment = payMap.get(`${member.id}::${period.key}`);
      const slotExpected =
        payment && payment.expectedAmount > 0
          ? payment.expectedAmount
          : expectedFee;
      const paid = payment ? Math.max(0, payment.paidAmount) : 0;

      totalExpected += slotExpected;
      totalCollected += paid;
      totalDue += Math.max(0, slotExpected - paid);

      const status = getCellStatus(payment, expectedFee);
      if (status === "paid") paidSlots += 1;
      else if (status === "partial") partialSlots += 1;
      else unpaidSlots += 1;
    }
  }

  const totalSlots = activeMembers.length * periods.length;
  const compliancePct =
    totalSlots > 0 ? Math.round((paidSlots / totalSlots) * 100) : 0;

  return {
    activeMemberCount: activeMembers.length,
    totalSlots,
    paidSlots,
    partialSlots,
    unpaidSlots,
    compliancePct,
    totalExpected,
    totalCollected,
    totalDue,
  };
}

export interface YearlyPersonRow {
  key: string;
  serialNo: number;
  name: string;
  phone: string;
  chandaTarget: Paise;
  chandaPaid: Paise;
  membershipPaid: Paise;
  totalPaid: Paise;
  totalDue: Paise;
}

export interface YearlyDonationRow {
  id: string;
  serialNo: number;
  name: string;
  phone: string;
  target: Paise;
  paid: Paise;
  due: Paise;
  receiptNo: string;
  date: string;
}

export interface YearlyMembershipRow {
  memberId: string;
  serialNo: number;
  name: string;
  phone: string;
  expected: Paise;
  paid: Paise;
  due: Paise;
  slotsPaid: number;
  totalSlots: number;
}

export interface YearlyArchiveSummary {
  bookId: string;
  bookTitle: string;
  bookType: ChandaBook["bookType"];
  year: number;
  chandaTarget: Paise;
  chandaCollected: Paise;
  membershipExpected: Paise;
  membershipCollected: Paise;
  combinedTotal: Paise;
  yoyGrowthPct: number | null;
  linkedExpenses: Paise;
  expenses: ChandaExpense[];
  expenseCount: number;
  netSurplus: Paise;
  donorCount: number;
  memberPaidCount: number;
  donationRows: YearlyDonationRow[];
  membershipRows: YearlyMembershipRow[];
  rows: YearlyPersonRow[];
}

export function computeYearlyArchives(params: {
  book: ChandaBook;
  allEntries: readonly ChandaEntry[];
  members: readonly ChandaMember[];
  allPayments: readonly ChandaMembershipPayment[];
  allExpenses?: readonly ChandaExpense[];
  expensesByYear: Record<number, Paise>;
}): YearlyArchiveSummary[] {
  const {
    book,
    allEntries,
    members,
    allPayments,
    allExpenses = [],
    expensesByYear,
  } = params;

  const yearSet = new Set<number>([book.year]);
  for (const e of allEntries) yearSet.add(e.year);
  for (const p of allPayments) yearSet.add(p.year);
  for (const ex of allExpenses) yearSet.add(ex.year);

  const memberById = new Map(members.map((m) => [m.id, m]));
  const ascYears = Array.from(yearSet).sort((a, b) => a - b);
  const periodsPerYear = getPeriodsForYear(book.year, book.billingCycle).length;

  const summariesAsc: YearlyArchiveSummary[] = [];

  for (let i = 0; i < ascYears.length; i++) {
    const year = ascYears[i];
    const yearEntries = allEntries
      .filter((e) => e.year === year)
      .sort((a, b) => a.serialNo - b.serialNo || a.createdAt - b.createdAt);
    const yearPayments = allPayments.filter((p) => p.year === year);
    const yearExpenses = allExpenses
      .filter((ex) => ex.year === year)
      .sort((a, b) => a.serialNo - b.serialNo || a.date.localeCompare(b.date));

    const chandaTarget = sumPaise(yearEntries.map((e) => e.payToAmount));
    const chandaCollected = sumPaise(yearEntries.map((e) => e.paidAmount));
    const membershipCollected = sumPaise(yearPayments.map((p) => p.paidAmount));
    const combinedTotal = chandaCollected + membershipCollected;

    const prev = summariesAsc.find((s) => s.year === year - 1);
    const yoyGrowthPct =
      prev && prev.combinedTotal > 0
        ? Math.round(((combinedTotal - prev.combinedTotal) / prev.combinedTotal) * 1000) / 10
        : null;

    const itemizedExpenseTotal = sumPaise(yearExpenses.map((ex) => ex.amount));
    const linkedExpenses =
      yearExpenses.length > 0
        ? itemizedExpenseTotal
        : (expensesByYear[year] ?? (year === book.year ? book.linkedEventExpenses : 0));
    const netSurplus = combinedTotal - linkedExpenses;

    // 1. Separate Donation / Ledger Rows (NEVER merged with membership)
    const donationRows: YearlyDonationRow[] = yearEntries.map((e, idx) => ({
      id: e.id,
      serialNo: e.serialNo || idx + 1,
      name: e.name,
      phone: e.phone ?? "",
      target: e.payToAmount,
      paid: e.paidAmount,
      due: Math.max(0, e.payToAmount - e.paidAmount),
      receiptNo: e.receiptNo,
      date: e.date,
    }));

    // 2. Separate Membership Rows (one row per member for that year)
    const paymentsByMember = new Map<string, ChandaMembershipPayment[]>();
    for (const p of yearPayments) {
      const list = paymentsByMember.get(p.memberId) ?? [];
      list.push(p);
      paymentsByMember.set(p.memberId, list);
    }

    const membershipRows: YearlyMembershipRow[] = [];
    let membershipExpected = 0;
    const paidMemberIds = new Set<string>();

    for (const member of members) {
      const mPayments = paymentsByMember.get(member.id) ?? [];
      if (!member.active && mPayments.length === 0) continue;

      const basePeriodFee = getExpectedPeriodFee(member.monthlyFee, book.billingCycle);
      const paid = sumPaise(mPayments.map((p) => p.paidAmount));
      if (paid > 0) paidMemberIds.add(member.id);

      const slotsPaid = mPayments.filter((p) => {
        const target = p.expectedAmount > 0 ? p.expectedAmount : basePeriodFee;
        return p.paidAmount > 0 && (target <= 0 || p.paidAmount >= target);
      }).length;

      // Sum expected across periods using per-slot overrides where present
      let expectedForMember = 0;
      const paidKeys = new Set(mPayments.map((p) => p.periodKey));
      for (const p of mPayments) {
        expectedForMember += p.expectedAmount > 0 ? p.expectedAmount : basePeriodFee;
      }
      const missingSlots = Math.max(0, periodsPerYear - paidKeys.size);
      expectedForMember += missingSlots * basePeriodFee;

      membershipExpected += expectedForMember;

      membershipRows.push({
        memberId: member.id,
        serialNo: member.serialNo || membershipRows.length + 1,
        name: member.name,
        phone: member.phone,
        expected: expectedForMember,
        paid,
        due: Math.max(0, expectedForMember - paid),
        slotsPaid,
        totalSlots: periodsPerYear,
      });
    }

    // Legacy combined rows kept only for backward compatibility
    const rowMap = new Map<string, YearlyPersonRow>();
    for (const e of yearEntries) {
      const norm = e.name.trim().toLowerCase();
      const existing = rowMap.get(norm);
      const due = Math.max(0, e.payToAmount - e.paidAmount);
      if (existing) {
        existing.chandaTarget += e.payToAmount;
        existing.chandaPaid += e.paidAmount;
        existing.totalPaid += e.paidAmount;
        existing.totalDue += due;
      } else {
        rowMap.set(norm, {
          key: norm,
          serialNo: e.serialNo || rowMap.size + 1,
          name: e.name,
          phone: e.phone ?? "",
          chandaTarget: e.payToAmount,
          chandaPaid: e.paidAmount,
          membershipPaid: 0,
          totalPaid: e.paidAmount,
          totalDue: due,
        });
      }
    }
    for (const p of yearPayments) {
      const member = memberById.get(p.memberId);
      if (!member) continue;
      const norm = member.name.trim().toLowerCase();
      const due = Math.max(0, p.expectedAmount - p.paidAmount);
      const existing = rowMap.get(norm);
      if (existing) {
        existing.membershipPaid += p.paidAmount;
        existing.totalPaid += p.paidAmount;
        existing.totalDue += due;
      } else {
        rowMap.set(norm, {
          key: norm,
          serialNo: member.serialNo || rowMap.size + 1,
          name: member.name,
          phone: member.phone,
          chandaTarget: 0,
          chandaPaid: 0,
          membershipPaid: p.paidAmount,
          totalPaid: p.paidAmount,
          totalDue: due,
        });
      }
    }

    summariesAsc.push({
      bookId: book.id,
      bookTitle: book.title,
      bookType: book.bookType,
      year,
      chandaTarget,
      chandaCollected,
      membershipExpected,
      membershipCollected,
      combinedTotal,
      yoyGrowthPct,
      linkedExpenses,
      expenses: yearExpenses,
      expenseCount: yearExpenses.length,
      netSurplus,
      donorCount: yearEntries.filter((e) => e.paidAmount > 0).length,
      memberPaidCount: paidMemberIds.size,
      donationRows,
      membershipRows: membershipRows.sort((a, b) => a.serialNo - b.serialNo),
      rows: Array.from(rowMap.values()).sort((a, b) => a.serialNo - b.serialNo),
    });
  }

  return summariesAsc.reverse();
}

function sanitizePhone(raw?: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits;
}

export function buildMembershipReminderUrl(params: {
  book: ChandaBook;
  member: ChandaMember;
  year: number;
  unpaidLabels: string[];
  totalDue: Paise;
  lang: ReceiptLang;
  locale: NumberingLocale;
}): string {
  const { book, member, year, unpaidLabels, totalDue, lang, locale } = params;
  const dueStr = formatCurrency(totalDue, { locale });
  const list = unpaidLabels.join(", ");

  let message = "";
  if (lang === "bn") {
    message = [
      `নমস্কার *${member.name}*,`,
      `${book.title} (${year}) সদস্যপদ ফি সংক্রান্ত স্মারক:`,
      `বাকি সময়কাল: ${list}`,
      `মোট বাকি: *${dueStr}*`,
      `অনুগ্রহ করে সুবিধামতো পরিশোধ করুন। ধন্যবাদ! 🙏`,
    ].join("\n");
  } else if (lang === "hi") {
    message = [
      `नमस्ते *${member.name}*,`,
      `${book.title} (${year}) सदस्यता शुल्क अनुस्मारक:`,
      `बकाया अवधि: ${list}`,
      `कुल बकाया: *${dueStr}*`,
      `कृपया सुविधा अनुसार भुगतान करें। धन्यवाद! 🙏`,
    ].join("\n");
  } else {
    message = [
      `Hello *${member.name}*,`,
      `Friendly reminder for *${book.title} (${year})* membership dues:`,
      `Pending: ${list}`,
      `Total Due: *${dueStr}*`,
      `Thank you! 🙏`,
    ].join("\n");
  }

  const phone = sanitizePhone(member.phone);
  const encoded = encodeURIComponent(message);
  return phone
    ? `https://wa.me/${phone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}