"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  GripVertical,
  Hash,
  MessageCircle,
  Pencil,
  Trash2,
} from "lucide-react";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import {
  getEntryDue,
  getEntryExtra,
  getEntryStatus,
  type BookTypeMeta,
} from "@/modules/chanda/book-config";
import { cn, formatDisplayDate } from "@/lib/utils";
import type { ChandaEntry } from "@/types/hisaab";

interface SortableEntryProps {
  entry: ChandaEntry;
  index: number;
  totalCount: number;
  bookMeta: BookTypeMeta;
  showSerialNo: boolean;
  showDate: boolean;
  reorderEnabled: boolean;
  onQuickCollect: (entry: ChandaEntry) => void;
  onWhatsApp: (entry: ChandaEntry) => void;
  onEdit: (entry: ChandaEntry) => void;
  onDelete: (entry: ChandaEntry) => void;
  onMoveBy: (index: number, delta: -1 | 1) => void;
  onJumpToPosition: (fromIndex: number, targetPosition1Based: number) => void;
}

function StatusBadge({ entry }: { entry: ChandaEntry }) {
  const status = getEntryStatus(entry);
  const extra = getEntryExtra(entry);

  if (status === "overpaid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-income/12 px-2 py-0.5 text-[11px] font-semibold text-income">
        Paid +<PrivacyAmount paise={extra} omitZeroPaise />
      </span>
    );
  }
  if (status === "paid") {
    return (
      <span className="inline-flex items-center rounded-full bg-income/12 px-2 py-0.5 text-[11px] font-semibold text-income">
        Paid
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
        Partial
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-expense/12 px-2 py-0.5 text-[11px] font-semibold text-expense">
      Unpaid
    </span>
  );
}

/** Desktop Sortable Table Row — `touch-none` strictly on the 6-dot handle. */
export function SortableDesktopRow({
  entry,
  index,
  totalCount,
  showSerialNo,
  showDate,
  reorderEnabled,
  onQuickCollect,
  onWhatsApp,
  onEdit,
  onDelete,
  onMoveBy,
  onJumpToPosition,
}: SortableEntryProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled: !reorderEnabled });

  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpVal, setJumpVal] = useState(String(index + 1));

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const due = getEntryDue(entry);

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={cn(
        "border-b border-border/70 transition-colors hover:bg-canvas/60",
        isDragging && "relative z-20 bg-surface shadow-lg opacity-95"
      )}
    >
      {/* Drag Handle + Optional Auto-Serial # */}
      <td className={cn("py-2.5 pl-3 pr-2", showSerialNo ? "w-24" : "w-11")}>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!reorderEnabled}
            {...attributes}
            {...listeners}
            aria-label={`Drag to reorder ${entry.name}`}
            title={
              reorderEnabled ? "Drag to reorder" : "Clear filter to reorder"
            }
            className={cn(
              "touch-none min-h-[36px] min-w-[28px] flex items-center justify-center rounded-lg text-ink-muted transition-colors",
              reorderEnabled
                ? "cursor-grab active:cursor-grabbing hover:bg-canvas hover:text-ink"
                : "opacity-30 cursor-not-allowed"
            )}
          >
            <GripVertical className="h-4 w-4" />
          </button>

          {showSerialNo &&
            (jumpOpen && reorderEnabled ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const parsed = Number.parseInt(jumpVal, 10);
                  if (Number.isFinite(parsed)) {
                    onJumpToPosition(index, parsed);
                  }
                  setJumpOpen(false);
                }}
                className="flex items-center"
              >
                <input
                  type="number"
                  min={1}
                  max={totalCount}
                  value={jumpVal}
                  autoFocus
                  onBlur={() => setJumpOpen(false)}
                  onChange={(e) => setJumpVal(e.target.value)}
                  className="w-12 rounded-md border border-accent bg-canvas px-1.5 py-0.5 font-mono text-xs text-ink focus:outline-none"
                />
              </form>
            ) : (
              <button
                type="button"
                disabled={!reorderEnabled}
                onClick={() => {
                  setJumpVal(String(index + 1));
                  setJumpOpen(true);
                }}
                title={
                  reorderEnabled ? "Click to jump to position #" : undefined
                }
                className="font-mono text-xs font-semibold text-ink-muted hover:text-accent px-1 py-0.5 rounded disabled:hover:text-ink-muted cursor-pointer"
              >
                {entry.serialNo || index + 1}
              </button>
            ))}
        </div>
      </td>

      {/* Name + Phone + Note */}
      <td className="py-2.5 px-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm text-ink">{entry.name}</span>
          <StatusBadge entry={entry} />
        </div>
        <div className="flex items-center gap-2 text-xs text-ink-muted mt-0.5">
          {entry.phone && <span className="font-mono">{entry.phone}</span>}
          {entry.collectorName && <span>· by {entry.collectorName}</span>}
          {entry.note && (
            <span className="truncate max-w-[200px]">· {entry.note}</span>
          )}
        </div>
      </td>

      {/* Target */}
      <td className="py-2.5 px-2 text-right">
        <PrivacyAmount paise={entry.payToAmount} className="text-sm text-ink" />
      </td>

      {/* Paid */}
      <td className="py-2.5 px-2 text-right">
        <PrivacyAmount
          paise={entry.paidAmount}
          className={cn(
            "text-sm font-semibold",
            entry.paidAmount > 0 ? "text-income" : "text-ink-muted"
          )}
        />
      </td>

      {/* Due */}
      <td className="py-2.5 px-2 text-right">
        <PrivacyAmount
          paise={due}
          className={cn(
            "text-sm font-semibold",
            due > 0 ? "text-expense" : "text-ink-muted"
          )}
        />
      </td>

      {/* Receipt / Mode */}
      <td className="py-2.5 px-2 text-xs text-ink-muted">
        <div className="font-mono text-ink">{entry.receiptNo || "—"}</div>
        <div>{entry.paymentMode.toUpperCase()}</div>
      </td>

      {/* Optional Dedicated Auto-Date Column */}
      {showDate && (
        <td className="py-2.5 px-2 text-right font-mono text-xs text-ink-muted whitespace-nowrap">
          {entry.date ? formatDisplayDate(entry.date) : "—"}
        </td>
      )}

      {/* Actions */}
      <td className="py-2.5 pl-2 pr-3">
        <div className="flex items-center justify-end gap-1">
          {due > 0 && (
            <button
              type="button"
              onClick={() => onQuickCollect(entry)}
              title="Record collection"
              className="min-h-[34px] px-2.5 rounded-lg bg-accent/12 text-accent hover:bg-accent hover:text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Collect
            </button>
          )}
          <button
            type="button"
            onClick={() => onWhatsApp(entry)}
            title="Send WhatsApp digital receipt"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-income hover:bg-income/12 transition-colors cursor-pointer"
          >
            <MessageCircle className="h-4 w-4" />
          </button>
          {reorderEnabled && (
            <>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMoveBy(index, -1)}
                title="Move up"
                className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={index === totalCount - 1}
                onClick={() => onMoveBy(index, 1)}
                title="Move down"
                className="min-h-[34px] min-w-[30px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onEdit(entry)}
            title="Edit entry"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-canvas hover:text-ink transition-colors cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(entry)}
            title="Delete entry"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-ink-muted hover:bg-expense/12 hover:text-expense transition-colors cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </td>
    </tr>
  );
}

/** Mobile Sortable Card — `touch-none` strictly on the 6-dot handle so vertical scroll stays smooth. */
export function SortableMobileCard({
  entry,
  index,
  totalCount,
  bookMeta,
  showSerialNo,
  showDate,
  reorderEnabled,
  onQuickCollect,
  onWhatsApp,
  onEdit,
  onDelete,
  onMoveBy,
  onJumpToPosition,
}: SortableEntryProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: entry.id, disabled: !reorderEnabled });

  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpVal, setJumpVal] = useState(String(index + 1));

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const due = getEntryDue(entry);

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        "rounded-2xl bg-surface border border-border p-3.5 shadow-xs space-y-3",
        isDragging && "relative z-20 ring-2 ring-accent shadow-xl opacity-95"
      )}
    >
      {/* Top Row: Handle + Name + Status */}
      <div className="flex items-start gap-2">
        <button
          type="button"
          disabled={!reorderEnabled}
          {...attributes}
          {...listeners}
          aria-label={`Drag to reorder ${entry.name}`}
          className={cn(
            "touch-none -ml-1.5 -mt-1 min-h-[44px] min-w-[44px] flex flex-col items-center justify-center rounded-xl text-ink-muted",
            reorderEnabled
              ? "active:bg-canvas active:text-accent cursor-grab"
              : "opacity-30"
          )}
        >
          <GripVertical className="h-4 w-4" />
          {showSerialNo && (
            <span className="font-mono text-[10px] font-semibold">
              #{entry.serialNo || index + 1}
            </span>
          )}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-sm text-ink truncate">
              {entry.name}
            </h3>
            <StatusBadge entry={entry} />
          </div>
          <p className="text-xs text-ink-muted mt-0.5 truncate">
            {entry.receiptNo ? `${entry.receiptNo} · ` : ""}
            {entry.paymentMode.toUpperCase()}
            {showDate && entry.date ? ` · ${formatDisplayDate(entry.date)}` : ""}
            {entry.collectorName ? ` · ${entry.collectorName}` : ""}
          </p>
        </div>
      </div>

      {/* 3-Column Financial Grid */}
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-canvas p-2.5 text-center">
        <div className="min-w-0 overflow-hidden">
          <div className="text-[10px] uppercase tracking-wider text-ink-muted truncate">
            {bookMeta.targetLabel}
          </div>
          <PrivacyAmount
            paise={entry.payToAmount}
            omitZeroPaise
            className="text-xs font-semibold text-ink mt-0.5 block truncate"
          />
        </div>
        <div className="min-w-0 overflow-hidden">
          <div className="text-[10px] uppercase tracking-wider text-ink-muted truncate">
            {bookMeta.paidLabel}
          </div>
          <PrivacyAmount
            paise={entry.paidAmount}
            omitZeroPaise
            className={cn(
              "text-xs font-semibold mt-0.5 block truncate",
              entry.paidAmount > 0 ? "text-income" : "text-ink-muted"
            )}
          />
        </div>
        <div className="min-w-0 overflow-hidden">
          <div className="text-[10px] uppercase tracking-wider text-ink-muted truncate">
            {bookMeta.dueLabel}
          </div>
          <PrivacyAmount
            paise={due}
            omitZeroPaise
            className={cn(
              "text-xs font-semibold mt-0.5 block truncate",
              due > 0 ? "text-expense" : "text-ink-muted"
            )}
          />
        </div>
      </div>

      {/* Jump-to-Position Inline Bar */}
      {jumpOpen && reorderEnabled && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = Number.parseInt(jumpVal, 10);
            if (Number.isFinite(parsed)) onJumpToPosition(index, parsed);
            setJumpOpen(false);
          }}
          className="flex items-center gap-2 rounded-xl bg-canvas border border-accent/40 px-3 py-2"
        >
          <span className="text-xs text-ink-muted">Move to position #</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={totalCount}
            value={jumpVal}
            autoFocus
            onChange={(e) => setJumpVal(e.target.value)}
            className="w-16 rounded-lg border border-border bg-surface px-2 py-1 font-mono text-xs text-ink"
          />
          <button
            type="submit"
            className="ml-auto px-3 py-1 rounded-lg bg-accent text-white text-xs font-semibold"
          >
            Move
          </button>
          <button
            type="button"
            onClick={() => setJumpOpen(false)}
            className="px-2 py-1 text-xs text-ink-muted"
          >
            Cancel
          </button>
        </form>
      )}

      {/* Action Bar (44px+ touch targets) */}
      <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/60">
        <div className="flex items-center gap-1">
          {due > 0 ? (
            <button
              type="button"
              onClick={() => onQuickCollect(entry)}
              className="min-h-[44px] px-3 rounded-xl bg-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Collect
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onWhatsApp(entry)}
              className="min-h-[44px] px-3 rounded-xl bg-income/12 text-income text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Receipt
            </button>
          )}

          {due > 0 && (
            <button
              type="button"
              onClick={() => onWhatsApp(entry)}
              aria-label="WhatsApp receipt"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-canvas text-income cursor-pointer"
            >
              <MessageCircle className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5">
          {reorderEnabled && (
            <>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMoveBy(index, -1)}
                aria-label="Move up"
                className="min-h-[44px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted active:bg-canvas disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={index === totalCount - 1}
                onClick={() => onMoveBy(index, 1)}
                aria-label="Move down"
                className="min-h-[44px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted active:bg-canvas disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
              {showSerialNo && (
                <button
                  type="button"
                  onClick={() => {
                    setJumpVal(String(index + 1));
                    setJumpOpen((v) => !v);
                  }}
                  aria-label="Jump to position"
                  className="min-h-[44px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted active:bg-canvas cursor-pointer"
                >
                  <Hash className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => onEdit(entry)}
            aria-label="Edit entry"
            className="min-h-[44px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted active:bg-canvas cursor-pointer"
          >
            <Pencil className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(entry)}
            aria-label="Delete entry"
            className="min-h-[44px] min-w-[38px] flex items-center justify-center rounded-xl text-ink-muted active:text-expense cursor-pointer"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
