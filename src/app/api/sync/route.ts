import { NextResponse } from "next/server";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { syncRecords } from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { corsPreflight, withCors } from "@/lib/cors";

export const SYNCABLE_TABLE_NAMES = [
  "wallets",
  "walletTransactions",
  "walletBudgets",
  "recurringRules",
  "savingsGoals",
  "businessProfiles",
  "clients",
  "products",
  "invoices",
  "invoiceTemplates",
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
] as const;

const syncItemSchema = z.object({
  tableName: z.enum(SYNCABLE_TABLE_NAMES),
  id: z.string().min(1).max(128),
  createdAt: z.number().int().nonnegative(),
  updatedAt: z.number().int().nonnegative(),
  deletedAt: z.number().int().nonnegative().nullable(),
  payload: z.record(z.string(), z.unknown()),
});

const syncRequestSchema = z.object({
  lastSyncAt: z.number().int().nonnegative().default(0),
  changes: z.array(syncItemSchema).max(1000).default([]),
});

function extractPrimaryPaise(payload: Record<string, unknown>): number {
  const candidates = [
    payload.amount,
    payload.grandTotal,
    payload.principalAmount,
    payload.paidAmount,
    payload.totalAmount,
    payload.openingCapital,
    payload.targetAmount,
    payload.savedAmount,
  ];
  for (const val of candidates) {
    if (typeof val === "number" && Number.isSafeInteger(val)) {
      return val;
    }
  }
  return 0;
}

export async function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function POST(request: Request) {
  try {
    const auth = getAuth();
    const session = await auth.api.getSession({
      headers: request.headers,
    });

    if (!session?.user?.id) {
      return withCors(
        NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
        request
      );
    }

    const userId = session.user.id;
    const rl = await checkRateLimit({
      key: `sync:${userId}:${getClientIp(request)}`,
      limit: 60,
      windowSec: 60,
    });

    if (!rl.allowed) {
      return withCors(
        NextResponse.json(
          { error: "Too many sync requests. Please wait a moment." },
          {
            status: 429,
            headers: { "Retry-After": String(rl.retryAfterSec) },
          }
        ),
        request
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = syncRequestSchema.safeParse(body);
    if (!parsed.success) {
      return withCors(
        NextResponse.json(
          { error: "Invalid sync payload", issues: parsed.error.flatten() },
          { status: 400 }
        ),
        request
      );
    }

    const { lastSyncAt, changes } = parsed.data;
    const serverTime = Date.now();
    const db = getDb();

    // Deduplicate incoming batch by (tableName, id) keeping newest updatedAt
    // so a single atomic bulk ON CONFLICT DO UPDATE never hits duplicate-row error.
    if (changes.length > 0) {
      const deduped = new Map<string, (typeof changes)[number]>();
      for (const item of changes) {
        const key = `${item.tableName}:${item.id}`;
        const prev = deduped.get(key);
        if (!prev || item.updatedAt >= prev.updatedAt) {
          deduped.set(key, item);
        }
      }

      const rows = Array.from(deduped.values()).map((item) => ({
        userId,
        tableName: item.tableName,
        id: item.id,
        payload: { ...item.payload, updatedAt: item.updatedAt },
        amountPaise: extractPrimaryPaise(item.payload),
        createdAt: item.createdAt,
        // Store monotonic server receipt timestamp in `updated_at` so incremental
        // pull cursors (`gt(updatedAt, lastSyncAt)`) never miss lagging-clock or
        // offline edits, while LWW conflict checks still compare logical client
        // `payload.updatedAt` timestamps.
        updatedAt: serverTime,
        deletedAt: item.deletedAt,
      }));

      await db
        .insert(syncRecords)
        .values(rows)
        .onConflictDoUpdate({
          target: [syncRecords.userId, syncRecords.tableName, syncRecords.id],
          set: {
            payload: sql`excluded.payload`,
            amountPaise: sql`excluded.amount_paise`,
            updatedAt: sql`excluded.updated_at`,
            deletedAt: sql`excluded.deleted_at`,
          },
          where: sql`(CASE WHEN (excluded.payload->>'updatedAt') ~ '^[0-9]+$' THEN (excluded.payload->>'updatedAt')::bigint ELSE excluded.updated_at END) >= (CASE WHEN (${syncRecords.payload}->>'updatedAt') ~ '^[0-9]+$' THEN (${syncRecords.payload}->>'updatedAt')::bigint ELSE ${syncRecords.updatedAt} END)`,
        });
    }

    const deltas = await db
      .select({
        tableName: syncRecords.tableName,
        id: syncRecords.id,
        payload: syncRecords.payload,
        createdAt: syncRecords.createdAt,
        updatedAt: syncRecords.updatedAt,
        deletedAt: syncRecords.deletedAt,
      })
      .from(syncRecords)
      .where(
        and(
          eq(syncRecords.userId, userId),
          gt(syncRecords.updatedAt, lastSyncAt)
        )
      );

    return withCors(
      NextResponse.json({
        userId,
        serverTime,
        pushedCount: changes.length,
        deltas,
      }),
      request
    );
  } catch (err) {
    console.error("[/api/sync] error:", err);
    return withCors(
      NextResponse.json(
        { error: "Sync failed. Please try again." },
        { status: 500 }
      ),
      request
    );
  }
}