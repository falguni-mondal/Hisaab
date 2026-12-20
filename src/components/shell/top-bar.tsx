"use client";

import { Eye, EyeOff, Lock, Moon, Settings2, Sun } from "lucide-react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { NAV_ITEMS } from "@/components/shell/liquid-pill-nav";
import { cn } from "@/lib/utils";

interface TopBarProps {
  pinEnabled: boolean;
  onLockNow: () => void;
  onOpenSettings: () => void;
}

export function TopBar({
  pinEnabled,
  onLockNow,
  onOpenSettings,
}: TopBarProps) {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const privacyBlur = useWorkspaceStore((s) => s.privacyBlur);
  const togglePrivacyBlur = useWorkspaceStore((s) => s.togglePrivacyBlur);
  const setTheme = useWorkspaceStore((s) => s.setTheme);

  const toggleTheme = () => {
    const isCurrentlyDark = document.documentElement.classList.contains("dark");
    setTheme(isCurrentlyDark ? "light" : "dark");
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
          {/* 1-Tap Privacy Blur Toggle */}
          <button
            type="button"
            onClick={togglePrivacyBlur}
            aria-pressed={privacyBlur}
            aria-label={privacyBlur ? "Show rupee amounts" : "Blur rupee amounts"}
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
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-border bg-surface text-ink hover:border-accent/50 transition-colors cursor-pointer"
          >
            <Sun className="h-4 w-4 hidden dark:block" />
            <Moon className="h-4 w-4 block dark:hidden" />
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