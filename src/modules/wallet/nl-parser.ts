import { rupeesToPaise } from "@/lib/money";
import type { Paise, PaymentMode } from "@/types/hisaab";

export const INCOME_CATEGORIES = [
  "Salary",
  "Freelance",
  "Business",
  "Rent",
  "Dividends",
  "Refunds",
  "Gifts",
  "Other Income",
] as const;

export const EXPENSE_CATEGORIES = [
  "Food",
  "Groceries",
  "Rent/EMI",
  "Recharge/Utilities",
  "Fuel/Transport",
  "Healthcare",
  "Education",
  "Subscriptions",
  "Family Support",
  "Taxes",
  "Shopping",
  "Other Expense",
] as const;

const MODE_KEYWORDS: Record<PaymentMode, string[]> = {
  upi: ["upi", "gpay", "phonepe", "paytm", "bhim", "qr"],
  cash: ["cash", "notes", "pocket"],
  bank: ["bank", "neft", "imps", "rtgs", "netbanking", "cheque"],
  card: ["card", "credit", "debit", "visa", "mastercard", "rupay"],
  other: [],
};

const CATEGORY_KEYWORDS: { category: string; type: "income" | "expense"; words: string[] }[] = [
  { category: "Salary", type: "income", words: ["salary", "payroll", "stipend"] },
  { category: "Freelance", type: "income", words: ["freelance", "client", "project", "gig"] },
  { category: "Business", type: "income", words: ["business", "sales", "shop", "invoice"] },
  { category: "Dividends", type: "income", words: ["dividend", "interest", "fd"] },
  { category: "Refunds", type: "income", words: ["refund", "cashback", "return"] },
  { category: "Gifts", type: "income", words: ["gift", "bonus"] },
  { category: "Food", type: "expense", words: ["food", "biryani", "lunch", "dinner", "tea", "chai", "coffee", "snack", "zomato", "swiggy", "cafe", "hotel"] },
  { category: "Groceries", type: "expense", words: ["grocery", "groceries", "milk", "veg", "vegetables", "bazar", "bazaar", "market", "blinkit", "bigbasket"] },
  { category: "Rent/EMI", type: "expense", words: ["rent", "emi", "loan", "house"] },
  { category: "Recharge/Utilities", type: "expense", words: ["recharge", "bill", "electricity", "wifi", "broadband", "jio", "airtel", "gas", "water", "mobile"] },
  { category: "Fuel/Transport", type: "expense", words: ["fuel", "petrol", "diesel", "uber", "ola", "rapido", "auto", "metro", "bus", "train", "cab", "ticket"] },
  { category: "Healthcare", type: "expense", words: ["medicine", "doctor", "pharmacy", "hospital", "health", "clinic", "lab"] },
  { category: "Education", type: "expense", words: ["book", "course", "tuition", "college", "school", "fees", "exam"] },
  { category: "Subscriptions", type: "expense", words: ["netflix", "spotify", "prime", "youtube", "sub", "subscription", "cloud"] },
  { category: "Family Support", type: "expense", words: ["family", "parents", "mom", "dad", "home"] },
  { category: "Taxes", type: "expense", words: ["tax", "gst", "itr", "tds"] },
  { category: "Shopping", type: "expense", words: ["shopping", "amazon", "flipkart", "clothes", "shoes", "myntra"] },
];

export interface ParsedQuickEntry {
  amountPaise: Paise;
  type: "income" | "expense";
  category: string;
  paymentMode: PaymentMode;
  note: string;
}

const INCOME_VERB_WORDS = new Set([
  "received",
  "got",
  "credited",
  "earned",
  "deposited",
  "income",
]);

const EXPENSE_VERB_WORDS = new Set([
  "spent",
  "paid",
  "debited",
  "bought",
  "expense",
]);

const NOISE_WORDS = new Set([
  "rs",
  "rs.",
  "inr",
  "rupees",
  "rupee",
  "on",
  "for",
  "via",
  "by",
  "from",
  "to",
  "at",
  "in",
  "of",
  "spent",
  "paid",
  "received",
  "got",
  "credited",
  "debited",
  "bought",
]);

/**
 * Parses quick natural-language or voice-transcribed entries like:
 * - "180 biryani food upi" -> Expense ₹180, Food, UPI, note "biryani"
 * - "spent 450 on petrol by card" -> Expense ₹450, Fuel/Transport, Card, note "petrol"
 * - "+45000 salary bank" / "received 45000 salary" -> Income ₹45,000, Salary
 */
export function parseQuickEntry(raw: string): ParsedQuickEntry | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const tokens = trimmed.split(/\s+/);
  let amountPaise: Paise = 0;
  let explicitIncome = false;
  let explicitExpense = false;
  let amountTokenIndex = -1;

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i].replace(/^(?:rs\.?|inr)/i, "");
    if (/^[+-]?₹?\d[\d,]*(?:\.\d{1,2})?$/.test(t)) {
      if (t.startsWith("+")) explicitIncome = true;
      if (t.startsWith("-")) explicitExpense = true;
      amountPaise = Math.abs(rupeesToPaise(t));
      amountTokenIndex = i;
      break;
    }
  }

  if (amountPaise <= 0) return null;

  const lowerTokens = tokens.map((t) =>
    t.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
  );

  if (!explicitIncome && !explicitExpense) {
    if (lowerTokens.some((tok) => INCOME_VERB_WORDS.has(tok))) {
      explicitIncome = true;
    } else if (lowerTokens.some((tok) => EXPENSE_VERB_WORDS.has(tok))) {
      explicitExpense = true;
    }
  }

  let paymentMode: PaymentMode = "upi";
  let modeTokenIndex = -1;

  for (let i = 0; i < lowerTokens.length; i++) {
    if (i === amountTokenIndex) continue;
    const tok = lowerTokens[i];
    for (const [mode, keywords] of Object.entries(MODE_KEYWORDS) as [
      PaymentMode,
      string[],
    ][]) {
      if (keywords.includes(tok)) {
        paymentMode = mode;
        modeTokenIndex = i;
        break;
      }
    }
    if (modeTokenIndex !== -1) break;
  }

  let matchedType: "income" | "expense" = explicitIncome ? "income" : "expense";
  let matchedCategory =
    matchedType === "income" ? "Other Income" : "Other Expense";

  for (const rule of CATEGORY_KEYWORDS) {
    if (lowerTokens.some((tok) => rule.words.includes(tok))) {
      matchedCategory = rule.category;
      if (!explicitIncome && !explicitExpense) {
        matchedType = rule.type;
      }
      break;
    }
  }

  const noteTokens = tokens.filter(
    (_, idx) =>
      idx !== amountTokenIndex &&
      idx !== modeTokenIndex &&
      !NOISE_WORDS.has(lowerTokens[idx])
  );

  return {
    amountPaise,
    type: matchedType,
    category: matchedCategory,
    paymentMode,
    note: noteTokens.join(" ").trim() || matchedCategory,
  };
}