"use client";

import { getLocalDb } from "@/lib/dexie";

const PBKDF2_ITERATIONS = 120_000;
export const PIN_META_KEY = "hisaab-pin-hash";
export const PIN_ACTIVE_FLAG_KEY = "hisaab-pin-active";

interface StoredPinHash {
  salt: string;
  hash: string;
  iterations: number;
}

export interface EncryptedVaultFile {
  format: "hisaab-vault-v1";
  alg: "AES-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  exportedAt: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

interface PlainVaultPayload {
  version: 1;
  exportedAt: number;
  tables: Record<string, unknown[]>;
}

const VAULT_TABLE_NAMES = [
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

function syncPinFlag(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      localStorage.setItem(PIN_ACTIVE_FLAG_KEY, "1");
    } else {
      localStorage.removeItem(PIN_ACTIVE_FLAG_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasLocalPinSync(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(PIN_ACTIVE_FLAG_KEY) === "1";
  } catch {
    return false;
  }
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(length));
  crypto.getRandomValues(bytes);
  return bytes;
}

/** Chunked Base64 encoding to prevent call-stack overflow on large backups. */
function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveKeyMaterial(secret: string): Promise<CryptoKey> {
  const encoded = new TextEncoder().encode(secret);
  return crypto.subtle.importKey("raw", encoded, "PBKDF2", false, [
    "deriveBits",
    "deriveKey",
  ]);
}

/* ========================= LOCAL PIN LOCK ========================= */

export async function hasLocalPin(): Promise<boolean> {
  const rec = await getLocalDb().appMeta.get(PIN_META_KEY);
  const active = Boolean(rec?.value);
  syncPinFlag(active);
  return active;
}

export async function setLocalPin(pin: string): Promise<void> {
  if (!/^\d{4,6}$/.test(pin)) {
    throw new Error("PIN must be 4 to 6 digits.");
  }
  const salt = randomBytes(16);
  const keyMaterial = await deriveKeyMaterial(pin);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    256
  );

  const stored: StoredPinHash = {
    salt: bytesToBase64(salt),
    hash: bytesToBase64(new Uint8Array(bits)),
    iterations: PBKDF2_ITERATIONS,
  };

  await getLocalDb().appMeta.put({
    key: PIN_META_KEY,
    value: JSON.stringify(stored),
    updatedAt: Date.now(),
  });
  syncPinFlag(true);
}

export async function verifyLocalPin(pin: string): Promise<boolean> {
  const rec = await getLocalDb().appMeta.get(PIN_META_KEY);
  if (!rec?.value) return true;

  const stored = JSON.parse(rec.value) as StoredPinHash;
  const salt = base64ToBytes(stored.salt);
  const expected = base64ToBytes(stored.hash);

  const keyMaterial = await deriveKeyMaterial(pin);
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: stored.iterations,
    },
    keyMaterial,
    256
  );

  return timingSafeEqual(new Uint8Array(bits), expected);
}

export async function clearLocalPin(): Promise<void> {
  await getLocalDb().appMeta.delete(PIN_META_KEY);
  syncPinFlag(false);
}

/* ========================= ENCRYPTED JSON VAULT ========================= */

export async function exportEncryptedVault(passphrase: string): Promise<Blob> {
  if (passphrase.trim().length < 6) {
    throw new Error("Passphrase must be at least 6 characters.");
  }

  const db = getLocalDb();
  const tables: Record<string, unknown[]> = {};

  for (const tableName of VAULT_TABLE_NAMES) {
    tables[tableName] = await db.table(tableName).toArray();
  }

  const payload: PlainVaultPayload = {
    version: 1,
    exportedAt: Date.now(),
    tables,
  };

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const keyMaterial = await deriveKeyMaterial(passphrase);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: PBKDF2_ITERATIONS,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );

  const plaintext = new TextEncoder().encode(JSON.stringify(payload));
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    plaintext
  );

  const envelope: EncryptedVaultFile = {
    format: "hisaab-vault-v1",
    alg: "AES-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    exportedAt: payload.exportedAt,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
  };

  return new Blob([JSON.stringify(envelope, null, 2)], {
    type: "application/json",
  });
}

export async function importEncryptedVault(
  fileText: string,
  passphrase: string,
  mode: "merge" | "replace" = "merge"
): Promise<{ importedRecords: number }> {
  let envelope: EncryptedVaultFile;
  try {
    envelope = JSON.parse(fileText) as EncryptedVaultFile;
  } catch {
    throw new Error("Invalid JSON backup file.");
  }

  if (
    envelope?.format !== "hisaab-vault-v1" ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ciphertext
  ) {
    throw new Error("Unrecognized Hisaab vault backup format.");
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ciphertext);

  const keyMaterial = await deriveKeyMaterial(passphrase);
  const aesKey = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt,
      iterations: envelope.iterations || PBKDF2_ITERATIONS,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );

  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv },
      aesKey,
      ciphertext
    );
  } catch {
    throw new Error("Wrong passphrase or corrupted backup file.");
  }

  const payload = JSON.parse(
    new TextDecoder().decode(decrypted)
  ) as PlainVaultPayload;

  if (payload?.version !== 1 || !payload.tables) {
    throw new Error("Unsupported vault payload version.");
  }

  const db = getLocalDb();
  const targetTables = VAULT_TABLE_NAMES.map((name) => db.table(name));
  const restoreNow = Date.now();
  let importedRecords = 0;

  await db.transaction("rw", targetTables, async () => {
    for (const tableName of VAULT_TABLE_NAMES) {
      const table = db.table(tableName);
      if (mode === "replace") {
        await table.clear();
      }
      const rows = payload.tables[tableName];
      if (Array.isArray(rows) && rows.length > 0) {
        // Mark restored rows pending with a fresh timestamp so Cloud Sync uploads
        // them to Neon instead of skipping or overwriting them with older cloud data.
        const stamped = rows.map((row) =>
          row && typeof row === "object"
            ? {
                ...(row as Record<string, unknown>),
                updatedAt: restoreNow,
                syncStatus: "pending",
              }
            : row
        );
        await table.bulkPut(stamped);
        importedRecords += stamped.length;
      }
    }
  });

  return { importedRecords };
}