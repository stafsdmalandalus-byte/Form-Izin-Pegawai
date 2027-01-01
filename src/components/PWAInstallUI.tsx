import React, { useState } from 'react';
import { Download, Share, PlusSquare, X, Maximize2, WifiOff } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { AL_ANDALUS_LOGO_PATH } from '../utils/pdfGenerator';

export const PWAInstallButton: React.FC<{ variant?: 'compact' | 'sidebar' | 'beranda' | 'menu' }> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'menu' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs font-medium rounded-xl transition-colors whitespace-nowrap text-[#065F46] hover:bg-emerald-50"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Download className="w-4 h-4 shrink-0 text-[#065F46]" />
            <span className="truncate">Install Aplikasi</span>
          </span>
        </button>
      ) : variant === 'sidebar' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#065F46] bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Aplikasi</span>
        </button>
      ) : variant === 'beranda' ? (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Aplikasi</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#065F46] bg-emerald-50 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap shrink-0"
          title="Pasang aplikasi di layar utama"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Install Aplikasi</span>
        </button>
      )}

      {showGuide && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
      )}
    </>
  );
};

export const PWAInstallPromptBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isDismissed, install, dismissPrompt } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isDismissed) return null;
  if (!isInstallable && !isIOS) return null;

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] lg:bottom-5 left-3 right-3 sm:left-auto sm:right-5 sm:w-[360px] z-40 bg-white border border-[#E2E8F0] rounded-2xl shadow-lg p-3.5 flex items-center gap-3">
        <img
          src={AL_ANDALUS_LOGO_PATH}
          alt="Logo Al-Andalus"
          referrerPolicy="no-referrer"
          className="w-10 h-10 object-contain rounded-xl bg-slate-50 p-1.5 border border-slate-100 shrink-0"
        />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold text-[#0F172A] truncate">
            SIM Izin &amp; Cuti Al-Andalus
          </div>
          <div className="text-[11px] text-[#475569] truncate">
            Install agar tampil penuh seperti aplikasi
          </div>
        </div>
        <button
          type="button"
          onClick={handleInstall}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Install
        </button>
        <button
          type="button"
          onClick={dismissPrompt}
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl shrink-0"
          aria-label="Tutup"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {showGuide && (
        <InstallGuideModal isIOS={isIOS} onClose={() => setShowGuide(false)} />
      )}
    </>
  );
};

export const FullscreenButton: React.FC = () => {
  const { isInstalled } = usePWAInstall();
  if (isInstalled || typeof document === 'undefined' || !document.documentElement.requestFullscreen) {
    return null;
  }
  const handleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };
  return (
    <button
      type="button"
      onClick={handleFullscreen}
      className="hidden sm:inline-flex p-2 text-[#475569] hover:text-[#0F172A] rounded-xl hover:bg-slate-100 transition-colors shrink-0"
      title="Layar Penuh"
      aria-label="Layar Penuh"
    >
      <Maximize2 className="w-4 h-4" />
    </button>
  );
};

export const OfflineIndicator: React.FC = () => {
  const { isOnline } = usePWAInstall();
  if (isOnline) return null;

  return (
    <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-3.5 py-2 text-xs font-medium shadow-lg whitespace-nowrap">
      <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      <span>Offline — Data tersimpan tetap dapat dilihat</span>
    </div>
  );
};

const InstallGuideModal: React.FC<{ isIOS: boolean; onClose: () => void }> = ({
  isIOS,
  onClose,
}) => (
  <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-0 sm:p-4">
    <div className="w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl shadow-xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img
            src={AL_ANDALUS_LOGO_PATH}
            alt="Logo Al-Andalus"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain"
          />
          <h3 className="text-sm font-semibold text-[#0F172A]">Install Aplikasi</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 text-slate-400 hover:text-slate-700 rounded-xl"
          aria-label="Tutup"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {isIOS ? (
        <div className="space-y-3 text-xs text-slate-700">
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50">
            <Share className="w-4 h-4 text-[#065F46] shrink-0" />
            <span>Ketuk ikon <strong>Bagikan</strong> di bilah bawah Safari.</span>
          </div>
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-slate-50">
            <PlusSquare className="w-4 h-4 text-[#065F46] shrink-0" />
            <span>Pilih <strong>Tambah ke Layar Utama</strong> lalu tekan Tambah.</span>
          </div>
        </div>
      ) : (
        <div className="space-y-2 text-xs text-slate-700">
          <p className="p-3 rounded-xl bg-slate-50 leading-relaxed">
            Buka menu browser (⋮) lalu pilih <strong>Install aplikasi</strong> atau{' '}
            <strong>Tambahkan ke layar utama</strong> untuk membuka SIM Al-Andalus dalam tampilan penuh.
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={onClose}
        className="w-full py-2.5 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl transition-colors"
      >
        Selesai
      </button>
    </div>
  </div>
);
