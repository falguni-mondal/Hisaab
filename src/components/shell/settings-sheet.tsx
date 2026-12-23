"use client";

import { useEffect, useRef, useState } from "react";
import {
  Camera,
  ChevronRight,
  Cloud,
  CloudOff,
  Download,
  Eye,
  EyeOff,
  Lock,
  Mic,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Import,
} from "lucide-react";
import { BottomSheet } from "@/components/shell/bottom-sheet";
import type { AuthUser } from "@/components/shell/auth-sheet";
import type { SyncState } from "@/lib/sync-engine";
import { transitionThemeWithBlob } from "@/lib/theme-transition";
import { useWorkspaceStore, type ThemeMode } from "@/stores/workspace-store";
import {
  clearLocalPin,
  exportEncryptedVault,
  importEncryptedVault,
  setLocalPin,
  verifyLocalPin,
} from "@/lib/vault-crypto";
import { exportFile } from "@/lib/export-file";
import {
  queryHardwarePermission,
  requestCameraPermission,
  requestMicrophonePermission,
  type HardwarePermissionState,
} from "@/lib/hardware-permissions";
import { formatCurrency } from "@/lib/money";
import { showToast } from "@/lib/ui-feedback";
import { cn, getLocalIsoDate } from "@/lib/utils";

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  pinEnabled: boolean;
  onPinChanged: () => Promise<void>;
  onLockNow?: () => void;
  user?: AuthUser | null;
  syncState?: SyncState;
  onOpenAuth?: () => void;
  onOpenSearch?: () => void;
  onOpenPulse?: () => void;
}

export function SettingsSheet({
  open,
  onClose,
  pinEnabled,
  onPinChanged,
  onLockNow,
  user = null,
  syncState = "idle",
  onOpenAuth,
  onOpenSearch,
  onOpenPulse,
}: SettingsSheetProps) {
  const locale = useWorkspaceStore((s) => s.locale);
  const setLocale = useWorkspaceStore((s) => s.setLocale);
  const theme = useWorkspaceStore((s) => s.theme);
  const setTheme = useWorkspaceStore((s) => s.setTheme);

  // PIN states
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [pinFeedback, setPinFeedback] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [highlightCurrentPin, setHighlightCurrentPin] = useState(false);
  const currentPinInputRef = useRef<HTMLInputElement | null>(null);

  // Vault states
  const [passphrase, setPassphrase] = useState("");
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [restoreMode, setRestoreMode] = useState<"merge" | "replace">("merge");
  const [vaultFeedback, setVaultFeedback] = useState<{
    tone: "error" | "success";
    text: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Hardware permission state (Web & Android APK)
  const [cameraPerm, setCameraPerm] = useState<HardwarePermissionState>("prompt");
  const [micPerm, setMicPerm] = useState<HardwarePermissionState>("prompt");
  const [permMsg, setPermMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPermMsg(null);
    setPinFeedback(null);
    setHighlightCurrentPin(false);
    setVaultFeedback(null);
    void queryHardwarePermission("camera").then(setCameraPerm);
    void queryHardwarePermission("microphone").then(setMicPerm);
  }, [open]);

  const handleRequestCamera = async () => {
    setPermMsg(null);
    const res = await requestCameraPermission({ keepStream: false });
    setCameraPerm(res.granted ? "granted" : res.denied ? "denied" : "prompt");
    setPermMsg(
      res.granted
        ? "Camera permission granted."
        : res.reason || "Camera permission not granted."
    );
  };

  const handleRequestMic = async () => {
    setPermMsg(null);
    const res = await requestMicrophonePermission();
    setMicPerm(res.granted ? "granted" : res.denied ? "denied" : "prompt");
    setPermMsg(
      res.granted
        ? "Microphone permission granted."
        : res.reason || "Microphone permission not granted."
    );
  };

  const handleSavePin = async () => {
    setPinFeedback(null);
    setHighlightCurrentPin(false);
    try {
      if (pinEnabled) {
        if (currentPin.trim().length < 4) {
          const msg = "Enter your current 4–6 digit PIN first to update.";
          setPinFeedback({ tone: "error", text: msg });
          setHighlightCurrentPin(true);
          currentPinInputRef.current?.focus();
          showToast({ message: msg, tone: "error" });
          return;
        }
        const valid = await verifyLocalPin(currentPin);
        if (!valid) {
          const msg = "Current PIN is incorrect.";
          setPinFeedback({ tone: "error", text: msg });
          setHighlightCurrentPin(true);
          currentPinInputRef.current?.focus();
          showToast({ message: msg, tone: "error" });
          return;
        }
      }
      if (newPin.trim().length < 4) {
        const msg = "Enter a new 4–6 digit PIN.";
        setPinFeedback({ tone: "error", text: msg });
        showToast({ message: msg, tone: "error" });
        return;
      }
      await setLocalPin(newPin);
      sessionStorage.setItem("hisaab-pin-unlocked", "1");
      setCurrentPin("");
      setNewPin("");
      await onPinChanged();
      const okMsg = pinEnabled ? "PIN lock updated." : "Local PIN lock enabled.";
      setPinFeedback({ tone: "success", text: okMsg });
      showToast({ message: okMsg, tone: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save PIN.";
      setPinFeedback({ tone: "error", text: msg });
      showToast({ message: msg, tone: "error" });
    }
  };

  const handleRemovePin = async () => {
    setPinFeedback(null);
    setHighlightCurrentPin(false);
    try {
      if (currentPin.trim().length < 4) {
        const msg = "Enter your current PIN above first, then tap Disable.";
        setPinFeedback({ tone: "error", text: msg });
        setHighlightCurrentPin(true);
        currentPinInputRef.current?.focus();
        showToast({ message: msg, tone: "error" });
        return;
      }
      const valid = await verifyLocalPin(currentPin);
      if (!valid) {
        const msg = "Current PIN is incorrect. Enter the right PIN to disable lock.";
        setPinFeedback({ tone: "error", text: msg });
        setHighlightCurrentPin(true);
        currentPinInputRef.current?.focus();
        showToast({ message: msg, tone: "error" });
        return;
      }
      await clearLocalPin();
      setCurrentPin("");
      setNewPin("");
      await onPinChanged();
      setPinFeedback({ tone: "success", text: "PIN lock disabled." });
      showToast({ message: "PIN lock disabled", tone: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to disable PIN.";
      setPinFeedback({ tone: "error", text: msg });
      showToast({ message: msg, tone: "error" });
    }
  };

  const handleExportVault = async () => {
    setVaultFeedback(null);
    setBusy(true);
    try {
      const blob = await exportEncryptedVault(passphrase);
      const stamp = getLocalIsoDate();
      await exportFile({
        blob,
        filename: `hisaab-vault-${stamp}.hisaab.json`,
        mimeType: "application/json",
        title: "Hisaab Encrypted Vault Backup",
      });
      setVaultFeedback({ tone: "success", text: "Encrypted backup exported cleanly." });
      showToast({ message: "Encrypted backup exported", tone: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Export failed.";
      setVaultFeedback({ tone: "error", text: msg });
      showToast({ message: msg, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setVaultFeedback(null);
    setBusy(true);
    try {
      const text = await file.text();
      const { importedRecords } = await importEncryptedVault(
        text,
        passphrase,
        restoreMode
      );
      const msg = `Restored ${importedRecords} records (${restoreMode} mode).`;
      setVaultFeedback({ tone: "success", text: msg });
      showToast({ message: msg, tone: "success" });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Restore failed.";
      setVaultFeedback({ tone: "error", text: msg });
      showToast({ message: msg, tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  const themes: ThemeMode[] = ["light", "dark", "system"];

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Settings"
    >
      <div className="space-y-6">
        {/* Quick Launch: Global Search & Net-Worth Pulse */}
        {(onOpenSearch || onOpenPulse) && (
          <div className="grid grid-cols-2 gap-2">
            {onOpenSearch && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSearch();
                }}
                className="min-h-[46px] rounded-2xl bg-canvas border border-border hover:border-accent/50 px-3 flex items-center justify-center gap-2 text-xs font-bold text-ink transition-colors cursor-pointer"
              >
                <Search className="h-4 w-4 text-accent" />
                Global Search
              </button>
            )}
            {onOpenPulse && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPulse();
                }}
                className="min-h-[46px] rounded-2xl bg-accent/10 border border-accent/30 hover:bg-accent/15 px-3 flex items-center justify-center gap-2 text-xs font-bold text-accent transition-colors cursor-pointer"
              >
                <TrendingUp className="h-4 w-4" />
                Net-Worth Pulse
              </button>
            )}
          </div>
        )}

        {/* Quick Account, Cloud Sync & Lock Controls */}
        {(onOpenAuth || (pinEnabled && onLockNow)) && (
          <section className="space-y-2">
            {onOpenAuth && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAuth();
                }}
                className="w-full min-h-[54px] rounded-2xl bg-canvas border border-border px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:border-accent/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={cn(
                      "h-9 w-9 rounded-xl flex items-center justify-center shrink-0",
                      user
                        ? "bg-accent/15 text-accent"
                        : "bg-surface border border-border text-ink-muted"
                    )}
                  >
                    {syncState === "syncing" ? (
                      <RefreshCw className="h-4 w-4 animate-spin" />
                    ) : !user || syncState === "offline" ? (
                      <CloudOff className="h-4 w-4" />
                    ) : (
                      <Cloud className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-ink truncate">
                      {user ? user.name || user.email : "Sign In for Cloud Sync"}
                    </div>
                    <div className="text-[11px] text-ink-muted truncate">
                      {!user
                        ? "Back up & sync across devices"
                        : syncState === "syncing"
                          ? "Syncing with cloud..."
                          : syncState === "offline"
                            ? "Offline · Changes saved on device"
                            : `${user.email} · Synced`}
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-ink-muted shrink-0" />
              </button>
            )}

            {pinEnabled && onLockNow && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLockNow();
                }}
                className="w-full min-h-[46px] rounded-2xl bg-canvas border border-border px-3.5 flex items-center justify-between text-left hover:border-accent/50 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-xs font-bold text-ink">
                  <Lock className="h-4 w-4 text-accent" />
                  Lock Hisaab Now
                </span>
                <ChevronRight className="h-4 w-4 text-ink-muted" />
              </button>
            )}
          </section>
        )}

        {/* Device Hardware Permissions (Web & Android APK) */}
        <section className="rounded-2xl bg-canvas border border-border p-3.5 space-y-2.5">
          <div>
            <h3 className="font-display text-xs font-bold text-ink">
              Device Permissions
            </h3>
            <p className="text-[11px] text-ink-muted">
              Used for QR scanner and voice entry.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => void handleRequestCamera()}
              className={cn(
                "min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer",
                cameraPerm === "granted"
                  ? "bg-income/10 border-income/30 text-income"
                  : "bg-surface border-border text-ink hover:border-accent/50"
              )}
            >
              <span className="flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5" /> Camera
              </span>
              <span className="text-[10px] uppercase font-mono">
                {cameraPerm === "granted"
                  ? "On"
                  : cameraPerm === "denied"
                    ? "Blocked"
                    : "Allow"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => void handleRequestMic()}
              className={cn(
                "min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer",
                micPerm === "granted"
                  ? "bg-income/10 border-income/30 text-income"
                  : "bg-surface border-border text-ink hover:border-accent/50"
              )}
            >
              <span className="flex items-center gap-1.5">
                <Mic className="h-3.5 w-3.5" /> Mic
              </span>
              <span className="text-[10px] uppercase font-mono">
                {micPerm === "granted"
                  ? "On"
                  : micPerm === "denied"
                    ? "Blocked"
                    : "Allow"}
              </span>
            </button>
          </div>
          {permMsg && (
            <p className="text-[11px] text-ink-muted">{permMsg}</p>
          )}
        </section>

        {/* 1. Numbering System */}
        <section className="space-y-2">
          <h3 className="font-display text-sm font-semibold text-ink">
            Numbering System
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                {
                  id: "en-IN",
                  label: "Indian",
                  sample: formatCurrency(12500000, { locale: "en-IN" }),
                },
                {
                  id: "en-US",
                  label: "International",
                  sample: formatCurrency(12500000, { locale: "en-US" }),
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLocale(opt.id)}
                className={cn(
                  "min-h-[54px] rounded-2xl border p-3 text-left transition-colors cursor-pointer",
                  locale === opt.id
                    ? "border-accent bg-accent/10 text-ink"
                    : "border-border bg-canvas text-ink-muted"
                )}
              >
                <div className="text-xs font-semibold">{opt.label}</div>
                <div className="font-mono text-xs tabular-money mt-0.5">
                  {opt.sample}
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* 2. Appearance */}
        <section className="space-y-2">
          <h3 className="font-display text-sm font-semibold text-ink">
            Appearance
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {themes.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => transitionThemeWithBlob(mode, setTheme)}
                className={cn(
                  "min-h-[44px] rounded-xl border text-xs font-semibold capitalize transition-colors cursor-pointer",
                  theme === mode
                    ? "border-accent bg-accent text-accent-fg"
                    : "border-border bg-canvas text-ink-muted"
                )}
              >
                {mode}
              </button>
            ))}
          </div>
        </section>

        {/* 3. PIN Lock */}
        <section className="space-y-2.5 pt-2 border-t border-border">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-ink flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-accent" />
              PIN Lock
            </h3>
            <span className="text-[11px] font-medium text-ink-muted">
              {pinEnabled ? "Active" : "Off"}
            </span>
          </div>

          {pinEnabled && (
            <p className="text-[11px] text-ink-muted">
              Enter your current PIN below to update or disable lock.
            </p>
          )}

          {pinEnabled && (
            <div className="relative">
              <input
                ref={currentPinInputRef}
                type={showCurrentPin ? "text" : "password"}
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => {
                  setCurrentPin(e.target.value.replace(/\D/g, ""));
                  setHighlightCurrentPin(false);
                  setPinFeedback(null);
                }}
                placeholder="Current PIN (required to update or disable)"
                className={cn(
                  "w-full min-h-[44px] rounded-xl bg-canvas border pl-3.5 pr-11 text-sm font-mono text-ink transition-colors",
                  highlightCurrentPin
                    ? "border-expense ring-2 ring-expense/20"
                    : "border-border"
                )}
              />
              <button
                type="button"
                onClick={() => setShowCurrentPin((prev) => !prev)}
                aria-label={showCurrentPin ? "Hide current PIN" : "Show current PIN"}
                className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
              >
                {showCurrentPin ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          )}

          <div className="relative">
            <input
              type={showNewPin ? "text" : "password"}
              inputMode="numeric"
              maxLength={6}
              value={newPin}
              onChange={(e) => {
                setNewPin(e.target.value.replace(/\D/g, ""));
                setPinFeedback(null);
              }}
              placeholder={pinEnabled ? "New PIN (4–6 digits, only if updating)" : "Set 4–6 digit PIN"}
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-3.5 pr-11 text-sm font-mono text-ink"
            />
            <button
              type="button"
              onClick={() => setShowNewPin((prev) => !prev)}
              aria-label={showNewPin ? "Hide PIN" : "Show PIN"}
              className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
            >
              {showNewPin ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          {pinFeedback && (
            <p
              role={pinFeedback.tone === "error" ? "alert" : "status"}
              className={cn(
                "rounded-xl border px-3 py-2 text-xs font-medium",
                pinFeedback.tone === "error"
                  ? "border-expense/30 bg-expense/10 text-expense"
                  : "border-income/30 bg-income/10 text-income"
              )}
            >
              {pinFeedback.text}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void handleSavePin()}
              className="flex-1 min-h-[44px] rounded-xl bg-accent text-accent-fg text-xs font-semibold cursor-pointer"
            >
              {pinEnabled ? "Update PIN" : "Enable PIN Lock"}
            </button>
            {pinEnabled && (
              <button
                type="button"
                onClick={() => void handleRemovePin()}
                className="min-h-[44px] px-3.5 rounded-xl border border-expense/40 text-expense text-xs font-semibold cursor-pointer hover:bg-expense/10 transition-colors"
              >
                Disable
              </button>
            )}
          </div>
        </section>

        {/* 4. Encrypted Backup */}
        <section className="space-y-2.5 pt-2 border-t border-border">
          <h3 className="font-display text-sm font-semibold text-ink flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-accent" />
            Encrypted Backup
          </h3>

          <div className="relative">
            <input
              type={showPassphrase ? "text" : "password"}
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Vault passphrase (min 6 chars)"
              className="w-full min-h-[44px] rounded-xl bg-canvas border border-border pl-3.5 pr-11 text-sm text-ink"
            />
            <button
              type="button"
              onClick={() => setShowPassphrase((prev) => !prev)}
              aria-label={showPassphrase ? "Hide passphrase" : "Show passphrase"}
              className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
            >
              {showPassphrase ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-ink-muted">
            <span>Restore mode:</span>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="restore-mode"
                checked={restoreMode === "merge"}
                onChange={() => setRestoreMode("merge")}
              />
              Merge
            </label>
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="radio"
                name="restore-mode"
                checked={restoreMode === "replace"}
                onChange={() => setRestoreMode("replace")}
              />
              Full Replace
            </label>
          </div>

          {restoreMode === "replace" && (
            <p className="rounded-xl border border-pending/30 bg-pending/10 px-3 py-2 text-[11px] font-medium text-pending">
              Full Replace permanently overwrites all current local data on this device with the backup file.
            </p>
          )}

          {passphrase.trim().length < 6 && (
            <p className="text-[11px] text-ink-muted">
              Enter a passphrase of at least 6 characters to enable Export and Restore.
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={busy || passphrase.trim().length < 6}
              onClick={() => void handleExportVault()}
              className="min-h-[44px] rounded-xl bg-surface border border-border hover:border-accent text-xs font-semibold text-ink flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Export Vault
            </button>

            <button
              type="button"
              disabled={busy || passphrase.trim().length < 6}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] rounded-xl bg-surface border border-border hover:border-accent text-xs font-semibold text-ink flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Import className="h-4 w-4" />
              Restore Vault
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />

          {vaultFeedback && (
            <p
              role={vaultFeedback.tone === "error" ? "alert" : "status"}
              className={cn(
                "rounded-xl border px-3 py-2 text-xs font-medium",
                vaultFeedback.tone === "error"
                  ? "border-expense/30 bg-expense/10 text-expense"
                  : "border-income/30 bg-income/10 text-income"
              )}
            >
              {vaultFeedback.text}
            </p>
          )}
        </section>
      </div>
    </BottomSheet>
  );
}