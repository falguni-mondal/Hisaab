"use client";

import { useEffect, useMemo, useState } from "react";
import { QrCode } from "lucide-react";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import {
  buildUpiPaymentUri,
  computeInvoiceTotals,
  generateUpiQrDataUrl,
} from "@/modules/invoice/gst-engine";
import type {
  BusinessProfile,
  Invoice,
  InvoiceTemplateStyle,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

interface InvoicePreviewProps {
  invoice: Pick<
    Invoice,
    | "invoiceNumber"
    | "issueDate"
    | "dueDate"
    | "clientSnapshot"
    | "gstEnabled"
    | "items"
    | "notes"
  > & {
    paidAmount?: Paise;
    status?: Invoice["status"];
  };
  profile: BusinessProfile | null;
  style: InvoiceTemplateStyle;
  locale: NumberingLocale;
}

const FONT_STACK: Record<InvoiceTemplateStyle["fontFamily"], string> = {
  sans: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  serif: "Georgia, Cambria, 'Times New Roman', Times, serif",
  mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
};

export function InvoicePreview({
  invoice,
  profile,
  style,
  locale,
}: InvoicePreviewProps) {
  const totals = useMemo(
    () =>
      computeInvoiceTotals(
        invoice.items,
        invoice.gstEnabled,
        profile?.stateCode || "19",
        invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
      ),
    [
      invoice.items,
      invoice.gstEnabled,
      profile?.stateCode,
      invoice.clientSnapshot.stateCode,
    ]
  );

  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const payablePaise = Math.max(
    0,
    totals.grandTotal - (invoice.paidAmount ?? 0)
  );

  useEffect(() => {
    let cancelled = false;
    if (!style.showUpiQr || !profile?.upiId?.trim() || payablePaise <= 0) {
      setQrDataUrl(null);
      return;
    }
    const uri = buildUpiPaymentUri({
      upiId: profile.upiId,
      payeeName: profile.businessName || "Hisaab Merchant",
      amountPaise: payablePaise,
      note: `Invoice ${invoice.invoiceNumber || "INV"}`,
    });
    void generateUpiQrDataUrl(uri)
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    style.showUpiQr,
    profile?.upiId,
    profile?.businessName,
    payablePaise,
    invoice.invoiceNumber,
  ]);

  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const fontFamily = FONT_STACK[style.fontFamily];
  const isBanner = style.headerLayout === "banner";
  const isCentered = style.headerLayout === "centered";
  const isSidebar = style.headerLayout === "sidebar";
  const isSplit = style.headerLayout === "split";
  const docTitle =
    style.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const tableBorderColor =
    style.tableStyle === "bordered" ? "#CBD5E1" : "#E2E8F0";

  const invNo = invoice.invoiceNumber || "INV-001";
  const paidAmount = Math.min(invoice.paidAmount ?? 0, totals.grandTotal);
  const balanceDue = Math.max(0, totals.grandTotal - paidAmount);

  return (
    <div
      style={{ fontFamily }}
      className="relative w-full rounded-2xl bg-white text-[#132238] shadow-lg border border-slate-200/90 overflow-hidden text-[11px] leading-relaxed"
    >
      {/* Top Architectural Brand Bar (Split) */}
      {isSplit && (
        <div
          style={{
            background: `linear-gradient(90deg, ${style.primaryColor} 0%, ${style.accentColor} 100%)`,
          }}
          className="h-1.5 w-full"
        />
      )}

      {/* Full-Height Creative Studio Ribbon (Sidebar) */}
      {isSidebar && (
        <>
          <div
            style={{ backgroundColor: style.primaryColor }}
            className="absolute inset-y-0 left-0 w-2.5"
          />
          <div
            style={{ backgroundColor: style.accentColor }}
            className="absolute inset-y-0 left-2.5 w-[2px] opacity-80"
          />
        </>
      )}

      <div className={isSidebar ? "pl-3" : ""}>
        {/* ================= HEADER ================= */}
        {isBanner ? (
          <div
            style={{
              backgroundColor: style.primaryColor,
              borderBottom: `4px solid ${style.accentColor}`,
            }}
            className="px-6 py-5 text-white relative overflow-hidden"
          >
            {/* Subtle editorial geometric highlight */}
            <div
              className="pointer-events-none absolute -right-10 -top-12 h-36 w-36 rounded-full opacity-15"
              style={{ backgroundColor: "#FFFFFF" }}
            />
            <div className="relative grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-4">
              <div className="space-y-1 min-w-0">
                {style.showLogo && profile?.logoDataUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.logoDataUrl}
                    alt="Business logo"
                    className="h-10 max-w-[150px] object-contain mb-1.5 rounded bg-white/95 px-1.5 py-1"
                  />
                )}
                <div className="text-lg font-extrabold tracking-tight text-white leading-tight">
                  {profile?.businessName || "Your Business Name"}
                </div>
                {style.showGstin && profile?.gstin && (
                  <div className="text-[10px] font-mono text-white/90">
                    GSTIN: {profile.gstin}
                  </div>
                )}
                {profile?.address && (
                  <div className="text-[10px] text-white/80 max-w-md leading-snug">
                    {profile.address}
                  </div>
                )}
                {profile?.phone && (
                  <div className="text-[10px] text-white/80">
                    Ph: {profile.phone}
                  </div>
                )}
              </div>

              <div className="sm:text-right rounded-xl bg-white/12 border border-white/20 px-3.5 py-2.5 min-w-[168px] space-y-1">
                <div className="text-xs font-extrabold tracking-[0.14em] uppercase text-white">
                  {docTitle}
                </div>
                <div className="text-[11px] font-mono font-bold text-white/95">
                  # {invNo}
                </div>
                <div className="pt-1 border-t border-white/20 space-y-0.5 text-[10px] text-white/85 tabular-nums">
                  <div className="flex items-center justify-between gap-3">
                    <span className="opacity-80">Issued</span>
                    <span className="font-mono font-medium">
                      {invoice.issueDate}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="opacity-80">Due</span>
                    <span className="font-mono font-medium">
                      {invoice.dueDate}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : isCentered ? (
          <div
            style={{
              backgroundColor: style.surfaceTint,
              borderBottom: `1.5px solid ${style.primaryColor}35`,
            }}
            className="px-6 py-5 text-center space-y-3"
          >
            <div className="flex flex-col items-center gap-1">
              {style.showLogo && profile?.logoDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.logoDataUrl}
                  alt="Business logo"
                  className="h-10 max-w-[150px] object-contain mb-1"
                />
              )}
              <div
                style={{ color: style.primaryColor }}
                className="text-lg font-extrabold tracking-tight leading-tight"
              >
                {profile?.businessName || "Your Business Name"}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-[10px] text-slate-600">
                {style.showGstin && profile?.gstin && (
                  <span className="font-mono">GSTIN: {profile.gstin}</span>
                )}
                {profile?.phone && <span>Ph: {profile.phone}</span>}
              </div>
              {profile?.address && (
                <div className="text-[10px] text-slate-500 max-w-md">
                  {profile.address}
                </div>
              )}
            </div>

            {/* Decorative Editorial Divider + Document Title */}
            <div className="flex items-center justify-center gap-3">
              <div
                style={{ backgroundColor: `${style.primaryColor}45` }}
                className="h-[1px] flex-1 max-w-[90px]"
              />
              <span
                style={{ color: style.accentColor }}
                className="text-xs font-extrabold tracking-[0.2em] uppercase"
              >
                {docTitle}
              </span>
              <div
                style={{ backgroundColor: `${style.primaryColor}45` }}
                className="h-[1px] flex-1 max-w-[90px]"
              />
            </div>

            {/* Balanced 3-Column Metadata Strip */}
            <div
              style={{ borderColor: `${style.primaryColor}30` }}
              className="grid grid-cols-3 divide-x rounded-xl border bg-white/90 py-2 text-center tabular-nums"
            >
              <div className="px-2">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">
                  Invoice No.
                </div>
                <div className="text-[11px] font-mono font-bold text-slate-900 mt-0.5 truncate">
                  {invNo}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">
                  Issue Date
                </div>
                <div className="text-[11px] font-mono font-semibold text-slate-800 mt-0.5">
                  {invoice.issueDate}
                </div>
              </div>
              <div className="px-2">
                <div className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">
                  Due Date
                </div>
                <div className="text-[11px] font-mono font-semibold text-slate-800 mt-0.5">
                  {invoice.dueDate}
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* Split & Sidebar Architectural Header */
          <div
            style={{
              borderBottom: `1.5px solid ${style.primaryColor}30`,
            }}
            className="px-5 sm:px-6 py-5 grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-4"
          >
            <div className="space-y-1 min-w-0">
              {style.showLogo && profile?.logoDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.logoDataUrl}
                  alt="Business logo"
                  className="h-10 max-w-[150px] object-contain mb-1.5 rounded"
                />
              )}
              <div
                style={{ color: style.primaryColor }}
                className="text-lg font-extrabold tracking-tight leading-tight"
              >
                {profile?.businessName || "Your Business Name"}
              </div>
              {style.showGstin && profile?.gstin && (
                <div className="text-[10px] font-mono text-slate-600">
                  GSTIN: {profile.gstin}
                </div>
              )}
              {profile?.address && (
                <div className="text-[10px] text-slate-500 max-w-sm leading-snug">
                  {profile.address}
                </div>
              )}
              {profile?.phone && (
                <div className="text-[10px] text-slate-500">
                  Ph: {profile.phone}
                </div>
              )}
            </div>

            {/* Structured Right Metadata Card */}
            <div
              style={{
                backgroundColor: style.surfaceTint,
                borderColor: `${style.primaryColor}30`,
              }}
              className="rounded-xl border px-3.5 py-2.5 min-w-[176px] space-y-1.5"
            >
              <div
                style={{ color: style.accentColor }}
                className="text-xs font-extrabold tracking-[0.14em] uppercase sm:text-right"
              >
                {docTitle}
              </div>
              <div
                style={{ borderColor: `${style.primaryColor}25` }}
                className="pt-1.5 border-t space-y-1 text-[10px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Invoice #</span>
                  <span className="font-mono font-bold text-slate-900">
                    {invNo}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Issued</span>
                  <span className="font-mono text-slate-700">
                    {invoice.issueDate}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-slate-500">Due</span>
                  <span className="font-mono text-slate-700">
                    {invoice.dueDate}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= BODY ================= */}
        <div className="px-5 sm:px-6 py-5 space-y-5">
          {/* Structured Bill-To & Place-of-Supply Strip */}
          <div
            style={{
              backgroundColor: style.surfaceTint,
              borderColor: `${style.primaryColor}28`,
              borderLeft: isSidebar
                ? `3px solid ${style.primaryColor}`
                : undefined,
            }}
            className="rounded-xl border px-4 py-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <div
                style={{ color: style.primaryColor }}
                className="text-[9px] font-extrabold uppercase tracking-[0.14em]"
              >
                Billed To
              </div>
              <div className="font-bold text-xs text-slate-900">
                {invoice.clientSnapshot.name || "Client / Customer Name"}
              </div>
              {style.showGstin && invoice.clientSnapshot.gstin && (
                <div className="text-[10px] text-slate-600 font-mono">
                  GSTIN: {invoice.clientSnapshot.gstin}
                </div>
              )}
              {invoice.clientSnapshot.address && (
                <div className="text-[10px] text-slate-600 leading-snug">
                  {invoice.clientSnapshot.address}
                </div>
              )}
            </div>

            <div className="sm:text-right space-y-1 shrink-0">
              <div className="text-[9px] font-bold uppercase tracking-[0.12em] text-slate-400">
                Place of Supply
              </div>
              <div className="text-[11px] font-semibold text-slate-800">
                {invoice.clientSnapshot.stateName || "—"} (
                {invoice.clientSnapshot.stateCode || "—"})
              </div>
              {invoice.gstEnabled && (
                <div
                  style={{
                    color: style.primaryColor,
                    backgroundColor: "#FFFFFF",
                    borderColor: `${style.primaryColor}35`,
                  }}
                  className="inline-block rounded-full border px-2 py-0.5 text-[9px] font-bold"
                >
                  {totals.isInterState
                    ? "Inter-State · IGST"
                    : "Intra-State · CGST + SGST"}
                </div>
              )}
            </div>
          </div>

          {/* Items Table (Tabular Nums + Consistent Alignment) */}
          <div
            className="overflow-x-auto rounded-xl"
            style={{
              border:
                style.tableStyle === "bordered"
                  ? `1px solid ${tableBorderColor}`
                  : style.tableStyle === "minimal"
                    ? "none"
                    : `1px solid ${tableBorderColor}`,
            }}
          >
            <table className="w-full border-collapse text-[10.5px] tabular-nums">
              <thead>
                <tr
                  style={{
                    backgroundColor:
                      style.tableStyle === "minimal"
                        ? "transparent"
                        : style.tableStyle === "bold"
                          ? style.primaryColor
                          : style.accentColor,
                    color:
                      style.tableStyle === "minimal"
                        ? style.accentColor
                        : "#FFFFFF",
                    borderBottom:
                      style.tableStyle === "minimal"
                        ? `2px solid ${style.primaryColor}`
                        : undefined,
                  }}
                >
                  <th className="py-2.5 px-3 text-left font-bold tracking-wide uppercase text-[9.5px]">
                    Item &amp; Description
                  </th>
                  {style.showHsn && (
                    <th className="py-2.5 px-2 text-left font-bold tracking-wide uppercase text-[9.5px] whitespace-nowrap">
                      HSN/SAC
                    </th>
                  )}
                  <th className="py-2.5 px-2 text-right font-bold tracking-wide uppercase text-[9.5px] whitespace-nowrap">
                    Qty
                  </th>
                  <th className="py-2.5 px-2 text-right font-bold tracking-wide uppercase text-[9.5px] whitespace-nowrap">
                    Rate
                  </th>
                  {invoice.gstEnabled && (
                    <th className="py-2.5 px-2 text-right font-bold tracking-wide uppercase text-[9.5px] whitespace-nowrap">
                      GST
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-right font-bold tracking-wide uppercase text-[9.5px] whitespace-nowrap">
                    Amount
                  </th>
                </tr>
              </thead>
              <tbody>
                {totals.lines.map((l, idx) => (
                  <tr
                    key={l.item.id}
                    style={{
                      backgroundColor:
                        style.tableStyle === "striped" && idx % 2 === 1
                          ? style.surfaceTint
                          : "#FFFFFF",
                      borderBottom:
                        idx === totals.lines.length - 1
                          ? "none"
                          : `1px solid ${tableBorderColor}`,
                    }}
                  >
                    <td
                      className="py-2.5 px-3 font-medium text-slate-900 align-middle"
                      style={{
                        borderRight:
                          style.tableStyle === "bordered"
                            ? `1px solid ${tableBorderColor}`
                            : undefined,
                      }}
                    >
                      {l.item.name || "Untitled item"}
                    </td>
                    {style.showHsn && (
                      <td
                        className="py-2.5 px-2 font-mono text-slate-500 whitespace-nowrap align-middle"
                        style={{
                          borderRight:
                            style.tableStyle === "bordered"
                              ? `1px solid ${tableBorderColor}`
                              : undefined,
                        }}
                      >
                        {l.item.hsnSac || "—"}
                      </td>
                    )}
                    <td
                      className="py-2.5 px-2 text-right font-mono text-slate-700 whitespace-nowrap align-middle"
                      style={{
                        borderRight:
                          style.tableStyle === "bordered"
                            ? `1px solid ${tableBorderColor}`
                            : undefined,
                      }}
                    >
                      {l.item.quantity}
                    </td>
                    <td
                      className="py-2.5 px-2 text-right font-mono text-slate-700 whitespace-nowrap align-middle"
                      style={{
                        borderRight:
                          style.tableStyle === "bordered"
                            ? `1px solid ${tableBorderColor}`
                            : undefined,
                      }}
                    >
                      {fmt(l.item.unitPrice)}
                    </td>
                    {invoice.gstEnabled && (
                      <td
                        className="py-2.5 px-2 text-right font-mono text-slate-600 whitespace-nowrap align-middle"
                        style={{
                          borderRight:
                            style.tableStyle === "bordered"
                              ? `1px solid ${tableBorderColor}`
                              : undefined,
                        }}
                      >
                        {l.item.gstRate}%
                      </td>
                    )}
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900 whitespace-nowrap align-middle">
                      {fmt(l.lineTotalPaise)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer Grid: Left (UPI QR, Words, Bank, Notes) | Right (Totals Card + Signature) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch pt-1">
            <div className="space-y-3">
              {style.showUpiQr && profile?.upiId && (
                <div
                  style={{ borderColor: `${style.primaryColor}30` }}
                  className="flex items-center gap-3 rounded-xl border p-2.5 bg-slate-50/70"
                >
                  <div className="h-16 w-16 rounded-lg bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                    {qrDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={qrDataUrl}
                        alt="UPI Payment QR"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <QrCode
                        style={{ color: style.primaryColor }}
                        className="h-9 w-9"
                      />
                    )}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div
                      style={{ color: style.primaryColor }}
                      className="font-bold text-[10px] uppercase tracking-wider"
                    >
                      Scan &amp; Pay via UPI
                    </div>
                    <div className="text-[10.5px] text-slate-700 font-mono truncate">
                      {profile.upiId}
                    </div>
                    <div className="text-[9.5px] text-slate-500">
                      Instant payment · Zero fee
                    </div>
                  </div>
                </div>
              )}

              {style.showAmountInWords && (
                <div
                  style={{
                    borderLeft: `3px solid ${style.primaryColor}`,
                    backgroundColor: style.surfaceTint,
                  }}
                  className="rounded-r-lg px-3 py-2 text-[10px] text-slate-700"
                >
                  <div className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Amount in Words
                  </div>
                  <div className="font-semibold text-slate-800 mt-0.5">
                    {amountToIndianWords(totals.grandTotal)}
                  </div>
                </div>
              )}

              {style.showBankDetails && profile?.bankDetails?.trim() && (
                <div className="text-[10px] text-slate-600 whitespace-pre-line space-y-0.5">
                  <div
                    style={{ color: style.primaryColor }}
                    className="font-bold text-[9px] uppercase tracking-[0.12em]"
                  >
                    Bank Transfer Details
                  </div>
                  <div className="leading-snug">{profile.bankDetails.trim()}</div>
                </div>
              )}

              {style.showNotes && invoice.notes?.trim() && (
                <div className="text-[10px] text-slate-600 whitespace-pre-line space-y-0.5">
                  <div className="font-bold text-[9px] uppercase tracking-[0.12em] text-slate-400">
                    Notes &amp; Terms
                  </div>
                  <div className="leading-snug">{invoice.notes.trim()}</div>
                </div>
              )}
            </div>

            {/* Right Column: Totals Ledger Card + Bottom-Anchored Signature */}
            <div className="flex flex-col justify-between gap-4">
              <div
                style={{
                  borderColor: `${style.primaryColor}30`,
                }}
                className="rounded-xl border overflow-hidden tabular-nums"
              >
                <div
                  style={{ backgroundColor: style.surfaceTint }}
                  className="px-3.5 py-3 space-y-1.5 text-[11px]"
                >
                  <div className="flex items-center justify-between gap-3 text-slate-600">
                    <span>Taxable Subtotal</span>
                    <span className="font-mono font-medium text-slate-800 whitespace-nowrap">
                      {fmt(totals.subtotal)}
                    </span>
                  </div>
                  {invoice.gstEnabled && !totals.isInterState && (
                    <>
                      <div className="flex items-center justify-between gap-3 text-slate-600">
                        <span>CGST</span>
                        <span className="font-mono font-medium text-slate-800 whitespace-nowrap">
                          {fmt(totals.cgstTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-slate-600">
                        <span>SGST</span>
                        <span className="font-mono font-medium text-slate-800 whitespace-nowrap">
                          {fmt(totals.sgstTotal)}
                        </span>
                      </div>
                    </>
                  )}
                  {invoice.gstEnabled && totals.isInterState && (
                    <div className="flex items-center justify-between gap-3 text-slate-600">
                      <span>IGST</span>
                      <span className="font-mono font-medium text-slate-800 whitespace-nowrap">
                        {fmt(totals.igstTotal)}
                      </span>
                    </div>
                  )}
                  {paidAmount > 0 && (
                    <div className="flex items-center justify-between gap-3 text-emerald-700 pt-1 border-t border-slate-200/80">
                      <span>Amount Paid</span>
                      <span className="font-mono font-semibold whitespace-nowrap">
                        - {fmt(paidAmount)}
                      </span>
                    </div>
                  )}
                </div>

                {/* High-Contrast Grand Total Bar */}
                <div
                  style={{ backgroundColor: style.primaryColor }}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-white"
                >
                  <span className="text-[11px] font-bold uppercase tracking-wider">
                    {paidAmount > 0 && balanceDue > 0
                      ? "Balance Due"
                      : "Grand Total"}
                  </span>
                  <span className="font-mono text-sm font-extrabold whitespace-nowrap">
                    {fmt(
                      paidAmount > 0 && balanceDue > 0
                        ? balanceDue
                        : totals.grandTotal
                    )}
                  </span>
                </div>
              </div>

              {style.showSignature && profile?.signatureDataUrl && (
                <div className="flex flex-col items-end pt-2 mt-auto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.signatureDataUrl}
                    alt="Authorized signature"
                    className="h-10 max-w-[130px] object-contain mb-1"
                  />
                  <div className="text-[9.5px] font-semibold text-slate-500 border-t border-slate-300 pt-1 px-3">
                    Authorized Signatory
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Footer Tagline */}
          {style.footerNote?.trim() && (
            <div
              style={{ borderTop: `1px dashed ${style.primaryColor}35` }}
              className="pt-3 text-center text-[10px] text-slate-500"
            >
              {style.footerNote.trim()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
