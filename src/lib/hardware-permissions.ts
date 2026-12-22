"use client";

import { Capacitor } from "@capacitor/core";

export type HardwarePermissionKind = "camera" | "microphone";
export type HardwarePermissionState =
  | "granted"
  | "prompt"
  | "denied"
  | "unsupported";

export interface HardwarePermissionResult {
  granted: boolean;
  denied: boolean;
  reason?: string;
  stream?: MediaStream;
}

/**
 * Safely checks browser/WebView permission status without throwing on engines
 * that do not expose navigator.permissions for camera/microphone.
 */
export async function queryHardwarePermission(
  kind: HardwarePermissionKind
): Promise<HardwarePermissionState> {
  if (typeof navigator === "undefined") return "unsupported";
  if (!navigator.mediaDevices?.getUserMedia) return "unsupported";
  if (!navigator.permissions?.query) return "prompt";

  try {
    const status = await navigator.permissions.query({
      name: kind as PermissionName,
    });
    if (
      status.state === "granted" ||
      status.state === "prompt" ||
      status.state === "denied"
    ) {
      return status.state;
    }
    return "prompt";
  } catch {
    return "prompt";
  }
}

function buildDeniedMessage(kind: HardwarePermissionKind): string {
  const label = kind === "camera" ? "Camera" : "Microphone";
  if (Capacitor.isNativePlatform()) {
    return `${label} permission was denied. Open Android Settings → Apps → Hisaab → Permissions and allow ${label}.`;
  }
  return `${label} permission was blocked. Click the lock/site-settings icon in your browser address bar and allow ${label}.`;
}

/**
 * Explicitly prompts for Camera permission on both Web browsers and Capacitor Android APK.
 * Returns the live MediaStream when keepStream is true (for QR Scanner), or stops tracks immediately
 * when keepStream is false (for Settings pre-grant).
 */
export async function requestCameraPermission(
  options?: { keepStream?: boolean }
): Promise<HardwarePermissionResult> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return {
      granted: false,
      denied: false,
      reason:
        "Camera access is unavailable in this browser context. Use Scan from Image or Paste Code instead.",
    };
  }

  const constraintLadder: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    {
      video: { facingMode: "environment" },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastError: unknown = null;
  for (const constraints of constraintLadder) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      if (options?.keepStream) {
        return { granted: true, denied: false, stream };
      }
      for (const track of stream.getTracks()) {
        track.stop();
      }
      return { granted: true, denied: false };
    } catch (err) {
      lastError = err;
      const name = err instanceof Error ? err.name : "";
      if (
        name === "NotAllowedError" ||
        name === "PermissionDeniedError" ||
        name === "SecurityError"
      ) {
        return {
          granted: false,
          denied: true,
          reason: buildDeniedMessage("camera"),
        };
      }
      // Retry with simpler constraints on OverconstrainedError / NotReadableError
    }
  }

  return {
    granted: false,
    denied: false,
    reason:
      lastError instanceof Error
        ? lastError.message
        : "Unable to access camera.",
  };
}

/**
 * Explicitly prompts for Microphone permission on both Web browsers and Capacitor Android APK
 * before starting Voice Quick-Add or from Settings.
 */
export async function requestMicrophonePermission(): Promise<HardwarePermissionResult> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices?.getUserMedia
  ) {
    return {
      granted: false,
      denied: false,
      reason: "Microphone access is unavailable in this browser context.",
    };
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    for (const track of stream.getTracks()) {
      track.stop();
    }
    return { granted: true, denied: false };
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    const denied =
      name === "NotAllowedError" || name === "PermissionDeniedError";
    return {
      granted: false,
      denied,
      reason: denied
        ? buildDeniedMessage("microphone")
        : err instanceof Error
          ? err.message
          : "Unable to access microphone.",
    };
  }
}
