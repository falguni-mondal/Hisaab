"use client";

import React from "react";
import { exportFile } from "@/lib/export-file";
import { formatDisplayDate, getLocalIsoDate } from "@/lib/utils";
import { formatCurrency, paiseToRupees } from "@/lib/money";
import { computeDebtEntry } from "@/modules/debt/interest-engine";
import type {
  DebtContact,
  DebtEntry,
  DebtPayment,
  NumberingLocale,
  Paise,
} from "@/types/hisaab";

/** 1. Full Udhaar Ledger Styled Excel (.xlsx) with real =SUM(...) formulas */
export async function exportDebtExcel(
  contacts: DebtContact[],
  entries: DebtEntry[],
  payments: DebtPayment[]
): Promise<void> {
  const { default: writeExcelFile } = await import(
    "write-excel-file/universal-single-thread"
  );

  const contactMap = new Map(contacts.map((c) => [c.id, c]));

  const headerRow = [
    { value: "Person", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Direction", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Start Date", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Principal (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Interest (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Paid (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Pending (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Status", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Note", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
  ];

  const dataRows = entries.map((e) => {
    const comp = computeDebtEntry(e, payments);
    const person = contactMap.get(e.contactId)?.name ?? "Unknown";
    return [
      { type: String, value: person },
      { type: String, value: e.direction === "receive" ? "TO RECEIVE" : "TO PAY" },
      { type: String, value: formatDisplayDate(e.startDate) },
      { type: Number, value: paiseToRupees(comp.principalPaise), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(comp.interestPaise), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(comp.paidPaise), format: "#,##0.00" },
      { type: Number, value: paiseToRupees(comp.remainingPaise), format: "#,##0.00" },
      { type: String, value: e.settled || comp.remainingPaise === 0 ? "SETTLED" : comp.agingBadge ? `OVERDUE (${comp.agingBadge})` : "OPEN" },
      { type: String, value: e.note || "-" },
    ];
  });

  const lastRow = entries.length + 1;
  const receiveCount = entries.filter((e) => e.direction === "receive").length;
  const payCount = entries.length - receiveCount;
  const sumIf = (dir: "TO RECEIVE" | "TO PAY", col: string) =>
    entries.length > 0
      ? `=SUMIF(B2:B${lastRow},"${dir}",${col}2:${col}${lastRow})`
      : "=0";

  const receiveTotalRow = [
    { value: "TOTAL TO RECEIVE", fontWeight: "bold" as const, backgroundColor: "#ECFDF5" },
    { value: "TO RECEIVE", fontWeight: "bold" as const, backgroundColor: "#ECFDF5" },
    { value: `${receiveCount} entries`, fontWeight: "bold" as const, backgroundColor: "#ECFDF5" },
    { type: "Formula" as const, value: sumIf("TO RECEIVE", "D"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#ECFDF5" },
    { type: "Formula" as const, value: sumIf("TO RECEIVE", "E"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#ECFDF5" },
    { type: "Formula" as const, value: sumIf("TO RECEIVE", "F"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#ECFDF5" },
    { type: "Formula" as const, value: sumIf("TO RECEIVE", "G"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#ECFDF5" },
    { value: "", backgroundColor: "#ECFDF5" },
    { value: "", backgroundColor: "#ECFDF5" },
  ];

  const payTotalRow = [
    { value: "TOTAL TO PAY", fontWeight: "bold" as const, backgroundColor: "#FFF1F2" },
    { value: "TO PAY", fontWeight: "bold" as const, backgroundColor: "#FFF1F2" },
    { value: `${payCount} entries`, fontWeight: "bold" as const, backgroundColor: "#FFF1F2" },
    { type: "Formula" as const, value: sumIf("TO PAY", "D"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#FFF1F2" },
    { type: "Formula" as const, value: sumIf("TO PAY", "E"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#FFF1F2" },
    { type: "Formula" as const, value: sumIf("TO PAY", "F"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#FFF1F2" },
    { type: "Formula" as const, value: sumIf("TO PAY", "G"), fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#FFF1F2" },
    { value: "", backgroundColor: "#FFF1F2" },
    { value: "", backgroundColor: "#FFF1F2" },
  ];

  const netRowIdx = lastRow + 1;
  const netRow = [
    { value: "NET RECEIVABLE (RECEIVE - PAY)", fontWeight: "bold" as const, backgroundColor: "#F8F7F4" },
    { value: "", backgroundColor: "#F8F7F4" },
    { value: `${entries.length} total`, fontWeight: "bold" as const, backgroundColor: "#F8F7F4" },
    { type: "Formula" as const, value: `=D${netRowIdx}-D${netRowIdx + 1}`, fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#F8F7F4" },
    { type: "Formula" as const, value: `=E${netRowIdx}-E${netRowIdx + 1}`, fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#F8F7F4" },
    { type: "Formula" as const, value: `=F${netRowIdx}-F${netRowIdx + 1}`, fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#F8F7F4" },
    { type: "Formula" as const, value: `=G${netRowIdx}-G${netRowIdx + 1}`, fontWeight: "bold" as const, format: "#,##0.00", backgroundColor: "#F8F7F4" },
    { value: "", backgroundColor: "#F8F7F4" },
    { value: "", backgroundColor: "#F8F7F4" },
  ];

  const blob = await writeExcelFile([
    {
      sheet: "Udhaar Ledger",
      data: [headerRow, ...dataRows, receiveTotalRow, payTotalRow, netRow] as never,
      stickyRowsCount: 1,
      columns: [
        { width: 20 },
        { width: 13 },
        { width: 13 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 16 },
        { width: 26 },
      ],
    },
  ]).toBlob();

  await exportFile({
    blob,
    filename: `hisaab-udhaar-ledger-${getLocalIsoDate()}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    title: "Hisaab Udhaar Ledger Excel",
  });
}

/** 2. Individual Contact PDF Passbook (lazy-loaded @react-pdf/renderer) */
export async function exportContactDebtPdf(
  contact: DebtContact,
  entries: DebtEntry[],
  payments: DebtPayment[],
  locale: NumberingLocale
): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import(
    "@react-pdf/renderer"
  );

  const styles = StyleSheet.create({
    page: { padding: 28, fontSize: 9, fontFamily: "Helvetica", color: "#132238" },
    title: { fontSize: 16, fontWeight: "bold", color: "#0D9488" },
    sub: { fontSize: 8.5, color: "#52627A", marginTop: 3, marginBottom: 14 },
    sectionTitle: { fontSize: 11, fontWeight: "bold", marginTop: 12, marginBottom: 6 },
    head: { flexDirection: "row", backgroundColor: "#132238", color: "#FFFFFF", padding: 6, fontWeight: "bold" },
    row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#E5E3DC", paddingVertical: 5, paddingHorizontal: 6 },
    c1: { width: "16%" },
    c2: { width: "26%" },
    c3: { width: "16%", textAlign: "right" },
    c4: { width: "14%", textAlign: "right" },
    c5: { width: "14%", textAlign: "right" },
    c6: { width: "14%", textAlign: "right" },
  });

  const fmt = (p: Paise) => `Rs. ${formatCurrency(p, { locale, hideSymbol: true })}`;

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(Text, { style: styles.title }, `Udhaar Passbook — ${contact.name}`),
      React.createElement(
        Text,
        { style: styles.sub },
        `Phone: ${contact.phone || "-"} · UPI: ${contact.upiId || "-"} · Generated ${formatDisplayDate(new Date())}`
      ),
      React.createElement(Text, { style: styles.sectionTitle }, "Active & Historical Entries"),
      React.createElement(
        View,
        { style: styles.head },
        React.createElement(Text, { style: styles.c1 }, "Date"),
        React.createElement(Text, { style: styles.c2 }, "Type / Note"),
        React.createElement(Text, { style: styles.c3 }, "Principal"),
        React.createElement(Text, { style: styles.c4 }, "Interest"),
        React.createElement(Text, { style: styles.c5 }, "Paid"),
        React.createElement(Text, { style: styles.c6 }, "Pending")
      ),
      ...entries.map((e) => {
        const c = computeDebtEntry(e, payments);
        return React.createElement(
          View,
          { key: e.id, style: styles.row },
          React.createElement(Text, { style: styles.c1 }, formatDisplayDate(e.startDate)),
          React.createElement(
            Text,
            { style: styles.c2 },
            `${e.direction === "receive" ? "To Receive" : "To Pay"} — ${e.note || "-"}`
          ),
          React.createElement(Text, { style: styles.c3 }, fmt(c.principalPaise)),
          React.createElement(Text, { style: styles.c4 }, fmt(c.interestPaise)),
          React.createElement(Text, { style: styles.c5 }, fmt(c.paidPaise)),
          React.createElement(Text, { style: styles.c6 }, fmt(c.remainingPaise))
        );
      }),
      React.createElement(Text, { style: styles.sectionTitle }, "Partial Payment Timeline"),
      ...payments.map((p) =>
        React.createElement(
          View,
          { key: p.id, style: styles.row },
          React.createElement(Text, { style: { width: "20%" } }, formatDisplayDate(p.date)),
          React.createElement(Text, { style: { width: "55%" } }, `${p.paymentMode.toUpperCase()} · ${p.note || "Partial payment"}`),
          React.createElement(Text, { style: { width: "25%", textAlign: "right" } }, fmt(p.amount))
        )
      )
    )
  );

  const blob = await pdf(doc).toBlob();
  const slug = contact.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await exportFile({
    blob,
    filename: `hisaab-udhaar-${slug}.pdf`,
    mimeType: "application/pdf",
    title: `${contact.name} Udhaar Passbook`,
  });
}