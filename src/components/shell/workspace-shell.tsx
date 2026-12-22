"use client";

import { useEffect, useRef, useState } from "react";
import { useWorkspaceStore } from "@/stores/workspace-store";
import { useSmoothScroll } from "@/components/providers/smooth-scroll-provider";
import { LiquidPillNav, NAV_ITEMS } from "@/components/shell/liquid-pill-nav";
import { TopBar } from "@/components/shell/top-bar";
import { SettingsSheet } from "@/components/shell/settings-sheet";
import { QrTransferSheet } from "@/components/shell/qr-transfer-sheet";
import { BridgeReceiverSheet } from "@/components/shell/bridge-receiver-sheet";
import { AuthSheet, type AuthUser } from "@/components/shell/auth-sheet";
import { CommandPalette } from "@/components/shell/command-palette";
import { NetWorthPulseSheet } from "@/components/shell/net-worth-pulse";
import {
  PinLockOverlay,
  usePinLockState,
} from "@/components/shell/pin-lock-overlay";
import {
  apiFetch,
  ApiError,
  clearNativeToken,
  persistCachedAuthUser,
  readCachedAuthUser,
} from "@/lib/api-fetch";
import {
  subscribeSyncStatus,
  syncNow,
  type SyncState,
} from "@/lib/sync-engine";
import { cn } from "@/lib/utils";
import type { ModuleId } from "@/types/hisaab";
import { CalculatorModule } from "@/modules/calculator/calculator-module";
import { WalletModule } from "@/modules/wallet/wallet-module";
import { DebtModule } from "@/modules/debt/debt-module";
import { InvoiceModule } from "@/modules/invoice/invoice-module";
import { ChandaModule } from "@/modules/chanda/chanda-module";
import { TripModule } from "@/modules/trip/trip-module";

export function WorkspaceShell() {
  const activeTab = useWorkspaceStore((s) => s.activeTab);
  const setActiveTab = useWorkspaceStore((s) => s.setActiveTab);

  const { getScrollY, scrollToY, refreshScrollTrigger } = useSmoothScroll();
  const scrollPositionsRef = useRef<Partial<Record<ModuleId, number>>>({});

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pulseOpen, setPulseOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const lastForegroundSyncRef = useRef<number>(0);

  const { pinEnabled, locked, unlock, lockNow, refreshPinState } =
    usePinLockState();

  // Global keyboard shortcut: Ctrl+K / Cmd+K (or '/' outside inputs) opens Command Palette
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (locked) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement ||
          (e.target instanceof HTMLElement && e.target.isContentEditable)
        )
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [locked]);

  // Hydrate cached user immediately (offline-safe APK reopen) & verify session with server
  useEffect(() => {
    const unsub = subscribeSyncStatus((snap) => setSyncState(snap.state));
    let cancelled = false;

    const cached = readCachedAuthUser();
    if (cached) {
      setUser(cached);
    }

    (async () => {
      try {
        const res = await apiFetch<{ user?: AuthUser | null }>(
          "/api/auth/get-session"
        );
        if (cancelled) return;
        if (res?.user) {
          persistCachedAuthUser(res.user);
          setUser(res.user);
          void syncNow({ userId: res.user.id });
        } else {
          await clearNativeToken();
          setUser(null);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          await clearNativeToken();
          setUser(null);
        }
        // Network/offline error: preserve cached signed-in user in local-first mode
      }
    })();

    const handleNativeAuthCallback = (event: Event) => {
      const detail = (
        event as CustomEvent<{ token?: string | null; error?: string | null }>
      ).detail;
      if (!detail?.token) return;
      void (async () => {
        try {
          const res = await apiFetch<{ user?: AuthUser | null }>(
            "/api/auth/get-session"
          );
          if (cancelled || !res?.user) return;
          persistCachedAuthUser(res.user);
          setUser(res.user);
          setAuthOpen(false);
          void syncNow({ userId: res.user.id });
        } catch {
          // Leave sheet open so user can retry
        }
      })();
    };

    window.addEventListener(
      "hisaab:native-auth-callback",
      handleNativeAuthCallback
    );

    return () => {
      cancelled = true;
      window.removeEventListener(
        "hisaab:native-auth-callback",
        handleNativeAuthCallback
      );
      unsub();
    };
  }, []);

  // Foreground & reconnect delta sync (throttled to >= 30s; zero background polling)
  useEffect(() => {
    if (!user) return;

    const triggerForegroundSync = () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastForegroundSyncRef.current < 30_000) return;
      lastForegroundSyncRef.current = now;
      void syncNow({ userId: user.id });
    };

    const handleOnline = () => void syncNow({ userId: user.id });

    document.addEventListener("visibilitychange", triggerForegroundSync);
    window.addEventListener("online", handleOnline);
    return () => {
      document.removeEventListener("visibilitychange", triggerForegroundSync);
      window.removeEventListener("online", handleOnline);
    };
  }, [user]);

  const handleSelectTab = (nextTab: ModuleId) => {
    if (nextTab === activeTab) return;

    scrollPositionsRef.current[activeTab] = getScrollY();
    setActiveTab(nextTab);

    requestAnimationFrame(() => {
      const savedY = scrollPositionsRef.current[nextTab] ?? 0;
      scrollToY(savedY, true);
      refreshScrollTrigger();
    });
  };

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <LiquidPillNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onOpenPulse={() => setPulseOpen(true)}
      />

      <div className="md:pl-60 min-h-dvh flex flex-col">
        <TopBar
          pinEnabled={pinEnabled}
          onLockNow={lockNow}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenQrTransfer={() => setQrOpen(true)}
          onOpenSearch={() => setSearchOpen(true)}
          user={user}
          syncState={syncState}
          onOpenAuth={() => setAuthOpen(true)}
        />

        {/* Keep-Alive Mounted Modules (All 6 Live) */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 md:px-6 pt-5 pb-28 md:pb-10">
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <div
                key={item.id}
                role="tabpanel"
                aria-hidden={!isActive}
                className={cn(isActive ? "block" : "hidden")}
              >
                {item.id === "wallet" ? (
                  <WalletModule />
                ) : item.id === "invoice" ? (
                  <InvoiceModule />
                ) : item.id === "debt" ? (
                  <DebtModule />
                ) : item.id === "calculator" ? (
                  <CalculatorModule />
                ) : item.id === "chanda" ? (
                  <ChandaModule />
                ) : (
                  <TripModule />
                )}
              </div>
            );
          })}
        </main>
      </div>

      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        pinEnabled={pinEnabled}
        onPinChanged={refreshPinState}
        onLockNow={lockNow}
        user={user}
        syncState={syncState}
        onOpenAuth={() => setAuthOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenPulse={() => setPulseOpen(true)}
      />

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectTab={handleSelectTab}
        onOpenPulse={() => setPulseOpen(true)}
        onOpenQr={() => setQrOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <NetWorthPulseSheet
        open={pulseOpen}
        onClose={() => setPulseOpen(false)}
        onNavigateTab={handleSelectTab}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <QrTransferSheet open={qrOpen} onClose={() => setQrOpen(false)} />

      <AuthSheet
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        user={user}
        onAuthChanged={setUser}
      />

      <BridgeReceiverSheet />

      <PinLockOverlay locked={locked} onUnlock={unlock} />
    </div>
  );
}