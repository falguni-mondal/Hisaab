"use client";

import { useEffect } from "react";
import { initCapacitorBridge } from "@/lib/capacitor-bridge";

export function NativeBridgeProvider() {
  useEffect(() => {
    void initCapacitorBridge();
  }, []);

  return null;
}