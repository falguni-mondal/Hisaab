import { createSyncMeta, getLocalDb, touchSyncMeta } from "@/lib/dexie";
import type {
  DebtContact,
  DebtDirection,
  DebtEntry,
  Paise,
  PaymentMode,
  Trip,
  TripMember,
  WalletTransaction,
} from "@/types/hisaab";
import type { SettlementTransfer } from "@/modules/trip/settlement-engine";

export interface PushTripToUdhaarResult {
  status: "created" | "updated" | "already_exists";
  contactName: string;
}

/**
 * Atomically pushes a Trip settlement transfer into the Udhaar (Debt) ledger.
 * Uses deterministic `sourceRefId` so repeated clicks never create duplicate entries,
 * and updates the amount if the trip split changed since the last push.
 */
export async function pushTripTransferToUdhaar(params: {
  trip: Trip;
  transfer: SettlementTransfer;
  direction: DebtDirection;
  counterpartyMember?: TripMember;
  counterpartyName: string;
}): Promise<PushTripToUdhaarResult> {
  const { trip, transfer, direction, counterpartyMember, counterpartyName } =
    params;
  const db = getLocalDb();
  const sourceRefId = `trip:${trip.id}:${transfer.fromId}:${transfer.toId}`;
  const today = new Date().toISOString().slice(0, 10);

  return db.transaction("rw", db.debtContacts, db.debtEntries, async () => {
    const existingList = await db.debtEntries
      .where("sourceRefId")
      .equals(sourceRefId)
      .toArray();
    const existing = existingList.find((e) => e.deletedAt === null);

    if (existing) {
      if (existing.principalAmount !== transfer.amount || existing.direction !== direction) {
        await db.debtEntries.update(existing.id, {
          principalAmount: transfer.amount,
          direction,
          settled: false,
          ...touchSyncMeta(),
        });
        return { status: "updated", contactName: counterpartyName };
      }
      return { status: "already_exists", contactName: counterpartyName };
    }

    // Match existing DebtContact by phone or normalized name, else auto-create
    const allContacts = (await db.debtContacts.toArray()).filter(
      (c) => c.deletedAt === null
    );
    const normName = counterpartyName.trim().toLowerCase();
    const normPhone = (counterpartyMember?.phone ?? "").replace(/\D/g, "");

    let contact = allContacts.find(
      (c) =>
        (normPhone.length >= 10 &&
          c.phone.replace(/\D/g, "").endsWith(normPhone.slice(-10))) ||
        c.name.trim().toLowerCase() === normName
    );

    if (!contact) {
      const created: DebtContact = {
        ...createSyncMeta(),
        name: counterpartyName.trim(),
        phone: counterpartyMember?.phone ?? "",
        upiId: counterpartyMember?.upiId ?? "",
        notes: `Imported from Trip: ${trip.title}`,
      };
      await db.debtContacts.add(created);
      contact = created;
    }

    const entry: DebtEntry = {
      ...createSyncMeta(),
      contactId: contact.id,
      direction,
      principalAmount: transfer.amount,
      interestMode: "none",
      interestRate: 0,
      interestPeriod: "monthly",
      startDate: today,
      dueDate: null,
      note: `Trip Settlement · ${trip.title} (${transfer.fromName} → ${transfer.toName})`,
      settled: false,
      sourceRefId,
    };

    await db.debtEntries.add(entry);
    return { status: "created", contactName: contact.name };
  });
}

/**
 * Idempotent helper for cross-module Wallet credits/debits (Invoice Paid / Debt Settle).
 * Prevents duplicate Wallet rows for the same `sourceRefId`.
 */
export async function upsertCrossModuleWalletTx(params: {
  sourceRefId: string;
  walletId: string;
  type: "income" | "expense";
  amount: Paise;
  category: string;
  paymentMode: PaymentMode;
  note: string;
  date: string;
}): Promise<"created" | "updated"> {
  const db = getLocalDb();
  const matches = await db.walletTransactions
    .where("sourceRefId")
    .equals(params.sourceRefId)
    .toArray();
  const existing = matches.find((t) => t.deletedAt === null);

  if (existing) {
    await db.walletTransactions.update(existing.id, {
      walletId: params.walletId,
      type: params.type,
      amount: params.amount,
      category: params.category,
      paymentMode: params.paymentMode,
      note: params.note,
      date: params.date,
      ...touchSyncMeta(),
    });
    return "updated";
  }

  const record: WalletTransaction = {
    ...createSyncMeta(),
    walletId: params.walletId,
    toWalletId: null,
    type: params.type,
    amount: params.amount,
    category: params.category,
    paymentMode: params.paymentMode,
    note: params.note,
    date: params.date,
    sourceRefId: params.sourceRefId,
  };
  await db.walletTransactions.add(record);
  return "created";
}