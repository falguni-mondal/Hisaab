"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import gsap from "gsap";
import {
  ArrowUpDown,
  BookOpen,
  CalendarPlus,
  ChevronDown,
  ExternalLink,
  Layers,
  Search,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { useSmoothScroll } from "@/components/providers/smooth-scroll-provider";
import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import {
  computeYearlyArchives,
  type YearlyArchiveSummary,
} from "@/modules/chanda/membership-engine";
import { cn, formatDisplayDate } from "@/lib/utils";
import {
  BOOK_TYPE_CONFIG,
  resolveBookFeatures,
} from "@/modules/chanda/book-config";
import type {
  ChandaBook,
  ChandaEntry,
  ChandaExpense,
  ChandaMember,
  ChandaMembershipPayment,
  Paise,
} from "@/types/hisaab";

interface YearlyArchiveProps {
  book: ChandaBook;
  allEntries: readonly ChandaEntry[];
  members: readonly ChandaMember[];
  allPayments: readonly ChandaMembershipPayment[];
  allExpenses: readonly ChandaExpense[];
  expensesByYear: Record<number, Paise>;
  onSaveYearExpense: (year: number, paise: Paise) => Promise<void>;
  onYearRolledOver: (newYear: number) => void;
  onSelectBook?: (bookId: string, year?: number) => void;
  onLogAudit: (action: string, summary: string, actor?: string) => Promise<void>;
}

type SortKey = "serial" | "name" | "paid" | "due";
type ArchiveTab = "donations" | "membership" | "expenses";

interface OccasionCardItem {
  book: ChandaBook;
  archive: YearlyArchiveSummary;
}

function OccasionArchiveCard({
  item,
  isActiveBook,
  isCurrentYear,
  defaultExpanded,
  onOpenBook,
  onEditExpenses,
}: {
  item: OccasionCardItem;
  isActiveBook: boolean;
  isCurrentYear: boolean;
  defaultExpanded: boolean;
  onOpenBook?: (bookId: string, year: number) => void;
  onEditExpenses: (bookId: string, bookTitle: string, year: number, current: Paise) => void;
}) {
  const { book, archive } = item;
  const { showMembership, showExpenses } = resolveBookFeatures(book);
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const primaryTabLabel =
    book.bookType === "chanda" ? "Donations" : meta.shortLabel;

  const { refreshScrollTrigger } = useSmoothScroll();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeTab, setActiveTab] = useState<ArchiveTab>("donations");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("serial");
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const firstRenderRef = useRef(true);

  const effectiveTab: ArchiveTab =
    activeTab === "membership" && !showMembership
      ? "donations"
      : activeTab === "expenses" && !showExpenses
        ? "donations"
        : activeTab;

  useEffect(() => {
    const el = bodyRef.current;
    if (!el) return;

    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      el.style.height = expanded ? "auto" : "0px";
      el.style.opacity = expanded ? "1" : "0";
      el.style.overflow = expanded ? "visible" : "hidden";
      return;
    }

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      el.style.height = expanded ? "auto" : "0px";
      el.style.opacity = expanded ? "1" : "0";
      el.style.overflow = expanded ? "visible" : "hidden";
      refreshScrollTrigger();
      return;
    }

    gsap.killTweensOf(el);
    if (expanded) {
      el.style.overflow = "hidden";
      gsap.fromTo(
        el,
        { height: 0, opacity: 0 },
        {
          height: "auto",
          opacity: 1,
          duration: 0.3,
          ease: "power2.out",
          onComplete: () => {
            el.style.overflow = "visible";
            refreshScrollTrigger();
          },
        }
      );
    } else {
      el.style.overflow = "hidden";
      gsap.to(el, {
        height: 0,
        opacity: 0,
        duration: 0.22,
        ease: "power2.inOut",
        onComplete: () => refreshScrollTrigger(),
      });
    }
  }, [expanded, refreshScrollTrigger]);

  const filteredDonations = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = archive.donationRows.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        r.receiptNo.toLowerCase().includes(q) ||
        String(r.serialNo).includes(q)
    );

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "paid") return b.paid - a.paid;
      if (sortBy === "due") return b.due - a.due;
      return a.serialNo - b.serialNo;
    });
  }, [archive.donationRows, query, sortBy]);

  const filteredMembership = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = archive.membershipRows.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        String(r.serialNo).includes(q)
    );

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "paid") return b.paid - a.paid;
      if (sortBy === "due") return b.due - a.due;
      return a.serialNo - b.serialNo;
    });
  }, [archive.membershipRows, query, sortBy]);

  const totalDonationDue = useMemo(
    () => archive.donationRows.reduce((acc, r) => acc + r.due, 0),
    [archive.donationRows]
  );

  const totalMembershipDue = useMemo(
    () => archive.membershipRows.reduce((acc, r) => acc + r.due, 0),
    [archive.membershipRows]
  );

  return (
    <div className="rounded-2xl bg-surface border border-border shadow-xs overflow-hidden">
      {/* Clickable Occasion Header */}
      <div className="p-4 space-y-3">
        <div className="flex items-start sm:items-center justify-between gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2 text-left cursor-pointer group min-w-0 flex-1"
          >
            <span className="font-display text-base font-bold text-ink truncate">
              {book.title}
            </span>
            <span className="shrink-0 rounded-full bg-canvas border border-border px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
              {meta.shortLabel}
            </span>
            {isActiveBook && isCurrentYear && (
              <span className="shrink-0 rounded-full bg-accent/12 px-2 py-0.5 text-[10px] font-semibold text-accent">
                Active
              </span>
            )}
            {archive.yoyGrowthPct !== null && (
              <span
                className={cn(
                  "shrink-0 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold",
                  archive.yoyGrowthPct >= 0
                    ? "bg-income/12 text-income"
                    : "bg-expense/12 text-expense"
                )}
              >
                {archive.yoyGrowthPct >= 0 ? (
                  <TrendingUp className="h-3 w-3" />
                ) : (
                  <TrendingDown className="h-3 w-3" />
                )}
                {archive.yoyGrowthPct >= 0 ? "+" : ""}
                {archive.yoyGrowthPct}% YoY
              </span>
            )}
            <ChevronDown
              className={cn(
                "h-4 w-4 text-ink-muted shrink-0 transition-transform duration-200",
                expanded && "rotate-180"
              )}
            />
          </button>

          <div className="flex items-center gap-1.5 flex-wrap">
            {showExpenses && (
              <button
                type="button"
                onClick={() => {
                  if (archive.expenseCount > 0) {
                    setExpanded(true);
                    setActiveTab("expenses");
                  } else {
                    onEditExpenses(
                      book.id,
                      book.title,
                      archive.year,
                      archive.linkedExpenses
                    );
                  }
                }}
                className="min-h-[34px] px-2.5 rounded-xl bg-canvas border border-border text-[11px] font-medium text-ink hover:border-accent cursor-pointer"
              >
                Expenses{archive.expenseCount > 0 ? ` (${archive.expenseCount})` : ""}:{" "}
                <PrivacyAmount
                  paise={archive.linkedExpenses}
                  omitZeroPaise
                  className="font-semibold text-expense"
                />
              </button>
            )}

            {onOpenBook && !isActiveBook && (
              <button
                type="button"
                onClick={() => onOpenBook(book.id, archive.year)}
                className="min-h-[34px] px-2.5 rounded-xl bg-accent/10 text-accent hover:bg-accent/15 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                Open
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Separate KPI Rollup (Donations, Membership, Expenses, Net — Never Merged) */}
        <div
          className={cn(
            "grid gap-2",
            showMembership && showExpenses
              ? "grid-cols-2 md:grid-cols-4"
              : showMembership || showExpenses
                ? "grid-cols-2 md:grid-cols-3"
                : "grid-cols-2"
          )}
        >
          <button
            type="button"
            onClick={() => {
              setExpanded(true);
              setActiveTab("donations");
            }}
            className="text-left rounded-xl bg-canvas p-2.5 min-w-0 overflow-hidden hover:ring-1 hover:ring-accent/40 transition-shadow cursor-pointer"
          >
            <div className="text-[11px] text-ink-muted truncate">
              {primaryTabLabel} ({archive.donorCount}/{archive.donationRows.length} paid)
            </div>
            <PrivacyAmount
              paise={archive.chandaCollected}
              omitZeroPaise
              className="text-sm font-bold text-ink mt-0.5 block truncate"
            />
          </button>

          {showMembership && (
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setActiveTab("membership");
              }}
              className="text-left rounded-xl bg-canvas p-2.5 min-w-0 overflow-hidden hover:ring-1 hover:ring-accent/40 transition-shadow cursor-pointer"
            >
              <div className="text-[11px] text-ink-muted truncate">
                Membership ({archive.memberPaidCount}/{archive.membershipRows.length} paid)
              </div>
              <PrivacyAmount
                paise={archive.membershipCollected}
                omitZeroPaise
                className="text-sm font-bold text-ink mt-0.5 block truncate"
              />
            </button>
          )}

          {showExpenses && (
            <button
              type="button"
              onClick={() => {
                setExpanded(true);
                setActiveTab("expenses");
              }}
              className="text-left rounded-xl bg-canvas p-2.5 min-w-0 overflow-hidden hover:ring-1 hover:ring-expense/40 transition-shadow cursor-pointer"
            >
              <div className="text-[11px] text-ink-muted truncate">
                Expenses ({archive.expenseCount} items)
              </div>
              <PrivacyAmount
                paise={archive.linkedExpenses}
                omitZeroPaise
                className="text-sm font-bold text-expense mt-0.5 block truncate"
              />
            </button>
          )}

          {showExpenses ? (
            <div className="rounded-xl bg-canvas p-2.5 min-w-0 overflow-hidden">
              <div className="text-[11px] text-ink-muted truncate">
                Net {archive.netSurplus >= 0 ? "Surplus" : "Deficit"}
              </div>
              <PrivacyAmount
                paise={archive.netSurplus}
                showSign
                omitZeroPaise
                className={cn(
                  "text-sm font-bold mt-0.5 block truncate",
                  archive.netSurplus >= 0 ? "text-income" : "text-expense"
                )}
              />
            </div>
          ) : (
            <div className="rounded-xl bg-canvas p-2.5 min-w-0 overflow-hidden">
              <div className="text-[11px] text-ink-muted truncate">
                {meta.dueLabel}
              </div>
              <PrivacyAmount
                paise={totalDonationDue}
                omitZeroPaise
                className={cn(
                  "text-sm font-bold mt-0.5 block truncate",
                  totalDonationDue > 0 ? "text-expense" : "text-income"
                )}
              />
            </div>
          )}
        </div>
      </div>

      {/* GSAP Expandable Breakdown — Strictly Separate Tabs */}
      <div ref={bodyRef} className="border-t border-border/70">
        <div className="p-4 bg-canvas/40 space-y-3">
          {/* Separate Sub-Tabs: Donations | Membership | Expenses */}
          {(showMembership || showExpenses) && (
            <div className="inline-flex flex-wrap rounded-xl bg-surface border border-border p-1 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("donations")}
                className={cn(
                  "min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  effectiveTab === "donations"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {primaryTabLabel} ({archive.donationRows.length})
              </button>

              {showMembership && (
                <button
                  type="button"
                  onClick={() => setActiveTab("membership")}
                  className={cn(
                    "min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    effectiveTab === "membership"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  Membership ({archive.membershipRows.length})
                </button>
              )}

              {showExpenses && (
                <button
                  type="button"
                  onClick={() => setActiveTab("expenses")}
                  className={cn(
                    "min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    effectiveTab === "expenses"
                      ? "bg-accent text-white"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  Expenses ({archive.expenseCount})
                </button>
              )}
            </div>
          )}

          {/* TAB 1: DONATIONS / PRIMARY LEDGER (SEPARATE) */}
          {effectiveTab === "donations" && (
            <>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${primaryTabLabel.toLowerCase()} in ${archive.year}...`}
                    className="w-full min-h-[38px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-ink-muted" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    aria-label="Sort donation archive rows"
                    className="min-h-[38px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                  >
                    <option value="serial">Serial #</option>
                    <option value="paid">Highest Paid</option>
                    <option value="due">Highest Due</option>
                    <option value="name">Name A–Z</option>
                  </select>
                </div>
              </div>

              {filteredDonations.length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-4">
                  No {primaryTabLabel.toLowerCase()} records for {archive.year}.
                </p>
              ) : (
                <div
                  data-lenis-prevent=""
                  className="overflow-x-auto rounded-xl border border-border bg-surface"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-canvas/70 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-2.5 pl-3 pr-2">#</th>
                        <th className="py-2.5 px-2">{meta.entryLabel}</th>
                        <th className="py-2.5 px-2 text-right">{meta.targetLabel}</th>
                        <th className="py-2.5 px-2 text-right">{meta.paidLabel}</th>
                        <th className="py-2.5 px-2 text-right">{meta.dueLabel}</th>
                        <th className="py-2.5 pl-2 pr-3 text-right">{meta.refLabel} / Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDonations.map((row) => (
                        <tr
                          key={row.id}
                          className="border-b border-border/60 last:border-0"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono text-ink-muted">
                            {row.serialNo}
                          </td>
                          <td className="py-2 px-2">
                            <div className="font-medium text-ink">{row.name}</div>
                            {row.phone && (
                              <div className="text-[10px] text-ink-muted font-mono">
                                {row.phone}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right text-ink-muted">
                            <PrivacyAmount paise={row.target} omitZeroPaise />
                          </td>
                          <td className="py-2 px-2 text-right font-semibold text-income">
                            <PrivacyAmount paise={row.paid} omitZeroPaise />
                          </td>
                          <td className="py-2 px-2 text-right font-semibold">
                            <PrivacyAmount
                              paise={row.due}
                              omitZeroPaise
                              className={
                                row.due > 0 ? "text-expense" : "text-ink-muted"
                              }
                            />
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                            {[row.receiptNo, row.date ? formatDisplayDate(row.date) : ""].filter(Boolean).join(" · ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-canvas/80 border-t border-border font-semibold">
                        <td colSpan={2} className="py-2.5 pl-3 pr-2 text-ink">
                          Total {primaryTabLabel} ({archive.donationRows.length})
                        </td>
                        <td className="py-2.5 px-2 text-right text-ink-muted">
                          <PrivacyAmount paise={archive.chandaTarget} omitZeroPaise />
                        </td>
                        <td className="py-2.5 px-2 text-right text-income">
                          <PrivacyAmount paise={archive.chandaCollected} omitZeroPaise />
                        </td>
                        <td className="py-2.5 px-2 text-right text-expense">
                          <PrivacyAmount paise={totalDonationDue} omitZeroPaise />
                        </td>
                        <td className="py-2.5 pl-2 pr-3" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}

          {/* TAB 2: MEMBERSHIP (STRICTLY SEPARATE FROM DONATIONS) */}
          {effectiveTab === "membership" && showMembership && (
            <>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search members in ${archive.year}...`}
                    className="w-full min-h-[38px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-ink-muted" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    aria-label="Sort membership archive rows"
                    className="min-h-[38px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                  >
                    <option value="serial">Serial #</option>
                    <option value="paid">Highest Paid</option>
                    <option value="due">Highest Due</option>
                    <option value="name">Name A–Z</option>
                  </select>
                </div>
              </div>

              {filteredMembership.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface p-5 text-center space-y-1">
                  <p className="text-xs font-semibold text-ink">
                    No membership records for {archive.year}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    Add members in the Membership tab to track yearly dues separately from donations.
                  </p>
                </div>
              ) : (
                <div
                  data-lenis-prevent=""
                  className="overflow-x-auto rounded-xl border border-border bg-surface"
                >
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-border bg-canvas/70 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                        <th className="py-2.5 pl-3 pr-2">#</th>
                        <th className="py-2.5 px-2">Member</th>
                        <th className="py-2.5 px-2 text-right">Expected</th>
                        <th className="py-2.5 px-2 text-right">Paid</th>
                        <th className="py-2.5 px-2 text-right">Due</th>
                        <th className="py-2.5 pl-2 pr-3 text-right">Slots</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMembership.map((row) => (
                        <tr
                          key={row.memberId}
                          className="border-b border-border/60 last:border-0"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono text-ink-muted">
                            {row.serialNo}
                          </td>
                          <td className="py-2 px-2">
                            <div className="font-medium text-ink">{row.name}</div>
                            {row.phone && (
                              <div className="text-[10px] text-ink-muted font-mono">
                                {row.phone}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 text-right text-ink-muted">
                            <PrivacyAmount paise={row.expected} omitZeroPaise />
                          </td>
                          <td className="py-2 px-2 text-right font-semibold text-income">
                            <PrivacyAmount paise={row.paid} omitZeroPaise />
                          </td>
                          <td className="py-2 px-2 text-right font-semibold">
                            <PrivacyAmount
                              paise={row.due}
                              omitZeroPaise
                              className={
                                row.due > 0 ? "text-expense" : "text-ink-muted"
                              }
                            />
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-mono text-[11px] text-ink-muted whitespace-nowrap">
                            {row.slotsPaid}/{row.totalSlots}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="bg-canvas/80 border-t border-border font-semibold">
                        <td colSpan={2} className="py-2.5 pl-3 pr-2 text-ink">
                          Total Membership ({archive.membershipRows.length} members)
                        </td>
                        <td className="py-2.5 px-2 text-right text-ink-muted">
                          <PrivacyAmount
                            paise={archive.membershipExpected}
                            omitZeroPaise
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right text-income">
                          <PrivacyAmount
                            paise={archive.membershipCollected}
                            omitZeroPaise
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right text-expense">
                          <PrivacyAmount paise={totalMembershipDue} omitZeroPaise />
                        </td>
                        <td className="py-2.5 pl-2 pr-3" />
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}

          {/* TAB 3: ITEMIZED OCCASION EXPENSES */}
          {effectiveTab === "expenses" && showExpenses && (
            archive.expenses.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface p-5 text-center space-y-1">
                <p className="text-xs font-semibold text-ink">
                  No itemized expenses recorded for {archive.year}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Add bills inside the Expenses tab to see every occasion expense here.
                </p>
              </div>
            ) : (
              <div
                data-lenis-prevent=""
                className="overflow-x-auto rounded-xl border border-border bg-surface"
              >
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-canvas/70 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                      <th className="py-2.5 pl-3 pr-2">#</th>
                      <th className="py-2.5 px-2">Date</th>
                      <th className="py-2.5 px-2">Expense</th>
                      <th className="py-2.5 px-2">Category</th>
                      <th className="py-2.5 px-2">Qty</th>
                      <th className="py-2.5 px-2">Vendor / Bill</th>
                      <th className="py-2.5 pl-2 pr-3 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {archive.expenses.map((ex) => (
                      <tr
                        key={ex.id}
                        className="border-b border-border/60 last:border-0"
                      >
                        <td className="py-2 pl-3 pr-2 font-mono text-ink-muted">
                          {ex.serialNo}
                        </td>
                        <td className="py-2 px-2 font-mono text-ink-muted whitespace-nowrap">
                          {formatDisplayDate(ex.date)}
                        </td>
                        <td className="py-2 px-2 font-medium text-ink">
                          {ex.name}
                        </td>
                        <td className="py-2 px-2 text-ink-muted whitespace-nowrap">
                          {ex.category}
                        </td>
                        <td className="py-2 px-2 text-ink-muted whitespace-nowrap">
                          {ex.quantity || "—"}
                        </td>
                        <td className="py-2 px-2 text-ink-muted">
                          {[ex.vendorName, ex.billNo ? `Bill ${ex.billNo}` : null]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                        <td className="py-2 pl-2 pr-3 text-right font-semibold text-expense">
                          <PrivacyAmount paise={ex.amount} omitZeroPaise />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-canvas/80 border-t border-border">
                      <td
                        colSpan={6}
                        className="py-2.5 pl-3 pr-2 text-xs font-semibold text-ink"
                      >
                        Total {archive.year} Expenses ({archive.expenseCount} items)
                      </td>
                      <td className="py-2.5 pl-2 pr-3 text-right font-bold text-expense">
                        <PrivacyAmount paise={archive.linkedExpenses} omitZeroPaise />
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}

export function YearlyArchive({
  book,
  allEntries,
  members,
  allPayments,
  allExpenses,
  expensesByYear,
  onSaveYearExpense,
  onYearRolledOver,
  onSelectBook,
  onLogAudit,
}: YearlyArchiveProps) {
  // Query all non-deleted books and records so multiple occasions in the same year
  // (e.g., Saraswati Puja 2027, Durga Puja 2027, Kali Puja 2027) all appear together.
  const allBooksData = useLiveQuery(async () => {
    const db = getLocalDb();
    const [books, entries, allMembers, payments, expenses, metaRows] =
      await Promise.all([
        db.chandaBooks.filter((b) => b.deletedAt === null).toArray(),
        db.chandaEntries.filter((e) => e.deletedAt === null).toArray(),
        db.chandaMembers.filter((m) => m.deletedAt === null).toArray(),
        db.chandaMembershipPayments.filter((p) => p.deletedAt === null).toArray(),
        db.chandaExpenses.filter((ex) => ex.deletedAt === null).toArray(),
        db.appMeta.filter((m) => m.key.startsWith("chanda_exp:")).toArray(),
      ]);

    const expMetaMap: Record<string, Record<number, Paise>> = {};
    for (const row of metaRows) {
      const parts = row.key.split(":");
      if (parts.length !== 3) continue;
      const bId = parts[1];
      const yr = Number.parseInt(parts[2], 10);
      const val = Number.parseInt(row.value, 10);
      if (Number.isFinite(yr) && Number.isFinite(val)) {
        if (!expMetaMap[bId]) expMetaMap[bId] = {};
        expMetaMap[bId][yr] = val;
      }
    }

    return { books, entries, allMembers, payments, expenses, expMetaMap };
  }, []);

  const [scope, setScope] = useState<"all" | "current">("all");
  const [expenseModal, setExpenseModal] = useState<{
    bookId: string;
    bookTitle: string;
    year: number;
    amount: Paise;
  } | null>(null);
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [rollingOver, setRollingOver] = useState(false);

  const booksCount = allBooksData?.books.length ?? 1;

  // Build year-grouped occasion archives
  const yearGroups = useMemo(() => {
    const map = new Map<number, OccasionCardItem[]>();

    if (scope === "current" || !allBooksData || allBooksData.books.length === 0) {
      const activeArchives = computeYearlyArchives({
        book,
        allEntries,
        members,
        allPayments,
        allExpenses,
        expensesByYear,
      });
      for (const arch of activeArchives) {
        const list = map.get(arch.year) ?? [];
        list.push({ book, archive: arch });
        map.set(arch.year, list);
      }
    } else {
      const entriesByBook = new Map<string, ChandaEntry[]>();
      for (const e of allBooksData.entries) {
        const list = entriesByBook.get(e.bookId) ?? [];
        list.push(e);
        entriesByBook.set(e.bookId, list);
      }
      const membersByBook = new Map<string, ChandaMember[]>();
      for (const m of allBooksData.allMembers) {
        const list = membersByBook.get(m.bookId) ?? [];
        list.push(m);
        membersByBook.set(m.bookId, list);
      }
      const paymentsByBook = new Map<string, ChandaMembershipPayment[]>();
      for (const p of allBooksData.payments) {
        const list = paymentsByBook.get(p.bookId) ?? [];
        list.push(p);
        paymentsByBook.set(p.bookId, list);
      }
      const expensesByBook = new Map<string, ChandaExpense[]>();
      for (const ex of allBooksData.expenses) {
        const list = expensesByBook.get(ex.bookId) ?? [];
        list.push(ex);
        expensesByBook.set(ex.bookId, list);
      }

      for (const b of allBooksData.books) {
        const bArchives = computeYearlyArchives({
          book: b,
          allEntries: entriesByBook.get(b.id) ?? [],
          members: membersByBook.get(b.id) ?? [],
          allPayments: paymentsByBook.get(b.id) ?? [],
          allExpenses: expensesByBook.get(b.id) ?? [],
          expensesByYear: allBooksData.expMetaMap[b.id] ?? {},
        });
        for (const arch of bArchives) {
          const list = map.get(arch.year) ?? [];
          list.push({ book: b, archive: arch });
          map.set(arch.year, list);
        }
      }
    }

    return Array.from(map.entries())
      .sort((a, b) => b[0] - a[0])
      .map(([year, items]) => {
        // Put the currently active book first within its year, then alphabetical
        const sortedItems = [...items].sort((a, b) => {
          if (a.book.id === book.id && b.book.id !== book.id) return -1;
          if (b.book.id === book.id && a.book.id !== book.id) return 1;
          return a.book.title.localeCompare(b.book.title);
        });

        const totalDonations = sortedItems.reduce(
          (acc, it) => acc + it.archive.chandaCollected,
          0
        );
        const totalMembership = sortedItems.reduce(
          (acc, it) => acc + it.archive.membershipCollected,
          0
        );
        const totalExpenses = sortedItems.reduce(
          (acc, it) => acc + it.archive.linkedExpenses,
          0
        );
        const hasAnyMembership = sortedItems.some(
          (it) => resolveBookFeatures(it.book).showMembership
        );
        const hasAnyExpenses = sortedItems.some(
          (it) => resolveBookFeatures(it.book).showExpenses
        );

        return {
          year,
          items: sortedItems,
          totalDonations,
          totalMembership,
          totalExpenses,
          netBalance: totalDonations + totalMembership - totalExpenses,
          hasAnyMembership,
          hasAnyExpenses,
        };
      });
  }, [
    scope,
    allBooksData,
    book,
    allEntries,
    members,
    allPayments,
    allExpenses,
    expensesByYear,
  ]);

  const nextYear = book.year + 1;
  const currentYearEntries = useMemo(
    () => allEntries.filter((e) => e.year === book.year),
    [allEntries, book.year]
  );
  const nextYearAlreadyExists = useMemo(
    () => allEntries.some((e) => e.year === nextYear),
    [allEntries, nextYear]
  );

  const handleSaveModalExpense = async (
    targetBookId: string,
    year: number,
    amount: Paise
  ) => {
    if (targetBookId === book.id) {
      await onSaveYearExpense(year, amount);
      return;
    }
    const db = getLocalDb();
    await db.appMeta.put({
      key: `chanda_exp:${targetBookId}:${year}`,
      value: String(Math.max(0, Math.trunc(amount))),
      updatedAt: Date.now(),
    });
  };

  const handleConfirmRollover = async () => {
    setRollingOver(true);
    try {
      const db = getLocalDb();
      const closingExpense =
        expensesByYear[book.year] ?? book.linkedEventExpenses;

      await onSaveYearExpense(book.year, closingExpense);

      if (!nextYearAlreadyExists && currentYearEntries.length > 0) {
        const cloned: ChandaEntry[] = currentYearEntries.map((entry, idx) => ({
          ...createSyncMeta(),
          bookId: book.id,
          year: nextYear,
          serialNo: entry.serialNo || idx + 1,
          name: entry.name,
          phone: entry.phone,
          payToAmount: entry.payToAmount,
          paidAmount: 0,
          date: `${nextYear}-01-01`,
          receiptNo: "",
          paymentMode: entry.paymentMode,
          collectorName: entry.collectorName,
          note: "",
        }));
        await db.chandaEntries.bulkAdd(cloned);
      }

      await db.chandaBooks.update(book.id, {
        year: nextYear,
        linkedEventExpenses: 0,
        ...touchSyncMeta(),
      });

      await onLogAudit(
        "create_book",
        nextYearAlreadyExists
          ? `Switched active book year to ${nextYear} (existing entries preserved)`
          : `Rolled over ${currentYearEntries.length} entries from ${book.year} to ${nextYear} with paid = ₹0`
      );

      onYearRolledOver(nextYear);
      setRolloverOpen(false);
    } finally {
      setRollingOver(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header + Scope Toggle (All Occasions vs This Book) + Start Next Year Rollover */}
      <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Yearly Archive
            </h2>
            <p className="text-xs text-ink-muted">
              Every occasion grouped by year with Donations, Membership, and Expenses kept separate.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setRolloverOpen(true)}
            className="min-h-[42px] px-3.5 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <CalendarPlus className="h-4 w-4" />
            Start {nextYear} ({book.title})
          </button>
        </div>

        {/* Scope Switcher */}
        <div className="inline-flex rounded-xl bg-canvas border border-border p-1 gap-1">
          <button
            type="button"
            onClick={() => setScope("all")}
            className={cn(
              "min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
              scope === "all"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Layers className="h-3.5 w-3.5" />
            All Occasions ({booksCount})
          </button>
          <button
            type="button"
            onClick={() => setScope("current")}
            className={cn(
              "min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer",
              scope === "current"
                ? "bg-accent text-white"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <BookOpen className="h-3.5 w-3.5" />
            This Book Only
          </button>
        </div>
      </div>

      {/* Year Groups — Each Year Lists All Occasions Inside It */}
      <div className="space-y-5">
        {yearGroups.map((group) => (
          <section key={group.year} className="space-y-2.5">
            {/* Year Header Strip */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <h3 className="font-display text-lg font-bold text-ink">
                  {group.year}
                </h3>
                <span className="rounded-full bg-surface border border-border px-2.5 py-0.5 text-[11px] font-semibold text-ink-muted">
                  {group.items.length}{" "}
                  {group.items.length === 1 ? "occasion" : "occasions"}
                </span>
              </div>

              {group.items.length > 1 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-muted">
                  <span>
                    Donations:{" "}
                    <PrivacyAmount
                      paise={group.totalDonations}
                      omitZeroPaise
                      className="font-semibold text-ink"
                    />
                  </span>
                  {group.hasAnyMembership && (
                    <span>
                      Membership:{" "}
                      <PrivacyAmount
                        paise={group.totalMembership}
                        omitZeroPaise
                        className="font-semibold text-ink"
                      />
                    </span>
                  )}
                  {group.hasAnyExpenses && (
                    <span>
                      Expenses:{" "}
                      <PrivacyAmount
                        paise={group.totalExpenses}
                        omitZeroPaise
                        className="font-semibold text-expense"
                      />
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Individual Occasion Cards inside this Year */}
            <div className="space-y-2.5">
              {group.items.map((item) => {
                const isActiveBook = item.book.id === book.id;
                const isCurrentYear = group.year === book.year;
                // When multiple occasions exist in a year, keep cards collapsed initially
                // so all occasions for that year are visible at once without burying others.
                const defaultExpanded =
                  group.items.length === 1 && isActiveBook && isCurrentYear;

                return (
                  <OccasionArchiveCard
                    key={`${item.book.id}-${group.year}`}
                    item={item}
                    isActiveBook={isActiveBook}
                    isCurrentYear={isCurrentYear}
                    defaultExpanded={defaultExpanded}
                    onOpenBook={onSelectBook}
                    onEditExpenses={(bookId, bookTitle, yr, current) =>
                      setExpenseModal({
                        bookId,
                        bookTitle,
                        year: yr,
                        amount: current,
                      })
                    }
                  />
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Edit Linked Event Expenses Sheet */}
      <BottomSheet
        open={expenseModal !== null}
        onClose={() => setExpenseModal(null)}
        title={
          expenseModal
            ? `Expenses · ${expenseModal.bookTitle} (${expenseModal.year})`
            : "Event Expenses"
        }
        description="Subtracted from collections to compute Net Surplus."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!expenseModal) return;
            await handleSaveModalExpense(
              expenseModal.bookId,
              expenseModal.year,
              expenseModal.amount
            );
            setExpenseModal(null);
          }}
          className="space-y-4"
        >
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Total Event Expenses (₹)
            </span>
            <MoneyInput
              valuePaise={expenseModal?.amount ?? 0}
              onChangePaise={(val) =>
                setExpenseModal((prev) => (prev ? { ...prev, amount: val } : null))
              }
              autoFocus
            />
          </label>

          <button
            type="submit"
            className="w-full min-h-[46px] rounded-xl bg-accent text-white text-sm font-semibold cursor-pointer"
          >
            Save Event Expenses
          </button>
        </form>
      </BottomSheet>

      {/* 1-Tap Next Year Rollover Confirmation Sheet */}
      <BottomSheet
        open={rolloverOpen}
        onClose={() => setRolloverOpen(false)}
        title={`Start ${nextYear} Rollover`}
        description={`${book.title} · Safe archival rollover`}
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-canvas border border-border p-3.5 text-xs text-ink space-y-1.5">
            <p className="font-semibold">What happens when you confirm:</p>
            <ul className="list-disc pl-4 space-y-1 text-ink-muted">
              <li>
                All <strong className="text-ink">{book.year}</strong> records and
                event expenses stay archived intact.
              </li>
              <li>
                {nextYearAlreadyExists ? (
                  <>
                    Entries for <strong className="text-ink">{nextYear}</strong>{" "}
                    already exist — no duplicates will be created.
                  </>
                ) : (
                  <>
                    Copies{" "}
                    <strong className="text-ink">
                      {currentYearEntries.length}
                    </strong>{" "}
                    donors/entries into{" "}
                    <strong className="text-ink">{nextYear}</strong> with{" "}
                    <span className="font-mono">paid = ₹0</span> and cleared
                    receipt numbers.
                  </>
                )}
              </li>
              <li>
                Your <strong className="text-ink">{members.length}</strong>{" "}
                membership directory profiles automatically open fresh{" "}
                <strong className="text-ink">{nextYear}</strong> billing slots.
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setRolloverOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={rollingOver}
              onClick={() => void handleConfirmRollover()}
              className="min-h-[44px] px-5 rounded-xl bg-accent text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {rollingOver ? "Rolling over..." : `Confirm Start ${nextYear}`}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
