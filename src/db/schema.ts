import {
  bigint,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

/**
 * Unified Last-Write-Wins (LWW) cloud mirror for all 21 Dexie syncable tables.
 * Uses `bigint(..., { mode: "number" })` for all epoch ms timestamps and paise totals
 * (never 32-bit integer) and enables 1-query delta pulls + single-transaction ACID upserts.
 */
export const syncRecords = pgTable(
  "sync_records",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    tableName: text("table_name").notNull(),
    id: text("id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    amountPaise: bigint("amount_paise", { mode: "number" }).default(0).notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
    deletedAt: bigint("deleted_at", { mode: "number" }),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.tableName, table.id] }),
    index("sync_records_user_updated_idx").on(table.userId, table.updatedAt),
  ]
);

/**
 * Read-only public transparency snapshots for Chanda Books and Trip Settlements,
 * served at `/share?id=<id>` (query-param route for Capacitor 8 static export compatibility).
 */
export const publicShares = pgTable(
  "public_shares",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    kind: text("kind").$type<"chanda" | "trip">().notNull(),
    title: text("title").notNull(),
    totalAmountPaise: bigint("total_amount_paise", { mode: "number" })
      .default(0)
      .notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    createdAt: bigint("created_at", { mode: "number" }).notNull(),
    updatedAt: bigint("updated_at", { mode: "number" }).notNull(),
  },
  (table) => [index("public_shares_user_idx").on(table.userId)]
);