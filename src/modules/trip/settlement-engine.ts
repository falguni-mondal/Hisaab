import { formatCurrency, paiseToRupees, sumPaise } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";
import type {
  NumberingLocale,
  Paise,
  Trip,
  TripExpense,
  TripKittyDeposit,
  TripMember,
} from "@/types/hisaab";

export const KITTY_NODE_ID = "__kitty__";

export const TRIP_CATEGORIES: {
  id: TripExpense["category"];
  label: string;
  color: string;
}[] = [
  { id: "stay", label: "Stay & Hotel", color: "#0D9488" },
  { id: "fuel", label: "Fuel & Transit", color: "#2563EB" },
  { id: "food", label: "Food & Dining", color: "#D97706" },
  { id: "tickets", label: "Tickets & Entry", color: "#7C3AED" },
  { id: "shopping", label: "Shopping", color: "#E11D48" },
  { id: "other", label: "Other", color: "#64748B" },
];

export interface MemberBalance {
  memberId: string;
  name: string;
  phone: string;
  upiId: string;
  directPaid: Paise;
  kittyDeposited: Paise;
  totalContributed: Paise;
  totalConsumed: Paise;
  /** Positive => gets money back; Negative => owes money */
  netBalance: Paise;
}

export interface SettlementTransfer {
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  toUpiId: string;
  toPhone: string;
  amount: Paise;
  isKittyRefund: boolean;
  isKittyTopUp: boolean;
}

export interface CategoryBreakdown {
  category: TripExpense["category"];
  label: string;
  color: string;
  amount: Paise;
  percent: number;
}

export interface TripAnalytics {
  totalSpend: Paise;
  kittyDeposited: Paise;
  kittySpent: Paise;
  kittyRemaining: Paise;
  directSpend: Paise;
  tripDays: number;
  avgPerDay: Paise;
  avgPerPerson: Paise;
  balances: MemberBalance[];
  transfers: SettlementTransfer[];
  categories: CategoryBreakdown[];
}

export function computeTripDays(startDate: string, endDate: string): number {
  const start = Date.parse(startDate);
  const end = Date.parse(endDate);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 1;
  const diffDays = Math.floor((end - start) / 86_400_000);
  return Math.max(1, diffDays + 1);
}

/**
 * Computes exact integer-paise balances, kitty reconciliation, analytics,
 * and greedy Min-Cash-Flow settlements.
 *
 * Conservation invariant:
 *   sum(member.netBalance) + (-kittyRemaining) === 0
 */
export function computeTripAnalytics(params: {
  trip: Trip;
  members: readonly TripMember[];
  deposits: readonly TripKittyDeposit[];
  expenses: readonly TripExpense[];
}): TripAnalytics {
  const { trip, members, deposits, expenses } = params;

  const memberMap = new Map<string, TripMember>(members.map((m) => [m.id, m]));
  const directPaidMap = new Map<string, Paise>();
  const kittyDepMap = new Map<string, Paise>();
  const consumedMap = new Map<string, Paise>();
  const catMap = new Map<TripExpense["category"], Paise>();

  const ensureId = (id: string) => {
    if (!directPaidMap.has(id)) directPaidMap.set(id, 0);
    if (!kittyDepMap.has(id)) kittyDepMap.set(id, 0);
    if (!consumedMap.has(id)) consumedMap.set(id, 0);
  };

  for (const m of members) ensureId(m.id);

  let kittyDeposited = 0;
  for (const d of deposits) {
    ensureId(d.memberId);
    kittyDepMap.set(d.memberId, (kittyDepMap.get(d.memberId) ?? 0) + d.amount);
    kittyDeposited += d.amount;
  }

  let kittySpent = 0;
  let directSpend = 0;

  for (const exp of expenses) {
    catMap.set(exp.category, (catMap.get(exp.category) ?? 0) + exp.totalAmount);

    if (exp.paidFromKitty) {
      kittySpent += exp.totalAmount;
    } else {
      for (const p of exp.payers) {
        ensureId(p.memberId);
        directPaidMap.set(
          p.memberId,
          (directPaidMap.get(p.memberId) ?? 0) + p.amount
        );
        directSpend += p.amount;
      }
    }

    for (const s of exp.shares) {
      ensureId(s.memberId);
      consumedMap.set(s.memberId, (consumedMap.get(s.memberId) ?? 0) + s.amount);
    }
  }

  const totalSpend = sumPaise(expenses.map((e) => e.totalAmount));
  const kittyRemaining = kittyDeposited - kittySpent;

  const balances: MemberBalance[] = Array.from(directPaidMap.keys()).map(
    (memberId) => {
      const m = memberMap.get(memberId);
      const directPaid = directPaidMap.get(memberId) ?? 0;
      const kittyDep = kittyDepMap.get(memberId) ?? 0;
      const totalContributed = directPaid + kittyDep;
      const totalConsumed = consumedMap.get(memberId) ?? 0;
      return {
        memberId,
        name: m?.name ?? "Former Member",
        phone: m?.phone ?? "",
        upiId: m?.upiId ?? "",
        directPaid,
        kittyDeposited: kittyDep,
        totalContributed,
        totalConsumed,
        netBalance: totalContributed - totalConsumed,
      };
    }
  );

  // Greedy Min-Cash-Flow Solver (includes virtual Kitty Pool node if kittyRemaining !== 0)
  interface Node {
    id: string;
    name: string;
    upiId: string;
    phone: string;
    amount: Paise; // positive magnitude
  }

  const debtors: Node[] = [];
  const creditors: Node[] = [];

  for (const b of balances) {
    if (b.netBalance < 0) {
      debtors.push({
        id: b.memberId,
        name: b.name,
        upiId: b.upiId,
        phone: b.phone,
        amount: Math.abs(b.netBalance),
      });
    } else if (b.netBalance > 0) {
      creditors.push({
        id: b.memberId,
        name: b.name,
        upiId: b.upiId,
        phone: b.phone,
        amount: b.netBalance,
      });
    }
  }

  // Virtual Kitty node balances leftover cash (refunds) or kitty deficit (top-ups)
  if (kittyRemaining > 0) {
    debtors.push({
      id: KITTY_NODE_ID,
      name: "Trip Kitty Pool",
      upiId: "",
      phone: "",
      amount: kittyRemaining,
    });
  } else if (kittyRemaining < 0) {
    creditors.push({
      id: KITTY_NODE_ID,
      name: "Trip Kitty Pool",
      upiId: "",
      phone: "",
      amount: Math.abs(kittyRemaining),
    });
  }

  const transfers: SettlementTransfer[] = [];

  while (debtors.length > 0 && creditors.length > 0) {
    debtors.sort((a, b) => b.amount - a.amount);
    creditors.sort((a, b) => b.amount - a.amount);

    const d = debtors[0];
    const c = creditors[0];
    const settled = Math.min(d.amount, c.amount);

    if (settled > 0) {
      transfers.push({
        fromId: d.id,
        fromName: d.name,
        toId: c.id,
        toName: c.name,
        toUpiId: c.upiId,
        toPhone: c.phone,
        amount: settled,
        isKittyRefund: d.id === KITTY_NODE_ID,
        isKittyTopUp: c.id === KITTY_NODE_ID,
      });
    }

    d.amount -= settled;
    c.amount -= settled;

    if (d.amount <= 0) debtors.shift();
    if (c.amount <= 0) creditors.shift();
  }

  const tripDays = computeTripDays(trip.startDate, trip.endDate);
  const memberCount = Math.max(1, members.length);

  const categories: CategoryBreakdown[] = TRIP_CATEGORIES.map((cat) => {
    const amount = catMap.get(cat.id) ?? 0;
    const percent =
      totalSpend > 0 ? Math.round((amount / totalSpend) * 1000) / 10 : 0;
    return {
      category: cat.id,
      label: cat.label,
      color: cat.color,
      amount,
      percent,
    };
  })
    .filter((c) => c.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  return {
    totalSpend,
    kittyDeposited,
    kittySpent,
    kittyRemaining,
    directSpend,
    tripDays,
    avgPerDay: Math.round(totalSpend / tripDays),
    avgPerPerson: Math.round(totalSpend / memberCount),
    balances: balances.sort((a, b) => b.netBalance - a.netBalance),
    transfers,
    categories,
  };
}

export function buildUpiPayUri(params: {
  upiId: string;
  payeeName: string;
  amountPaise: Paise;
  note: string;
}): string {
  const q = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim(),
    am: paiseToRupees(params.amountPaise).toFixed(2),
    cu: "INR",
    tn: params.note.slice(0, 60),
  });
  return `upi://pay?${q.toString()}`;
}

export function buildTripWhatsAppSummaryUrl(params: {
  trip: Trip;
  analytics: TripAnalytics;
  locale: NumberingLocale;
}): string {
  const { trip, analytics, locale } = params;
  const lines: string[] = [
    `✈️ *Trip Settlement — ${trip.title}*`,
    `📅 ${formatDisplayDate(trip.startDate)} to ${formatDisplayDate(trip.endDate)} (${analytics.tripDays} day${analytics.tripDays > 1 ? "s" : ""})`,
    `💰 Total Spend: *${formatCurrency(analytics.totalSpend, { locale })}*`,
    `👤 Avg / Person: ${formatCurrency(analytics.avgPerPerson, { locale })} · Avg / Day: ${formatCurrency(analytics.avgPerDay, { locale })}`,
  ];

  if (trip.kittyEnabled) {
    lines.push(
      `🏦 Kitty Pool: Deposited ${formatCurrency(analytics.kittyDeposited, { locale })} · Spent ${formatCurrency(analytics.kittySpent, { locale })} · Left ${formatCurrency(analytics.kittyRemaining, { locale })}`
    );
  }

  lines.push("", "*Minimal Settlement Plan:*");
  if (analytics.transfers.length === 0) {
    lines.push("All settled! Everyone is square. ✅");
  } else {
    analytics.transfers.forEach((t, idx) => {
      const tag = t.isKittyRefund
        ? " (Kitty Refund)"
        : t.isKittyTopUp
          ? " (Kitty Top-Up)"
          : "";
      const upiNote = t.toUpiId ? ` [UPI: ${t.toUpiId}]` : "";
      lines.push(
        `${idx + 1}. *${t.fromName}* → *${t.toName}*: *${formatCurrency(t.amount, { locale })}*${tag}${upiNote}`
      );
    });
  }

  lines.push("", "_Calculated with Hisaab (Zero-Paise-Loss Engine)_");
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}