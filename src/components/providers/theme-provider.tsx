"use client";

import { useEffect, useState } from "react";
import { THEME_MIRROR_KEY, useWorkspaceStore } from "@/stores/workspace-store";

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

    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const isDark = theme === "dark" || (theme === "system" && media.matches);
      root.classList.toggle("dark", isDark);
      root.style.colorScheme = isDark ? "dark" : "light";

      try {
        localStorage.setItem(THEME_MIRROR_KEY, theme);
      } catch {
        // Ignore storage errors
      }

      const meta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]:not([media])'
      );
      if (meta) {
        meta.content = isDark ? "#0E1116" : "#F8F7F4";
      }
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [theme, hydrated]);

  return <>{children}</>;
}