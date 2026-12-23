import { exportFile } from "@/lib/export-file";
import { formatDisplayDate } from "@/lib/utils";
import { formatCurrency, paiseToRupees } from "@/lib/money";
import {
  BOOK_TYPE_CONFIG,
  computeBookSummary,
  getEntryDue,
  resolveBookColumns,
} from "@/modules/chanda/book-config";
import type { ChandaBook, ChandaEntry, NumberingLocale } from "@/types/hisaab";

function safeFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

function escapeCsvCell(val: string | number): string {
  const str = String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Exports the active Chanda/Multi-Purpose book to RFC-4180 UTF-8 CSV (synced with column toggles). */
export async function exportChandaCsv(
  book: ChandaBook,
  entries: readonly ChandaEntry[]
): Promise<void> {
  const meta = BOOK_TYPE_CONFIG[book.bookType];
  const { showSerialNo, showDate } = resolveBookColumns(book);

  const headers: string[] = [
    ...(showSerialNo ? ["S.No"] : []),
    meta.entryLabel,
    "Phone",
    `${meta.targetLabel} (INR)`,
    `${meta.paidLabel} (INR)`,
    `${meta.dueLabel} (INR)`,
    meta.refLabel,
    "Mode",
    ...(showDate ? ["Date"] : []),
    "Collector",
    "Note",
  ];

  const lines: string[] = [headers.map(escapeCsvCell).join(",")];

  for (let idx = 0; idx < entries.length; idx += 1) {
    const e = entries[idx];
    const row: (string | number)[] = [
      ...(showSerialNo ? [e.serialNo || idx + 1] : []),
      e.name,
      e.phone ?? "",
      paiseToRupees(e.payToAmount).toFixed(2),
      paiseToRupees(e.paidAmount).toFixed(2),
      paiseToRupees(getEntryDue(e)).toFixed(2),
      e.receiptNo || "",
      e.paymentMode.toUpperCase(),
      ...(showDate ? [e.date] : []),
      e.collectorName || "",
      e.note || "",
    ];
    lines.push(row.map(escapeCsvCell).join(","));
  }

  // UTF-8 BOM ensures Excel on Windows displays Hindi/Bengali characters cleanly
  const csvContent = `\uFEFF${lines.join("\r\n")}`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });

  await exportFile({
    blob,
    filename: `${safeFilename(book.title)}-${book.year}.csv`,
    mimeType: "text/csv;charset=utf-8",
    title: `${book.title} (${book.year}) CSV`,
  });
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
  const { showSerialNo, showDate } = resolveBookColumns(book);

  const headerStyle = {
    fontWeight: "bold",
    backgroundColor: "#132238",
    color: "#FFFFFF",
  } as const;

  const headerRow = [
    ...(showSerialNo ? [{ value: "S.No", ...headerStyle }] : []),
    { value: meta.entryLabel, ...headerStyle },
    { value: "Phone", ...headerStyle },
    { value: `${meta.targetLabel} (₹)`, ...headerStyle },
    { value: `${meta.paidLabel} (₹)`, ...headerStyle },
    { value: `${meta.dueLabel} (₹)`, ...headerStyle },
    { value: meta.refLabel, ...headerStyle },
    { value: "Mode", ...headerStyle },
    ...(showDate ? [{ value: "Date", ...headerStyle }] : []),
    { value: "Collector", ...headerStyle },
    { value: "Note", ...headerStyle },
  ];

  const dataRows = entries.map((e, idx) => [
    ...(showSerialNo ? [{ type: Number, value: e.serialNo || idx + 1 }] : []),
    { type: String, value: e.name },
    { type: String, value: e.phone ?? "" },
    { type: Number, value: paiseToRupees(e.payToAmount), format: "#,##0.00" },
    { type: Number, value: paiseToRupees(e.paidAmount), format: "#,##0.00" },
    { type: Number, value: paiseToRupees(getEntryDue(e)), format: "#,##0.00" },
    { type: String, value: e.receiptNo || "" },
    { type: String, value: e.paymentMode.toUpperCase() },
    ...(showDate ? [{ type: String, value: e.date }] : []),
    { type: String, value: e.collectorName || "" },
    { type: String, value: e.note || "" },
  ]);

  // Dynamically compute formula column letters so =SUM(...) stays exact whether S.No is shown or hidden
  const targetCol = showSerialNo ? "D" : "C";
  const paidCol = showSerialNo ? "E" : "D";
  const dueCol = showSerialNo ? "F" : "E";

  const lastDataRow = entries.length + 1;
  const totalRow =
    entries.length > 0
      ? [
          ...(showSerialNo ? [{ value: "", backgroundColor: "#F1F5F9" }] : []),
          { value: "TOTAL", fontWeight: "bold", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          {
            type: "Formula",
            value: `SUM(${targetCol}2:${targetCol}${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          {
            type: "Formula",
            value: `SUM(${paidCol}2:${paidCol}${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          {
            type: "Formula",
            value: `SUM(${dueCol}2:${dueCol}${lastDataRow})`,
            fontWeight: "bold",
            format: "#,##0.00",
            backgroundColor: "#F1F5F9",
          },
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
          ...(showDate ? [{ value: "", backgroundColor: "#F1F5F9" }] : []),
          { value: "", backgroundColor: "#F1F5F9" },
          { value: "", backgroundColor: "#F1F5F9" },
        ]
      : [];

  const rows = [
    headerRow,
    ...dataRows,
    ...(totalRow.length ? [totalRow] : []),
  ];

  const columns = [
    ...(showSerialNo ? [{ width: 7 }] : []),
    { width: 26 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 15 },
    { width: 16 },
    { width: 10 },
    ...(showDate ? [{ width: 13 }] : []),
    { width: 18 },
    { width: 24 },
  ];

  const blob = await writeExcelFile([
    {
      sheet: meta.shortLabel.slice(0, 31),
      data: rows as never,
      stickyRowsCount: 1,
      columns,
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

/** Exports the active book to a clean printable vector PDF report (synced with column toggles). */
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
  const { showSerialNo, showDate } = resolveBookColumns(book);
  const summary = computeBookSummary(entries);

  // Redistribute hidden column widths to Name so the PDF table stays 100% aligned
  const nameWidthPct = 26 + (showSerialNo ? 0 : 6) + (showDate ? 0 : 12);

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
    cName: { width: `${nameWidthPct}%` },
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
          React.createElement(
            Text,
            { style: styles.title },
            `${book.title} (${book.year})`
          ),
          React.createElement(
            Text,
            { style: styles.subtitle },
            `${meta.label} · ${summary.paidCount}/${summary.totalEntries} Paid · ${summary.progressPct}% Complete`
          )
        ),
        React.createElement(
          Text,
          { style: styles.subtitle },
          `Generated ${formatDisplayDate(new Date())}`
        )
      ),
      React.createElement(
        View,
        { style: styles.kpiRow },
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(
            Text,
            { style: styles.kpiLabel },
            `Total ${meta.targetLabel}`
          ),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            formatCurrency(summary.totalTarget, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(
            Text,
            { style: styles.kpiLabel },
            `Total ${meta.paidLabel}`
          ),
          React.createElement(
            Text,
            { style: { ...styles.kpiVal, color: "#16A34A" } },
            formatCurrency(summary.totalCollected, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(
            Text,
            { style: styles.kpiLabel },
            `Total ${meta.dueLabel}`
          ),
          React.createElement(
            Text,
            { style: { ...styles.kpiVal, color: "#E11D48" } },
            formatCurrency(summary.totalDue, { locale })
          )
        ),
        React.createElement(
          View,
          { style: styles.kpiBox },
          React.createElement(
            Text,
            { style: styles.kpiLabel },
            "Realized / Expected Avg"
          ),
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
        showSerialNo ? React.createElement(Text, { style: styles.cNo }, "#") : null,
        React.createElement(Text, { style: styles.cName }, meta.entryLabel),
        React.createElement(Text, { style: styles.cTarget }, meta.targetLabel),
        React.createElement(Text, { style: styles.cPaid }, meta.paidLabel),
        React.createElement(Text, { style: styles.cDue }, meta.dueLabel),
        React.createElement(Text, { style: styles.cRef }, meta.refLabel),
        showDate ? React.createElement(Text, { style: styles.cDate }, "Date") : null
      ),
      ...entries.map((e, idx) =>
        React.createElement(
          View,
          {
            key: e.id,
            style: idx % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row,
            wrap: false,
          },
          showSerialNo
            ? React.createElement(
                Text,
                { style: styles.cNo },
                String(e.serialNo || idx + 1)
              )
            : null,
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
          showDate
            ? React.createElement(Text, { style: styles.cDate }, e.date)
            : null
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
