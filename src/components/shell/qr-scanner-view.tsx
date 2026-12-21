"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
} from "react";
import jsQR from "jsqr";
import {
  AlertCircle,
  Camera,
  CameraOff,
  ClipboardPaste,
  ImageUp,
  RefreshCw,
} from "lucide-react";
import { parseQrFrame, type QrFrame } from "@/lib/qr-delta-engine";
import { triggerHaptic } from "@/lib/capacitor-bridge";
import { cn } from "@/lib/utils";

interface DetectedBarcode {
  rawValue?: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<DetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

function getNativeBarcodeDetector(): NativeBarcodeDetectorConstructor | null {
  if (typeof window === "undefined") return null;
  const candidate = (window as unknown as Record<string, unknown>)
    .BarcodeDetector;
  if (typeof candidate === "function") {
    return candidate as unknown as NativeBarcodeDetectorConstructor;
  }
  return null;
}

interface QrScannerViewProps {
  active: boolean;
  onComplete: (frames: QrFrame[]) => void;
}

export function QrScannerView({ active, onComplete }: QrScannerViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  const totalFramesRef = useRef<number>(0);
  const capturedMapRef = useRef(new Map<number, QrFrame>());
  const completedRef = useRef(false);

  const [cameraStatus, setCameraStatus] = useState<
    "idle" | "starting" | "scanning" | "error"
  >("idle");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [engineLabel, setEngineLabel] = useState<"Native" | "jsQR">("jsQR");
  const [capturedIndices, setCapturedIndices] = useState<number[]>([]);
  const [totalFrames, setTotalFrames] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteValue, setPasteValue] = useState("");

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const resetCapture = useCallback(() => {
    sessionIdRef.current = null;
    totalFramesRef.current = 0;
    capturedMapRef.current.clear();
    completedRef.current = false;
    setCapturedIndices([]);
    setTotalFrames(0);
    setStatusMessage(null);
  }, []);

  const ingestRawQrText = useCallback(
    (rawText: string) => {
      if (completedRef.current) return;
      const frame = parseQrFrame(rawText);
      if (!frame) return;

      // If a brand-new QR transfer session is pointed at the camera, reset cleanly
      if (sessionIdRef.current && sessionIdRef.current !== frame.sessionId) {
        capturedMapRef.current.clear();
      }

      sessionIdRef.current = frame.sessionId;
      totalFramesRef.current = frame.total;

      if (!capturedMapRef.current.has(frame.index)) {
        capturedMapRef.current.set(frame.index, frame);
        void triggerHaptic("light");

        const indices = Array.from(capturedMapRef.current.keys()).sort(
          (a, b) => a - b
        );
        setCapturedIndices(indices);
        setTotalFrames(frame.total);
        setStatusMessage(
          frame.total === 1
            ? "QR captured!"
            : `Captured ${indices.length} of ${frame.total} frames`
        );

        if (capturedMapRef.current.size === frame.total) {
          completedRef.current = true;
          stopCamera();
          onComplete(Array.from(capturedMapRef.current.values()));
        }
      }
    },
    [onComplete, stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    setCameraStatus("starting");

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraStatus("error");
      setCameraError(
        "Camera access is unavailable in this browser context. Use Scan from Image or Paste Code below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await video.play();

      // Detect hardware-accelerated native BarcodeDetector (Chrome / Edge / Android WebView)
      let nativeDetector: NativeBarcodeDetector | null = null;
      const BarcodeDetectorCtor = getNativeBarcodeDetector();
      if (BarcodeDetectorCtor) {
        try {
          const formats = BarcodeDetectorCtor.getSupportedFormats
            ? await BarcodeDetectorCtor.getSupportedFormats()
            : ["qr_code"];
          if (formats.includes("qr_code")) {
            nativeDetector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
          }
        } catch {
          nativeDetector = null;
        }
      }

      setEngineLabel(nativeDetector ? "Native" : "jsQR");
      setCameraStatus("scanning");

      let lastScanTs = 0;
      let busyDetecting = false;

      const tick = (now: number) => {
        if (!streamRef.current || completedRef.current) return;
        rafRef.current = requestAnimationFrame(tick);

        if (busyDetecting || now - lastScanTs < 110) return;
        if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
          return;
        }

        lastScanTs = now;
        busyDetecting = true;

        void (async () => {
          try {
            if (nativeDetector) {
              const results = await nativeDetector.detect(video);
              for (const item of results) {
                if (item.rawValue) ingestRawQrText(item.rawValue);
              }
            } else {
              const canvas = canvasRef.current;
              if (!canvas) return;
              const scale = Math.min(1, 720 / video.videoWidth);
              const w = Math.max(1, Math.floor(video.videoWidth * scale));
              const h = Math.max(1, Math.floor(video.videoHeight * scale));
              if (canvas.width !== w) canvas.width = w;
              if (canvas.height !== h) canvas.height = h;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (!ctx) return;
              ctx.drawImage(video, 0, 0, w, h);
              const imgData = ctx.getImageData(0, 0, w, h);
              const decoded = jsQR(imgData.data, w, h, {
                inversionAttempts: "dontInvert",
              });
              if (decoded?.data) {
                ingestRawQrText(decoded.data);
              }
            }
          } catch {
            // Ignore transient frame decode errors
          } finally {
            busyDetecting = false;
          }
        })();
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      setCameraStatus("error");
      const msg =
        err instanceof Error && err.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access or use Scan from Image / Paste Code below."
          : "Could not start the camera. You can still scan a QR image or paste an offline transfer code.";
      setCameraError(msg);
    }
  }, [ingestRawQrText, stopCamera]);

  useEffect(() => {
    if (active) {
      resetCapture();
      void startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [active, resetCapture, startCamera, stopCamera]);

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setStatusMessage("Scanning image...");
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current ?? document.createElement("canvas");
      const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.floor(bitmap.width * scale));
      const h = Math.max(1, Math.floor(bitmap.height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unavailable.");
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();

      let rawValue: string | null = null;
      const BarcodeDetectorCtor = getNativeBarcodeDetector();
      if (BarcodeDetectorCtor) {
        try {
          const detector = new BarcodeDetectorCtor({ formats: ["qr_code"] });
          const results = await detector.detect(canvas);
          rawValue = results[0]?.rawValue ?? null;
        } catch {
          rawValue = null;
        }
      }

      if (!rawValue) {
        const imgData = ctx.getImageData(0, 0, w, h);
        const decoded = jsQR(imgData.data, w, h, {
          inversionAttempts: "attemptBoth",
        });
        rawValue = decoded?.data ?? null;
      }

      if (!rawValue) {
        setStatusMessage("No Hisaab QR code detected in that image.");
        return;
      }

      const parsed = parseQrFrame(rawValue);
      if (!parsed) {
        setStatusMessage(
          "QR detected, but it is not a valid Hisaab transfer frame."
        );
        return;
      }

      ingestRawQrText(rawValue);
    } catch {
      setStatusMessage(
        "Could not read that image. Try a clearer screenshot or paste the transfer code."
      );
    }
  };

  const handleParsePastedCode = () => {
    const lines = pasteValue
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) {
      setStatusMessage("Paste a Hisaab offline transfer code first.");
      return;
    }

    let validCount = 0;
    for (const line of lines) {
      if (parseQrFrame(line)) {
        validCount += 1;
        ingestRawQrText(line);
      }
    }

    if (validCount === 0) {
      setStatusMessage("No valid Hisaab HSB1 frames found in pasted text.");
    }
  };

  const progressPct =
    totalFrames > 0
      ? Math.round((capturedIndices.length / totalFrames) * 100)
      : 0;

  return (
    <div className="space-y-3">
      {/* Camera Viewport */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-black aspect-[4/3] w-full flex items-center justify-center">
        <video
          ref={videoRef}
          muted
          playsInline
          className={cn(
            "h-full w-full object-cover",
            cameraStatus !== "scanning" && "opacity-0"
          )}
        />
        <canvas ref={canvasRef} className="hidden" />

        {/* Viewfinder Overlay */}
        {cameraStatus === "scanning" && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <div className="h-48 w-48 sm:h-56 sm:w-56 rounded-2xl border-2 border-accent shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            <span className="mt-3 rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              Point at Hisaab QR · {engineLabel} Engine
            </span>
          </div>
        )}

        {cameraStatus === "starting" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/80">
            <Camera className="h-7 w-7 animate-pulse" />
            <span className="text-xs font-medium">Starting camera…</span>
          </div>
        )}

        {cameraStatus === "error" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-5 text-center text-white/90">
            <CameraOff className="h-8 w-8 text-pending" />
            <p className="text-xs leading-relaxed max-w-xs">{cameraError}</p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="min-h-[38px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Camera
            </button>
          </div>
        )}
      </div>

      {/* Multi-Frame Capture Progress */}
      {totalFrames > 0 && (
        <div className="rounded-xl border border-accent/30 bg-accent/5 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-ink">
              Captured {capturedIndices.length} / {totalFrames} frame
              {totalFrames === 1 ? "" : "s"}
            </span>
            <span className="tabular-nums text-accent">{progressPct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-border">
            <div
              className="h-full rounded-full bg-accent transition-all duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {totalFrames > 1 && totalFrames <= 24 && (
            <div className="flex flex-wrap gap-1 pt-0.5">
              {Array.from({ length: totalFrames }, (_, idx) => {
                const frameNum = idx + 1;
                const done = capturedIndices.includes(frameNum);
                return (
                  <span
                    key={frameNum}
                    className={cn(
                      "inline-flex h-5 min-w-[20px] items-center justify-center rounded-md px-1 text-[10px] font-bold tabular-nums",
                      done
                        ? "bg-credit text-white"
                        : "bg-surface border border-border text-ink-muted"
                    )}
                  >
                    {frameNum}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink-muted">
          <AlertCircle className="h-4 w-4 shrink-0 text-accent" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Offline Fallbacks: Scan from Image & Paste Transfer Code */}
      <div className="grid grid-cols-2 gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageUpload}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] px-3 rounded-xl border border-border bg-surface hover:border-accent/50 text-xs font-semibold text-ink flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <ImageUp className="h-4 w-4 text-accent" />
          Scan QR Image
        </button>

        <button
          type="button"
          onClick={() => setPasteOpen((prev) => !prev)}
          className={cn(
            "min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
            pasteOpen
              ? "border-accent bg-accent/10 text-accent"
              : "border-border bg-surface hover:border-accent/50 text-ink"
          )}
        >
          <ClipboardPaste className="h-4 w-4" />
          Paste Code
        </button>
      </div>

      {pasteOpen && (
        <div className="rounded-xl border border-border bg-surface p-3 space-y-2.5">
          <textarea
            value={pasteValue}
            onChange={(e) => setPasteValue(e.target.value)}
            rows={3}
            placeholder="Paste HSB1|... offline transfer code here"
            className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs font-mono text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <button
            type="button"
            onClick={handleParsePastedCode}
            className="w-full min-h-[40px] rounded-xl bg-accent text-accent-fg text-xs font-semibold hover:opacity-95 transition-opacity cursor-pointer"
          >
            Decode Pasted Transfer Code
          </button>
        </div>
      )}
    </div>
  );
}
