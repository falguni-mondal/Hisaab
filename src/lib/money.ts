import type { NumberingLocale, Paise } from "@/types/hisaab";

/**
 * Converts a rupee string or number into exact integer paise using string parsing
 * (avoids IEEE-754 float traps like `1.005 * 100 = 100.49999999999999`).
 */
export function rupeesToPaise(input: string | number | null | undefined): Paise {
  if (input === null || input === undefined) return 0;

  const raw =
    typeof input === "number"
      ? Number.isFinite(input)
        ? input.toFixed(4)
        : ""
      : input;

  const cleaned = raw.replace(/[₹,\s]/g, "").trim();
  if (!cleaned) return 0;

  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) return 0;

  const sign = match[1] === "-" ? -1 : 1;
  const wholePart = match[2] || "0";
  const fracPart = match[3] || "";

  if (!match[2] && !match[3]) return 0;

  const wholeNum = Number.parseInt(wholePart, 10);
  const firstTwo = (fracPart + "00").slice(0, 2);
  let paise = wholeNum * 100 + Number.parseInt(firstTwo, 10);

  // Half-up rounding if more than 2 decimal places were provided
  if (fracPart.length > 2 && Number.parseInt(fracPart[2], 10) >= 5) {
    paise += 1;
  }

  if (!Number.isSafeInteger(paise)) {
    throw new RangeError("Monetary amount exceeds safe integer precision.");
  }

  return paise === 0 ? 0 : sign * paise;
}

/** Converts integer paise to a decimal rupee number (display/export only). */
export function paiseToRupees(paise: Paise): number {
  return Math.trunc(paise) / 100;
}

/** Safe integer addition across an array of paise values. */
export function sumPaise(values: readonly Paise[]): Paise {
  let total = 0;
  for (const v of values) {
    total += Math.trunc(v);
  }
  return total;
}

/** Calculates `round(amountPaise * ratePercent / 100)` using half-up integer math. */
export function calculatePercentagePaise(
  amountPaise: Paise,
  ratePercent: number
): Paise {
  if (!Number.isFinite(ratePercent) || amountPaise === 0) return 0;
  const sign = amountPaise < 0 ? -1 : 1;
  const abs = Math.abs(Math.trunc(amountPaise));
  return sign * Math.floor((abs * ratePercent) / 100 + 0.5);
}

/**
 * Formats integer paise in Indian (`1,25,000.00`) or International (`125,000.00`)
 * grouping with clean negative prefix (`-₹500.00`).
 */
export function formatCurrency(
  paise: Paise,
  options: {
    locale?: NumberingLocale;
    showSign?: boolean;
    hideSymbol?: boolean;
    omitZeroPaise?: boolean;
  } = {}
): string {
  const {
    locale = "en-IN",
    showSign = false,
    hideSymbol = false,
    omitZeroPaise = false,
  } = options;

  const safePaise = Math.trunc(Number.isFinite(paise) ? paise : 0);
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const hasFraction = absPaise % 100 !== 0;

  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: omitZeroPaise && !hasFraction ? 0 : 2,
    maximumFractionDigits: 2,
  });

  const formattedNumber = formatter.format(absPaise / 100);
  const symbol = hideSymbol ? "" : "₹";
  const prefix = isNegative ? "-" : showSign && safePaise > 0 ? "+" : "";

  return `${prefix}${symbol}${formattedNumber}`;
}

/**
 * Splits `totalPaise` evenly across `count` buckets with zero 1-paise loss.
 * Invariant: `sumPaise(result) === Math.trunc(totalPaise)`.
 */
export function splitPaiseEvenly(totalPaise: Paise, count: number): Paise[] {
  if (count <= 0) return [];
  const total = Math.trunc(totalPaise);
  const sign = total < 0 ? -1 : 1;
  const absTotal = Math.abs(total);
  const base = Math.floor(absTotal / count);
  const remainder = absTotal % count;

  return Array.from({ length: count }, (_, idx) => {
    const share = base + (idx < remainder ? 1 : 0);
    return share === 0 ? 0 : sign * share;
  });
}

/**
 * Splits `totalPaise` proportionally by `weights` using the Largest Remainder
 * (Hamilton) method so `sumPaise(result) === Math.trunc(totalPaise)` always holds.
 */
export function splitPaiseByWeights(
  totalPaise: Paise,
  weights: readonly number[]
): Paise[] {
  if (weights.length === 0) return [];
  const totalWeight = weights.reduce((acc, w) => acc + Math.max(0, w), 0);
  if (totalWeight <= 0) return weights.map(() => 0);

  const total = Math.trunc(totalPaise);
  const sign = total < 0 ? -1 : 1;
  const absTotal = Math.abs(total);

  const exact = weights.map((w, index) => {
    const raw = (absTotal * Math.max(0, w)) / totalWeight;
    const floored = Math.floor(raw);
    return { index, floored, remainder: raw - floored };
  });

  let remaining = absTotal - exact.reduce((acc, item) => acc + item.floored, 0);

  const sortedByRemainder = [...exact].sort(
    (a, b) => b.remainder - a.remainder || a.index - b.index
  );

  for (let i = 0; i < remaining; i++) {
    sortedByRemainder[i % sortedByRemainder.length].floored += 1;
  }

  const result = new Array<Paise>(weights.length).fill(0);
  for (const item of exact) {
    result[item.index] = item.floored === 0 ? 0 : sign * item.floored;
  }
  return result;
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitsToWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const ten = Math.floor(n / 10);
  const one = n % 10;
  return one > 0 ? `${TENS[ten]}-${ONES[one]}` : TENS[ten];
}

function threeDigitsToWords(n: number): string {
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (rest > 0) parts.push(twoDigitsToWords(rest));
  return parts.join(" ");
}

function integerToIndianWords(n: number): string {
  if (n === 0) return "Zero";

  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1_000);
  const remainder = n % 1_000;

  if (crore > 0) {
    parts.push(
      `${crore >= 100 ? integerToIndianWords(crore) : twoDigitsToWords(crore)} Crore`
    );
  }
  if (lakh > 0) parts.push(`${twoDigitsToWords(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigitsToWords(thousand)} Thousand`);
  if (remainder > 0) parts.push(threeDigitsToWords(remainder));

  return parts.join(" ");
}

/** Converts integer paise to formal Indian invoice/receipt words (Lakhs & Crores). */
export function amountToIndianWords(paise: Paise): string {
  const safe = Math.trunc(Number.isFinite(paise) ? paise : 0);
  if (safe === 0) return "Zero Rupees Only";

  const prefix = safe < 0 ? "Minus " : "";
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;

  if (rupees === 0 && remPaise > 0) {
    return `${prefix}${twoDigitsToWords(remPaise)} Paise Only`;
  }

  const rupeeWords = `Rupees ${integerToIndianWords(rupees)}`;
  if (remPaise === 0) {
    return `${prefix}${rupeeWords} Only`;
  }

  return `${prefix}${rupeeWords} and ${twoDigitsToWords(remPaise)} Paise Only`;
}