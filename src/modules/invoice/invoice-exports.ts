"use client";

import React from "react";
import { exportFile } from "@/lib/export-file";
import { amountToIndianWords, formatCurrency } from "@/lib/money";
import {
  buildUpiPaymentUri,
  computeInvoiceTotals,
  generateUpiQrDataUrl,
} from "@/modules/invoice/gst-engine";
import type {
  BusinessProfile,
  Invoice,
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

async function resolveQr(
  invoice: Invoice,
  profile: BusinessProfile | null
): Promise<string | null> {
  if (!profile?.upiId?.trim() || invoice.grandTotal <= 0) return null;
  const uri = buildUpiPaymentUri({
    upiId: profile.upiId,
    payeeName: profile.businessName || "Hisaab Merchant",
    amountPaise: Math.max(0, invoice.grandTotal - invoice.paidAmount),
    note: `Invoice ${invoice.invoiceNumber}`,
  });
  return generateUpiQrDataUrl(uri);
}

/** 1. Vector PDF Invoice (with GST split, UPI QR & Signature) */
export async function exportInvoicePdf(
  invoice: Invoice,
  profile: BusinessProfile | null,
  locale: NumberingLocale
): Promise<void> {
  const [{ Document, Page, Text, View, Image, StyleSheet, pdf }, qrDataUrl] =
    await Promise.all([
      import("@react-pdf/renderer"),
      resolveQr(invoice, profile),
    ]);

  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );

  const fmt = (p: Paise) => `Rs. ${formatCurrency(p, { locale, hideSymbol: true })}`;

  const styles = StyleSheet.create({
    page: { padding: 30, fontSize: 9, fontFamily: "Helvetica", color: "#132238" },
    topRow: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 1.5, borderBottomColor: "#0D9488", paddingBottom: 10, marginBottom: 12 },
    bizName: { fontSize: 16, fontWeight: "bold", color: "#0D9488" },
    invBadge: { fontSize: 13, fontWeight: "bold", textAlign: "right" },
    muted: { fontSize: 8, color: "#52627A", marginTop: 2 },
    billBox: { backgroundColor: "#F8F7F4", padding: 10, borderRadius: 4, marginBottom: 12 },
    tableHead: { flexDirection: "row", backgroundColor: "#132238", color: "#FFFFFF", padding: 6, fontWeight: "bold" },
    row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#E5E3DC", paddingVertical: 5, paddingHorizontal: 6 },
    cItem: { width: "34%" },
    cHsn: { width: "12%" },
    cQty: { width: "10%", textAlign: "right" },
    cRate: { width: "16%", textAlign: "right" },
    cGst: { width: "10%", textAlign: "right" },
    cTot: { width: "18%", textAlign: "right" },
    footerGrid: { flexDirection: "row", justifyContent: "space-between", marginTop: 14, gap: 14 },
    totalsBox: { width: "48%", marginLeft: "auto", backgroundColor: "#F8F7F4", padding: 10, borderRadius: 4 },
    totLine: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4 },
    grandLine: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#132238", paddingTop: 5, marginTop: 4, fontSize: 11, fontWeight: "bold" },
    qrImg: { width: 88, height: 88 },
    sigImg: { width: 120, height: 36, objectFit: "contain" },
  });

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(
        View,
        { style: styles.topRow },
        React.createElement(
          View,
          null,
          React.createElement(Text, { style: styles.bizName }, profile?.businessName || "Hisaab Invoice"),
          profile?.gstin ? React.createElement(Text, { style: styles.muted }, `GSTIN: ${profile.gstin}`) : null,
          profile?.address ? React.createElement(Text, { style: styles.muted }, profile.address) : null,
          profile?.phone ? React.createElement(Text, { style: styles.muted }, `Ph: ${profile.phone}`) : null
        ),
        React.createElement(
          View,
          null,
          React.createElement(Text, { style: styles.invBadge }, invoice.gstEnabled ? "TAX INVOICE" : "INVOICE"),
          React.createElement(Text, { style: [styles.muted, { textAlign: "right" }] }, `# ${invoice.invoiceNumber}`),
          React.createElement(Text, { style: [styles.muted, { textAlign: "right" }] }, `Date: ${invoice.issueDate}`),
          React.createElement(Text, { style: [styles.muted, { textAlign: "right" }] }, `Due: ${invoice.dueDate}`)
        )
      ),
      React.createElement(
        View,
        { style: styles.billBox },
        React.createElement(Text, { style: { fontWeight: "bold", marginBottom: 2 } }, `Bill To: ${invoice.clientSnapshot.name}`),
        invoice.clientSnapshot.gstin ? React.createElement(Text, { style: styles.muted }, `Client GSTIN: ${invoice.clientSnapshot.gstin}`) : null,
        invoice.clientSnapshot.address ? React.createElement(Text, { style: styles.muted }, invoice.clientSnapshot.address) : null,
        React.createElement(
          Text,
          { style: styles.muted },
          `State: ${invoice.clientSnapshot.stateName || "-"} (${invoice.clientSnapshot.stateCode || "-"})`
        )
      ),
      React.createElement(
        View,
        { style: styles.tableHead },
        React.createElement(Text, { style: styles.cItem }, "Description"),
        React.createElement(Text, { style: styles.cHsn }, "HSN/SAC"),
        React.createElement(Text, { style: styles.cQty }, "Qty"),
        React.createElement(Text, { style: styles.cRate }, "Rate"),
        React.createElement(Text, { style: styles.cGst }, "GST"),
        React.createElement(Text, { style: styles.cTot }, "Total")
      ),
      ...totals.lines.map((l) =>
        React.createElement(
          View,
          { key: l.item.id, style: styles.row },
          React.createElement(Text, { style: styles.cItem }, l.item.name),
          React.createElement(Text, { style: styles.cHsn }, l.item.hsnSac || "-"),
          React.createElement(Text, { style: styles.cQty }, String(l.item.quantity)),
          React.createElement(Text, { style: styles.cRate }, fmt(l.item.unitPrice)),
          React.createElement(Text, { style: styles.cGst }, invoice.gstEnabled ? `${l.item.gstRate}%` : "-"),
          React.createElement(Text, { style: styles.cTot }, fmt(l.lineTotalPaise))
        )
      ),
      React.createElement(
        View,
        { style: styles.footerGrid },
        React.createElement(
          View,
          { style: { width: "46%" } },
          qrDataUrl
            ? React.createElement(
                View,
                null,
                React.createElement(Text, { style: { fontWeight: "bold", marginBottom: 4 } }, "Scan & Pay via UPI"),
                React.createElement(Image, { src: qrDataUrl, style: styles.qrImg }),
                React.createElement(Text, { style: styles.muted }, `UPI: ${profile?.upiId}`)
              )
            : null,
          React.createElement(
            Text,
            { style: { marginTop: 8, fontSize: 8, fontWeight: "bold" } },
            `In Words: ${amountToIndianWords(totals.grandTotal)}`
          )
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
            React.createElement(Text, null, fmt(totals.grandTotal))
          ),
          profile?.signatureDataUrl
            ? React.createElement(
                View,
                { style: { marginTop: 14, alignItems: "flex-end" } },
                React.createElement(Image, { src: profile.signatureDataUrl, style: styles.sigImg }),
                React.createElement(Text, { style: styles.muted }, "Authorized Signatory")
              )
            : null
        )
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

/** 2. Editable Microsoft Word (.docx) Export */
export async function exportInvoiceDocx(
  invoice: Invoice,
  profile: BusinessProfile | null,
  locale: NumberingLocale
): Promise<void> {
  const [docx, qrDataUrl] = await Promise.all([
    import("docx"),
    resolveQr(invoice, profile),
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
  } = docx;

  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );
  const fmt = (p: Paise) => formatCurrency(p, { locale });

  const tableRows = [
    new TableRow({
      children: ["Item", "HSN", "Qty", "Rate", "GST", "Total"].map(
        (h) =>
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: h, bold: true })],
              }),
            ],
          })
      ),
    }),
    ...totals.lines.map(
      (l) =>
        new TableRow({
          children: [
            l.item.name,
            l.item.hsnSac || "-",
            String(l.item.quantity),
            fmt(l.item.unitPrice),
            invoice.gstEnabled ? `${l.item.gstRate}%` : "-",
            fmt(l.lineTotalPaise),
          ].map(
            (text) =>
              new TableCell({
                children: [new Paragraph({ text })],
              })
          ),
        })
    ),
  ];

  const children = [
    new Paragraph({
      children: [
        new TextRun({
          text: profile?.businessName || "Hisaab Invoice",
          bold: true,
          size: 32,
          color: "0D9488",
        }),
      ],
    }),
    new Paragraph({
      text: `${invoice.gstEnabled ? "TAX INVOICE" : "INVOICE"} #${invoice.invoiceNumber} · Date: ${invoice.issueDate} · Due: ${invoice.dueDate}`,
    }),
    new Paragraph({
      text: `Bill To: ${invoice.clientSnapshot.name}${invoice.clientSnapshot.gstin ? ` (GSTIN: ${invoice.clientSnapshot.gstin})` : ""}`,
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
    }),
    ...(invoice.gstEnabled && !totals.isInterState
      ? [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            text: `CGST: ${fmt(totals.cgstTotal)} | SGST: ${fmt(totals.sgstTotal)}`,
          }),
        ]
      : invoice.gstEnabled && totals.isInterState
        ? [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              text: `IGST: ${fmt(totals.igstTotal)}`,
            }),
          ]
        : []),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [
        new TextRun({
          text: `Grand Total: ${fmt(totals.grandTotal)}`,
          bold: true,
          size: 26,
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 120 },
      children: [
        new TextRun({
          text: `Amount in Words: ${amountToIndianWords(totals.grandTotal)}`,
          italics: true,
        }),
      ],
    }),
  ];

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

  if (profile?.signatureDataUrl) {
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

/** 3. Direct Print — A4 or 58mm / 80mm Thermal Receipt Mode */
export async function printInvoice(
  invoice: Invoice,
  profile: BusinessProfile | null,
  mode: "a4" | "58mm" | "80mm",
  locale: NumberingLocale
): Promise<void> {
  const qrDataUrl = await resolveQr(invoice, profile);
  const totals = computeInvoiceTotals(
    invoice.items,
    invoice.gstEnabled,
    profile?.stateCode || "19",
    invoice.clientSnapshot.stateCode || profile?.stateCode || "19"
  );
  const fmt = (p: Paise) => formatCurrency(p, { locale });
  const isThermal = mode !== "a4";
  const pageWidth = mode === "58mm" ? "58mm" : mode === "80mm" ? "80mm" : "210mm";

  const rowsHtml = totals.lines
    .map(
      (l) => `
      <tr>
        <td>${l.item.name}</td>
        <td style="text-align:right">${l.item.quantity}</td>
        <td style="text-align:right">${fmt(l.lineTotalPaise)}</td>
      </tr>`
    )
    .join("");

  const html = `<!doctype html>
  <html>
  <head>
    <meta charset="utf-8" />
    <title>Invoice ${invoice.invoiceNumber}</title>
    <style>
      @page { size: ${isThermal ? `${pageWidth} auto` : "A4"}; margin: ${isThermal ? "3mm" : "12mm"}; }
      body { font-family: ${isThermal ? "monospace" : "system-ui, sans-serif"}; font-size: ${isThermal ? "11px" : "13px"}; color: #111; max-width: ${pageWidth}; margin: 0 auto; }
      h1 { font-size: ${isThermal ? "14px" : "20px"}; margin: 0; }
      table { width: 100%; border-collapse: collapse; margin: 10px 0; }
      th, td { border-bottom: 1px dashed #ccc; padding: 4px 2px; text-align: left; }
      .tot { font-weight: bold; font-size: ${isThermal ? "13px" : "16px"}; }
      .center { text-align: center; }
    </style>
  </head>
  <body>
    <div class="${isThermal ? "center" : ""}">
      <h1>${profile?.businessName || "Hisaab Invoice"}</h1>
      ${profile?.gstin ? `<div>GSTIN: ${profile.gstin}</div>` : ""}
      <div>#${invoice.invoiceNumber} · ${invoice.issueDate}</div>
    </div>
    <hr />
    <div><strong>Bill To:</strong> ${invoice.clientSnapshot.name}</div>
    <table>
      <thead><tr><th>Item</th><th style="text-align:right">Qty</th><th style="text-align:right">Total</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div style="text-align:right">
      <div>Subtotal: ${fmt(totals.subtotal)}</div>
      ${invoice.gstEnabled && !totals.isInterState ? `<div>CGST: ${fmt(totals.cgstTotal)} | SGST: ${fmt(totals.sgstTotal)}</div>` : ""}
      ${invoice.gstEnabled && totals.isInterState ? `<div>IGST: ${fmt(totals.igstTotal)}</div>` : ""}
      <div class="tot">Grand Total: ${fmt(totals.grandTotal)}</div>
    </div>
    <div style="margin-top:8px;font-size:10px">${amountToIndianWords(totals.grandTotal)}</div>
    ${qrDataUrl ? `<div class="center" style="margin-top:10px"><img src="${qrDataUrl}" width="110" height="110" /><div style="font-size:10px">Scan & Pay · ${profile?.upiId}</div></div>` : ""}
    <script>window.onload = () => { window.print(); };</script>
  </body>
  </html>`;

  const win = window.open("", "_blank", "width=820,height=900");
  if (!win) return;
  win.document.write(html);
  win.document.close();
}