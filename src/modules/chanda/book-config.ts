import { amountToIndianWords, formatCurrency, sumPaise } from "@/lib/money";
import type {
  BookType,
  ChandaBook,
  ChandaEntry,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

export interface BookTypeMeta {
  type: BookType;
  label: string;
  shortLabel: string;
  description: string;
  entryLabel: string;
  targetLabel: string;
  paidLabel: string;
  dueLabel: string;
  refLabel: string;
  receiptPrefix: string;
  namePlaceholder: string;
  defaultShowSerialNo: boolean;
  defaultShowDate: boolean;
}

export const BOOK_TYPE_CONFIG: Record<BookType, BookTypeMeta> = {
  chanda: {
    type: "chanda",
    label: "Chanda Collection",
    shortLabel: "Chanda",
    description: "Puja, club, festival & community donation drives",
    entryLabel: "Donor / Member",
    targetLabel: "Pledge",
    paidLabel: "Paid",
    dueLabel: "Due",
    refLabel: "Receipt #",
    receiptPrefix: "CH",
    namePlaceholder: "e.g. Subrata Banerjee",
    defaultShowSerialNo: true,
    defaultShowDate: true,
  },
  shopping: {
    type: "shopping",
    label: "Shopping List",
    shortLabel: "Shopping",
    description: "Festival, wedding, or bulk purchase checklist & spend",
    entryLabel: "Item / Vendor",
    targetLabel: "Est. Budget",
    paidLabel: "Spent",
    dueLabel: "Remaining",
    refLabel: "Bill #",
    receiptPrefix: "SH",
    namePlaceholder: "e.g. Pandal Lights & Sound",
    defaultShowSerialNo: true,
    defaultShowDate: false,
  },
  event_budget: {
    type: "event_budget",
    label: "Event Budget",
    shortLabel: "Event",
    description: "Track allocated heads vs actual payouts for events",
    entryLabel: "Expense Head",
    targetLabel: "Allocated",
    paidLabel: "Paid",
    dueLabel: "Pending",
    refLabel: "Voucher #",
    receiptPrefix: "EV",
    namePlaceholder: "e.g. Catering Advance",
    defaultShowSerialNo: true,
    defaultShowDate: true,
  },
  society_maintenance: {
    type: "society_maintenance",
    label: "Society Maintenance",
    shortLabel: "Society",
    description: "Apartment / housing society flat-wise collections",
    entryLabel: "Flat / Resident",
    targetLabel: "Assessment",
    paidLabel: "Collected",
    dueLabel: "Balance",
    refLabel: "Receipt #",
    receiptPrefix: "SM",
    namePlaceholder: "e.g. Flat 3B · R. Chatterjee",
    defaultShowSerialNo: false,
    defaultShowDate: true,
  },
  custom: {
    type: "custom",
    label: "Custom Book",
    shortLabel: "Custom",
    description: "Flexible ledger for any group or project tracking",
    entryLabel: "Entry Name",
    targetLabel: "Target",
    paidLabel: "Paid",
    dueLabel: "Due",
    refLabel: "Ref #",
    receiptPrefix: "BK",
    namePlaceholder: "e.g. Entry title",
    defaultShowSerialNo: true,
    defaultShowDate: true,
  },
};

export const BOOK_TYPES_LIST: BookTypeMeta[] = Object.values(BOOK_TYPE_CONFIG);

export interface ResolvedBookColumns {
  showSerialNo: boolean;
  showDate: boolean;
}

/**
 * Resolves effective Auto-Serial (#) and Auto-Date column visibility for a book,
 * falling back cleanly to book-type-aware defaults for older records.
 */
export function resolveBookColumns(
  book: Pick<ChandaBook, "bookType" | "showSerialNo" | "showDate">
): ResolvedBookColumns {
  const defaults = BOOK_TYPE_CONFIG[book.bookType];
  return {
    showSerialNo: book.showSerialNo ?? defaults.defaultShowSerialNo,
    showDate: book.showDate ?? defaults.defaultShowDate,
  };
}

/** Checks whether serial numbers have gaps, duplicates, or non-sequential order. */
export function hasSerialGaps(entries: readonly ChandaEntry[]): boolean {
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].serialNo !== i + 1) return true;
  }
  return false;
}

export type EntryPaymentStatus = "paid" | "partial" | "unpaid" | "overpaid";

export function getEntryStatus(entry: ChandaEntry): EntryPaymentStatus {
  if (entry.paidAmount <= 0) return "unpaid";
  if (entry.payToAmount > 0 && entry.paidAmount > entry.payToAmount) {
    return "overpaid";
  }
  if (entry.paidAmount >= entry.payToAmount) return "paid";
  return "partial";
}

export function getEntryDue(entry: ChandaEntry): Paise {
  return Math.max(0, entry.payToAmount - entry.paidAmount);
}

export function getEntryExtra(entry: ChandaEntry): Paise {
  return Math.max(0, entry.paidAmount - entry.payToAmount);
}

export interface BookSummaryStats {
  totalEntries: number;
  paidCount: number;
  partialCount: number;
  unpaidCount: number;
  totalTarget: Paise;
  totalCollected: Paise;
  totalDue: Paise;
  totalExtra: Paise;
  /** Realized Average = Total Collected / Paid Donors (paidAmount > 0) */
  realizedAverage: Paise;
  /** Expected Average = Total Target / Total Listed Entries */
  expectedAverage: Paise;
  /** Exact progress percentage (can exceed 100% if over-collected) */
  progressPct: number;
  /** Clamped 0..100 for progress bar width */
  barPct: number;
}

export function computeBookSummary(
  entries: readonly ChandaEntry[]
): BookSummaryStats {
  const totalEntries = entries.length;
  let paidCount = 0;
  let partialCount = 0;
  let unpaidCount = 0;

  for (const e of entries) {
    if (e.paidAmount > 0) {
      paidCount += 1;
      if (e.paidAmount < e.payToAmount) partialCount += 1;
    } else {
      unpaidCount += 1;
    }
  }

  const totalTarget = sumPaise(entries.map((e) => e.payToAmount));
  const totalCollected = sumPaise(entries.map((e) => e.paidAmount));
  const totalDue = sumPaise(entries.map((e) => getEntryDue(e)));
  const totalExtra = sumPaise(entries.map((e) => getEntryExtra(e)));

  const realizedAverage =
    paidCount > 0 ? Math.round(totalCollected / paidCount) : 0;
  const expectedAverage =
    totalEntries > 0 ? Math.round(totalTarget / totalEntries) : 0;

  const progressPct =
    totalTarget > 0
      ? Math.round((totalCollected / totalTarget) * 100)
      : totalCollected > 0
        ? 100
        : 0;

  return {
    totalEntries,
    paidCount,
    partialCount,
    unpaidCount,
    totalTarget,
    totalCollected,
    totalDue,
    totalExtra,
    realizedAverage,
    expectedAverage,
    progressPct,
    barPct: Math.max(0, Math.min(100, progressPct)),
  };
}

/** Generates next sequential receipt number like `CH-2026-001`. */
export function generateNextReceiptNo(
  book: ChandaBook,
  existingEntries: readonly ChandaEntry[]
): string {
  const prefix = BOOK_TYPE_CONFIG[book.bookType].receiptPrefix;
  const base = `${prefix}-${book.year}-`;
  let maxNum = 0;

  for (const e of existingEntries) {
    if (!e.receiptNo) continue;
    const match = /(\d+)$/.exec(e.receiptNo.trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }

  return `${base}${String(maxNum + 1).padStart(3, "0")}`;
}

export type ReceiptLang = "en" | "hi" | "bn";

function sanitizeWhatsAppPhone(raw?: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/** Builds a 1-tap WhatsApp Digital Receipt URL in English, Hindi, or Bengali. */
export function buildChandaWhatsAppUrl(params: {
  book: ChandaBook;
  entry: ChandaEntry;
  lang: ReceiptLang;
  locale: NumberingLocale;
}): string {
  const { book, entry, lang, locale } = params;
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const { showDate } = resolveBookColumns(book);
  const paidStr = formatCurrency(entry.paidAmount, { locale });
  const targetStr = formatCurrency(entry.payToAmount, { locale });
  const duePaise = getEntryDue(entry);
  const dueStr = formatCurrency(duePaise, { locale });
  const words = amountToIndianWords(entry.paidAmount);
  const receipt = entry.receiptNo || `#${entry.serialNo}`;
  const collector = entry.collectorName || "Committee";

  let lines: string[] = [];

  if (lang === "bn") {
    lines = [
      `🧾 *ডিজিটাল রসিদ — ${book.title} (${book.year})*`,
      `রসিদ নং: ${receipt}`,
      ...(showDate && entry.date ? [`তারিখ: ${entry.date}`] : []),
      `নাম: *${entry.name}*`,
      `প্রদত্ত (${meta.paidLabel}): *${paidStr}*`,
      `(${words})`,
      duePaise > 0
        ? `বাকি (${meta.dueLabel}): ${dueStr} (মোট ${targetStr})`
        : `অবস্থা: সম্পূর্ণ পরিশোধিত ✅`,
      `মাধ্যম: ${entry.paymentMode.toUpperCase()}`,
      `সংগ্রহকারী: ${collector}`,
      `ধন্যবাদ! 🙏`,
    ];
  } else if (lang === "hi") {
    lines = [
      `🧾 *डिजिटल रसीद — ${book.title} (${book.year})*`,
      `रसीद क्र.: ${receipt}`,
      ...(showDate && entry.date ? [`तारीख: ${entry.date}`] : []),
      `नाम: *${entry.name}*`,
      `प्राप्त राशि: *${paidStr}*`,
      `(${words})`,
      duePaise > 0
        ? `शेष राशि: ${dueStr} (कुल ${targetStr})`
        : `स्थिति: पूर्ण भुगतान ✅`,
      `माध्यम: ${entry.paymentMode.toUpperCase()}`,
      `संग्रहकर्ता: ${collector}`,
      `धन्यवाद! 🙏`,
    ];
  } else {
    lines = [
      `🧾 *Digital Receipt — ${book.title} (${book.year})*`,
      `${meta.refLabel}: ${receipt}`,
      ...(showDate && entry.date ? [`Date: ${entry.date}`] : []),
      `${meta.entryLabel}: *${entry.name}*`,
      `${meta.paidLabel}: *${paidStr}*`,
      `(${words})`,
      duePaise > 0
        ? `${meta.dueLabel}: ${dueStr} (${meta.targetLabel}: ${targetStr})`
        : `Status: Fully Paid ✅`,
      `Mode: ${entry.paymentMode.toUpperCase()}`,
      `Collector: ${collector}`,
      `Thank you! 🙏`,
    ];
  }

  const phone = sanitizeWhatsAppPhone(entry.phone);
  const encoded = encodeURIComponent(lines.join("\n"));
  return phone
    ? `https://wa.me/${phone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}
