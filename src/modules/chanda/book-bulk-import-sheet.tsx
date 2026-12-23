"use client";

import { useMemo, useRef, useState } from "react";
import {
  CheckSquare,
  Download,
  FileSpreadsheet,
  Square,
  Import,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { createSyncMeta, getLocalDb } from "@/lib/dexie";
import { exportFile } from "@/lib/export-file";
import { rupeesToPaise } from "@/lib/money";
import { cn, formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import { generateNextReceiptNo } from "@/modules/chanda/book-config";
import { parseFlexibleDate } from "@/modules/wallet/sms-csv-parser";
import type {
  ChandaBook,
  ChandaEntry,
  Paise,
  PaymentMode,
} from "@/types/hisaab";

interface ParsedBookRow {
  tempId: string;
  name: string;
  phone: string;
  payToAmount: Paise;
  paidAmount: Paise;
  date: string;
  paymentMode: PaymentMode;
  note: string;
}

interface BookBulkImportSheetProps {
  open: boolean;
  onClose: () => void;
  book: ChandaBook;
  year: number;
  existingEntries: ChandaEntry[];
  collectorName: string;
  onLogAudit: (action: string, summary: string) => Promise<void>;
}

function splitDelimitedLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeMode(raw: string): PaymentMode {
  const m = raw.trim().toLowerCase();
  if (m === "upi" || m === "gpay" || m === "phonepe" || m === "paytm") return "upi";
  if (m === "bank" || m === "neft" || m === "imps" || m === "cheque") return "bank";
  if (m === "card") return "card";
  if (m === "cash") return "cash";
  return "cash";
}

function parseBookImportText(
  raw: string,
  defaultFee: Paise
): ParsedBookRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const today = getLocalIsoDate();
  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const firstCols = splitDelimitedLine(lines[0], delimiter);
  const lowerFirst = firstCols.map((c) => c.toLowerCase());

  const hasHeader = lowerFirst.some((h) =>
    [
      "name",
      "donor",
      "member",
      "flat",
      "tenant",
      "student",
      "pay to",
      "expected",
      "paid",
      "amount",
      "phone",
    ].some((k) => h.includes(k))
  );

  const findCol = (keywords: string[]) =>
    lowerFirst.findIndex((h) => keywords.some((k) => h.includes(k)));

  const nameIdx = hasHeader
    ? findCol(["name", "donor", "member", "flat", "tenant", "student", "person"])
    : 0;
  const phoneIdx = hasHeader ? findCol(["phone", "mobile", "contact"]) : -1;
  const payToIdx = hasHeader
    ? findCol(["pay to", "payto", "expected", "target", "fee", "due"])
    : -1;
  const paidIdx = hasHeader
    ? findCol(["paid", "received", "collected", "amount", "chanda"])
    : -1;
  const dateIdx = hasHeader ? findCol(["date"]) : -1;
  const modeIdx = hasHeader ? findCol(["mode", "method", "payment"]) : -1;
  const noteIdx = hasHeader ? findCol(["note", "remark", "comment"]) : -1;

  const startRow = hasHeader ? 1 : 0;
  const rows: ParsedBookRow[] = [];

  for (let i = startRow; i < lines.length; i++) {
    const cols = splitDelimitedLine(lines[i], delimiter);
    if (cols.length === 0) continue;

    // Strip leading serial number if user pasted "1. Ramesh Das" in a single-column list
    const rawName = (
      cols[nameIdx >= 0 ? nameIdx : 0] ?? ""
    )
      .replace(/^\d+[.)]\s*/, "")
      .trim();
    if (!rawName) continue;

    let phone = phoneIdx >= 0 ? (cols[phoneIdx] ?? "").trim() : "";
    let payToAmount: Paise = defaultFee;
    let paidAmount: Paise = 0;

    if (hasHeader) {
      if (payToIdx >= 0 && cols[payToIdx]) {
        payToAmount = Math.max(0, rupeesToPaise(cols[payToIdx]));
      }
      if (paidIdx >= 0 && cols[paidIdx]) {
        paidAmount = Math.max(0, rupeesToPaise(cols[paidIdx]));
      }
      if (payToIdx < 0 && paidAmount > 0 && payToAmount === 0) {
        payToAmount = paidAmount;
      }
    } else {
      // Headerless quick formats:
      // 1 col:  "Ramesh Das" -> payTo = defaultFee, paid = 0
      // 2 cols: "Ramesh Das, 500" -> payTo = 500, paid = 500
      // 3 cols: "Ramesh Das, 500, 300" -> payTo = 500, paid = 300
      // 4 cols: "Ramesh Das, 9876543210, 500, 500" -> phone, payTo, paid
      if (cols.length === 2) {
        const amt = Math.max(0, rupeesToPaise(cols[1]));
        payToAmount = amt || defaultFee;
        paidAmount = amt;
      } else if (cols.length === 3) {
        payToAmount = Math.max(0, rupeesToPaise(cols[1])) || defaultFee;
        paidAmount = Math.max(0, rupeesToPaise(cols[2]));
      } else if (cols.length >= 4) {
        phone = cols[1]?.trim() ?? "";
        payToAmount = Math.max(0, rupeesToPaise(cols[2])) || defaultFee;
        paidAmount = Math.max(0, rupeesToPaise(cols[3]));
      }
    }

    const date =
      (dateIdx >= 0 ? parseFlexibleDate(cols[dateIdx] ?? "") : null) ?? today;
    const paymentMode =
      modeIdx >= 0 ? normalizeMode(cols[modeIdx] ?? "") : "cash";
    const note = noteIdx >= 0 ? (cols[noteIdx] ?? "").trim() : "";

    rows.push({
      tempId: crypto.randomUUID(),
      name: rawName,
      phone,
      payToAmount,
      paidAmount,
      date,
      paymentMode,
      note,
    });
  }

  return rows;
}

export function BookBulkImportSheet({
  open,
  onClose,
  book,
  year,
  existingEntries,
  collectorName,
  onLogAudit,
}: BookBulkImportSheetProps) {
  const [rawText, setRawText] = useState("");
  const [rows, setRows] = useState<ParsedBookRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const existingNameSet = useMemo(
    () => new Set(existingEntries.map((e) => e.name.trim().toLowerCase())),
    [existingEntries]
  );

  const handleParse = (text: string) => {
    setRawText(text);
    setDoneMsg(null);
    setImportError(null);
    const parsed = parseBookImportText(text, book.defaultFee);
    setRows(parsed);

    const next = new Set<string>();
    for (const r of parsed) {
      if (!existingNameSet.has(r.name.trim().toLowerCase())) {
        next.add(r.tempId);
      }
    }
    setSelectedIds(next);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    handleParse(text);
  };

  const handleDownloadSample = async () => {
    const csv = [
      "Name,Phone,Pay To,Paid,Mode,Date,Note",
      `Subrata Roy,9830011223,500,500,upi,${year}-10-01,Block A`,
      `Ananya Sen,9830044556,500,250,cash,${year}-10-02,Partial`,
      `Debashis Pal,,500,0,cash,${year}-10-02,Pending`,
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    await exportFile({
      blob,
      filename: `hisaab-book-sample-${year}.csv`,
      mimeType: "text/csv",
      title: "Sample Book Import CSV",
    });
  };

  const toggleRow = (tempId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const handleImport = async () => {
    const toInsert = rows.filter((r) => selectedIds.has(r.tempId));
    if (toInsert.length === 0) return;

    setImporting(true);
    setImportError(null);
    try {
      const db = getLocalDb();
      let maxSerial = existingEntries.reduce(
        (acc, e) => Math.max(acc, e.serialNo || 0),
        0
      );
      const runningEntries = [...existingEntries];

      await db.transaction("rw", db.chandaEntries, async () => {
        for (const r of toInsert) {
          maxSerial += 1;
          const receiptNo = generateNextReceiptNo(
            { ...book, year },
            runningEntries
          );
          const entry: ChandaEntry = {
            ...createSyncMeta(),
            bookId: book.id,
            year,
            serialNo: maxSerial,
            name: r.name,
            phone: r.phone || undefined,
            payToAmount: r.payToAmount,
            paidAmount: r.paidAmount,
            date: r.date,
            receiptNo,
            paymentMode: r.paymentMode,
            collectorName: collectorName.trim() || "Committee",
            note: r.note,
          };
          await db.chandaEntries.add(entry);
          runningEntries.push(entry);
        }
      });

      await onLogAudit(
        "bulk_import",
        `Bulk imported ${toInsert.length} entries into ${book.title} (${year})`
      );

      setDoneMsg(`Imported ${toInsert.length} entries cleanly!`);
      setRawText("");
      setRows([]);
      setSelectedIds(new Set());
      setTimeout(() => {
        setDoneMsg(null);
        onClose();
      }, 850);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Failed to import entries."
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={`Bulk Import · ${book.title} (${year})`}
      description="Upload a CSV/TSV or paste directly from Excel, Google Sheets, or a WhatsApp name list."
      className="md:max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/plain"
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="min-h-[38px] px-3 rounded-xl bg-accent/12 text-accent text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Import className="h-3.5 w-3.5" /> Import CSV / TSV
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadSample()}
              className="min-h-[38px] px-3 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink-muted hover:text-ink flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Sample CSV
            </button>
          </div>
          <span className="text-[11px] text-ink-muted flex items-center gap-1">
            <FileSpreadsheet className="h-3.5 w-3.5 text-income" />
            100% Offline
          </span>
        </div>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => handleParse(e.target.value)}
          placeholder={
            "Paste from Excel / CSV or simple list:\nName,Phone,Pay To,Paid,Mode\nSubrata Roy,9830011223,500,500,upi\nAnanya Sen,,500,250,cash"
          }
          className="w-full rounded-xl bg-canvas border border-border px-3 py-2.5 text-xs font-mono text-ink resize-y"
        />

        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="text-xs font-bold text-ink">
              Parsed {rows.length} row{rows.length === 1 ? "" : "s"} (
              {selectedIds.size} selected)
            </div>
            <div className="max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-border divide-y divide-border/70">
              {rows.map((r) => {
                const isDup = existingNameSet.has(r.name.trim().toLowerCase());
                const checked = selectedIds.has(r.tempId);
                return (
                  <button
                    key={r.tempId}
                    type="button"
                    onClick={() => toggleRow(r.tempId)}
                    className={cn(
                      "w-full p-2.5 flex items-center justify-between gap-2 text-left text-xs cursor-pointer",
                      isDup ? "bg-canvas/50 opacity-70" : "bg-surface"
                    )}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {checked ? (
                        <CheckSquare className="h-4 w-4 text-accent shrink-0" />
                      ) : (
                        <Square className="h-4 w-4 text-ink-muted shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate flex items-center gap-1.5">
                          <span>{r.name}</span>
                          {isDup && (
                            <span className="px-1.5 py-0.5 rounded bg-warning/15 text-warning text-[9px] font-bold uppercase">
                              Exists
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-ink-muted font-mono">
                          {formatDisplayDate(r.date)} · {r.paymentMode.toUpperCase()}
                          {r.phone ? ` · ${r.phone}` : ""}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-income">
                        <PrivacyAmount paise={r.paidAmount} omitZeroPaise />
                      </div>
                      <div className="text-[10px] text-ink-muted">
                        Target <PrivacyAmount paise={r.payToAmount} omitZeroPaise />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {importError && (
          <div className="rounded-xl bg-expense/12 text-expense px-3 py-2 text-xs font-semibold">
            {importError}
          </div>
        )}

        {doneMsg && (
          <div className="rounded-xl bg-income/12 text-income px-3 py-2 text-xs font-semibold">
            {doneMsg}
          </div>
        )}

        {!importing && selectedIds.size === 0 && (
          <p className="text-xs text-ink-muted">
            {rows.length === 0
              ? "Paste CSV/text or upload a file above to preview entries."
              : "Select at least 1 row above to import."}
          </p>
        )}

        <button
          type="button"
          disabled={importing || selectedIds.size === 0}
          onClick={() => void handleImport()}
          className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {importing
            ? "Importing..."
            : `Import ${selectedIds.size} Entr${selectedIds.size === 1 ? "y" : "ies"}`}
        </button>
      </div>
    </BottomSheet>
  );
}
