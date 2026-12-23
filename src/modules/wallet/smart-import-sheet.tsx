"use client";

import { useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  FileSpreadsheet,
  MessageSquareText,
  Square,
  Import,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { createSyncMeta, getLocalDb } from "@/lib/dexie";
import { cn, formatDisplayDate } from "@/lib/utils";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
} from "@/modules/wallet/nl-parser";
import {
  buildImportSourceRefId,
  parseBankSmsBatch,
  parseStatementCsv,
  type ParsedImportRow,
} from "@/modules/wallet/sms-csv-parser";
import type { Wallet, WalletTransaction } from "@/types/hisaab";

interface SmartImportSheetProps {
  open: boolean;
  onClose: () => void;
  wallets: Wallet[];
  defaultWalletId: string | null;
  existingTransactions: WalletTransaction[];
}

export function SmartImportSheet({
  open,
  onClose,
  wallets,
  defaultWalletId,
  existingTransactions,
}: SmartImportSheetProps) {
  const [mode, setMode] = useState<"sms" | "csv">("sms");
  const [walletId, setWalletId] = useState(
    defaultWalletId || wallets[0]?.id || ""
  );
  const [rawText, setRawText] = useState("");
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const effectiveWalletId = walletId || defaultWalletId || wallets[0]?.id || "";

  const existingRefSet = useMemo(() => {
    const set = new Set<string>();
    for (const tx of existingTransactions) {
      if (tx.sourceRefId) set.add(tx.sourceRefId);
    }
    return set;
  }, [existingTransactions]);

  const handleParse = (input: string, parseMode: "sms" | "csv" = mode) => {
    setRawText(input);
    setStatusMsg(null);
    const rows =
      parseMode === "sms"
        ? parseBankSmsBatch(input)
        : parseStatementCsv(input);
    setParsedRows(rows);

    // Pre-select only non-duplicate rows
    const nextSelected = new Set<string>();
    for (const r of rows) {
      const refId = buildImportSourceRefId(effectiveWalletId, r);
      if (!existingRefSet.has(refId)) {
        nextSelected.add(r.tempId);
      }
    }
    setSelectedIds(nextSelected);
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    setMode("csv");
    handleParse(text, "csv");
  };

  const toggleRow = (tempId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const updateRowCategory = (tempId: string, category: string) => {
    setParsedRows((prev) =>
      prev.map((r) => (r.tempId === tempId ? { ...r, category } : r))
    );
  };

  const handleImport = async () => {
    if (!effectiveWalletId) return;
    const toInsert = parsedRows.filter((r) => selectedIds.has(r.tempId));
    if (toInsert.length === 0) return;

    setImporting(true);
    try {
      const db = getLocalDb();
      let inserted = 0;
      await db.transaction("rw", [db.walletTransactions], async () => {
        for (const r of toInsert) {
          const sourceRefId = buildImportSourceRefId(effectiveWalletId, r);
          if (existingRefSet.has(sourceRefId)) continue;
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: effectiveWalletId,
            toWalletId: null,
            type: r.type,
            amount: r.amount,
            category: r.category,
            paymentMode: r.paymentMode,
            note: r.note,
            date: r.date,
            sourceRefId,
          });
          inserted += 1;
        }
      });

      setStatusMsg(`Imported ${inserted} transaction(s) cleanly.`);
      setRawText("");
      setParsedRows([]);
      setSelectedIds(new Set());
      setTimeout(() => {
        setStatusMsg(null);
        onClose();
      }, 900);
    } finally {
      setImporting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Smart Bank SMS & CSV Import"
      description="100% offline parser with automatic duplicate protection."
      className="md:max-w-2xl"
    >
      <div className="space-y-4">
        {/* Mode Switcher + Wallet Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas border border-border p-1">
            <button
              type="button"
              onClick={() => {
                setMode("sms");
                handleParse(rawText, "sms");
              }}
              className={cn(
                "min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer",
                mode === "sms"
                  ? "bg-accent text-accent-fg"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <MessageSquareText className="h-3.5 w-3.5" /> Bank / UPI SMS
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("csv");
                handleParse(rawText, "csv");
              }}
              className={cn(
                "min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer",
                mode === "csv"
                  ? "bg-accent text-accent-fg"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> CSV Statement
            </button>
          </div>

          <select
            value={effectiveWalletId}
            onChange={(e) => setWalletId(e.target.value)}
            className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs font-semibold text-ink"
          >
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                Import into: {w.name}
              </option>
            ))}
          </select>
        </div>

        {/* Input Area */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink-muted">
              {mode === "sms"
                ? "Paste 1 or more HDFC / SBI / ICICI / UPI SMS alerts"
                : "Paste CSV text or upload a .csv bank statement"}
            </span>
            {mode === "csv" && (
              <>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,.tsv,text/csv,text/plain"
                  onChange={(e) => void handleCsvFile(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="min-h-[32px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-accent flex items-center gap-1 cursor-pointer"
                >
                  <Import className="h-3.5 w-3.5" /> Import CSV
                </button>
              </>
            )}
          </div>

          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => handleParse(e.target.value)}
            placeholder={
              mode === "sms"
                ? "Example:\nRs.450.00 debited from A/c **1234 on 21-12-26 to VPA swiggy@axisbank (UPI Ref 63512345)\nA/c XX1234 credited with Rs 45,000.00 on 01-12-2026 via NEFT Salary"
                : "Date,Description,Debit,Credit\n2026-12-21,Swiggy Order,450.00,\n2026-12-01,Monthly Salary,,45000.00"
            }
            className="w-full rounded-xl bg-canvas border border-border px-3 py-2.5 text-xs font-mono text-ink resize-y"
          />
        </div>

        {/* Parsed Preview List */}
        {parsedRows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-ink">
                Detected {parsedRows.length} transaction
                {parsedRows.length === 1 ? "" : "s"} ({selectedIds.size}{" "}
                selected)
              </span>
            </div>

            <div className="max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-border divide-y divide-border/70">
              {parsedRows.map((row) => {
                const refId = buildImportSourceRefId(effectiveWalletId, row);
                const isDup = existingRefSet.has(refId);
                const checked = selectedIds.has(row.tempId);
                const cats =
                  row.type === "income"
                    ? INCOME_CATEGORIES
                    : EXPENSE_CATEGORIES;

                return (
                  <div
                    key={row.tempId}
                    className={cn(
                      "p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs",
                      isDup ? "bg-canvas/50 opacity-65" : "bg-surface"
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRow(row.tempId)}
                      className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer"
                    >
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-accent shrink-0" />
                      ) : (
                        <Square className="h-4 w-4 text-ink-muted shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate flex items-center gap-1.5">
                          <span>{row.note}</span>
                          {isDup && (
                            <span className="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[9px] font-bold uppercase">
                              Duplicate
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-ink-muted font-mono">
                          {formatDisplayDate(row.date)} · {row.paymentMode.toUpperCase()}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={row.category}
                        onChange={(e) =>
                          updateRowCategory(row.tempId, e.target.value)
                        }
                        className="min-h-[30px] rounded-lg bg-canvas border border-border px-2 text-[11px] text-ink"
                      >
                        {cats.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <PrivacyAmount
                        paise={row.type === "expense" ? -row.amount : row.amount}
                        showSign={row.type === "income"}
                        className={cn(
                          "font-bold text-xs min-w-[74px] text-right",
                          row.type === "income" ? "text-income" : "text-expense"
                        )}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {statusMsg && (
          <div className="rounded-xl bg-income/12 text-income px-3 py-2 text-xs font-semibold">
            {statusMsg}
          </div>
        )}

        {!importing && (selectedIds.size === 0 || !effectiveWalletId) && (
          <p className="text-xs text-ink-muted">
            {!effectiveWalletId
              ? "Select a destination wallet above to import."
              : parsedRows.length === 0
                ? "Paste bank/UPI SMS text or upload a CSV above to detect transactions."
                : "Select at least 1 detected transaction above to import."}
          </p>
        )}

        <button
          type="button"
          disabled={importing || selectedIds.size === 0 || !effectiveWalletId}
          onClick={() => void handleImport()}
          className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {importing
            ? "Importing..."
            : `Import ${selectedIds.size} Selected Entr${selectedIds.size === 1 ? "y" : "ies"}`}
        </button>
      </div>
    </BottomSheet>
  );
}
