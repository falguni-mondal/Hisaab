import { exportFile } from "@/lib/export-file";
import { formatDisplayDate } from "@/lib/utils";
import { formatCurrency } from "@/lib/money";
import type { TripAnalytics } from "@/modules/trip/settlement-engine";
import type { NumberingLocale, Paise, Trip, TripExpense } from "@/types/hisaab";

function safeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

/** Lazy-loaded vector PDF report of Trip Summary, Balances, Min-Cash-Flow Settlements & Expenses. */
export async function exportTripPdf(params: {
  trip: Trip;
  expenses: readonly TripExpense[];
  analytics: TripAnalytics;
  locale: NumberingLocale;
}): Promise<void> {
  const { trip, expenses, analytics, locale } = params;
  const React = await import("react");
  const { Document, Page, StyleSheet, Text, View, pdf } = await import(
    "@react-pdf/renderer"
  );
  const fmt = (p: Paise, showSign = false) => {
    const sign = showSign && p > 0 ? "+" : p < 0 ? "-" : "";
    return `${sign}Rs. ${formatCurrency(Math.abs(p), { locale, hideSymbol: true })}`;
  };

  const styles = StyleSheet.create({
    page: { padding: 28, fontSize: 9, fontFamily: "Helvetica", color: "#132238" },
    header: {
      borderBottomWidth: 1.5,
      borderBottomColor: "#0D9488",
      paddingBottom: 10,
      marginBottom: 12,
      flexDirection: "row",
      justifyContent: "space-between",
    },
    title: { fontSize: 16, fontWeight: "bold" },
    sub: { fontSize: 8.5, color: "#526074", marginTop: 2 },
    kpiRow: { flexDirection: "row", gap: 8, marginBottom: 14 },
    kpi: {
      flex: 1,
      backgroundColor: "#F8F7F4",
      borderWidth: 1,
      borderColor: "#E2E8F0",
      borderRadius: 6,
      padding: 8,
    },
    kpiLabel: { fontSize: 7.5, color: "#526074", textTransform: "uppercase" },
    kpiVal: { fontSize: 11, fontWeight: "bold", marginTop: 3 },
    sectionTitle: {
      fontSize: 11,
      fontWeight: "bold",
      marginTop: 10,
      marginBottom: 6,
      color: "#132238",
    },
    tableHeader: {
      flexDirection: "row",
      backgroundColor: "#132238",
      color: "#FFFFFF",
      padding: 6,
      fontWeight: "bold",
      fontSize: 8,
    },
    row: {
      flexDirection: "row",
      borderBottomWidth: 0.5,
      borderBottomColor: "#E2E8F0",
      padding: 5.5,
    },
    rowAlt: { backgroundColor: "#F8FAFC" },
    transferBox: {
      backgroundColor: "#F0FDFA",
      borderWidth: 1,
      borderColor: "#99F6E4",
      borderRadius: 6,
      padding: 8,
      marginBottom: 6,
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
          React.createElement(Text, { style: styles.title }, trip.title),
          React.createElement(
            Text,
            { style: styles.sub },
            `${formatDisplayDate(trip.startDate)} to ${formatDisplayDate(trip.endDate)} · ${analytics.tripDays} days · ${analytics.balances.length} travelers`
          )
        ),
        React.createElement(
          Text,
          { style: styles.sub },
          `Generated ${formatDisplayDate(new Date())}`
        )
      ),
      React.createElement(
        View,
        { style: styles.kpiRow },
        React.createElement(
          View,
          { style: styles.kpi },
          React.createElement(Text, { style: styles.kpiLabel }, "Total Spend"),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            fmt(analytics.totalSpend)
          )
        ),
        React.createElement(
          View,
          { style: styles.kpi },
          React.createElement(Text, { style: styles.kpiLabel }, "Avg / Person"),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            fmt(analytics.avgPerPerson)
          )
        ),
        React.createElement(
          View,
          { style: styles.kpi },
          React.createElement(Text, { style: styles.kpiLabel }, "Avg / Day"),
          React.createElement(
            Text,
            { style: styles.kpiVal },
            fmt(analytics.avgPerDay)
          )
        ),
        trip.kittyEnabled
          ? React.createElement(
              View,
              { style: styles.kpi },
              React.createElement(Text, { style: styles.kpiLabel }, "Kitty Left"),
              React.createElement(
                Text,
                { style: styles.kpiVal },
                fmt(analytics.kittyRemaining)
              )
            )
          : null
      ),
      React.createElement(
        Text,
        { style: styles.sectionTitle },
        "Minimal Settlement Transfers"
      ),
      analytics.transfers.length === 0
        ? React.createElement(
            Text,
            { style: styles.sub },
            "All balances are settled."
          )
        : analytics.transfers.map((t, idx) =>
            React.createElement(
              View,
              { key: `${t.fromId}-${t.toId}-${idx}`, style: styles.transferBox, wrap: false },
              React.createElement(
                Text,
                null,
                `${idx + 1}. ${t.fromName}  ->  ${t.toName}${t.isKittyRefund ? " (Kitty Refund)" : t.isKittyTopUp ? " (Kitty Top-Up)" : ""}`
              ),
              React.createElement(
                Text,
                { style: { fontWeight: "bold", color: "#0D9488" } },
                fmt(t.amount)
              )
            )
          ),
      React.createElement(
        Text,
        { style: styles.sectionTitle },
        "Member Balances"
      ),
      React.createElement(
        View,
        { style: styles.tableHeader },
        React.createElement(Text, { style: { width: "28%" } }, "Member"),
        React.createElement(
          Text,
          { style: { width: "24%", textAlign: "right" } },
          "Paid + Kitty"
        ),
        React.createElement(
          Text,
          { style: { width: "24%", textAlign: "right" } },
          "Fair Share"
        ),
        React.createElement(
          Text,
          { style: { width: "24%", textAlign: "right" } },
          "Net Balance"
        )
      ),
      ...analytics.balances.map((b, i) =>
        React.createElement(
          View,
          {
            key: b.memberId,
            style: i % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row,
            wrap: false,
          },
          React.createElement(Text, { style: { width: "28%" } }, b.name),
          React.createElement(
            Text,
            { style: { width: "24%", textAlign: "right" } },
            fmt(b.totalContributed)
          ),
          React.createElement(
            Text,
            { style: { width: "24%", textAlign: "right" } },
            fmt(b.totalConsumed)
          ),
          React.createElement(
            Text,
            {
              style: {
                width: "24%",
                textAlign: "right",
                fontWeight: "bold",
                color:
                  b.netBalance > 0
                    ? "#16A34A"
                    : b.netBalance < 0
                      ? "#E11D48"
                      : "#64748B",
              },
            },
            fmt(b.netBalance, true)
          )
        )
      ),
      React.createElement(
        Text,
        { style: styles.sectionTitle },
        `Expenses (${expenses.length})`
      ),
      React.createElement(
        View,
        { style: styles.tableHeader },
        React.createElement(Text, { style: { width: "16%" } }, "Date"),
        React.createElement(Text, { style: { width: "36%" } }, "Expense"),
        React.createElement(Text, { style: { width: "16%" } }, "Category"),
        React.createElement(Text, { style: { width: "14%" } }, "Split"),
        React.createElement(
          Text,
          { style: { width: "18%", textAlign: "right" } },
          "Amount"
        )
      ),
      ...expenses.map((exp, i) =>
        React.createElement(
          View,
          {
            key: exp.id,
            style: i % 2 === 1 ? [styles.row, styles.rowAlt] : styles.row,
            wrap: false,
          },
          React.createElement(Text, { style: { width: "16%" } }, formatDisplayDate(exp.date)),
          React.createElement(
            Text,
            { style: { width: "36%" } },
            exp.paidFromKitty ? `${exp.title} (Kitty)` : exp.title
          ),
          React.createElement(
            Text,
            { style: { width: "16%", textTransform: "capitalize" } },
            exp.category
          ),
          React.createElement(
            Text,
            { style: { width: "14%", textTransform: "capitalize" } },
            exp.splitMethod
          ),
          React.createElement(
            Text,
            { style: { width: "18%", textAlign: "right", fontWeight: "bold" } },
            fmt(exp.totalAmount)
          )
        )
      )
    )
  );

  const blob = await pdf(doc).toBlob();
  await exportFile({
    blob,
    filename: `${safeSlug(trip.title)}-settlement.pdf`,
    mimeType: "application/pdf",
    title: `${trip.title} Settlement Report`,
  });
}