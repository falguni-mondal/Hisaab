"use client";

import { apiFetch, ApiError } from "@/lib/api-fetch";
import { getLocalDb, type HisaabDatabase } from "@/lib/dexie";
import type { SyncableEntity } from "@/types/hisaab";

export const SYNC_TABLES = [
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
  "chandaMembers",
  "chandaMembershipPayments",
  "chandaAuditLogs",
  "trips",
  "tripMembers",
  "tripKittyDeposits",
  "tripExpenses",
] as const;

export type SyncTableName = (typeof SYNC_TABLES)[number];

interface SyncPushItem {
  tableName: SyncTableName;
  id: string;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
  payload: Record<string, unknown>;
}

interface SyncResponse {
  serverTime: number;
  pushedCount: number;
  deltas: SyncPushItem[];
}

export type SyncState = "idle" | "syncing" | "synced" | "offline" | "error";

export interface SyncStatusSnapshot {
  state: SyncState;
  lastSyncAt: number | null;
  pendingCount: number;
  errorMessage: string | null;
}

const LAST_SYNC_META_KEY = "cloud_last_sync_at";

let inFlight: Promise<SyncStatusSnapshot> | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(snap: SyncStatusSnapshot) => void>();

let currentSnapshot: SyncStatusSnapshot = {
  state: "idle",
  lastSyncAt: null,
  pendingCount: 0,
  errorMessage: null,
};

function notify(next: Partial<SyncStatusSnapshot>) {
  currentSnapshot = { ...currentSnapshot, ...next };
  listeners.forEach((fn) => fn(currentSnapshot));
}

export function subscribeSyncStatus(
  fn: (snap: SyncStatusSnapshot) => void
): () => void {
  listeners.add(fn);
  fn(currentSnapshot);
  return () => listeners.delete(fn);
}

function getTable(db: HisaabDatabase, name: SyncTableName) {
  return db[name] as unknown as {
    where: (index: string) => {
      equals: (val: string) => { toArray: () => Promise<SyncableEntity[]> };
    };
    get: (id: string) => Promise<SyncableEntity | undefined>;
    put: (record: SyncableEntity) => Promise<string>;
    update: (id: string, changes: Partial<SyncableEntity>) => Promise<number>;
  };
}

export async function countPendingSyncRecords(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const db = getLocalDb();
  let total = 0;
  for (const name of SYNC_TABLES) {
    const pending = await getTable(db, name)
      .where("syncStatus")
      .equals("pending")
      .toArray();
    total += pending.length;
  }
  notify({ pendingCount: total });
  return total;
}

/**
 * Executes one delta sync cycle (push pending local records + pull newer server deltas).
 * Safe to call on app-open, foreground, or debounced mutations — never polls on a timer.
 */
export async function syncNow(): Promise<SyncStatusSnapshot> {
  if (typeof window === "undefined") return currentSnapshot;
  if (inFlight) return inFlight;

  if (!navigator.onLine) {
    notify({ state: "offline", errorMessage: null });
    return currentSnapshot;
  }

  inFlight = (async () => {
    notify({ state: "syncing", errorMessage: null });

    try {
      const db = getLocalDb();
      const meta = await db.appMeta.get(LAST_SYNC_META_KEY);
      const lastSyncAt = meta ? Number.parseInt(meta.value, 10) || 0 : 0;

      const changes: SyncPushItem[] = [];
      for (const tableName of SYNC_TABLES) {
        const rows = await getTable(db, tableName)
          .where("syncStatus")
          .equals("pending")
          .toArray();

        for (const row of rows) {
          changes.push({
            tableName,
            id: row.id,
            createdAt: row.createdAt,
            updatedAt: row.updatedAt,
            deletedAt: row.deletedAt,
            payload: row as unknown as Record<string, unknown>,
          });
        }
      }

      const res = await apiFetch<SyncResponse>("/api/sync", {
        method: "POST",
        body: JSON.stringify({ lastSyncAt, changes }),
      });

      // Mark pushed items synced ONLY if not modified locally while request was in flight
      for (const pushed of changes) {
        const tbl = getTable(db, pushed.tableName);
        const live = await tbl.get(pushed.id);
        if (live && live.updatedAt === pushed.updatedAt) {
          await tbl.update(pushed.id, { syncStatus: "synced" });
        }
      }

      // Apply incoming server deltas using strict Last-Write-Wins
      for (const delta of res.deltas) {
        if (!SYNC_TABLES.includes(delta.tableName)) continue;
        const tbl = getTable(db, delta.tableName);
        const local = await tbl.get(delta.id);
        if (!local || delta.updatedAt >= local.updatedAt) {
          const merged: SyncableEntity = {
            ...(delta.payload as unknown as SyncableEntity),
            id: delta.id,
            createdAt: delta.createdAt,
            updatedAt: delta.updatedAt,
            deletedAt: delta.deletedAt,
            syncStatus: "synced",
          };
          await tbl.put(merged);
        }
      }

      await db.appMeta.put({
        key: LAST_SYNC_META_KEY,
        value: String(res.serverTime),
        updatedAt: Date.now(),
      });

      const remaining = await countPendingSyncRecords();
      notify({
        state: "synced",
        lastSyncAt: res.serverTime,
        pendingCount: remaining,
        errorMessage: null,
      });
      return currentSnapshot;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        notify({ state: "idle", errorMessage: null });
        return currentSnapshot;
      }
      const message =
        err instanceof Error ? err.message : "Cloud sync failed";
      notify({ state: "error", errorMessage: message });
      return currentSnapshot;
    } finally {
      inFlight = null;
    }
  })();

  return inFlight;
}

/** Debounced sync trigger (2.5s) to call after local mutations when signed in. */
export function scheduleDebouncedSync(delayMs = 2500): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void syncNow();
  }, delayMs);
}