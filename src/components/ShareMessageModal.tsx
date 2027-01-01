import React, { useState } from 'react';
import { Employee, LeaveRequest } from '../types';
import {
  formatWhatsAppUrl,
  generateFollowUpMessageText,
} from '../utils/messageShareHelper';
import {
  formatOfficialPdfFilename,
  generateOfficialLeavePDF,
  generateOfficialLeaveWord,
} from '../utils/pdfGenerator';
import { OfficialLetterPaper } from './OfficialFormModal';
import { hasValidSignature } from './SignaturePad';
import {
  MessageSquareShare,
  Copy,
  Check,
  ExternalLink,
  X,
  Smartphone,
  Download,
  FileText,
  Share2,
  Lock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface ShareMessageModalProps {
  request: LeaveRequest;
  employees: Employee[];
  initialTarget?: 'ATASAN LANGSUNG' | 'MUDIR UNIT';
  onClose: () => void;
}

export const ShareMessageModal: React.FC<ShareMessageModalProps> = ({
  request,
  employees,
  initialTarget,
  onClose,
}) => {
  const defaultTarget: 'ATASAN LANGSUNG' | 'MUDIR UNIT' =
    initialTarget ||
    (request.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR' ||
    request.statusPermohonan === 'DISETUJUI' ||
    request.statusPermohonan === 'DIARSIPKAN'
      ? 'MUDIR UNIT'
      : 'ATASAN LANGSUNG');

  const [targetRole, setTargetRole] = useState<'ATASAN LANGSUNG' | 'MUDIR UNIT'>(defaultTarget);
  const [copied, setCopied] = useState(false);

  const applicantEmp = employees.find((e) => e.idPegawai === request.idPegawai);
  const supervisorEmp = employees.find(
    (e) => e.idPegawai === applicantEmp?.idAtasanLangsung
  );
  const mudirEmp = employees.find(
    (e) => e.idPegawai === applicantEmp?.idMudirUnit
  );

  const activeRecipientEmp = targetRole === 'ATASAN LANGSUNG' ? supervisorEmp : mudirEmp;
  const [customPhone, setCustomPhone] = useState<string>(
    activeRecipientEmp?.nomorTelepon && activeRecipientEmp.nomorTelepon !== '-'
      ? activeRecipientEmp.nomorTelepon
      : ''
  );

  const handleSwitchTarget = (role: 'ATASAN LANGSUNG' | 'MUDIR UNIT') => {
    setTargetRole(role);
    const emp = role === 'ATASAN LANGSUNG' ? supervisorEmp : mudirEmp;
    setCustomPhone(emp?.nomorTelepon && emp.nomorTelepon !== '-' ? emp.nomorTelepon : '');
    setCopied(false);
  };

  const messageText = generateFollowUpMessageText(request, targetRole, activeRecipientEmp);

  const handleCopyMessage = () => {
    navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const hasPemohonSig = hasValidSignature(request.ttdPemohonUrl);
  const hasAtasanSig = hasValidSignature(request.ttdAtasanUrl);
  const hasMudirSig = hasValidSignature(request.ttdMudirUrl);

  const missingRequiredSignatureReason = !hasPemohonSig
    ? 'Surat ini belum ditandatangani oleh Pemohon. Lengkapi tanda tangan Pemohon terlebih dahulu sebelum dikirim ke WhatsApp.'
    : targetRole === 'MUDIR UNIT' && !hasAtasanSig
    ? 'Atasan Langsung belum membubuhkan tanda tangan pada surat ini. Kirim ke Atasan Langsung terlebih dahulu sebelum diteruskan ke Mudir Unit.'
    : null;

  const isSendLocked = Boolean(missingRequiredSignatureReason);

  const handleOpenWhatsApp = () => {
    if (isSendLocked) return;
    const url = formatWhatsAppUrl(customPhone, messageText);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleShareSignedPdfToWa = async () => {
    try {
      const blobUrl = generateOfficialLeavePDF(request, applicantEmp, 'bloburl');
      const res = await fetch(blobUrl);
      const blob = await res.blob();
      const pdfFile = new File([blob], formatOfficialPdfFilename(request), {
        type: 'application/pdf',
      });

      if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          title: `Surat Izin/Cuti ${request.namaPegawai}`,
          text: messageText,
          files: [pdfFile],
        });
        return;
      }
    } catch {
      // Fallback: download PDF and open WhatsApp
    }
    generateOfficialLeavePDF(request, applicantEmp, 'download');
    handleOpenWhatsApp();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] max-w-4xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        {/* Header Modal */}
        <div className="px-5 py-3.5 bg-white border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <MessageSquareShare className="w-5 h-5 text-[#065F46] shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Kirim WhatsApp &amp; Surat ({request.nomorPermohonan})
              </h3>
              <p className="text-xs text-[#475569]">
                Pratinjau surat resmi AIS-FRM-SEK.02.11 beserta tanda tangan terupdate.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-xl"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Modal Scrollable */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* 1. Pilih Tujuan Pesan: Atasan Langsung atau Mudir Unit */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3.5 rounded-xl border border-[#E2E8F0]">
            <div>
              <span className="font-semibold text-[#0F172A] block">Tujuan WhatsApp</span>
              <span className="text-[#475569]">
                Status: <strong className="text-[#065F46]">{request.statusPermohonan}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSwitchTarget('ATASAN LANGSUNG')}
                className={`px-3.5 py-2 rounded-xl font-semibold transition-colors ${
                  targetRole === 'ATASAN LANGSUNG'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-white text-slate-700 border border-[#E2E8F0] hover:bg-slate-50'
                }`}
              >
                1. Atasan Langsung
              </button>
              <button
                type="button"
                onClick={() => handleSwitchTarget('MUDIR UNIT')}
                className={`px-3.5 py-2 rounded-xl font-semibold transition-colors ${
                  targetRole === 'MUDIR UNIT'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-white text-slate-700 border border-[#E2E8F0] hover:bg-slate-50'
                }`}
              >
                2. Mudir Unit
              </button>
            </div>
          </div>

          {/* Checklist Status 3 Tanda Tangan */}
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800">Status Kelengkapan Tanda Tangan:</span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                    hasPemohonSig ? 'bg-emerald-100 text-[#065F46]' : 'bg-red-100 text-red-800'
                  }`}
                >
                  {hasPemohonSig ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  Pemohon {hasPemohonSig ? 'Sudah TTD' : 'Belum TTD'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                    hasAtasanSig ? 'bg-emerald-100 text-[#065F46]' : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {hasAtasanSig ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  Atasan {hasAtasanSig ? 'Sudah TTD' : 'Belum TTD'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded ${
                    hasMudirSig ? 'bg-emerald-100 text-[#065F46]' : 'bg-slate-100 text-[#475569]'
                  }`}
                >
                  {hasMudirSig ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  Mudir {hasMudirSig ? 'Sudah TTD' : 'Belum TTD'}
                </span>
              </div>
            </div>
            {missingRequiredSignatureReason && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-900 font-medium flex items-start gap-2">
                <Lock className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{missingRequiredSignatureReason}</span>
              </div>
            )}
            {hasPemohonSig && hasAtasanSig && hasMudirSig && (
              <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-[#065F46] font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                <span>
                  Semua tanda tangan sudah lengkap.{' '}
                  <strong className="font-semibold">
                    Silakan download surat izin &amp; upload di ESSA.
                  </strong>
                </span>
              </div>
            )}
          </div>

          {/* 2. Pratinjau Langsung Surat Resmi AIS-FRM-SEK.02.11 yang Sudah Ditandatangani */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#111b21]">
                📄 Pratinjau Surat Resmi yang Sudah Ditandatangani (AIS-FRM-SEK.02.11 - Kertas A4):
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => generateOfficialLeavePDF(request, applicantEmp, 'download')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#008069] hover:bg-[#006b57] rounded-xl"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Surat PDF (A4)
                </button>
                <button
                  type="button"
                  onClick={() => generateOfficialLeaveWord(request, applicantEmp)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-500 rounded-xl"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Unduh Word (.doc A4)
                </button>
              </div>
            </div>

            <div className="bg-slate-100 border border-[#E2E8F0] rounded-xl p-3 sm:p-4">
              <OfficialLetterPaper request={request} employee={applicantEmp} compact />
            </div>
          </div>

          {/* 3. Nomor WhatsApp Tujuan & Isi Pesan Pengantar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Pejabat Penerima ({targetRole})
              </label>
              <input
                type="text"
                readOnly
                value={
                  activeRecipientEmp
                    ? `${activeRecipientEmp.namaLengkap} (${activeRecipientEmp.jabatan})`
                    : `Pejabat ${targetRole} (${request.unit})`
                }
                className="w-full px-3 py-2 bg-slate-100 border border-[#E2E8F0] rounded-xl font-medium text-slate-800"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Nomor WhatsApp Tujuan (Opsional, contoh: 0812xxxx)
              </label>
              <div className="relative">
                <Smartphone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={customPhone}
                  onChange={(e) => setCustomPhone(e.target.value)}
                  placeholder="Kosongkan untuk memilih kontak di WA"
                  className="w-full pl-8 pr-3 py-2 border border-[#E2E8F0] rounded-xl font-mono"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Pesan Pengantar WhatsApp:
            </label>
            <textarea
              readOnly
              rows={8}
              value={messageText}
              className="w-full p-3 bg-slate-50 border border-[#E2E8F0] rounded-xl font-mono text-[11px] leading-relaxed text-slate-800"
            />
          </div>
        </div>

        {/* Footer Tombol Kirim */}
        <div className="px-5 py-3.5 bg-[#f0f2f5] border-t border-[#d1d7db] flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyMessage}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-[#E2E8F0] hover:bg-slate-100 rounded-xl transition-colors"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#065F46]" />
                Pesan Disalin
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                Salin Teks
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSendLocked}
            onClick={handleShareSignedPdfToWa}
            className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl transition-colors ${
              isSendLocked
                ? 'text-slate-400 bg-slate-200 border border-[#E2E8F0] cursor-not-allowed'
                : 'text-[#008069] bg-[#d9fdd3] border border-[#b7f0ad] hover:bg-[#b7f0ad]'
            }`}
          >
            {isSendLocked ? <Lock className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
            Lampirkan PDF Surat + Buka WA
          </button>

          {isSendLocked ? (
            <button
              type="button"
              disabled
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl text-slate-400 bg-slate-200 border border-[#E2E8F0] cursor-not-allowed"
            >
              <Lock className="w-4 h-4" />
              Terkunci (Belum Lengkap TTD)
            </button>
          ) : (
            <a
              href={formatWhatsAppUrl(customPhone, messageText)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-xl transition-colors text-white bg-[#25D366] hover:bg-[#1da851] shadow-2xs"
            >
              <ExternalLink className="w-4 h-4" />
              {`Kirim Pesan WA ke ${targetRole === 'ATASAN LANGSUNG' ? 'Atasan Langsung' : 'Mudir'}`}
            </a>
          )}
        </div>
      </div>
    </div>
  );
};
