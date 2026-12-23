"use client";

import React from "react";
import { exportFile } from "@/lib/export-file";
import { formatCurrency, paiseToRupees } from "@/lib/money";
import { formatDisplayDate } from "@/lib/utils";
import type { NumberingLocale, Paise, Wallet, WalletTransaction } from "@/types/hisaab";

export interface PassbookRow {
  tx: WalletTransaction;
  walletName: string;
  runningBalance: Paise;
}

/** 1. CSV Passbook Export */
export async function exportWalletCsv(
  title: string,
  rows: PassbookRow[]
): Promise<void> {
  const header = ["Date", "Wallet", "Type", "Category", "Mode", "Note", "Amount (INR)", "Balance (INR)"];
  const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;

  const lines = [
    header.join(","),
    ...rows.map((r) =>
      [
        formatDisplayDate(r.tx.date),
        escape(r.walletName),
        r.tx.type,
        escape(r.tx.category),
        r.tx.paymentMode.toUpperCase(),
        escape(r.tx.note),
        paiseToRupees(r.tx.amount).toFixed(2),
        paiseToRupees(r.runningBalance).toFixed(2),
      ].join(",")
    ),
  ];

  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await exportFile({
    blob,
    filename: `hisaab-${slug}-passbook.csv`,
    mimeType: "text/csv",
    title: `${title} Passbook CSV`,
  });
}

/** 2. Styled Excel (.xlsx) Export with real =SUM(...) formulas (lazy-loaded) */
export async function exportWalletExcel(
  title: string,
  rows: PassbookRow[]
): Promise<void> {
  const { default: writeExcelFile } = await import(
    "write-excel-file/universal-single-thread"
  );

  type SheetData = Parameters<typeof writeExcelFile>[0];

  const headerRow = [
    { value: "Date", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Wallet", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Type", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Category", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Mode", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Note", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF" },
    { value: "Income (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Expense (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Transfer (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
    { value: "Balance (₹)", fontWeight: "bold" as const, backgroundColor: "#132238", textColor: "#FFFFFF", align: "right" as const },
  ];

  const dataRows = rows.map((r) => [
    { type: String, value: formatDisplayDate(r.tx.date) },
    { type: String, value: r.walletName },
    { type: String, value: r.tx.type.toUpperCase() },
    { type: String, value: r.tx.category },
    { type: String, value: r.tx.paymentMode.toUpperCase() },
    { type: String, value: r.tx.note || "-" },
    {
      type: Number,
      value: r.tx.type === "income" ? paiseToRupees(r.tx.amount) : 0,
      format: "#,##0.00",
    },
    {
      type: Number,
      value: r.tx.type === "expense" ? paiseToRupees(r.tx.amount) : 0,
      format: "#,##0.00",
    },
    {
      type: Number,
      value: r.tx.type === "transfer" ? paiseToRupees(r.tx.amount) : 0,
      format: "#,##0.00",
    },
    {
      type: Number,
      value: paiseToRupees(r.runningBalance),
      format: "#,##0.00",
    },
  ]);

  const lastDataRow = rows.length + 1;
  const totalRow = [
    { value: "TOTAL", fontWeight: "bold" as const, backgroundColor: "#F8F7F4" },
    { value: "" },
    { value: "" },
    { value: "" },
    { value: "" },
    { value: `${rows.length} entries`, fontWeight: "bold" as const },
    {
      type: "Formula" as const,
      value: rows.length > 0 ? `=SUM(G2:G${lastDataRow})` : "=0",
      fontWeight: "bold" as const,
      format: "#,##0.00",
    },
    {
      type: "Formula" as const,
      value: rows.length > 0 ? `=SUM(H2:H${lastDataRow})` : "=0",
      fontWeight: "bold" as const,
      format: "#,##0.00",
    },
    {
      type: "Formula" as const,
      value: rows.length > 0 ? `=SUM(I2:I${lastDataRow})` : "=0",
      fontWeight: "bold" as const,
      format: "#,##0.00",
    },
    { value: "" },
  ];

  const blob = await writeExcelFile([
    {
      sheet: "Passbook",
      data: [headerRow, ...dataRows, totalRow] as never,
      stickyRowsCount: 1,
      columns: [
        { width: 13 },
        { width: 16 },
        { width: 11 },
        { width: 18 },
        { width: 10 },
        { width: 26 },
        { width: 14 },
        { width: 14 },
        { width: 14 },
        { width: 15 },
      ],
    },
  ]).toBlob();

  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await exportFile({
    blob,
    filename: `hisaab-${slug}-passbook.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    title: `${title} Excel Passbook`,
  });
}

/** 3. Vector PDF Passbook Statement via lazy-loaded @react-pdf/renderer */
export async function exportWalletPdf(
  title: string,
  wallets: Wallet[],
  rows: PassbookRow[],
  summary: { balance: Paise; income: Paise; expense: Paise },
  locale: NumberingLocale
): Promise<void> {
  const { Document, Page, Text, View, StyleSheet, pdf } = await import(
    "@react-pdf/renderer"
  );

  const styles = StyleSheet.create({
    page: { padding: 28, fontSize: 9, fontFamily: "Helvetica", color: "#132238" },
    header: { marginBottom: 14, borderBottomWidth: 1, borderBottomColor: "#E5E3DC", paddingBottom: 8 },
    title: { fontSize: 16, fontWeight: "bold", color: "#0D9488" },
    sub: { fontSize: 8.5, color: "#52627A", marginTop: 3 },
    summaryRow: { flexDirection: "row", gap: 10, marginBottom: 14 },
    card: { flex: 1, backgroundColor: "#F8F7F4", padding: 8, borderRadius: 4 },
    cardLabel: { fontSize: 7.5, color: "#52627A" },
    cardVal: { fontSize: 11, fontWeight: "bold", marginTop: 2 },
    tableHead: { flexDirection: "row", backgroundColor: "#132238", color: "#FFFFFF", padding: 6, fontWeight: "bold" },
    row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#E5E3DC", paddingVertical: 5, paddingHorizontal: 6 },
    cDate: { width: "13%" },
    cCat: { width: "20%" },
    cNote: { width: "29%" },
    cMode: { width: "10%" },
    cAmt: { width: "14%", textAlign: "right" },
    cBal: { width: "14%", textAlign: "right" },
  });

  const fmt = (p: Paise) => formatCurrency(p, { locale, hideSymbol: true });

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(
        View,
        { style: styles.header },
        React.createElement(Text, { style: styles.title }, `Hisaab Passbook — ${title}`),
        React.createElement(
          Text,
          { style: styles.sub },
          `Generated ${formatDisplayDate(new Date())} · ${wallets.length} wallet(s) · Currency: INR (Rs.)`
        )
      ),
      React.createElement(
        View,
        { style: styles.summaryRow },
        React.createElement(
          View,
          { style: styles.card },
          React.createElement(Text, { style: styles.cardLabel }, "Closing Balance"),
          React.createElement(Text, { style: styles.cardVal }, `Rs. ${fmt(summary.balance)}`)
        ),
        React.createElement(
          View,
          { style: styles.card },
          React.createElement(Text, { style: styles.cardLabel }, "Total Income"),
          React.createElement(Text, { style: styles.cardVal }, `Rs. ${fmt(summary.income)}`)
        ),
        React.createElement(
          View,
          { style: styles.card },
          React.createElement(Text, { style: styles.cardLabel }, "Total Expense"),
          React.createElement(Text, { style: styles.cardVal }, `Rs. ${fmt(summary.expense)}`)
        )
      ),
      React.createElement(
        View,
        { style: styles.tableHead },
        React.createElement(Text, { style: styles.cDate }, "Date"),
        React.createElement(Text, { style: styles.cCat }, "Category"),
        React.createElement(Text, { style: styles.cNote }, "Note / Wallet"),
        React.createElement(Text, { style: styles.cMode }, "Mode"),
        React.createElement(Text, { style: styles.cAmt }, "Amount"),
        React.createElement(Text, { style: styles.cBal }, "Balance")
      ),
      ...rows.map((r) =>
        React.createElement(
          View,
          { key: r.tx.id, style: styles.row, wrap: false },
          React.createElement(Text, { style: styles.cDate }, formatDisplayDate(r.tx.date)),
          React.createElement(Text, { style: styles.cCat }, r.tx.category),
          React.createElement(
            Text,
            { style: styles.cNote },
            `${r.tx.note || "-"} (${r.walletName})`
          ),
          React.createElement(Text, { style: styles.cMode }, r.tx.paymentMode.toUpperCase()),
          React.createElement(
            Text,
            { style: styles.cAmt },
            `${r.tx.type === "expense" ? "-" : r.tx.type === "income" ? "+" : ""}${fmt(r.tx.amount)}`
          ),
          React.createElement(Text, { style: styles.cBal }, fmt(r.runningBalance))
        )
      )
    )
  );

  const blob = await pdf(doc).toBlob();
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  await exportFile({
    blob,
    filename: `hisaab-${slug}-passbook.pdf`,
    mimeType: "application/pdf",
    title: `${title} PDF Passbook`,
  });
}