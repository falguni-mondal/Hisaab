/** All monetary values are stored strictly as integer paise (₹500.00 = 50000). */
export type Paise = number;

export type ModuleId =
  | "wallet"
  | "invoice"
  | "debt"
  | "calculator"
  | "chanda"
  | "trip";

export type NumberingLocale = "en-IN" | "en-US";
export type PaymentMode = "cash" | "upi" | "bank" | "card" | "other";
export type SyncStatus = "pending" | "synced";

export interface SyncableEntity {
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  syncStatus: SyncStatus;
}

/* ========================= 1. WALLET ========================= */
export type WalletType = "cash" | "bank" | "upi" | "business" | "savings";
export type WalletTxType = "opening" | "income" | "expense" | "transfer";

export interface Wallet extends SyncableEntity {
  name: string;
  type: WalletType;
  openingCapital: Paise;
  currency: "INR";
  color: string;
  archived: boolean;
}

export interface WalletTransaction extends SyncableEntity {
  walletId: string;
  toWalletId?: string | null; // populated when type === "transfer"
  type: WalletTxType;
  amount: Paise;
  category: string;
  paymentMode: PaymentMode;
  note: string;
  date: string; // YYYY-MM-DD
  sourceRefId?: string | null; // cross-module bridge dedupe key
}

export interface WalletBudget extends SyncableEntity {
  category: string;
  monthlyLimit: Paise;
  monthKey: string; // YYYY-MM
}

export interface RecurringRule extends SyncableEntity {
  walletId: string;
  title: string;
  type: "income" | "expense";
  amount: Paise;
  category: string;
  paymentMode: PaymentMode;
  dayOfMonth: number; // 1..28
  active: boolean;
  lastTriggeredMonth?: string | null; // YYYY-MM
}

export interface SavingsGoal extends SyncableEntity {
  title: string;
  targetAmount: Paise;
  savedAmount: Paise;
  targetDate?: string | null; // YYYY-MM-DD
  linkedWalletId?: string | null;
  color: string;
  note?: string;
}

/* ========================= 2. INVOICE ========================= */
export type InvoiceStatus = "draft" | "sent" | "partial" | "paid" | "overdue";
export type InvoiceFontFamily = "sans" | "serif" | "mono";
export type InvoiceHeaderLayout = "split" | "banner" | "centered" | "sidebar";
export type InvoiceTableStyle = "striped" | "bordered" | "minimal" | "bold";
export type InvoiceHeaderVariant = "filled" | "outlined" | "tinted" | "clean";
export type InvoiceHeaderAlign = "split" | "center" | "left";
export type InvoicePageFrame =
  | "none"
  | "top-bar"
  | "ribbon"
  | "editorial-border"
  | "corner-accent";
export type InvoiceTotalsStyle = "filled" | "outlined" | "minimal";
export type InvoiceCornerStyle = "sharp" | "rounded" | "soft";
export type InvoiceLogoBackdrop = "none" | "pill";

export interface InvoiceTemplateStyle {
  primaryColor: string;
  accentColor: string;
  surfaceTint: string;
  fontFamily: InvoiceFontFamily;
  headerLayout: InvoiceHeaderLayout;
  tableStyle: InvoiceTableStyle;
  /** Optional granular customization toggles (backward-compatible with saved templates) */
  headerVariant?: InvoiceHeaderVariant;
  headerAlign?: InvoiceHeaderAlign;
  pageFrame?: InvoicePageFrame;
  totalsStyle?: InvoiceTotalsStyle;
  cornerStyle?: InvoiceCornerStyle;
  logoBackdrop?: InvoiceLogoBackdrop;
  showWatermark?: boolean;
  documentTitle: string;
  footerNote: string;
  showLogo: boolean;
  showGstin: boolean;
  showHsn: boolean;
  showUpiQr: boolean;
  showAmountInWords: boolean;
  showBankDetails: boolean;
  showSignature: boolean;
  showNotes: boolean;
}

export interface InvoiceTemplate extends SyncableEntity {
  name: string;
  description: string;
  baseTemplateId: string;
  style: InvoiceTemplateStyle;
  isDefault?: boolean;
}

export interface BusinessProfile extends SyncableEntity {
  businessName: string;
  gstin: string;
  stateCode: string; // e.g. "19" for West Bengal
  stateName: string;
  address: string;
  phone: string;
  email: string;
  upiId: string;
  bankDetails?: string;
  logoDataUrl?: string | null;
  signatureDataUrl?: string | null;
  invoicePrefix: string; // e.g. "HSB-"
  nextInvoiceNumber: number;
  defaultTemplateId?: string;
}

export interface InvoiceClient extends SyncableEntity {
  name: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  address: string;
  phone: string;
  email: string;
}

export interface InvoiceProduct extends SyncableEntity {
  name: string;
  hsnSac: string;
  unitPrice: Paise;
  gstRate: number; // 0 | 5 | 12 | 18 | 28
  unit: string; // pcs, hrs, kg
}

export interface InvoiceLineItem {
  id: string;
  name: string;
  hsnSac: string;
  quantity: number;
  unitPrice: Paise;
  discountPercent: number;
  gstRate: number;
}

export interface Invoice extends SyncableEntity {
  invoiceNumber: string;
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  clientId?: string | null;
  clientSnapshot: {
    name: string;
    gstin: string;
    stateCode: string;
    stateName: string;
    address: string;
    phone: string;
  };
  gstEnabled: boolean;
  items: InvoiceLineItem[];
  subtotal: Paise;
  cgstTotal: Paise;
  sgstTotal: Paise;
  igstTotal: Paise;
  settlementWaiver?: Paise;
  grandTotal: Paise;
  paidAmount: Paise;
  status: InvoiceStatus;
  notes: string;
  linkedWalletId?: string | null;
  templateId?: string;
  styleSnapshot?: InvoiceTemplateStyle;
}

/* ========================= 3. DEBT / UDHAAR ========================= */
export type DebtDirection = "receive" | "pay";
export type InterestMode = "none" | "simple" | "compound";
export type InterestPeriod = "monthly" | "yearly";

export interface DebtContact extends SyncableEntity {
  name: string;
  phone: string;
  upiId: string;
  notes: string;
}

export interface DebtEntry extends SyncableEntity {
  contactId: string;
  direction: DebtDirection;
  principalAmount: Paise;
  interestMode: InterestMode;
  interestRate: number; // percent
  interestPeriod: InterestPeriod;
  startDate: string; // YYYY-MM-DD
  dueDate?: string | null;
  note: string;
  settled: boolean;
  settledAt?: string | null; // YYYY-MM-DD when settled (freezes interest accrual)
  sourceRefId?: string | null; // e.g. from Trip Unpaid Push
}

export interface DebtPayment extends SyncableEntity {
  debtEntryId: string;
  contactId: string;
  amount: Paise;
  date: string; // YYYY-MM-DD
  paymentMode: PaymentMode;
  note: string;
  linkedWalletId?: string | null;
}

/* ========================= 4. CALCULATOR ========================= */
export interface CalcTapeLine {
  id: string;
  label: string;
  expression: string;
  resultPaise: Paise;
}

export interface CalcTape extends SyncableEntity {
  title: string;
  lines: CalcTapeLine[];
}

/* ========================= 5. CHANDA & BOOKS ========================= */
export type BookType =
  | "chanda"
  | "shopping"
  | "event_budget"
  | "society_maintenance"
  | "custom";

export type BillingCycle = "monthly" | "quarterly" | "yearly" | "fixed";

export interface ChandaBook extends SyncableEntity {
  title: string;
  bookType: BookType;
  year: number;
  billingCycle: BillingCycle;
  defaultFee: Paise;
  linkedEventExpenses: Paise;
  publicShareId?: string | null;
  /** Logical per-book column visibility (defaults by bookType when undefined). */
  showSerialNo?: boolean;
  showDate?: boolean;
  /** Optional feature toggles (mainly for custom books; defaults come from bookType). */
  enableMembership?: boolean;
  enableExpenses?: boolean;
}

export interface ChandaEntry extends SyncableEntity {
  bookId: string;
  year: number;
  serialNo: number;
  name: string;
  phone?: string;
  payToAmount: Paise;
  paidAmount: Paise;
  date: string; // YYYY-MM-DD
  receiptNo: string;
  paymentMode: PaymentMode;
  collectorName: string;
  note: string;
  /** Type-specific optional fields (Shopping, Event Budget, Society, Custom) */
  category?: string;
  quantity?: string;
  unitPrice?: Paise;
  vendorName?: string;
  purchased?: boolean;
}

export interface ChandaExpense extends SyncableEntity {
  bookId: string;
  year: number;
  serialNo: number;
  name: string;
  category: string;
  quantity?: string;
  unitPrice?: Paise;
  amount: Paise;
  date: string; // YYYY-MM-DD
  vendorName: string;
  billNo: string;
  paymentMode: PaymentMode;
  note: string;
}

export interface ChandaMember extends SyncableEntity {
  bookId: string;
  serialNo: number;
  name: string;
  phone: string;
  monthlyFee: Paise;
  active: boolean;
}

export interface ChandaMembershipPayment extends SyncableEntity {
  bookId: string;
  memberId: string;
  year: number;
  periodKey: string; // "2026-01" | "2026-Q1" | "2026"
  expectedAmount: Paise;
  paidAmount: Paise;
  paidDate?: string | null;
  paymentMode: PaymentMode;
  collectorName: string;
}

export interface ChandaAuditLog extends SyncableEntity {
  bookId: string;
  action: string;
  actorName: string;
  summary: string;
}

/* ========================= 6. TRIP EXPENSES ========================= */
export type SplitMethod = "equal" | "exact" | "percentage" | "shares";

export interface Trip extends SyncableEntity {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  kittyEnabled: boolean;
  publicShareId?: string | null;
}

export interface TripMember extends SyncableEntity {
  tripId: string;
  name: string;
  phone: string;
  upiId: string;
}

export interface TripKittyDeposit extends SyncableEntity {
  tripId: string;
  memberId: string;
  amount: Paise;
  date: string;
  note: string;
}

export interface TripExpenseShare {
  memberId: string;
  amount: Paise;
  weight?: number; // percentage or shares
}

export interface TripExpense extends SyncableEntity {
  tripId: string;
  title: string;
  category: "stay" | "fuel" | "food" | "tickets" | "shopping" | "other";
  totalAmount: Paise;
  paidFromKitty: boolean;
  payers: { memberId: string; amount: Paise }[];
  splitMethod: SplitMethod;
  shares: TripExpenseShare[];
  date: string;
  note: string;
}

/* ========================= APP META ========================= */
export interface AppMetaRecord {
  key: string;
  value: string;
  updatedAt: number;
}