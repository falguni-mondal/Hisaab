export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

interface NativeTokenBridge {
  getToken: () => Promise<string | null>;
  setToken: (token: string | null) => Promise<void>;
}

let nativeTokenBridge: NativeTokenBridge | null = null;

/** Phase 14 (Capacitor 8) registers `@capacitor/preferences` here on native boot. */
export function registerNativeTokenBridge(bridge: NativeTokenBridge): void {
  nativeTokenBridge = bridge;
}

export async function clearNativeToken(): Promise<void> {
  if (nativeTokenBridge) {
    await nativeTokenBridge.setToken(null);
  }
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
  const base = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Centralized Capacitor-safe REST helper.
 * - Uses same-origin cookies on Web.
 * - Automatically attaches `Authorization: Bearer` and captures `set-auth-token` on Native.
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

  if (isCapacitorNative() && nativeTokenBridge && !headers.has("Authorization")) {
    const token = await nativeTokenBridge.getToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: isCapacitorNative() ? "omit" : "include",
  });

  // Better Auth bearer() plugin returns updated session tokens in `set-auth-token`
  const refreshedToken = response.headers.get("set-auth-token");
  if (refreshedToken && isCapacitorNative() && nativeTokenBridge) {
    await nativeTokenBridge.setToken(refreshedToken);
  }

  const contentType = response.headers.get("content-type") || "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => null);

  if (!response.ok) {
    const message =
      (payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : null) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, payload);
  }

  return payload as T;
}