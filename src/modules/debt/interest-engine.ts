import type { DebtEntry, DebtPayment, Paise } from "@/types/hisaab";

const MS_PER_DAY = 86_400_000;

export type AgingBadge = "7d" | "30d" | "60d+" | null;

export interface DebtComputation {
  principalPaise: Paise;
  interestPaise: Paise;
  totalDuePaise: Paise;
  paidPaise: Paise;
  remainingPaise: Paise;
  agingBadge: AgingBadge;
  daysOverdue: number;
}

function parseIsoDay(iso: string): number {
  const [y, m, d] = iso.split("-").map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return Date.now();
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes accrued simple/compound interest (integer paise), remaining balance,
 * and automatic 7d / 30d / 60d+ aging badges for an Udhaar entry.
 */
export function computeDebtEntry(
  entry: DebtEntry,
  payments: readonly DebtPayment[],
  nowMs: number = Date.now()
): DebtComputation {
  const entryPayments = payments.filter((p) => p.debtEntryId === entry.id);
  const paidPaise = entryPayments.reduce((acc, p) => acc + p.amount, 0);

  const startMs = parseIsoDay(entry.startDate);
  const elapsedDays = Math.max(0, Math.floor((nowMs - startMs) / MS_PER_DAY));

  let interestPaise: Paise = 0;
  if (entry.interestMode !== "none" && entry.interestRate > 0 && elapsedDays > 0) {
    const periods =
      entry.interestPeriod === "monthly"
        ? elapsedDays / 30
        : elapsedDays / 365;
    const rate = entry.interestRate / 100;

    if (entry.interestMode === "simple") {
      interestPaise = Math.round(entry.principalAmount * rate * periods);
    } else {
      const compounded = entry.principalAmount * Math.pow(1 + rate, periods);
      interestPaise = Math.max(0, Math.round(compounded - entry.principalAmount));
    }
  }

  const totalDuePaise = entry.principalAmount + interestPaise;
  const remainingPaise = Math.max(0, totalDuePaise - paidPaise);

  // Aging badge: based on dueDate if provided, else untouched days since last activity
  let daysOverdue = 0;
  let agingBadge: AgingBadge = null;

  if (!entry.settled && remainingPaise > 0) {
    const anchorMs = entry.dueDate
      ? parseIsoDay(entry.dueDate)
      : entryPayments.length > 0
        ? Math.max(...entryPayments.map((p) => parseIsoDay(p.date)))
        : startMs;

    daysOverdue = Math.max(0, Math.floor((nowMs - anchorMs) / MS_PER_DAY));
    if (daysOverdue >= 60) agingBadge = "60d+";
    else if (daysOverdue >= 30) agingBadge = "30d";
    else if (daysOverdue >= 7) agingBadge = "7d";
  }

  return {
    principalPaise: entry.principalAmount,
    interestPaise,
    totalDuePaise,
    paidPaise,
    remainingPaise,
    agingBadge,
    daysOverdue,
  };
}