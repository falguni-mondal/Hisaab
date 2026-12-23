"use client";

import React from "react";
import { isCapacitorNative } from "@/lib/api-fetch";
import { exportFile } from "@/lib/export-file";
import { amountToIndianWords, formatCurrency, paiseToRupees } from "@/lib/money";
import { showToast } from "@/lib/ui-feedback";
import { formatDisplayDate } from "@/lib/utils";
import {
  buildUpiPaymentUri,
  computeInvoiceTotals,
  generateUpiQrDataUrl,
} from "@/modules/invoice/gst-engine";
import { resolveInvoiceStyle } from "@/modules/invoice/invoice-templates";
import type {
  BusinessProfile,
  Invoice,
  InvoiceTemplate,
  InvoiceTemplateStyle,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function stripHash(hex: string): string {
  return hex.replace(/^#/, "").trim() || "0D9488";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function resolveQr(
  invoice: Invoice,
  profile: BusinessProfile | null,
  showUpiQr: boolean
): Promise<string | null> {
  const payable = Math.max(0, invoice.grandTotal - (invoice.paidAmount ?? 0));
  if (!showUpiQr || !profile?.upiId?.trim() || payable <= 0) {
    return null;
  }
  const uri = buildUpiPaymentUri({
    upiId: profile.upiId,
    payeeName: profile.businessName || "Hisaab Merchant",
    amountPaise: payable,
    note: `Invoice ${invoice.invoiceNumber}`,
  });
  return generateUpiQrDataUrl(uri);
}

function pdfFontFamily(font: InvoiceTemplateStyle["fontFamily"]): string {
  if (font === "serif") return "Times-Roman";
  if (font === "mono") return "Courier";
  return "Helvetica";
}

function cssFontFamily(font: InvoiceTemplateStyle["fontFamily"]): string {
  if (font === "serif") return "Georgia, Cambria, 'Times New Roman', serif";
  if (font === "mono") return "ui-monospace, SFMono-Regular, Menlo, monospace";
  return "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
}

/** 1. Studio Vector PDF Invoice (Template-Aware: Logo, Colors, Layout, GST, UPI QR & Signature) */
export async function exportInvoicePdf(
  invoice: Invoice,
  profile: BusinessProfile | null,
  locale: NumberingLocale,
  customTemplates?: readonly InvoiceTemplate[]
): Promise<void> {
  const tpl = resolveInvoiceStyle(invoice, profile, customTemplates);
  const [{ Document, Page, Text, View, Image, StyleSheet, pdf }, qrDataUrl] =
    await Promise.all([
      import("@react-pdf/renderer"),
      resolveQr(invoice, profile, tpl.showUpiQr),
    ]);

  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19",
    invoice.settlementWaiver ?? 0
  );

  const fmt = (p: Paise) =>
    `Rs. ${formatCurrency(p, { locale, hideSymbol: true })}`;
  const isFilled = tpl.headerVariant === "filled";
  const isOutlined = tpl.headerVariant === "outlined";
  const isTinted = tpl.headerVariant === "tinted";
  const isClean = tpl.headerVariant === "clean";

  const isCenter = tpl.headerAlign === "center";
  const isLeft = tpl.headerAlign === "left";

  const hasTopBar = tpl.pageFrame === "top-bar";
  const hasRibbon = tpl.pageFrame === "ribbon";
  const hasEditorialBorder = tpl.pageFrame === "editorial-border";
  const hasCornerAccent = tpl.pageFrame === "corner-accent";

  const radCard =
    tpl.cornerStyle === "sharp" ? 2 : tpl.cornerStyle === "soft" ? 10 : 5;

  const docTitle =
    tpl.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const paidAmount = Math.min(invoice.paidAmount ?? 0, totals.grandTotal);
  const balanceDue = Math.max(0, totals.grandTotal - paidAmount);
  const bizNameText = profile?.businessName || "Hisaab Invoice";
  const monogram = bizNameText
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  const tableHeadBg =
    tpl.tableStyle === "minimal"
      ? "#FFFFFF"
      : tpl.tableStyle === "bold"
        ? tpl.primaryColor
        : tpl.accentColor;
  const tableHeadColor =
    tpl.tableStyle === "minimal" ? tpl.accentColor : "#FFFFFF";

  // Dynamic column widths when HSN or GST is hidden
  const showHsn = tpl.showHsn;
  const showGst = invoice.gstEnabled;
  const wHsn = showHsn ? 12 : 0;
  const wGst = showGst ? 9 : 0;
  const wQty = 9;
  const wRate = 17;
  const wTot = 19;
  const wItem = 100 - wHsn - wGst - wQty - wRate - wTot;

  const styles = StyleSheet.create({
    page: {
      padding: hasEditorialBorder ? 12 : 0,
      fontSize: 9,
      fontFamily: pdfFontFamily(tpl.fontFamily),
      color: "#132238",
      borderLeftWidth: hasRibbon ? 10 : 0,
      borderLeftColor: tpl.primaryColor,
      position: "relative",
    },
    editorialOuter: {
      flex: 1,
      borderWidth: 1,
      borderColor: tpl.primaryColor,
      borderRadius: radCard,
      overflow: "hidden",
      position: "relative",
    },
    watermark: {
      position: "absolute",
      top: "40%",
      left: 0,
      right: 0,
      textAlign: "center",
      fontSize: 74,
      fontWeight: "bold",
      color: tpl.primaryColor,
      opacity: 0.045,
      letterSpacing: 8,
    },
    topBar: {
      height: 5,
      backgroundColor: tpl.primaryColor,
    },
    cornerAccentBar: {
      height: 4,
      width: 64,
      backgroundColor: tpl.accentColor,
    },
    headerSurface: {
      backgroundColor: isFilled
        ? tpl.primaryColor
        : isTinted
          ? tpl.surfaceTint
          : "#FFFFFF",
      borderBottomWidth: isFilled ? 3.5 : isTinted ? 1 : isClean ? 1.5 : 1.5,
      borderBottomColor: isFilled
        ? tpl.accentColor
        : isTinted
          ? "#CBD5E1"
          : tpl.primaryColor,
      borderWidth: isOutlined ? 1.5 : 0,
      borderColor: isOutlined ? tpl.primaryColor : "transparent",
      borderRadius: isOutlined ? radCard : 0,
      marginHorizontal: isOutlined ? (hasRibbon ? 24 : 28) : isClean ? (hasRibbon ? 24 : 28) : 0,
      marginTop: isOutlined ? 18 : isClean ? 18 : 0,
      paddingVertical: isClean ? 12 : isOutlined ? 14 : 18,
      paddingHorizontal: isClean ? 0 : isOutlined ? 16 : 28,
    },
    bodyWrap: {
      paddingHorizontal: hasRibbon ? 24 : 28,
      paddingVertical: 18,
    },
    splitRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    metaCard: {
      backgroundColor: isFilled ? "rgba(255,255,255,0.14)" : isOutlined ? "#FFFFFF" : tpl.surfaceTint,
      borderWidth: 0.75,
      borderColor: isFilled ? "rgba(255,255,255,0.28)" : "#CBD5E1",
      borderRadius: radCard,
      paddingVertical: 8,
      paddingHorizontal: 10,
      minWidth: 162,
    },
    metaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 3,
    },
    stripRow: {
      flexDirection: "row",
      width: "100%",
      backgroundColor: isFilled ? "rgba(255,255,255,0.12)" : "#FFFFFF",
      borderWidth: 0.75,
      borderColor: isFilled ? "rgba(255,255,255,0.28)" : "#CBD5E1",
      borderRadius: radCard,
      paddingVertical: 6,
      marginTop: 10,
    },
    stripCell: {
      flex: 1,
      alignItems: isCenter ? "center" : "flex-start",
      paddingHorizontal: 8,
    },
    logoPillWrap: {
      backgroundColor: "#FFFFFF",
      paddingVertical: 3,
      paddingHorizontal: 7,
      borderRadius: radCard,
      alignSelf: isCenter ? "center" : "flex-start",
      marginBottom: 5,
    },
    logoImg: {
      maxWidth: 125,
      maxHeight: 40,
      objectFit: "contain",
      marginBottom: tpl.logoBackdrop === "pill" ? 0 : 5,
    },
    bizName: {
      fontSize: 16,
      fontWeight: "bold",
      color: isFilled ? "#FFFFFF" : tpl.primaryColor,
      textAlign: isCenter ? "center" : "left",
    },
    invBadge: {
      fontSize: 11,
      fontWeight: "bold",
      letterSpacing: 1.2,
      color: isFilled ? "#FFFFFF" : tpl.accentColor,
      textAlign: isCenter ? "center" : isLeft ? "left" : "right",
    },
    muted: {
      fontSize: 8,
      color: isFilled ? "#E2E8F0" : "#52627A",
      marginTop: 2,
      textAlign: isCenter ? "center" : "left",
    },
    mutedBody: { fontSize: 8, color: "#52627A", marginTop: 2 },
    billBox: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      backgroundColor: tpl.surfaceTint,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: radCard,
      marginBottom: 14,
      borderWidth: 0.75,
      borderColor: "#E2E8F0",
      borderLeftWidth: hasRibbon ? 3 : 0.75,
      borderLeftColor: hasRibbon ? tpl.primaryColor : "#E2E8F0",
    },
    tableWrap: {
      borderWidth: tpl.tableStyle === "minimal" ? 0 : 0.75,
      borderColor: tpl.tableStyle === "bordered" ? "#CBD5E1" : "#E2E8F0",
      borderRadius: tpl.tableStyle === "minimal" ? 0 : radCard,
      overflow: "hidden",
    },
    tableHead: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: tableHeadBg,
      color: tableHeadColor,
      paddingVertical: 7,
      paddingHorizontal: 8,
      fontSize: 8,
      fontWeight: "bold",
      borderBottomWidth: tpl.tableStyle === "minimal" ? 1.5 : 0,
      borderBottomColor: tpl.primaryColor,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      borderBottomWidth: 0.5,
      borderBottomColor: tpl.tableStyle === "bordered" ? "#CBD5E1" : "#E2E8F0",
      paddingVertical: 6,
      paddingHorizontal: 8,
    },
    rowStriped: {
      backgroundColor: tpl.surfaceTint,
    },
    cItem: { width: `${wItem}%`, paddingRight: 6 },
    cHsn: { width: `${wHsn}%`, paddingRight: 4 },
    cQty: { width: `${wQty}%`, textAlign: "right", paddingLeft: 4 },
    cRate: { width: `${wRate}%`, textAlign: "right", paddingLeft: 4 },
    cGst: { width: `${wGst}%`, textAlign: "right", paddingLeft: 4 },
    cTot: { width: `${wTot}%`, textAlign: "right", paddingLeft: 4, fontWeight: "bold" },
    footerGrid: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      marginTop: 16,
      gap: 16,
    },
    rightCol: {
      width: "46%",
      marginLeft: "auto",
    },
    totalsCard: {
      borderWidth: tpl.totalsStyle === "minimal" ? 0 : tpl.totalsStyle === "outlined" ? 1.25 : 0.75,
      borderColor: tpl.totalsStyle === "outlined" ? tpl.primaryColor : "#CBD5E1",
      borderRadius: tpl.totalsStyle === "minimal" ? 0 : radCard,
      overflow: "hidden",
    },
    totalsBody: {
      backgroundColor: tpl.totalsStyle === "filled" ? tpl.surfaceTint : "#FFFFFF",
      paddingVertical: tpl.totalsStyle === "minimal" ? 4 : 8,
      paddingHorizontal: tpl.totalsStyle === "minimal" ? 0 : 10,
    },
    totLine: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 4,
      fontSize: 8.5,
    },
    grandBar: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: tpl.totalsStyle === "filled" ? tpl.primaryColor : "#FFFFFF",
      color: tpl.totalsStyle === "filled" ? "#FFFFFF" : tpl.primaryColor,
      borderTopWidth: tpl.totalsStyle === "filled" ? 0 : 1.5,
      borderTopColor: tpl.primaryColor,
      paddingVertical: 8,
      paddingHorizontal: tpl.totalsStyle === "minimal" ? 0 : 10,
      fontSize: 10.5,
      fontWeight: "bold",
    },
    qrCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      borderWidth: 0.75,
      borderColor: "#CBD5E1",
      borderRadius: radCard,
      padding: 7,
      backgroundColor: "#F8FAFC",
    },
    qrImg: { width: 64, height: 64 },
    wordsBox: {
      marginTop: 8,
      paddingVertical: 6,
      paddingHorizontal: 8,
      backgroundColor: tpl.surfaceTint,
      borderLeftWidth: 2.5,
      borderLeftColor: tpl.primaryColor,
    },
    sigBlock: {
      marginTop: 18,
      alignItems: "flex-end",
    },
    sigImg: { width: 120, height: 36, objectFit: "contain", marginBottom: 3 },
    sigLabel: {
      fontSize: 8,
      color: "#64748B",
      borderTopWidth: 0.75,
      borderTopColor: "#CBD5E1",
      paddingTop: 3,
      paddingHorizontal: 8,
    },
    footerNote: {
      marginTop: 18,
      paddingTop: 8,
      borderTopWidth: 0.5,
      borderTopColor: "#CBD5E1",
      textAlign: "center",
      fontSize: 8,
      color: "#64748B",
    },
  });

  const logoNode =
    tpl.showLogo && profile?.logoDataUrl
      ? tpl.logoBackdrop === "pill"
        ? React.createElement(
            View,
            { style: styles.logoPillWrap },
            React.createElement(Image, {
              src: profile.logoDataUrl,
              style: styles.logoImg,
            })
          )
        : React.createElement(Image, {
            src: profile.logoDataUrl,
            style: styles.logoImg,
          })
      : null;

  const headerLeft = React.createElement(
    View,
    { style: { maxWidth: "58%" } },
    logoNode,
    React.createElement(Text, { style: styles.bizName }, bizNameText),
    tpl.showGstin && profile?.gstin
      ? React.createElement(Text, { style: styles.muted }, `GSTIN: ${profile.gstin}`)
      : null,
    profile?.address
      ? React.createElement(Text, { style: styles.muted }, profile.address)
      : null,
    profile?.phone
      ? React.createElement(Text, { style: styles.muted }, `Ph: ${profile.phone}`)
      : null
  );

  const headerRight = React.createElement(
    View,
    { style: styles.metaCard },
    React.createElement(Text, { style: styles.invBadge }, docTitle),
    React.createElement(
      View,
      {
        style: {
          borderTopWidth: 0.5,
          borderTopColor: isFilled ? "rgba(255,255,255,0.25)" : "#CBD5E1",
          marginTop: 5,
          paddingTop: 4,
        },
      },
      React.createElement(
        View,
        { style: styles.metaRow },
        React.createElement(Text, { style: styles.muted }, "Invoice #"),
        React.createElement(
          Text,
          { style: { fontSize: 8.5, fontWeight: "bold", color: isFilled ? "#FFFFFF" : "#0F172A" } },
          invoice.invoiceNumber
        )
      ),
      React.createElement(
        View,
        { style: styles.metaRow },
        React.createElement(Text, { style: styles.muted }, "Issued"),
        React.createElement(
          Text,
          { style: { fontSize: 8, color: isFilled ? "#FFFFFF" : "#334155" } },
          formatDisplayDate(invoice.issueDate)
        )
      ),
      React.createElement(
        View,
        { style: styles.metaRow },
        React.createElement(Text, { style: styles.muted }, "Due"),
        React.createElement(
          Text,
          { style: { fontSize: 8, color: isFilled ? "#FFFFFF" : "#334155" } },
          formatDisplayDate(invoice.dueDate)
        )
      )
    )
  );

  const metaStrip = React.createElement(
    View,
    { style: styles.stripRow },
    React.createElement(
      View,
      { style: styles.stripCell },
      React.createElement(
        Text,
        { style: { fontSize: 7, color: isFilled ? "rgba(255,255,255,0.72)" : "#94A3B8" } },
        "INVOICE NO."
      ),
      React.createElement(
        Text,
        { style: { fontSize: 9, fontWeight: "bold", marginTop: 2, color: isFilled ? "#FFFFFF" : "#0F172A" } },
        invoice.invoiceNumber
      )
    ),
    React.createElement(
      View,
      {
        style: [
          styles.stripCell,
          {
            borderLeftWidth: 0.5,
            borderRightWidth: 0.5,
            borderColor: isFilled ? "rgba(255,255,255,0.25)" : "#CBD5E1",
          },
        ],
      },
      React.createElement(
        Text,
        { style: { fontSize: 7, color: isFilled ? "rgba(255,255,255,0.72)" : "#94A3B8" } },
        "ISSUE DATE"
      ),
      React.createElement(
        Text,
        { style: { fontSize: 9, marginTop: 2, color: isFilled ? "#FFFFFF" : "#334155" } },
        formatDisplayDate(invoice.issueDate)
      )
    ),
    React.createElement(
      View,
      { style: styles.stripCell },
      React.createElement(
        Text,
        { style: { fontSize: 7, color: isFilled ? "rgba(255,255,255,0.72)" : "#94A3B8" } },
        "DUE DATE"
      ),
      React.createElement(
        Text,
        { style: { fontSize: 9, marginTop: 2, color: isFilled ? "#FFFFFF" : "#334155" } },
        formatDisplayDate(invoice.dueDate)
      )
    )
  );

  const headerSection = isCenter
    ? React.createElement(
        View,
        { style: [styles.headerSurface, { alignItems: "center" }] },
        logoNode,
        React.createElement(Text, { style: styles.bizName }, bizNameText),
        tpl.showGstin && profile?.gstin
          ? React.createElement(Text, { style: styles.muted }, `GSTIN: ${profile.gstin}`)
          : null,
        profile?.address
          ? React.createElement(Text, { style: styles.muted }, profile.address)
          : null,
        profile?.phone
          ? React.createElement(Text, { style: styles.muted }, `Ph: ${profile.phone}`)
          : null,
        React.createElement(Text, { style: [styles.invBadge, { marginTop: 8 }] }, docTitle),
        metaStrip
      )
    : isLeft
      ? React.createElement(
          View,
          { style: styles.headerSurface },
          logoNode,
          React.createElement(Text, { style: styles.invBadge }, docTitle),
          React.createElement(Text, { style: [styles.bizName, { marginTop: 3 }] }, bizNameText),
          tpl.showGstin && profile?.gstin
            ? React.createElement(Text, { style: styles.muted }, `GSTIN: ${profile.gstin}`)
            : null,
          profile?.address
            ? React.createElement(Text, { style: styles.muted }, profile.address)
            : null,
          profile?.phone
            ? React.createElement(Text, { style: styles.muted }, `Ph: ${profile.phone}`)
            : null,
          metaStrip
        )
      : React.createElement(
          View,
          { style: [styles.headerSurface, styles.splitRow] },
          headerLeft,
          headerRight
        );

  const pageInner = [
    hasTopBar ? React.createElement(View, { key: "tb", style: styles.topBar }) : null,
    hasCornerAccent ? React.createElement(View, { key: "ca", style: styles.cornerAccentBar }) : null,
    tpl.showWatermark && monogram
      ? React.createElement(Text, { key: "wm", style: styles.watermark }, monogram)
      : null,
    React.createElement(View, { key: "hdr" }, headerSection),
    React.createElement(
      View,
      { key: "body", style: styles.bodyWrap },
        React.createElement(
          View,
          { style: styles.billBox },
          React.createElement(
            View,
            { style: { width: "62%" } },
            React.createElement(
              Text,
              { style: { fontWeight: "bold", color: tpl.primaryColor, fontSize: 7.5, letterSpacing: 1, marginBottom: 3 } },
              "BILLED TO"
            ),
            React.createElement(
              Text,
              { style: { fontWeight: "bold", fontSize: 10.5, marginBottom: 2 } },
              invoice.clientSnapshot.name
            ),
            tpl.showGstin && invoice.clientSnapshot.gstin
              ? React.createElement(
                  Text,
                  { style: styles.mutedBody },
                  `GSTIN: ${invoice.clientSnapshot.gstin}`
                )
              : null,
            invoice.clientSnapshot.address
              ? React.createElement(
                  Text,
                  { style: styles.mutedBody },
                  invoice.clientSnapshot.address
                )
              : null
          ),
          React.createElement(
            View,
            { style: { width: "36%", alignItems: "flex-end" } },
            React.createElement(
              Text,
              { style: { fontSize: 7.5, fontWeight: "bold", color: "#94A3B8", letterSpacing: 0.8 } },
              "PLACE OF SUPPLY"
            ),
            React.createElement(
              Text,
              { style: { fontSize: 9, fontWeight: "bold", marginTop: 2, textAlign: "right" } },
              `${invoice.clientSnapshot.stateName || "-"} (${invoice.clientSnapshot.stateCode || "-"})`
            ),
            invoice.gstEnabled
              ? React.createElement(
                  Text,
                  { style: { fontSize: 7.5, fontWeight: "bold", color: tpl.primaryColor, marginTop: 4 } },
                  totals.isInterState ? "Inter-State (IGST)" : "Intra-State (CGST + SGST)"
                )
              : null
          )
        ),
        React.createElement(
          View,
          { style: styles.tableWrap },
          React.createElement(
            View,
            { style: styles.tableHead },
            React.createElement(Text, { style: styles.cItem }, "ITEM & DESCRIPTION"),
            showHsn ? React.createElement(Text, { style: styles.cHsn }, "HSN/SAC") : null,
            React.createElement(Text, { style: styles.cQty }, "QTY"),
            React.createElement(Text, { style: styles.cRate }, "RATE"),
            showGst ? React.createElement(Text, { style: styles.cGst }, "GST") : null,
            React.createElement(Text, { style: styles.cTot }, "AMOUNT")
          ),
          ...totals.lines.map((l, idx) =>
            React.createElement(
              View,
              {
                key: l.item.id,
                style:
                  tpl.tableStyle === "striped" && idx % 2 === 1
                    ? [styles.row, styles.rowStriped]
                    : styles.row,
              },
              React.createElement(Text, { style: styles.cItem }, l.item.name),
              showHsn
                ? React.createElement(Text, { style: styles.cHsn }, l.item.hsnSac || "-")
                : null,
              React.createElement(Text, { style: styles.cQty }, String(l.item.quantity)),
              React.createElement(Text, { style: styles.cRate }, fmt(l.item.unitPrice)),
              showGst
                ? React.createElement(Text, { style: styles.cGst }, `${l.item.gstRate}%`)
                : null,
              React.createElement(Text, { style: styles.cTot }, fmt(l.lineTotalPaise))
            )
          )
        ),
        React.createElement(
          View,
          { style: styles.footerGrid },
          React.createElement(
            View,
            { style: { width: "49%" } },
            qrDataUrl
              ? React.createElement(
                  View,
                  { style: styles.qrCard },
                  React.createElement(Image, { src: qrDataUrl, style: styles.qrImg }),
                  React.createElement(
                    View,
                    { style: { flex: 1 } },
                    React.createElement(
                      Text,
                      { style: { fontWeight: "bold", fontSize: 8.5, color: tpl.primaryColor } },
                      "SCAN & PAY VIA UPI"
                    ),
                    React.createElement(Text, { style: styles.mutedBody }, profile?.upiId || ""),
                    React.createElement(
                      Text,
                      { style: { fontSize: 7.5, color: "#94A3B8", marginTop: 2 } },
                      "Instant payment · Zero fee"
                    )
                  )
                )
              : null,
            tpl.showAmountInWords
              ? React.createElement(
                  View,
                  { style: styles.wordsBox },
                  React.createElement(
                    Text,
                    { style: { fontSize: 7, fontWeight: "bold", color: "#64748B" } },
                    "AMOUNT IN WORDS"
                  ),
                  React.createElement(
                    Text,
                    { style: { fontSize: 8.5, fontWeight: "bold", marginTop: 2 } },
                    amountToIndianWords(totals.grandTotal)
                  )
                )
              : null,
            tpl.showBankDetails && profile?.bankDetails?.trim()
              ? React.createElement(
                  View,
                  { style: { marginTop: 9 } },
                  React.createElement(
                    Text,
                    { style: { fontSize: 7.5, fontWeight: "bold", color: tpl.primaryColor, letterSpacing: 0.6 } },
                    "BANK TRANSFER DETAILS"
                  ),
                  React.createElement(
                    Text,
                    { style: styles.mutedBody },
                    profile.bankDetails.trim()
                  )
                )
              : null,
            tpl.showNotes && invoice.notes?.trim()
              ? React.createElement(
                  View,
                  { style: { marginTop: 9 } },
                  React.createElement(
                    Text,
                    { style: { fontSize: 7.5, fontWeight: "bold", color: "#64748B", letterSpacing: 0.6 } },
                    "NOTES & TERMS"
                  ),
                  React.createElement(Text, { style: styles.mutedBody }, invoice.notes.trim())
                )
              : null
          ),
          React.createElement(
            View,
            { style: styles.rightCol },
            React.createElement(
              View,
              { style: styles.totalsCard },
              React.createElement(
                View,
                { style: styles.totalsBody },
                React.createElement(
                  View,
                  { style: styles.totLine },
                  React.createElement(Text, { style: { color: "#475569" } }, "Taxable Subtotal"),
                  React.createElement(Text, { style: { fontWeight: "bold" } }, fmt(totals.subtotal))
                ),
                invoice.gstEnabled && !totals.isInterState
                  ? React.createElement(
                      View,
                      null,
                      React.createElement(
                        View,
                        { style: styles.totLine },
                        React.createElement(Text, { style: { color: "#475569" } }, "CGST"),
                        React.createElement(Text, null, fmt(totals.cgstTotal))
                      ),
                      React.createElement(
                        View,
                        { style: styles.totLine },
                        React.createElement(Text, { style: { color: "#475569" } }, "SGST"),
                        React.createElement(Text, null, fmt(totals.sgstTotal))
                      )
                    )
                  : null,
                invoice.gstEnabled && totals.isInterState
                  ? React.createElement(
                      View,
                      { style: styles.totLine },
                      React.createElement(Text, { style: { color: "#475569" } }, "IGST"),
                      React.createElement(Text, null, fmt(totals.igstTotal))
                    )
                  : null,
                totals.settlementWaiver > 0
                  ? React.createElement(
                      View,
                      { style: styles.totLine },
                      React.createElement(Text, { style: { color: "#B45309" } }, "Settlement Waiver"),
                      React.createElement(Text, { style: { color: "#B45309", fontWeight: "bold" } }, `- ${fmt(totals.settlementWaiver)}`)
                    )
                  : null,
                paidAmount > 0
                  ? React.createElement(
                      View,
                      { style: [styles.totLine, { marginTop: 2, paddingTop: 4, borderTopWidth: 0.5, borderTopColor: "#CBD5E1" }] },
                      React.createElement(Text, { style: { color: "#047857" } }, "Amount Paid"),
                      React.createElement(Text, { style: { color: "#047857", fontWeight: "bold" } }, `- ${fmt(paidAmount)}`)
                    )
                  : null
              ),
              React.createElement(
                View,
                { style: styles.grandBar },
                React.createElement(
                  Text,
                  null,
                  paidAmount > 0 && balanceDue > 0 ? "BALANCE DUE" : "GRAND TOTAL"
                ),
                React.createElement(
                  Text,
                  null,
                  fmt(paidAmount > 0 && balanceDue > 0 ? balanceDue : totals.grandTotal)
                )
              )
            ),
            tpl.showSignature && profile?.signatureDataUrl
              ? React.createElement(
                  View,
                  { style: styles.sigBlock },
                  React.createElement(Image, {
                    src: profile.signatureDataUrl,
                    style: styles.sigImg,
                  }),
                  React.createElement(Text, { style: styles.sigLabel }, "Authorized Signatory")
                )
              : null
          )
        ),
        tpl.footerNote?.trim()
          ? React.createElement(Text, { style: styles.footerNote }, tpl.footerNote.trim())
          : null
      )
  ];

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      hasEditorialBorder
        ? React.createElement(View, { style: styles.editorialOuter }, ...pageInner)
        : pageInner
    )
  );

  const blob = await pdf(doc).toBlob();
  await exportFile({
    blob,
    filename: `${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "")}.pdf`,
    mimeType: "application/pdf",
    title: `Invoice ${invoice.invoiceNumber}`,
  });
}

/** 2. Editable Microsoft Word (.docx) Export (Template-Aware Colors, Logo & Toggles) */
export async function exportInvoiceDocx(
  invoice: Invoice,
  profile: BusinessProfile | null,
  locale: NumberingLocale,
  customTemplates?: readonly InvoiceTemplate[]
): Promise<void> {
  const tpl = resolveInvoiceStyle(invoice, profile, customTemplates);
  const [docx, qrDataUrl] = await Promise.all([
    import("docx"),
    resolveQr(invoice, profile, tpl.showUpiQr),
  ]);

  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    Table,
    TableRow,
    TableCell,
    WidthType,
    ImageRun,
    AlignmentType,
    ShadingType,
  } = docx;

  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19",
    invoice.settlementWaiver ?? 0
  );
  const paidAmount = Math.min(invoice.paidAmount ?? 0, totals.grandTotal);
  const balanceDue = Math.max(0, totals.grandTotal - paidAmount);
  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const primaryHex = stripHash(tpl.primaryColor);
  const accentHex = stripHash(tpl.accentColor);
  const tintHex = stripHash(tpl.surfaceTint);
  const docTitle =
    tpl.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const headers = [
    "Item",
    ...(tpl.showHsn ? ["HSN"] : []),
    "Qty",
    "Rate",
    ...(invoice.gstEnabled ? ["GST"] : []),
    "Total",
  ];

  const tableRows = [
    new TableRow({
      children: headers.map(
        (h) =>
          new TableCell({
            shading: {
              type: ShadingType.CLEAR,
              fill: tpl.tableStyle === "bold" ? primaryHex : accentHex,
              color: "auto",
            },
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: h, bold: true, color: "FFFFFF" }),
                ],
              }),
            ],
          })
      ),
    }),
    ...totals.lines.map(
      (l, idx) =>
        new TableRow({
          children: [
            l.item.name,
            ...(tpl.showHsn ? [l.item.hsnSac || "-"] : []),
            String(l.item.quantity),
            fmt(l.item.unitPrice),
            ...(invoice.gstEnabled ? [`${l.item.gstRate}%`] : []),
            fmt(l.lineTotalPaise),
          ].map(
            (text) =>
              new TableCell({
                shading:
                  tpl.tableStyle === "striped" && idx % 2 === 1
                    ? {
                        type: ShadingType.CLEAR,
                        fill: tintHex,
                        color: "auto",
                      }
                    : undefined,
                children: [new Paragraph({ text })],
              })
          ),
        })
    ),
  ];

  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];

  if (tpl.showLogo && profile?.logoDataUrl) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new ImageRun({
            type: "png",
            data: dataUrlToUint8Array(profile.logoDataUrl),
            transformation: { width: 130, height: 48 },
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      children: [
        new TextRun({
          text: profile?.businessName || "Hisaab Invoice",
          bold: true,
          size: 32,
          color: primaryHex,
        }),
      ],
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${docTitle} #${invoice.invoiceNumber} · Date: ${formatDisplayDate(invoice.issueDate)} · Due: ${formatDisplayDate(invoice.dueDate)}`,
          bold: true,
          color: accentHex,
        }),
      ],
    })
  );

  if (tpl.showGstin && profile?.gstin) {
    children.push(new Paragraph({ text: `GSTIN: ${profile.gstin}` }));
  }

  children.push(
    new Paragraph({
      text: `Bill To: ${invoice.clientSnapshot.name}${tpl.showGstin && invoice.clientSnapshot.gstin ? ` (GSTIN: ${invoice.clientSnapshot.gstin})` : ""}`,
      spacing: { before: 160, after: 160 },
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: tableRows,
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 200 },
      children: [new TextRun({ text: `Subtotal: ${fmt(totals.subtotal)}` })],
    })
  );

  if (invoice.gstEnabled && !totals.isInterState) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        text: `CGST: ${fmt(totals.cgstTotal)} | SGST: ${fmt(totals.sgstTotal)}`,
      })
    );
  } else if (invoice.gstEnabled && totals.isInterState) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        text: `IGST: ${fmt(totals.igstTotal)}`,
      })
    );
  }

  if (totals.settlementWaiver > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `Settlement Waiver: - ${fmt(totals.settlementWaiver)}`,
            bold: true,
            color: "B45309",
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [
        new TextRun({
          text: `Grand Total: ${fmt(totals.grandTotal)}`,
          bold: true,
          size: 26,
          color: primaryHex,
        }),
      ],
    })
  );

  if (paidAmount > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text: `Amount Paid: - ${fmt(paidAmount)}`,
            bold: true,
            color: "047857",
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            text:
              balanceDue > 0
                ? `Balance Due: ${fmt(balanceDue)}`
                : "Balance Due: Paid in Full",
            bold: true,
            size: 24,
            color: balanceDue > 0 ? "E11D48" : "047857",
          }),
        ],
      })
    );
  }

  if (tpl.showAmountInWords) {
    children.push(
      new Paragraph({
        spacing: { before: 120 },
        children: [
          new TextRun({
            text: `Amount in Words: ${amountToIndianWords(totals.grandTotal)}`,
            italics: true,
          }),
        ],
      })
    );
  }

  if (tpl.showBankDetails && profile?.bankDetails?.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 140 },
        children: [
          new TextRun({ text: "Bank Details:\n", bold: true, color: primaryHex }),
          new TextRun({ text: profile.bankDetails.trim() }),
        ],
      })
    );
  }

  if (tpl.showNotes && invoice.notes?.trim()) {
    children.push(
      new Paragraph({
        spacing: { before: 120 },
        children: [
          new TextRun({ text: "Notes / Terms: ", bold: true }),
          new TextRun({ text: invoice.notes.trim() }),
        ],
      })
    );
  }

  if (qrDataUrl) {
    children.push(
      new Paragraph({
        spacing: { before: 200 },
        children: [
          new TextRun({ text: `Scan & Pay via UPI (${profile?.upiId})\n`, bold: true }),
          new ImageRun({
            type: "png",
            data: dataUrlToUint8Array(qrDataUrl),
            transformation: { width: 110, height: 110 },
          }),
        ],
      })
    );
  }

  if (tpl.showSignature && profile?.signatureDataUrl) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 200 },
        children: [
          new ImageRun({
            type: "png",
            data: dataUrlToUint8Array(profile.signatureDataUrl),
            transformation: { width: 140, height: 42 },
          }),
        ],
      })
    );
  }

  if (tpl.footerNote?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 240 },
        children: [new TextRun({ text: tpl.footerNote.trim(), color: "64748B", size: 18 })],
      })
    );
  }

  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  await exportFile({
    blob,
    filename: `${invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, "")}.docx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    title: `Invoice ${invoice.invoiceNumber} (Word)`,
  });
}

/** 3. Direct Print — Template-Styled A4 or 58mm / 80mm Thermal Receipt Mode (APK-Safe & Popup-Free) */
export async function printInvoice(
  invoice: Invoice,
  profile: BusinessProfile | null,
  mode: "a4" | "58mm" | "80mm",
  locale: NumberingLocale,
  customTemplates?: readonly InvoiceTemplate[]
): Promise<void> {
  const tpl = resolveInvoiceStyle(invoice, profile, customTemplates);
  const qrDataUrl = await resolveQr(invoice, profile, tpl.showUpiQr);
  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19",
    invoice.settlementWaiver ?? 0
  );
  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const isThermal = mode !== "a4";
  const pageWidth = mode === "58mm" ? "58mm" : mode === "80mm" ? "80mm" : "210mm";
  const docTitle =
    tpl.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const paidAmount = Math.min(invoice.paidAmount ?? 0, totals.grandTotal);
  const balanceDue = Math.max(0, totals.grandTotal - paidAmount);

  const isFilled = !isThermal && tpl.headerVariant === "filled";
  const isOutlined = !isThermal && tpl.headerVariant === "outlined";
  const isTinted = !isThermal && tpl.headerVariant === "tinted";
  const isClean = !isThermal && tpl.headerVariant === "clean";

  const isCenter = isThermal || tpl.headerAlign === "center";
  const isLeft = !isThermal && tpl.headerAlign === "left";

  const hasTopBar = !isThermal && tpl.pageFrame === "top-bar";
  const hasRibbon = !isThermal && tpl.pageFrame === "ribbon";
  const hasEditorialBorder = !isThermal && tpl.pageFrame === "editorial-border";
  const hasCornerAccent = !isThermal && tpl.pageFrame === "corner-accent";

  const radCard =
    tpl.cornerStyle === "sharp" ? "2px" : tpl.cornerStyle === "soft" ? "14px" : "8px";
  const bizNameText = profile?.businessName || "Hisaab Invoice";
  const monogram = bizNameText
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
  const logoClass = tpl.logoBackdrop === "pill" ? "logo-pill" : "logo";

  const rowsHtml = totals.lines
    .map((l, idx) => {
      const bg =
        !isThermal && tpl.tableStyle === "striped" && idx % 2 === 1
          ? `background:${tpl.surfaceTint};`
          : "";
      if (isThermal) {
        return `<tr><td>${escapeHtml(l.item.name)}</td><td class="num">${l.item.quantity}</td><td class="num strong">${fmt(l.lineTotalPaise)}</td></tr>`;
      }
      return `<tr style="${bg}">
        <td class="strong">${escapeHtml(l.item.name)}</td>
        ${tpl.showHsn ? `<td class="mono muted">${escapeHtml(l.item.hsnSac || "—")}</td>` : ""}
        <td class="num mono">${l.item.quantity}</td>
        <td class="num mono">${fmt(l.item.unitPrice)}</td>
        ${invoice.gstEnabled ? `<td class="num mono muted">${l.item.gstRate}%</td>` : ""}
        <td class="num mono strong">${fmt(l.lineTotalPaise)}</td>
      </tr>`;
    })
    .join("");

  const a4HeaderHtml = isCenter
    ? `<div class="hdr-shell hdr-center">
        ${tpl.showLogo && profile?.logoDataUrl ? `<img src="${profile.logoDataUrl}" class="${logoClass}" />` : ""}
        <div class="biz">${escapeHtml(bizNameText)}</div>
        <div class="sub-inline">
          ${tpl.showGstin && profile?.gstin ? `<span class="mono">GSTIN: ${escapeHtml(profile.gstin)}</span>` : ""}
          ${profile?.phone ? `<span>Ph: ${escapeHtml(profile.phone)}</span>` : ""}
        </div>
        ${profile?.address ? `<div class="sub">${escapeHtml(profile.address)}</div>` : ""}
        <div class="centered-title-wrap"><span class="rule"></span><span class="doc-title">${escapeHtml(docTitle)}</span><span class="rule"></span></div>
        <div class="meta-strip">
          <div class="strip-cell"><div class="kicker">INVOICE NO.</div><div class="mono strong">${escapeHtml(invoice.invoiceNumber)}</div></div>
          <div class="strip-cell mid"><div class="kicker">ISSUE DATE</div><div class="mono">${escapeHtml(formatDisplayDate(invoice.issueDate))}</div></div>
          <div class="strip-cell"><div class="kicker">DUE DATE</div><div class="mono">${escapeHtml(formatDisplayDate(invoice.dueDate))}</div></div>
        </div>
      </div>`
    : isLeft
      ? `<div class="hdr-shell hdr-left-stack">
          ${tpl.showLogo && profile?.logoDataUrl ? `<img src="${profile.logoDataUrl}" class="${logoClass}" />` : ""}
          <div class="doc-title" style="text-align:left;margin-bottom:4px">${escapeHtml(docTitle)}</div>
          <div class="biz">${escapeHtml(bizNameText)}</div>
          <div class="sub-inline" style="justify-content:flex-start">
            ${tpl.showGstin && profile?.gstin ? `<span class="mono">GSTIN: ${escapeHtml(profile.gstin)}</span>` : ""}
            ${profile?.phone ? `<span>Ph: ${escapeHtml(profile.phone)}</span>` : ""}
          </div>
          ${profile?.address ? `<div class="sub">${escapeHtml(profile.address)}</div>` : ""}
          <div class="meta-strip" style="margin-top:12px">
            <div class="strip-cell" style="text-align:left;padding-left:10px"><div class="kicker">INVOICE NO.</div><div class="mono strong">${escapeHtml(invoice.invoiceNumber)}</div></div>
            <div class="strip-cell mid" style="text-align:left;padding-left:10px"><div class="kicker">ISSUE DATE</div><div class="mono">${escapeHtml(formatDisplayDate(invoice.issueDate))}</div></div>
            <div class="strip-cell" style="text-align:left;padding-left:10px"><div class="kicker">DUE DATE</div><div class="mono">${escapeHtml(formatDisplayDate(invoice.dueDate))}</div></div>
          </div>
        </div>`
      : `<div class="hdr-shell hdr-split">
          <div class="hdr-left">
            ${tpl.showLogo && profile?.logoDataUrl ? `<img src="${profile.logoDataUrl}" class="${logoClass}" />` : ""}
            <div class="biz">${escapeHtml(bizNameText)}</div>
            ${tpl.showGstin && profile?.gstin ? `<div class="sub mono">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ""}
            ${profile?.address ? `<div class="sub">${escapeHtml(profile.address)}</div>` : ""}
            ${profile?.phone ? `<div class="sub">Ph: ${escapeHtml(profile.phone)}</div>` : ""}
          </div>
          <div class="meta-card">
            <div class="doc-title">${escapeHtml(docTitle)}</div>
            <div class="meta-divider">
              <div class="meta-row"><span>Invoice #</span><span class="mono strong">${escapeHtml(invoice.invoiceNumber)}</span></div>
              <div class="meta-row"><span>Issued</span><span class="mono">${escapeHtml(formatDisplayDate(invoice.issueDate))}</span></div>
              <div class="meta-row"><span>Due</span><span class="mono">${escapeHtml(formatDisplayDate(invoice.dueDate))}</span></div>
            </div>
          </div>
        </div>`;

  const html = isThermal
    ? `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>Receipt ${escapeHtml(invoice.invoiceNumber)}</title>
    <style>
      @page { size: ${pageWidth} auto; margin: 3mm; }
      * { box-sizing: border-box; }
      body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; color: #111; max-width: ${pageWidth}; margin: 0 auto; padding: 2mm; }
      .center { text-align: center; }
      .biz { font-size: 14px; font-weight: 800; }
      .muted { font-size: 10px; color: #444; }
      .sep { border-top: 1px dashed #666; margin: 6px 0; }
      table { width: 100%; border-collapse: collapse; margin: 6px 0; font-variant-numeric: tabular-nums; }
      th, td { padding: 3px 2px; text-align: left; border-bottom: 1px dashed #ccc; vertical-align: top; }
      .num { text-align: right; white-space: nowrap; }
      .strong { font-weight: 700; }
      .tot-row { display: flex; justify-content: space-between; margin: 2px 0; }
      .grand { font-size: 13px; font-weight: 800; border-top: 1.5px solid #111; padding-top: 4px; margin-top: 4px; }
    </style>
  </head>
  <body>
    <div class="center">
      ${tpl.showLogo && profile?.logoDataUrl ? `<img src="${profile.logoDataUrl}" style="max-height:34px;max-width:120px;object-fit:contain;margin-bottom:4px;background:transparent" /><br/>` : ""}
      <div class="biz">${escapeHtml(profile?.businessName || "Hisaab Receipt")}</div>
      ${tpl.showGstin && profile?.gstin ? `<div class="muted">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ""}
      <div class="sep"></div>
      <div class="strong">${escapeHtml(docTitle)} #${escapeHtml(invoice.invoiceNumber)}</div>
      <div class="muted">Date: ${escapeHtml(formatDisplayDate(invoice.issueDate))}</div>
    </div>
    <div class="sep"></div>
    <div><strong>Bill To:</strong> ${escapeHtml(invoice.clientSnapshot.name)}</div>
    <table>
      <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Total</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="tot-row"><span>Subtotal</span><span>${fmt(totals.subtotal)}</span></div>
    ${invoice.gstEnabled && !totals.isInterState ? `<div class="tot-row"><span>CGST + SGST</span><span>${fmt(totals.cgstTotal + totals.sgstTotal)}</span></div>` : ""}
    ${invoice.gstEnabled && totals.isInterState ? `<div class="tot-row"><span>IGST</span><span>${fmt(totals.igstTotal)}</span></div>` : ""}
    ${totals.settlementWaiver > 0 ? `<div class="tot-row"><span>Waiver</span><span>- ${fmt(totals.settlementWaiver)}</span></div>` : ""}
    ${paidAmount > 0 ? `<div class="tot-row"><span>Paid</span><span>- ${fmt(paidAmount)}</span></div>` : ""}
    <div class="tot-row grand"><span>${paidAmount > 0 && balanceDue > 0 ? "BALANCE DUE" : "GRAND TOTAL"}</span><span>${fmt(paidAmount > 0 && balanceDue > 0 ? balanceDue : totals.grandTotal)}</span></div>
    ${qrDataUrl ? `<div class="center" style="margin-top:8px"><img src="${qrDataUrl}" width="96" height="96" /><div class="muted">Scan &amp; Pay · ${escapeHtml(profile?.upiId || "")}</div></div>` : ""}
    ${tpl.footerNote?.trim() ? `<div class="center muted" style="margin-top:8px;padding-top:6px;border-top:1px dashed #999">${escapeHtml(tpl.footerNote.trim())}</div>` : ""}
  </body>
  </html>`
    : `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
    <style>
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body {
        font-family: ${cssFontFamily(tpl.fontFamily)};
        font-size: 12px;
        line-height: 1.45;
        color: #132238;
        margin: 0;
        background: #ffffff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .sheet {
        max-width: 190mm;
        margin: 0 auto;
        background: #ffffff;
        position: relative;
        ${hasRibbon ? `border-left: 10px solid ${tpl.primaryColor}; padding-left: 18px;` : ""}
        ${hasEditorialBorder ? `border: 1.5px solid ${tpl.primaryColor}; border-radius: ${radCard}; padding: 18px;` : ""}
      }
      .watermark {
        position: fixed;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 96px;
        font-weight: 900;
        letter-spacing: 0.14em;
        color: ${tpl.primaryColor};
        opacity: 0.045;
        pointer-events: none;
        transform: rotate(-18deg);
      }
      .top-bar { height: 5px; background: linear-gradient(90deg, ${tpl.primaryColor} 0%, ${tpl.accentColor} 100%); margin-bottom: 16px; border-radius: 3px; }
      .corner-accent { height: 4px; width: 72px; background: ${tpl.accentColor}; margin-bottom: 12px; border-radius: 2px; }
      .hdr-shell {
        margin-bottom: 18px;
        ${isFilled ? `background: ${tpl.primaryColor}; border-bottom: 4px solid ${tpl.accentColor}; color: #ffffff; padding: 20px 22px; border-radius: ${radCard};` : ""}
        ${isOutlined ? `background: #ffffff; border: 1.5px solid ${tpl.primaryColor}; color: #132238; padding: 18px 20px; border-radius: ${radCard};` : ""}
        ${isTinted ? `background: ${tpl.surfaceTint}; border: 1px solid ${tpl.primaryColor}30; color: #132238; padding: 18px 20px; border-radius: ${radCard};` : ""}
        ${isClean ? `background: transparent; padding-bottom: 14px; border-bottom: 1.5px solid ${tpl.primaryColor};` : ""}
      }
      .hdr-split {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
      }
      .hdr-center { text-align: center; }
      .hdr-left-stack { text-align: left; }
      .hdr-left { max-width: 60%; }
      .logo { max-height: 44px; max-width: 150px; object-fit: contain; margin-bottom: 6px; display: inline-block; background: transparent; }
      .logo-pill { max-height: 44px; max-width: 150px; object-fit: contain; margin-bottom: 6px; background: rgba(255,255,255,0.95); padding: 4px 8px; border-radius: ${radCard}; display: inline-block; }
      .biz { font-size: 20px; font-weight: 800; color: ${isFilled ? "#ffffff" : tpl.primaryColor}; letter-spacing: -0.02em; line-height: 1.2; }
      .sub { font-size: 10.5px; color: ${isFilled ? "rgba(255,255,255,0.86)" : "#52627A"}; margin-top: 2px; }
      .sub-inline { display: flex; justify-content: center; gap: 12px; font-size: 10.5px; color: ${isFilled ? "rgba(255,255,255,0.86)" : "#52627A"}; margin-top: 3px; }
      .doc-title { font-size: 13px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: ${isFilled ? "#ffffff" : tpl.accentColor}; text-align: ${isCenter ? "center" : isLeft ? "left" : "right"}; }
      .meta-card { background: ${isFilled ? "rgba(255,255,255,0.14)" : isOutlined ? "#ffffff" : tpl.surfaceTint}; border: 1px solid ${isFilled ? "rgba(255,255,255,0.28)" : `${tpl.primaryColor}35`}; border-radius: ${radCard}; padding: 10px 14px; min-width: 190px; }
      .meta-divider { margin-top: 7px; padding-top: 7px; border-top: 1px solid ${isFilled ? "rgba(255,255,255,0.24)" : `${tpl.primaryColor}25`}; }
      .meta-row { display: flex; justify-content: space-between; gap: 14px; font-size: 10.5px; margin-top: 3px; font-variant-numeric: tabular-nums; }
      .centered-title-wrap { display: flex; align-items: center; justify-content: center; gap: 12px; margin: 12px 0; }
      .rule { height: 1px; width: 70px; background: ${isFilled ? "rgba(255,255,255,0.45)" : `${tpl.primaryColor}55`}; }
      .meta-strip { display: grid; grid-template-columns: repeat(3, 1fr); background: ${isFilled ? "rgba(255,255,255,0.12)" : "#ffffff"}; border: 1px solid ${isFilled ? "rgba(255,255,255,0.28)" : `${tpl.primaryColor}35`}; border-radius: ${radCard}; padding: 8px 0; }
      .strip-cell { text-align: center; padding: 0 8px; }
      .strip-cell.mid { border-left: 1px solid ${isFilled ? "rgba(255,255,255,0.25)" : "#cbd5e1"}; border-right: 1px solid ${isFilled ? "rgba(255,255,255,0.25)" : "#cbd5e1"}; }
      .kicker { font-size: 9px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; color: ${isFilled ? "rgba(255,255,255,0.72)" : "#94a3b8"}; margin-bottom: 2px; }
      .bill-card {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 16px;
        background: ${tpl.surfaceTint};
        border: 1px solid ${tpl.primaryColor}28;
        ${hasRibbon ? `border-left: 3px solid ${tpl.primaryColor};` : ""}
        border-radius: ${radCard};
        padding: 12px 16px;
        margin-bottom: 16px;
      }
      .bill-label { font-size: 9px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: ${tpl.primaryColor}; margin-bottom: 3px; }
      .bill-name { font-size: 13px; font-weight: 700; color: #0f172a; }
      .supply-right { text-align: right; }
      .supply-pill { display: inline-block; margin-top: 4px; padding: 2px 9px; border-radius: ${tpl.cornerStyle === "sharp" ? "2px" : "999px"}; background: #ffffff; border: 1px solid ${tpl.primaryColor}40; color: ${tpl.primaryColor}; font-size: 9.5px; font-weight: 700; }
      .table-wrap { border: ${tpl.tableStyle === "minimal" ? "none" : `1px solid ${tpl.tableStyle === "bordered" ? "#cbd5e1" : "#e2e8f0"}`}; border-radius: ${tpl.tableStyle === "minimal" ? "0" : radCard}; overflow: hidden; margin-bottom: 18px; }
      table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
      thead tr {
        background: ${tpl.tableStyle === "minimal" ? "transparent" : tpl.tableStyle === "bold" ? tpl.primaryColor : tpl.accentColor};
        color: ${tpl.tableStyle === "minimal" ? tpl.accentColor : "#ffffff"};
        ${tpl.tableStyle === "minimal" ? `border-bottom: 2px solid ${tpl.primaryColor};` : ""}
      }
      th { padding: 9px 10px; font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; text-align: left; }
      td {
        padding: 9px 10px;
        font-size: 11.5px;
        border-bottom: 1px solid ${tpl.tableStyle === "bordered" ? "#cbd5e1" : "#e2e8f0"};
        ${tpl.tableStyle === "bordered" ? "border-right: 1px solid #cbd5e1;" : ""}
        vertical-align: middle;
      }
      tbody tr:last-child td { border-bottom: none; }
      td:last-child, th:last-child { border-right: none; }
      .num { text-align: right; white-space: nowrap; }
      .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .strong { font-weight: 700; }
      .muted { color: #64748b; }
      .footer-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 22px; align-items: start; }
      .qr-card { display: flex; align-items: center; gap: 12px; border: 1px solid ${tpl.primaryColor}35; background: #f8fafc; border-radius: ${radCard}; padding: 10px; margin-bottom: 12px; }
      .words-box { border-left: 3px solid ${tpl.primaryColor}; background: ${tpl.surfaceTint}; padding: 8px 12px; border-radius: 0 ${radCard} ${radCard} 0; font-size: 10.5px; margin-bottom: 10px; }
      .info-block { font-size: 10.5px; color: #475569; white-space: pre-line; margin-top: 10px; }
      .totals-card { border: ${tpl.totalsStyle === "minimal" ? "none" : tpl.totalsStyle === "outlined" ? `1.5px solid ${tpl.primaryColor}` : `1px solid ${tpl.primaryColor}35`}; border-radius: ${tpl.totalsStyle === "minimal" ? "0" : radCard}; overflow: hidden; font-variant-numeric: tabular-nums; }
      .totals-body { background: ${tpl.totalsStyle === "filled" ? tpl.surfaceTint : "transparent"}; padding: ${tpl.totalsStyle === "minimal" ? "6px 0" : "12px 14px"}; }
      .tot-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; font-size: 11.5px; color: #475569; }
      .tot-row:last-child { margin-bottom: 0; }
      .grand-bar { background: ${tpl.totalsStyle === "filled" ? tpl.primaryColor : "transparent"}; color: ${tpl.totalsStyle === "filled" ? "#ffffff" : tpl.primaryColor}; ${tpl.totalsStyle === "filled" ? "" : `border-top: 2px solid ${tpl.primaryColor};`} padding: ${tpl.totalsStyle === "minimal" ? "10px 0 4px" : "11px 14px"}; display: flex; justify-content: space-between; align-items: center; font-weight: 800; font-size: 14px; }
      .sig-block { margin-top: 22px; text-align: right; }
      .sig-label { display: inline-block; margin-top: 4px; padding: 3px 10px 0; border-top: 1px solid #cbd5e1; font-size: 10px; font-weight: 600; color: #64748b; }
      .footer-note { margin-top: 20px; padding-top: 10px; border-top: 1px dashed ${tpl.primaryColor}40; text-align: center; font-size: 10.5px; color: #64748b; }
    </style>
  </head>
  <body>
    ${tpl.showWatermark && monogram ? `<div class="watermark">${escapeHtml(monogram)}</div>` : ""}
    <div class="sheet">
      ${hasTopBar ? '<div class="top-bar"></div>' : ""}
      ${hasCornerAccent ? '<div class="corner-accent"></div>' : ""}
      ${a4HeaderHtml}
      <div class="bill-card">
        <div>
          <div class="bill-label">Billed To</div>
          <div class="bill-name">${escapeHtml(invoice.clientSnapshot.name)}</div>
          ${tpl.showGstin && invoice.clientSnapshot.gstin ? `<div class="sub mono">GSTIN: ${escapeHtml(invoice.clientSnapshot.gstin)}</div>` : ""}
          ${invoice.clientSnapshot.address ? `<div class="sub">${escapeHtml(invoice.clientSnapshot.address)}</div>` : ""}
        </div>
        <div class="supply-right">
          <div class="kicker">Place of Supply</div>
          <div class="strong" style="font-size:11.5px">${escapeHtml(invoice.clientSnapshot.stateName || "—")} (${escapeHtml(invoice.clientSnapshot.stateCode || "—")})</div>
          ${invoice.gstEnabled ? `<div class="supply-pill">${totals.isInterState ? "Inter-State · IGST" : "Intra-State · CGST + SGST"}</div>` : ""}
        </div>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item &amp; Description</th>
              ${tpl.showHsn ? "<th>HSN/SAC</th>" : ""}
              <th class="num">Qty</th>
              <th class="num">Rate</th>
              ${invoice.gstEnabled ? '<th class="num">GST</th>' : ""}
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      <div class="footer-grid">
        <div>
          ${qrDataUrl ? `<div class="qr-card"><img src="${qrDataUrl}" width="72" height="72" style="background:#fff;padding:3px;border-radius:6px;border:1px solid #e2e8f0" /><div><div class="bill-label" style="margin-bottom:2px">Scan &amp; Pay via UPI</div><div class="mono strong" style="font-size:11px">${escapeHtml(profile?.upiId || "")}</div><div class="muted" style="font-size:10px">Instant payment · Zero fee</div></div></div>` : ""}
          ${tpl.showAmountInWords ? `<div class="words-box"><div class="kicker">Amount in Words</div><div class="strong">${escapeHtml(amountToIndianWords(totals.grandTotal))}</div></div>` : ""}
          ${tpl.showBankDetails && profile?.bankDetails?.trim() ? `<div class="info-block"><div class="bill-label">Bank Transfer Details</div>${escapeHtml(profile.bankDetails.trim())}</div>` : ""}
          ${tpl.showNotes && invoice.notes?.trim() ? `<div class="info-block"><div class="kicker">Notes &amp; Terms</div>${escapeHtml(invoice.notes.trim())}</div>` : ""}
        </div>

        <div>
          <div class="totals-card">
            <div class="totals-body">
              <div class="tot-row"><span>Taxable Subtotal</span><span class="mono strong" style="color:#0f172a">${fmt(totals.subtotal)}</span></div>
              ${invoice.gstEnabled && !totals.isInterState ? `<div class="tot-row"><span>CGST</span><span class="mono">${fmt(totals.cgstTotal)}</span></div><div class="tot-row"><span>SGST</span><span class="mono">${fmt(totals.sgstTotal)}</span></div>` : ""}
              ${invoice.gstEnabled && totals.isInterState ? `<div class="tot-row"><span>IGST</span><span class="mono">${fmt(totals.igstTotal)}</span></div>` : ""}
              ${totals.settlementWaiver > 0 ? `<div class="tot-row" style="color:#b45309"><span>Settlement Waiver</span><span class="mono strong">- ${fmt(totals.settlementWaiver)}</span></div>` : ""}
              ${paidAmount > 0 ? `<div class="tot-row" style="color:#047857;padding-top:6px;border-top:1px solid #cbd5e1"><span>Amount Paid</span><span class="mono strong">- ${fmt(paidAmount)}</span></div>` : ""}
            </div>
            <div class="grand-bar">
              <span style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase">${paidAmount > 0 && balanceDue > 0 ? "Balance Due" : "Grand Total"}</span>
              <span class="mono">${fmt(paidAmount > 0 && balanceDue > 0 ? balanceDue : totals.grandTotal)}</span>
            </div>
          </div>

          ${tpl.showSignature && profile?.signatureDataUrl ? `<div class="sig-block"><img src="${profile.signatureDataUrl}" style="max-height:44px;max-width:135px;object-fit:contain;display:block;margin-left:auto" /><div class="sig-label">Authorized Signatory</div></div>` : ""}
        </div>
      </div>

      ${tpl.footerNote?.trim() ? `<div class="footer-note">${escapeHtml(tpl.footerNote.trim())}</div>` : ""}
    </div>
  </body>
  </html>`;

  const jobName = `Hisaab-${invoice.invoiceNumber || "Invoice"}`;

  // Path A: Native Android PrintManager bridge (never navigates or freezes the APK WebView)
  const androidPrint = (
    window as unknown as {
      HisaabAndroidPrint?: { printHtml?: (docHtml: string, name: string) => void };
    }
  ).HisaabAndroidPrint;

  if (typeof androidPrint?.printHtml === "function") {
    androidPrint.printHtml(html, jobName);
    return;
  }

  // Path B: Capacitor Native fallback (iOS or APK prior to MainActivity rebuild) —
  // never call window.open() in WebView, export PDF to native Share/Print sheet instead.
  if (isCapacitorNative()) {
    showToast({
      message: "Opening PDF for native print & share...",
      tone: "info",
    });
    await exportInvoicePdf(invoice, profile, locale, customTemplates);
    return;
  }

  // Path C: Web Browser — hidden off-screen iframe (popup-free, never leaves Hisaab)
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;pointer-events:none;";
  document.body.appendChild(iframe);

  const frameWin = iframe.contentWindow;
  const frameDoc = iframe.contentDocument ?? frameWin?.document;
  if (!frameWin || !frameDoc) {
    iframe.remove();
    return;
  }

  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();

  const cleanup = () => {
    try {
      iframe.remove();
    } catch {
      // Already removed
    }
  };

  // Wait briefly for embedded data-URI images (logo, QR, signature) to decode before printing
  const imgs = Array.from(frameDoc.images);
  await Promise.race([
    Promise.all(
      imgs.map((img) =>
        img.complete
          ? Promise.resolve()
          : new Promise<void>((res) => {
              img.onload = () => res();
              img.onerror = () => res();
            })
      )
    ),
    new Promise<void>((res) => setTimeout(res, 1200)),
  ]);

  frameWin.onafterprint = cleanup;
  setTimeout(cleanup, 60_000);
  frameWin.focus();
  frameWin.print();
}

/**
 * Exports a GSTR-1 ready Sales Register (.xlsx) with live Excel =SUM() formulas
 * covering Taxable Value, CGST, SGST, IGST, Total Tax, Grand Total, Paid, and Balance Due.
 */
export async function exportGstSalesRegisterExcel(
  invoices: readonly Invoice[],
  profile: BusinessProfile | null,
  monthLabel = "All"
): Promise<void> {
  const { default: writeExcelFile } = await import(
    "write-excel-file/universal-single-thread"
  );

  const sorted = [...invoices].sort((a, b) =>
    a.issueDate.localeCompare(b.issueDate)
  );

  const headerRow = [
    "Invoice #",
    "Issue Date",
    "Due Date",
    "Client Name",
    "Client GSTIN",
    "Place of Supply",
    "Supply Type",
    "Status",
    "Taxable Value (₹)",
    "CGST (₹)",
    "SGST (₹)",
    "IGST (₹)",
    "Total Tax (₹)",
    "Settlement Waiver (₹)",
    "Grand Total (₹)",
    "Paid (₹)",
    "Balance Due (₹)",
  ].map((value) => ({
    value,
    fontWeight: "bold" as const,
    backgroundColor: "#132238",
    color: "#FFFFFF",
  }));

  const dataRows = sorted.map((inv) => {
    const totalTax = inv.cgstTotal + inv.sgstTotal + inv.igstTotal;
    const paid = Math.min(inv.paidAmount ?? 0, inv.grandTotal);
    const balance = Math.max(0, inv.grandTotal - paid);
    const supplyType = !inv.gstEnabled
      ? "Non-GST"
      : inv.clientSnapshot.gstin.trim()
        ? "B2B"
        : "B2C";
    const placeOfSupply = inv.clientSnapshot.stateCode
      ? `${inv.clientSnapshot.stateCode} - ${inv.clientSnapshot.stateName}`
      : inv.clientSnapshot.stateName || "—";

    return [
      { type: String, value: inv.invoiceNumber },
      { type: String, value: formatDisplayDate(inv.issueDate) },
      { type: String, value: formatDisplayDate(inv.dueDate) },
      { type: String, value: inv.clientSnapshot.name },
      { type: String, value: inv.clientSnapshot.gstin || "—" },
      { type: String, value: placeOfSupply },
      { type: String, value: supplyType },
      { type: String, value: inv.status.toUpperCase() },
      { type: Number, value: paiseToRupees(inv.subtotal), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(inv.cgstTotal), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(inv.sgstTotal), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(inv.igstTotal), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(totalTax), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(inv.settlementWaiver ?? 0), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(inv.grandTotal), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(paid), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(balance), format: "#,##0.00" },
    ];
  });

  const lastRow = sorted.length + 1;
  const sumCell = (col: string) => ({
    type: "Formula" as const,
    value: `SUM(${col}2:${col}${lastRow})`,
    fontWeight: "bold" as const,
    format: "#,##0.00",
    backgroundColor: "#F1F5F9",
  });

  const totalRow =
    sorted.length > 0
      ? [
          {
            type: String,
            value: `TOTAL (${sorted.length})`,
            fontWeight: "bold" as const,
            backgroundColor: "#F1F5F9",
          },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          { type: String, value: "", backgroundColor: "#F1F5F9" },
          sumCell("I"),
          sumCell("J"),
          sumCell("K"),
          sumCell("L"),
          sumCell("M"),
          sumCell("N"),
          sumCell("O"),
          sumCell("P"),
          sumCell("Q"),
        ]
      : [];

  const rows = [
    headerRow,
    ...dataRows,
    ...(totalRow.length ? [totalRow] : []),
  ];

  const columns = [
    { width: 15 },
    { width: 13 },
    { width: 13 },
    { width: 24 },
    { width: 18 },
    { width: 22 },
    { width: 11 },
    { width: 11 },
    { width: 17 },
    { width: 13 },
    { width: 13 },
    { width: 13 },
    { width: 14 },
    { width: 16 },
    { width: 17 },
    { width: 14 },
    { width: 16 },
  ];

  const blob = await writeExcelFile([
    {
      sheet: "GSTR1_Sales",
      data: rows as never,
      stickyRowsCount: 1,
      columns,
    },
  ]).toBlob();

  const safeBiz = (profile?.businessName || "Hisaab")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32) || "Hisaab";
  const safePeriod = monthLabel.replace(/[^a-zA-Z0-9_-]+/g, "-");

  await exportFile({
    blob,
    filename: `${safeBiz}-GSTR1-Sales-${safePeriod}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    title: `GSTR-1 Sales Register (${monthLabel})`,
  });
}
