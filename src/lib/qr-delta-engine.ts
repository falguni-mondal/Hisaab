import type { EntityTable } from "dexie";
import { getLocalDb, type HisaabDatabase } from "@/lib/dexie";
import type {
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
  ModuleId,
  SyncableEntity,
  Trip,
  TripExpense,
  TripKittyDeposit,
  TripMember,
  Wallet,
  WalletTransaction,
} from "@/types/hisaab";

export const QR_PROTOCOL_VERSION = "HSB1" as const;
export const DEFAULT_QR_FRAME_CHUNK_SIZE = 680;

export type RowFilterMode = "all" | "since" | "selected";
export type InvoiceShareTarget = "invoices" | "clients" | "products";

export type QrShareScope =
  | {
      module: "chanda";
      bookId: string;
      rowFilter: RowFilterMode;
      sinceDate?: string;
      selectedIds?: string[];
      includeMembers: boolean;
      includeAuditLogs: boolean;
    }
  | {
      module: "trip";
      tripId: string;
      rowFilter: RowFilterMode;
      sinceDate?: string;
      selectedIds?: string[];
      includeMembers: boolean;
      includeKittyDeposits: boolean;
    }
  | {
      module: "debt";
      contactId: string;
      rowFilter: RowFilterMode;
      sinceDate?: string;
      selectedIds?: string[];
    }
  | {
      module: "invoice";
      target: InvoiceShareTarget;
      rowFilter: RowFilterMode;
      sinceDate?: string;
      selectedIds?: string[];
    }
  | {
      module: "wallet";
      walletId: string;
      rowFilter: RowFilterMode;
      sinceDate?: string;
      selectedIds?: string[];
      categoryFilter?: string;
    }
  | {
      module: "calculator";
      tapeId: string;
    };

export interface QrDeltaTablesPayload {
  wallets?: Wallet[];
  walletTransactions?: WalletTransaction[];
  clients?: InvoiceClient[];
  products?: InvoiceProduct[];
  invoices?: Invoice[];
  debtContacts?: DebtContact[];
  debtEntries?: DebtEntry[];
  debtPayments?: DebtPayment[];
  calcTapes?: CalcTape[];
  chandaBooks?: ChandaBook[];
  chandaEntries?: ChandaEntry[];
  chandaExpenses?: ChandaExpense[];
  chandaMembers?: ChandaMember[];
  chandaMembershipPayments?: ChandaMembershipPayment[];
  chandaAuditLogs?: ChandaAuditLog[];
  trips?: Trip[];
  tripMembers?: TripMember[];
  tripKittyDeposits?: TripKittyDeposit[];
  tripExpenses?: TripExpense[];
}

export type QrTableKey = keyof QrDeltaTablesPayload;

export interface QrDeltaPackage {
  v: 1;
  app: "hisaab";
  module: ModuleId;
  title: string;
  subtitle: string;
  exportedAt: number;
  tables: QrDeltaTablesPayload;
}

export interface QrFrame {
  sessionId: string;
  index: number; // 1-based
  total: number;
  checksum: string; // 4-char uppercase hex CRC-16
  chunk: string;
  raw: string;
}

export interface EncodedQrTransfer {
  sessionId: string;
  frames: QrFrame[];
  compressed: boolean;
  byteLength: number;
  recordCount: number;
  transferCode: string;
}

export interface TableMergeDiff {
  table: QrTableKey;
  label: string;
  added: number;
  updated: number;
  deleted: number;
  unchanged: number;
}

export interface QrMergePreview {
  pkg: QrDeltaPackage;
  totalIncoming: number;
  totalAdded: number;
  totalUpdated: number;
  totalDeleted: number;
  totalUnchanged: number;
  breakdown: TableMergeDiff[];
}

export interface QrMergeResult {
  added: number;
  updated: number;
  deleted: number;
  unchanged: number;
}

const TABLE_LABELS: Record<QrTableKey, string> = {
  wallets: "Wallets",
  walletTransactions: "Wallet Transactions",
  clients: "Clients",
  products: "Products",
  invoices: "Invoices",
  debtContacts: "Contacts",
  debtEntries: "Debt Entries",
  debtPayments: "Debt Payments",
  calcTapes: "Calculator Tapes",
  chandaBooks: "Books",
  chandaEntries: "Book Entries",
  chandaExpenses: "Book Expenses",
  chandaMembers: "Members",
  chandaMembershipPayments: "Membership Payments",
  chandaAuditLogs: "Audit Logs",
  trips: "Trips",
  tripMembers: "Trip Members",
  tripKittyDeposits: "Kitty Deposits",
  tripExpenses: "Trip Expenses",
};

const ALL_QR_TABLE_KEYS: readonly QrTableKey[] = [
  "wallets",
  "walletTransactions",
  "clients",
  "products",
  "invoices",
  "debtContacts",
  "debtEntries",
  "debtPayments",
  "calcTapes",
  "chandaBooks",
  "chandaEntries",
  "chandaExpenses",
  "chandaMembers",
  "chandaMembershipPayments",
  "chandaAuditLogs",
  "trips",
  "tripMembers",
  "tripKittyDeposits",
  "tripExpenses",
];

/* ========================= CHECKSUM & BASE64URL ========================= */

/** CRC-16/CCITT-FALSE checksum for fast per-frame camera integrity verification. */
export function computeCrc16Hex(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function bytesToBase64Url(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const normalized = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function compressPayload(jsonText: string): Promise<{ encoded: string; compressed: boolean; byteLength: number }> {
  const utf8 = new TextEncoder().encode(jsonText);

  if (typeof CompressionStream !== "undefined") {
    try {
      const stream = new Blob([utf8]).stream().pipeThrough(new CompressionStream("deflate-raw"));
      const compressedBuf = await new Response(stream).arrayBuffer();
      const compressedBytes = new Uint8Array(compressedBuf);
      if (compressedBytes.length < utf8.length) {
        return {
          encoded: `Z:${bytesToBase64Url(compressedBytes)}`,
          compressed: true,
          byteLength: compressedBytes.length,
        };
      }
    } catch {
      // Fall through cleanly to uncompressed Base64URL
    }
  }

  return {
    encoded: `J:${bytesToBase64Url(utf8)}`,
    compressed: false,
    byteLength: utf8.length,
  };
}

async function decompressPayload(encoded: string): Promise<string> {
  if (encoded.startsWith("Z:")) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("This browser does not support DecompressionStream for compressed QR payloads.");
    }
    const rawBytes = base64UrlToBytes(encoded.slice(2));
    const safeBytes = new Uint8Array(rawBytes.byteLength);
    safeBytes.set(rawBytes);
    const stream = new Blob([safeBytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    const decompressedBuf = await new Response(stream).arrayBuffer();
    return new TextDecoder().decode(decompressedBuf);
  }

  if (encoded.startsWith("J:")) {
    const rawBytes = base64UrlToBytes(encoded.slice(2));
    return new TextDecoder().decode(rawBytes);
  }

  throw new Error("Unrecognized Hisaab QR payload encoding.");
}

function generateSessionId(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = new Uint8Array(6);
  crypto.getRandomValues(rand);
  let id = "";
  for (let i = 0; i < rand.length; i += 1) {
    id += chars[rand[i] % chars.length];
  }
  return id;
}

/* ========================= GRANULAR PACKAGE BUILDER ========================= */

function parseSinceTimestamp(sinceDate?: string): number {
  if (!sinceDate) return 0;
  const ts = Date.parse(`${sinceDate}T00:00:00`);
  return Number.isFinite(ts) ? ts : 0;
}

function filterByDateOrSelection<T extends SyncableEntity>(
  rows: T[],
  mode: RowFilterMode,
  getDate: (row: T) => string,
  sinceDate?: string,
  selectedIds?: string[]
): T[] {
  if (mode === "selected") {
    const set = new Set(selectedIds ?? []);
    return rows.filter((r) => r.deletedAt === null && set.has(r.id));
  }

  if (mode === "since" && sinceDate) {
    const sinceTs = parseSinceTimestamp(sinceDate);
    return rows.filter((r) => {
      if (r.deletedAt !== null) {
        return r.updatedAt >= sinceTs;
      }
      const d = getDate(r);
      return d ? d >= sinceDate : r.updatedAt >= sinceTs;
    });
  }

  // "all" includes active rows + recent tombstones so delta deletions propagate cleanly
  return rows;
}

export function countPackageRecords(pkg: QrDeltaPackage): number {
  let total = 0;
  for (const key of ALL_QR_TABLE_KEYS) {
    const arr = pkg.tables[key];
    if (Array.isArray(arr)) {
      total += arr.length;
    }
  }
  return total;
}

/**
 * Builds a strictly scoped, zero-leak QrDeltaPackage for a single entity/slice
 * from any of Hisaab's 6 modules.
 */
export async function buildQrDeltaPackage(scope: QrShareScope): Promise<QrDeltaPackage> {
  const db = getLocalDb();
  const exportedAt = Date.now();

  switch (scope.module) {
    case "chanda": {
      const book = await db.chandaBooks.get(scope.bookId);
      if (!book || book.deletedAt !== null) {
        throw new Error("Selected Chanda/Book was not found.");
      }

      const allEntries = await db.chandaEntries.where("bookId").equals(book.id).toArray();
      const filteredEntries = filterByDateOrSelection(
        allEntries,
        scope.rowFilter,
        (e) => e.date,
        scope.sinceDate,
        scope.selectedIds
      );

      const tables: QrDeltaTablesPayload = {
        chandaBooks: [book],
        chandaEntries: filteredEntries,
      };

      if (scope.rowFilter !== "selected") {
        const allBookExpenses = await db.chandaExpenses
          .where("bookId")
          .equals(book.id)
          .toArray();
        const filteredExpenses =
          scope.rowFilter === "since" && scope.sinceDate
            ? filterByDateOrSelection(
                allBookExpenses,
                "since",
                (e) => e.date,
                scope.sinceDate
              )
            : allBookExpenses;
        if (filteredExpenses.length > 0) {
          tables.chandaExpenses = filteredExpenses;
        }
      }

      if (scope.includeMembers) {
        const members = await db.chandaMembers.where("bookId").equals(book.id).toArray();
        const payments = await db.chandaMembershipPayments.where("bookId").equals(book.id).toArray();
        tables.chandaMembers = members;
        tables.chandaMembershipPayments =
          scope.rowFilter === "since" && scope.sinceDate
            ? filterByDateOrSelection(
                payments,
                "since",
                (p) => p.paidDate ?? "",
                scope.sinceDate
              )
            : payments;
      }

      if (scope.includeAuditLogs) {
        const logs = await db.chandaAuditLogs.where("bookId").equals(book.id).toArray();
        const sinceTs = parseSinceTimestamp(scope.sinceDate);
        tables.chandaAuditLogs =
          scope.rowFilter === "since" && scope.sinceDate
            ? logs.filter((l) => l.updatedAt >= sinceTs)
            : logs;
      }

      const scopeLabel =
        scope.rowFilter === "since" && scope.sinceDate
          ? `Entries since ${scope.sinceDate}`
          : scope.rowFilter === "selected"
          ? `${filteredEntries.length} selected entries`
          : `Full book (${book.year})`;

      return {
        v: 1,
        app: "hisaab",
        module: "chanda",
        title: book.title,
        subtitle: scopeLabel,
        exportedAt,
        tables,
      };
    }

    case "trip": {
      const trip = await db.trips.get(scope.tripId);
      if (!trip || trip.deletedAt !== null) {
        throw new Error("Selected Trip was not found.");
      }

      const allExpenses = await db.tripExpenses.where("tripId").equals(trip.id).toArray();
      const filteredExpenses = filterByDateOrSelection(
        allExpenses,
        scope.rowFilter,
        (e) => e.date,
        scope.sinceDate,
        scope.selectedIds
      );

      const tables: QrDeltaTablesPayload = {
        trips: [trip],
        tripExpenses: filteredExpenses,
      };

      if (scope.includeMembers) {
        tables.tripMembers = await db.tripMembers.where("tripId").equals(trip.id).toArray();
      }

      if (scope.includeKittyDeposits) {
        const deposits = await db.tripKittyDeposits.where("tripId").equals(trip.id).toArray();
        tables.tripKittyDeposits =
          scope.rowFilter === "since" && scope.sinceDate
            ? filterByDateOrSelection(deposits, "since", (d) => d.date, scope.sinceDate)
            : deposits;
      }

      const scopeLabel =
        scope.rowFilter === "since" && scope.sinceDate
          ? `Expenses since ${scope.sinceDate}`
          : scope.rowFilter === "selected"
          ? `${filteredExpenses.length} selected expenses`
          : `${trip.startDate} to ${trip.endDate}`;

      return {
        v: 1,
        app: "hisaab",
        module: "trip",
        title: trip.title,
        subtitle: scopeLabel,
        exportedAt,
        tables,
      };
    }

    case "debt": {
      const contact = await db.debtContacts.get(scope.contactId);
      if (!contact || contact.deletedAt !== null) {
        throw new Error("Selected Debt Contact was not found.");
      }

      const allEntries = await db.debtEntries.where("contactId").equals(contact.id).toArray();
      const filteredEntries = filterByDateOrSelection(
        allEntries,
        scope.rowFilter,
        (e) => e.startDate,
        scope.sinceDate,
        scope.selectedIds
      );

      const entryIds = new Set(filteredEntries.map((e) => e.id));
      const allPayments = await db.debtPayments.where("contactId").equals(contact.id).toArray();
      const filteredPayments = allPayments.filter((p) => {
        if (!entryIds.has(p.debtEntryId)) return false;
        if (scope.rowFilter === "since" && scope.sinceDate) {
          return p.date >= scope.sinceDate || p.updatedAt >= parseSinceTimestamp(scope.sinceDate);
        }
        return true;
      });

      const scopeLabel =
        scope.rowFilter === "since" && scope.sinceDate
          ? `Passbook since ${scope.sinceDate}`
          : scope.rowFilter === "selected"
          ? `${filteredEntries.length} selected entries`
          : "Full contact passbook";

      return {
        v: 1,
        app: "hisaab",
        module: "debt",
        title: contact.name,
        subtitle: scopeLabel,
        exportedAt,
        tables: {
          debtContacts: [contact],
          debtEntries: filteredEntries,
          debtPayments: filteredPayments,
        },
      };
    }

    case "invoice": {
      if (scope.target === "clients") {
        const allClients = await db.clients.toArray();
        const filtered =
          scope.rowFilter === "selected"
            ? allClients.filter((c) => c.deletedAt === null && (scope.selectedIds ?? []).includes(c.id))
            : allClients.filter((c) => c.deletedAt === null);

        return {
          v: 1,
          app: "hisaab",
          module: "invoice",
          title: "Invoice Clients",
          subtitle: `${filtered.length} client${filtered.length === 1 ? "" : "s"}`,
          exportedAt,
          tables: { clients: filtered },
        };
      }

      if (scope.target === "products") {
        const allProducts = await db.products.toArray();
        const filtered =
          scope.rowFilter === "selected"
            ? allProducts.filter((p) => p.deletedAt === null && (scope.selectedIds ?? []).includes(p.id))
            : allProducts.filter((p) => p.deletedAt === null);

        return {
          v: 1,
          app: "hisaab",
          module: "invoice",
          title: "Product Catalog",
          subtitle: `${filtered.length} product${filtered.length === 1 ? "" : "s"}`,
          exportedAt,
          tables: { products: filtered },
        };
      }

      // Default: invoices + only their directly referenced clients
      const allInvoices = await db.invoices.toArray();
      const filteredInvoices = filterByDateOrSelection(
        allInvoices,
        scope.rowFilter,
        (inv) => inv.issueDate,
        scope.sinceDate,
        scope.selectedIds
      );

      const clientIds = new Set(
        filteredInvoices
          .map((inv) => inv.clientId)
          .filter((id): id is string => Boolean(id))
      );
      const linkedClients: InvoiceClient[] = [];
      for (const cid of clientIds) {
        const client = await db.clients.get(cid);
        if (client && client.deletedAt === null) {
          linkedClients.push(client);
        }
      }

      const subtitle =
        scope.rowFilter === "since" && scope.sinceDate
          ? `Invoices since ${scope.sinceDate}`
          : `${filteredInvoices.length} invoice${filteredInvoices.length === 1 ? "" : "s"}`;

      return {
        v: 1,
        app: "hisaab",
        module: "invoice",
        title:
          filteredInvoices.length === 1
            ? `Invoice ${filteredInvoices[0].invoiceNumber}`
            : "Invoices Slice",
        subtitle,
        exportedAt,
        tables: {
          invoices: filteredInvoices,
          ...(linkedClients.length > 0 ? { clients: linkedClients } : {}),
        },
      };
    }

    case "wallet": {
      const wallet = await db.wallets.get(scope.walletId);
      if (!wallet || wallet.deletedAt !== null) {
        throw new Error("Selected Wallet was not found.");
      }

      const allTx = await db.walletTransactions
        .filter((tx) => tx.walletId === wallet.id || tx.toWalletId === wallet.id)
        .toArray();
      let filteredTx = filterByDateOrSelection(
        allTx,
        scope.rowFilter,
        (tx) => tx.date,
        scope.sinceDate,
        scope.selectedIds
      );

      if (scope.categoryFilter && scope.categoryFilter !== "ALL") {
        filteredTx = filteredTx.filter((tx) => tx.category === scope.categoryFilter);
      }

      const parts: string[] = [];
      if (scope.rowFilter === "since" && scope.sinceDate) {
        parts.push(`Since ${scope.sinceDate}`);
      } else if (scope.rowFilter === "selected") {
        parts.push(`${filteredTx.length} selected tx`);
      } else {
        parts.push("All transactions");
      }
      if (scope.categoryFilter && scope.categoryFilter !== "ALL") {
        parts.push(`Category: ${scope.categoryFilter}`);
      }

      return {
        v: 1,
        app: "hisaab",
        module: "wallet",
        title: wallet.name,
        subtitle: parts.join(" · "),
        exportedAt,
        tables: {
          wallets: [wallet],
          walletTransactions: filteredTx,
        },
      };
    }

    case "calculator": {
      const tape = await db.calcTapes.get(scope.tapeId);
      if (!tape || tape.deletedAt !== null) {
        throw new Error("Selected Calculator Tape was not found.");
      }

      return {
        v: 1,
        app: "hisaab",
        module: "calculator",
        title: tape.title,
        subtitle: `${tape.lines.length} tape line${tape.lines.length === 1 ? "" : "s"}`,
        exportedAt,
        tables: {
          calcTapes: [tape],
        },
      };
    }
  }
}

/* ========================= FRAME ENCODER & DECODER ========================= */

export async function encodeQrDeltaTransfer(
  pkg: QrDeltaPackage,
  chunkSize = DEFAULT_QR_FRAME_CHUNK_SIZE
): Promise<EncodedQrTransfer> {
  const jsonText = JSON.stringify(pkg);
  const { encoded, compressed, byteLength } = await compressPayload(jsonText);
  const sessionId = generateSessionId();

  const chunks: string[] = [];
  for (let i = 0; i < encoded.length; i += chunkSize) {
    chunks.push(encoded.slice(i, i + chunkSize));
  }
  if (chunks.length === 0) {
    chunks.push("");
  }

  const total = chunks.length;
  const frames: QrFrame[] = chunks.map((chunk, idx) => {
    const index = idx + 1;
    const checksum = computeCrc16Hex(chunk);
    const raw = `${QR_PROTOCOL_VERSION}|${sessionId}|${index}/${total}|${checksum}|${chunk}`;
    return {
      sessionId,
      index,
      total,
      checksum,
      chunk,
      raw,
    };
  });

  return {
    sessionId,
    frames,
    compressed,
    byteLength,
    recordCount: countPackageRecords(pkg),
    transferCode: frames.map((f) => f.raw).join("\n"),
  };
}

/** Parses and CRC-verifies a single scanned QR frame (`HSB1|<sid>|<i/n>|<crc>|<chunk>`). */
export function parseQrFrame(rawText: string): QrFrame | null {
  const trimmed = rawText.trim();
  if (!trimmed.startsWith(`${QR_PROTOCOL_VERSION}|`)) return null;

  const first = trimmed.indexOf("|");
  const second = trimmed.indexOf("|", first + 1);
  const third = trimmed.indexOf("|", second + 1);
  const fourth = trimmed.indexOf("|", third + 1);
  if (first < 0 || second < 0 || third < 0 || fourth < 0) return null;

  const sessionId = trimmed.slice(first + 1, second);
  const indexPart = trimmed.slice(second + 1, third);
  const checksum = trimmed.slice(third + 1, fourth).toUpperCase();
  const chunk = trimmed.slice(fourth + 1);

  const slashIdx = indexPart.indexOf("/");
  if (slashIdx < 0) return null;
  const index = Number.parseInt(indexPart.slice(0, slashIdx), 10);
  const total = Number.parseInt(indexPart.slice(slashIdx + 1), 10);

  if (
    !sessionId ||
    !Number.isInteger(index) ||
    !Number.isInteger(total) ||
    index < 1 ||
    total < 1 ||
    index > total
  ) {
    return null;
  }

  if (computeCrc16Hex(chunk) !== checksum) {
    return null;
  }

  return {
    sessionId,
    index,
    total,
    checksum,
    chunk,
    raw: trimmed,
  };
}

function isValidQrDeltaPackage(value: unknown): value is QrDeltaPackage {
  if (!value || typeof value !== "object") return false;
  const obj = value as Partial<QrDeltaPackage>;
  return (
    obj.v === 1 &&
    obj.app === "hisaab" &&
    typeof obj.module === "string" &&
    typeof obj.title === "string" &&
    typeof obj.exportedAt === "number" &&
    Boolean(obj.tables && typeof obj.tables === "object")
  );
}

/** Reassembles ordered frames (captured in any order) back into a validated QrDeltaPackage. */
export async function decodeQrFrames(frames: readonly QrFrame[]): Promise<QrDeltaPackage> {
  if (frames.length === 0) {
    throw new Error("No QR frames provided.");
  }

  const total = frames[0].total;
  const sessionId = frames[0].sessionId;
  const byIndex = new Map<number, QrFrame>();

  for (const f of frames) {
    if (f.sessionId !== sessionId || f.total !== total) {
      throw new Error("Mixed QR transfer sessions detected. Please reset and scan again.");
    }
    byIndex.set(f.index, f);
  }

  if (byIndex.size < total) {
    throw new Error(`Missing ${total - byIndex.size} frame(s). Keep scanning until all frames complete.`);
  }

  let combined = "";
  for (let i = 1; i <= total; i += 1) {
    const frame = byIndex.get(i);
    if (!frame) {
      throw new Error(`Missing frame ${i} of ${total}.`);
    }
    combined += frame.chunk;
  }

  const jsonText = await decompressPayload(combined);
  const parsed: unknown = JSON.parse(jsonText);
  if (!isValidQrDeltaPackage(parsed)) {
    throw new Error("Decoded QR data is not a valid Hisaab delta package.");
  }

  return parsed;
}

/* ========================= BIDIRECTIONAL LWW DELTA MERGE ========================= */

function getDexieTable(
  db: HisaabDatabase,
  key: QrTableKey
): EntityTable<SyncableEntity, "id"> {
  return db[key] as unknown as EntityTable<SyncableEntity, "id">;
}

/**
 * Dry-run diff preview comparing incoming records against local Dexie by `id` + `updatedAt`.
 * Never mutates IndexedDB.
 */
export async function previewQrDeltaMerge(pkg: QrDeltaPackage): Promise<QrMergePreview> {
  const db = getLocalDb();
  const breakdown: TableMergeDiff[] = [];

  let totalIncoming = 0;
  let totalAdded = 0;
  let totalUpdated = 0;
  let totalDeleted = 0;
  let totalUnchanged = 0;

  for (const key of ALL_QR_TABLE_KEYS) {
    const incoming = pkg.tables[key] as SyncableEntity[] | undefined;
    if (!incoming || incoming.length === 0) continue;

    const table = getDexieTable(db, key);
    const existingList = await table.bulkGet(incoming.map((r) => r.id));

    let added = 0;
    let updated = 0;
    let deleted = 0;
    let unchanged = 0;

    for (let i = 0; i < incoming.length; i += 1) {
      const inc = incoming[i];
      const local = existingList[i];

      if (!local) {
        if (inc.deletedAt !== null) {
          unchanged += 1;
        } else {
          added += 1;
        }
      } else if (inc.updatedAt > local.updatedAt) {
        if (inc.deletedAt !== null && local.deletedAt === null) {
          deleted += 1;
        } else {
          updated += 1;
        }
      } else {
        unchanged += 1;
      }
    }

    totalIncoming += incoming.length;
    totalAdded += added;
    totalUpdated += updated;
    totalDeleted += deleted;
    totalUnchanged += unchanged;

    breakdown.push({
      table: key,
      label: TABLE_LABELS[key],
      added,
      updated,
      deleted,
      unchanged,
    });
  }

  return {
    pkg,
    totalIncoming,
    totalAdded,
    totalUpdated,
    totalDeleted,
    totalUnchanged,
    breakdown,
  };
}

/**
 * Atomically merges ONLY newly added and strictly newer (`updatedAt > local.updatedAt`) records
 * into local Dexie inside a single RW transaction, marking merged records `syncStatus: "pending"`
 * so optional cloud sync picks them up automatically when online.
 */
export async function applyQrDeltaMerge(pkg: QrDeltaPackage): Promise<QrMergeResult> {
  const db = getLocalDb();
  const activeKeys = ALL_QR_TABLE_KEYS.filter((key) => {
    const arr = pkg.tables[key];
    return Array.isArray(arr) && arr.length > 0;
  });

  if (activeKeys.length === 0) {
    return { added: 0, updated: 0, deleted: 0, unchanged: 0 };
  }

  const tablesToLock = activeKeys.map((key) => getDexieTable(db, key));

  let added = 0;
  let updated = 0;
  let deleted = 0;
  let unchanged = 0;

  await db.transaction("rw", tablesToLock, async () => {
    for (const key of activeKeys) {
      const incoming = (pkg.tables[key] as SyncableEntity[] | undefined) ?? [];
      if (incoming.length === 0) continue;

      const table = getDexieTable(db, key);
      const existingList = await table.bulkGet(incoming.map((r) => r.id));
      const toPut: SyncableEntity[] = [];

      for (let i = 0; i < incoming.length; i += 1) {
        const inc = incoming[i];
        const local = existingList[i];

        if (!local) {
          if (inc.deletedAt !== null) {
            unchanged += 1;
          } else {
            toPut.push({ ...inc, syncStatus: "pending" });
            added += 1;
          }
        } else if (inc.updatedAt > local.updatedAt) {
          toPut.push({ ...inc, syncStatus: "pending" });
          if (inc.deletedAt !== null && local.deletedAt === null) {
            deleted += 1;
          } else {
            updated += 1;
          }
        } else {
          unchanged += 1;
        }
      }

      if (toPut.length > 0) {
        await table.bulkPut(toPut);
      }
    }
  });

  return { added, updated, deleted, unchanged };
}