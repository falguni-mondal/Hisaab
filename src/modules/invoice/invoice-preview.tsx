"use client";

import { useEffect, useMemo, useState } from "react";
import { QrCode } from "lucide-react";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";
import {
  buildUpiPaymentUri,
  computeInvoiceTotals,
  generateUpiQrDataUrl,
} from "@/modules/invoice/gst-engine";
import { normalizeInvoiceStyle } from "@/modules/invoice/invoice-templates";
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
    settlementWaiver?: Paise;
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

const RADIUS_MAP = {
  sharp: { outer: "4px", card: "2px", pill: "2px" },
  rounded: { outer: "14px", card: "10px", pill: "999px" },
  soft: { outer: "22px", card: "16px", pill: "999px" },
} as const;

export function InvoicePreview({
  invoice,
  profile,
  style: rawStyle,
  locale,
}: InvoicePreviewProps) {
  const style = useMemo(() => normalizeInvoiceStyle(rawStyle), [rawStyle]);

  const totals = useMemo(
    () =>
      computeInvoiceTotals(
        invoice.items,
        invoice.gstEnabled,
        profile?.stateCode || "19",
        invoice.clientSnapshot.stateCode || profile?.stateCode || "19",
        invoice.settlementWaiver ?? 0
      ),
    [
      invoice.items,
      invoice.gstEnabled,
      profile?.stateCode,
      invoice.clientSnapshot.stateCode,
      invoice.settlementWaiver,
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
  const rad = RADIUS_MAP[style.cornerStyle];

  const isFilled = style.headerVariant === "filled";
  const isOutlined = style.headerVariant === "outlined";
  const isTinted = style.headerVariant === "tinted";
  const isClean = style.headerVariant === "clean";

  const isCenter = style.headerAlign === "center";
  const isLeft = style.headerAlign === "left";
  const isSplit = style.headerAlign === "split";

  const hasTopBar = style.pageFrame === "top-bar";
  const hasRibbon = style.pageFrame === "ribbon";
  const hasEditorialBorder = style.pageFrame === "editorial-border";
  const hasCornerAccent = style.pageFrame === "corner-accent";

  const docTitle =
    style.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const tableBorderColor =
    style.tableStyle === "bordered" ? "#CBD5E1" : "#E2E8F0";

  const invNo = invoice.invoiceNumber || "INV-001";
  const paidAmount = Math.min(invoice.paidAmount ?? 0, totals.grandTotal);
  const balanceDue = Math.max(0, totals.grandTotal - paidAmount);
  const bizName = profile?.businessName || "Your Business Name";
  const monogram = bizName
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const logoEl =
    style.showLogo && profile?.logoDataUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.logoDataUrl}
        alt="Business logo"
        style={{
          borderRadius: style.logoBackdrop === "pill" ? rad.card : undefined,
        }}
        className={
          style.logoBackdrop === "pill"
            ? "h-11 max-w-[156px] object-contain bg-white/95 px-2.5 py-1.5 shadow-xs"
            : "h-11 max-w-[156px] object-contain bg-transparent"
        }
      />
    ) : null;

  const headerSurfaceStyle: React.CSSProperties = isFilled
    ? {
        backgroundColor: style.primaryColor,
        color: "#FFFFFF",
        borderBottom: `3.5px solid ${style.accentColor}`,
      }
    : isOutlined
      ? {
          backgroundColor: "#FFFFFF",
          color: "#132238",
          border: `1.5px solid ${style.primaryColor}`,
          borderRadius: rad.card,
        }
      : isTinted
        ? {
            backgroundColor: style.surfaceTint,
            color: "#132238",
            borderBottom: `1.5px solid ${style.primaryColor}35`,
          }
        : {
            backgroundColor: "#FFFFFF",
            color: "#132238",
            borderBottom: `1.5px solid ${style.primaryColor}40`,
          };

  const mutedHeaderClass = isFilled ? "text-white/80" : "text-slate-500";
  const titleColor = isFilled ? "#FFFFFF" : style.accentColor;
  const bizColor = isFilled ? "#FFFFFF" : style.primaryColor;

  return (
    <div
      style={{
        fontFamily,
        borderRadius: rad.outer,
      }}
      className="relative w-full bg-white text-[#132238] shadow-xl border border-slate-200/90 overflow-hidden text-[11px] leading-relaxed"
    >
      {/* Subtle Luxury Watermark */}
      {style.showWatermark && (
        <div
          aria-hidden="true"
          style={{ color: style.primaryColor }}
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden opacity-[0.04]"
        >
          <span className="text-[120px] font-black tracking-[0.2em] -rotate-12">
            {monogram || "HSB"}
          </span>
        </div>
      )}

      {/* Frame Motif: Top Dual-Tone Bar */}
      {hasTopBar && (
        <div
          style={{
            background: `linear-gradient(90deg, ${style.primaryColor} 0%, ${style.accentColor} 100%)`,
          }}
          className="h-1.5 w-full"
        />
      )}

      {/* Frame Motif: Full-Height Vertical Studio Ribbon */}
      {hasRibbon && (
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

      {/* Frame Motif: Geometric Corner Accent */}
      {hasCornerAccent && (
        <div
          aria-hidden="true"
          style={{
            background: `linear-gradient(135deg, transparent 50%, ${isFilled ? style.accentColor : style.primaryColor} 50%)`,
          }}
          className="pointer-events-none absolute top-0 right-0 h-11 w-11 opacity-85 z-10"
        />
      )}

      {/* Inner Wrapper (handles Ribbon offset & Editorial Double Frame) */}
      <div
        style={{
          border: hasEditorialBorder
            ? `3px double ${style.primaryColor}55`
            : undefined,
          borderRadius: hasEditorialBorder ? rad.card : undefined,
        }}
        className={
          hasEditorialBorder
            ? hasRibbon
              ? "m-3 ml-5 relative"
              : "m-3 relative"
            : hasRibbon
              ? "pl-3 relative"
              : "relative"
        }
      >
        {/* ================= HEADER ================= */}
        <div className={isOutlined ? "px-5 pt-5" : ""}>
          <div
            style={headerSurfaceStyle}
            className={
              isCenter
                ? "px-6 py-5 text-center space-y-3 relative overflow-hidden"
                : isLeft
                  ? "px-6 py-5 space-y-3.5 relative overflow-hidden"
                  : "px-6 py-5 grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-4 relative overflow-hidden"
            }
          >
            {/* Subtle radial highlight on Filled Hero */}
            {isFilled && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-12 -top-14 h-40 w-40 rounded-full opacity-12 bg-white"
              />
            )}

            {isCenter ? (
              /* ---- CENTERED EDITORIAL LETTERHEAD ---- */
              <>
                <div className="relative flex flex-col items-center gap-1">
                  {logoEl && <div className="mb-1">{logoEl}</div>}
                  <div
                    style={{ color: bizColor }}
                    className="text-lg font-extrabold tracking-tight leading-tight"
                  >
                    {bizName}
                  </div>
                  <div
                    className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[10px] ${mutedHeaderClass}`}
                  >
                    {style.showGstin && profile?.gstin && (
                      <span className="font-mono">GSTIN: {profile.gstin}</span>
                    )}
                    {profile?.phone && <span>Ph: {profile.phone}</span>}
                  </div>
                  {profile?.address && (
                    <div
                      className={`text-[10px] max-w-md ${mutedHeaderClass}`}
                    >
                      {profile.address}
                    </div>
                  )}
                </div>

                {/* Flanking Hairline Divider + Document Title */}
                <div className="relative flex items-center justify-center gap-3 pt-0.5">
                  <div
                    style={{
                      backgroundColor: isFilled
                        ? "rgba(255,255,255,0.4)"
                        : `${style.primaryColor}45`,
                    }}
                    className="h-[1px] flex-1 max-w-[84px]"
                  />
                  <span
                    style={{ color: titleColor }}
                    className="text-xs font-extrabold tracking-[0.22em] uppercase"
                  >
                    {docTitle}
                  </span>
                  <div
                    style={{
                      backgroundColor: isFilled
                        ? "rgba(255,255,255,0.4)"
                        : `${style.primaryColor}45`,
                    }}
                    className="h-[1px] flex-1 max-w-[84px]"
                  />
                </div>

                {/* Balanced 3-Column Metadata Strip */}
                <div
                  style={{
                    borderRadius: rad.card,
                    borderColor: isFilled
                      ? "rgba(255,255,255,0.24)"
                      : `${style.primaryColor}30`,
                    backgroundColor: isFilled
                      ? "rgba(255,255,255,0.12)"
                      : "#FFFFFF",
                  }}
                  className="relative grid grid-cols-3 divide-x divide-slate-200/40 border py-2 text-center tabular-nums"
                >
                  <div className="px-2">
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/70" : "text-slate-400"}`}
                    >
                      Invoice No.
                    </div>
                    <div
                      className={`text-[11px] font-mono font-bold mt-0.5 truncate ${isFilled ? "text-white" : "text-slate-900"}`}
                    >
                      {invNo}
                    </div>
                  </div>
                  <div className="px-2">
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/70" : "text-slate-400"}`}
                    >
                      Issue Date
                    </div>
                    <div
                      className={`text-[11px] font-mono font-semibold mt-0.5 ${isFilled ? "text-white" : "text-slate-800"}`}
                    >
                      {formatDisplayDate(invoice.issueDate)}
                    </div>
                  </div>
                  <div className="px-2">
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/70" : "text-slate-400"}`}
                    >
                      Due Date
                    </div>
                    <div
                      className={`text-[11px] font-mono font-semibold mt-0.5 ${isFilled ? "text-white" : "text-slate-800"}`}
                    >
                      {formatDisplayDate(invoice.dueDate)}
                    </div>
                  </div>
                </div>
              </>
            ) : isLeft ? (
              /* ---- LEFT-ALIGNED ARCHITECTURAL STACK (LINEAR / SWISS) ---- */
              <>
                <div className="relative flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    {logoEl}
                    <div className="min-w-0">
                      <div
                        style={{ color: bizColor }}
                        className="text-base font-extrabold tracking-tight leading-tight"
                      >
                        {bizName}
                      </div>
                      {style.showGstin && profile?.gstin && (
                        <div
                          className={`text-[10px] font-mono ${mutedHeaderClass}`}
                        >
                          GSTIN: {profile.gstin}
                        </div>
                      )}
                    </div>
                  </div>

                  <span
                    style={{
                      color: isFilled ? "#FFFFFF" : style.primaryColor,
                      borderColor: isFilled
                        ? "rgba(255,255,255,0.35)"
                        : `${style.primaryColor}40`,
                      borderRadius: rad.pill,
                    }}
                    className="border px-2.5 py-0.5 text-[9.5px] font-extrabold tracking-[0.16em] uppercase"
                  >
                    {docTitle}
                  </span>
                </div>

                {(profile?.address || profile?.phone) && (
                  <div
                    className={`relative text-[10px] leading-snug ${mutedHeaderClass}`}
                  >
                    {[profile?.address, profile?.phone ? `Ph: ${profile.phone}` : ""]
                      .filter(Boolean)
                      .join("  ·  ")}
                  </div>
                )}

                {/* Crisp Left-Aligned Metadata Strip */}
                <div
                  style={{
                    borderColor: isFilled
                      ? "rgba(255,255,255,0.22)"
                      : `${style.primaryColor}25`,
                  }}
                  className="relative flex flex-wrap items-center gap-x-6 gap-y-1.5 pt-2.5 border-t tabular-nums"
                >
                  <div>
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/65" : "text-slate-400"}`}
                    >
                      Invoice #
                    </div>
                    <div
                      className={`text-[11px] font-mono font-bold ${isFilled ? "text-white" : "text-slate-900"}`}
                    >
                      {invNo}
                    </div>
                  </div>
                  <div>
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/65" : "text-slate-400"}`}
                    >
                      Issued
                    </div>
                    <div
                      className={`text-[11px] font-mono ${isFilled ? "text-white/95" : "text-slate-800"}`}
                    >
                      {formatDisplayDate(invoice.issueDate)}
                    </div>
                  </div>
                  <div>
                    <div
                      className={`text-[8.5px] uppercase tracking-[0.14em] font-semibold ${isFilled ? "text-white/65" : "text-slate-400"}`}
                    >
                      Due Date
                    </div>
                    <div
                      className={`text-[11px] font-mono ${isFilled ? "text-white/95" : "text-slate-800"}`}
                    >
                      {formatDisplayDate(invoice.dueDate)}
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* ---- SPLIT SWISS GRID HEADER ---- */
              <>
                <div className="relative space-y-1 min-w-0">
                  {logoEl && <div className="mb-1.5">{logoEl}</div>}
                  <div
                    style={{ color: bizColor }}
                    className="text-lg font-extrabold tracking-tight leading-tight"
                  >
                    {bizName}
                  </div>
                  {style.showGstin && profile?.gstin && (
                    <div
                      className={`text-[10px] font-mono ${mutedHeaderClass}`}
                    >
                      GSTIN: {profile.gstin}
                    </div>
                  )}
                  {profile?.address && (
                    <div
                      className={`text-[10px] max-w-sm leading-snug ${mutedHeaderClass}`}
                    >
                      {profile.address}
                    </div>
                  )}
                  {profile?.phone && (
                    <div className={`text-[10px] ${mutedHeaderClass}`}>
                      Ph: {profile.phone}
                    </div>
                  )}
                </div>

                {/* Right Metadata Block */}
                <div
                  style={{
                    borderRadius: rad.card,
                    backgroundColor: isFilled
                      ? "rgba(255,255,255,0.12)"
                      : isClean
                        ? style.surfaceTint
                        : "#FFFFFF",
                    borderColor: isFilled
                      ? "rgba(255,255,255,0.22)"
                      : `${style.primaryColor}30`,
                  }}
                  className="relative border px-3.5 py-2.5 min-w-[176px] space-y-1.5"
                >
                  <div
                    style={{ color: titleColor }}
                    className="text-xs font-extrabold tracking-[0.15em] uppercase sm:text-right"
                  >
                    {docTitle}
                  </div>
                  <div
                    style={{
                      borderColor: isFilled
                        ? "rgba(255,255,255,0.22)"
                        : `${style.primaryColor}22`,
                    }}
                    className="pt-1.5 border-t space-y-1 text-[10px] tabular-nums"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <span
                        className={
                          isFilled ? "text-white/75" : "text-slate-500"
                        }
                      >
                        Invoice #
                      </span>
                      <span
                        className={`font-mono font-bold ${isFilled ? "text-white" : "text-slate-900"}`}
                      >
                        {invNo}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span
                        className={
                          isFilled ? "text-white/75" : "text-slate-500"
                        }
                      >
                        Issued
                      </span>
                      <span
                        className={`font-mono ${isFilled ? "text-white/95" : "text-slate-700"}`}
                      >
                        {formatDisplayDate(invoice.issueDate)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <span
                        className={
                          isFilled ? "text-white/75" : "text-slate-500"
                        }
                      >
                        Due
                      </span>
                      <span
                        className={`font-mono ${isFilled ? "text-white/95" : "text-slate-700"}`}
                      >
                        {formatDisplayDate(invoice.dueDate)}
                      </span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* ================= BODY ================= */}
        <div className="px-5 sm:px-6 py-5 space-y-5">
          {/* Structured Bill-To & Place-of-Supply Strip */}
          <div
            style={{
              backgroundColor: isClean && !hasRibbon ? "#FAFAFA" : style.surfaceTint,
              borderColor: `${style.primaryColor}28`,
              borderRadius: rad.card,
              borderLeft: hasRibbon
                ? `3px solid ${style.primaryColor}`
                : undefined,
            }}
            className="border px-4 py-3 grid grid-cols-1 sm:grid-cols-[1fr_auto] items-start gap-3"
          >
            <div className="space-y-0.5 min-w-0">
              <div
                style={{ color: style.primaryColor }}
                className="text-[9px] font-extrabold uppercase tracking-[0.15em]"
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
                    borderColor: `${style.primaryColor}38`,
                    borderRadius: rad.pill,
                  }}
                  className="inline-block border px-2 py-0.5 text-[9px] font-bold"
                >
                  {totals.isInterState
                    ? "Inter-State · IGST"
                    : "Intra-State · CGST + SGST"}
                </div>
              )}
            </div>
          </div>

          {/* Items Table */}
          <div
            className="overflow-x-auto"
            style={{
              borderRadius:
                style.tableStyle === "minimal" ? "0px" : rad.card,
              border:
                style.tableStyle === "minimal"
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
                  <th className="py-2.5 px-3 text-left font-bold tracking-wider uppercase text-[9px]">
                    Item &amp; Description
                  </th>
                  {style.showHsn && (
                    <th className="py-2.5 px-2 text-left font-bold tracking-wider uppercase text-[9px] whitespace-nowrap">
                      HSN/SAC
                    </th>
                  )}
                  <th className="py-2.5 px-2 text-right font-bold tracking-wider uppercase text-[9px] whitespace-nowrap">
                    Qty
                  </th>
                  <th className="py-2.5 px-2 text-right font-bold tracking-wider uppercase text-[9px] whitespace-nowrap">
                    Rate
                  </th>
                  {invoice.gstEnabled && (
                    <th className="py-2.5 px-2 text-right font-bold tracking-wider uppercase text-[9px] whitespace-nowrap">
                      GST
                    </th>
                  )}
                  <th className="py-2.5 px-3 text-right font-bold tracking-wider uppercase text-[9px] whitespace-nowrap">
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

          {/* Footer Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-stretch pt-1">
            <div className="space-y-3">
              {style.showUpiQr && profile?.upiId && (
                <div
                  style={{
                    borderColor: `${style.primaryColor}30`,
                    borderRadius: rad.card,
                  }}
                  className="flex items-center gap-3 border p-2.5 bg-slate-50/70"
                >
                  <div className="h-16 w-16 rounded-md bg-white border border-slate-200 p-1 flex items-center justify-center shrink-0 overflow-hidden">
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
                  className="rounded-r-md px-3 py-2 text-[10px] text-slate-700"
                >
                  <div className="text-[8.5px] font-bold uppercase tracking-wider text-slate-400">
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
                  <div className="leading-snug">
                    {profile.bankDetails.trim()}
                  </div>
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

            {/* Right Column: Totals Ledger + Bottom-Anchored Signature */}
            <div className="flex flex-col justify-between gap-4">
              {style.totalsStyle === "minimal" ? (
                <div className="space-y-1.5 text-[11px] tabular-nums">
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
                  {totals.settlementWaiver > 0 && (
                    <div className="flex items-center justify-between gap-3 text-amber-700">
                      <span>Settlement Waiver</span>
                      <span className="font-mono font-semibold whitespace-nowrap">
                        - {fmt(totals.settlementWaiver)}
                      </span>
                    </div>
                  )}
                  {paidAmount > 0 && (
                    <div className="flex items-center justify-between gap-3 text-emerald-700 pt-1 border-t border-slate-200">
                      <span>Amount Paid</span>
                      <span className="font-mono font-semibold whitespace-nowrap">
                        - {fmt(paidAmount)}
                      </span>
                    </div>
                  )}
                  <div
                    style={{
                      borderTop: `1.5px solid ${style.primaryColor}`,
                      borderBottom: `3px double ${style.primaryColor}`,
                    }}
                    className="py-2 mt-1.5 flex items-center justify-between gap-3"
                  >
                    <span
                      style={{ color: style.accentColor }}
                      className="text-[11px] font-extrabold uppercase tracking-wider"
                    >
                      {paidAmount > 0 && balanceDue > 0
                        ? "Balance Due"
                        : "Grand Total"}
                    </span>
                    <span
                      style={{ color: style.primaryColor }}
                      className="font-mono text-sm font-extrabold whitespace-nowrap"
                    >
                      {fmt(
                        paidAmount > 0 && balanceDue > 0
                          ? balanceDue
                          : totals.grandTotal
                      )}
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  style={{
                    borderColor:
                      style.totalsStyle === "outlined"
                        ? style.primaryColor
                        : `${style.primaryColor}30`,
                    borderWidth: style.totalsStyle === "outlined" ? "1.5px" : "1px",
                    borderRadius: rad.card,
                  }}
                  className="overflow-hidden tabular-nums"
                >
                  <div
                    style={{
                      backgroundColor:
                        style.totalsStyle === "outlined"
                          ? "#FFFFFF"
                          : style.surfaceTint,
                    }}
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
                    {totals.settlementWaiver > 0 && (
                      <div className="flex items-center justify-between gap-3 text-amber-700">
                        <span>Settlement Waiver</span>
                        <span className="font-mono font-semibold whitespace-nowrap">
                          - {fmt(totals.settlementWaiver)}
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

                  {style.totalsStyle === "outlined" ? (
                    <div
                      style={{
                        backgroundColor: style.surfaceTint,
                        borderTop: `1.5px solid ${style.primaryColor}`,
                      }}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <span
                        style={{ color: style.accentColor }}
                        className="text-[11px] font-extrabold uppercase tracking-wider"
                      >
                        {paidAmount > 0 && balanceDue > 0
                          ? "Balance Due"
                          : "Grand Total"}
                      </span>
                      <span
                        style={{ color: style.primaryColor }}
                        className="font-mono text-sm font-extrabold whitespace-nowrap"
                      >
                        {fmt(
                          paidAmount > 0 && balanceDue > 0
                            ? balanceDue
                            : totals.grandTotal
                        )}
                      </span>
                    </div>
                  ) : (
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
                  )}
                </div>
              )}

              {style.showSignature && profile?.signatureDataUrl && (
                <div className="flex flex-col items-end pt-2 mt-auto">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profile.signatureDataUrl}
                    alt="Authorized signature"
                    className="h-10 max-w-[130px] object-contain mb-1 bg-transparent"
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
