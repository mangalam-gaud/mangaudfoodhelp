import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CheckCircle2, ImagePlus, QrCode, X } from 'lucide-react';
import { extractCodeCandidate } from '../utils/pickupCode';

interface QrScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetectedCode: (rawPayloadOrCode: string, extractedCode: string) => void;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
}

export function QrScannerModal({ open, onClose, onDetectedCode }: QrScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const detectedRef = useRef(false);

  const [cameraState, setCameraState] = useState<'starting' | 'active' | 'denied' | 'unsupported'>('starting');
  const [statusMessage, setStatusMessage] = useState<string>('Point the kitchen camera at the receiver QR pass.');
  const [manualInput, setManualInput] = useState('');

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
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

  const handleSuccessfulScan = useCallback(
    (rawValue: string) => {
      if (detectedRef.current) return;
      const clean = rawValue.trim();
      if (!clean) return;
      detectedRef.current = true;
      const extracted = extractCodeCandidate(clean);
      setStatusMessage(`Scanned pass: ${extracted}`);
      stopCamera();
      onDetectedCode(clean, extracted);
    },
    [onDetectedCode, stopCamera]
  );

  useEffect(() => {
    if (!open) {
      stopCamera();
      detectedRef.current = false;
      return;
    }

    detectedRef.current = false;
    setManualInput('');
    setStatusMessage('Point the kitchen camera at the receiver QR pass.');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unsupported');
      setStatusMessage('Live camera preview is unavailable here. Upload a QR pass photo or enter the 4-digit PIN.');
      return;
    }

    let cancelled = false;
    setCameraState('starting');

    navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      })
      .then(async (stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraState('active');

        const win = window as unknown as {
          BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
        };
        const detector = win.BarcodeDetector
          ? new win.BarcodeDetector({ formats: ['qr_code'] })
          : null;

        scanTimerRef.current = window.setInterval(async () => {
          if (detectedRef.current || !videoRef.current || videoRef.current.readyState < 2) return;
          const video = videoRef.current;
          const w = video.videoWidth || 640;
          const h = video.videoHeight || 480;
          if (!w || !h) return;

          if (detector) {
            try {
              const found = await detector.detect(video);
              const val = found.find((f) => typeof f.rawValue === 'string' && f.rawValue.trim())?.rawValue;
              if (val) {
                handleSuccessfulScan(val);
                return;
              }
            } catch {
              // Fall through cleanly to jsQR canvas decode
            }
          }

          const canvas = canvasRef.current;
          if (!canvas) return;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;
          ctx.drawImage(video, 0, 0, w, h);
          const imageData = ctx.getImageData(0, 0, w, h);
          const qr = jsQR(imageData.data, w, h, { inversionAttempts: 'dontInvert' });
          if (qr?.data) {
            handleSuccessfulScan(qr.data);
          }
        }, 160);
      })
      .catch(() => {
        if (cancelled) return;
        setCameraState('denied');
        setStatusMessage('Camera permission was declined or no camera was detected. Upload a QR photo or enter the 4-digit PIN.');
      });

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, stopCamera, handleSuccessfulScan]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMessage('Reading QR code from uploaded photo...');

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const canvas = canvasRef.current || document.createElement('canvas');
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const decoded = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (decoded?.data) {
        handleSuccessfulScan(decoded.data);
      } else {
        setStatusMessage('No QR code could be read in that image. Try a clearer crop or enter the 4 digits.');
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setStatusMessage('Could not load that image file.');
    };
    img.src = objectUrl;
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      data-testid="qr-scanner-modal"
    >
      <div className="modal-panel-enter w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between gap-3 bg-[var(--bg-obsidian)] px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <QrCode className="h-5 w-5 text-[var(--accent-gold-bright)]" />
            <div>
              <h2 id="qr-scanner-title" className="font-display text-base font-bold">
                Scan Receiver QR Pass
              </h2>
              <p className="text-[11px] text-white/70">Camera scan or QR pass photo</p>
            </div>
          </div>
          <button
            type="button"
            data-testid="qr-scanner-close-btn"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close QR scanner"
            className="cursor-pointer flex h-9 w-9 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Camera Preview Viewport */}
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-obsidian)]">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-20'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraState === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-44 w-44 rounded-2xl border-2 border-[var(--accent-gold-bright)] shadow-[0_0_0_999px_rgba(0,0,0,0.35)]" />
              </div>
            )}

            {cameraState !== 'active' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center text-white">
                <Camera className="h-8 w-8 text-[var(--accent-gold-bright)]" />
                <p className="mt-2 text-xs text-white/85">{statusMessage}</p>
              </div>
            )}
          </div>

          <div
            data-testid="qr-scanner-status"
            className="flex items-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <span>{statusMessage}</span>
          </div>

          {/* Upload QR Photo Fallback */}
          <label className="cursor-pointer flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--bg-subtle)] transition-colors min-h-[44px]">
            <ImagePlus className="h-4 w-4 text-[var(--accent-primary)]" />
            <span>Upload QR Pass Photo</span>
            <input
              type="file"
              accept="image/*"
              data-testid="qr-upload-input"
              onChange={handleImageUpload}
              className="sr-only"
            />
          </label>

          {/* Direct 4-digit PIN or hyphenless fallback */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualInput.trim()) return;
              handleSuccessfulScan(manualInput.trim());
            }}
            className="flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3"
          >
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Or type 4-digit PIN (e.g. 2021)"
              className="flex-1 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 font-mono-tabular text-xs font-semibold uppercase text-[var(--text-primary)] min-h-[40px]"
            />
            <button
              type="submit"
              disabled={!manualInput.trim()}
              className="cursor-pointer rounded-lg bg-[var(--bg-obsidian)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--bg-obsidian-hover)] disabled:opacity-50 min-h-[40px]"
            >
              Verify
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
