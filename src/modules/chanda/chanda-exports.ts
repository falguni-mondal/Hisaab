import { exportFile } from "@/lib/export-file";
import { formatCurrency, paiseToRupees } from "@/lib/money";
import {
  BOOK_TYPE_CONFIG,
  computeBookSummary,
  getEntryDue,
} from "@/modules/chanda/book-config";
import type { ChandaBook, ChandaEntry, NumberingLocale } from "@/types/hisaab";

function safeFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

/** Exports the active Chanda/Multi-Purpose book to a styled `.xlsx` with live `=SUM(...)` formulas. */
export async function exportChandaExcel(
  book: ChandaBook,
  entries: readonly ChandaEntry[]
): Promise<void> {
  const { default: writeExcelFile } = await import(
    "write-excel-file/universal-single-thread"
  );

  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const headerRow = [
    { value: "S.No", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: meta.entryLabel, fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: "Phone", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: `${meta.targetLabel} (₹)`, fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: `${meta.paidLabel} (₹)`, fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: `${meta.dueLabel} (₹)`, fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: meta.refLabel, fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: "Mode", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: "Date", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: "Collector", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
    { value: "Note", fontWeight: "bold", backgroundColor: "#132238", color: "#FFFFFF" },
  ];

  const dataRows = entries.map((e, idx) => [
    { type: Number, value: e.serialNo || idx + 1 },
    { type: String, value: e.name },
    { type: String, value: e.phone ?? "" },
    { type: Number, value: paiseToRupees(e.payToAmount), format: "#,##0.00" },
    { type: Number, value: paiseToRupees(e.paidAmount), format: "#,##0.00" },
    { type: Number, value: paiseToRupees(getEntryDue(e)), format: "#,##0.00" },
    { type: String, value: e.receiptNo || "" },
    { type: String, value: e.paymentMode.toUpperCase() },
    { type: String, value: e.date },
    { type: String, value: e.collectorName || "" },
    { type: String, value: e.note || "" },
  ]);

  const lastDataRow = entries.length + 1;
  const totalRow =
    entries.length > 0
      ? [
          { value: "" },
          { value: "TOTAL", fontWeight: "bold", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          {
            type: "Formula",
            value: `SUM(D2:D${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          {
            type: "Formula",
            value: `SUM(E2:E${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          {
            type: "Formula",
            value: `SUM(F2:F${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
        ]
      : [];

  const rows = [headerRow, ...dataRows, ...(totalRow.length ? [totalRow] : [])];

  const blob = await writeExcelFile([
    {
      sheet: meta.shortLabel.slice(0, 31),
      data: rows as never,
      stickyRowsCount: 1,
      columns: [
        { width: 7 },
        { width: 26 },
        { width: 15 },
        { width: 15 },
        { width: 15 },
        { width: 15 },
        { width: 16 },
        { width: 10 },
        { width: 13 },
        { width: 18 },
        { width: 24 },
      ],
    },
  ]).toBlob();

  await exportFile({
    blob,
    filename: `${safeFilename(book.title)}-${book.year}.xlsx`,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    title: `${book.title} (${book.year})`,
  });
}

/** Exports the active book to a clean printable vector PDF report. */
export async function exportChandaPdf(
  book: ChandaBook,
  entries: readonly ChandaEntry[],
  locale: NumberingLocale
): Promise<void> {
  const React = await import("react");
  const { Document, Page, StyleSheet, Text, View, pdf } = await import(
    "@react-pdf/renderer"
  );

  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const summary = computeBookSummary(entries);

  const styles = StyleSheet.create({
    page: { padding: 28, fontSize: 9, fontFamily: "Helvetica", color: "#132238" },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      borderBottomWidth: 1.5,
      borderBottomColor: "#0D9488",
      paddingBottom: 10,
      marginBottom: 12,
    },
    title: { fontSize: 16, fontWeight: "bold", color: "#132238" },
    subtitle: { fontSize: 9, color: "#526074", marginTop: 2 },
    kpiRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
    kpiBox: {
      flex: 1,
      backgroundColor: "#F8F7F4",
      borderWidth: 1,
      borderColor: "#E2E8F0",
      borderRadius: 6,
      padding: 8,
    },
    kpiLabel: { fontSize: 7.5, color: "#526074", textTransform: "uppercase" },
    kpiVal: { fontSize: 11, fontWeight: "bold", marginTop: 3 },
    tableHeader: {
      flexDirection: "row",
      backgroundColor: "#132238",
      color: "#FFFFFF",
      paddingVertical: 6,
      paddingHorizontal: 6,
      fontWeight: "bold",
      fontSize: 8,
    },
    row: {
      flexDirection: "row",
      borderBottomWidth: 0.5,
      borderBottomColor: "#E2E8F0",
      paddingVertical: 5,
      paddingHorizontal: 6,
    },
    rowAlt: { backgroundColor: "#F8FAFC" },
    cNo: { width: "6%" },
    cName: { width: "26%" },
    cTarget: { width: "14%", textAlign: "right" },
    cPaid: { width: "14%", textAlign: "right" },
    cDue: { width: "14%", textAlign: "right" },
    cRef: { width: "14%", paddingLeft: 6 },
    cDate: { width: "12%", textAlign: "right" },
    footer: {
      marginTop: 14,
      fontSize: 8,
      color: "#64748B",
      flexDirection: "row",
      justifyContent: "space-between",
    },
  });

  const doc = React.createElement(
    Document,
    null,
    React.createElement(
      Page,
      { size: "A4", style: styles.page },
      React.createElement(
        View,
        { style: styles.header },
        React.createElement(
          View,
          null,
          React.createElement(Text, { style: styles.title }, `${book.title} (${book.year})`),
          React.createElement(
            Text,
            { style: styles.subtitle },
            `${meta.label} · ${summary.paidCount}/${summary.totalEntries} Paid · ${summary.progressPct}% Complete`
          )
        ),
        React.createElement(
          Text,
          { style: styles.subtitle },
          `Generated ${new Date().toISOString().slice(0, 10)}`
        )
      ),
      React.createElement(
        View,
        { style: styles.kpiRow },
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(Text, { style: styles.kpiLabel }, `Total ${meta.targetLabel}`),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            formatCurrency(summary.totalTarget, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(Text, { style: styles.kpiLabel }, `Total ${meta.paidLabel}`),
          React.createElement(
            Text,
            { style: { ...styles.kpiVal, color: "#16A34A" } },
            formatCurrency(summary.totalCollected, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(Text, { style: styles.kpiLabel }, `Total ${meta.dueLabel}`),
          React.createElement(
            Text,
            { style: { ...styles.kpiVal, color: "#E11D48" } },
            formatCurrency(summary.totalDue, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(Text, { style: styles.kpiLabel }, "Realized / Expected Avg"),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            `${formatCurrency(summary.realizedAverage, { locale, omitZeroPaise: true })} / ${formatCurrency(summary.expectedAverage, { locale, omitZeroPaise: true })}`
          )
        )
      ),
      React.createElement(
        View,
        { style: styles.tableHeader },
        React.createElement(Text, { style: styles.cNo }, "#"),
        React.createElement(Text, { style: styles.cName }, meta.entryLabel),
        React.createElement(Text, { style: styles.cTarget }, meta.targetLabel),
        React.createElement(Text, { style: styles.cPaid }, meta.paidLabel),
        React.createElement(Text, { style: styles.cDue }, meta.dueLabel),
        React.createElement(Text, { style: styles.cRef }, meta.refLabel),
        React.createElement(Text, { style: styles.cDate }, "Date")
      ),
      ...entries.map((e, idx) =>
        React.createElement(
          View,
          {
            key: e.id,
            style: idx % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row,
            wrap: false,
          },
          React.createElement(Text, { style: styles.cNo }, String(e.serialNo || idx + 1)),
          React.createElement(
            Text,
            { style: styles.cName },
            e.phone ? `${e.name} (${e.phone})` : e.name
          ),
          React.createElement(
            Text,
            { style: styles.cTarget },
            formatCurrency(e.payToAmount, { locale })
          ),
          React.createElement(
            Text,
            { style: styles.cPaid },
            formatCurrency(e.paidAmount, { locale })
          ),
          React.createElement(
            Text,
            { style: styles.cDue },
            formatCurrency(getEntryDue(e), { locale })
          ),
          React.createElement(Text, { style: styles.cRef }, e.receiptNo || "—"),
          React.createElement(Text, { style: styles.cDate }, e.date)
        )
      ),
      React.createElement(
        View,
        { style: styles.footer },
        React.createElement(Text, null, "Hisaab · Local-First Collection Ledger"),
        React.createElement(Text, null, `Entries: ${entries.length}`)
      )
    )
  );

  const blob = await pdf(doc).toBlob();
  await exportFile({
    blob,
    filename: `${safeFilename(book.title)}-${book.year}.pdf`,
    mimeType: "application/pdf",
    title: `${book.title} (${book.year}) PDF`,
  });
}