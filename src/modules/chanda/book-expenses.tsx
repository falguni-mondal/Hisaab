"use client";

import { useMemo, useState } from "react";
import {
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  createSyncMeta,
  getLocalDb,
  restoreSoftDeletedRecord,
  softDeleteRecord,
  touchSyncMeta,
} from "@/lib/dexie";
import { formatCurrency, sumPaise } from "@/lib/money";
import { confirmAction, showToast } from "@/lib/ui-feedback";
import { BOOK_TYPE_CONFIG } from "@/modules/chanda/book-config";
import { cn, formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import type {
  ChandaBook,
  ChandaExpense,
  NumberingLocale,
  Paise,
  PaymentMode,
} from "@/types/hisaab";

interface BookExpensesPanelProps {
  book: ChandaBook;
  year: number;
  expenses: readonly ChandaExpense[];
  collectedTotal: Paise;
  locale: NumberingLocale;
  onLogAudit: (action: string, summary: string, actor?: string) => Promise<void>;
}

/** Extracts a leading numeric quantity (e.g. "5 kg" -> 5, "2.5 L" -> 2.5) for auto-calc. */
function parseQtyMultiplier(qty: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)/.exec(qty);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function BookExpensesPanel({
  book,
  year,
  expenses,
  collectedTotal,
  locale,
  onLogAudit,
}: BookExpensesPanelProps) {
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const categories = meta.expenseCategories;

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");

  // Add / Edit Expense Sheet
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<ChandaExpense | null>(null);
  const [fName, setFName] = useState("");
  const [fCategory, setFCategory] = useState<string>(categories[0] ?? "Misc");
  const [fDate, setFDate] = useState(() => getLocalIsoDate());
  const [fQty, setFQty] = useState("");
  const [fUnitPrice, setFUnitPrice] = useState<Paise>(0);
  const [fAmount, setFAmount] = useState<Paise>(0);
  const [fVendor, setFVendor] = useState("");
  const [fBillNo, setFBillNo] = useState("");
  const [fMode, setFMode] = useState<PaymentMode>("cash");
  const [fNote, setFNote] = useState("");

  const yearExpenses = useMemo(
    () =>
      expenses
        .filter((e) => e.year === year && e.deletedAt === null)
        .sort((a, b) => a.serialNo - b.serialNo || a.date.localeCompare(b.date)),
    [expenses, year]
  );

  const visibleExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return yearExpenses.filter((e) => {
      if (catFilter !== "all" && e.category !== catFilter) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !e.vendorName.toLowerCase().includes(q) &&
        !e.billNo.toLowerCase().includes(q) &&
        !e.category.toLowerCase().includes(q) &&
        !String(e.serialNo).includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [yearExpenses, search, catFilter]);

  const totalExpense = useMemo(
    () => sumPaise(yearExpenses.map((e) => e.amount)),
    [yearExpenses]
  );
  const filteredTotal = useMemo(
    () => sumPaise(visibleExpenses.map((e) => e.amount)),
    [visibleExpenses]
  );
  const netSurplus = collectedTotal - totalExpense;

  const usedCategories = useMemo(() => {
    const set = new Set<string>(yearExpenses.map((e) => e.category));
    return Array.from(set).sort();
  }, [yearExpenses]);

  const openAdd = () => {
    setEditing(null);
    setFName("");
    setFCategory(categories[0] ?? "Misc");
    setFDate(getLocalIsoDate());
    setFQty("");
    setFUnitPrice(0);
    setFAmount(0);
    setFVendor("");
    setFBillNo("");
    setFMode("cash");
    setFNote("");
    setSheetOpen(true);
  };

  const openEdit = (item: ChandaExpense) => {
    setEditing(item);
    setFName(item.name);
    setFCategory(item.category || (categories[0] ?? "Misc"));
    setFDate(item.date || getLocalIsoDate());
    setFQty(item.quantity ?? "");
    setFUnitPrice(item.unitPrice ?? 0);
    setFAmount(item.amount);
    setFVendor(item.vendorName);
    setFBillNo(item.billNo);
    setFMode(item.paymentMode);
    setFNote(item.note);
    setSheetOpen(true);
  };

  const handleQtyChange = (nextQty: string) => {
    setFQty(nextQty);
    const mult = parseQtyMultiplier(nextQty);
    if (mult !== null && fUnitPrice > 0) {
      setFAmount(Math.round(mult * fUnitPrice));
    }
  };

  const handleUnitPriceChange = (nextUnitPaise: Paise) => {
    setFUnitPrice(nextUnitPaise);
    const mult = parseQtyMultiplier(fQty);
    if (mult !== null && nextUnitPaise > 0) {
      setFAmount(Math.round(mult * nextUnitPaise));
    } else if (!fQty.trim() && nextUnitPaise > 0) {
      setFAmount(nextUnitPaise);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fName.trim();
    if (!cleanName || fAmount <= 0) return;

    const db = getLocalDb();

    if (editing) {
      await db.chandaExpenses.update(editing.id, {
        name: cleanName,
        category: fCategory,
        date: fDate || getLocalIsoDate(),
        quantity: fQty.trim() || undefined,
        unitPrice: fUnitPrice > 0 ? fUnitPrice : undefined,
        amount: fAmount,
        vendorName: fVendor.trim(),
        billNo: fBillNo.trim(),
        paymentMode: fMode,
        note: fNote.trim(),
        ...touchSyncMeta(),
      });
      await onLogAudit(
        "edit_entry",
        `Updated expense #${editing.serialNo} ${cleanName} (${formatCurrency(fAmount, { locale })})`
      );
    } else {
      const nextSerial =
        yearExpenses.length > 0
          ? Math.max(...yearExpenses.map((x) => x.serialNo)) + 1
          : 1;
      const record: ChandaExpense = {
        ...createSyncMeta(),
        bookId: book.id,
        year,
        serialNo: nextSerial,
        name: cleanName,
        category: fCategory,
        date: fDate || getLocalIsoDate(),
        quantity: fQty.trim() || undefined,
        unitPrice: fUnitPrice > 0 ? fUnitPrice : undefined,
        amount: fAmount,
        vendorName: fVendor.trim(),
        billNo: fBillNo.trim(),
        paymentMode: fMode,
        note: fNote.trim(),
      };
      await db.chandaExpenses.add(record);
      await onLogAudit(
        "add_entry",
        `Added expense #${nextSerial} ${cleanName} (${formatCurrency(fAmount, { locale })})`
      );
    }

    setSheetOpen(false);
  };

  const handleDelete = async (item: ChandaExpense) => {
    const ok = await confirmAction({
      title: `Delete "${item.name}"?`,
      message: `This removes ${formatCurrency(item.amount, { locale })} from ${year} occasion expenses.`,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;

    const db = getLocalDb();
    await softDeleteRecord(db.chandaExpenses, item.id);
    await onLogAudit(
      "delete_entry",
      `Deleted expense #${item.serialNo} ${item.name} (${formatCurrency(item.amount, { locale })})`
    );
    showToast({
      message: `Deleted "${item.name}"`,
      onUndo: async () => {
        await restoreSoftDeletedRecord(db.chandaExpenses, item.id);
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Occasion Expenses Summary Strip */}
      <div className="rounded-2xl bg-surface border border-border p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold text-ink">
              Occasion Expenses · {year}
            </h2>
            <p className="text-xs text-ink-muted">
              Track every bill by date, serial, category, quantity &amp; price — automatically synced with the Yearly Archive.
            </p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[40px] px-3.5 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:opacity-95"
          >
            <Plus className="h-4 w-4" />
            Add Expense
          </button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Total Expenses</div>
            <PrivacyAmount
              paise={totalExpense}
              omitZeroPaise
              className="text-base sm:text-lg font-bold text-expense mt-0.5 block truncate"
            />
            <div className="text-[10px] text-ink-muted">
              {yearExpenses.length} {yearExpenses.length === 1 ? "item" : "items"}
            </div>
          </div>

          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Total Collected</div>
            <PrivacyAmount
              paise={collectedTotal}
              omitZeroPaise
              className="text-base sm:text-lg font-bold text-ink mt-0.5 block truncate"
            />
            <div className="text-[10px] text-ink-muted">Chanda + Members</div>
          </div>

          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">
              Net {netSurplus >= 0 ? "Surplus" : "Deficit"}
            </div>
            <PrivacyAmount
              paise={netSurplus}
              showSign
              omitZeroPaise
              className={cn(
                "text-base sm:text-lg font-bold mt-0.5 block truncate",
                netSurplus >= 0 ? "text-income" : "text-expense"
              )}
            />
            <div className="text-[10px] text-ink-muted">After expenses</div>
          </div>

          <div className="rounded-xl bg-canvas p-3 min-w-0 overflow-hidden">
            <div className="text-[11px] text-ink-muted truncate">Budget Used</div>
            <div className="font-mono text-base sm:text-lg font-bold text-accent mt-0.5 truncate">
              {collectedTotal > 0
                ? `${Math.round((totalExpense / collectedTotal) * 100)}%`
                : "—"}
            </div>
            <div className="text-[10px] text-ink-muted">of collected fund</div>
          </div>
        </div>
      </div>

      {/* Search & Category Filter */}
      {yearExpenses.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="h-4 w-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search expense name, vendor, bill #, category..."
              className="w-full min-h-[42px] rounded-xl bg-surface border border-border pl-9 pr-3 text-xs text-ink"
            />
          </div>

          {usedCategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCatFilter("all")}
                className={cn(
                  "min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap border cursor-pointer",
                  catFilter === "all"
                    ? "bg-accent border-accent text-white"
                    : "bg-surface border-border text-ink-muted hover:text-ink"
                )}
              >
                All ({yearExpenses.length})
              </button>
              {usedCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatFilter(cat)}
                  className={cn(
                    "min-h-[32px] px-3 rounded-full text-[11px] font-semibold whitespace-nowrap border cursor-pointer",
                    catFilter === cat
                      ? "bg-accent border-accent text-white"
                      : "bg-surface border-border text-ink-muted hover:text-ink"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Empty State */}
      {yearExpenses.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-dashed border-border p-8 text-center space-y-3">
          <div className="h-11 w-11 rounded-2xl bg-expense/10 text-expense flex items-center justify-center mx-auto">
            <Receipt className="h-5 w-5" />
          </div>
          <div className="max-w-sm mx-auto space-y-1">
            <p className="text-sm font-semibold text-ink">
              No expenses recorded for {year} yet
            </p>
            <p className="text-xs text-ink-muted">
              Log pandal, idol, bhog, sound, printing, or maintenance bills here. Totals automatically roll into your Yearly Archive.
            </p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[40px] px-4 rounded-xl bg-accent text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Add First Expense
          </button>
        </div>
      ) : visibleExpenses.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-6 text-center text-xs text-ink-muted">
          No expenses match your search or category filter.
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl bg-surface border border-border overflow-hidden shadow-xs">
            <div data-lenis-prevent="" className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-canvas/70 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    <th className="py-3 pl-3 pr-2">#</th>
                    <th className="py-3 px-2">Date</th>
                    <th className="py-3 px-2">Expense</th>
                    <th className="py-3 px-2">Category</th>
                    <th className="py-3 px-2">Qty</th>
                    <th className="py-3 px-2">Vendor / Paid To</th>
                    <th className="py-3 px-2">Mode / Bill</th>
                    <th className="py-3 px-2 text-right">Price</th>
                    <th className="py-3 pl-2 pr-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleExpenses.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b border-border/60 last:border-0 hover:bg-canvas/40 transition-colors"
                    >
                      <td className="py-2.5 pl-3 pr-2 font-mono text-xs text-ink-muted">
                        {item.serialNo}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-xs text-ink-muted whitespace-nowrap">
                        {formatDisplayDate(item.date)}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="text-xs font-semibold text-ink">
                          {item.name}
                        </div>
                        {item.note && (
                          <div className="text-[11px] text-ink-muted line-clamp-1">
                            {item.note}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2">
                        <span className="inline-flex rounded-full bg-canvas border border-border px-2 py-0.5 text-[10px] font-semibold text-ink-muted whitespace-nowrap">
                          {item.category}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 text-xs text-ink-muted whitespace-nowrap">
                        {item.quantity || "—"}
                      </td>
                      <td className="py-2.5 px-2 text-xs text-ink-muted">
                        {item.vendorName || "—"}
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-ink-muted whitespace-nowrap">
                        <span className="uppercase font-semibold">{item.paymentMode}</span>
                        {item.billNo ? ` · ${item.billNo}` : ""}
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <PrivacyAmount
                          paise={item.amount}
                          omitZeroPaise
                          className="text-xs font-bold text-expense"
                        />
                        {item.unitPrice && item.unitPrice > 0 && item.quantity && (
                          <div className="text-[10px] text-ink-muted">
                            @ <PrivacyAmount paise={item.unitPrice} omitZeroPaise />
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pl-2 pr-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            title="Edit expense"
                            className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-ink-muted hover:bg-canvas hover:text-ink cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(item)}
                            title="Delete expense"
                            className="min-h-[34px] min-w-[34px] rounded-lg flex items-center justify-center text-ink-muted hover:bg-expense/12 hover:text-expense cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-canvas/80 border-t border-border">
                    <td colSpan={7} className="py-2.5 pl-3 pr-2 text-xs font-semibold text-ink">
                      Total ({visibleExpenses.length}{" "}
                      {visibleExpenses.length === 1 ? "item" : "items"}
                      {catFilter !== "all" || search.trim() ? " filtered" : ""})
                    </td>
                    <td className="py-2.5 px-2 text-right">
                      <PrivacyAmount
                        paise={filteredTotal}
                        omitZeroPaise
                        className="text-sm font-bold text-expense"
                      />
                    </td>
                    <td />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-2.5">
            {visibleExpenses.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-surface border border-border p-3.5 space-y-2 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono text-[11px] font-semibold text-ink-muted">
                        #{item.serialNo}
                      </span>
                      <span className="text-sm font-semibold text-ink truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap mt-1 text-[11px] text-ink-muted">
                      <span className="rounded-full bg-canvas border border-border px-2 py-0.5 text-[10px] font-semibold">
                        {item.category}
                      </span>
                      <span className="font-mono">{formatDisplayDate(item.date)}</span>
                      {item.quantity && <span>· {item.quantity}</span>}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <PrivacyAmount
                      paise={item.amount}
                      omitZeroPaise
                      className="text-sm font-bold text-expense block"
                    />
                    <span className="text-[10px] uppercase font-semibold text-ink-muted">
                      {item.paymentMode}
                    </span>
                  </div>
                </div>

                {(item.vendorName || item.billNo || item.note) && (
                  <p className="text-[11px] text-ink-muted">
                    {[item.vendorName, item.billNo ? `Bill ${item.billNo}` : null, item.note]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}

                <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-border/60">
                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    className="min-h-[34px] px-3 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="min-h-[34px] px-3 rounded-lg bg-expense/10 text-[11px] font-semibold text-expense flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> Delete
                  </button>
                </div>
              </div>
            ))}

            <div className="rounded-xl bg-canvas border border-border px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                Total ({visibleExpenses.length} items)
              </span>
              <PrivacyAmount
                paise={filteredTotal}
                omitZeroPaise
                className="text-sm font-bold text-expense"
              />
            </div>
          </div>
        </>
      )}

      {/* Add / Edit Expense Sheet */}
      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? `Edit Expense #${editing.serialNo}` : "Add Expense"}
        description={`${book.title} · ${year}`}
      >
        <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              Expense / Item Name *
            </span>
            <input
              type="text"
              required
              value={fName}
              onChange={(e) => setFName(e.target.value)}
              placeholder="e.g. Pandal Decoration, Bhog Rice, Sound Box"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </label>

          {/* Quick Category Pills */}
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-ink-muted">Category</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFCategory(cat)}
                  className={cn(
                    "min-h-[32px] px-3 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer",
                    fCategory === cat
                      ? "bg-accent border-accent text-white"
                      : "bg-canvas border-border text-ink-muted hover:text-ink"
                  )}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Qty / Unit (optional)
              </span>
              <input
                type="text"
                value={fQty}
                onChange={(e) => handleQtyChange(e.target.value)}
                placeholder="e.g. 5 kg, 2 pcs"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Unit Price (optional)
              </span>
              <MoneyInput
                valuePaise={fUnitPrice}
                onChangePaise={handleUnitPriceChange}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Total Price *
              </span>
              <MoneyInput valuePaise={fAmount} onChangePaise={setFAmount} />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Date</span>
              <input
                type="date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Vendor / Paid To
              </span>
              <input
                type="text"
                value={fVendor}
                onChange={(e) => setFVendor(e.target.value)}
                placeholder="Shop or person name"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">
                Bill / Voucher #
              </span>
              <input
                type="text"
                value={fBillNo}
                onChange={(e) => setFBillNo(e.target.value)}
                placeholder="Optional"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 font-mono text-sm text-ink"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Mode</span>
              <select
                value={fMode}
                onChange={(e) => setFMode(e.target.value as PaymentMode)}
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
              >
                <option value="cash">Cash</option>
                <option value="upi">UPI</option>
                <option value="bank">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Note</span>
              <input
                type="text"
                value={fNote}
                onChange={(e) => setFNote(e.target.value)}
                placeholder="Optional remark"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>
          </div>

          {(!fName.trim() || fAmount <= 0) && (
            <p className="text-xs text-ink-muted">
              {!fName.trim()
                ? "Enter an expense name above to save."
                : "Enter an amount greater than ₹0 to save."}
            </p>
          )}

          <button
            type="submit"
            disabled={!fName.trim() || fAmount <= 0}
            className="w-full min-h-[46px] rounded-2xl bg-accent text-white font-display text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {editing ? "Update Expense" : "Save Expense"}
          </button>
        </form>
      </BottomSheet>
    </div>
  );
}
