"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  MailCheck,
  RefreshCw,
  Trash2,
  UserCircle2,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import {
  apiFetch,
  ApiError,
  clearNativeToken,
  isCapacitorNative,
  persistCachedAuthUser,
} from "@/lib/api-fetch";
import {
  clearAllLocalUserData,
  countPendingSyncRecords,
  markAllLocalRecordsPending,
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

interface SocialSignInResponse {
  url?: string;
  redirect?: boolean;
}

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  onAuthChanged: (user: AuthUser | null) => void;
}

type AuthView =
  | "signin"
  | "signup"
  | "verify-otp"
  | "forgot-request"
  | "forgot-reset";

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3c-1.07.72-2.44 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.29a12 12 0 0 0 0 10.8l4.01-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.76c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.94 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.6l4.01 3.1c.94-2.83 3.58-4.94 6.7-4.94Z"
      />
    </svg>
  );
}

export function AuthSheet({
  open,
  onClose,
  user,
  onAuthChanged,
}: AuthSheetProps) {
  const [view, setView] = useState<AuthView>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSignOutPending, setConfirmSignOutPending] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isNative, setIsNative] = useState(false);

  const [syncSnap, setSyncSnap] = useState<SyncStatusSnapshot>({
    state: "idle",
    lastSyncAt: null,
    pendingCount: 0,
    errorMessage: null,
  });

  useEffect(() => {
    setIsNative(isCapacitorNative());
    const onNativeAuthCallback = (event: Event) => {
      const detail = (
        event as CustomEvent<{ token?: string | null; error?: string | null }>
      ).detail;
      if (detail?.error && !detail?.token) {
        setNotice(null);
        setError("Google sign-in could not be completed. Please try again.");
      }
    };
    window.addEventListener("hisaab:native-auth-callback", onNativeAuthCallback);
    return () => {
      window.removeEventListener(
        "hisaab:native-auth-callback",
        onNativeAuthCallback
      );
    };
  }, []);

  useEffect(() => {
    const unsub = subscribeSyncStatus(setSyncSnap);
    if (open) {
      void countPendingSyncRecords();
      setError(null);
      setNotice(null);
      setConfirmDelete(false);
      setConfirmSignOutPending(null);
      setShowPassword(false);
    }
    return unsub;
  }, [open]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const finishAuthSession = async (fallbackUser?: AuthUser | null) => {
    const session = await apiFetch<SessionResponse>("/api/auth/get-session");
    const nextUser = session?.user ?? fallbackUser ?? null;
    persistCachedAuthUser(nextUser);
    onAuthChanged(nextUser);
    if (nextUser) {
      void syncNow();
    }
    setPassword("");
    setNewPassword("");
    setOtp("");
    setShowPassword(false);
    setView("signin");
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleLoading(true);
    try {
      if (isNative) {
        const apiBase = (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(
          /\/+$/,
          ""
        );
        const mobileGoogleUrl = `${apiBase}/api/auth/mobile-google`;
        const nativeAuthBridge = (
          window as unknown as {
            HisaabAndroidAuth?: { openExternalUrl?: (u: string) => void };
          }
        ).HisaabAndroidAuth;
        if (nativeAuthBridge?.openExternalUrl) {
          nativeAuthBridge.openExternalUrl(mobileGoogleUrl);
        } else {
          window.open(mobileGoogleUrl, "_system");
        }
        setNotice(
          "Finish signing in with Google in your browser — you'll return to Hisaab automatically."
        );
        return;
      }

      const callbackURL =
        typeof window !== "undefined" ? window.location.origin : "/";
      const res = await apiFetch<SocialSignInResponse>("/api/auth/sign-in/social", {
        method: "POST",
        body: JSON.stringify({
          provider: "google",
          callbackURL,
        }),
      });
      if (res?.url) {
        window.location.href = res.url;
        return;
      }
      setError("Could not start Google sign-in. Please try again.");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Google sign-in is unavailable right now. Please try email sign-in.");
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSignInOrSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);

    const trimmedEmail = email.trim().toLowerCase();

    try {
      if (view === "signup") {
        await apiFetch<SessionResponse>("/api/auth/sign-up/email", {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            email: trimmedEmail,
            password,
          }),
        });
        // Account created unverified; Better Auth emailOTP has sent the 6-digit code
        setEmail(trimmedEmail);
        setOtp("");
        setResendCooldown(45);
        setNotice(
          `We sent a 6-digit verification code to ${trimmedEmail}. Check your inbox or spam folder.`
        );
        setView("verify-otp");
        return;
      }

      // Sign in
      const authRes = await apiFetch<SessionResponse>("/api/auth/sign-in/email", {
        method: "POST",
        body: JSON.stringify({
          email: trimmedEmail,
          password,
        }),
      });

      await finishAuthSession(authRes?.user ?? null);
    } catch (err) {
      if (err instanceof ApiError) {
        const lowerMsg = err.message.toLowerCase();
        if (
          err.code === "EMAIL_NOT_VERIFIED" ||
          (err.status === 403 && lowerMsg.includes("verif"))
        ) {
          setEmail(trimmedEmail);
          setOtp("");
          setResendCooldown(45);
          setNotice(
            `Your email isn't verified yet. We just sent a fresh 6-digit code to ${trimmedEmail}.`
          );
          setView("verify-otp");
          return;
        }
        setError(err.message);
      } else {
        setError("Authentication failed. Please check your credentials.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError("Please enter the full 6-digit verification code.");
      return;
    }

    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const verifyRes = await apiFetch<{
        status?: boolean;
        user?: AuthUser | null;
      }>("/api/auth/email-otp/verify-email", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: cleanOtp,
        }),
      });
      await finishAuthSession(verifyRes?.user ?? null);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "OTP_EXPIRED") {
          setError("That code has expired. Tap Resend code for a fresh one.");
        } else if (err.code === "TOO_MANY_ATTEMPTS") {
          setError("Too many wrong attempts. Please tap Resend code for a new one.");
        } else if (err.code === "INVALID_OTP") {
          setError("Incorrect 6-digit code. Please double-check and try again.");
        } else {
          setError(err.message);
        }
      } else {
        setError("Could not verify code. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendOtp = async (type: "email-verification" | "forget-password") => {
    if (resendCooldown > 0 || submitting) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const endpoint =
        type === "forget-password"
          ? "/api/auth/email-otp/request-password-reset"
          : "/api/auth/email-otp/send-verification-otp";
      const body =
        type === "forget-password"
          ? { email: email.trim().toLowerCase() }
          : { email: email.trim().toLowerCase(), type: "email-verification" };

      await apiFetch(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setResendCooldown(45);
      setNotice(`Sent a fresh 6-digit code to ${email.trim().toLowerCase()}.`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not resend code right now. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    const trimmedEmail = email.trim().toLowerCase();
    try {
      await apiFetch("/api/auth/email-otp/request-password-reset", {
        method: "POST",
        body: JSON.stringify({ email: trimmedEmail }),
      });
      setEmail(trimmedEmail);
      setOtp("");
      setNewPassword("");
      setResendCooldown(45);
      setNotice(
        `If an account exists for ${trimmedEmail}, we sent a 6-digit reset code.`
      );
      setView("forgot-reset");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not send reset code. Please check your email.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOtp = otp.replace(/\D/g, "").slice(0, 6);
    if (cleanOtp.length !== 6) {
      setError("Please enter the 6-digit reset code from your email.");
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/auth/email-otp/reset-password", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          otp: cleanOtp,
          password: newPassword,
        }),
      });
      setPassword("");
      setNewPassword("");
      setOtp("");
      setNotice("Password updated! Sign in with your new password.");
      setView("signin");
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Could not reset password. Please check the code and try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async (force = false) => {
    setError(null);
    setSubmitting(true);
    try {
      // Flush pending local changes to cloud BEFORE clearing local device data
      if (!force && user) {
        const snap = await syncNow({ userId: user.id });
        if (
          (snap.state === "offline" || snap.state === "error") &&
          snap.pendingCount > 0
        ) {
          setConfirmSignOutPending(snap.pendingCount);
          return;
        }
      }

      try {
        await apiFetch("/api/auth/sign-out", { method: "POST", body: "{}" });
      } catch {
        // Even if offline, still clear local session & device cache
      }

      await clearAllLocalUserData();
      await clearNativeToken();
      setConfirmSignOutPending(null);
      onAuthChanged(null);
    } finally {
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
      // Keep local device data intact, but mark every record pending so signing
      // into a new account immediately uploads all local records to the cloud.
      await markAllLocalRecordsPending();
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
      title={user ? "Account & Cloud Sync" : "Cloud Sync"}
      description={
        user
          ? "Your data syncs automatically across devices."
          : "Sign in to back up and sync across devices."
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
              onClick={() => void syncNow({ userId: user.id })}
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
              disabled={submitting || syncSnap.state === "syncing"}
              onClick={() => void handleSignOut(false)}
              className="min-h-[46px] rounded-xl bg-expense/12 text-expense text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              {submitting ? "Signing Out..." : "Sign Out"}
            </button>
          </div>

          {confirmSignOutPending !== null && (
            <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 space-y-2.5">
              <p className="text-xs text-ink">
                <strong className="font-semibold">
                  {confirmSignOutPending} unsynced local{" "}
                  {confirmSignOutPending === 1 ? "change" : "changes"}
                </strong>{" "}
                could not reach the cloud yet. Signing out will clear local data
                on this device.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmSignOutPending(null)}
                  className="min-h-[40px] rounded-lg border border-border bg-surface text-xs font-semibold text-ink cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSignOut(true)}
                  className="min-h-[40px] rounded-lg bg-expense text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Sign Out &amp; Clear Anyway
                </button>
              </div>
            </div>
          )}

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
                  data. Your data on this device stays untouched.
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
      ) : view === "verify-otp" ? (
        <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
          <div className="rounded-2xl bg-canvas border border-border p-3.5 flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-accent/12 text-accent flex items-center justify-center shrink-0">
              <MailCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-semibold text-ink">
                Verify your email address
              </p>
              <p className="text-[11px] text-ink-muted break-all">
                Enter the 6-digit code sent to{" "}
                <strong className="text-ink">{email}</strong>
              </p>
            </div>
          </div>

          {notice && (
            <p className="text-xs text-income bg-income/10 border border-income/20 rounded-xl px-3 py-2 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>{notice}</span>
            </p>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-ink-muted">
              6-Digit Verification Code
            </span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              value={otp}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="w-full min-h-[52px] rounded-xl bg-canvas border border-border px-4 text-center font-mono text-2xl font-bold tracking-[0.35em] text-ink"
            />
          </label>

          {error && <p className="text-xs font-semibold text-expense">{error}</p>}

          <button
            type="submit"
            disabled={submitting || otp.length < 6}
            className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Verify & Activate Sync"}
          </button>

          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setView("signup");
                setError(null);
                setNotice(null);
              }}
              className="inline-flex items-center gap-1 text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Change email
            </button>

            <button
              type="button"
              disabled={resendCooldown > 0 || submitting}
              onClick={() => void handleResendOtp("email-verification")}
              className="font-semibold text-accent disabled:text-ink-muted cursor-pointer disabled:cursor-not-allowed"
            >
              {resendCooldown > 0
                ? `Resend in ${resendCooldown}s`
                : "Resend code"}
            </button>
          </div>
        </form>
      ) : view === "forgot-request" ? (
        <form onSubmit={(e) => void handleForgotRequest(e)} className="space-y-4">
          <div className="rounded-2xl bg-canvas border border-border p-3.5 flex items-start gap-3">
            <div className="h-9 w-9 rounded-xl bg-accent/12 text-accent flex items-center justify-center shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-ink">Reset password</p>
              <p className="text-[11px] text-ink-muted">
                We&apos;ll email you a 6-digit code to choose a new password.
              </p>
            </div>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
            />
          </label>

          {error && <p className="text-xs font-semibold text-expense">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Sending code..." : "Send 6-Digit Reset Code"}
          </button>

          <button
            type="button"
            onClick={() => {
              setView("signin");
              setError(null);
            }}
            className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sign In
          </button>
        </form>
      ) : view === "forgot-reset" ? (
        <form onSubmit={(e) => void handleForgotReset(e)} className="space-y-4">
          {notice && (
            <p className="text-xs text-income bg-income/10 border border-income/20 rounded-xl px-3 py-2">
              {notice}
            </p>
          )}

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              6-Digit Reset Code
            </span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              required
              autoFocus
              value={otp}
              onChange={(e) =>
                setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))
              }
              placeholder="000000"
              className="w-full min-h-[48px] rounded-xl bg-canvas border border-border px-4 text-center font-mono text-xl font-bold tracking-[0.3em] text-ink"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-ink-muted">
              New Password
            </span>
            <div className="relative">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 8 characters"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-3.5 pr-11 text-sm text-ink"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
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
            disabled={submitting || otp.length < 6}
            className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            {submitting ? "Updating password..." : "Reset Password"}
          </button>

          <div className="flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                setView("signin");
                setError(null);
              }}
              className="inline-flex items-center gap-1 text-ink-muted hover:text-ink cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Sign In
            </button>
            <button
              type="button"
              disabled={resendCooldown > 0 || submitting}
              onClick={() => void handleResendOtp("forget-password")}
              className="font-semibold text-accent disabled:text-ink-muted cursor-pointer disabled:cursor-not-allowed"
            >
              {resendCooldown > 0
                ? `Resend in ${resendCooldown}s`
                : "Resend code"}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          {/* Continue with Google (Web, PWA & Android APK via system browser deep link) */}
          <button
            type="button"
            disabled={googleLoading || submitting}
            onClick={() => void handleGoogleSignIn()}
            className="w-full min-h-[46px] rounded-xl bg-surface border border-border hover:border-accent/60 text-ink text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
          >
            <GoogleMark />
            {googleLoading
              ? "Connecting to Google..."
              : "Continue with Google"}
          </button>

          <div className="relative flex items-center justify-center">
            <div className="absolute inset-x-0 border-t border-border" />
            <span className="relative bg-surface px-3 text-[11px] text-ink-muted">
              or continue with email
            </span>
          </div>

          <form
            onSubmit={(e) => void handleSignInOrSignUp(e)}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-canvas p-1 border border-border">
              <button
                type="button"
                onClick={() => {
                  setView("signin");
                  setError(null);
                  setNotice(null);
                }}
                className={cn(
                  "min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer",
                  view === "signin"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted"
                )}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setView("signup");
                  setError(null);
                  setNotice(null);
                }}
                className={cn(
                  "min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer",
                  view === "signup"
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-muted"
                )}
              >
                Create Account
              </button>
            </div>

            {notice && (
              <p className="text-xs text-income bg-income/10 border border-income/20 rounded-xl px-3 py-2 flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{notice}</span>
              </p>
            )}

            {view === "signup" && (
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
                placeholder="you@gmail.com"
                className="w-full min-h-[44px] rounded-xl bg-canvas border border-border px-3.5 text-sm text-ink"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">
                  Password
                </span>
                {view === "signin" && (
                  <button
                    type="button"
                    onClick={() => {
                      setView("forgot-request");
                      setError(null);
                      setNotice(null);
                    }}
                    className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete={
                    view === "signup" ? "new-password" : "current-password"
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

            {error && (
              <p className="text-xs font-semibold text-expense">{error}</p>
            )}

            <button
              type="submit"
              disabled={submitting || googleLoading}
              className="w-full min-h-[46px] rounded-xl bg-accent text-accent-fg text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? "Please wait..."
                : view === "signup"
                  ? "Send 6-Digit Verification Code"
                  : "Sign In & Sync"}
            </button>

            <p className="text-[11px] text-ink-muted text-center pt-1">
              By continuing, you agree to our{" "}
              <a
                href={
                  isNative
                    ? `${(process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "")}/terms`
                    : "/terms"
                }
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                Terms
              </a>{" "}
              &amp;{" "}
              <a
                href={
                  isNative
                    ? `${(process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "")}/privacy`
                    : "/privacy"
                }
                target="_blank"
                rel="noreferrer"
                className="text-accent hover:underline"
              >
                Privacy Policy
              </a>
              .
            </p>
          </form>
        </div>
      )}
    </BottomSheet>
  );
}
