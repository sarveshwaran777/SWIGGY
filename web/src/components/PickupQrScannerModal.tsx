"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import { apiFetch, formatPaise } from "@/lib/api";
import { notifyOrdersChanged, playNewOrderSound } from "@/lib/orderSound";
import { Camera, CheckCircle2, ImageUp, QrCode, RefreshCw, SwitchCamera, X } from "lucide-react";

type Props = {
  open: boolean;
  targetOrder?: { id: string; order_number?: string | null; pickup_token: string; student_name?: string | null } | null;
  onClose: () => void;
  onVerified?: (order: any) => void;
};

export function PickupQrScannerModal({ open, targetOrder, onClose, onVerified }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const verifyingRef = useRef(false);
  const lastCodeRef = useRef<{ code: string; at: number } | null>(null);

  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [camIndex, setCamIndex] = useState(0);
  const [camState, setCamState] = useState<"starting" | "active" | "unavailable">("starting");
  const [camError, setCamError] = useState("");
  const [manualInput, setManualInput] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [err, setErr] = useState("");
  const [verifiedOrder, setVerifiedOrder] = useState<any | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const submitScannedPayload = useCallback(
    async (raw: string) => {
      const code = raw.trim();
      if (!code || verifyingRef.current) return;
      const now = Date.now();
      if (lastCodeRef.current && lastCodeRef.current.code === code && now - lastCodeRef.current.at < 2500) {
        return;
      }
      lastCodeRef.current = { code, at: now };
      verifyingRef.current = true;
      setVerifying(true);
      setErr("");
      try {
        const order = await apiFetch<any>("/vendor/verify-pickup-scan", {
          method: "POST",
          body: JSON.stringify({
            qr_payload: code,
            order_id: targetOrder?.id || null,
          }),
        });
        playNewOrderSound(true);
        setVerifiedOrder(order);
        setManualInput("");
        notifyOrdersChanged();
        onVerified?.(order);
      } catch (e: any) {
        setErr(e.message || "Could not verify QR code");
      } finally {
        verifyingRef.current = false;
        setVerifying(false);
      }
    },
    [onVerified, targetOrder?.id]
  );

  const startCamera = useCallback(
    async (deviceId?: string) => {
      stopCamera();
      setCamState("starting");
      setCamError("");
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
        setCamState("unavailable");
        setCamError("Camera access is not available in this browser context. You can upload a QR image or use a USB QR scanner / paste token below.");
        return;
      }
      try {
        const constraints: MediaStreamConstraints = deviceId
          ? { video: { deviceId: { exact: deviceId } }, audio: false }
          : { video: { facingMode: { ideal: "environment" } }, audio: false };
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        streamRef.current = stream;

        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const vids = devices.filter((d) => d.kind === "videoinput");
        setCameras(vids);

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCamState("active");

        const Detector = (window as any).BarcodeDetector;
        const detector = Detector ? new Detector({ formats: ["qr_code"] }) : null;
        let lastScan = 0;

        const tick = async (ts: number) => {
          if (!streamRef.current || !videoRef.current) return;
          if (ts - lastScan >= 120 && !verifyingRef.current && videoRef.current.readyState >= 2) {
            lastScan = ts;
            let decoded: string | null = null;

            if (detector) {
              try {
                const hits = await detector.detect(videoRef.current);
                if (hits?.[0]?.rawValue) decoded = String(hits[0].rawValue);
              } catch {
                // fallback to jsQR below
              }
            }

            if (!decoded && canvasRef.current) {
              const vw = videoRef.current.videoWidth;
              const vh = videoRef.current.videoHeight;
              if (vw > 0 && vh > 0) {
                const canvas = canvasRef.current;
                canvas.width = vw;
                canvas.height = vh;
                const ctx = canvas.getContext("2d", { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(videoRef.current, 0, 0, vw, vh);
                  const imgData = ctx.getImageData(0, 0, vw, vh);
                  const hit = jsQR(imgData.data, vw, vh, { inversionAttempts: "dontInvert" });
                  if (hit?.data) decoded = hit.data;
                }
              }
            }

            if (decoded) {
              submitScannedPayload(decoded);
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (e: any) {
        setCamState("unavailable");
        setCamError(
          e?.name === "NotAllowedError"
            ? "Camera permission denied. Allow camera access or upload a QR image / scan with USB gun below."
            : "No camera detected on this device. Upload a QR image or use USB scanner / token below."
        );
      }
    },
    [stopCamera, submitScannedPayload]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      setVerifiedOrder(null);
      setErr("");
      setManualInput("");
      return;
    }
    setVerifiedOrder(null);
    setErr("");
    startCamera();
    return () => stopCamera();
  }, [open, startCamera, stopCamera]);

  const switchCamera = () => {
    if (cameras.length < 2) return;
    const next = (camIndex + 1) % cameras.length;
    setCamIndex(next);
    startCamera(cameras[next].deviceId);
  };

  const scanImageFile = async (file: File | null) => {
    if (!file) return;
    setErr("");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("Could not read image file"));
        img.src = url;
      });
      const canvas = canvasRef.current || document.createElement("canvas");
      const w = img.naturalWidth || img.width || 400;
      const h = img.naturalHeight || img.height || 400;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas unsupported");
      // Fill white first so transparent SVG QR codes remain high-contrast black-on-white
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const hit = jsQR(imgData.data, w, h, { inversionAttempts: "attemptBoth" });
      if (!hit?.data) {
        setErr("No QR code found in that image. Try a clearer QR screenshot or SVG.");
        return;
      }
      await submitScannedPayload(hit.data);
    } catch (e: any) {
      setErr(e.message || "Could not decode QR image");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-gray-100 bg-gradient-to-r from-brand to-[#FF9A4D] px-5 py-3.5 text-white">
          <div className="flex items-center gap-2 font-semibold">
            <QrCode size={19} />
            <span>
              {targetOrder
                ? `Scan QR for ${targetOrder.order_number || targetOrder.pickup_token}`
                : "Pickup QR Scanner"}
            </span>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-white/20" aria-label="Close scanner">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {targetOrder && !verifiedOrder && (
            <div className="rounded-lg bg-brand-50 px-3.5 py-2 text-xs text-brand-800">
              Verifying pickup for <strong>{targetOrder.student_name || "Student"}</strong> · Token{" "}
              <span className="font-mono font-semibold">{targetOrder.pickup_token}</span>
            </div>
          )}

          {err && <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</div>}

          {verifiedOrder ? (
            <div className="rounded-xl border border-green-200 bg-green-50/70 p-5 space-y-3 text-center">
              <CheckCircle2 size={38} className="mx-auto text-green-600" />
              <div className="text-lg font-semibold text-green-900">Pickup Verified &amp; Completed!</div>
              <div className="text-sm text-green-800">
                Order <span className="font-mono font-semibold">{verifiedOrder.order_number || verifiedOrder.pickup_token}</span> ·{" "}
                <strong>{formatPaise(verifiedOrder.total_paise)}</strong> (Paid)
              </div>
              <div className="rounded-lg bg-white p-3 text-left text-xs space-y-1 border border-green-100">
                {(verifiedOrder.items || []).map((it: any) => (
                  <div key={it.id} className="flex justify-between">
                    <span>{it.quantity}× {it.item_name}</span>
                    <span>{formatPaise(it.line_total_paise)}</span>
                  </div>
                ))}
              </div>
              <div className="flex justify-center gap-2 pt-2">
                {!targetOrder && (
                  <button
                    type="button"
                    onClick={() => { setVerifiedOrder(null); setErr(""); lastCodeRef.current = null; }}
                    className="btn-primary"
                  >
                    <QrCode size={15} /> Scan next order
                  </button>
                )}
                <button type="button" onClick={onClose} className="btn-secondary">Done</button>
              </div>
            </div>
          ) : (
            <>
              {/* Live Camera Viewfinder */}
              <div className="relative overflow-hidden rounded-xl bg-gray-900 aspect-[4/3] flex items-center justify-center">
                <video ref={videoRef} playsInline muted className={`h-full w-full object-cover ${camState === "active" ? "block" : "hidden"}`} />
                <canvas ref={canvasRef} className="hidden" />

                {camState === "active" && (
                  <>
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div className="h-48 w-48 rounded-2xl border-2 border-brand shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                    </div>
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 text-[11px] text-white flex items-center gap-1.5">
                      <Camera size={12} className="text-brand" />
                      {verifying ? "Verifying QR..." : "Point camera at student's CampusPass QR"}
                    </div>
                    {cameras.length > 1 && (
                      <button
                        type="button"
                        onClick={switchCamera}
                        className="absolute right-2.5 top-2.5 rounded-lg bg-black/60 p-2 text-white hover:bg-black/80"
                        title="Switch camera"
                      >
                        <SwitchCamera size={16} />
                      </button>
                    )}
                  </>
                )}

                {camState === "starting" && (
                  <div className="text-xs text-gray-300 flex items-center gap-2">
                    <RefreshCw size={14} className="animate-spin" /> Starting camera scanner...
                  </div>
                )}

                {camState === "unavailable" && (
                  <div className="p-6 text-center text-xs text-gray-300 space-y-3">
                    <Camera size={28} className="mx-auto text-gray-400" />
                    <div>{camError}</div>
                    <button type="button" onClick={() => startCamera()} className="btn-secondary py-1.5 text-xs">
                      Retry camera
                    </button>
                  </div>
                )}
              </div>

              {/* Upload QR image + USB scanner / manual input */}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-brand-200 bg-brand-50/40 px-3 py-2.5 text-xs font-medium text-brand-700 hover:bg-brand-50">
                  <ImageUp size={15} />
                  <span>Scan QR from image / SVG</span>
                  <input
                    type="file"
                    accept="image/*,.svg"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      scanImageFile(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                <form
                  onSubmit={(e) => { e.preventDefault(); submitScannedPayload(manualInput); }}
                  className="flex gap-1.5"
                >
                  <input
                    className="input py-2 text-xs font-mono"
                    placeholder="USB scan / paste QR or token"
                    value={manualInput}
                    onChange={(e) => setManualInput(e.target.value)}
                  />
                  <button type="submit" disabled={verifying || !manualInput.trim()} className="btn-primary px-3 py-2 text-xs shrink-0">
                    Verify
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
