"use client";

import { useEffect, useState } from "react";
import {
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCircle2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import {
  apiFetch,
  ApiError,
  clearNativeToken,
  persistCachedAuthUser,
} from "@/lib/api-fetch";
import {
  countPendingSyncRecords,
  subscribeSyncStatus,
  syncNow,
  type SyncStatusSnapshot,
} from "@/lib/sync-engine";
import { cn } from "@/lib/utils";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

interface SessionResponse {
  user?: AuthUser | null;
}

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  onAuthChanged: (user: AuthUser | null) => void;
}

export function AuthSheet({
  open,
  onClose,
  user,
  onAuthChanged,
}: AuthSheetProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncSnap, setSyncSnap] = useState<SyncStatusSnapshot>({
    state: "idle",
    lastSyncAt: null,
    pendingCount: 0,
    errorMessage: null,
  });

  useEffect(() => {
    const unsub = subscribeSyncStatus(setSyncSnap);
    if (open) {
      void countPendingSyncRecords();
      setError(null);
      setConfirmDelete(false);
      setShowPassword(false);
    }
    return unsub;
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const endpoint =
        mode === "signup"
          ? "/api/auth/sign-up/email"
          : "/api/auth/sign-in/email";

      const payload =
        mode === "signup"
          ? { name: name.trim(), email: email.trim(), password }
          : { email: email.trim(), password };

      const authRes = await apiFetch<SessionResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });

      const session = await apiFetch<SessionResponse>("/api/auth/get-session");
      const nextUser = session?.user ?? authRes?.user ?? null;
      persistCachedAuthUser(nextUser);
      onAuthChanged(nextUser);

      if (nextUser) {
        void syncNow();
      }
      setPassword("");
      setShowPassword(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Authentication failed. Please check your credentials.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    try {
      await apiFetch("/api/auth/sign-out", { method: "POST", body: "{}" });
    } catch {
      // Even if offline, still clear local session token and cached user
    } finally {
      await clearNativeToken();
      onAuthChanged(null);
      setSubmitting(false);
    }
  };

  const handleDeleteAccount = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/auth/delete-user", {
        method: "POST",
        body: JSON.stringify({}),
      });
      await clearNativeToken();
      onAuthChanged(null);
      setConfirmDelete(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not delete cloud account. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={user ? "Cloud Sync & Account" : "Optional Cloud Sync"}
      description={
        user
          ? "Local-first Dexie + Neon Postgres delta sync"
          : "Hisaab works 100% offline. Sign in only if you want multi-device sync."
      }
    >
      {user ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-canvas border border-border p-4 flex items-center gap-3">
            <div className="h-11 w-11 rounded-full bg-accent/15 text-accent flex items-center justify-center shrink-0">
              <UserCircle2 className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-ink truncate">
                {user.name}
              </p>
              <p className="text-xs text-ink-muted truncate">{user.email}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-canvas border border-border p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-muted">Sync Status</span>
              <span className="font-semibold capitalize text-accent flex items-center gap-1.5">
                {syncSnap.state === "offline" ? (
                  <CloudOff className="h-3.5 w-3.5 text-pending" />
                ) : (
                  <Cloud className="h-3.5 w-3.5" />
                )}
                {syncSnap.state}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-muted">Pending Local Changes</span>
              <span className="font-mono font-semibold text-ink">
                {syncSnap.pendingCount}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-ink-muted">Last Synced</span>
              <span className="font-mono text-ink">
                {syncSnap.lastSyncAt
                  ? new Date(syncSnap.lastSyncAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Not yet"}
              </span>
            </div>
            {syncSnap.errorMessage && (
              <p className="text-xs text-expense pt-1">
                {syncSnap.errorMessage}
              </p>
            )}
          </div>

          {error && <p className="text-xs font-semibold text-expense">{error}</p>}

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={syncSnap.state === "syncing"}
              onClick={() => void syncNow()}
              className="min-h-[46px] rounded-xl bg-accent text-accent-fg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  "h-4 w-4",
                  syncSnap.state === "syncing" && "animate-spin"
                )}
              />
              {syncSnap.state === "syncing" ? "Syncing..." : "Sync Now"}
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSignOut()}
              className="min-h-[46px] rounded-xl bg-expense/12 text-expense text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>

          <div className="pt-2 border-t border-border">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="w-full min-h-[42px] rounded-xl text-xs font-semibold text-expense/80 hover:text-expense hover:bg-expense/8 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Cloud Account
              </button>
            ) : (
              <div className="rounded-xl border border-expense/30 bg-expense/6 p-3 space-y-2.5">
                <p className="text-xs text-ink">
                  This permanently deletes your cloud account and synced cloud
                  records. Your local on-device records remain untouched.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[40px] rounded-lg border border-border bg-surface text-xs font-semibold text-ink cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleDeleteAccount()}
                    className="min-h-[40px] rounded-lg bg-expense text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? "Deleting..." : "Confirm Delete"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas p-1 border border-border">
            <button
              type="button"
              onClick={() => {
                setMode("signin");
                setError(null);
              }}
              className={cn(
                "min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer",
                mode === "signin"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted"
              )}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={cn(
                "min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer",
                mode === "signup"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted"
              )}
            >
              Create Account
            </button>
          </div>

          {mode === "signup" && (
            <label className="block space-y-1">
              <span className="text-xs font-medium text-ink-muted">Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Password</span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-3.5 pr-11 text-sm text-ink"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink transition-colors cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </label>

          {error && <p className="text-xs font-semibold text-expense">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? "Please wait..."
              : mode === "signup"
                ? "Create Account & Sync"
                : "Sign In & Sync"}
          </button>

          <p className="text-[11px] text-ink-muted flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-accent shrink-0" />
            Your local data stays on-device first. Cloud sync runs only on open
            and edits — zero background polling.
          </p>
        </form>
      )}
    </BottomSheet>
  );
}