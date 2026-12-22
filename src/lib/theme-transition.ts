"use client";

import { flushSync } from "react-dom";
import { THEME_MIRROR_KEY, type ThemeMode } from "@/stores/workspace-store";

interface ViewTransitionHandle {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition?: () => void;
}

type StartViewTransitionFn = (
  updateCallback: () => void | Promise<void>
) => ViewTransitionHandle;

let activeTransition: ViewTransitionHandle | null = null;
let activeFallbackEl: HTMLDivElement | null = null;

/** Resolves whether a ThemeMode evaluates to dark mode right now. */
export function resolveIsDark(theme: ThemeMode): boolean {
  if (typeof window === "undefined") return false;
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/**
 * Synchronously applies the theme class, color-scheme, localStorage mirror,
 * and mobile status-bar theme-color meta tag. Returns the applied dark state.
 */
export function applyThemeDomSync(theme: ThemeMode): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const isDark = resolveIsDark(theme);

  root.classList.toggle("dark", isDark);
  root.style.colorScheme = isDark ? "dark" : "light";

  try {
    localStorage.setItem(THEME_MIRROR_KEY, theme);
  } catch {
    // Ignore restricted storage environments
  }

  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]:not([media])'
  );
  if (meta) {
    meta.content = isDark ? "#0E1116" : "#F8F7F4";
  }

  return isDark;
}

/**
 * Builds a 32-vertex smooth organic liquid blob polygon in exact viewport pixels
 * centered at (cx, cy). Using px coordinates guarantees zero aspect-ratio
 * distortion on portrait phones, tablets, foldables, and ultrawide monitors,
 * while a constant vertex count lets the GPU compositor interpolate natively.
 */
function buildBlobPolygon(
  cx: number,
  cy: number,
  radius: number,
  phaseA: number,
  phaseB: number,
  ampA: number,
  ampB: number
): string {
  const VERTICES = 32;
  const step = (Math.PI * 2) / VERTICES;
  const points: string[] = new Array(VERTICES);

  for (let i = 0; i < VERTICES; i++) {
    const theta = i * step;
    const harmonic =
      1 +
      ampA * Math.sin(3 * theta + phaseA) +
      ampB * Math.cos(5 * theta + phaseB);
    const r = radius * harmonic;
    const x = cx + r * Math.cos(theta);
    const y = cy + r * Math.sin(theta);
    points[i] = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
  }

  return `polygon(${points.join(",")})`;
}

/**
 * Generates 6 GPU-interpolated keyframes expanding from the exact viewport center
 * with sculptural liquid lobe morphing and gentle rotation, guaranteed to clear all 4 corners.
 */
function buildCenterBlobKeyframes(vw: number, vh: number): Keyframe[] {
  const cx = vw / 2;
  const cy = vh / 2;
  const cornerDist = Math.hypot(cx, cy);
  // Deepest concave valley at peak amplitude is (1 - 0.18 - 0.08) = 0.74.
  // Scaling by 1 / 0.74 * 1.12 guarantees complete coverage of all 4 corners.
  const maxRadius = (cornerDist / 0.74) * 1.12;

  return [
    {
      offset: 0,
      clipPath: buildBlobPolygon(cx, cy, 0.5, 0.0, 0.4, 0.16, 0.07),
    },
    {
      offset: 0.18,
      clipPath: buildBlobPolygon(cx, cy, maxRadius * 0.16, 0.4, -0.25, 0.18, 0.08),
    },
    {
      offset: 0.42,
      clipPath: buildBlobPolygon(cx, cy, maxRadius * 0.42, 0.9, -0.85, 0.18, 0.08),
    },
    {
      offset: 0.68,
      clipPath: buildBlobPolygon(cx, cy, maxRadius * 0.7, 1.4, -1.45, 0.14, 0.06),
    },
    {
      offset: 0.88,
      clipPath: buildBlobPolygon(cx, cy, maxRadius * 0.92, 1.8, -1.9, 0.08, 0.03),
    },
    {
      offset: 1,
      clipPath: buildBlobPolygon(cx, cy, maxRadius * 1.06, 2.1, -2.2, 0.03, 0.01),
    },
  ];
}

/**
 * Transitions the app theme using a GPU-composited organic blob mask expanding
 * from the center of the viewport. Handles rapid double-taps, no-op switches,
 * prefers-reduced-motion, and older browsers without View Transitions.
 */
export function transitionThemeWithBlob(
  nextTheme: ThemeMode,
  commitStore: (theme: ThemeMode) => void
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    commitStore(nextTheme);
    return;
  }

  const root = document.documentElement;
  const prevDark = root.classList.contains("dark");
  const nextDark = resolveIsDark(nextTheme);

  // Skip animation if reduced motion is enabled or resolved appearance didn't change
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  if (reducedMotion || prevDark === nextDark) {
    applyThemeDomSync(nextTheme);
    commitStore(nextTheme);
    return;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const keyframes = buildCenterBlobKeyframes(vw, vh);

  const startViewTransition = (
    document as Document & { startViewTransition?: StartViewTransitionFn }
  ).startViewTransition;

  // Path 1: Native View Transitions API (GPU-composited real DOM-to-DOM reveal)
  if (typeof startViewTransition === "function") {
    if (activeTransition?.skipTransition) {
      try {
        activeTransition.skipTransition();
      } catch {
        // Ignore already-finished transition
      }
    }

    root.dataset.themeTransition = "blob";

    const transition = startViewTransition.call(document, () => {
      applyThemeDomSync(nextTheme);
      flushSync(() => {
        commitStore(nextTheme);
      });
    });

    activeTransition = transition;

    transition.ready
      .then(() => {
        if (activeTransition !== transition) return;
        root.animate(keyframes, {
          duration: 980,
          easing: "cubic-bezier(0.38, 0.04, 0.24, 1)",
          pseudoElement: "::view-transition-new(root)",
          fill: "both",
        });
      })
      .catch(() => {
        // Gracefully ignore AbortError when user toggles rapidly
      });

    transition.finished
      .finally(() => {
        if (activeTransition === transition) {
          activeTransition = null;
          delete root.dataset.themeTransition;
        }
      })
      .catch(() => {
        // No-op
      });

    return;
  }

  // Path 2: Lightweight GPU-composited fallback for engines without View Transitions
  if (activeFallbackEl) {
    activeFallbackEl.remove();
    activeFallbackEl = null;
  }

  const overlay = document.createElement("div");
  overlay.setAttribute("aria-hidden", "true");
  overlay.style.cssText = [
    "position:fixed",
    "inset:0",
    "z-index:9999",
    "pointer-events:none",
    `background:${nextDark ? "#0E1116" : "#F8F7F4"}`,
    "will-change:clip-path,opacity",
  ].join(";");
  document.body.appendChild(overlay);
  activeFallbackEl = overlay;

  const expand = overlay.animate(keyframes, {
    duration: 720,
    easing: "cubic-bezier(0.38, 0.04, 0.24, 1)",
    fill: "forwards",
  });

  expand.onfinish = () => {
    applyThemeDomSync(nextTheme);
    commitStore(nextTheme);
    const fade = overlay.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 240,
      easing: "ease-out",
      fill: "forwards",
    });
    fade.onfinish = () => {
      overlay.remove();
      if (activeFallbackEl === overlay) activeFallbackEl = null;
    };
  };
}
