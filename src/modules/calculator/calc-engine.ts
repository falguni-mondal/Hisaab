import { evaluate } from "mathjs";
import { calculatePercentagePaise, rupeesToPaise } from "@/lib/money";
import type { Paise } from "@/types/hisaab";

/** Safely evaluates a human arithmetic/scientific expression into a finite number. */
export function evaluateMathExpression(raw: string): number | null {
  const normalized = raw
    .replace(/[₹,\s]+/g, (m) => (m.includes("₹") || m.includes(",") ? "" : " "))
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/−/g, "-")
    .trim();

  if (!normalized) return null;

  try {
    const out = evaluate(normalized);
    if (typeof out === "number" && Number.isFinite(out)) {
      return out;
    }
    if (out && typeof out === "object" && "valueOf" in out) {
      const num = Number(out.valueOf());
      if (Number.isFinite(num)) return num;
    }
    return null;
  } catch {
    return null;
  }
}

export function evaluateExpressionToPaise(raw: string): Paise | null {
  const value = evaluateMathExpression(raw);
  if (value === null) return null;
  try {
    return rupeesToPaise(value);
  } catch {
    return null;
  }
}

/* ========================= GST ENGINE ========================= */
export interface GstBreakdown {
  basePaise: Paise;
  gstPaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  totalPaise: Paise;
}

export function computeGst(
  amountPaise: Paise,
  ratePercent: number,
  mode: "exclusive" | "inclusive"
): GstBreakdown {
  const safeAmt = Math.max(0, Math.trunc(amountPaise));
  const safeRate = Math.max(0, ratePercent);

  if (mode === "exclusive") {
    const gstPaise = calculatePercentagePaise(safeAmt, safeRate);
    const cgstPaise = Math.floor(gstPaise / 2);
    const sgstPaise = gstPaise - cgstPaise;
    return {
      basePaise: safeAmt,
      gstPaise,
      cgstPaise,
      sgstPaise,
      totalPaise: safeAmt + gstPaise,
    };
  }

  // Inclusive extraction: guarantee base + cgst + sgst === total
  const basePaise = Math.round((safeAmt * 100) / (100 + safeRate));
  const gstPaise = safeAmt - basePaise;
  const cgstPaise = Math.floor(gstPaise / 2);
  const sgstPaise = gstPaise - cgstPaise;

  return {
    basePaise,
    gstPaise,
    cgstPaise,
    sgstPaise,
    totalPaise: safeAmt,
  };
}

/* ========================= EMI ENGINE ========================= */
export interface EmiResult {
  emiPaise: Paise;
  totalInterestPaise: Paise;
  totalPayablePaise: Paise;
  schedule: {
    month: number;
    principalPaise: Paise;
    interestPaise: Paise;
    balancePaise: Paise;
  }[];
}

export function computeEmi(
  principalPaise: Paise,
  annualRatePercent: number,
  tenureMonths: number
): EmiResult {
  const P = Math.max(0, Math.trunc(principalPaise));
  const n = Math.max(1, Math.trunc(tenureMonths));
  const r = Math.max(0, annualRatePercent) / 12 / 100;

  if (P === 0) {
    return { emiPaise: 0, totalInterestPaise: 0, totalPayablePaise: 0, schedule: [] };
  }

  const emiPaise =
    r === 0
      ? Math.round(P / n)
      : Math.round((P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1));

  let balance = P;
  const schedule: EmiResult["schedule"] = [];
  let totalInterest = 0;

  for (let m = 1; m <= n; m++) {
    const interest = Math.round(balance * r);
    const principalPart = m === n ? balance : Math.min(balance, emiPaise - interest);
    balance = Math.max(0, balance - principalPart);
    totalInterest += interest;

    if (m <= 24 || m === n) {
      schedule.push({
        month: m,
        principalPaise: principalPart,
        interestPaise: interest,
        balancePaise: balance,
      });
    }
  }

  return {
    emiPaise,
    totalInterestPaise: totalInterest,
    totalPayablePaise: P + totalInterest,
    schedule,
  };
}

/* ========================= SIP / FD / RD ENGINE ========================= */
export interface InvestmentResult {
  investedPaise: Paise;
  returnsPaise: Paise;
  maturityPaise: Paise;
}

export function computeSip(
  monthlyPaise: Paise,
  annualRatePercent: number,
  years: number
): InvestmentResult {
  const P = Math.max(0, Math.trunc(monthlyPaise));
  const n = Math.max(1, Math.round(years * 12));
  const r = Math.max(0, annualRatePercent) / 12 / 100;
  const investedPaise = P * n;

  const maturityPaise =
    r === 0
      ? investedPaise
      : Math.round(P * (((Math.pow(1 + r, n) - 1) / r) * (1 + r)));

  return {
    investedPaise,
    returnsPaise: Math.max(0, maturityPaise - investedPaise),
    maturityPaise,
  };
}

export function computeFd(
  lumpSumPaise: Paise,
  annualRatePercent: number,
  years: number
): InvestmentResult {
  const P = Math.max(0, Math.trunc(lumpSumPaise));
  const t = Math.max(0.25, years);
  const r = Math.max(0, annualRatePercent) / 100;
  // Indian bank FD standard: quarterly compounding (n = 4)
  const maturityPaise = Math.round(P * Math.pow(1 + r / 4, 4 * t));
  return {
    investedPaise: P,
    returnsPaise: Math.max(0, maturityPaise - P),
    maturityPaise,
  };
}

export function computeRd(
  monthlyPaise: Paise,
  annualRatePercent: number,
  years: number
): InvestmentResult {
  const P = Math.max(0, Math.trunc(monthlyPaise));
  const months = Math.max(3, Math.round(years * 12));
  const r = Math.max(0, annualRatePercent) / 100;
  const investedPaise = P * months;

  // Each monthly deposit compounds quarterly for its remaining duration
  let maturity = 0;
  for (let m = 0; m < months; m++) {
    const remainingQuarters = (months - m) / 3;
    maturity += P * Math.pow(1 + r / 4, remainingQuarters);
  }
  const maturityPaise = Math.round(maturity);

  return {
    investedPaise,
    returnsPaise: Math.max(0, maturityPaise - investedPaise),
    maturityPaise,
  };
}

/* ========================= UNIT CONVERTER ========================= */
export type UnitCategory = "length" | "weight" | "area" | "volume" | "temp";

export const UNIT_GROUPS: Record<
  UnitCategory,
  { label: string; units: { id: string; label: string; toBase?: number }[] }
> = {
  length: {
    label: "Length",
    units: [
      { id: "m", label: "Meters (m)", toBase: 1 },
      { id: "km", label: "Kilometers (km)", toBase: 1000 },
      { id: "cm", label: "Centimeters (cm)", toBase: 0.01 },
      { id: "ft", label: "Feet (ft)", toBase: 0.3048 },
      { id: "in", label: "Inches (in)", toBase: 0.0254 },
      { id: "mi", label: "Miles (mi)", toBase: 1609.344 },
    ],
  },
  weight: {
    label: "Weight",
    units: [
      { id: "kg", label: "Kilograms (kg)", toBase: 1 },
      { id: "g", label: "Grams (g)", toBase: 0.001 },
      { id: "qtl", label: "Quintal (q)", toBase: 100 },
      { id: "ton", label: "Metric Ton (t)", toBase: 1000 },
      { id: "lb", label: "Pounds (lb)", toBase: 0.45359237 },
    ],
  },
  area: {
    label: "Area",
    units: [
      { id: "sqft", label: "Sq. Feet (sq ft)", toBase: 0.09290304 },
      { id: "sqm", label: "Sq. Meters (sq m)", toBase: 1 },
      { id: "katha_wb", label: "Katha (WB · 720 sq ft)", toBase: 66.8901888 },
      { id: "bigha_wb", label: "Bigha (WB · 20 Katha)", toBase: 1337.803776 },
      { id: "acre", label: "Acre", toBase: 4046.8564224 },
      { id: "ha", label: "Hectare", toBase: 10000 },
    ],
  },
  volume: {
    label: "Volume",
    units: [
      { id: "l", label: "Liters (L)", toBase: 1 },
      { id: "ml", label: "Milliliters (mL)", toBase: 0.001 },
      { id: "gal", label: "US Gallons", toBase: 3.785411784 },
    ],
  },
  temp: {
    label: "Temp",
    units: [
      { id: "c", label: "Celsius (°C)" },
      { id: "f", label: "Fahrenheit (°F)" },
      { id: "k", label: "Kelvin (K)" },
    ],
  },
};

export function convertUnit(
  value: number,
  category: UnitCategory,
  fromId: string,
  toId: string
): number {
  if (!Number.isFinite(value)) return 0;
  if (fromId === toId) return value;

  if (category === "temp") {
    let celsius = value;
    if (fromId === "f") celsius = ((value - 32) * 5) / 9;
    if (fromId === "k") celsius = value - 273.15;

    if (toId === "f") return (celsius * 9) / 5 + 32;
    if (toId === "k") return celsius + 273.15;
    return celsius;
  }

  const group = UNIT_GROUPS[category].units;
  const from = group.find((u) => u.id === fromId);
  const to = group.find((u) => u.id === toId);
  if (!from?.toBase || !to?.toBase) return 0;

  return (value * from.toBase) / to.toBase;
}