"use client";

import { useEffect } from "react";
import { isCapacitorNative } from "@/lib/api-fetch";

export function PwaProvider() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isCapacitorNative()) return;
    if (!("serviceWorker" in navigator)) return;

    const isLocalhost =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (process.env.NODE_ENV !== "production" || isLocalhost) return;

    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Non-fatal if browser blocks service worker registration
    });
  }, []);

  return null;
}