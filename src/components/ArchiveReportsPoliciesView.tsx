import React, { useState, useMemo } from 'react';
import { LeavePolicy, LeaveRequest, UserAccount } from '../types';
import {
  ARSIP_IZIN_ISO_FOLDER_NAME,
  ARSIP_IZIN_ISO_FOLDER_URL,
  FullDatabaseStore,
  getPesantrenHolidays,
  getTimestamp,
  getVisibleLeaveRequests,
  isRequestOwnedByUser,
  normalizeUserRole,
  recordActivity,
  resolveClearArchiveUrl,
  saveDatabase,
  savePesantrenHolidays,
  uploadPdfToGasDriveFolder,
  validatePermission,
} from '../services/databaseService';
import {
  exportLeavePoliciesToExcel,
  exportLeaveReportToExcel,
} from '../utils/excelHelper';
import {
  formatOfficialPdfFilename,
  generateOfficialLeavePDF,
  generateOfficialLeaveWord,
} from '../utils/pdfGenerator';
import { hasValidSignature } from './SignaturePad';
import { jsPDF } from 'jspdf';
import {
  Search,
  Eye,
  Download,
  FileSpreadsheet,
  Edit3,
  FileText,
  FolderOpen,
  ExternalLink,
  Copy,
  CheckCheck,
  CalendarPlus,
  Trash2,
  UploadCloud,
  Loader2,
  CheckCircle2,
  Clock,
} from 'lucide-react';

interface ArchiveReportsPoliciesViewProps {
  mode: 'arsip' | 'laporan' | 'ketentuan';
  store: FullDatabaseStore;
  currentUser: UserAccount;
  onStoreUpdate: (next: FullDatabaseStore) => void;
  onPreviewOfficialPdf: (req: LeaveRequest) => void;
  onDeleteRequest?: (req: LeaveRequest) => void;
}

export const ArchiveReportsPoliciesView: React.FC<ArchiveReportsPoliciesViewProps> = ({
  mode,
  store,
  currentUser,
  onStoreUpdate,
  onPreviewOfficialPdf,
  onDeleteRequest,
}) => {
  const [searchNameOrNo, setSearchNameOrNo] = useState('');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate] = useState('');
  const [filterBidang, setFilterBidang] = useState('SEMUA');
  const [filterUnit] = useState('SEMUA');
  const [filterKategori, setFilterKategori] = useState('SEMUA');
  const [filterStatus, setFilterStatus] = useState('SEMUA');
  const [copiedUrlId, setCopiedUrlId] = useState<string | null>(null);
  const [uploadingReqId, setUploadingReqId] = useState<string | null>(null);
  const [driveUploadFeedback, setDriveUploadFeedback] = useState<string | null>(null);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayLabel, setNewHolidayLabel] = useState('');

  const [editingPolicy, setEditingPolicy] = useState<LeavePolicy | null>(null);
  const [policyNoteMessage, setPolicyNoteMessage] = useState<string | null>(null);

  const normalizedRole = normalizeUserRole(currentUser.role);
  const isAdminSdm =
    normalizedRole === 'ADMIN SDM' || normalizedRole === 'SUPER ADMIN';

  const pesantrenHolidays = useMemo(() => getPesantrenHolidays(store), [store]);

  const handleAddPesantrenHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdminSdm || !newHolidayDate || !newHolidayLabel.trim()) return;
    const filtered = pesantrenHolidays.filter((h) => h.tanggal !== newHolidayDate);
    const nextHolidays = [
      ...filtered,
      { tanggal: newHolidayDate, keterangan: newHolidayLabel.trim() },
    ];
    const nextStore = savePesantrenHolidays(store, nextHolidays, currentUser);
    onStoreUpdate(nextStore);
    setNewHolidayDate('');
    setNewHolidayLabel('');
    setPolicyNoteMessage(
      `Tanggal libur pesantren (${newHolidayDate} — ${newHolidayLabel.trim()}) berhasil disimpan.`
    );
  };

  const handleDeletePesantrenHoliday = (tanggal: string) => {
    if (!isAdminSdm) return;
    const nextHolidays = pesantrenHolidays.filter((h) => h.tanggal !== tanggal);
    const nextStore = savePesantrenHolidays(store, nextHolidays, currentUser);
    onStoreUpdate(nextStore);
  };

  const handleUploadSinglePdfToDrive = async (req: LeaveRequest) => {
    setUploadingReqId(req.idPermohonan);
    setDriveUploadFeedback(null);
    try {
      const emp = store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai);
      const pdfFileName = formatOfficialPdfFilename(req);
      const pdfBase64 = generateOfficialLeavePDF(req, emp, 'base64');
      const res = await uploadPdfToGasDriveFolder(store, req, pdfBase64, pdfFileName);
      onStoreUpdate(res.updatedStore);
      setDriveUploadFeedback(res.message);
    } finally {
      setUploadingReqId(null);
    }
  };

  const handleCopyUrl = (url: string, idKey: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedUrlId(idKey);
    setTimeout(() => {
      setCopiedUrlId((prev) => (prev === idKey ? null : prev));
    }, 2000);
  };

  const visibleRequests = useMemo(() => {
    const base = getVisibleLeaveRequests(store, currentUser);
    if (mode === 'arsip' && !isAdminSdm) {
      return (store.PERMOHONAN || []).filter((r) =>
        isRequestOwnedByUser(r, currentUser, store)
      );
    }
    return base;
  }, [store, currentUser, mode, isAdminSdm]);

  const filteredRequests = useMemo(() => {
    return visibleRequests.filter((r) => {
      const q = searchNameOrNo.toLowerCase();
      const matchQuery =
        !q ||
        r.namaPegawai.toLowerCase().includes(q) ||
        r.nomorPermohonan.toLowerCase().includes(q) ||
        r.kategoriKeperluan.toLowerCase().includes(q);
      const matchStart = !filterStartDate || r.tanggalMulai >= filterStartDate;
      const matchEnd = !filterEndDate || r.tanggalSelesai <= filterEndDate;
      const matchBidang = filterBidang === 'SEMUA' || r.bidang === filterBidang;
      const matchUnit = filterUnit === 'SEMUA' || r.unit === filterUnit;
      const matchKat = filterKategori === 'SEMUA' || r.kategoriKeperluan === filterKategori;
      const matchStatus = filterStatus === 'SEMUA' || r.statusPermohonan === filterStatus;
      return (
        matchQuery &&
        matchStart &&
        matchEnd &&
        matchBidang &&
        matchUnit &&
        matchKat &&
        matchStatus
      );
    });
  }, [
    visibleRequests,
    searchNameOrNo,
    filterStartDate,
    filterEndDate,
    filterBidang,
    filterUnit,
    filterKategori,
    filterStatus,
  ]);

  const bidangOptions = Array.from(new Set(store.MASTER_PEGAWAI.map((e) => e.bidang))).filter(
    Boolean
  );

  const handleExportReportToPdf = () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFont('times', 'bold');
    doc.setFontSize(13);
    doc.text(
      'LAPORAN DAN REKAPITULASI PERMOHONAN IZIN DAN CUTI PEGAWAI',
      148.5,
      14,
      { align: 'center' }
    );
    doc.setFontSize(10);
    doc.text(
      'PESANTREN ISLAM INTERNASIONAL AL-ANDALUS — DIVISI SDM & PENJAMINAN MUTU',
      148.5,
      20,
      { align: 'center' }
    );
    doc.setFontSize(8.5);
    doc.setFont('times', 'normal');
    doc.text(
      `Folder Arsip Izin ISO: ${ARSIP_IZIN_ISO_FOLDER_URL}`,
      148.5,
      25,
      { align: 'center' }
    );

    let y = 32;
    doc.setFont('times', 'bold');
    doc.setFontSize(7.5);
    const cols = [
      { label: 'No. Permohonan', x: 10 },
      { label: 'Nama Pegawai', x: 40 },
      { label: 'NIP', x: 76 },
      { label: 'Bidang/Bagian', x: 104 },
      { label: 'Jenis & Kategori', x: 140 },
      { label: 'Mulai - Selesai', x: 184 },
      { label: 'Hari', x: 215 },
      { label: 'Status', x: 230 },
      { label: 'Folder Arsip ISO', x: 262 },
    ];
    cols.forEach((c) => doc.text(c.label, c.x, y));
    doc.line(10, y + 2, 287, y + 2);
    y += 7;

    doc.setFont('times', 'normal');
    filteredRequests.forEach((r) => {
      if (y > 190) {
        doc.addPage();
        y = 20;
      }
      doc.text(r.nomorPermohonan, 10, y);
      doc.text(r.namaPegawai.slice(0, 20), 40, y);
      doc.text(r.nip || '-', 76, y);
      doc.text(`${r.bidang}/${r.bagian}`.slice(0, 20), 104, y);
      doc.text(`${r.jenisPermohonan}: ${r.kategoriKeperluan}`.slice(0, 25), 140, y);
      doc.text(`${r.tanggalMulai} - ${r.tanggalSelesai}`, 184, y);
      doc.text(String(r.jumlahHari).slice(0, 8), 215, y);
      doc.text(r.statusPermohonan.slice(0, 18), 230, y);
      doc.text(ARSIP_IZIN_ISO_FOLDER_NAME, 262, y);
      y += 6;
    });

    doc.save(`Laporan_Rekapitulasi_Izin_Cuti_AlAndalus_${new Date().toISOString().slice(0, 10)}.pdf`);
  };

  const handleSavePolicyNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPolicy) return;
    const perm = validatePermission(currentUser, ['ADMIN SDM', 'SUPER ADMIN']);
    if (!perm.valid) return;

    const updatedStore = { ...store };
    const ts = getTimestamp();
    updatedStore.KETENTUAN_IZIN_CUTI = updatedStore.KETENTUAN_IZIN_CUTI.map((p) =>
      p.idKategori === editingPolicy.idKategori ? { ...editingPolicy, tanggalDiperbarui: ts } : p
    );

    recordActivity(
      updatedStore,
      currentUser,
      'UPDATE_KETENTUAN_IZIN_CUTI',
      'KETENTUAN_IZIN_CUTI',
      editingPolicy.idKategori,
      `Memperbarui catatan/status kebijakan: ${editingPolicy.namaKeperluan}`
    );

    saveDatabase(updatedStore);
    onStoreUpdate(updatedStore);
    setEditingPolicy(null);
    setPolicyNoteMessage(
      `Ketentuan "${editingPolicy.namaKeperluan}" berhasil diperbarui.`
    );
  };

  // ===========================================================================
  // MODE 1: KETENTUAN RESMI IZIN & CUTI PEGAWAI
  // ===========================================================================
  if (mode === 'ketentuan') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight">
              Ketentuan Izin &amp; Cuti
            </h1>
          </div>
          <button
            type="button"
            onClick={() => exportLeavePoliciesToExcel(store.KETENTUAN_IZIN_CUTI)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Unduh Excel (.xlsx)
          </button>
        </div>

        {policyNoteMessage && (
          <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#065F46] text-xs flex items-center justify-between gap-3">
            <span>{policyNoteMessage}</span>
            <button
              type="button"
              onClick={() => setPolicyNoteMessage(null)}
              className="font-semibold text-[#065F46] underline shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {editingPolicy && (
          <form
            onSubmit={handleSavePolicyNote}
            className="bg-white border border-[#065F46] rounded-xl p-4 sm:p-5 space-y-4"
          >
            <h3 className="text-sm font-semibold text-[#0F172A]">
              Kelola Kebijakan — {editingPolicy.idKategori}
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Keperluan</label>
                <input
                  type="text"
                  readOnly
                  value={editingPolicy.namaKeperluan}
                  className="w-full px-3 py-2 bg-slate-50 border border-[#E2E8F0] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Durasi Resmi</label>
                <input
                  type="text"
                  readOnly
                  value={editingPolicy.durasi}
                  className="w-full px-3 py-2 bg-slate-50 border border-[#E2E8F0] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Pengajuan Minimal</label>
                <input
                  type="text"
                  readOnly
                  value={editingPolicy.minimalPengajuan}
                  className="w-full px-3 py-2 bg-slate-50 border border-[#E2E8F0] rounded-xl"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="md:col-span-3">
                <label className="block font-medium text-slate-700 mb-1">Keterangan</label>
                <input
                  type="text"
                  value={editingPolicy.keterangan}
                  onChange={(e) =>
                    setEditingPolicy({ ...editingPolicy, keterangan: e.target.value })
                  }
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-xl"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Status</label>
                <select
                  value={editingPolicy.statusAktif}
                  onChange={(e) =>
                    setEditingPolicy({
                      ...editingPolicy,
                      statusAktif: e.target.value as 'Aktif' | 'Nonaktif',
                    })
                  }
                  className="w-full px-3 py-2 border border-[#E2E8F0] rounded-xl bg-white"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Nonaktif">Nonaktif</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPolicy(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl"
              >
                Simpan
              </button>
            </div>
          </form>
        )}

        {/* Mobile Cards */}
        <div className="md:hidden space-y-2.5">
          {store.KETENTUAN_IZIN_CUTI.map((pol, index) => (
            <div
              key={pol.idKategori}
              className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 space-y-2 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] text-[#475569]">
                    #{index + 1} · {pol.idKategori}
                  </span>
                  <h3 className="font-semibold text-[#0F172A] text-sm mt-0.5">
                    {pol.namaKeperluan}
                  </h3>
                </div>
                {isAdminSdm && (
                  <button
                    type="button"
                    onClick={() => setEditingPolicy(pol)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-[#E2E8F0] rounded-xl shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Edit
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                <div>
                  <span className="text-[10px] text-[#475569] block">Durasi</span>
                  <strong className="text-[#065F46]">{pol.durasi}</strong>
                </div>
                <div>
                  <span className="text-[10px] text-[#475569] block">Minimal Pengajuan</span>
                  <strong className="text-slate-800">{pol.minimalPengajuan}</strong>
                </div>
              </div>
              <p className="text-[#475569] leading-relaxed">{pol.keterangan}</p>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[#475569] font-semibold">
                <th className="py-3 px-4 w-12">No</th>
                <th className="py-3 px-4">Keperluan Izin/Cuti</th>
                <th className="py-3 px-4">Durasi</th>
                <th className="py-3 px-4">Pengajuan Minimal</th>
                <th className="py-3 px-4">Keterangan</th>
                {isAdminSdm && <th className="py-3 px-4 text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {store.KETENTUAN_IZIN_CUTI.map((pol, index) => (
                <tr key={pol.idKategori} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono text-[#475569] tabular-nums">{index + 1}</td>
                  <td className="py-3 px-4 font-semibold text-[#0F172A]">{pol.namaKeperluan}</td>
                  <td className="py-3 px-4 font-semibold text-[#065F46]">{pol.durasi}</td>
                  <td className="py-3 px-4 text-slate-700">{pol.minimalPengajuan}</td>
                  <td className="py-3 px-4 text-[#475569]">{pol.keterangan}</td>
                  {isAdminSdm && (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setEditingPolicy(pol)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Kalender Libur Resmi Pesantren */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0F172A]">
                Daftar Hari Libur Resmi Pesantren ({pesantrenHolidays.length})
              </h3>
              <p className="text-xs text-[#475569] mt-0.5">
                Tanggal berikut otomatis dikecualikan agar tidak memotong kuota cuti tahunan 12 hari.
              </p>
            </div>
          </div>

          {isAdminSdm && (
            <form
              onSubmit={handleAddPesantrenHoliday}
              className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs"
            >
              <div className="sm:col-span-4">
                <label className="block font-medium text-slate-700 mb-1">Tanggal Libur</label>
                <input
                  type="date"
                  required
                  value={newHolidayDate}
                  onChange={(e) => setNewHolidayDate(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block font-medium text-slate-700 mb-1">Keterangan</label>
                <input
                  type="text"
                  required
                  value={newHolidayLabel}
                  onChange={(e) => setNewHolidayLabel(e.target.value)}
                  placeholder="Contoh: Libur Idul Fitri..."
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="submit"
                  className="w-full py-2 px-3 bg-[#065F46] hover:bg-[#047857] text-white font-semibold rounded-xl inline-flex items-center justify-center gap-1.5"
                >
                  <CalendarPlus className="w-4 h-4" />
                  Tambah
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {pesantrenHolidays.map((h) => (
              <div
                key={h.tanggal}
                className="p-3 rounded-xl bg-slate-50 border border-[#E2E8F0] flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-[#065F46]">{h.tanggal}</div>
                  <div className="text-slate-800 truncate">{h.keterangan}</div>
                </div>
                {isAdminSdm && (
                  <button
                    type="button"
                    onClick={() => handleDeletePesantrenHoliday(h.tanggal)}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-xl shrink-0"
                    title="Hapus tanggal libur"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ===========================================================================
  // MODE 2 & 3: ARSIP PDF (SEMUA SURAT + UPDATE TTD) & LAPORAN SDM
  // ===========================================================================
  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight">
            {mode === 'arsip'
              ? isAdminSdm
                ? `Arsip Semua Surat & Update TTD (${visibleRequests.length})`
                : `Arsip Surat Saya (${visibleRequests.length})`
              : 'Laporan & Rekapitulasi Izin / Cuti'}
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            {mode === 'arsip'
              ? `Folder Google Drive terpusat: ${ARSIP_IZIN_ISO_FOLDER_NAME} · AIS-FRM-SEK.02.11`
              : 'Rekapitulasi lengkap permohonan izin/cuti pegawai siap ekspor Excel dan PDF.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'laporan' && (
            <>
              <button
                type="button"
                onClick={() => exportLeaveReportToExcel(filteredRequests, store.MASTER_PEGAWAI)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl whitespace-nowrap transition-colors"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#065F46]" />
                Ekspor Excel
              </button>
              <button
                type="button"
                onClick={handleExportReportToPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4" />
                Ekspor PDF
              </button>
            </>
          )}
          <a
            href={ARSIP_IZIN_ISO_FOLDER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl whitespace-nowrap transition-colors"
          >
            <FolderOpen className="w-4 h-4" />
            Folder Drive
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>

      {driveUploadFeedback && (
        <div className="px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[#065F46] text-xs flex items-center justify-between gap-3">
          <span>{driveUploadFeedback}</span>
          <button
            type="button"
            onClick={() => setDriveUploadFeedback(null)}
            className="font-semibold text-[#065F46] underline shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Filter Bar Minimalis */}
      <div
        className={`bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-3.5 grid grid-cols-1 sm:grid-cols-2 ${
          isAdminSdm ? 'lg:grid-cols-6' : 'lg:grid-cols-5'
        } gap-2.5 text-xs`}
      >
        <div className="sm:col-span-2 lg:col-span-2">
          <label className="block text-[11px] font-medium text-[#475569] mb-1">
            Cari Nama / Nomor Surat
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchNameOrNo}
              onChange={(e) => setSearchNameOrNo(e.target.value)}
              placeholder="Nama pegawai atau AIS-IZC-..."
              className="w-full pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] focus:outline-none focus:ring-2 focus:ring-[#065F46]"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#475569] mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={filterStartDate}
            onChange={(e) => setFilterStartDate(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono"
          />
        </div>

        {isAdminSdm && (
          <div>
            <label className="block text-[11px] font-medium text-[#475569] mb-1">Bidang</label>
            <select
              value={filterBidang}
              onChange={(e) => setFilterBidang(e.target.value)}
              className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
            >
              <option value="SEMUA">Semua Bidang</option>
              {bidangOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-[#475569] mb-1">Kategori</label>
          <select
            value={filterKategori}
            onChange={(e) => setFilterKategori(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
          >
            <option value="SEMUA">Semua Kategori</option>
            {store.KETENTUAN_IZIN_CUTI.map((k) => (
              <option key={k.idKategori} value={k.namaKeperluan}>
                {k.namaKeperluan}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-[#475569] mb-1">Status</label>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
          >
            <option value="SEMUA">Semua Status</option>
            <option value="DISETUJUI">DISETUJUI</option>
            <option value="DIARSIPKAN">DIARSIPKAN</option>
            <option value="MENUNGGU PERSETUJUAN ATASAN">MENUNGGU ATASAN</option>
            <option value="MENUNGGU PERSETUJUAN MUDIR">MENUNGGU MUDIR</option>
            <option value="PERLU REVISI ATASAN">REVISI ATASAN</option>
            <option value="DITOLAK ATASAN">DITOLAK ATASAN</option>
            <option value="DITOLAK MUDIR">DITOLAK MUDIR</option>
          </select>
        </div>
      </div>

      {/* MOBILE VIEW (< 768px) */}
      <div className="md:hidden space-y-3">
        {filteredRequests.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-8 text-center text-xs text-[#475569]">
            Tidak ada dokumen yang sesuai dengan filter pencarian.
          </div>
        ) : (
          filteredRequests.map((req) => {
            const emp = store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai);
            const clearDriveUrl = resolveClearArchiveUrl(req.urlPdf);
            const hasPemohonSig = hasValidSignature(req.ttdPemohonUrl);
            const hasAtasanSig = hasValidSignature(req.ttdAtasanUrl);
            const hasMudirSig = hasValidSignature(req.ttdMudirUrl);

            return (
              <div
                key={req.idPermohonan}
                className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-4 space-y-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div>
                    <span className="font-mono font-semibold text-[#065F46] text-xs">
                      {req.nomorPermohonan}
                    </span>
                    <h3 className="font-semibold text-[#0F172A] text-sm mt-0.5">{req.namaPegawai}</h3>
                    <p className="text-[11px] text-[#475569]">
                      {req.bidang} / {req.unit}
                    </p>
                  </div>
                  <span className="font-semibold text-[11px] text-slate-700 text-right">
                    {req.statusPermohonan}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[11px] text-[#475569] block">Keperluan</span>
                    <strong className="text-[#0F172A]">{req.jenisPermohonan}</strong> — {req.kategoriKeperluan}
                  </div>
                  <div>
                    <span className="text-[11px] text-[#475569] block">Tanggal</span>
                    <span className="font-mono text-[#0F172A]">
                      {req.tanggalMulai} s/d {req.tanggalSelesai} ({req.jumlahHari})
                    </span>
                  </div>
                </div>

                {/* Status Update 3 TTD */}
                <div className="grid grid-cols-3 gap-1.5 bg-slate-50 p-2 rounded-xl border border-slate-100 text-[10px]">
                  <div className="text-center">
                    <div className="font-semibold text-slate-700">Pemohon</div>
                    {hasPemohonSig ? (
                      <img src={req.ttdPemohonUrl} alt="TTD Pemohon" className="h-7 mx-auto object-contain mt-1 bg-white rounded border border-[#E2E8F0] px-1" />
                    ) : (
                      <div className="text-slate-400 mt-1">Belum</div>
                    )}
                  </div>
                  <div className="text-center">
                    <div className="font-semibold text-slate-700">Atasan</div>
                    {hasAtasanSig ? (
                      <img src={req.ttdAtasanUrl} alt="TTD Atasan" className="h-7 mx-auto object-contain mt-1 bg-white rounded border border-[#E2E8F0] px-1" />
                    ) : (
                      <div className="text-[#D97706] mt-1">{req.statusAtasan}</div>
                    )}
                  </div>
                  <div className="text-center">
                    <div className="font-semibold text-slate-700">Mudir</div>
                    {hasMudirSig ? (
                      <img src={req.ttdMudirUrl} alt="TTD Mudir" className="h-7 mx-auto object-contain mt-1 bg-white rounded border border-[#E2E8F0] px-1" />
                    ) : (
                      <div className="text-slate-400 mt-1">{req.statusMudir}</div>
                    )}
                  </div>
                </div>

                {hasPemohonSig && hasAtasanSig && hasMudirSig && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[#065F46] text-[11px] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                    <span>
                      Semua tanda tangan lengkap —{' '}
                      <strong className="font-semibold">
                        Silakan download surat izin &amp; upload di ESSA.
                      </strong>
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onPreviewOfficialPdf(req)}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-semibold text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Surat
                  </button>
                  <button
                    type="button"
                    onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                    className="flex-1 inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => generateOfficialLeaveWord(req, emp)}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Word
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUploadSinglePdfToDrive(req)}
                    disabled={uploadingReqId === req.idPermohonan}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-medium text-[#065F46] bg-emerald-50 border border-emerald-200 rounded-xl"
                  >
                    {uploadingReqId === req.idPermohonan ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    Drive
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(clearDriveUrl, req.idPermohonan)}
                    className="inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-medium text-[#475569] bg-slate-50 border border-[#E2E8F0] rounded-xl"
                  >
                    {copiedUrlId === req.idPermohonan ? (
                      <CheckCheck className="w-3.5 h-3.5 text-[#065F46]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  {isAdminSdm && onDeleteRequest && (
                    <button
                      type="button"
                      onClick={() => onDeleteRequest(req)}
                      className="inline-flex items-center justify-center gap-1 py-2 px-2.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-xl"
                      title="Hapus pengajuan dari aplikasi, database & Spreadsheet"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* DESKTOP TABLE (>= 768px) */}
      <div className="hidden md:block bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-[#E2E8F0] text-[#475569] font-semibold">
              <th className="py-3 px-3">Nomor &amp; Tanggal</th>
              <th className="py-3 px-3">Pegawai</th>
              <th className="py-3 px-3">Keperluan &amp; Durasi</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-3">Update Tanda Tangan (Live)</th>
              <th className="py-3 px-3 text-right">Dokumen &amp; Drive</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filteredRequests.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-8 text-center text-[#475569]">
                  Tidak ada data permohonan yang sesuai dengan filter pencarian.
                </td>
              </tr>
            ) : (
              filteredRequests.map((req) => {
                const emp = store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai);
                const clearDriveUrl = resolveClearArchiveUrl(req.urlPdf);
                const hasPemohonSig = hasValidSignature(req.ttdPemohonUrl);
                const hasAtasanSig = hasValidSignature(req.ttdAtasanUrl);
                const hasMudirSig = hasValidSignature(req.ttdMudirUrl);

                return (
                  <tr key={req.idPermohonan} className="hover:bg-slate-50/70 align-top">
                    <td className="py-3 px-3 font-mono font-semibold text-[#065F46] tabular-nums whitespace-nowrap">
                      {req.nomorPermohonan}
                      <div className="text-[11px] font-normal text-[#475569] mt-0.5">
                        {req.tanggalPengajuan}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-[#0F172A]">{req.namaPegawai}</div>
                      <div className="text-[11px] text-[#475569]">
                        {req.bidang} · {req.unit}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-800">
                        {req.jenisPermohonan} — {req.kategoriKeperluan}
                      </div>
                      <div className="text-[11px] font-mono text-[#475569] mt-0.5">
                        {req.tanggalMulai} s/d {req.tanggalSelesai} ({req.jumlahHari})
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div
                        className={`font-semibold ${
                          req.statusPermohonan === 'DISETUJUI' ||
                          req.statusPermohonan === 'DIARSIPKAN'
                            ? 'text-[#065F46]'
                            : req.statusPermohonan.includes('DITOLAK')
                            ? 'text-red-600'
                            : 'text-[#D97706]'
                        }`}
                      >
                        {req.statusPermohonan}
                      </div>
                    </td>
                    {/* Kolom Update Tanda Tangan Live */}
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <div className="flex flex-col items-center gap-0.5 w-16">
                          <span className="text-[10px] text-[#475569] inline-flex items-center gap-0.5">
                            {hasPemohonSig ? (
                              <CheckCircle2 className="w-3 h-3 text-[#065F46]" />
                            ) : (
                              <Clock className="w-3 h-3 text-slate-400" />
                            )}
                            Pemohon
                          </span>
                          {hasPemohonSig ? (
                            <img
                              src={req.ttdPemohonUrl}
                              alt="TTD Pemohon"
                              className="h-7 w-16 object-contain bg-white border border-[#E2E8F0] rounded px-0.5"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </div>
                        <div className="flex flex-col items-center gap-0.5 w-16">
                          <span className="text-[10px] text-[#475569] inline-flex items-center gap-0.5">
                            {hasAtasanSig ? (
                              <CheckCircle2 className="w-3 h-3 text-[#065F46]" />
                            ) : (
                              <Clock className="w-3 h-3 text-[#D97706]" />
                            )}
                            Atasan
                          </span>
                          {hasAtasanSig ? (
                            <img
                              src={req.ttdAtasanUrl}
                              alt="TTD Atasan"
                              title={req.namaAtasan || 'Atasan Langsung'}
                              className="h-7 w-16 object-contain bg-white border border-[#E2E8F0] rounded px-0.5"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </div>
                        <div className="flex flex-col items-center gap-0.5 w-16">
                          <span className="text-[10px] text-[#475569] inline-flex items-center gap-0.5">
                            {hasMudirSig ? (
                              <CheckCircle2 className="w-3 h-3 text-[#065F46]" />
                            ) : (
                              <Clock className="w-3 h-3 text-slate-400" />
                            )}
                            Mudir
                          </span>
                          {hasMudirSig ? (
                            <img
                              src={req.ttdMudirUrl}
                              alt="TTD Mudir"
                              title={req.namaMudir || 'Mudir Unit'}
                              className="h-7 w-16 object-contain bg-white border border-[#E2E8F0] rounded px-0.5"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </div>
                      </div>
                      {hasPemohonSig && hasAtasanSig && hasMudirSig && (
                        <div className="mt-1.5 inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 border border-emerald-200 text-[#065F46] text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3 text-[#065F46] shrink-0" />
                          <span>TTD lengkap · Download surat izin &amp; upload di ESSA</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex flex-wrap items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onPreviewOfficialPdf(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                          title="Lihat Surat & TTD"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Surat
                        </button>
                        <button
                          type="button"
                          onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl"
                          title="Unduh PDF Resmi (A4)"
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => generateOfficialLeaveWord(req, emp)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                          title="Unduh Word (.doc A4)"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Word
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUploadSinglePdfToDrive(req)}
                          disabled={uploadingReqId === req.idPermohonan}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                          title="Upload PDF ke Google Drive"
                        >
                          {uploadingReqId === req.idPermohonan ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <UploadCloud className="w-3.5 h-3.5 text-[#065F46]" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(clearDriveUrl, req.idPermohonan)}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                          title="Salin Link Folder Drive"
                        >
                          {copiedUrlId === req.idPermohonan ? (
                            <CheckCheck className="w-3.5 h-3.5 text-[#065F46]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        {isAdminSdm && onDeleteRequest && (
                          <button
                            type="button"
                            onClick={() => onDeleteRequest(req)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-xl"
                            title="Hapus pengajuan dari aplikasi, database & Spreadsheet"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
