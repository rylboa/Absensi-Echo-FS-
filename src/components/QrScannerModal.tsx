import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, Keyboard, RefreshCw, X } from 'lucide-react';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onDetected: (qrValue: string) => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const hasDetectedRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraState, setCameraState] = useState<'loading' | 'active' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    hasDetectedRef.current = false;
    let isCancelled = false;

    const stopStream = () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      setCameraState('loading');
      setErrorMessage('');
      stopStream();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setErrorMessage(
          'Browser atau perangkat ini tidak mendukung akses kamera. Gunakan input kode manual di bawah.'
        );
        setShowManualInput(true);
        return;
      }

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();
        setCameraState('active');

        const scanFrame = () => {
          if (isCancelled || hasDetectedRef.current) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState === v.HAVE_ENOUGH_DATA) {
            const width = v.videoWidth;
            const height = v.videoHeight;
            if (width > 0 && height > 0) {
              canvas.width = width;
              canvas.height = height;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, width, height);
                const imageData = ctx.getImageData(0, 0, width, height);
                const code = jsQR(imageData.data, imageData.width, imageData.height, {
                  inversionAttempts: 'attemptBoth',
                });
                if (code && code.data) {
                  hasDetectedRef.current = true;
                  stopStream();
                  onDetected(code.data.trim());
                  return;
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (isCancelled) return;
        setCameraState('error');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau gunakan input kode manual.'
            : 'Kamera tidak tersedia atau sedang dipakai aplikasi lain. Gunakan input kode manual di bawah.';
        setErrorMessage(msg);
        setShowManualInput(true);
      }
    };

    startCamera();

    return () => {
      isCancelled = true;
      stopStream();
    };
  }, [isOpen, facingMode, onDetected]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    setManualCode('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#030712]/85 backdrop-blur-md p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pemindai QR Code Meeting Pagi"
    >
      <div className="w-full sm:max-w-lg bg-[#0B162C] border border-slate-700/70 rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-sky-400 shrink-0" />
            <h2 className="text-base font-semibold text-white">Scan QR di Layar Meeting</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-slate-800/80 transition-colors"
            aria-label="Tutup pemindai"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="p-5 space-y-4">
          <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#060D1A] border border-slate-800 flex items-center justify-center">
            <video
              ref={videoRef}
              className={`w-full h-full object-cover ${
                cameraState === 'active' ? 'opacity-100' : 'opacity-0'
              }`}
              muted
              playsInline
            />
            <canvas ref={canvasRef} className="hidden" />

            {/* Viewfinder Frame */}
            {cameraState === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-52 h-52 sm:w-56 sm:h-56 relative">
                  <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-sky-400 rounded-tl-xl" />
                  <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-sky-400 rounded-tr-xl" />
                  <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-sky-400 rounded-bl-xl" />
                  <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-sky-400 rounded-br-xl" />
                </div>
              </div>
            )}

            {cameraState === 'loading' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
                <RefreshCw className="w-7 h-7 text-sky-400 animate-spin" />
                <p className="text-sm text-slate-300">Menyiapkan kamera perangkat...</p>
              </div>
            )}

            {cameraState === 'error' && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 px-6 text-center">
                <Camera className="w-8 h-8 text-slate-500" />
                <p className="text-sm text-slate-300 leading-relaxed">{errorMessage}</p>
              </div>
            )}
          </div>

          <p className="text-xs text-slate-400 text-center">
            Arahkan kamera ke QR Code pada layar PC Admin. Kode valid diawali{' '}
            <span className="font-mono text-sky-300">ECHO-</span>.
          </p>

          {/* Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-sm font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4 text-sky-400" />
              Ganti Kamera
            </button>
            <button
              type="button"
              onClick={() => setShowManualInput((prev) => !prev)}
              className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#112240] hover:bg-[#162C52] border border-slate-700/80 text-sm font-medium text-slate-200 flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Keyboard className="w-4 h-4 text-sky-400" />
              {showManualInput ? 'Tutup Manual' : 'Input Kode Manual'}
            </button>
          </div>

          {showManualInput && (
            <form
              onSubmit={handleManualSubmit}
              className="pt-2 border-t border-slate-800 space-y-2.5"
            >
              <label
                htmlFor="manual-qr-input"
                className="block text-xs font-medium text-slate-300"
              >
                Masukkan Kode QR (contoh: ECHO-20261211-TOKEN)
              </label>
              <div className="flex gap-2">
                <input
                  id="manual-qr-input"
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="ECHO-YYYYMMDD-TOKEN"
                  className="flex-1 min-h-[46px] px-3.5 rounded-xl bg-[#060D1A] border border-slate-700 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="min-h-[46px] px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
                >
                  Kirim
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
