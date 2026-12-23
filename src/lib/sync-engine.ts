"use client";

import { apiFetch, ApiError, readCachedAuthUser } from "@/lib/api-fetch";
import { clearNativeDexieMirror } from "@/lib/capacitor-bridge";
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
  "chandaExpenses",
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
  userId?: string;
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

export interface SyncNowOptions {
  userId?: string;
  forceFullReupload?: boolean;
}

const LAST_SYNC_META_KEY = "cloud_last_sync_at";
const SYNCED_USER_META_KEY = "cloud_synced_user_id";
const PUSH_BATCH_SIZE = 500;

let inFlight: Promise<SyncStatusSnapshot> | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let hooksRegistered = false;
let suppressHookDepth = 0;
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

function getTable(db: HisaabDatabase, name: SyncTableName) {
  return db[name] as unknown as {
    toArray: () => Promise<SyncableEntity[]>;
    clear: () => Promise<void>;
    hook: (
      eventName: "creating" | "updating",
      subscriber: (...args: unknown[]) => void
    ) => void;
    where: (index: string) => {
      equals: (val: string) => { toArray: () => Promise<SyncableEntity[]> };
    };
    get: (id: string) => Promise<SyncableEntity | undefined>;
    put: (record: SyncableEntity) => Promise<string>;
    update: (id: string, changes: Partial<SyncableEntity>) => Promise<number>;
  };
}

/**
 * Registers Dexie mutation hooks across all 24 syncable tables so every single
 * create/edit/soft-delete while signed in automatically pushes to Neon within
 * 800ms (batched cleanly, zero infinite loops, zero calls when logged out).
 */
export function initAutoSyncHooks(): void {
  if (typeof window === "undefined" || hooksRegistered) return;
  hooksRegistered = true;

  const db = getLocalDb();
  for (const tableName of SYNC_TABLES) {
    const tbl = getTable(db, tableName);

    tbl.hook("creating", (_primKey: unknown, obj: unknown) => {
      if (suppressHookDepth > 0) return;
      if (!readCachedAuthUser()) return;
      const rec = obj as Partial<SyncableEntity> | undefined;
      if (rec?.syncStatus === "pending") {
        scheduleDebouncedSync(800);
      }
    });

    tbl.hook("updating", (modifications: unknown) => {
      if (suppressHookDepth > 0) return;
      if (!readCachedAuthUser()) return;
      const mods = modifications as Partial<SyncableEntity> | undefined;
      if (mods?.syncStatus === "pending") {
        scheduleDebouncedSync(800);
      }
    });
  }
}

export function subscribeSyncStatus(
  fn: (snap: SyncStatusSnapshot) => void
): () => void {
  initAutoSyncHooks();
  listeners.add(fn);
  fn(currentSnapshot);
  return () => listeners.delete(fn);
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
 * Resets sync watermarks and marks all existing local records as `pending`.
 * Called when a cloud account is deleted (keeping local data intact for future
 * upload) or when a different/new userId signs in over unowned local data.
 */
export async function markAllLocalRecordsPending(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const db = getLocalDb();
  let count = 0;

  suppressHookDepth += 1;
  try {
    for (const tableName of SYNC_TABLES) {
      const tbl = getTable(db, tableName);
      const allRows = await tbl.toArray();
      for (const row of allRows) {
        if (row.syncStatus !== "pending") {
          await tbl.update(row.id, { syncStatus: "pending" });
        }
        count += 1;
      }
    }

    await db.appMeta.delete(LAST_SYNC_META_KEY);
    await db.appMeta.delete(SYNCED_USER_META_KEY);
  } finally {
    suppressHookDepth -= 1;
  }

  notify({
    state: "idle",
    lastSyncAt: null,
    pendingCount: count,
    errorMessage: null,
  });
  return count;
}

/**
 * Wipes all synced local Dexie tables and sync watermarks on Sign Out
 * so the logged-out device starts completely clean with zero residual data.
 */
export async function clearAllLocalUserData(): Promise<void> {
  if (typeof window === "undefined") return;
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  const db = getLocalDb();
  suppressHookDepth += 1;
  try {
    await Promise.all(SYNC_TABLES.map((name) => getTable(db, name).clear()));

    // Clear sync watermarks & per-book legacy expense meta
    const metaRows = await db.appMeta.toArray();
    const keysToDelete = metaRows
      .map((m) => m.key)
      .filter(
        (k) =>
          k === LAST_SYNC_META_KEY ||
          k === SYNCED_USER_META_KEY ||
          k.startsWith("chanda_exp:")
      );
    if (keysToDelete.length > 0) {
      await db.appMeta.bulkDelete(keysToDelete);
    }
  } finally {
    suppressHookDepth -= 1;
  }

  // Also remove native Capacitor mirror file so wiped data cannot resurrect on next launch
  await clearNativeDexieMirror();

  notify({
    state: "idle",
    lastSyncAt: null,
    pendingCount: 0,
    errorMessage: null,
  });
}

/**
 * Executes one delta sync cycle (push pending local records + pull newer server deltas).
 * Automatically detects account switches / recreated accounts (`cloud_synced_user_id`
 * mismatch) and re-uploads all local records so no data is stranded on Device A.
 */
export async function syncNow(
  options: SyncNowOptions = {}
): Promise<SyncStatusSnapshot> {
  if (typeof window === "undefined") return currentSnapshot;
  initAutoSyncHooks();
  if (inFlight) return inFlight;

  if (!navigator.onLine) {
    notify({ state: "offline", errorMessage: null });
    return currentSnapshot;
  }

  inFlight = (async () => {
    notify({ state: "syncing", errorMessage: null });

    try {
      const db = getLocalDb();
      const activeUserId = options.userId ?? readCachedAuthUser()?.id;
      const syncedUserMeta = await db.appMeta.get(SYNCED_USER_META_KEY);
      const storedSyncedUserId = syncedUserMeta?.value ?? null;

      // Detect recreated account (same email, new userId after Delete Cloud Account)
      // or first-ever sync under a newly signed-in userId.
      const needsFullReupload =
        Boolean(options.forceFullReupload) ||
        (Boolean(activeUserId) && storedSyncedUserId !== activeUserId);

      if (needsFullReupload) {
        suppressHookDepth += 1;
        try {
          for (const tableName of SYNC_TABLES) {
            const tbl = getTable(db, tableName);
            const allRows = await tbl.toArray();
            for (const row of allRows) {
              if (row.syncStatus !== "pending") {
                await tbl.update(row.id, { syncStatus: "pending" });
              }
            }
          }
        } finally {
          suppressHookDepth -= 1;
        }
      }

      const meta = needsFullReupload
        ? undefined
        : await db.appMeta.get(LAST_SYNC_META_KEY);
      let lastSyncAt = meta ? Number.parseInt(meta.value, 10) || 0 : 0;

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

      // Send in chunks of PUSH_BATCH_SIZE so large re-uploads never exceed server max(1000)
      const batches: SyncPushItem[][] = [];
      for (let i = 0; i < changes.length; i += PUSH_BATCH_SIZE) {
        batches.push(changes.slice(i, i + PUSH_BATCH_SIZE));
      }
      if (batches.length === 0) {
        batches.push([]);
      }

      let latestServerTime = Date.now();
      let authoritativeUserId = activeUserId ?? storedSyncedUserId ?? undefined;
      const allIncomingDeltas: SyncPushItem[] = [];

      for (let b = 0; b < batches.length; b++) {
        const batch = batches[b];
        const isLastBatch = b === batches.length - 1;

        const res = await apiFetch<SyncResponse>("/api/sync", {
          method: "POST",
          body: JSON.stringify({
            // Only pull server deltas on the final batch to avoid redundant reads
            lastSyncAt: isLastBatch ? lastSyncAt : Number.MAX_SAFE_INTEGER,
            changes: batch,
          }),
        });

        latestServerTime = res.serverTime;
        if (res.userId) authoritativeUserId = res.userId;

        // Mark pushed items synced ONLY if not modified locally while request was in flight
        suppressHookDepth += 1;
        try {
          for (const pushed of batch) {
            const tbl = getTable(db, pushed.tableName);
            const live = await tbl.get(pushed.id);
            if (live && live.updatedAt === pushed.updatedAt) {
              await tbl.update(pushed.id, { syncStatus: "synced" });
            }
          }
        } finally {
          suppressHookDepth -= 1;
        }

        if (isLastBatch && res.deltas.length > 0) {
          allIncomingDeltas.push(...res.deltas);
        }
      }

      // Apply incoming server deltas using logical client updatedAt for LWW
      // (delta.updatedAt is the server receipt cursor timestamp).
      suppressHookDepth += 1;
      try {
        for (const delta of allIncomingDeltas) {
          if (!SYNC_TABLES.includes(delta.tableName)) continue;
          const tbl = getTable(db, delta.tableName);
          const local = await tbl.get(delta.id);
          const rawLogicalUpdatedAt = delta.payload?.updatedAt;
          const logicalUpdatedAt =
            typeof rawLogicalUpdatedAt === "number" &&
            Number.isFinite(rawLogicalUpdatedAt)
              ? rawLogicalUpdatedAt
              : delta.updatedAt;
          if (!local || logicalUpdatedAt >= local.updatedAt) {
            const merged: SyncableEntity = {
              ...(delta.payload as unknown as SyncableEntity),
              id: delta.id,
              createdAt: delta.createdAt,
              updatedAt: logicalUpdatedAt,
              deletedAt: delta.deletedAt,
              syncStatus: "synced",
            };
            await tbl.put(merged);
          }
        }
      } finally {
        suppressHookDepth -= 1;
      }

      lastSyncAt = latestServerTime;
      await db.appMeta.put({
        key: LAST_SYNC_META_KEY,
        value: String(lastSyncAt),
        updatedAt: Date.now(),
      });

      if (authoritativeUserId) {
        await db.appMeta.put({
          key: SYNCED_USER_META_KEY,
          value: authoritativeUserId,
          updatedAt: Date.now(),
        });
      }

      const remaining = await countPendingSyncRecords();
      notify({
        state: "synced",
        lastSyncAt,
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

/** Debounced sync trigger to call after local mutations when signed in. */
export function scheduleDebouncedSync(delayMs = 800): void {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    void syncNow();
  }, delayMs);
}
