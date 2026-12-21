"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
} from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";
import { useWorkspaceStore } from "@/stores/workspace-store";

gsap.registerPlugin(ScrollTrigger, Flip);

interface SmoothScrollContextValue {
  scrollToTop: (immediate?: boolean) => void;
  scrollToY: (y: number, immediate?: boolean) => void;
  getScrollY: () => number;
  refreshScrollTrigger: () => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  scrollToTop: () => {},
  scrollToY: () => {},
  getScrollY: () => 0,
  refreshScrollTrigger: () => {},
});

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

export function SmoothScrollProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const lenisRef = useRef<Lenis | null>(null);
  const openSheetCount = useWorkspaceStore((s) => s.openSheetCount);

  useEffect(() => {
    // Rule 3: Prevent mobile address-bar resize jumps
    ScrollTrigger.config({ ignoreMobileResize: true });

    // Rule 5: Respect prefers-reduced-motion
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (prefersReducedMotion) return;

    // Rule 1 & 3: Single RAF ticker via GSAP + syncTouch: false for native mobile & @dnd-kit safety
    // allowNestedScroll: true + prevent guard ensures Lenis never hijacks modals, dialogs, textareas, or inner scroll lists
    const lenis = new Lenis({
      autoRaf: false,
      syncTouch: false,
      lerp: 0.12,
      smoothWheel: true,
      allowNestedScroll: true,
      prevent: (node) =>
        node.getAttribute?.("role") === "dialog" ||
        node.getAttribute?.("aria-modal") === "true" ||
        node.tagName === "TEXTAREA" ||
        node.tagName === "SELECT",
    });

    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const tickerCallback = (time: number) => {
      lenis.raf(time * 1000);
    };

    gsap.ticker.add(tickerCallback);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(tickerCallback);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  // Rule 2: Pause Lenis (and lock root overflow when Lenis is inactive) whenever any Sheet/Modal is open
  useEffect(() => {
    const lenis = lenisRef.current;
    if (lenis) {
      if (openSheetCount > 0) {
        lenis.stop();
      } else {
        lenis.start();
      }
    } else {
      document.documentElement.style.overflow =
        openSheetCount > 0 ? "hidden" : "";
    }
    return () => {
      if (!lenisRef.current) {
        document.documentElement.style.overflow = "";
      }
    };
  }, [openSheetCount]);

  const scrollToTop = useCallback((immediate = false) => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(0, { immediate });
    } else {
      window.scrollTo({ top: 0, behavior: immediate ? "auto" : "smooth" });
    }
  }, []);

  const scrollToY = useCallback((y: number, immediate = true) => {
    if (lenisRef.current) {
      lenisRef.current.scrollTo(y, { immediate });
    } else {
      window.scrollTo({ top: y, behavior: immediate ? "auto" : "smooth" });
    }
  }, []);

  const getScrollY = useCallback(() => {
    return lenisRef.current ? lenisRef.current.scroll : window.scrollY;
  }, []);

  // Rule 4: Keep-Alive Tab Sync
  const refreshScrollTrigger = useCallback(() => {
    requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });
  }, []);

  return (
    <SmoothScrollContext.Provider
      value={{ scrollToTop, scrollToY, getScrollY, refreshScrollTrigger }}
    >
      {children}
    </SmoothScrollContext.Provider>
  );
}