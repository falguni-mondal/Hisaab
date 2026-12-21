"use client";

import React from "react";
import { exportFile } from "@/lib/export-file";
import { amountToIndianWords, formatCurrency, paiseToRupees } from "@/lib/money";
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
  if (!showUpiQr || !profile?.upiId?.trim() || invoice.grandTotal <= 0) {
    return null;
  }
  const uri = buildUpiPaymentUri({
    upiId: profile.upiId,
    payeeName: profile.businessName || "Hisaab Merchant",
    amountPaise: Math.max(0, invoice.grandTotal - invoice.paidAmount),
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
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );

  const fmt = (p: Paise) =>
    `Rs. ${formatCurrency(p, { locale, hideSymbol: true })}`;
  const isBanner = tpl.headerLayout === "banner";
  const isCentered = tpl.headerLayout === "centered";
  const isSidebar = tpl.headerLayout === "sidebar";
  const docTitle =
    tpl.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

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
  const wGst = showGst ? 10 : 0;
  const wQty = 10;
  const wRate = 16;
  const wTot = 18;
  const wItem = 100 - wHsn - wGst - wQty - wRate - wTot;

  const styles = StyleSheet.create({
    page: {
      padding: isBanner ? 0 : 28,
      paddingLeft: isSidebar ? 24 : isBanner ? 0 : 28,
      fontSize: 9,
      fontFamily: pdfFontFamily(tpl.fontFamily),
      color: "#132238",
      borderLeftWidth: isSidebar ? 8 : 0,
      borderLeftColor: tpl.primaryColor,
    },
    bannerHeader: {
      backgroundColor: tpl.primaryColor,
      color: "#FFFFFF",
      paddingVertical: 18,
      paddingHorizontal: 28,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
    },
    bodyWrap: {
      padding: isBanner ? 28 : 0,
      paddingTop: isBanner ? 18 : 0,
    },
    topRow: {
      flexDirection: isCentered ? "column" : "row",
      justifyContent: "space-between",
      alignItems: isCentered ? "center" : "flex-start",
      borderBottomWidth: 1.5,
      borderBottomColor: tpl.primaryColor,
      paddingBottom: 10,
      marginBottom: 12,
    },
    logoImg: {
      maxWidth: 120,
      maxHeight: 42,
      objectFit: "contain",
      marginBottom: 4,
    },
    bizName: {
      fontSize: 16,
      fontWeight: "bold",
      color: isBanner ? "#FFFFFF" : tpl.primaryColor,
    },
    invBadge: {
      fontSize: 13,
      fontWeight: "bold",
      color: isBanner ? "#FFFFFF" : tpl.accentColor,
      textAlign: isCentered ? "center" : "right",
    },
    muted: {
      fontSize: 8,
      color: isBanner ? "#E2E8F0" : "#52627A",
      marginTop: 2,
    },
    mutedBody: { fontSize: 8, color: "#52627A", marginTop: 2 },
    billBox: {
      backgroundColor: tpl.surfaceTint,
      padding: 10,
      borderRadius: 4,
      marginBottom: 12,
      borderWidth: 0.5,
      borderColor: "#E2E8F0",
    },
    tableHead: {
      flexDirection: "row",
      backgroundColor: tableHeadBg,
      color: tableHeadColor,
      padding: 6,
      fontWeight: "bold",
      borderBottomWidth: tpl.tableStyle === "minimal" ? 1.5 : 0,
      borderBottomColor: tpl.primaryColor,
    },
    row: {
      flexDirection: "row",
      borderBottomWidth: 0.5,
      borderBottomColor: tpl.tableStyle === "bordered" ? "#CBD5E1" : "#E5E3DC",
      borderLeftWidth: tpl.tableStyle === "bordered" ? 0.5 : 0,
      borderRightWidth: tpl.tableStyle === "bordered" ? 0.5 : 0,
      borderLeftColor: "#CBD5E1",
      borderRightColor: "#CBD5E1",
      paddingVertical: 5,
      paddingHorizontal: 6,
    },
    rowStriped: {
      backgroundColor: tpl.surfaceTint,
    },
    cItem: { width: `${wItem}%` },
    cHsn: { width: `${wHsn}%` },
    cQty: { width: `${wQty}%`, textAlign: "right" },
    cRate: { width: `${wRate}%`, textAlign: "right" },
    cGst: { width: `${wGst}%`, textAlign: "right" },
    cTot: { width: `${wTot}%`, textAlign: "right" },
    footerGrid: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 14,
      gap: 14,
    },
    totalsBox: {
      width: "46%",
      marginLeft: "auto",
      backgroundColor: tpl.surfaceTint,
      padding: 10,
      borderRadius: 4,
    },
    totLine: {
      flexDirection: "row",
      justifyContent: "space-between",
      marginBottom: 4,
    },
    grandLine: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderTopWidth: 1.5,
      borderTopColor: tpl.primaryColor,
      paddingTop: 5,
      marginTop: 4,
      fontSize: 11,
      fontWeight: "bold",
      color: tpl.accentColor,
    },
    qrImg: { width: 84, height: 84 },
    sigImg: { width: 120, height: 36, objectFit: "contain" },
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

  const headerLeft = React.createElement(
    View,
    { style: isCentered ? { alignItems: "center", marginBottom: 6 } : { maxWidth: "62%" } },
    tpl.showLogo && profile?.logoDataUrl
      ? React.createElement(Image, {
          src: profile.logoDataUrl,
          style: styles.logoImg,
        })
      : null,
    React.createElement(
      Text,
      { style: styles.bizName },
      profile?.businessName || "Hisaab Invoice"
    ),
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
    { style: isCentered ? { alignItems: "center" } : undefined },
    React.createElement(Text, { style: styles.invBadge }, docTitle),
    React.createElement(
      Text,
      { style: [styles.muted, { textAlign: isCentered ? "center" : "right" }] },
      `# ${invoice.invoiceNumber}`
    ),
    React.createElement(
      Text,
      { style: [styles.muted, { textAlign: isCentered ? "center" : "right" }] },
      `Date: ${invoice.issueDate}`
    ),
    React.createElement(
      Text,
      { style: [styles.muted, { textAlign: isCentered ? "center" : "right" }] },
      `Due: ${invoice.dueDate}`
    )
  );

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      isBanner
        ? React.createElement(View, { style: styles.bannerHeader }, headerLeft, headerRight)
        : null,
      React.createElement(
        View,
        { style: styles.bodyWrap },
        !isBanner
          ? React.createElement(View, { style: styles.topRow }, headerLeft, headerRight)
          : null,
        React.createElement(
          View,
          { style: styles.billBox },
          React.createElement(
            Text,
            { style: { fontWeight: "bold", color: tpl.primaryColor, fontSize: 8, marginBottom: 2 } },
            "BILL TO"
          ),
          React.createElement(
            Text,
            { style: { fontWeight: "bold", fontSize: 10, marginBottom: 2 } },
            invoice.clientSnapshot.name
          ),
          tpl.showGstin && invoice.clientSnapshot.gstin
            ? React.createElement(
                Text,
                { style: styles.mutedBody },
                `Client GSTIN: ${invoice.clientSnapshot.gstin}`
              )
            : null,
          invoice.clientSnapshot.address
            ? React.createElement(
                Text,
                { style: styles.mutedBody },
                invoice.clientSnapshot.address
              )
            : null,
          React.createElement(
            Text,
            { style: styles.mutedBody },
            `State: ${invoice.clientSnapshot.stateName || "-"} (${invoice.clientSnapshot.stateCode || "-"})`
          )
        ),
        React.createElement(
          View,
          { style: styles.tableHead },
          React.createElement(Text, { style: styles.cItem }, "Description"),
          showHsn ? React.createElement(Text, { style: styles.cHsn }, "HSN/SAC") : null,
          React.createElement(Text, { style: styles.cQty }, "Qty"),
          React.createElement(Text, { style: styles.cRate }, "Rate"),
          showGst ? React.createElement(Text, { style: styles.cGst }, "GST") : null,
          React.createElement(Text, { style: styles.cTot }, "Total")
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
        ),
        React.createElement(
          View,
          { style: styles.footerGrid },
          React.createElement(
            View,
            { style: { width: "48%" } },
            qrDataUrl
              ? React.createElement(
                  View,
                  null,
                  React.createElement(
                    Text,
                    { style: { fontWeight: "bold", marginBottom: 4, color: tpl.primaryColor } },
                    "Scan & Pay via UPI"
                  ),
                  React.createElement(Image, { src: qrDataUrl, style: styles.qrImg }),
                  React.createElement(Text, { style: styles.mutedBody }, `UPI: ${profile?.upiId}`)
                )
              : null,
            tpl.showAmountInWords
              ? React.createElement(
                  Text,
                  { style: { marginTop: 8, fontSize: 8, fontWeight: "bold" } },
                  `In Words: ${amountToIndianWords(totals.grandTotal)}`
                )
              : null,
            tpl.showBankDetails && profile?.bankDetails?.trim()
              ? React.createElement(
                  View,
                  { style: { marginTop: 8 } },
                  React.createElement(
                    Text,
                    { style: { fontSize: 8, fontWeight: "bold", color: tpl.primaryColor } },
                    "Bank Details"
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
                  { style: { marginTop: 8 } },
                  React.createElement(
                    Text,
                    { style: { fontSize: 8, fontWeight: "bold" } },
                    "Notes / Terms"
                  ),
                  React.createElement(Text, { style: styles.mutedBody }, invoice.notes.trim())
                )
              : null
          ),
          React.createElement(
            View,
            { style: styles.totalsBox },
            React.createElement(
              View,
              { style: styles.totLine },
              React.createElement(Text, null, "Taxable Subtotal"),
              React.createElement(Text, null, fmt(totals.subtotal))
            ),
            invoice.gstEnabled && !totals.isInterState
              ? React.createElement(
                  View,
                  null,
                  React.createElement(
                    View,
                    { style: styles.totLine },
                    React.createElement(Text, null, "CGST"),
                    React.createElement(Text, null, fmt(totals.cgstTotal))
                  ),
                  React.createElement(
                    View,
                    { style: styles.totLine },
                    React.createElement(Text, null, "SGST"),
                    React.createElement(Text, null, fmt(totals.sgstTotal))
                  )
                )
              : null,
            invoice.gstEnabled && totals.isInterState
              ? React.createElement(
                  View,
                  { style: styles.totLine },
                  React.createElement(Text, null, "IGST"),
                  React.createElement(Text, null, fmt(totals.igstTotal))
                )
              : null,
            React.createElement(
              View,
              { style: styles.grandLine },
              React.createElement(Text, null, "Grand Total"),
              React.createElement(
                Text,
                { style: { color: tpl.primaryColor } },
                fmt(totals.grandTotal)
              )
            ),
            tpl.showSignature && profile?.signatureDataUrl
              ? React.createElement(
                  View,
                  { style: { marginTop: 14, alignItems: "flex-end" } },
                  React.createElement(Image, {
                    src: profile.signatureDataUrl,
                    style: styles.sigImg,
                  }),
                  React.createElement(Text, { style: styles.mutedBody }, "Authorized Signatory")
                )
              : null
          )
        ),
        tpl.footerNote?.trim()
          ? React.createElement(Text, { style: styles.footerNote }, tpl.footerNote.trim())
          : null
      )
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
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );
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
          text: `${docTitle} #${invoice.invoiceNumber} · Date: ${invoice.issueDate} · Due: ${invoice.dueDate}`,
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

/** 3. Direct Print — Template-Styled A4 or 58mm / 80mm Thermal Receipt Mode */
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
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );
  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const isThermal = mode !== "a4";
  const pageWidth = mode === "58mm" ? "58mm" : mode === "80mm" ? "80mm" : "210mm";
  const docTitle =
    tpl.documentTitle.trim() ||
    (invoice.gstEnabled ? "TAX INVOICE" : "INVOICE");

  const isBanner = !isThermal && tpl.headerLayout === "banner";
  const isCentered = isThermal || tpl.headerLayout === "centered";
  const isSidebar = !isThermal && tpl.headerLayout === "sidebar";

  const rowsHtml = totals.lines
    .map((l, idx) => {
      const bg =
        !isThermal && tpl.tableStyle === "striped" && idx % 2 === 1
          ? `background:${tpl.surfaceTint};`
          : "";
      if (isThermal) {
        return `<tr><td>${escapeHtml(l.item.name)}</td><td style="text-align:right">${l.item.quantity}</td><td style="text-align:right">${fmt(l.lineTotalPaise)}</td></tr>`;
      }
      return `<tr style="${bg}">
        <td>${escapeHtml(l.item.name)}</td>
        ${tpl.showHsn ? `<td style="font-family:monospace">${escapeHtml(l.item.hsnSac || "-")}</td>` : ""}
        <td style="text-align:right">${l.item.quantity}</td>
        <td style="text-align:right">${fmt(l.item.unitPrice)}</td>
        ${invoice.gstEnabled ? `<td style="text-align:right">${l.item.gstRate}%</td>` : ""}
        <td style="text-align:right;font-weight:600">${fmt(l.lineTotalPaise)}</td>
      </tr>`;
    })
    .join("");

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
    <style>
      @page { size: ${isThermal ? `${pageWidth} auto` : "A4"}; margin: ${isThermal ? "3mm" : "10mm"}; }
      body {
        font-family: ${isThermal ? "monospace" : cssFontFamily(tpl.fontFamily)};
        font-size: ${isThermal ? "11px" : "12.5px"};
        color: #132238;
        max-width: ${pageWidth};
        margin: 0 auto;
        ${isSidebar ? `border-left: 8px solid ${tpl.primaryColor}; padding-left: 16px;` : ""}
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .hdr {
        ${isBanner ? `background:${tpl.primaryColor}; color:#fff; padding:18px 20px; border-radius:8px;` : `border-bottom: 2px solid ${tpl.primaryColor}; padding-bottom: 10px;`}
        display: ${isCentered ? "block" : "flex"};
        justify-content: space-between;
        align-items: flex-start;
        text-align: ${isCentered ? "center" : "left"};
        margin-bottom: 14px;
      }
      .biz { font-size: ${isThermal ? "14px" : "20px"}; font-weight: 800; color: ${isBanner ? "#fff" : tpl.primaryColor}; margin: 0; }
      .badge { font-size: ${isThermal ? "12px" : "16px"}; font-weight: 800; color: ${isBanner ? "#fff" : tpl.accentColor}; letter-spacing: 0.05em; }
      .bill { background: ${isThermal ? "transparent" : tpl.surfaceTint}; padding: ${isThermal ? "4px 0" : "10px 14px"}; border-radius: 6px; margin-bottom: 12px; }
      table { width: 100%; border-collapse: collapse; margin: 10px 0; ${!isThermal && tpl.tableStyle === "bordered" ? "border: 1px solid #cbd5e1;" : ""} }
      thead tr {
        background: ${isThermal || tpl.tableStyle === "minimal" ? "transparent" : tpl.tableStyle === "bold" ? tpl.primaryColor : tpl.accentColor};
        color: ${isThermal || tpl.tableStyle === "minimal" ? tpl.accentColor : "#fff"};
        ${tpl.tableStyle === "minimal" ? `border-bottom: 2px solid ${tpl.primaryColor};` : ""}
      }
      th, td {
        padding: ${isThermal ? "4px 2px" : "7px 8px"};
        text-align: left;
        border-bottom: 1px ${isThermal ? "dashed #ccc" : "solid #e2e8f0"};
        ${!isThermal && tpl.tableStyle === "bordered" ? "border-right: 1px solid #cbd5e1;" : ""}
      }
      .tot { font-weight: 800; font-size: ${isThermal ? "13px" : "15px"}; color: ${tpl.primaryColor}; border-top: 2px solid ${tpl.primaryColor}; padding-top: 6px; margin-top: 6px; }
      .center { text-align: center; }
    </style>
  </head>
  <body>
    <div class="hdr">
      <div>
        ${tpl.showLogo && profile?.logoDataUrl ? `<img src="${profile.logoDataUrl}" style="max-height:${isThermal ? "34px" : "46px"};max-width:140px;object-fit:contain;margin-bottom:4px" /><br/>` : ""}
        <div class="biz">${escapeHtml(profile?.businessName || "Hisaab Invoice")}</div>
        ${tpl.showGstin && profile?.gstin ? `<div style="font-size:10px;opacity:0.85">GSTIN: ${escapeHtml(profile.gstin)}</div>` : ""}
        ${!isThermal && profile?.address ? `<div style="font-size:10px;opacity:0.85">${escapeHtml(profile.address)}</div>` : ""}
      </div>
      <div style="text-align:${isCentered ? "center" : "right"}">
        <div class="badge">${escapeHtml(docTitle)}</div>
        <div style="font-family:monospace;font-size:11px">#${escapeHtml(invoice.invoiceNumber)}</div>
        <div style="font-size:10px;opacity:0.85">Date: ${invoice.issueDate} · Due: ${invoice.dueDate}</div>
      </div>
    </div>
    <div class="bill">
      <strong>Bill To:</strong> ${escapeHtml(invoice.clientSnapshot.name)}
      ${tpl.showGstin && invoice.clientSnapshot.gstin ? `<div style="font-size:10px">GSTIN: ${escapeHtml(invoice.clientSnapshot.gstin)}</div>` : ""}
      ${!isThermal && invoice.clientSnapshot.address ? `<div style="font-size:10px">${escapeHtml(invoice.clientSnapshot.address)}</div>` : ""}
    </div>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          ${!isThermal && tpl.showHsn ? "<th>HSN</th>" : ""}
          <th style="text-align:right">Qty</th>
          ${!isThermal ? '<th style="text-align:right">Rate</th>' : ""}
          ${!isThermal && invoice.gstEnabled ? '<th style="text-align:right">GST</th>' : ""}
          <th style="text-align:right">Total</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="text-align:right;margin-top:10px">
      <div>Subtotal: ${fmt(totals.subtotal)}</div>
      ${invoice.gstEnabled && !totals.isInterState ? `<div>CGST: ${fmt(totals.cgstTotal)} | SGST: ${fmt(totals.sgstTotal)}</div>` : ""}
      ${invoice.gstEnabled && totals.isInterState ? `<div>IGST: ${fmt(totals.igstTotal)}</div>` : ""}
      <div class="tot">Grand Total: ${fmt(totals.grandTotal)}</div>
    </div>
    ${tpl.showAmountInWords ? `<div style="margin-top:8px;font-size:10px"><strong>In Words:</strong> ${escapeHtml(amountToIndianWords(totals.grandTotal))}</div>` : ""}
    ${!isThermal && tpl.showBankDetails && profile?.bankDetails?.trim() ? `<div style="margin-top:10px;font-size:10px;white-space:pre-line"><strong style="color:${tpl.primaryColor}">Bank Details:</strong><br/>${escapeHtml(profile.bankDetails.trim())}</div>` : ""}
    ${!isThermal && tpl.showNotes && invoice.notes?.trim() ? `<div style="margin-top:8px;font-size:10px;white-space:pre-line"><strong>Notes:</strong> ${escapeHtml(invoice.notes.trim())}</div>` : ""}
    ${qrDataUrl ? `<div class="center" style="margin-top:12px"><img src="${qrDataUrl}" width="105" height="105" /><div style="font-size:10px">Scan &amp; Pay · ${escapeHtml(profile?.upiId || "")}</div></div>` : ""}
    ${!isThermal && tpl.showSignature && profile?.signatureDataUrl ? `<div style="text-align:right;margin-top:14px"><img src="${profile.signatureDataUrl}" style="max-height:42px;max-width:130px;object-fit:contain" /><div style="font-size:10px;color:#64748b">Authorized Signatory</div></div>` : ""}
    ${tpl.footerNote?.trim() ? `<div class="center" style="margin-top:14px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:10px;color:#64748b">${escapeHtml(tpl.footerNote.trim())}</div>` : ""}
    <script>window.onload = () => { window.print(); };</script>
  </body>
  </html>`;

  const win = window.open("", "_blank", "width=860,height=920");
  if (!win) return;
  win.document.write(html);
  win.document.close();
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
      { type: String, value: inv.issueDate },
      { type: String, value: inv.dueDate },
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
