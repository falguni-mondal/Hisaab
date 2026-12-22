"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import {
  ArrowUpDown,
  CalendarPlus,
  ChevronDown,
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
import { cn } from "@/lib/utils";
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
  onLogAudit: (action: string, summary: string, actor?: string) => Promise<void>;
}

type SortKey = "serial" | "name" | "paid" | "due";

function YearAccordionCard({
  archive,
  isCurrentYear,
  showMembership,
  showExpenses,
  shortLabel,
  onEditExpenses,
}: {
  archive: YearlyArchiveSummary;
  isCurrentYear: boolean;
  showMembership: boolean;
  showExpenses: boolean;
  shortLabel: string;
  onEditExpenses: (year: number, current: Paise) => void;
}) {
  const { refreshScrollTrigger } = useSmoothScroll();
  const [expanded, setExpanded] = useState(isCurrentYear);
  const [viewMode, setViewMode] = useState<"people" | "expenses">("people");
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("serial");
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const firstRenderRef = useRef(true);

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
          duration: 0.32,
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
        duration: 0.24,
        ease: "power2.inOut",
        onComplete: () => refreshScrollTrigger(),
      });
    }
  }, [expanded, refreshScrollTrigger]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = archive.rows.filter(
      (r) =>
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.phone.toLowerCase().includes(q) ||
        String(r.serialNo).includes(q)
    );

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "paid") return b.totalPaid - a.totalPaid;
      if (sortBy === "due") return b.totalDue - a.totalDue;
      return a.serialNo - b.serialNo;
    });
  }, [archive.rows, query, sortBy]);

  return (
    <div className="rounded-2xl bg-surface border border-border shadow-xs overflow-hidden">
      {/* Clickable Summary Header */}
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <span className="font-display text-xl font-bold text-ink">
              {archive.year}
            </span>
            {isCurrentYear && (
              <span className="rounded-full bg-accent/12 px-2 py-0.5 text-[11px] font-semibold text-accent">
                Active Year
              </span>
            )}
            {archive.yoyGrowthPct !== null && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold",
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
                "h-4 w-4 text-ink-muted transition-transform duration-200",
                expanded && "rotate-180"
              )}
            />
          </button>

          {showExpenses && (
            <button
              type="button"
              onClick={() => {
                if (archive.expenseCount > 0) {
                  setExpanded(true);
                  setViewMode("expenses");
                } else {
                  onEditExpenses(archive.year, archive.linkedExpenses);
                }
              }}
              className="min-h-[36px] px-3 rounded-xl bg-canvas border border-border text-xs font-medium text-ink hover:border-accent cursor-pointer"
            >
              Expenses{archive.expenseCount > 0 ? ` (${archive.expenseCount})` : ""}:{" "}
              <PrivacyAmount
                paise={archive.linkedExpenses}
                omitZeroPaise
                className="font-semibold text-expense"
              />
            </button>
          )}
        </div>

        {/* Dynamic Yearly Rollup */}
        <div
          className={cn(
            "grid gap-2.5",
            showMembership && showExpenses
              ? "grid-cols-2 md:grid-cols-4"
              : showMembership || showExpenses
                ? "grid-cols-2 md:grid-cols-3"
                : "grid-cols-2"
          )}
        >
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">
              {shortLabel} ({archive.donorCount} paid)
            </div>
            <PrivacyAmount
              paise={archive.chandaCollected}
              omitZeroPaise
              className="text-sm font-bold text-ink mt-0.5 block truncate"
            />
          </div>
          {showMembership && (
            <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
              <div className="text-[11px] text-ink-muted truncate">
                Membership ({archive.memberPaidCount} paid)
              </div>
              <PrivacyAmount
                paise={archive.membershipCollected}
                omitZeroPaise
                className="text-sm font-bold text-ink mt-0.5 block truncate"
              />
            </div>
          )}
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">
              {showMembership ? "Combined Total" : "Total"}
            </div>
            <PrivacyAmount
              paise={archive.combinedTotal}
              omitZeroPaise
              className="text-sm font-bold text-accent mt-0.5 block truncate"
            />
          </div>
          {showExpenses && (
            <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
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
          )}
        </div>
      </div>

      {/* GSAP Expandable Breakdown */}
      <div ref={bodyRef} className="border-t border-border/70">
        <div className="p-4 bg-canvas/40 space-y-3">
          {/* Toggle between People & Itemized Occasion Expenses */}
          {showExpenses && (
            <div className="inline-flex rounded-xl bg-surface border border-border p-1">
              <button
                type="button"
                onClick={() => setViewMode("people")}
                className={cn(
                  "min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  viewMode === "people"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {showMembership ? "Donors & Members" : shortLabel} ({archive.rows.length})
              </button>
              <button
                type="button"
                onClick={() => setViewMode("expenses")}
                className={cn(
                  "min-h-[34px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                  viewMode === "expenses"
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Expenses ({archive.expenseCount})
              </button>
            </div>
          )}

          {viewMode === "expenses" && showExpenses ? (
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
                          {ex.date}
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
          ) : (
            <>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <div className="relative flex-1">
                  <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${archive.year} records...`}
                    className="w-full min-h-[40px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="h-3.5 w-3.5 text-ink-muted" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortKey)}
                    aria-label="Sort archive rows"
                    className="min-h-[40px] rounded-xl bg-surface border border-border px-2.5 text-xs text-ink"
                  >
                    <option value="serial">Serial #</option>
                    <option value="paid">Highest Paid</option>
                    <option value="due">Highest Due</option>
                    <option value="name">Name A–Z</option>
                  </select>
                </div>
              </div>

              {filteredRows.length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-4">
                  No records for {archive.year}.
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
                        <th className="py-2.5 px-2">Person / Item</th>
                        <th className="py-2.5 px-2 text-right">{shortLabel}</th>
                        {showMembership && (
                          <th className="py-2.5 px-2 text-right">Membership</th>
                        )}
                        <th className="py-2.5 px-2 text-right">Total Paid</th>
                        <th className="py-2.5 pl-2 pr-3 text-right">Due</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => (
                        <tr
                          key={row.key}
                          className="border-b border-border/60 last:border-0"
                        >
                          <td className="py-2 pl-3 pr-2 font-mono text-ink-muted">
                            {row.serialNo}
                          </td>
                          <td className="py-2 px-2 font-medium text-ink">
                            {row.name}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <PrivacyAmount paise={row.chandaPaid} omitZeroPaise />
                          </td>
                          {showMembership && (
                            <td className="py-2 px-2 text-right">
                              <PrivacyAmount
                                paise={row.membershipPaid}
                                omitZeroPaise
                              />
                            </td>
                          )}
                          <td className="py-2 px-2 text-right font-semibold text-income">
                            <PrivacyAmount paise={row.totalPaid} omitZeroPaise />
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-semibold">
                            <PrivacyAmount
                              paise={row.totalDue}
                              omitZeroPaise
                              className={
                                row.totalDue > 0 ? "text-expense" : "text-ink-muted"
                              }
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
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
  onLogAudit,
}: YearlyArchiveProps) {
  const { showMembership, showExpenses } = resolveBookFeatures(book);
  const shortLabel = BOOK_TYPE_CONFIG[book.bookType].shortLabel;

  const archives = useMemo(
    () =>
      computeYearlyArchives({
        book,
        allEntries,
        members,
        allPayments,
        allExpenses,
        expensesByYear,
      }),
    [book, allEntries, members, allPayments, allExpenses, expensesByYear]
  );

  const [expenseModal, setExpenseModal] = useState<{
    year: number;
    amount: Paise;
  } | null>(null);
  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [rollingOver, setRollingOver] = useState(false);

  const nextYear = book.year + 1;
  const currentYearEntries = useMemo(
    () => allEntries.filter((e) => e.year === book.year),
    [allEntries, book.year]
  );
  const nextYearAlreadyExists = useMemo(
    () => allEntries.some((e) => e.year === nextYear),
    [allEntries, nextYear]
  );

  const handleConfirmRollover = async () => {
    setRollingOver(true);
    try {
      const db = getLocalDb();
      const closingExpense =
        expensesByYear[book.year] ?? book.linkedEventExpenses;

      // Preserve closing year's event expenses before advancing book.year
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
      {/* Header + 1-Tap Start Next Year Rollover */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-surface border border-border p-4 shadow-xs">
        <div>
          <h2 className="font-display text-base font-bold text-ink">
            Yearly {shortLabel}
            {showMembership ? " & Membership" : ""} Archive
          </h2>
          <p className="text-xs text-ink-muted">
            {showExpenses
              ? "View yearly collections, itemized occasion expenses, net surplus, and YoY growth at a glance."
              : "Compare year-over-year totals and roll over records cleanly each year."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRolloverOpen(true)}
          className="min-h-[44px] px-4 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <CalendarPlus className="h-4 w-4" />
          Start {nextYear}
        </button>
      </div>

      {/* Collapsible Year Cards */}
      <div className="space-y-3">
        {archives.map((archive) => (
          <YearAccordionCard
            key={archive.year}
            archive={archive}
            isCurrentYear={archive.year === book.year}
            showMembership={showMembership}
            showExpenses={showExpenses}
            shortLabel={shortLabel}
            onEditExpenses={(yr, current) =>
              setExpenseModal({ year: yr, amount: current })
            }
          />
        ))}
      </div>

      {/* Edit Linked Event Expenses Sheet */}
      <BottomSheet
        open={expenseModal !== null}
        onClose={() => setExpenseModal(null)}
        title={
          expenseModal ? `Event Expenses · ${expenseModal.year}` : "Event Expenses"
        }
        description="Subtracted from Combined Total (Chanda + Membership) to compute Net Surplus."
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!expenseModal) return;
            await onSaveYearExpense(expenseModal.year, expenseModal.amount);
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