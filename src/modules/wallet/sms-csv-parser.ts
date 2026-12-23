import { rupeesToPaise } from "@/lib/money";
import { getLocalIsoDate } from "@/lib/utils";
import { parseQuickEntry } from "@/modules/wallet/nl-parser";
import type { Paise, PaymentMode } from "@/types/hisaab";

export interface ParsedImportRow {
  tempId: string;
  date: string; // YYYY-MM-DD
  type: "income" | "expense";
  amount: Paise;
  category: string;
  paymentMode: PaymentMode;
  note: string;
  rawPreview: string;
}

const MONTH_MAP: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  sept: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

function todayIso(): string {
  return getLocalIsoDate();
}

function normalizeYear(y: string): string {
  if (y.length === 4) return y;
  const n = Number.parseInt(y, 10);
  if (Number.isNaN(n)) return String(new Date().getFullYear());
  return n >= 70 ? `19${y}` : `20${y.padStart(2, "0")}`;
}

/** Normalizes common Indian bank date formats into YYYY-MM-DD. */
export function parseFlexibleDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = s.match(/\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}`;
  }

  // DD-Mon-YY, DD Mon YYYY, DDMonYY (e.g. 20Dec26, 19-Dec-2026)
  const monMatch = s.match(
    /\b(\d{1,2})[\s/-]?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[\s/-]?(\d{2,4})\b/i
  );
  if (monMatch) {
    const dd = monMatch[1].padStart(2, "0");
    const mm = MONTH_MAP[monMatch[2].toLowerCase().slice(0, 3)] ?? "01";
    const yyyy = normalizeYear(monMatch[3]);
    return `${yyyy}-${mm}-${dd}`;
  }

  // DD-MM-YYYY or DD/MM/YY
  const dmyMatch = s.match(/\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/);
  if (dmyMatch) {
    const d = Number.parseInt(dmyMatch[1], 10);
    const m = Number.parseInt(dmyMatch[2], 10);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return `${normalizeYear(dmyMatch[3])}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return null;
}

function inferCategoryAndMode(
  text: string,
  type: "income" | "expense"
): { category: string; paymentMode: PaymentMode } {
  const lower = text.toLowerCase();
  let paymentMode: PaymentMode = "bank";
  if (/\b(upi|vpa|gpay|phonepe|paytm|bhim|@)\b/i.test(lower)) {
    paymentMode = "upi";
  } else if (/\b(card|credit card|debit card|pos|visa|mastercard|rupay|xx\d{4})\b/i.test(lower)) {
    paymentMode = "card";
  } else if (/\b(cash|atm)\b/i.test(lower)) {
    paymentMode = "cash";
  } else if (/\b(neft|imps|rtgs|a\/c|acct|account)\b/i.test(lower)) {
    paymentMode = "bank";
  }

  const probe = parseQuickEntry(
    `${type === "income" ? "+100" : "100"} ${text.replace(/[^a-zA-Z0-9\s]/g, " ")}`
  );
  const category =
    probe?.category ?? (type === "income" ? "Other Income" : "Other Expense");

  return { category, paymentMode };
}

function extractMerchantFromSms(sms: string): string {
  const patterns = [
    /(?:to\s+vpa|vpa)\s+([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+)/i,
    /(?:trf\s+to|transferred\s+to|paid\s+to|sent\s+to|to)\s+([A-Za-z0-9 &._@-]{2,36}?)(?:\s+(?:ref|refno|on|via|upi|bal|avl|\(|$))/i,
    /(?:at|info:)\s+([A-Za-z0-9 &._-]{2,36}?)(?:\s+(?:on|ref|bal|avl|for|\(|$))/i,
    /(?:from|by)\s+([A-Za-z0-9 &._@-]{2,36}?)(?:\s+(?:on|ref|via|upi|bal|avl|\(|$))/i,
  ];

  for (const rx of patterns) {
    const m = sms.match(rx);
    if (m?.[1]) {
      const cleaned = m[1].trim().replace(/[.,;:]+$/, "");
      if (cleaned.length >= 2 && !/^(a\/c|acct|account|rs|inr)$/i.test(cleaned)) {
        return cleaned;
      }
    }
  }
  return sms.slice(0, 48).trim();
}

/**
 * Parses pasted Indian bank & UPI SMS alerts (single or multi-line).
 * Ignores OTPs and promotional messages without monetary debit/credit signals.
 */
export function parseBankSmsBatch(rawText: string): ParsedImportRow[] {
  const blocks = rawText
    .split(/\n{2,}|\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 12);

  const rows: ParsedImportRow[] = [];

  for (const sms of blocks) {
    const lower = sms.toLowerCase();
    // Skip OTP-only messages
    if (/\b(otp|one time password|verification code)\b/i.test(lower) && !/\b(debited|credited|spent|paid)\b/i.test(lower)) {
      continue;
    }

    const strongCredit = /\b(credited|refund|cashback|reversed|reversal|deposited)\b/i.test(lower);
    const strongDebit = /\b(debited|withdrawn|deducted)\b/i.test(lower);
    const isCredit = strongCredit || /\b(received)\b/i.test(lower);
    const isDebit =
      strongDebit || /\b(spent|paid|sent|purchase|autopay|mandate)\b/i.test(lower);
    if (!isCredit && !isDebit) continue;

    // Prioritize currency-prefixed amounts, fallback to "debited by 1200.00"
    const amtMatch =
      sms.match(/(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.[0-9]{1,2})?)/i) ??
      sms.match(/(?:debited|credited|spent|paid|withdrawn|received)\s+(?:by|for|with|of)?\s*(?:rs\.?|inr|₹)?\s*([0-9,]+(?:\.[0-9]{1,2})?)/i);

    if (!amtMatch?.[1]) continue;
    const amount = Math.abs(rupeesToPaise(amtMatch[1]));
    if (amount <= 0) continue;

    const type: "income" | "expense" =
      strongCredit && !strongDebit
        ? "income"
        : strongDebit && !strongCredit
          ? "expense"
          : isCredit && !isDebit
            ? "income"
            : "expense";
    const date = parseFlexibleDate(sms) ?? todayIso();
    const merchant = extractMerchantFromSms(sms);
    const { category, paymentMode } = inferCategoryAndMode(`${merchant} ${sms}`, type);

    rows.push({
      tempId: crypto.randomUUID(),
      date,
      type,
      amount,
      category,
      paymentMode,
      note: merchant,
      rawPreview: sms.slice(0, 96),
    });
  }

  return rows;
}

/** Parses an RFC-4180 CSV line supporting quoted commas. */
function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

/**
 * Parses bank statement CSV / TSV or Hisaab Wallet CSV exports into structured rows.
 */
export function parseStatementCsv(rawCsv: string): ParsedImportRow[] {
  const lines = rawCsv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const headers = splitCsvLine(lines[0], delimiter).map((h) => h.toLowerCase());

  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.some((k) => h.includes(k)));

  const dateIdx = findCol(["date", "txn date", "value date"]);
  const noteIdx = findCol(["narration", "description", "particular", "note", "merchant", "remark", "details"]);
  const debitIdx = findCol(["debit", "withdrawal", "dr", "paid out"]);
  const creditIdx = findCol(["credit", "deposit", "cr", "paid in"]);
  const amountIdx = findCol(["amount", "amt", "value"]);
  const typeIdx = findCol(["type", "dr/cr"]);
  const catIdx = findCol(["category"]);
  const modeIdx = findCol(["mode", "method", "channel"]);

  const rows: ParsedImportRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length < 2) continue;

    const rawDate = dateIdx >= 0 ? cols[dateIdx] ?? "" : cols[0] ?? "";
    const date = parseFlexibleDate(rawDate);
    if (!date) continue;

    const note =
      (noteIdx >= 0 ? cols[noteIdx] : cols[1])?.trim() || "Bank Statement Entry";

    let type: "income" | "expense" = "expense";
    let amount: Paise = 0;

    if (debitIdx >= 0 || creditIdx >= 0) {
      const dr = debitIdx >= 0 ? Math.abs(rupeesToPaise(cols[debitIdx] ?? "")) : 0;
      const cr = creditIdx >= 0 ? Math.abs(rupeesToPaise(cols[creditIdx] ?? "")) : 0;
      if (cr > 0) {
        type = "income";
        amount = cr;
      } else if (dr > 0) {
        type = "expense";
        amount = dr;
      }
    } else if (amountIdx >= 0) {
      const rawAmt = (cols[amountIdx] ?? "").trim();
      const parsed = rupeesToPaise(rawAmt);
      amount = Math.abs(parsed);
      const rawType = (typeIdx >= 0 ? cols[typeIdx] ?? "" : "").toLowerCase();
      if (rawType.includes("inc") || rawType.includes("cr")) {
        type = "income";
      } else if (rawType.includes("exp") || rawType.includes("dr")) {
        type = "expense";
      } else {
        type = parsed < 0 ? "expense" : rawAmt.startsWith("+") ? "income" : "expense";
      }
    }

    if (amount <= 0) continue;

    const inferred = inferCategoryAndMode(note, type);
    const explicitCat = catIdx >= 0 ? cols[catIdx]?.trim() : "";
    const rawMode = (modeIdx >= 0 ? cols[modeIdx] ?? "" : "").toLowerCase();
    const paymentMode: PaymentMode =
      rawMode === "upi" || rawMode === "cash" || rawMode === "bank" || rawMode === "card"
        ? (rawMode as PaymentMode)
        : inferred.paymentMode;

    rows.push({
      tempId: crypto.randomUUID(),
      date,
      type,
      amount,
      category: explicitCat || inferred.category,
      paymentMode,
      note,
      rawPreview: lines[i].slice(0, 96),
    });
  }

  return rows;
}

/** Deterministic deduplication key so re-importing the same SMS or CSV never duplicates entries. */
export function buildImportSourceRefId(
  walletId: string,
  row: Pick<ParsedImportRow, "date" | "type" | "amount" | "note">
): string {
  const slug = row.note
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 24);
  return `import:${walletId}:${row.date}:${row.type}:${row.amount}:${slug}`;
}
