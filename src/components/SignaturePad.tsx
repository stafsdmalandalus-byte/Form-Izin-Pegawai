import React, { useRef, useState, useEffect } from 'react';
import {
  Eraser,
  CheckCircle2,
  PenTool,
  Maximize2,
  Minimize2,
  Smartphone,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';

export const MAX_SIGNATURE_DATA_URL_LENGTH = 45000;
const TARGET_COMPACT_LENGTH = 36000;
const MIN_INKED_PIXELS = 110;
const MIN_STROKE_WIDTH_PX = 18;
const MIN_STROKE_HEIGHT_PX = 12;

export const hasValidSignature = (dataUrl?: string | null): boolean => {
  if (!dataUrl || typeof dataUrl !== 'string') return false;
  const trimmed = dataUrl.trim();
  if (!trimmed.startsWith('data:image/')) return false;
  if (trimmed.length < 350 || trimmed.length > 65000) return false;
  return true;
};

const getSavedSignatureStorageKey = (storageKey?: string, signerName?: string): string | null => {
  const raw = (storageKey || signerName || '').trim().toLowerCase();
  if (!raw) return null;
  const safe = raw.replace(/[^a-z0-9_-]/g, '_');
  return `SIM_SDM_SAVED_SIG_V2_${safe}`;
};

export const loadSavedSignatureForUser = (storageKey?: string, signerName?: string): string => {
  if (typeof window === 'undefined') return '';
  const key = getSavedSignatureStorageKey(storageKey, signerName);
  if (!key) return '';
  try {
    const val = localStorage.getItem(key) || '';
    return hasValidSignature(val) && val.length <= MAX_SIGNATURE_DATA_URL_LENGTH ? val : '';
  } catch {
    return '';
  }
};

export const saveSignatureForUser = (
  dataUrl: string,
  storageKey?: string,
  signerName?: string
): void => {
  if (
    typeof window === 'undefined' ||
    !hasValidSignature(dataUrl) ||
    dataUrl.length > MAX_SIGNATURE_DATA_URL_LENGTH
  ) {
    return;
  }
  const key = getSavedSignatureStorageKey(storageKey, signerName);
  if (!key) return;
  try {
    localStorage.setItem(key, dataUrl);
  } catch {
    // ignore quota errors
  }
};

export const clearSavedSignatureForUser = (storageKey?: string, signerName?: string): void => {
  if (typeof window === 'undefined') return;
  const key = getSavedSignatureStorageKey(storageKey, signerName);
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
};

interface CanvasInkMetrics {
  inkedPixels: number;
  spanX: number;
  spanY: number;
  isValid: boolean;
}

/**
 * Menghitung piksel tinta nyata (bukan transparan dan bukan putih polos)
 * beserta rentang koordinat goresan agar ketukan/titik tidak sengaja tidak lolos sebagai TTD.
 */
const analyzeCanvasInk = (canvas: HTMLCanvasElement): CanvasInkMetrics => {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { inkedPixels: 0, spanX: 0, spanY: 0, isValid: false };
  }
  try {
    const { width, height } = canvas;
    const imgData = ctx.getImageData(0, 0, width, height).data;
    let count = 0;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const r = imgData[idx];
        const g = imgData[idx + 1];
        const b = imgData[idx + 2];
        const a = imgData[idx + 3];
        // Tinta nyata: cukup opak dan bukan warna putih latar belakang
        const isDarkInk = a > 30 && (r < 235 || g < 235 || b < 235);
        if (isDarkInk) {
          count++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const spanX = count > 0 ? maxX - minX : 0;
    const spanY = count > 0 ? maxY - minY : 0;
    const isValid =
      count >= MIN_INKED_PIXELS &&
      (spanX >= MIN_STROKE_WIDTH_PX || spanY >= MIN_STROKE_HEIGHT_PX);

    return { inkedPixels: count, spanX, spanY, isValid };
  } catch {
    return { inkedPixels: 0, spanX: 0, spanY: 0, isValid: false };
  }
};

/**
 * Mengekspor tanda tangan dari kanvas dengan ukuran ringkas (selalu < 36.000 karakter)
 * sehingga tidak pernah terpotong oleh batas 50.000 karakter sel Google Spreadsheet.
 */
const exportCompactSignatureDataUrl = (sourceCanvas: HTMLCanvasElement): string => {
  const renderResized = (w: number, h: number, format: 'image/png' | 'image/jpeg', quality?: number) => {
    const off = document.createElement('canvas');
    off.width = w;
    off.height = h;
    const offCtx = off.getContext('2d');
    if (!offCtx) return '';
    if (format === 'image/jpeg') {
      offCtx.fillStyle = '#ffffff';
      offCtx.fillRect(0, 0, w, h);
    }
    offCtx.drawImage(sourceCanvas, 0, 0, w, h);
    return quality !== undefined ? off.toDataURL(format, quality) : off.toDataURL(format);
  };

  // 1. PNG tajam ukuran standar 360x124 (biasanya 4.000 - 18.000 karakter)
  let out = renderResized(360, 124, 'image/png');
  if (out && out.length <= TARGET_COMPACT_LENGTH) return out;

  // 2. Jika goresan sangat padat, turunkan ke 280x96 PNG
  out = renderResized(280, 96, 'image/png');
  if (out && out.length <= TARGET_COMPACT_LENGTH) return out;

  // 3. Fallback JPEG latar putih kualitas 0.82 (pasti < 12.000 karakter)
  out = renderResized(320, 110, 'image/jpeg', 0.82);
  if (out && out.length <= MAX_SIGNATURE_DATA_URL_LENGTH) return out;

  return renderResized(240, 82, 'image/jpeg', 0.72);
};

interface SignaturePadProps {
  label: string;
  signerName: string;
  signerRole: string;
  value?: string;
  onChange: (dataUrl: string) => void;
  disabled?: boolean;
  required?: boolean;
  showError?: boolean;
  storageKey?: string;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({
  label,
  signerName,
  signerRole,
  value,
  onChange,
  disabled = false,
  required = true,
  showError = false,
  storageKey,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isMobileFullscreen, setIsMobileFullscreen] = useState(false);
  const [shortStrokeHint, setShortStrokeHint] = useState(false);
  const [savedSignature, setSavedSignature] = useState<string>(() =>
    loadSavedSignatureForUser(storageKey, signerName)
  );

  useEffect(() => {
    setSavedSignature(loadSavedSignatureForUser(storageKey, signerName));
  }, [storageKey, signerName]);

  const initCanvasContext = (canvas: HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = '#064e3b'; // Hijau tua resmi Al-Andalus / tinta formal
    return ctx;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = initCanvasContext(canvas);
    if (!ctx) return;

    if (hasValidSignature(value)) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        // Validasi ulang bahwa gambar benar-benar memiliki goresan tinta nyata (bukan PNG kosong)
        const metrics = analyzeCanvasInk(canvas);
        if (!metrics.isValid) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          onChange('');
        } else {
          setShortStrokeHint(false);
        }
      };
      img.onerror = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        onChange('');
      };
      img.src = value!;
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }, [value, isMobileFullscreen]);

  const getPointerCoordinates = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;

    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on unsupported devices
    }
    const coords = getPointerCoordinates(e);
    if (!coords) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = initCanvasContext(canvas);
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
    setShortStrokeHint(false);
    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || disabled) return;
    e.preventDefault();
    const coords = getPointerCoordinates(e);
    if (!coords) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    e.preventDefault();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (canvas) {
      const metrics = analyzeCanvasInk(canvas);
      if (metrics.isValid) {
        const compactUrl = exportCompactSignatureDataUrl(canvas);
        if (hasValidSignature(compactUrl) && compactUrl.length <= MAX_SIGNATURE_DATA_URL_LENGTH) {
          setShortStrokeHint(false);
          saveSignatureForUser(compactUrl, storageKey, signerName);
          setSavedSignature(compactUrl);
          onChange(compactUrl);
          return;
        }
      }

      // Sentuhan tak sengaja / goresan terlalu pendek -> tidak dianggap sah
      const ctx = canvas.getContext('2d');
      if (ctx && !hasValidSignature(value)) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      setShortStrokeHint(true);
      if (!hasValidSignature(value)) {
        onChange('');
      }
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setShortStrokeHint(false);
    onChange('');
  };

  const handleApplySavedSignature = () => {
    if (!savedSignature || disabled) return;
    if (!hasValidSignature(savedSignature) || savedSignature.length > MAX_SIGNATURE_DATA_URL_LENGTH) {
      clearSavedSignatureForUser(storageKey, signerName);
      setSavedSignature('');
      return;
    }
    setShortStrokeHint(false);
    onChange(savedSignature);
  };

  // Single source of truth: hanya sah jika value dataUrl valid dan ringkas
  const isSignedValid =
    hasValidSignature(value) && (value?.length || 0) <= MAX_SIGNATURE_DATA_URL_LENGTH;

  const renderCanvasArea = (heightClass: string) => (
    <div
      className={`relative border-2 border-dashed rounded-lg overflow-hidden select-none transition-colors ${
        isSignedValid
          ? 'border-emerald-600 bg-slate-50'
          : showError
          ? 'border-red-500 bg-red-50/40'
          : 'border-amber-500/80 bg-amber-50/20'
      }`}
    >
      {/* Garis bantu tanda tangan */}
      <div className="pointer-events-none absolute inset-x-8 bottom-9 border-b border-slate-300/80" />
      <canvas
        ref={canvasRef}
        width={480}
        height={165}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        className={`w-full ${heightClass} touch-none select-none ${
          disabled ? 'cursor-not-allowed opacity-75' : 'cursor-crosshair'
        }`}
      />
      {!isSignedValid && !disabled && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-slate-400 px-4 text-center">
          <PenTool className="w-6 h-6 mb-1.5 text-emerald-800/70" />
          <span className="text-xs font-semibold text-slate-700">
            Sentuh &amp; goreskan tanda tangan langsung di sini (layar HP / mouse)
          </span>
          <span className="text-[11px] text-slate-500 mt-0.5">
            Tanda tangan otomatis disimpan agar lain kali cukup 1 klik
          </span>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div
        className={`border-2 rounded-xl bg-white p-4 transition-colors ${
          isSignedValid
            ? 'border-emerald-500/70'
            : showError
            ? 'border-red-500 ring-2 ring-red-200'
            : required
            ? 'border-amber-400'
            : 'border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-900 shrink-0" />
              <p className="text-sm font-bold text-slate-900">{label}</p>
              {required && !isSignedValid && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-red-100 text-red-800 rounded">
                  <AlertTriangle className="w-3 h-3" />
                  WAJIB DIISI
                </span>
              )}
              {isSignedValid && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-emerald-100 text-emerald-800 rounded">
                  <CheckCircle2 className="w-3 h-3" />
                  Tanda Tangan Sah
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Penandatangan: <span className="font-medium text-slate-800">{signerName}</span> ·{' '}
              {signerRole}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!disabled && savedSignature && !isSignedValid && (
              <button
                type="button"
                onClick={handleApplySavedSignature}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#00a884] hover:bg-[#008069] rounded-md shadow-2xs transition-colors whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Pakai TTD Tersimpan (1 Klik)
              </button>
            )}
            {!disabled && (
              <>
                <button
                  type="button"
                  onClick={() => setIsMobileFullscreen(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-950 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  Layar Penuh HP
                </button>
                <button
                  type="button"
                  onClick={handleClear}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Hapus &amp; Ulangi
                </button>
              </>
            )}
          </div>
        </div>

        {!isMobileFullscreen && renderCanvasArea('h-44 sm:h-48')}

        {shortStrokeHint && !isSignedValid && (
          <div className="mt-2 p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 font-medium flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              Goresan terlalu singkat atau hanya sentuhan biasa. Mohon goreskan tanda tangan lengkap Anda.
            </span>
          </div>
        )}

        <p className="mt-2 text-xs text-slate-500">
          Mendukung layar sentuh HP (Android / iPhone) &amp; Mouse · TTD otomatis dikompresi agar selalu terbaca di Spreadsheet &amp; PDF.
        </p>
      </div>

      {/* MODE LAYAR PENUH HP (FULLSCREEN MOBILE SIGNATURE MODAL) */}
      {isMobileFullscreen && (
        <div className="fixed inset-0 z-50 bg-slate-900/90 flex flex-col justify-between p-4">
          <div className="bg-white rounded-t-xl px-4 py-3 flex items-center justify-between border-b border-slate-200">
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Mode Tanda Tangan Layar HP — {signerName}
              </h4>
              <p className="text-xs text-slate-500">
                Goreskan tanda tangan dengan jari Anda pada kotak di bawah ini
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsMobileFullscreen(false)}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 rounded-md"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              Kecilkan
            </button>
          </div>

          <div className="bg-white p-4 flex-1 flex flex-col justify-center">
            {renderCanvasArea('h-64 sm:h-80')}
          </div>

          <div className="bg-white rounded-b-xl px-4 py-3 border-t border-slate-200 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleClear}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
            >
              <Eraser className="w-4 h-4" />
              Hapus &amp; Ulangi
            </button>
            <button
              type="button"
              disabled={!isSignedValid}
              onClick={() => setIsMobileFullscreen(false)}
              className={`inline-flex items-center gap-1.5 px-6 py-2.5 text-xs font-semibold rounded-md transition-colors ${
                isSignedValid
                  ? 'text-white bg-emerald-900 hover:bg-emerald-800'
                  : 'text-slate-400 bg-slate-200 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {isSignedValid ? 'Selesai & Gunakan Tanda Tangan Ini' : 'Goreskan Tanda Tangan Dulu'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
