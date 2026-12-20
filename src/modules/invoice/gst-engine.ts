import QRCode from "qrcode";
import { calculatePercentagePaise, paiseToRupees } from "@/lib/money";
import type { InvoiceLineItem, Paise } from "@/types/hisaab";

export const INDIAN_STATES: readonly { code: string; name: string }[] = [
  { code: "01", name: "Jammu & Kashmir" },
  { code: "06", name: "Haryana" },
  { code: "07", name: "Delhi" },
  { code: "08", name: "Rajasthan" },
  { code: "09", name: "Uttar Pradesh" },
  { code: "10", name: "Bihar" },
  { code: "18", name: "Assam" },
  { code: "19", name: "West Bengal" },
  { code: "20", name: "Jharkhand" },
  { code: "21", name: "Odisha" },
  { code: "23", name: "Madhya Pradesh" },
  { code: "24", name: "Gujarat" },
  { code: "27", name: "Maharashtra" },
  { code: "29", name: "Karnataka" },
  { code: "32", name: "Kerala" },
  { code: "33", name: "Tamil Nadu" },
  { code: "36", name: "Telangana" },
  { code: "37", name: "Andhra Pradesh" },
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
  clientStateCode: string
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

  return {
    isInterState,
    lines,
    subtotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    grandTotal: subtotal + cgstTotal + sgstTotal + igstTotal,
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