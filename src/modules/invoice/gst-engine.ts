import QRCode from "qrcode";
import { calculatePercentagePaise, paiseToRupees } from "@/lib/money";
import type { InvoiceLineItem, Paise } from "@/types/hisaab";

export const INDIAN_STATES: readonly { code: string; name: string }[] = [
  { code: "01", name: "Jammu & Kashmir" },
  { code: "02", name: "Himachal Pradesh" },
  { code: "03", name: "Punjab" },
  { code: "04", name: "Chandigarh" },
  { code: "05", name: "Uttarakhand" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "11", name: "Sikkim" },
  { code: "12", name: "Arunachal Pradesh" },
  { code: "13", name: "Nagaland" },
  { code: "14", name: "Manipur" },
  { code: "15", name: "Mizoram" },
  { code: "16", name: "Tripura" },
  { code: "17", name: "Meghalaya" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "22", name: "Chhattisgarh" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "26", name: "Dadra & Nagar Haveli and Daman & Diu" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "30", name: "Goa" },
  { code: "31", name: "Lakshadweep" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "34", name: "Puducherry" },
  { code: "35", name: "Andaman & Nicobar Islands" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
  { code: "38", name: "Ladakh" },
];

export interface ComputedInvoiceLine {
  item: InvoiceLineItem;
  grossPaise: Paise;
  discountPaise: Paise;
  taxablePaise: Paise;
  cgstPaise: Paise;
  sgstPaise: Paise;
  igstPaise: Paise;
  lineTotalPaise: Paise;
}

export interface ComputedInvoiceTotals {
  isInterState: boolean;
  lines: ComputedInvoiceLine[];
  subtotal: Paise;
  cgstTotal: Paise;
  sgstTotal: Paise;
  igstTotal: Paise;
  settlementWaiver: Paise;
  grandTotal: Paise;
}

/**
 * Computes exact integer-paise GST breakdown:
 * - Intra-state (same state code) → splits GST into CGST + SGST
 * - Inter-state (different state codes) → full IGST
 */
export function computeInvoiceTotals(
  items: readonly InvoiceLineItem[],
  gstEnabled: boolean,
  supplierStateCode: string,
  clientStateCode: string,
  settlementWaiver: Paise = 0
): ComputedInvoiceTotals {
  const isInterState =
    Boolean(supplierStateCode) &&
    Boolean(clientStateCode) &&
    supplierStateCode !== clientStateCode;

  let subtotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;

  const lines: ComputedInvoiceLine[] = items.map((item) => {
    const grossPaise = Math.round(item.quantity * item.unitPrice);
    const discountPaise = calculatePercentagePaise(
      grossPaise,
      Math.max(0, Math.min(100, item.discountPercent || 0))
    );
    const taxablePaise = Math.max(0, grossPaise - discountPaise);

    let cgstPaise = 0;
    let sgstPaise = 0;
    let igstPaise = 0;

    if (gstEnabled && item.gstRate > 0) {
      const totalTax = calculatePercentagePaise(taxablePaise, item.gstRate);
      if (isInterState) {
        igstPaise = totalTax;
      } else {
        cgstPaise = Math.floor(totalTax / 2);
        sgstPaise = totalTax - cgstPaise;
      }
    }

    subtotal += taxablePaise;
    cgstTotal += cgstPaise;
    sgstTotal += sgstPaise;
    igstTotal += igstPaise;

    return {
      item,
      grossPaise,
      discountPaise,
      taxablePaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      lineTotalPaise: taxablePaise + cgstPaise + sgstPaise + igstPaise,
    };
  });

  const rawGrandTotal = subtotal + cgstTotal + sgstTotal + igstTotal;
  const clampedWaiver = Math.max(
    0,
    Math.min(Math.round(settlementWaiver || 0), rawGrandTotal)
  );

  return {
    isInterState,
    lines,
    subtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    settlementWaiver: clampedWaiver,
    grandTotal: rawGrandTotal - clampedWaiver,
  };
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountPaise: Paise;
  note: string;
}): string {
  const am = paiseToRupees(Math.max(0, params.amountPaise)).toFixed(2);
  const query = new URLSearchParams({
    pa: params.upiId.trim(),
    pn: params.payeeName.trim() || "Merchant",
    am,
    cu: "INR",
    tn: params.note.trim().slice(0, 50),
  });
  return `upi://pay?${query.toString()}`;
}

export async function generateUpiQrDataUrl(upiUri: string): Promise<string> {
  return QRCode.toDataURL(upiUri, {
    width: 240,
    margin: 1,
    color: { dark: "#132238", light: "#FFFFFF" },
  });
}