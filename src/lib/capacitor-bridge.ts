"use client";

import {
  isCapacitorNative,
  registerNativeTokenBridge,
  setStoredNativeToken,
} from "@/lib/api-fetch";
import {
  registerNativeFileExporter,
  type ExportFilePayload,
} from "@/lib/export-file";
import { getLocalDb } from "@/lib/dexie";
import { useWorkspaceStore } from "@/stores/workspace-store";

const AUTH_TOKEN_PREF_KEY = "hisaab_bearer_token";
const IOS_VAULT_MIRROR_FILE = "hisaab-dexie-mirror-v1.json";

const MIRROR_TABLES = [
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

let initialized = false;

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function clearNativeDexieMirror(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const { Filesystem, Directory } = await import("@capacitor/filesystem");
    await Filesystem.deleteFile({
      path: IOS_VAULT_MIRROR_FILE,
      directory: Directory.Data,
    });
  } catch {
    // Mirror file may not exist yet
  }
}

async function mirrorDexieToNativeFilesystem(): Promise<void> {
  try {
    const { Filesystem, Directory, Encoding } = await import(
      "@capacitor/filesystem"
    );
    const db = getLocalDb();
    const tables: Record<string, unknown[]> = {};
    let totalRows = 0;

    for (const tableName of MIRROR_TABLES) {
      const rows = await db.table(tableName).toArray();
      tables[tableName] = rows;
      totalRows += rows.length;
    }

    if (totalRows === 0) {
      await clearNativeDexieMirror();
      return;
    }

    await Filesystem.writeFile({
      path: IOS_VAULT_MIRROR_FILE,
      data: JSON.stringify({ version: 1, savedAt: Date.now(), tables }),
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });
  } catch {
    // Non-fatal mirror write failure
  }
}

async function restoreDexieFromMirrorIfEvicted(): Promise<void> {
  try {
    const db = getLocalDb();
    let existingRows = 0;
    for (const tableName of MIRROR_TABLES) {
      existingRows += await db.table(tableName).count();
      if (existingRows > 0) return; // IndexedDB intact — nothing to restore
    }

    const { Filesystem, Directory, Encoding } = await import(
      "@capacitor/filesystem"
    );
    const file = await Filesystem.readFile({
      path: IOS_VAULT_MIRROR_FILE,
      directory: Directory.Data,
      encoding: Encoding.UTF8,
    });

    if (typeof file.data !== "string") return;
    const parsed = JSON.parse(file.data) as {
      version?: number;
      tables?: Record<string, unknown[]>;
    };
    if (parsed?.version !== 1 || !parsed.tables) return;

    const targetTables = MIRROR_TABLES.map((name) => db.table(name));
    await db.transaction("rw", targetTables, async () => {
      for (const tableName of MIRROR_TABLES) {
        const rows = parsed.tables?.[tableName];
        if (Array.isArray(rows) && rows.length > 0) {
          await db.table(tableName).bulkPut(rows);
        }
      }
    });
  } catch {
    // Mirror file not present yet on first launch
  }
}

export async function triggerHaptic(
  kind: "light" | "medium" | "success" = "light"
): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    const { Haptics, ImpactStyle, NotificationType } = await import(
      "@capacitor/haptics"
    );
    if (kind === "success") {
      await Haptics.notification({ type: NotificationType.Success });
    } else if (kind === "medium") {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } else {
      await Haptics.impact({ style: ImpactStyle.Light });
    }
  } catch {
    // Haptics unavailable on device
  }
}

export async function initCapacitorBridge(): Promise<void> {
  if (initialized || !isCapacitorNative()) return;
  initialized = true;

  // 1. Register Bearer Token Persistence Bridge FIRST so boot get-session never races
  const { Preferences } = await import("@capacitor/preferences");
  registerNativeTokenBridge({
    getToken: async () => {
      const { value } = await Preferences.get({ key: AUTH_TOKEN_PREF_KEY });
      return value ?? null;
    },
    setToken: async (token) => {
      if (!token) {
        await Preferences.remove({ key: AUTH_TOKEN_PREF_KEY });
      } else {
        await Preferences.set({ key: AUTH_TOKEN_PREF_KEY, value: token });
      }
    },
  });

  const [{ Filesystem, Directory }, { Share }, { App }] = await Promise.all([
    import("@capacitor/filesystem"),
    import("@capacitor/share"),
    import("@capacitor/app"),
  ]);

  // 2. Native File Share Sheet Exporter (PDF, DOCX, XLSX, Vault JSON)
  registerNativeFileExporter(async (payload: ExportFilePayload) => {
    const safeName = payload.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const base64Data = await blobToBase64(payload.blob);
    const written = await Filesystem.writeFile({
      path: `exports/${Date.now()}-${safeName}`,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });

    await Share.share({
      title: payload.title ?? payload.filename,
      text: payload.text,
      url: written.uri,
      dialogTitle: payload.title ?? "Share from Hisaab",
    });
  });

  // 3. iOS WebKit 7-day IndexedDB Eviction Protection
  await restoreDexieFromMirrorIfEvicted();
  await App.addListener("appStateChange", ({ isActive }) => {
    if (!isActive) {
      void mirrorDexieToNativeFilesystem();
    }
  });

  // 4. Android Hardware Back Button Handling
  await App.addListener("backButton", () => {
    const store = useWorkspaceStore.getState();
    if (store.bridgeIntent) {
      store.clearBridgeIntent();
      return;
    }
    if (store.activeTab !== "wallet") {
      store.setActiveTab("wallet");
      return;
    }
    void App.minimizeApp();
  });

  // 5. Native OAuth Deep Link Callback (com.byfalguni.hisaab://auth/callback?token=...)
  const handleOAuthCallbackUrl = async (url?: string | null) => {
    if (!url || !url.startsWith("com.byfalguni.hisaab://auth/callback")) {
      return;
    }
    try {
      const parsed = new URL(url);
      const token = parsed.searchParams.get("token");
      const error = parsed.searchParams.get("error");
      if (token) {
        await setStoredNativeToken(token);
      }
      window.dispatchEvent(
        new CustomEvent("hisaab:native-auth-callback", {
          detail: { token, error },
        })
      );
    } catch {
      window.dispatchEvent(
        new CustomEvent("hisaab:native-auth-callback", {
          detail: { token: null, error: "invalid_callback" },
        })
      );
    }
  };

  await App.addListener("appUrlOpen", ({ url }) => {
    void handleOAuthCallbackUrl(url);
  });

  // Handle cold-start deep link if Android killed the WebView while signing in via browser
  try {
    const launch = await App.getLaunchUrl();
    if (launch?.url) {
      await handleOAuthCallbackUrl(launch.url);
    }
  } catch {
    // No launch URL
  }
}