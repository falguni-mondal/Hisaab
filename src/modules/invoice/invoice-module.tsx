"use client";

import { useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  Building2,
  CheckCircle2,
  FileCode2,
  FileText,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { createSyncMeta, getLocalDb, softDeleteRecord, touchSyncMeta } from "@/lib/dexie";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import { MoneyInput } from "@/components/ui/money-input";
import { PrivacyAmount } from "@/components/ui/privacy-amount";
import { SignaturePad } from "@/modules/invoice/signature-pad";
import {
  computeInvoiceTotals,
  INDIAN_STATES,
} from "@/modules/invoice/gst-engine";
import {
  exportInvoiceDocx,
  exportInvoicePdf,
  printInvoice,
} from "@/modules/invoice/invoice-exports";
import { amountToIndianWords } from "@/lib/money";
import { cn } from "@/lib/utils";
import type {
  Invoice,
  InvoiceLineItem,
  InvoiceStatus,
  Paise,
} from "@/types/hisaab";

const PROFILE_ID = "default-business-profile";

function makeBlankLine(): InvoiceLineItem {
  return {
    id: crypto.randomUUID(),
    name: "",
    hsnSac: "",
    quantity: 1,
    unitPrice: 0,
    discountPercent: 0,
    gstRate: 18,
  };
}

export function InvoiceModule() {
  const locale = useWorkspaceStore((s) => s.locale);

  const [profileOpen, setProfileOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [markPaidTarget, setMarkPaidTarget] = useState<Invoice | null>(null);
  const [markPaidWalletId, setMarkPaidWalletId] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  // Business Profile form
  const [bizName, setBizName] = useState("");
  const [bizGstin, setBizGstin] = useState("");
  const [bizState, setBizState] = useState("19");
  const [bizAddress, setBizAddress] = useState("");
  const [bizPhone, setBizPhone] = useState("");
  const [bizUpi, setBizUpi] = useState("");
  const [bizPrefix, setBizPrefix] = useState("HSB-");
  const [bizSig, setBizSig] = useState<string | null>(null);

  // Invoice Editor form
  const [invNumber, setInvNumber] = useState("HSB-1001");
  const [issueDate, setIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clientName, setClientName] = useState("");
  const [clientGstin, setClientGstin] = useState("");
  const [clientState, setClientState] = useState("19");
  const [clientAddress, setClientAddress] = useState("");
  const [gstEnabled, setGstEnabled] = useState(true);
  const [items, setItems] = useState<InvoiceLineItem[]>([makeBlankLine()]);
  const [notes, setNotes] = useState("");

  const profile =
    useLiveQuery(() => getLocalDb().businessProfiles.get(PROFILE_ID), []) ?? null;

  const invoices =
    useLiveQuery(
      () =>
        getLocalDb()
          .invoices.filter((i) => !i.deletedAt)
          .toArray()
          .then((list) => list.sort((a, b) => b.createdAt - a.createdAt)),
      []
    ) ?? [];

  const wallets =
    useLiveQuery(
      () =>
        getLocalDb()
          .wallets.filter((w) => !w.deletedAt && !w.archived)
          .toArray(),
      []
    ) ?? [];

  const liveTotals = computeInvoiceTotals(
    items,
    gstEnabled,
    profile?.stateCode || "19",
    clientState
  );

  const openProfileSheet = () => {
    setBizName(profile?.businessName || "");
    setBizGstin(profile?.gstin || "");
    setBizState(profile?.stateCode || "19");
    setBizAddress(profile?.address || "");
    setBizPhone(profile?.phone || "");
    setBizUpi(profile?.upiId || "");
    setBizPrefix(profile?.invoicePrefix || "HSB-");
    setBizSig(profile?.signatureDataUrl || null);
    setProfileOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const stateObj = INDIAN_STATES.find((s) => s.code === bizState);
    const db = getLocalDb();
    const existing = await db.businessProfiles.get(PROFILE_ID);

    if (existing) {
      await db.businessProfiles.update(PROFILE_ID, {
        businessName: bizName.trim(),
        gstin: bizGstin.trim().toUpperCase(),
        stateCode: bizState,
        stateName: stateObj?.name || "",
        address: bizAddress.trim(),
        phone: bizPhone.trim(),
        upiId: bizUpi.trim(),
        invoicePrefix: bizPrefix.trim() || "HSB-",
        signatureDataUrl: bizSig,
        ...touchSyncMeta(),
      });
    } else {
      await db.businessProfiles.put({
        ...createSyncMeta(),
        id: PROFILE_ID,
        businessName: bizName.trim(),
        gstin: bizGstin.trim().toUpperCase(),
        stateCode: bizState,
        stateName: stateObj?.name || "",
        address: bizAddress.trim(),
        phone: bizPhone.trim(),
        email: "",
        upiId: bizUpi.trim(),
        signatureDataUrl: bizSig,
        invoicePrefix: bizPrefix.trim() || "HSB-",
        nextInvoiceNumber: 1001,
      });
    }
    setProfileOpen(false);
  };

  const openNewInvoice = () => {
    const prefix = profile?.invoicePrefix || "HSB-";
    const nextNum = profile?.nextInvoiceNumber || 1001 + invoices.length;
    setInvNumber(`${prefix}${nextNum}`);
    setClientName("");
    setClientGstin("");
    setClientState(profile?.stateCode || "19");
    setClientAddress("");
    setItems([makeBlankLine()]);
    setNotes("");
    setEditorOpen(true);
  };

  const updateLine = (id: string, patch: Partial<InvoiceLineItem>) => {
    setItems((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const validItems = items.filter((i) => i.name.trim() && i.unitPrice > 0);
    if (!clientName.trim() || validItems.length === 0) return;

    const computed = computeInvoiceTotals(
      validItems,
      gstEnabled,
      profile?.stateCode || "19",
      clientState
    );
    const clientStateObj = INDIAN_STATES.find((s) => s.code === clientState);
    const db = getLocalDb();

    await db.transaction("rw", [db.invoices, db.businessProfiles], async () => {
      await db.invoices.put({
        ...createSyncMeta(),
        invoiceNumber: invNumber.trim(),
        issueDate,
        dueDate,
        clientSnapshot: {
          name: clientName.trim(),
          gstin: clientGstin.trim().toUpperCase(),
          stateCode: clientState,
          stateName: clientStateObj?.name || "",
          address: clientAddress.trim(),
          phone: "",
        },
        gstEnabled,
        items: validItems,
        subtotal: computed.subtotal,
        cgstTotal: computed.cgstTotal,
        sgstTotal: computed.sgstTotal,
        igstTotal: computed.igstTotal,
        grandTotal: computed.grandTotal,
        paidAmount: 0,
        status: "sent",
        notes: notes.trim(),
      });

      if (profile) {
        await db.businessProfiles.update(PROFILE_ID, {
          nextInvoiceNumber: (profile.nextInvoiceNumber || 1001) + 1,
          ...touchSyncMeta(),
        });
      }
    });

    setEditorOpen(false);
  };

  const handleConfirmMarkPaid = async () => {
    if (!markPaidTarget) return;
    const db = getLocalDb();
    const sourceRefId = `invoice-paid:${markPaidTarget.id}`;

    await db.transaction("rw", [db.invoices, db.walletTransactions], async () => {
      await db.invoices.update(markPaidTarget.id, {
        status: "paid" as InvoiceStatus,
        paidAmount: markPaidTarget.grandTotal,
        linkedWalletId: markPaidWalletId || null,
        ...touchSyncMeta(),
      });

      if (markPaidWalletId) {
        const alreadyLogged = await db.walletTransactions
          .where("sourceRefId")
          .equals(sourceRefId)
          .first();
        if (!alreadyLogged) {
          await db.walletTransactions.put({
            ...createSyncMeta(),
            walletId: markPaidWalletId,
            type: "income",
            amount: markPaidTarget.grandTotal,
            category: "Business",
            paymentMode: "upi",
            note: `Invoice ${markPaidTarget.invoiceNumber} — ${markPaidTarget.clientSnapshot.name}`,
            date: new Date().toISOString().slice(0, 10),
            sourceRefId,
          });
        }
      }
    });

    setMarkPaidTarget(null);
  };

  const runInvoiceAction = async (
    inv: Invoice,
    action: "pdf" | "docx" | "a4" | "58mm" | "80mm"
  ) => {
    setBusyId(inv.id);
    try {
      if (action === "pdf") await exportInvoicePdf(inv, profile, locale);
      if (action === "docx") await exportInvoiceDocx(inv, profile, locale);
      if (action === "a4" || action === "58mm" || action === "80mm") {
        await printInvoice(inv, profile, action, locale);
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-ink">
            Invoice Generator
          </h1>
          <p className="text-xs text-ink-muted">
            GST Auto-Engine · Scannable UPI QR · PDF, Word (.docx) &amp; Thermal Print
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={openProfileSheet}
            className="min-h-[42px] px-3 rounded-xl bg-surface border border-border text-xs font-semibold text-ink flex items-center gap-1.5 cursor-pointer"
          >
            <Building2 className="h-4 w-4 text-accent" />
            {profile?.businessName ? "Business Profile" : "Setup Business"}
          </button>
          <button
            type="button"
            onClick={openNewInvoice}
            className="min-h-[42px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Invoice
          </button>
        </div>
      </div>

      {/* Invoices List */}
      {invoices.length === 0 ? (
        <div className="rounded-2xl bg-surface border border-border p-8 text-center space-y-3">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-accent/15 text-accent flex items-center justify-center">
            <FileText className="h-6 w-6" />
          </div>
          <h2 className="font-display text-lg font-bold text-ink">
            Minutes-to-Ready GST &amp; UPI Invoices
          </h2>
          <p className="text-xs text-ink-muted max-w-md mx-auto">
            Set up your Business Profile (UPI ID + Digital Signature) once, then export crisp PDF, editable Word (.docx), or 58mm/80mm thermal receipts offline.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={openProfileSheet}
              className="min-h-[44px] px-4 rounded-xl bg-canvas border border-border text-xs font-semibold text-ink cursor-pointer"
            >
              1. Setup Profile &amp; UPI
            </button>
            <button
              type="button"
              onClick={openNewInvoice}
              className="min-h-[44px] px-4 rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
            >
              2. Create Invoice
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => {
            const isBusy = busyId === inv.id;
            return (
              <div
                key={inv.id}
                className="rounded-2xl bg-surface border border-border p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-accent">
                        {inv.invoiceNumber}
                      </span>
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-md text-[10px] font-bold uppercase",
                          inv.status === "paid"
                            ? "bg-income/15 text-income"
                            : inv.status === "overdue"
                              ? "bg-expense/15 text-expense"
                              : "bg-pending/15 text-pending"
                        )}
                      >
                        {inv.status}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-ink mt-1">
                      {inv.clientSnapshot.name}
                    </h3>
                    <p className="text-[11px] text-ink-muted">
                      Issued {inv.issueDate} · {inv.items.length} item(s) ·{" "}
                      {inv.gstEnabled ? "GST Enabled" : "Non-GST"}
                    </p>
                  </div>

                  <div className="text-right">
                    <PrivacyAmount
                      paise={inv.grandTotal}
                      className="text-lg font-bold text-ink block"
                    />
                    {inv.gstEnabled && (
                      <span className="text-[10px] text-ink-muted">
                        Tax:{" "}
                        <PrivacyAmount
                          paise={inv.cgstTotal + inv.sgstTotal + inv.igstTotal}
                        />
                      </span>
                    )}
                  </div>
                </div>

                {/* Export & Status Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "pdf")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="h-3.5 w-3.5 text-accent" /> PDF
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "docx")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-accent" /> Word (.docx)
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "a4")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" /> A4
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void runInvoiceAction(inv, "80mm")}
                      className="min-h-[34px] px-2.5 rounded-lg bg-canvas border border-border text-[11px] font-semibold text-ink cursor-pointer"
                    >
                      80mm
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {inv.status !== "paid" && (
                      <button
                        type="button"
                        onClick={() => {
                          setMarkPaidWalletId(wallets[0]?.id || "");
                          setMarkPaidTarget(inv);
                        }}
                        className="min-h-[34px] px-3 rounded-lg bg-income text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void softDeleteRecord(getLocalDb().invoices, inv.id)}
                      aria-label="Delete invoice"
                      className="p-1.5 text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Business Profile & Signature Sheet */}
      <BottomSheet
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title="Business Profile & Signature"
        description="Embedded automatically into PDF, Word (.docx), and UPI QR codes."
      >
        <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3.5">
          <input
            type="text"
            required
            value={bizName}
            onChange={(e) => setBizName(e.target.value)}
            placeholder="Business / Freelancer Name"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={bizGstin}
              onChange={(e) => setBizGstin(e.target.value)}
              placeholder="GSTIN (optional)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink uppercase"
            />
            <select
              value={bizState}
              onChange={(e) => setBizState(e.target.value)}
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={bizUpi}
              onChange={(e) => setBizUpi(e.target.value)}
              placeholder="UPI ID (for QR code)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
            <input
              type="text"
              value={bizPrefix}
              onChange={(e) => setBizPrefix(e.target.value)}
              placeholder="Prefix (e.g., HSB-)"
              className="min-h-[44px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
            />
          </div>
          <input
            type="tel"
            value={bizPhone}
            onChange={(e) => setBizPhone(e.target.value)}
            placeholder="Phone number"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />
          <input
            type="text"
            value={bizAddress}
            onChange={(e) => setBizAddress(e.target.value)}
            placeholder="Business address"
            className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />

          <SignaturePad valueDataUrl={bizSig} onChange={setBizSig} />

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            Save Business Profile
          </button>
        </form>
      </BottomSheet>

      {/* New Invoice Editor Sheet */}
      <BottomSheet
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title="Create Invoice"
        description={
          liveTotals.isInterState
            ? "Inter-State detected → IGST auto-applied"
            : "Intra-State detected → CGST + SGST auto-split"
        }
        className="md:max-w-2xl"
      >
        <form onSubmit={(e) => void handleSaveInvoice(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              required
              value={invNumber}
              onChange={(e) => setInvNumber(e.target.value)}
              placeholder="Invoice #"
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink"
            />
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            />
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              required
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Client / Customer Name"
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
            />
            <select
              value={clientState}
              onChange={(e) => setClientState(e.target.value)}
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-2.5 text-xs text-ink"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  Client State: {s.code} — {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={clientGstin}
              onChange={(e) => setClientGstin(e.target.value)}
              placeholder="Client GSTIN (optional)"
              className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 font-mono text-xs text-ink uppercase"
            />
            <label className="min-h-[42px] rounded-xl bg-canvas border border-border px-3 flex items-center justify-between text-xs font-semibold text-ink cursor-pointer">
              <span>Enable Indian GST</span>
              <input
                type="checkbox"
                checked={gstEnabled}
                onChange={(e) => setGstEnabled(e.target.checked)}
              />
            </label>
          </div>

          <input
            type="text"
            value={clientAddress}
            onChange={(e) => setClientAddress(e.target.value)}
            placeholder="Client billing address (optional)"
            className="w-full min-h-[42px] rounded-xl bg-canvas border border-border px-3 text-xs text-ink"
          />

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Line Items</span>
              <button
                type="button"
                onClick={() => setItems((prev) => [...prev, makeBlankLine()])}
                className="text-xs font-semibold text-accent flex items-center gap-1 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Row
              </button>
            </div>

            {items.map((line) => (
              <div
                key={line.id}
                className="rounded-xl bg-canvas border border-border p-3 space-y-2"
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={line.name}
                    onChange={(e) => updateLine(line.id, { name: e.target.value })}
                    placeholder="Item / Service description"
                    className="flex-1 min-h-[40px] rounded-lg bg-surface border border-border px-2.5 text-xs text-ink"
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) => prev.filter((i) => i.id !== line.id))
                      }
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center text-ink-muted hover:text-expense cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={line.hsnSac}
                    onChange={(e) => updateLine(line.id, { hsnSac: e.target.value })}
                    placeholder="HSN/SAC"
                    className="min-h-[40px] rounded-lg bg-surface border border-border px-2.5 font-mono text-xs text-ink"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={String(line.quantity)}
                    onChange={(e) =>
                      updateLine(line.id, {
                        quantity: Math.max(0, Number.parseFloat(e.target.value) || 0),
                      })
                    }
                    placeholder="Qty"
                    className="min-h-[40px] rounded-lg bg-surface border border-border px-2.5 font-mono text-xs text-ink"
                  />
                  <MoneyInput
                    valuePaise={line.unitPrice}
                    onChangePaise={(p: Paise) => updateLine(line.id, { unitPrice: p })}
                    placeholder="Rate"
                  />
                  <select
                    disabled={!gstEnabled}
                    value={line.gstRate}
                    onChange={(e) =>
                      updateLine(line.id, { gstRate: Number(e.target.value) })
                    }
                    className="min-h-[40px] rounded-lg bg-surface border border-border px-2 text-xs text-ink disabled:opacity-40"
                  >
                    {[0, 5, 12, 18, 28].map((r) => (
                      <option key={r} value={r}>
                        GST {r}%
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>

          {/* Live Totals Preview */}
          <div className="rounded-xl bg-canvas border border-border p-3.5 space-y-1 text-xs">
            <div className="flex justify-between text-ink-muted">
              <span>Subtotal</span>
              <PrivacyAmount paise={liveTotals.subtotal} />
            </div>
            {gstEnabled && !liveTotals.isInterState && (
              <>
                <div className="flex justify-between text-ink-muted">
                  <span>CGST</span>
                  <PrivacyAmount paise={liveTotals.cgstTotal} />
                </div>
                <div className="flex justify-between text-ink-muted">
                  <span>SGST</span>
                  <PrivacyAmount paise={liveTotals.sgstTotal} />
                </div>
              </>
            )}
            {gstEnabled && liveTotals.isInterState && (
              <div className="flex justify-between text-ink-muted">
                <span>IGST</span>
                <PrivacyAmount paise={liveTotals.igstTotal} />
              </div>
            )}
            <div className="flex justify-between font-bold text-sm text-ink pt-1.5 border-t border-border">
              <span>Grand Total</span>
              <PrivacyAmount paise={liveTotals.grandTotal} className="text-accent" />
            </div>
            <p className="text-[11px] text-ink-muted pt-1">
              {amountToIndianWords(liveTotals.grandTotal)}
            </p>
          </div>

          <button
            type="submit"
            className="w-full min-h-[48px] rounded-2xl bg-accent text-accent-fg font-display text-sm font-semibold cursor-pointer"
          >
            Save Invoice
          </button>
        </form>
      </BottomSheet>

      {/* Mark Paid -> Wallet Bridge Sheet */}
      <BottomSheet
        open={Boolean(markPaidTarget)}
        onClose={() => setMarkPaidTarget(null)}
        title="Mark Invoice Paid"
        description={
          markPaidTarget
            ? `${markPaidTarget.invoiceNumber} · ${markPaidTarget.clientSnapshot.name}`
            : undefined
        }
      >
        {markPaidTarget && (
          <div className="space-y-4">
            <div className="rounded-xl bg-canvas border border-border p-3.5 text-center">
              <p className="text-xs text-ink-muted">Invoice Amount</p>
              <PrivacyAmount
                paise={markPaidTarget.grandTotal}
                className="text-xl font-bold text-income mt-0.5"
              />
            </div>

            {wallets.length > 0 && (
              <label className="block space-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  Auto-log Income into Wallet
                </span>
                <select
                  value={markPaidWalletId}
                  onChange={(e) => setMarkPaidWalletId(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3 text-sm text-ink"
                >
                  <option value="">Don&apos;t log to Wallet</option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>
                      Credit Wallet: {w.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <button
              type="button"
              onClick={() => void handleConfirmMarkPaid()}
              className="w-full min-h-[48px] rounded-2xl bg-income text-white font-display text-sm font-semibold cursor-pointer"
            >
              Confirm Paid
            </button>
          </div>
        )}
      </BottomSheet>
    </section>
  );
}