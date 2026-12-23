"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Filter,
  Layers,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  ScanLine,
  Share2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { QrScannerView } from "@/components/shell/qr-scanner-view";
import { getLocalDb } from "@/lib/dexie";
import { exportFile } from "@/lib/export-file";
import {
  applyQrDeltaMerge,
  buildQrDeltaPackage,
  decodeQrFrames,
  encodeQrDeltaTransfer,
  previewQrDeltaMerge,
  type EncodedQrTransfer,
  type InvoiceShareTarget,
  type QrFrame,
  type QrMergePreview,
  type QrMergeResult,
  type QrShareScope,
  type RowFilterMode,
} from "@/lib/qr-delta-engine";
import { formatCurrency } from "@/lib/money";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { cn, formatDisplayDateTime } from "@/lib/utils";
import type {
  CalcTape,
  ChandaBook,
  ChandaEntry,
  DebtContact,
  DebtEntry,
  Invoice,
  InvoiceClient,
  InvoiceProduct,
  ModuleId,
  Trip,
  TripExpense,
  Wallet,
  WalletTransaction,
} from "@/types/hisaab";

interface QrTransferSheetProps {
  open: boolean;
  onClose: () => void;
}

interface SelectableRowItem {
  id: string;
  title: string;
  meta: string;
}

const MODULE_OPTIONS: { id: ModuleId; label: string }[] = [
  { id: "chanda", label: "Books" },
  { id: "trip", label: "Trip Splitter" },
  { id: "debt", label: "Debt / Udhaar" },
  { id: "invoice", label: "Invoice" },
  { id: "wallet", label: "Wallet" },
  { id: "calculator", label: "Calculator" },
];

export function QrTransferSheet({ open, onClose }: QrTransferSheetProps) {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const activeBookId = useWorkspaceStore((s) => s.activeBookId);
  const activeTripId = useWorkspaceStore((s) => s.activeTripId);
  const activeWalletId = useWorkspaceStore((s) => s.activeWalletId);
  const locale = useWorkspaceStore((s) => s.locale);

  const [mode, setMode] = useState<"share" | "receive">("share");

  // Share configuration state
  const [selectedModule, setSelectedModule] = useState<ModuleId>(activeTab);
  const [selectedEntityId, setSelectedEntityId] = useState<string>("");
  const [invoiceTarget, setInvoiceTarget] =
    useState<InvoiceShareTarget>("invoices");
  const [rowFilter, setRowFilter] = useState<RowFilterMode>("all");
  const [sinceDate, setSinceDate] = useState<string>("");
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [includeMembers, setIncludeMembers] = useState(true);
  const [includeAuditLogs, setIncludeAuditLogs] = useState(false);
  const [includeKittyDeposits, setIncludeKittyDeposits] = useState(true);
  const [walletCategory, setWalletCategory] = useState("ALL");

  // Loaded entity catalogs from Dexie
  const [books, setBooks] = useState<ChandaBook[]>([]);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [contacts, setContacts] = useState<DebtContact[]>([]);
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [tapes, setTapes] = useState<CalcTape[]>([]);
  const [selectableRows, setSelectableRows] = useState<SelectableRowItem[]>([]);
  const [walletCategories, setWalletCategories] = useState<string[]>([]);

  // Generated QR state
  const [busyShare, setBusyShare] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [encodedTransfer, setEncodedTransfer] =
    useState<EncodedQrTransfer | null>(null);
  const [qrDataUrls, setQrDataUrls] = useState<string[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [fps, setFps] = useState<2 | 3 | 5>(3);
  const [copiedCode, setCopiedCode] = useState(false);

  // Receive / Merge state
  const [mergePreview, setMergePreview] = useState<QrMergePreview | null>(null);
  const [mergeResult, setMergeResult] = useState<QrMergeResult | null>(null);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [busyMerge, setBusyMerge] = useState(false);

  // Sync default module & load catalogs when opened
  useEffect(() => {
    if (!open) return;

    setSelectedModule(activeTab);
    setEncodedTransfer(null);
    setQrDataUrls([]);
    setShareError(null);
    setMergePreview(null);
    setMergeResult(null);
    setReceiveError(null);

    let cancelled = false;
    (async () => {
      try {
        const db = getLocalDb();
        const [b, t, c, w, tp] = await Promise.all([
          db.chandaBooks.filter((x) => x.deletedAt === null).toArray(),
          db.trips.filter((x) => x.deletedAt === null).toArray(),
          db.debtContacts.filter((x) => x.deletedAt === null).toArray(),
          db.wallets.filter((x) => x.deletedAt === null).toArray(),
          db.calcTapes.filter((x) => x.deletedAt === null).toArray(),
        ]);

        if (cancelled) return;
        setBooks(b.sort((x, y) => y.updatedAt - x.updatedAt));
        setTrips(t.sort((x, y) => y.updatedAt - x.updatedAt));
        setContacts(c.sort((x, y) => x.name.localeCompare(y.name)));
        setWallets(w.sort((x, y) => x.name.localeCompare(y.name)));
        setTapes(tp.sort((x, y) => y.updatedAt - x.updatedAt));
      } catch {
        // Ignore transient read errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, activeTab]);

  // Auto-select the active/first entity whenever module or catalogs change
  useEffect(() => {
    if (!open) return;
    setRowFilter("all");
    setSelectedRowIds([]);
    setWalletCategory("ALL");
    setEncodedTransfer(null);
    setQrDataUrls([]);
    setShareError(null);

    if (selectedModule === "chanda") {
      const preferred =
        books.find((b) => b.id === activeBookId)?.id ?? books[0]?.id ?? "";
      setSelectedEntityId(preferred);
    } else if (selectedModule === "trip") {
      const preferred =
        trips.find((t) => t.id === activeTripId)?.id ?? trips[0]?.id ?? "";
      setSelectedEntityId(preferred);
    } else if (selectedModule === "debt") {
      setSelectedEntityId(contacts[0]?.id ?? "");
    } else if (selectedModule === "wallet") {
      const preferred =
        wallets.find((w) => w.id === activeWalletId)?.id ?? wallets[0]?.id ?? "";
      setSelectedEntityId(preferred);
    } else if (selectedModule === "calculator") {
      setSelectedEntityId(tapes[0]?.id ?? "");
    } else {
      setSelectedEntityId("");
    }
  }, [
    open,
    selectedModule,
    books,
    trips,
    contacts,
    wallets,
    tapes,
    activeBookId,
    activeTripId,
    activeWalletId,
  ]);

  // Load row-level items for "Pick Specific Rows" & wallet categories
  useEffect(() => {
    if (!open || mode !== "share") return;
    let cancelled = false;

    (async () => {
      try {
        const db = getLocalDb();
        let rows: SelectableRowItem[] = [];

        if (selectedModule === "chanda" && selectedEntityId) {
          const entries: ChandaEntry[] = await db.chandaEntries
            .where("bookId")
            .equals(selectedEntityId)
            .filter((e) => e.deletedAt === null)
            .toArray();
          entries.sort((a, b) => a.serialNo - b.serialNo);
          rows = entries.map((e) => ({
            id: e.id,
            title: `#${e.serialNo} ${e.name}`,
            meta: `${formatCurrency(e.paidAmount, { locale })} · ${e.date}`,
          }));
        } else if (selectedModule === "trip" && selectedEntityId) {
          const expenses: TripExpense[] = await db.tripExpenses
            .where("tripId")
            .equals(selectedEntityId)
            .filter((e) => e.deletedAt === null)
            .toArray();
          expenses.sort((a, b) => b.date.localeCompare(a.date));
          rows = expenses.map((e) => ({
            id: e.id,
            title: e.title,
            meta: `${formatCurrency(e.totalAmount, { locale })} · ${e.date}`,
          }));
        } else if (selectedModule === "debt" && selectedEntityId) {
          const entries: DebtEntry[] = await db.debtEntries
            .where("contactId")
            .equals(selectedEntityId)
            .filter((e) => e.deletedAt === null)
            .toArray();
          entries.sort((a, b) => b.startDate.localeCompare(a.startDate));
          rows = entries.map((e) => ({
            id: e.id,
            title: `${
              e.direction === "receive" ? "To Receive" : "To Pay"
            } · ${formatCurrency(e.principalAmount, { locale })}`,
            meta: `${e.startDate}${e.note ? ` · ${e.note}` : ""}`,
          }));
        } else if (selectedModule === "invoice") {
          if (invoiceTarget === "invoices") {
            const invs: Invoice[] = await db.invoices
              .filter((i) => i.deletedAt === null)
              .toArray();
            invs.sort((a, b) => b.issueDate.localeCompare(a.issueDate));
            rows = invs.map((i) => ({
              id: i.id,
              title: `${i.invoiceNumber} · ${i.clientSnapshot.name}`,
              meta: `${formatCurrency(i.grandTotal, { locale })} · ${i.issueDate}`,
            }));
          } else if (invoiceTarget === "clients") {
            const cls: InvoiceClient[] = await db.clients
              .filter((c) => c.deletedAt === null)
              .toArray();
            rows = cls.map((c) => ({
              id: c.id,
              title: c.name,
              meta: c.gstin || c.phone || c.stateName,
            }));
          } else {
            const prods: InvoiceProduct[] = await db.products
              .filter((p) => p.deletedAt === null)
              .toArray();
            rows = prods.map((p) => ({
              id: p.id,
              title: p.name,
              meta: `${formatCurrency(p.unitPrice, { locale })} / ${p.unit}`,
            }));
          }
        } else if (selectedModule === "wallet" && selectedEntityId) {
          const txs: WalletTransaction[] = await db.walletTransactions
            .filter(
              (t) =>
                t.deletedAt === null &&
                (t.walletId === selectedEntityId || t.toWalletId === selectedEntityId)
            )
            .toArray();
          txs.sort((a, b) => b.date.localeCompare(a.date));
          const cats = Array.from(
            new Set(txs.map((t) => t.category).filter(Boolean))
          ).sort();
          if (!cancelled) setWalletCategories(cats);
          rows = txs.map((t) => ({
            id: t.id,
            title: `${t.category} · ${formatCurrency(t.amount, { locale })}`,
            meta: `${t.date}${t.note ? ` · ${t.note}` : ""}`,
          }));
        }

        if (!cancelled) {
          setSelectableRows(rows);
        }
      } catch {
        if (!cancelled) setSelectableRows([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, mode, selectedModule, selectedEntityId, invoiceTarget, locale]);

  // Multi-frame animated QR playback loop
  useEffect(() => {
    if (!open || mode !== "share" || !isPlaying || qrDataUrls.length <= 1) {
      return;
    }
    const intervalMs = Math.round(1000 / fps);
    const id = window.setInterval(() => {
      setFrameIndex((prev) => (prev + 1) % qrDataUrls.length);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [open, mode, isPlaying, fps, qrDataUrls.length]);

  const generateDisabledReason = useMemo(() => {
    if (selectedModule === "invoice") {
      if (rowFilter === "selected" && selectedRowIds.length === 0) {
        return "Select at least 1 invoice item to generate a QR code.";
      }
      if (selectableRows.length === 0) {
        return "No invoice records available to share yet.";
      }
      return null;
    }
    if (!selectedEntityId) {
      return "Select an item above to generate a QR transfer.";
    }
    if (rowFilter === "selected" && selectedRowIds.length === 0) {
      return "Pick at least 1 record above to include in this QR transfer.";
    }
    return null;
  }, [
    selectedModule,
    selectedEntityId,
    rowFilter,
    selectedRowIds.length,
    selectableRows.length,
  ]);

  const canGenerate = generateDisabledReason === null;

  const handleGenerateQr = async () => {
    setShareError(null);
    setBusyShare(true);

    try {
      let scope: QrShareScope;
      if (selectedModule === "chanda") {
        scope = {
          module: "chanda",
          bookId: selectedEntityId,
          rowFilter,
          sinceDate: sinceDate || undefined,
          selectedIds: selectedRowIds,
          includeMembers,
          includeAuditLogs,
        };
      } else if (selectedModule === "trip") {
        scope = {
          module: "trip",
          tripId: selectedEntityId,
          rowFilter,
          sinceDate: sinceDate || undefined,
          selectedIds: selectedRowIds,
          includeMembers,
          includeKittyDeposits,
        };
      } else if (selectedModule === "debt") {
        scope = {
          module: "debt",
          contactId: selectedEntityId,
          rowFilter,
          sinceDate: sinceDate || undefined,
          selectedIds: selectedRowIds,
        };
      } else if (selectedModule === "invoice") {
        scope = {
          module: "invoice",
          target: invoiceTarget,
          rowFilter,
          sinceDate: sinceDate || undefined,
          selectedIds: selectedRowIds,
        };
      } else if (selectedModule === "wallet") {
        scope = {
          module: "wallet",
          walletId: selectedEntityId,
          rowFilter,
          sinceDate: sinceDate || undefined,
          selectedIds: selectedRowIds,
          categoryFilter: walletCategory,
        };
      } else {
        scope = {
          module: "calculator",
          tapeId: selectedEntityId,
        };
      }

      const pkg = await buildQrDeltaPackage(scope);
      const transfer = await encodeQrDeltaTransfer(pkg);

      // Pure dark-on-white QR codes even in dark theme for maximum camera lock speed
      const urls = await Promise.all(
        transfer.frames.map((frame) =>
          QRCode.toDataURL(frame.raw, {
            errorCorrectionLevel:
              transfer.frames.length === 1 && frame.raw.length <= 450
                ? "M"
                : "L",
            margin: 2,
            width: 320,
            color: { dark: "#111111", light: "#FFFFFF" },
          })
        )
      );

      setEncodedTransfer(transfer);
      setQrDataUrls(urls);
      setFrameIndex(0);
      setIsPlaying(urls.length > 1);
      void triggerHaptic("light");
    } catch (err) {
      setShareError(
        err instanceof Error ? err.message : "Failed to generate QR transfer."
      );
    } finally {
      setBusyShare(false);
    }
  };

  const handleCopyCode = async () => {
    if (!encodedTransfer) return;
    try {
      await navigator.clipboard.writeText(encodedTransfer.transferCode);
      setCopiedCode(true);
      void triggerHaptic("light");
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setShareError("Clipboard permission denied.");
    }
  };

  const handleDownloadQrPng = async () => {
    const currentUrl = qrDataUrls[frameIndex];
    if (!currentUrl || !encodedTransfer) return;
    try {
      const res = await fetch(currentUrl);
      const blob = await res.blob();
      await exportFile({
        blob,
        filename: `hisaab-qr-${encodedTransfer.sessionId}-f${frameIndex + 1}.png`,
        mimeType: "image/png",
        title: `Hisaab QR Frame ${frameIndex + 1}`,
      });
    } catch {
      setShareError("Failed to save QR image.");
    }
  };

  const handleFramesCaptured = useCallback(async (frames: QrFrame[]) => {
    setReceiveError(null);
    setMergeResult(null);
    try {
      const pkg = await decodeQrFrames(frames);
      const preview = await previewQrDeltaMerge(pkg);
      setMergePreview(preview);
      void triggerHaptic("medium");
    } catch (err) {
      setReceiveError(
        err instanceof Error ? err.message : "Failed to decode QR transfer."
      );
    }
  }, []);

  const handleApplyMerge = async () => {
    if (!mergePreview) return;
    setBusyMerge(true);
    setReceiveError(null);
    try {
      const result = await applyQrDeltaMerge(mergePreview.pkg);
      setMergeResult(result);
      void triggerHaptic("medium");
    } catch (err) {
      setReceiveError(
        err instanceof Error ? err.message : "Failed to apply delta merge."
      );
    } finally {
      setBusyMerge(false);
    }
  };

  const toggleRowSelection = (id: string) => {
    setSelectedRowIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="QR Sync"
      description="Share or import data between nearby devices without internet."
    >
      <div className="space-y-4">
        {/* Top Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-canvas p-1">
          <button
            type="button"
            onClick={() => setMode("share")}
            className={cn(
              "min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              mode === "share"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Share2 className="h-4 w-4" />
            Share QR
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("receive");
              setMergePreview(null);
              setMergeResult(null);
              setReceiveError(null);
            }}
            className={cn(
              "min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
              mode === "receive"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <ScanLine className="h-4 w-4" />
            Scan & Merge
          </button>
        </div>

        {/* ========================= SHARE MODE ========================= */}
        {mode === "share" && (
          <div className="space-y-4">
            {/* Generated QR Display */}
            {encodedTransfer && qrDataUrls.length > 0 ? (
              <div className="rounded-2xl border border-border bg-canvas p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-accent uppercase tracking-wide">
                      Ready to Scan · {encodedTransfer.recordCount} records
                    </p>
                    <p className="text-[11px] text-ink-muted tabular-nums">
                      {(encodedTransfer.byteLength / 1024).toFixed(1)} KB{" "}
                      {encodedTransfer.compressed ? "(compressed)" : "(raw)"} ·{" "}
                      {encodedTransfer.frames.length} QR frame
                      {encodedTransfer.frames.length === 1 ? "" : "s"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEncodedTransfer(null);
                      setQrDataUrls([]);
                    }}
                    className="min-h-[36px] px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-ink hover:border-accent/50 cursor-pointer"
                  >
                    Change Scope
                  </button>
                </div>

                {/* High-Contrast QR Frame */}
                <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-3.5 shadow-inner">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrls[frameIndex]}
                    alt={`Hisaab QR transfer frame ${frameIndex + 1} of ${qrDataUrls.length}`}
                    className="w-60 h-60 sm:w-64 sm:h-64 object-contain"
                  />
                  {qrDataUrls.length > 1 && (
                    <span className="mt-1.5 text-[11px] font-bold text-neutral-700 tabular-nums">
                      Frame {frameIndex + 1} of {qrDataUrls.length}
                    </span>
                  )}
                </div>

                {/* Multi-Frame Playback Controls */}
                {qrDataUrls.length > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setFrameIndex(
                            (prev) =>
                              (prev - 1 + qrDataUrls.length) % qrDataUrls.length
                          );
                        }}
                        aria-label="Previous QR frame"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 cursor-pointer"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPlaying((p) => !p)}
                        className="min-h-[38px] px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-ink flex items-center gap-1.5 hover:border-accent/50 cursor-pointer"
                      >
                        {isPlaying ? (
                          <>
                            <Pause className="h-3.5 w-3.5" /> Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" /> Play
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsPlaying(false);
                          setFrameIndex(
                            (prev) => (prev + 1) % qrDataUrls.length
                          );
                        }}
                        aria-label="Next QR frame"
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 cursor-pointer"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        setFps((prev) => (prev === 2 ? 3 : prev === 3 ? 5 : 2))
                      }
                      className="min-h-[38px] px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-ink-muted hover:text-ink tabular-nums cursor-pointer"
                    >
                      {fps} fps
                    </button>
                  </div>
                )}

                {/* Copy Offline Code & Save QR PNG */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="min-h-[42px] px-3 rounded-xl border border-border bg-surface hover:border-accent/50 text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-4 w-4 text-credit" /> Copied Code
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-accent" /> Copy Code
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadQrPng}
                    className="min-h-[42px] px-3 rounded-xl border border-border bg-surface hover:border-accent/50 text-xs font-semibold text-ink flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="h-4 w-4 text-accent" /> Save Frame PNG
                  </button>
                </div>
              </div>
            ) : (
              /* Scope Builder Form */
              <div className="space-y-3.5">
                {/* 1. Module Picker */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5" /> 1. Choose Module
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {MODULE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedModule(opt.id)}
                        className={cn(
                          "min-h-[36px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
                          selectedModule === opt.id
                            ? "border-accent bg-accent/10 text-accent"
                            : "border-border bg-surface text-ink-muted hover:text-ink"
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Specific Entity Picker (Zero-Leak Isolation) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-ink-muted">
                    2. Select Specific Item (only this item is shared)
                  </label>

                  {selectedModule === "chanda" && (
                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      {books.length === 0 && (
                        <option value="">No books found</option>
                      )}
                      {books.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({b.year})
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedModule === "trip" && (
                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      {trips.length === 0 && (
                        <option value="">No trips found</option>
                      )}
                      {trips.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.startDate})
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedModule === "debt" && (
                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      {contacts.length === 0 && (
                        <option value="">No contacts found</option>
                      )}
                      {contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {c.phone ? ` (${c.phone})` : ""}
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedModule === "invoice" && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "invoices", label: "Invoices" },
                          { id: "clients", label: "Clients" },
                          { id: "products", label: "Products" },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setInvoiceTarget(t.id);
                            setSelectedRowIds([]);
                          }}
                          className={cn(
                            "min-h-[40px] rounded-xl border text-xs font-semibold cursor-pointer",
                            invoiceTarget === t.id
                              ? "border-accent bg-accent/10 text-accent"
                              : "border-border bg-surface text-ink-muted hover:text-ink"
                          )}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {selectedModule === "wallet" && (
                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      {wallets.length === 0 && (
                        <option value="">No wallets found</option>
                      )}
                      {wallets.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.type})
                        </option>
                      ))}
                    </select>
                  )}

                  {selectedModule === "calculator" && (
                    <select
                      value={selectedEntityId}
                      onChange={(e) => setSelectedEntityId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                    >
                      {tapes.length === 0 && (
                        <option value="">No saved paper tapes found</option>
                      )}
                      {tapes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.title} ({t.lines.length} lines)
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* 3. Granular Row Filter (all modules except calculator) */}
                {selectedModule !== "calculator" && (
                  <div className="space-y-2 rounded-2xl border border-border bg-canvas p-3">
                    <label className="text-xs font-semibold text-ink-muted flex items-center gap-1.5">
                      <Filter className="h-3.5 w-3.5" /> 3. Granular Slice Filter
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: "all", label: "All Rows" },
                          { id: "since", label: "Since Date" },
                          { id: "selected", label: "Pick Rows" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setRowFilter(f.id)}
                          disabled={
                            f.id === "since" &&
                            selectedModule === "invoice" &&
                            invoiceTarget !== "invoices"
                          }
                          className={cn(
                            "min-h-[38px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
                            rowFilter === f.id
                              ? "border-accent bg-accent text-accent-fg"
                              : "border-border bg-surface text-ink-muted hover:text-ink"
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {rowFilter === "since" && (
                      <div className="pt-1">
                        <input
                          type="date"
                          value={sinceDate}
                          onChange={(e) => setSinceDate(e.target.value)}
                          className="w-full min-h-[42px] rounded-xl border border-border bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none"
                        />
                      </div>
                    )}

                    {rowFilter === "selected" && (
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-ink-muted">
                          <span>
                            {selectedRowIds.length} of {selectableRows.length}{" "}
                            selected
                          </span>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedRowIds(
                                  selectableRows.map((r) => r.id)
                                )
                              }
                              className="text-accent font-semibold cursor-pointer"
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedRowIds([])}
                              className="text-ink-muted hover:text-ink cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        </div>
                        <div className="max-h-40 overflow-y-auto overscroll-contain space-y-1 pr-1">
                          {selectableRows.length === 0 ? (
                            <p className="text-xs text-ink-muted py-2 text-center">
                              No rows available to select.
                            </p>
                          ) : (
                            selectableRows.map((row) => {
                              const checked = selectedRowIds.includes(row.id);
                              return (
                                <label
                                  key={row.id}
                                  className={cn(
                                    "flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-xs cursor-pointer transition-colors",
                                    checked
                                      ? "border-accent bg-accent/10"
                                      : "border-border bg-surface"
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleRowSelection(row.id)}
                                    className="h-4 w-4 accent-[var(--color-accent)]"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <p className="font-semibold text-ink truncate">
                                      {row.title}
                                    </p>
                                    <p className="text-[11px] text-ink-muted truncate">
                                      {row.meta}
                                    </p>
                                  </div>
                                </label>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {/* Module-specific Toggles */}
                    {selectedModule === "chanda" && (
                      <div className="flex flex-wrap gap-3 pt-1 text-xs text-ink">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeMembers}
                            onChange={(e) =>
                              setIncludeMembers(e.target.checked)
                            }
                            className="h-4 w-4"
                          />
                          Include Members & Payments
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeAuditLogs}
                            onChange={(e) =>
                              setIncludeAuditLogs(e.target.checked)
                            }
                            className="h-4 w-4"
                          />
                          Include Audit Logs
                        </label>
                      </div>
                    )}

                    {selectedModule === "trip" && (
                      <div className="flex flex-wrap gap-3 pt-1 text-xs text-ink">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeMembers}
                            onChange={(e) =>
                              setIncludeMembers(e.target.checked)
                            }
                            className="h-4 w-4"
                          />
                          Include Members
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeKittyDeposits}
                            onChange={(e) =>
                              setIncludeKittyDeposits(e.target.checked)
                            }
                            className="h-4 w-4"
                          />
                          Include Kitty Deposits
                        </label>
                      </div>
                    )}

                    {selectedModule === "wallet" &&
                      walletCategories.length > 0 && (
                        <div className="pt-1">
                          <select
                            value={walletCategory}
                            onChange={(e) => setWalletCategory(e.target.value)}
                            className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs text-ink focus:border-accent focus:outline-none"
                          >
                            <option value="ALL">All Categories</option>
                            {walletCategories.map((cat) => (
                              <option key={cat} value={cat}>
                                Category: {cat}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                  </div>
                )}

                {shareError && (
                  <p className="rounded-xl border border-debit/30 bg-debit/10 px-3 py-2 text-xs text-debit">
                    {shareError}
                  </p>
                )}

                {generateDisabledReason && !busyShare && (
                  <p className="text-xs text-ink-muted">
                    {generateDisabledReason}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!canGenerate || busyShare}
                  onClick={() => void handleGenerateQr()}
                  className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity cursor-pointer"
                >
                  {busyShare ? (
                    <RefreshCw className="h-4 w-4 animate-spin" />
                  ) : (
                    <QrCode className="h-4 w-4" />
                  )}
                  {busyShare ? "Encoding Offline QR…" : "Generate Smart QR"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ========================= RECEIVE & MERGE MODE ========================= */}
        {mode === "receive" && (
          <div className="space-y-4">
            {!mergePreview ? (
              <>
                <QrScannerView
                  active={open && mode === "receive" && !mergePreview}
                  onComplete={(frames) => void handleFramesCaptured(frames)}
                />
                {receiveError && (
                  <p className="rounded-xl border border-debit/30 bg-debit/10 px-3 py-2 text-xs text-debit">
                    {receiveError}
                  </p>
                )}
              </>
            ) : (
              /* Live Delta Diff Preview & Merge Confirmation */
              <div className="rounded-2xl border border-border bg-canvas p-4 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center rounded-lg bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent uppercase">
                      {mergePreview.pkg.module}
                    </span>
                    <h3 className="mt-1 font-display text-base font-bold text-ink">
                      {mergePreview.pkg.title}
                    </h3>
                    <p className="text-xs text-ink-muted">
                      {mergePreview.pkg.subtitle} · Exported{" "}
                      {formatDisplayDateTime(mergePreview.pkg.exportedAt)}
                    </p>
                  </div>
                </div>

                {/* Diff KPI Strip */}
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-credit/30 bg-credit/10 p-2.5 text-center">
                    <p className="text-lg font-bold tabular-nums text-credit">
                      +{mergePreview.totalAdded}
                    </p>
                    <p className="text-[11px] font-medium text-ink-muted">New</p>
                  </div>
                  <div className="rounded-xl border border-accent/30 bg-accent/10 p-2.5 text-center">
                    <p className="text-lg font-bold tabular-nums text-accent">
                      {mergePreview.totalUpdated}
                    </p>
                    <p className="text-[11px] font-medium text-ink-muted">
                      Updated
                    </p>
                  </div>
                  <div className="rounded-xl border border-border bg-surface p-2.5 text-center">
                    <p className="text-lg font-bold tabular-nums text-ink-muted">
                      {mergePreview.totalUnchanged}
                    </p>
                    <p className="text-[11px] font-medium text-ink-muted">
                      Unchanged
                    </p>
                  </div>
                </div>

                {/* Per-Table Breakdown */}
                <div className="space-y-1.5">
                  {mergePreview.breakdown.map((row) => (
                    <div
                      key={row.table}
                      className="flex items-center justify-between rounded-xl border border-border bg-surface px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-ink">
                        {row.label}
                      </span>
                      <span className="tabular-nums text-ink-muted">
                        <span className="text-credit font-semibold">
                          +{row.added}
                        </span>{" "}
                        ·{" "}
                        <span className="text-accent font-semibold">
                          {row.updated} upd
                        </span>
                        {row.deleted > 0 && (
                          <>
                            {" "}
                            ·{" "}
                            <span className="text-debit font-semibold">
                              {row.deleted} del
                            </span>
                          </>
                        )}{" "}
                        · {row.unchanged} same
                      </span>
                    </div>
                  ))}
                </div>

                {receiveError && (
                  <p className="rounded-xl border border-debit/30 bg-debit/10 px-3 py-2 text-xs text-debit">
                    {receiveError}
                  </p>
                )}

                {mergeResult ? (
                  <div className="space-y-3">
                    <div className="flex items-start gap-2.5 rounded-xl border border-credit/40 bg-credit/10 p-3 text-xs text-ink">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-credit mt-0.5" />
                      <div>
                        <p className="font-semibold">Delta Merge Complete</p>
                        <p className="text-ink-muted mt-0.5">
                          Added {mergeResult.added}, updated{" "}
                          {mergeResult.updated}
                          {mergeResult.deleted > 0
                            ? `, removed ${mergeResult.deleted}`
                            : ""}
                          , and kept {mergeResult.unchanged} unchanged local
                          records.
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMergePreview(null);
                          setMergeResult(null);
                        }}
                        className="min-h-[42px] rounded-xl border border-border bg-surface text-xs font-semibold text-ink cursor-pointer"
                      >
                        Scan Another
                      </button>
                      <button
                        type="button"
                        onClick={onClose}
                        className="min-h-[42px] rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMergePreview(null);
                        setReceiveError(null);
                      }}
                      className="min-h-[44px] rounded-xl border border-border bg-surface text-xs font-semibold text-ink cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        busyMerge ||
                        mergePreview.totalAdded +
                          mergePreview.totalUpdated +
                          mergePreview.totalDeleted ===
                          0
                      }
                      onClick={() => void handleApplyMerge()}
                      className="min-h-[44px] rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busyMerge ? (
                        <RefreshCw className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      {mergePreview.totalAdded +
                        mergePreview.totalUpdated +
                        mergePreview.totalDeleted ===
                      0
                        ? "Already Up to Date"
                        : "Apply Delta Merge"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
