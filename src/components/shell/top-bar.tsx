"use client";

import {
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Lock,
  Moon,
  QrCode,
  RefreshCw,
  Settings2,
  Sun,
} from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { NAV_ITEMS } from "@/components/shell/liquid-pill-nav";
import type { AuthUser } from "@/components/shell/auth-sheet";
import type { SyncState } from "@/lib/sync-engine";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { cn } from "@/lib/utils";

interface TopBarProps {
  pinEnabled: boolean;
  onLockNow: () => void;
  onOpenSettings: () => void;
  onOpenQrTransfer: () => void;
  user: AuthUser | null;
  syncState: SyncState;
  onOpenAuth: () => void;
}

export function TopBar({
  pinEnabled,
  onLockNow,
  onOpenSettings,
  onOpenQrTransfer,
  user,
  syncState,
  onOpenAuth,
}: TopBarProps) {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const privacyBlur = useWorkspaceStore((s) => s.privacyBlur);
  const togglePrivacyBlur = useWorkspaceStore((s) => s.togglePrivacyBlur);
  const setTheme = useWorkspaceStore((s) => s.setTheme);

  const toggleTheme = () => {
    void triggerHaptic("light");
    const isCurrentlyDark = document.documentElement.classList.contains("dark");
    setTheme(isCurrentlyDark ? "light" : "dark");
  };

  const handleTogglePrivacy = () => {
    void triggerHaptic("light");
    togglePrivacyBlur();
  };

  const handleOpenQr = () => {
    void triggerHaptic("light");
    onOpenQrTransfer();
  };

  return (
    <header className="sticky top-0 z-20 bg-canvas/90 backdrop-blur-md border-b border-border/80 safe-top">
      <div className="max-w-6xl mx-auto px-4 md:px-6 h-14 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="md:hidden font-display text-xl font-bold tracking-tight text-ink">
            Hisaab
          </span>
          <span className="hidden md:inline font-display text-sm font-medium text-ink-muted truncate">
            {NAV_ITEMS.find((i) => i.id === activeTab)?.label} Workspace
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Smart Offline QR Delta Sync */}
          <button
            type="button"
            onClick={handleOpenQr}
            aria-label="Open Smart Offline QR Sync"
            title="Smart Offline QR Sync"
            className="min-h-[44px] min-w-[44px] sm:px-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-border bg-surface text-ink hover:border-accent/50 text-xs font-semibold transition-colors cursor-pointer"
          >
            <QrCode className="h-4 w-4 text-accent" />
            <span className="hidden lg:inline">QR Sync</span>
          </button>

          {/* Cloud Sync / Account Trigger */}
          <button
            type="button"
            onClick={onOpenAuth}
            aria-label={user ? "Cloud sync status" : "Sign in for cloud sync"}
            title={user ? `Signed in as ${user.email}` : "Optional Cloud Sync"}
            className={cn(
              "min-h-[44px] px-2.5 sm:px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
              user
                ? "border-accent/40 bg-accent/10 text-accent"
                : "border-border bg-surface text-ink-muted hover:text-ink hover:border-accent/50"
            )}
          >
            {syncState === "syncing" ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : syncState === "offline" ? (
              <CloudOff className="h-4 w-4 text-pending" />
            ) : (
              <Cloud className="h-4 w-4" />
            )}
            <span className="hidden sm:inline">
              {user
                ? syncState === "syncing"
                  ? "Syncing"
                  : "Synced"
                : "Cloud Sync"}
            </span>
          </button>

          {/* 1-Tap Privacy Blur Toggle */}
          <button
            type="button"
            onClick={handleTogglePrivacy}
            aria-pressed={privacyBlur}
            aria-label={
              privacyBlur ? "Show rupee amounts" : "Blur rupee amounts"
            }
            title={privacyBlur ? "Privacy Blur: ON" : "Privacy Blur: OFF"}
            className={cn(
              "min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border transition-colors cursor-pointer",
              privacyBlur
                ? "border-accent bg-accent text-accent-fg"
                : "border-border bg-surface text-ink hover:border-accent/50"
            )}
          >
            {privacyBlur ? (
              <EyeOff className="h-4 w-4" />
            ) : (
              <Eye className="h-4 w-4" />
            )}
          </button>

          {/* Quick Lock (shown when PIN is active) */}
          {pinEnabled && (
            <button
              type="button"
              onClick={onLockNow}
              aria-label="Lock Hisaab"
              title="Lock Hisaab"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 transition-colors cursor-pointer"
            >
              <Lock className="h-4 w-4" />
            </button>
          )}

          {/* Theme Toggle (animated Sun ↔ Moon via Tailwind v4 @custom-variant dark) */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            title="Switch Light / Dark theme"
            className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 transition-colors cursor-pointer overflow-hidden"
          >
            <Sun className="h-4 w-4 transition-all duration-300 rotate-90 scale-0 opacity-0 dark:rotate-0 dark:scale-100 dark:opacity-100" />
            <Moon className="absolute h-4 w-4 transition-all duration-300 rotate-0 scale-100 opacity-100 dark:-rotate-90 dark:scale-0 dark:opacity-0" />
          </button>

          {/* Preferences & Vault */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open preferences and vault"
            title="Preferences & Vault"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 transition-colors cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}