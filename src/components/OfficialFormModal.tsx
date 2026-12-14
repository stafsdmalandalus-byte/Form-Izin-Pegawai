import React from 'react';
import { Employee, LeaveRequest } from '../types';
import { Download, Printer, X, FileCheck2, FileText, CheckCircle2, Clock } from 'lucide-react';
import {
  AL_ANDALUS_LOGO_PATH,
  formatDayAndDateParts,
  formatOfficialPdfFilename,
  generateOfficialLeavePDF,
  generateOfficialLeaveWord,
} from '../utils/pdfGenerator';
import { hasValidSignature } from './SignaturePad';

interface OfficialFormModalProps {
  request: LeaveRequest;
  employee?: Employee;
  onClose: () => void;
}

/**
 * Komponen Kertas Surat Resmi AIS-FRM-SEK.02.11 (100% identik dengan dokumen asli)
 */
export const OfficialLetterPaper: React.FC<{
  request: LeaveRequest;
  employee?: Employee;
  compact?: boolean;
}> = ({ request, compact = false }) => {
  const bidangBagianText = [request.bidang, request.bagian].filter(Boolean).join(' / ');
  const startParts = formatDayAndDateParts(request.tanggalMulai);
  const endParts = formatDayAndDateParts(request.tanggalSelesai || request.tanggalMulai);
  const alasanFullText = [
    request.kategoriKeperluan ? `[${request.kategoriKeperluan}]` : '',
    request.alasan,
  ]
    .filter(Boolean)
    .join(' — ');

  const hasPemohonSig = hasValidSignature(request.ttdPemohonUrl);
  const hasAtasanSig = hasValidSignature(request.ttdAtasanUrl);
  const hasMudirSig = hasValidSignature(request.ttdMudirUrl);

  return (
    <div
      className={`bg-white text-black font-['Times_New_Roman',_Times,_serif] border border-slate-300 shadow-xs mx-auto w-full ${
        compact ? 'p-4 sm:p-5 text-xs' : 'max-w-[210mm] p-6 sm:p-10 text-sm'
      }`}
    >
      {/* 1. KOP SURAT RESMI AIS-FRM-SEK.02.11 */}
      <table className="w-full border-collapse border-[1.5px] border-black text-black">
        <tbody>
          <tr>
            <td
              colSpan={1}
              className="border border-black w-[26%] py-3 px-2 text-center align-middle"
            >
              <img
                src={AL_ANDALUS_LOGO_PATH}
                alt="Logo Pesantren Islam Internasional Al-Andalus"
                className={`${
                  compact ? 'h-16' : 'h-24'
                } w-auto mx-auto object-contain select-none`}
              />
            </td>
            <td
              colSpan={3}
              className="border border-black w-[74%] py-3 px-4 text-center align-middle"
            >
              <div
                className={`${
                  compact ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                } font-bold tracking-wide uppercase leading-snug`}
              >
                PESANTREN ISLAM INTERNASIONAL AL-ANDALUS
              </div>
              <div
                className={`${
                  compact ? 'text-xs' : 'text-sm sm:text-[15px]'
                } font-bold uppercase mt-1 leading-snug`}
              >
                DOKUMEN INFORMASI – FORM (FRM)
              </div>
              <div
                className={`${
                  compact ? 'text-sm sm:text-base' : 'text-base sm:text-xl'
                } font-extrabold uppercase mt-1 leading-tight`}
              >
                PERMOHONAN IJIN - CUTI
              </div>
            </td>
          </tr>
          <tr className={`${compact ? 'text-[10px]' : 'text-xs'} text-center`}>
            <td className="border border-black py-1.5 px-2 w-[26%]">
              Kode : AIS-FRM-SEK.02.11
            </td>
            <td className="border border-black py-1.5 px-2 w-[23%]">
              Terbit/Revisi : <strong>A/1</strong>
            </td>
            <td className="border border-black py-1.5 px-2 w-[29%]">
              Tanggal Terbit : <span className="text-red-600 font-medium">26 Desember 2025</span>
            </td>
            <td className="border border-black py-1.5 px-2 w-[22%]">
              Halaman : <strong>1 dari 1</strong>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 2. KOTAK UTAMA ISI FORMULIR PERMOHONAN IJIN - CUTI */}
      <div className="border-[1.5px] border-black mt-5 p-4 sm:p-6 space-y-3.5">
        <div className="flex items-baseline gap-2">
          <span className={`${compact ? 'w-32' : 'w-44'} shrink-0`}>Nama</span>
          <span>:</span>
          <div className="flex-1 border-b border-dotted border-black pb-0.5 font-semibold px-1">
            {request.namaPegawai}
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span className={`${compact ? 'w-32' : 'w-44'} shrink-0`}>Bidang/Bagian</span>
          <span>:</span>
          <div className="flex-1 border-b border-dotted border-black pb-0.5 px-1">
            {bidangBagianText}
          </div>
        </div>

        <div className="flex items-baseline gap-2">
          <span className={`${compact ? 'w-32' : 'w-44'} shrink-0`}>Hari/Tanggal Cuti/Ijin</span>
          <span>:</span>
          <div className="flex-1 flex flex-wrap items-baseline gap-1.5">
            <span className="border-b border-dotted border-black px-2 font-semibold">
              {startParts.hari}
            </span>
            <span>/</span>
            <span className="border-b border-dotted border-black px-1.5 font-mono font-semibold">
              {startParts.dd}
            </span>
            <span>-</span>
            <span className="border-b border-dotted border-black px-1.5 font-mono font-semibold">
              {startParts.mm}
            </span>
            <span>-</span>
            <span className="border-b border-dotted border-black px-2 font-mono font-semibold">
              {startParts.yyyy}
            </span>
            <span className="px-1.5">s/d</span>
            <span className="border-b border-dotted border-black px-2 font-semibold">
              {endParts.hari}
            </span>
            <span>/</span>
            <span className="border-b border-dotted border-black px-1.5 font-mono font-semibold">
              {endParts.dd}
            </span>
            <span>-</span>
            <span className="border-b border-dotted border-black px-1.5 font-mono font-semibold">
              {endParts.mm}
            </span>
            <span>-</span>
            <span className="border-b border-dotted border-black px-2 font-mono font-semibold">
              {endParts.yyyy}
            </span>
          </div>
        </div>

        <div className="flex items-start gap-2">
          <span className={`${compact ? 'w-32' : 'w-44'} shrink-0 pt-0.5`}>Alasan Cuti/Ijin</span>
          <span className="pt-0.5">:</span>
          <div className="flex-1 space-y-3">
            <div className="border-b border-dotted border-black pb-0.5 px-1 min-h-[22px]">
              {alasanFullText}
            </div>
            <div className="border-b border-dotted border-black pb-0.5 px-1 min-h-[18px]">
              {request.keteranganTambahan && request.keteranganTambahan !== '-'
                ? `Keterangan: ${request.keteranganTambahan}`
                : '\u00A0'}
            </div>
            <div className="border-b border-dotted border-black pb-0.5 px-1 min-h-[18px]">
              &nbsp;
            </div>
          </div>
        </div>

        {/* 3 Kolom Tanda Tangan: Pemohon, Mengetahui, Menyetujui */}
        <div className="grid grid-cols-3 gap-2 pt-6 pb-2 text-center">
          <div className="flex flex-col items-center justify-between">
            <div>Pemohon,</div>
            <div className="h-20 flex items-center justify-center my-1">
              {hasPemohonSig ? (
                <img
                  src={request.ttdPemohonUrl}
                  alt="Tanda Tangan Pemohon"
                  className="max-h-16 w-auto object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400 italic">
                  (Belum Ditandatangani)
                </span>
              )}
            </div>
            <div>
              ({' '}
              <span className="border-b border-dotted border-black px-2 font-semibold">
                {request.namaPegawai || '...........................'}
              </span>{' '}
              )
            </div>
          </div>

          <div className="flex flex-col items-center justify-between">
            <div>Mengetahui,</div>
            <div className="h-20 flex items-center justify-center my-1">
              {hasAtasanSig ? (
                <img
                  src={request.ttdAtasanUrl}
                  alt="Tanda Tangan Atasan Langsung"
                  className="max-h-16 w-auto object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400 italic">
                  ({request.statusAtasan})
                </span>
              )}
            </div>
            <div>
              ({' '}
              <span className="border-b border-dotted border-black px-2 font-semibold">
                {request.statusAtasan === 'DISETUJUI' || hasAtasanSig
                  ? request.namaAtasan || '...........................'
                  : '...........................'}
              </span>{' '}
              )
            </div>
          </div>

          <div className="flex flex-col items-center justify-between">
            <div>Menyetujui,</div>
            <div className="h-20 flex items-center justify-center my-1">
              {hasMudirSig ? (
                <img
                  src={request.ttdMudirUrl}
                  alt="Tanda Tangan Mudir Unit"
                  className="max-h-16 w-auto object-contain"
                />
              ) : (
                <span className="text-[11px] text-slate-400 italic">
                  ({request.statusMudir})
                </span>
              )}
            </div>
            <div>
              ({' '}
              <span className="border-b border-dotted border-black px-2 font-semibold">
                {request.statusMudir === 'DISETUJUI' || hasMudirSig
                  ? request.namaMudir || '...........................'
                  : '...........................'}
              </span>{' '}
              )
            </div>
          </div>
        </div>

        <div className="pt-2 text-xs sm:text-sm">
          Note : <strong>Formulir permohonan cuti harus diisi dengan lengkap</strong>
        </div>
      </div>
    </div>
  );
};

export const OfficialFormModal: React.FC<OfficialFormModalProps> = ({
  request,
  employee,
  onClose,
}) => {
  const fileName = formatOfficialPdfFilename(request);
  const hasPemohonSig = hasValidSignature(request.ttdPemohonUrl);
  const hasAtasanSig = hasValidSignature(request.ttdAtasanUrl);
  const hasMudirSig = hasValidSignature(request.ttdMudirUrl);

  const handleDownloadPdf = () => {
    generateOfficialLeavePDF(request, employee, 'download');
  };

  const handleDownloadWord = () => {
    generateOfficialLeaveWord(request, employee);
  };

  const handlePrint = () => {
    const blobUrl = generateOfficialLeavePDF(request, employee, 'bloburl');
    const iframe = document.createElement('iframe');
    iframe.style.display = 'none';
    iframe.src = blobUrl;
    document.body.appendChild(iframe);
    iframe.onload = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    };
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-xl overflow-hidden">
        {/* Top Action Bar Minimalis */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-white border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileCheck2 className="w-5 h-5 text-emerald-700 shrink-0" />
            <div className="truncate">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                {request.nomorPermohonan} — {request.namaPegawai}
              </h3>
              <p className="text-xs text-slate-500 truncate">{fileName}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh PDF
            </button>
            <button
              type="button"
              onClick={handleDownloadWord}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FileText className="w-3.5 h-3.5" />
              Word
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Cetak
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Tutup pratinjau"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strip Status Update Tanda Tangan */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="flex items-center gap-2">
            {hasPemohonSig ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">
                Pemohon: {hasPemohonSig ? 'Sudah TTD' : 'Belum TTD'}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {request.namaPegawai}
                {request.waktuTtdPemohon ? ` · ${request.waktuTtdPemohon}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasAtasanSig ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">
                Atasan: {hasAtasanSig ? 'Sudah TTD' : request.statusAtasan}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {request.namaAtasan || 'Menunggu Atasan Langsung'}
                {request.waktuTtdAtasan ? ` · ${request.waktuTtdAtasan}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasMudirSig ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-slate-400 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 truncate">
                Mudir: {hasMudirSig ? 'Sudah TTD' : request.statusMudir}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {request.namaMudir || 'Menunggu Mudir Unit'}
                {request.waktuTtdMudir ? ` · ${request.waktuTtdMudir}` : ''}
              </div>
            </div>
          </div>
        </div>

        {hasPemohonSig && hasAtasanSig && hasMudirSig && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-emerald-950">
            <div className="flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Semua tanda tangan sudah lengkap.{' '}
                <strong className="font-semibold">
                  Silakan download surat izin &amp; upload di ESSA.
                </strong>
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <Download className="w-3.5 h-3.5" />
              Download Surat Izin (PDF)
            </button>
          </div>
        )}

        {/* Document Paper Viewport */}
        <div className="flex-1 overflow-auto bg-slate-100 p-3 sm:p-6">
          <div className="min-w-[640px] max-w-[210mm] mx-auto">
            <OfficialLetterPaper request={request} employee={employee} />
          </div>
        </div>
      </div>
    </div>
  );
};
