"use client";

import { useMemo } from "react";
import { QrCode } from "lucide-react";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import { computeInvoiceTotals } from "@/modules/invoice/gst-engine";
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
  >;
  profile: BusinessProfile | null;
  style: InvoiceTemplateStyle;
  locale: NumberingLocale;
}

const FONT_STACK: Record<InvoiceTemplateStyle["fontFamily"], string> = {
  sans: "ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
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

  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const fontFamily = FONT_STACK[style.fontFamily];
  const isBanner = style.headerLayout === "banner";
  const isCentered = style.headerLayout === "centered";
  const isSidebar = style.headerLayout === "sidebar";
  const docTitle =
    style.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const tableBorderColor =
    style.tableStyle === "bordered" ? "#CBD5E1" : "#E5E7EB";

  return (
    <div
      style={{
        fontFamily,
        borderLeft: isSidebar ? `8px solid ${style.primaryColor}` : undefined,
      }}
      className="w-full rounded-2xl bg-white text-[#132238] shadow-md border border-slate-200 overflow-hidden text-[11px] leading-relaxed"
    >
      {/* Header */}
      <div
        style={{
          backgroundColor: isBanner ? style.primaryColor : "#FFFFFF",
          color: isBanner ? "#FFFFFF" : "#132238",
          borderBottom: isBanner ? "none" : `2px solid ${style.primaryColor}`,
        }}
        className={
          isCentered
            ? "px-5 py-5 text-center space-y-2"
            : "px-5 py-4 flex flex-wrap items-start justify-between gap-3"
        }
      >
        <div className={isCentered ? "flex flex-col items-center gap-1" : "space-y-0.5 max-w-[62%]"}>
          {style.showLogo && profile?.logoDataUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.logoDataUrl}
              alt="Business logo"
              className="h-9 max-w-[140px] object-contain mb-1 rounded"
            />
          )}
          <div
            style={{ color: isBanner ? "#FFFFFF" : style.primaryColor }}
            className="text-base font-bold tracking-tight"
          >
            {profile?.businessName || "Your Business Name"}
          </div>
          {style.showGstin && profile?.gstin && (
            <div className={isBanner ? "text-[10px] text-white/85" : "text-[10px] text-slate-500"}>
              GSTIN: {profile.gstin}
            </div>
          )}
          {profile?.address && (
            <div className={isBanner ? "text-[10px] text-white/80" : "text-[10px] text-slate-500"}>
              {profile.address}
            </div>
          )}
          {profile?.phone && (
            <div className={isBanner ? "text-[10px] text-white/80" : "text-[10px] text-slate-500"}>
              Ph: {profile.phone}
            </div>
          )}
        </div>

        <div className={isCentered ? "pt-1" : "text-right space-y-0.5"}>
          <div
            style={{ color: isBanner ? "#FFFFFF" : style.accentColor }}
            className="text-sm font-extrabold tracking-wider uppercase"
          >
            {docTitle}
          </div>
          <div className={isBanner ? "text-[10px] text-white/90 font-mono" : "text-[10px] text-slate-600 font-mono"}>
            # {invoice.invoiceNumber || "INV-001"}
          </div>
          <div className={isBanner ? "text-[10px] text-white/80" : "text-[10px] text-slate-500"}>
            Date: {invoice.issueDate} · Due: {invoice.dueDate}
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 space-y-4">
        {/* Bill To Card */}
        <div
          style={{
            backgroundColor: style.surfaceTint,
            borderColor: `${style.primaryColor}28`,
          }}
          className="rounded-xl border px-3.5 py-2.5 flex flex-wrap justify-between gap-2"
        >
          <div>
            <div
              style={{ color: style.primaryColor }}
              className="text-[9px] font-bold uppercase tracking-wider"
            >
              Bill To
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
              <div className="text-[10px] text-slate-600">
                {invoice.clientSnapshot.address}
              </div>
            )}
          </div>
          <div className="text-right text-[10px] text-slate-600">
            <div>
              State: {invoice.clientSnapshot.stateName || "-"} (
              {invoice.clientSnapshot.stateCode || "-"})
            </div>
            {invoice.gstEnabled && (
              <div
                style={{ color: style.primaryColor }}
                className="font-semibold mt-0.5"
              >
                {totals.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"}
              </div>
            )}
          </div>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto">
          <table
            className="w-full border-collapse text-[10px]"
            style={{
              border:
                style.tableStyle === "bordered"
                  ? `1px solid ${tableBorderColor}`
                  : undefined,
            }}
          >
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
                      ? `1.5px solid ${style.primaryColor}`
                      : undefined,
                }}
              >
                <th className="py-1.5 px-2 text-left font-bold">Description</th>
                {style.showHsn && (
                  <th className="py-1.5 px-1.5 text-left font-bold">HSN</th>
                )}
                <th className="py-1.5 px-1.5 text-right font-bold">Qty</th>
                <th className="py-1.5 px-1.5 text-right font-bold">Rate</th>
                {invoice.gstEnabled && (
                  <th className="py-1.5 px-1.5 text-right font-bold">GST</th>
                )}
                <th className="py-1.5 px-2 text-right font-bold">Total</th>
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
                    borderBottom: `1px solid ${tableBorderColor}`,
                  }}
                >
                  <td
                    className="py-1.5 px-2 font-medium text-slate-900"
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
                      className="py-1.5 px-1.5 font-mono text-slate-500"
                      style={{
                        borderRight:
                          style.tableStyle === "bordered"
                            ? `1px solid ${tableBorderColor}`
                            : undefined,
                      }}
                    >
                      {l.item.hsnSac || "-"}
                    </td>
                  )}
                  <td
                    className="py-1.5 px-1.5 text-right font-mono"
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
                    className="py-1.5 px-1.5 text-right font-mono"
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
                      className="py-1.5 px-1.5 text-right font-mono text-slate-600"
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
                  <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-900">
                    {fmt(l.lineTotalPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Grid: Left (UPI QR, Words, Bank, Notes) | Right (Totals + Signature) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-2.5">
            {style.showUpiQr && profile?.upiId && (
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200 p-2 bg-slate-50/70">
                <div
                  style={{ color: style.primaryColor }}
                  className="h-11 w-11 rounded-md bg-white border border-slate-200 flex items-center justify-center shrink-0"
                >
                  <QrCode className="h-7 w-7" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[10px] text-slate-800">
                    Scan &amp; Pay via UPI
                  </div>
                  <div className="text-[10px] text-slate-500 font-mono truncate">
                    {profile.upiId}
                  </div>
                </div>
              </div>
            )}

            {style.showAmountInWords && (
              <div className="text-[10px] text-slate-700">
                <span className="font-bold">In Words: </span>
                {amountToIndianWords(totals.grandTotal)}
              </div>
            )}

            {style.showBankDetails && profile?.bankDetails?.trim() && (
              <div className="text-[10px] text-slate-600 whitespace-pre-line">
                <div
                  style={{ color: style.primaryColor }}
                  className="font-bold text-[9px] uppercase tracking-wider"
                >
                  Bank Details
                </div>
                {profile.bankDetails.trim()}
              </div>
            )}

            {style.showNotes && invoice.notes?.trim() && (
              <div className="text-[10px] text-slate-600 whitespace-pre-line">
                <div className="font-bold text-[9px] uppercase tracking-wider text-slate-500">
                  Notes / Terms
                </div>
                {invoice.notes.trim()}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div
              style={{ backgroundColor: style.surfaceTint }}
              className="rounded-xl p-3 space-y-1 text-[11px]"
            >
              <div className="flex justify-between text-slate-600">
                <span>Taxable Subtotal</span>
                <span className="font-mono">{fmt(totals.subtotal)}</span>
              </div>
              {invoice.gstEnabled && !totals.isInterState && (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>CGST</span>
                    <span className="font-mono">{fmt(totals.cgstTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>SGST</span>
                    <span className="font-mono">{fmt(totals.sgstTotal)}</span>
                  </div>
                </>
              )}
              {invoice.gstEnabled && totals.isInterState && (
                <div className="flex justify-between text-slate-600">
                  <span>IGST</span>
                  <span className="font-mono">{fmt(totals.igstTotal)}</span>
                </div>
              )}
              <div
                style={{
                  borderTop: `1.5px solid ${style.primaryColor}`,
                  color: style.accentColor,
                }}
                className="flex justify-between font-extrabold text-xs pt-1.5 mt-1"
              >
                <span>Grand Total</span>
                <span className="font-mono" style={{ color: style.primaryColor }}>
                  {fmt(totals.grandTotal)}
                </span>
              </div>
            </div>

            {style.showSignature && profile?.signatureDataUrl && (
              <div className="flex flex-col items-end pt-1">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={profile.signatureDataUrl}
                  alt="Authorized signature"
                  className="h-9 max-w-[120px] object-contain"
                />
                <div className="text-[9px] text-slate-500 border-t border-slate-300 pt-0.5 px-2">
                  Authorized Signatory
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer Tagline */}
        {style.footerNote?.trim() && (
          <div
            style={{ borderTop: `1px dashed ${style.primaryColor}40` }}
            className="pt-2.5 text-center text-[10px] text-slate-500"
          >
            {style.footerNote.trim()}
          </div>
        )}
      </div>
    </div>
  );
}
