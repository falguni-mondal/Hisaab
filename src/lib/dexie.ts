import Dexie, { type EntityTable } from "dexie";
import type {
  AppMetaRecord,
  BusinessProfile,
  CalcTape,
  ChandaAuditLog,
  ChandaBook,
  ChandaEntry,
  ChandaExpense,
  ChandaMember,
  ChandaMembershipPayment,
  DebtContact,
  DebtEntry,
  DebtPayment,
  Invoice,
  InvoiceClient,
  InvoiceProduct,
  InvoiceTemplate,
  RecurringRule,
  SavingsGoal,
  SyncableEntity,
  Trip,
  TripExpense,
  TripKittyDeposit,
  TripMember,
  Wallet,
  WalletBudget,
  WalletTransaction,
} from "@/types/hisaab";

export class HisaabDatabase extends Dexie {
  wallets!: EntityTable<Wallet, "id">;
  walletTransactions!: EntityTable<WalletTransaction, "id">;
  walletBudgets!: EntityTable<WalletBudget, "id">;
  recurringRules!: EntityTable<RecurringRule, "id">;
  savingsGoals!: EntityTable<SavingsGoal, "id">;

  businessProfiles!: EntityTable<BusinessProfile, "id">;
  clients!: EntityTable<InvoiceClient, "id">;
  products!: EntityTable<InvoiceProduct, "id">;
  invoices!: EntityTable<Invoice, "id">;
  invoiceTemplates!: EntityTable<InvoiceTemplate, "id">;

  debtContacts!: EntityTable<DebtContact, "id">;
  debtEntries!: EntityTable<DebtEntry, "id">;
  debtPayments!: EntityTable<DebtPayment, "id">;

  calcTapes!: EntityTable<CalcTape, "id">;

  chandaBooks!: EntityTable<ChandaBook, "id">;
  chandaEntries!: EntityTable<ChandaEntry, "id">;
  chandaExpenses!: EntityTable<ChandaExpense, "id">;
  chandaMembers!: EntityTable<ChandaMember, "id">;
  chandaMembershipPayments!: EntityTable<ChandaMembershipPayment, "id">;
  chandaAuditLogs!: EntityTable<ChandaAuditLog, "id">;

  trips!: EntityTable<Trip, "id">;
  tripMembers!: EntityTable<TripMember, "id">;
  tripKittyDeposits!: EntityTable<TripKittyDeposit, "id">;
  tripExpenses!: EntityTable<TripExpense, "id">;

  appMeta!: EntityTable<AppMetaRecord, "key">;

  constructor() {
    super("HisaabLocalDB");

    this.version(1).stores({
      wallets: "id, type, archived, updatedAt, deletedAt, syncStatus",
      walletTransactions:
        "id, walletId, toWalletId, type, category, date, sourceRefId, updatedAt, deletedAt, syncStatus",
      walletBudgets: "id, category, monthKey, updatedAt, deletedAt, syncStatus",
      recurringRules: "id, walletId, active, updatedAt, deletedAt, syncStatus",

      businessProfiles: "id, updatedAt, deletedAt, syncStatus",
      clients: "id, name, updatedAt, deletedAt, syncStatus",
      products: "id, name, updatedAt, deletedAt, syncStatus",
      invoices:
        "id, invoiceNumber, clientId, status, issueDate, updatedAt, deletedAt, syncStatus",

      debtContacts: "id, name, updatedAt, deletedAt, syncStatus",
      debtEntries:
        "id, contactId, direction, settled, startDate, sourceRefId, updatedAt, deletedAt, syncStatus",
      debtPayments:
        "id, debtEntryId, contactId, date, updatedAt, deletedAt, syncStatus",

      calcTapes: "id, updatedAt, deletedAt, syncStatus",

      chandaBooks: "id, bookType, year, updatedAt, deletedAt, syncStatus",
      chandaEntries:
        "id, bookId, year, serialNo, updatedAt, deletedAt, syncStatus",
      chandaMembers: "id, bookId, serialNo, active, updatedAt, deletedAt, syncStatus",
      chandaMembershipPayments:
        "id, bookId, memberId, year, periodKey, updatedAt, deletedAt, syncStatus",
      chandaAuditLogs: "id, bookId, createdAt, updatedAt, deletedAt, syncStatus",

      trips: "id, startDate, updatedAt, deletedAt, syncStatus",
      tripMembers: "id, tripId, updatedAt, deletedAt, syncStatus",
      tripKittyDeposits: "id, tripId, memberId, date, updatedAt, deletedAt, syncStatus",
      tripExpenses: "id, tripId, category, date, updatedAt, deletedAt, syncStatus",

      appMeta: "key, updatedAt",
    });

    this.version(2).stores({
      invoiceTemplates: "id, name, updatedAt, deletedAt, syncStatus",
    });

    this.version(3).stores({
      savingsGoals: "id, targetDate, updatedAt, deletedAt, syncStatus",
    });

    this.version(4).stores({
      chandaExpenses:
        "id, bookId, year, serialNo, date, category, updatedAt, deletedAt, syncStatus",
    });
  }
}

let dbInstance: HisaabDatabase | null = null;

/** SSR-safe Dexie singleton. Call strictly inside client components / effects / handlers. */
export function getLocalDb(): HisaabDatabase {
  if (typeof window === "undefined") {
    throw new Error("getLocalDb() can only be called in a browser environment.");
  }
  if (!dbInstance) {
    dbInstance = new HisaabDatabase();
  }
  return dbInstance;
}

/** Creates standard client-generated UUID + LWW sync metadata for new local records. */
export function createSyncMeta(): SyncableEntity {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    syncStatus: "pending",
  };
}

/** Returns updated timestamp + pending sync flag for local edits. */
export function touchSyncMeta(): Pick<SyncableEntity, "updatedAt" | "syncStatus"> {
  return {
    updatedAt: Date.now(),
    syncStatus: "pending",
  };
}

/** Soft-deletes a record (tombstone) so cloud sync propagates deletions cleanly. */
export async function softDeleteRecord(
  table: { update: (key: string, changes: never) => Promise<number> },
  id: string
): Promise<void> {
  const now = Date.now();
  await table.update(id, {
    deletedAt: now,
    updatedAt: now,
    syncStatus: "pending",
  } as never);
}

/** Restores a soft-deleted record (for Toast Undo) and queues it for sync. */
export async function restoreSoftDeletedRecord(
  table: { update: (key: string, changes: never) => Promise<number> },
  id: string
): Promise<void> {
  const now = Date.now();
  await table.update(id, {
    deletedAt: null,
    updatedAt: now,
    syncStatus: "pending",
  } as never);
}