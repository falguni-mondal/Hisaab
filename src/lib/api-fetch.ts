export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface CachedAuthUser {
  id: string;
  name: string;
  email: string;
}

interface NativeTokenBridge {
  getToken: () => Promise<string | null>;
  setToken: (token: string | null) => Promise<void>;
}

const FALLBACK_TOKEN_KEY = "hisaab_bearer_token_v1";
const CACHED_USER_KEY = "hisaab_cached_auth_user_v1";

let nativeTokenBridge: NativeTokenBridge | null = null;
let resolveBridgeReady: (() => void) | null = null;
const nativeBridgeReadyPromise: Promise<void> = new Promise((resolve) => {
  resolveBridgeReady = resolve;
});

/** Phase 14 (Capacitor) registers `@capacitor/preferences` here on native boot. */
export function registerNativeTokenBridge(bridge: NativeTokenBridge): void {
  nativeTokenBridge = bridge;
  if (resolveBridgeReady) {
    resolveBridgeReady();
    resolveBridgeReady = null;
  }
}

async function waitForNativeBridge(timeoutMs = 1500): Promise<void> {
  if (nativeTokenBridge || !isCapacitorNative()) return;
  await Promise.race([
    nativeBridgeReadyPromise,
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

function readFallbackToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(FALLBACK_TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeFallbackToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!token) {
      window.localStorage.removeItem(FALLBACK_TOKEN_KEY);
    } else {
      window.localStorage.setItem(FALLBACK_TOKEN_KEY, token);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function readCachedAuthUser(): CachedAuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedAuthUser>;
    if (parsed && typeof parsed.id === "string" && typeof parsed.email === "string") {
      return {
        id: parsed.id,
        name: typeof parsed.name === "string" ? parsed.name : parsed.email,
        email: parsed.email,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function persistCachedAuthUser(user: CachedAuthUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      window.localStorage.removeItem(CACHED_USER_KEY);
    } else {
      window.localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user));
    }
  } catch {
    // Ignore storage errors
  }
}

async function getStoredNativeToken(): Promise<string | null> {
  await waitForNativeBridge();
  if (nativeTokenBridge) {
    try {
      const prefToken = await nativeTokenBridge.getToken();
      if (prefToken) {
        writeFallbackToken(prefToken);
        return prefToken;
      }
    } catch {
      // Fall through to localStorage backup
    }
  }
  return readFallbackToken();
}

export async function setStoredNativeToken(token: string | null): Promise<void> {
  writeFallbackToken(token);
  await waitForNativeBridge();
  if (nativeTokenBridge) {
    try {
      await nativeTokenBridge.setToken(token);
    } catch {
      // localStorage backup still holds the token
    }
  }
}

export async function clearNativeToken(): Promise<void> {
  persistCachedAuthUser(null);
  await setStoredNativeToken(null);
}

export function isCapacitorNative(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (
    window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }
  ).Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  // In local browser dev, always hit same-origin Next.js API routes even if
  // NEXT_PUBLIC_API_BASE_URL is set in .env.local for mobile builds.
  if (
    !isCapacitorNative() &&
    typeof window !== "undefined" &&
    (window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1")
  ) {
    return normalizedPath;
  }
  const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  return `${base}${normalizedPath}`;
}

function extractBodyAuthToken(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const rec = payload as Record<string, unknown>;
  if (typeof rec.token === "string" && rec.token.trim()) {
    return rec.token.trim();
  }
  if (rec.session && typeof rec.session === "object") {
    const sess = rec.session as Record<string, unknown>;
    if (typeof sess.token === "string" && sess.token.trim()) {
      return sess.token.trim();
    }
  }
  return null;
}

/**
 * Centralized Capacitor-safe REST helper.
 * - Uses same-origin cookies on Web.
 * - Awaits `@capacitor/preferences` bridge on Native before attaching `Authorization: Bearer`,
 *   with a synchronous `localStorage` fallback so APK reopen never races or drops sign-in.
 */
export async function apiFetch<T = unknown>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const url = resolveApiUrl(path);
  const headers = new Headers(init.headers);

  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const native = isCapacitorNative();
  if (native && !headers.has("Authorization")) {
    const token = await getStoredNativeToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: native ? "omit" : "include",
  });

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  // Better Auth bearer() plugin returns session tokens in `set-auth-token` header and/or JSON body
  if (native) {
    const headerToken = response.headers.get("set-auth-token");
    const bodyToken = extractBodyAuthToken(payload);
    const nextToken = headerToken || bodyToken;
    if (nextToken) {
      await setStoredNativeToken(nextToken);
    }
  }

  if (!response.ok) {
    const rec =
      payload && typeof payload === "object"
        ? (payload as Record<string, unknown>)
        : null;
    const code =
      rec && typeof rec.code === "string" ? rec.code : undefined;
    const message =
      (rec && typeof rec.message === "string" && rec.message.trim()
        ? rec.message
        : null) ||
      (rec && typeof rec.error === "string" && rec.error.trim()
        ? rec.error
        : null) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, payload, code);
  }

  return payload as T;
}
