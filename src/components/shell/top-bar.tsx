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
  Search,
  Settings2,
  Sun,
} from "lucide-react";
import { NAV_ITEMS } from "@/components/shell/liquid-pill-nav";
import type { AuthUser } from "@/components/shell/auth-sheet";
import { HisaabLogo } from "@/components/ui/hisaab-logo";
import type { SyncState } from "@/lib/sync-engine";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { transitionThemeWithBlob } from "@/lib/theme-transition";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/stores/workspace-store";

interface TopBarProps {
  pinEnabled: boolean;
  onLockNow: () => void;
  onOpenSettings: () => void;
  onOpenQrTransfer: () => void;
  onOpenSearch?: () => void;
  user: AuthUser | null;
  syncState: SyncState;
  onOpenAuth: () => void;
}

function getUserInitials(user: AuthUser): string {
  const source = (user.name || user.email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function TopBar({
  pinEnabled,
  onLockNow,
  onOpenSettings,
  onOpenQrTransfer,
  onOpenSearch,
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
    transitionThemeWithBlob(isCurrentlyDark ? "light" : "dark", setTheme);
  };

  const handleTogglePrivacy = () => {
    void triggerHaptic("light");
    togglePrivacyBlur();
  };

  const handleOpenQr = () => {
    void triggerHaptic("light");
    onOpenQrTransfer();
  };

  const handleOpenAuthClick = () => {
    void triggerHaptic("light");
    onOpenAuth();
  };

  const handleOpenSettingsClick = () => {
    void triggerHaptic("light");
    onOpenSettings();
  };

  const syncStatusLabel = !user
    ? "Local-only · Tap to sign in for cloud sync"
    : syncState === "syncing"
      ? "Syncing with cloud..."
      : syncState === "offline"
        ? "Offline · Changes saved locally"
        : syncState === "error"
          ? "Sync paused · Tap to retry"
          : "Cloud Synced";

  return (
    <header className="sticky top-0 z-20 bg-canvas/90 backdrop-blur-md border-b border-border/80 safe-top">
      <div className="max-w-6xl mx-auto px-3.5 md:px-6 h-14 flex items-center justify-between gap-2">
        {/* LEFT: Mobile = Brand Icon + Wordmark + Minimal Line Cloud | Desktop = Active Workspace */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="md:hidden flex items-center gap-1.5 min-w-0">
            <HisaabLogo size={26} showWordmark className="gap-2" />
            <button
              type="button"
              onClick={handleOpenAuthClick}
              aria-label={syncStatusLabel}
              title={syncStatusLabel}
              className="relative min-h-[36px] min-w-[30px] flex items-center justify-center rounded-lg text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              {syncState === "syncing" ? (
                <RefreshCw
                  className="h-4 w-4 text-accent animate-spin"
                  strokeWidth={1.75}
                />
              ) : !user ? (
                <CloudOff
                  className="h-4 w-4 text-ink-muted/70"
                  strokeWidth={1.75}
                />
              ) : syncState === "offline" || syncState === "error" ? (
                <CloudOff
                  className="h-4 w-4 text-pending"
                  strokeWidth={1.75}
                />
              ) : (
                <>
                  <Cloud className="h-4 w-4 text-accent" strokeWidth={1.75} />
                  <span
                    aria-hidden="true"
                    className="absolute top-2 right-1 h-1.5 w-1.5 rounded-full bg-income ring-2 ring-canvas"
                  />
                </>
              )}
            </button>
          </div>

          <div className="hidden md:flex items-center gap-3 min-w-0">
            <span className="font-display text-sm font-medium text-ink-muted truncate">
              {NAV_ITEMS.find((i) => i.id === activeTab)?.label} Workspace
            </span>
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="Global Search (Ctrl+K)"
                title="Global Search (Ctrl+K)"
                className="min-h-[36px] px-3 rounded-xl border border-border bg-surface/90 hover:border-accent/50 text-xs text-ink-muted hover:text-ink flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Search className="h-3.5 w-3.5 text-accent" />
                <span>Search anything...</span>
                <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-border font-mono text-[10px]">
                  Ctrl K
                </kbd>
              </button>
            )}
          </div>
        </div>

        {/* RIGHT (MOBILE): Clean 3-Action Grouped Pill (QR, Privacy Eye, Settings / Avatar) */}
        <div className="flex md:hidden items-center rounded-2xl border border-border/80 bg-surface/90 p-0.5 gap-0.5 shadow-2xs">
          <button
            type="button"
            onClick={handleOpenQr}
            aria-label="Open QR Sync"
            title="QR Sync"
            className="h-10 w-10 flex items-center justify-center rounded-xl text-ink hover:bg-canvas transition-colors cursor-pointer"
          >
            <QrCode className="h-[18px] w-[18px] text-accent" />
          </button>

          <button
            type="button"
            onClick={handleTogglePrivacy}
            aria-pressed={privacyBlur}
            aria-label={
              privacyBlur ? "Show rupee amounts" : "Blur rupee amounts"
            }
            title={privacyBlur ? "Privacy Blur: ON" : "Privacy Blur: OFF"}
            className={cn(
              "h-10 w-10 flex items-center justify-center rounded-xl transition-colors cursor-pointer",
              privacyBlur
                ? "bg-accent text-accent-fg shadow-xs"
                : "text-ink hover:bg-canvas"
            )}
          >
            {privacyBlur ? (
              <EyeOff className="h-[18px] w-[18px]" />
            ) : (
              <Eye className="h-[18px] w-[18px]" />
            )}
          </button>

          <button
            type="button"
            onClick={handleOpenSettingsClick}
            aria-label="Open settings"
            title="Settings"
            className="h-10 w-10 flex items-center justify-center rounded-xl text-ink hover:bg-canvas transition-colors cursor-pointer"
          >
            {user ? (
              <span className="h-7 w-7 rounded-full bg-accent/15 border border-accent/40 text-accent font-display text-[11px] font-bold flex items-center justify-center">
                {getUserInitials(user)}
              </span>
            ) : (
              <Settings2 className="h-[18px] w-[18px]" />
            )}
          </button>
        </div>

        {/* RIGHT (DESKTOP): Full Spacious 6-Action Bar */}
        <div className="hidden md:flex items-center gap-1.5">
          {/* QR Sync */}
          <button
            type="button"
            onClick={handleOpenQr}
            aria-label="Open QR Sync"
            title="QR Sync"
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
            title={user ? `Signed in as ${user.email}` : "Cloud Sync"}
            className={cn(
              "min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
              user
                ? syncState === "error"
                  ? "border-expense/40 bg-expense/10 text-expense"
                  : syncState === "offline"
                    ? "border-pending/40 bg-pending/10 text-pending"
                    : "border-accent/40 bg-accent/10 text-accent"
                : "border-border bg-surface text-ink-muted hover:text-ink hover:border-accent/50"
            )}
          >
            {syncState === "syncing" ? (
              <RefreshCw className="h-4 w-4 animate-spin" />
            ) : syncState === "offline" || syncState === "error" ? (
              <CloudOff className="h-4 w-4" />
            ) : (
              <Cloud className="h-4 w-4" />
            )}
            <span>
              {user
                ? syncState === "syncing"
                  ? "Syncing"
                  : syncState === "offline"
                    ? "Offline"
                    : syncState === "error"
                      ? "Sync Error"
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

          {/* Theme Toggle */}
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

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings"
            title="Settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 transition-colors cursor-pointer"
          >
            <Settings2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
