"use client";

import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { getLocalDb } from "@/lib/dexie";
import type { ModuleId, NumberingLocale, Paise } from "@/types/hisaab";

export type ThemeMode = "light" | "dark" | "system";
export const THEME_MIRROR_KEY = "hisaab-theme";

export interface BridgeIntent {
  id: string;
  target: "wallet" | "debt" | "chanda" | "trip" | "goal";
  amountPaise: Paise;
  note: string;
  source: "calculator" | "trip";
}

function mirrorThemeSync(theme: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(THEME_MIRROR_KEY, theme);
  } catch {
    // Ignore restricted storage environments
  }
}

const dexieStateStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    if (typeof window === "undefined") return null;
    try {
      const record = await getLocalDb().appMeta.get(name);
      return record?.value ?? null;
    } catch {
      return null;
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    if (typeof window === "undefined") return;
    try {
      await getLocalDb().appMeta.put({
        key: name,
        value,
        updatedAt: Date.now(),
      });
    } catch {
      // Ignore transient storage errors
    }
  },
  removeItem: async (name: string): Promise<void> => {
    if (typeof window === "undefined") return;
    try {
      await getLocalDb().appMeta.delete(name);
    } catch {
      // Ignore transient storage errors
    }
  },
};

interface WorkspaceState {
  activeTab: ModuleId;
  privacyBlur: boolean;
  locale: NumberingLocale;
  theme: ThemeMode;
  activeWalletId: string | null;
  activeBookId: string | null;
  activeTripId: string | null;
  openSheetCount: number;
  bridgeIntent: BridgeIntent | null;

  setActiveTab: (tab: ModuleId) => void;
  togglePrivacyBlur: () => void;
  setLocale: (locale: NumberingLocale) => void;
  setTheme: (theme: ThemeMode) => void;
  setActiveWalletId: (id: string | null) => void;
  setActiveBookId: (id: string | null) => void;
  setActiveTripId: (id: string | null) => void;
  acquireScrollLock: () => void;
  releaseScrollLock: () => void;
  dispatchBridge: (intent: Omit<BridgeIntent, "id">) => void;
  clearBridgeIntent: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeTab: "wallet",
      privacyBlur: false,
      locale: "en-IN",
      theme: "system",
      activeWalletId: null,
      activeBookId: null,
      activeTripId: null,
      openSheetCount: 0,
      bridgeIntent: null,

      setActiveTab: (activeTab) => set({ activeTab }),
      togglePrivacyBlur: () =>
        set((state) => ({ privacyBlur: !state.privacyBlur })),
      setLocale: (locale) => set({ locale }),
      setTheme: (theme) => {
        mirrorThemeSync(theme);
        set({ theme });
      },
      setActiveWalletId: (activeWalletId) => set({ activeWalletId }),
      setActiveBookId: (activeBookId) => set({ activeBookId }),
      setActiveTripId: (activeTripId) => set({ activeTripId }),
      acquireScrollLock: () =>
        set((state) => ({ openSheetCount: state.openSheetCount + 1 })),
      releaseScrollLock: () =>
        set((state) => ({
          openSheetCount: Math.max(0, state.openSheetCount - 1),
        })),
      dispatchBridge: (intent) =>
        set({
          activeTab: intent.target === "goal" ? "wallet" : intent.target,
          bridgeIntent: { ...intent, id: crypto.randomUUID() },
        }),
      clearBridgeIntent: () => set({ bridgeIntent: null }),
    }),
    {
      name: "hisaab-workspace-v1",
      storage: createJSONStorage(() => dexieStateStorage),
      onRehydrateStorage: () => (state) => {
        if (state?.theme) {
          mirrorThemeSync(state.theme);
        }
      },
      partialize: (state) => ({
        activeTab: state.activeTab,
        privacyBlur: state.privacyBlur,
        locale: state.locale,
        theme: state.theme,
        activeWalletId: state.activeWalletId,
        activeBookId: state.activeBookId,
        activeTripId: state.activeTripId,
      }),
    }
  )
);