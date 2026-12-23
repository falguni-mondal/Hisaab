import { amountToIndianWords, formatCurrency, sumPaise } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";
import type {
  BookType,
  ChandaBook,
  ChandaEntry,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

export interface BookFieldSchema {
  showPhone: boolean;
  showReceipt: boolean;
  showCollector: boolean;
  showCategory: boolean;
  showQuantity: boolean;
  showUnitPrice: boolean;
  showVendor: boolean;
  showPurchasedToggle: boolean;
  vendorLabel: string;
  collectorLabel: string;
  phoneLabel: string;
  notePlaceholder: string;
  categories: readonly string[];
}

export const CHANDA_EXPENSE_CATEGORIES = [
  "Idol & Puja",
  "Pandal & Decor",
  "Prasad & Bhog",
  "Sound & Light",
  "Catering",
  "Transport",
  "Printing",
  "Misc",
] as const;

export const SOCIETY_EXPENSE_CATEGORIES = [
  "Security",
  "Cleaning",
  "Electricity",
  "Water & Pump",
  "Lift & Repair",
  "Staff Salary",
  "Maintenance",
  "Misc",
] as const;

export const SHOPPING_CATEGORIES = [
  "Groceries",
  "Decor",
  "Puja Items",
  "Clothes",
  "Electronics",
  "Gifts",
  "Misc",
] as const;

export const EVENT_BUDGET_CATEGORIES = [
  "Venue",
  "Catering",
  "Decor",
  "Sound & Light",
  "Media",
  "Logistics",
  "Permits",
  "Misc",
] as const;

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
  hasMembershipTab: boolean;
  hasExpensesTab: boolean;
  hasRapidCollect: boolean;
  expenseCategories: readonly string[];
  fields: BookFieldSchema;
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
    hasMembershipTab: true,
    hasExpensesTab: true,
    hasRapidCollect: true,
    expenseCategories: CHANDA_EXPENSE_CATEGORIES,
    fields: {
      showPhone: true,
      showReceipt: true,
      showCollector: true,
      showCategory: false,
      showQuantity: false,
      showUnitPrice: false,
      showVendor: false,
      showPurchasedToggle: false,
      vendorLabel: "Vendor",
      collectorLabel: "Collector Name",
      phoneLabel: "Phone (WhatsApp)",
      notePlaceholder: "e.g. Block A, morning slot",
      categories: [],
    },
  },
  shopping: {
    type: "shopping",
    label: "Shopping List",
    shortLabel: "Shopping",
    description: "Festival, wedding, or bulk purchase checklist & spend",
    entryLabel: "Item Name",
    targetLabel: "Est. Budget",
    paidLabel: "Spent",
    dueLabel: "Remaining",
    refLabel: "Bill #",
    receiptPrefix: "SH",
    namePlaceholder: "e.g. Gobindobhog Rice, Marigold garlands",
    defaultShowSerialNo: true,
    defaultShowDate: false,
    hasMembershipTab: false,
    hasExpensesTab: false,
    hasRapidCollect: false,
    expenseCategories: SHOPPING_CATEGORIES,
    fields: {
      showPhone: false,
      showReceipt: true,
      showCollector: false,
      showCategory: true,
      showQuantity: true,
      showUnitPrice: true,
      showVendor: true,
      showPurchasedToggle: true,
      vendorLabel: "Shop / Vendor",
      collectorLabel: "Buyer",
      phoneLabel: "Shop Phone",
      notePlaceholder: "e.g. Brand preference or quality note",
      categories: SHOPPING_CATEGORIES,
    },
  },
  event_budget: {
    type: "event_budget",
    label: "Event Budget",
    shortLabel: "Event",
    description: "Track allocated heads vs actual vendor payouts",
    entryLabel: "Expense Head",
    targetLabel: "Allocated",
    paidLabel: "Paid",
    dueLabel: "Pending",
    refLabel: "Voucher #",
    receiptPrefix: "EV",
    namePlaceholder: "e.g. Catering Advance",
    defaultShowSerialNo: true,
    defaultShowDate: true,
    hasMembershipTab: false,
    hasExpensesTab: false,
    hasRapidCollect: false,
    expenseCategories: EVENT_BUDGET_CATEGORIES,
    fields: {
      showPhone: true,
      showReceipt: true,
      showCollector: false,
      showCategory: true,
      showQuantity: false,
      showUnitPrice: false,
      showVendor: true,
      showPurchasedToggle: false,
      vendorLabel: "Vendor / Payee",
      collectorLabel: "Approved By",
      phoneLabel: "Vendor Phone",
      notePlaceholder: "e.g. 50% advance, balance on event day",
      categories: EVENT_BUDGET_CATEGORIES,
    },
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
    hasMembershipTab: true,
    hasExpensesTab: true,
    hasRapidCollect: true,
    expenseCategories: SOCIETY_EXPENSE_CATEGORIES,
    fields: {
      showPhone: true,
      showReceipt: true,
      showCollector: true,
      showCategory: false,
      showQuantity: false,
      showUnitPrice: false,
      showVendor: false,
      showPurchasedToggle: false,
      vendorLabel: "Vendor",
      collectorLabel: "Secretary / Collector",
      phoneLabel: "Resident Phone (WhatsApp)",
      notePlaceholder: "e.g. Includes parking / generator fee",
      categories: [],
    },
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
    hasMembershipTab: false,
    hasExpensesTab: false,
    hasRapidCollect: true,
    expenseCategories: CHANDA_EXPENSE_CATEGORIES,
    fields: {
      showPhone: true,
      showReceipt: true,
      showCollector: false,
      showCategory: true,
      showQuantity: false,
      showUnitPrice: false,
      showVendor: false,
      showPurchasedToggle: false,
      vendorLabel: "Party / Vendor",
      collectorLabel: "Handled By",
      phoneLabel: "Phone (optional)",
      notePlaceholder: "Optional remark",
      categories: ["General", "Payment", "Deposit", "Expense", "Misc"],
    },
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

export interface ResolvedBookFeatures {
  showMembership: boolean;
  showExpenses: boolean;
  showRapidCollect: boolean;
}

/** Resolves which sub-tabs & quick modes logically belong to a book. */
export function resolveBookFeatures(
  book: Pick<ChandaBook, "bookType" | "enableMembership" | "enableExpenses">
): ResolvedBookFeatures {
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  return {
    showMembership: book.enableMembership ?? meta.hasMembershipTab,
    showExpenses: book.enableExpenses ?? meta.hasExpensesTab,
    showRapidCollect: meta.hasRapidCollect,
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

export interface BooksUiCopy {
  pageTitle: string;
  rapidCollect: string;
  audit: string;
  newBook: string;
  createFirstBook: string;
  emptyTitle: string;
  emptyDesc: string;
  membership: string;
  archive: string;
  settings: string;
  all: string;
  paid: string;
  partial: string;
  unpaid: string;
  addEntry: string;
  totalPrefix: string;
  realizedAvg: string;
  expectedAvg: string;
  paidCountSuffix: string;
  listedCountSuffix: string;
  ofWord: string;
  extraWord: string;
  columns: string;
  autoSerial: string;
  autoDate: string;
  renumber: string;
  filteredHint: string;
  searchPrefix: string;
  searchSuffix: string;
  noEntriesPrefix: string;
  noEntriesSuffix: string;
  noFilterMatch: string;
  startRecordingHint: string;
  statusCol: string;
  modeRefCol: string;
  dateCol: string;
  actionsCol: string;
  langHint: string;
}

export const BOOKS_UI_COPY: Record<ReceiptLang, BooksUiCopy> = {
  en: {
    pageTitle: "Books",
    rapidCollect: "Rapid Collect",
    audit: "Audit",
    newBook: "New Book",
    createFirstBook: "Create First Book",
    emptyTitle: "Create your first collection or budget book",
    emptyDesc:
      "Track Puja Chanda, Society Maintenance, Shopping Lists, or Event Budgets with dual averages, membership grids, and yearly archives.",
    membership: "Membership",
    archive: "Archive",
    settings: "Settings",
    all: "All",
    paid: "Paid",
    partial: "Partial",
    unpaid: "Unpaid",
    addEntry: "Add Entry",
    totalPrefix: "Total",
    realizedAvg: "Realized Avg",
    expectedAvg: "Expected Avg",
    paidCountSuffix: "paid",
    listedCountSuffix: "listed",
    ofWord: "of",
    extraWord: "extra",
    columns: "Columns:",
    autoSerial: "Auto-Serial",
    autoDate: "Auto-Date",
    renumber: "Renumber",
    filteredHint: "Filtered view — clear filter to drag-reorder.",
    searchPrefix: "Search",
    searchSuffix: "receipt #, collector...",
    noEntriesPrefix: "No entries in",
    noEntriesSuffix: "yet",
    noFilterMatch: "No entries match your current filter",
    startRecordingHint:
      "Use Add Entry or Door-to-Door Rapid Collect to start recording.",
    statusCol: "Status",
    modeRefCol: "Mode / Ref",
    dateCol: "Date",
    actionsCol: "Actions",
    langHint: "Switch Books UI & WhatsApp receipt language",
  },
  hi: {
    pageTitle: "हिसाब बही",
    rapidCollect: "त्वरित संग्रह",
    audit: "ऑडिट",
    newBook: "नई बही",
    createFirstBook: "पहली बही बनाएँ",
    emptyTitle: "अपनी पहली संग्रह या बजट बही बनाएँ",
    emptyDesc:
      "पूजा चंदा, सोसायटी मेंटेनेंस, शॉपिंग लिस्ट या इवेंट बजट को औसत, सदस्यता ग्रिड और वार्षिक संग्रह के साथ ट्रैक करें।",
    membership: "सदस्यता",
    archive: "संग्रह",
    settings: "सेटिंग्स",
    all: "सभी",
    paid: "भुगतान",
    partial: "आंशिक",
    unpaid: "बकाया",
    addEntry: "नई प्रविष्टि",
    totalPrefix: "कुल",
    realizedAvg: "वास्तविक औसत",
    expectedAvg: "अपेक्षित औसत",
    paidCountSuffix: "भुगतान",
    listedCountSuffix: "दर्ज",
    ofWord: "में से",
    extraWord: "अतिरिक्त",
    columns: "कॉलम:",
    autoSerial: "ऑटो-क्रमांक",
    autoDate: "ऑटो-तारीख",
    renumber: "पुनः क्रमांक",
    filteredHint: "फ़िल्टर सक्रिय — क्रम बदलने के लिए फ़िल्टर हटाएँ।",
    searchPrefix: "खोजें:",
    searchSuffix: "रसीद #, संग्रहकर्ता...",
    noEntriesPrefix: "अभी कोई प्रविष्टि नहीं —",
    noEntriesSuffix: "",
    noFilterMatch: "आपके फ़िल्टर से कोई प्रविष्टि मेल नहीं खाती",
    startRecordingHint:
      "रिकॉर्ड शुरू करने के लिए नई प्रविष्टि या त्वरित संग्रह उपयोग करें।",
    statusCol: "स्थिति",
    modeRefCol: "माध्यम / रसीद",
    dateCol: "तारीख",
    actionsCol: "कार्य",
    langHint: "बही UI और WhatsApp रसीद की भाषा बदलें",
  },
  bn: {
    pageTitle: "হিসাব খাতা",
    rapidCollect: "দ্রুত সংগ্রহ",
    audit: "অডিট",
    newBook: "নতুন খাতা",
    createFirstBook: "প্রথম খাতা তৈরি করুন",
    emptyTitle: "আপনার প্রথম কালেকশন বা বাজেট খাতা তৈরি করুন",
    emptyDesc:
      "পূজার চাঁদা, সোসাইটি মেইনটেন্যান্স, বাজারের ফর্দ বা ইভেন্ট বাজেট — গড়, সদস্যপদ গ্রিড ও বার্ষিক আর্কাইভ সহ ট্র্যাক করুন।",
    membership: "সদস্যপদ",
    archive: "আর্কাইভ",
    settings: "সেটিংস",
    all: "সব",
    paid: "পরিশোধিত",
    partial: "আংশিক",
    unpaid: "বাকি",
    addEntry: "নতুন এন্ট্রি",
    totalPrefix: "মোট",
    realizedAvg: "বাস্তব গড়",
    expectedAvg: "প্রত্যাশিত গড়",
    paidCountSuffix: "পরিশোধিত",
    listedCountSuffix: "তালিকাভুক্ত",
    ofWord: "এর মধ্যে",
    extraWord: "অতিরিক্ত",
    columns: "কলাম:",
    autoSerial: "অটো-ক্রমিক",
    autoDate: "অটো-তারিখ",
    renumber: "পুনঃক্রমিক",
    filteredHint: "ফিল্টার চালু — ক্রম বদলাতে ফিল্টার সরান।",
    searchPrefix: "খুঁজুন:",
    searchSuffix: "রসিদ #, সংগ্রহকারী...",
    noEntriesPrefix: "এখনও কোনো এন্ট্রি নেই —",
    noEntriesSuffix: "",
    noFilterMatch: "আপনার ফিল্টারের সাথে কোনো এন্ট্রি মেলেনি",
    startRecordingHint:
      "হিসাব শুরু করতে নতুন এন্ট্রি বা দ্রুত সংগ্রহ ব্যবহার করুন।",
    statusCol: "অবস্থা",
    modeRefCol: "মাধ্যম / রসিদ",
    dateCol: "তারিখ",
    actionsCol: "কাজ",
    langHint: "খাতার ভাষা ও WhatsApp রসিদের ভাষা বদলান",
  },
};

const LOCALIZED_BOOK_META: Record<
  ReceiptLang,
  Record<
    BookType,
    Pick<
      BookTypeMeta,
      "label" | "shortLabel" | "entryLabel" | "targetLabel" | "paidLabel" | "dueLabel"
    >
  >
> = {
  en: {
    chanda: {
      label: "Chanda Collection",
      shortLabel: "Chanda",
      entryLabel: "Donor / Member",
      targetLabel: "Pledge",
      paidLabel: "Paid",
      dueLabel: "Due",
    },
    shopping: {
      label: "Shopping List",
      shortLabel: "Shopping",
      entryLabel: "Item / Vendor",
      targetLabel: "Est. Budget",
      paidLabel: "Spent",
      dueLabel: "Remaining",
    },
    event_budget: {
      label: "Event Budget",
      shortLabel: "Event",
      entryLabel: "Expense Head",
      targetLabel: "Allocated",
      paidLabel: "Paid",
      dueLabel: "Pending",
    },
    society_maintenance: {
      label: "Society Maintenance",
      shortLabel: "Society",
      entryLabel: "Flat / Resident",
      targetLabel: "Assessment",
      paidLabel: "Collected",
      dueLabel: "Balance",
    },
    custom: {
      label: "Custom Book",
      shortLabel: "Custom",
      entryLabel: "Entry Name",
      targetLabel: "Target",
      paidLabel: "Paid",
      dueLabel: "Due",
    },
  },
  hi: {
    chanda: {
      label: "चंदा संग्रह",
      shortLabel: "चंदा",
      entryLabel: "दाता / सदस्य",
      targetLabel: "तय राशि",
      paidLabel: "प्राप्त",
      dueLabel: "बकाया",
    },
    shopping: {
      label: "शॉपिंग सूची",
      shortLabel: "शॉपिंग",
      entryLabel: "सामान / विक्रेता",
      targetLabel: "अनुमानित बजट",
      paidLabel: "खर्च",
      dueLabel: "शेष",
    },
    event_budget: {
      label: "इवेंट बजट",
      shortLabel: "इवेंट",
      entryLabel: "खर्च मद",
      targetLabel: "आवंटित",
      paidLabel: "भुगतान",
      dueLabel: "लंबित",
    },
    society_maintenance: {
      label: "सोसायटी मेंटेनेंस",
      shortLabel: "सोसायटी",
      entryLabel: "फ्लैट / निवासी",
      targetLabel: "निर्धारित",
      paidLabel: "संग्रहित",
      dueLabel: "शेष",
    },
    custom: {
      label: "कस्टम बही",
      shortLabel: "कस्टम",
      entryLabel: "प्रविष्टि नाम",
      targetLabel: "लक्ष्य",
      paidLabel: "भुगतान",
      dueLabel: "बकाया",
    },
  },
  bn: {
    chanda: {
      label: "চাঁদা সংগ্রহ",
      shortLabel: "চাঁদা",
      entryLabel: "দাতা / সদস্য",
      targetLabel: "ধার্য",
      paidLabel: "জমা",
      dueLabel: "বাকি",
    },
    shopping: {
      label: "বাজারের ফর্দ",
      shortLabel: "কেনাকাটা",
      entryLabel: "জিনিস / দোকান",
      targetLabel: "আনুমানিক বাজেট",
      paidLabel: "খরচ",
      dueLabel: "অবশিষ্ট",
    },
    event_budget: {
      label: "ইভেন্ট বাজেট",
      shortLabel: "ইভেন্ট",
      entryLabel: "খরচের খাত",
      targetLabel: "বরাদ্দ",
      paidLabel: "প্রদত্ত",
      dueLabel: "বাকি",
    },
    society_maintenance: {
      label: "সোসাইটি মেইনটেন্যান্স",
      shortLabel: "সোসাইটি",
      entryLabel: "ফ্ল্যাট / বাসিন্দা",
      targetLabel: "ধার্য বিল",
      paidLabel: "সংগৃহীত",
      dueLabel: "বকেয়া",
    },
    custom: {
      label: "কাস্টম খাতা",
      shortLabel: "কাস্টম",
      entryLabel: "এন্ট্রির নাম",
      targetLabel: "লক্ষ্য",
      paidLabel: "জমা",
      dueLabel: "বাকি",
    },
  },
};

export function getLocalizedBookMeta(
  type: BookType,
  lang: ReceiptLang
): BookTypeMeta {
  return {
    ...BOOK_TYPE_CONFIG[type],
    ...LOCALIZED_BOOK_META[lang][type],
  };
}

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
      ...(showDate && entry.date ? [`তারিখ: ${formatDisplayDate(entry.date)}`] : []),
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
      ...(showDate && entry.date ? [`तारीख: ${formatDisplayDate(entry.date)}`] : []),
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
      ...(showDate && entry.date ? [`Date: ${formatDisplayDate(entry.date)}`] : []),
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
