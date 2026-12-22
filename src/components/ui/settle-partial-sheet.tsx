"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, CheckCheck, Search } from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { cn } from "@/lib/utils";
import type { Paise } from "@/types/hisaab";

export interface SettlePartialItem {
  id: string;
  title: string;
  subtitle?: string;
  originalAmount: Paise;
  paidAmount: Paise;
  waivedAmount: Paise;
}

interface SettlePartialSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle: string;
  originalLabel?: string;
  items: readonly SettlePartialItem[];
  onConfirm: (selectedIds: string[]) => Promise<void>;
}

/**
 * Reusable bulk or selective partial-payment settlement sheet.
 * Converts selected partially paid records into Full Paid by matching
 * their target/pledge/expected amount to what was actually paid.
 */
export function SettlePartialSheet({
  open,
  onClose,
  title,
  subtitle,
  originalLabel = "Pledge",
  items,
  onConfirm,
}: SettlePartialSheetProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Pre-select all partial items whenever the sheet opens
  useEffect(() => {
    if (open) {
      setSelectedIds(new Set(items.map((item) => item.id)));
      setSearch("");
      setSubmitting(false);
    }
  }, [open, items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        (item.subtitle?.toLowerCase().includes(q) ?? false)
    );
  }, [items, search]);

  const allSelected =
    items.length > 0 && items.every((item) => selectedIds.has(item.id));

  const totals = useMemo(() => {
    let count = 0;
    let totalPaid = 0;
    let totalWaived = 0;
    for (const item of items) {
      if (selectedIds.has(item.id)) {
        count += 1;
        totalPaid += item.paidAmount;
        totalWaived += item.waivedAmount;
      }
    }
    return { count, totalPaid, totalWaived };
  }, [items, selectedIds]);

  const toggleItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  };

  const handleSubmit = async () => {
    if (totals.count === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onConfirm(Array.from(selectedIds));
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title={title}>
      <div className="space-y-3.5">
        <p className="text-xs text-ink-muted leading-relaxed">{subtitle}</p>

        {/* Live Summary Strip */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="rounded-xl bg-canvas border border-border p-3 min-w-0 overflow-hidden">
            <span className="text-[11px] text-ink-muted block truncate">
              Selected ({totals.count}/{items.length})
            </span>
            <PrivacyAmount
              paise={totals.totalPaid}
              omitZeroPaise
              className="text-sm sm:text-base font-bold text-income mt-0.5 block truncate"
            />
            <span className="text-[10px] text-ink-muted">
              Kept as Full Paid
            </span>
          </div>
          <div className="rounded-xl bg-canvas border border-border p-3 min-w-0 overflow-hidden">
            <span className="text-[11px] text-ink-muted block truncate">
              Remaining Waived
            </span>
            <PrivacyAmount
              paise={totals.totalWaived}
              omitZeroPaise
              className="text-sm sm:text-base font-bold text-warning mt-0.5 block truncate"
            />
            <span className="text-[10px] text-ink-muted">
              {originalLabel} adjusted to Paid
            </span>
          </div>
        </div>

        {/* Select All + Optional Search */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={toggleAll}
            className="min-h-[36px] px-3 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink hover:border-accent/60 flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5 text-accent" />
            {allSelected ? "Deselect All" : `Select All (${items.length})`}
          </button>

          {items.length > 4 && (
            <div className="relative flex-1 min-w-[160px]">
              <Search className="h-3.5 w-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name..."
                className="w-full min-h-[36px] rounded-xl bg-canvas border border-border pl-8 pr-3 text-xs text-ink"
              />
            </div>
          )}
        </div>

        {/* Selectable Checklist */}
        {filteredItems.length === 0 ? (
          <div className="rounded-xl bg-canvas border border-dashed border-border p-6 text-center text-xs text-ink-muted">
            No matching partially paid records found.
          </div>
        ) : (
          <div className="space-y-2 max-h-[42vh] overflow-y-auto pr-0.5">
            {filteredItems.map((item) => {
              const checked = selectedIds.has(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={cn(
                    "w-full text-left rounded-xl border p-3 transition-colors flex items-start gap-3 cursor-pointer",
                    checked
                      ? "bg-accent/8 border-accent/50"
                      : "bg-canvas border-border hover:border-accent/30"
                  )}
                >
                  <span
                    className={cn(
                      "mt-0.5 h-5 w-5 rounded-md border flex items-center justify-center shrink-0 transition-colors",
                      checked
                        ? "bg-accent border-accent text-white"
                        : "bg-surface border-border"
                    )}
                  >
                    {checked && <Check className="h-3.5 w-3.5" />}
                  </span>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink truncate">
                        {item.title}
                      </span>
                      <span className="shrink-0 px-2 py-0.5 rounded-md bg-warning/15 text-warning text-[10px] font-bold">
                        Waive <PrivacyAmount paise={item.waivedAmount} omitZeroPaise />
                      </span>
                    </div>

                    {item.subtitle && (
                      <p className="text-[11px] text-ink-muted truncate">
                        {item.subtitle}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                      <span>{originalLabel}:</span>
                      <PrivacyAmount
                        paise={item.originalAmount}
                        omitZeroPaise
                        className="line-through text-ink-muted"
                      />
                      <ArrowRight className="h-3 w-3 text-accent shrink-0" />
                      <PrivacyAmount
                        paise={item.paidAmount}
                        omitZeroPaise
                        className="font-bold text-income"
                      />
                      <span className="text-[10px] font-semibold text-income">
                        (Full Paid)
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Action Footer */}
        <div className="flex items-center gap-2 pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={totals.count === 0 || submitting}
            onClick={() => void handleSubmit()}
            className="flex-1 min-h-[44px] px-4 rounded-xl bg-income text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <CheckCheck className="h-4 w-4" />
            {submitting
              ? "Updating..."
              : `Mark ${totals.count} as Full Paid`}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
