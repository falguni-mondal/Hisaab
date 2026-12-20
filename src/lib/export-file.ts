import { isCapacitorNative } from "@/lib/api-fetch";

export interface ExportFilePayload {
  blob: Blob;
  filename: string;
  mimeType: string;
  title?: string;
  text?: string;
}

type NativeExporter = (payload: ExportFilePayload) => Promise<void>;
let nativeExporter: NativeExporter | null = null;

/** Phase 14 (Capacitor 8) registers `@capacitor/filesystem` + `@capacitor/share` here. */
export function registerNativeFileExporter(exporter: NativeExporter): void {
  nativeExporter = exporter;
}

/**
 * Unified client-side file exporter:
 * 1. Capacitor Native → writes to Directory.Cache & opens native Share Sheet.
 * 2. Mobile Web (supporting Web Share Level 2) → triggers `navigator.share({ files })`.
 * 3. Desktop / Fallback → clean Blob download with delayed URL revocation.
 */
export async function exportFile(
  payload: ExportFilePayload
): Promise<"native-share" | "web-share" | "download" | "cancelled"> {
  if (isCapacitorNative() && nativeExporter) {
    await nativeExporter(payload);
    return "native-share";
  }

  if (typeof window === "undefined") {
    throw new Error("exportFile() can only run in a browser environment.");
  }

  const file = new File([payload.blob], payload.filename, {
    type: payload.mimeType,
  });

  // Prefer native Web Share Sheet on touch devices when file sharing is supported
  const isCoarsePointer = window.matchMedia?.("(pointer: coarse)").matches;
  if (
    isCoarsePointer &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function" &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: payload.title ?? payload.filename,
        text: payload.text,
      });
      return "web-share";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to standard Blob download on any other Web Share failure
    }
  }

  const objectUrl = URL.createObjectURL(payload.blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = payload.filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  // Delay revocation so mobile Safari/Chrome finishes reading the blob stream
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
  return "download";
}