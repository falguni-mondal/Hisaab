"use client";

import { useEffect, useState } from "react";
import { applyThemeDomSync } from "@/lib/theme-transition";
import { useWorkspaceStore } from "@/stores/workspace-store";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useWorkspaceStore((s) => s.theme);
  const [hydrated, setHydrated] = useState(() =>
    useWorkspaceStore.persist.hasHydrated()
  );

  useEffect(() => {
    if (useWorkspaceStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    const unsub = useWorkspaceStore.persist.onFinishHydration(() => {
      setHydrated(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    // Wait for Dexie hydration so default "system" never overwrites the 0ms head script
    if (!hydrated) return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      applyThemeDomSync(theme);
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [theme, hydrated]);

  return <>{children}</>;
}