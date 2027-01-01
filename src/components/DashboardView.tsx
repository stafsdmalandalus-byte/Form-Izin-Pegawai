import React, { useState, useMemo } from 'react';
import { LeaveRequest, UserAccount } from '../types';
import {
  FullDatabaseStore,
  getVisibleLeaveRequests,
  isRequestOwnedByUser,
  normalizeUserRole,
} from '../services/databaseService';
import {
  Plus,
  Eye,
  Download,
  RotateCcw,
  SlidersHorizontal,
  MessageSquareShare,
  FileSpreadsheet,
  FileText,
  Users,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  RefreshCw,
  Search,
  Trash2,
  AlertTriangle,
  FileCheck2,
  Files,
  Copy,
  Check,
} from 'lucide-react';
import {
  generateOfficialLeavePDF,
  generateOfficialLeaveWord,
} from '../utils/pdfGenerator';
import { ShareMessageModal } from './ShareMessageModal';
import { hasValidSignature } from './SignaturePad';
import { downloadFullDatabaseSpreadsheet } from '../utils/fullDatabaseBuilder';
import {
  JenisTag,
  RoleTag,
  StatusBadge,
  formatRentangTanggal,
  getCurrentWibYear,
} from '../utils/uiHelpers';

interface DashboardViewProps {
  store: FullDatabaseStore;
  currentUser: UserAccount;
  onNavigateNewRequest: () => void;
  onNavigateMasterPegawai: () => void;
  onPreviewOfficialPdf: (req: LeaveRequest) => void;
  onEditRevisionRequest: (req: LeaveRequest) => void;
  onDeleteRequest?: (req: LeaveRequest) => void;
  onRefreshData?: () => void;
  isSyncing?: boolean;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  store,
  currentUser,
  onNavigateNewRequest,
  onNavigateMasterPegawai,
  onPreviewOfficialPdf,
  onEditRevisionRequest,
  onDeleteRequest,
  onRefreshData,
  isSyncing = false,
}) => {
  const actorRole = normalizeUserRole(currentUser.role);
  const isAdminSdm = actorRole === 'ADMIN SDM' || actorRole === 'SUPER ADMIN';

  const [showAdminTools, setShowAdminTools] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [ttdFilter, setTtdFilter] = useState<'SEMUA' | 'TTD_LENGKAP' | 'MENUNGGU_TTD' | 'REVISI_TOLAK'>('SEMUA');
  const [filterDate, setFilterDate] = useState('');
  const [filterMonth, setFilterMonth] = useState('SEMUA');
  const [filterYear, setFilterYear] = useState('SEMUA');
  const [filterBidang, setFilterBidang] = useState('SEMUA');
  const [filterUnit, setFilterUnit] = useState('SEMUA');
  const [filterJenis, setFilterJenis] = useState('SEMUA');
  const [filterStatus, setFilterStatus] = useState('SEMUA');
  const [dashboardScope, setDashboardScope] = useState<'MINE' | 'ALL'>(
    isAdminSdm ? 'ALL' : 'MINE'
  );
  const [shareMessageRequestId, setShareMessageRequestId] = useState<string | null>(null);
  const [copiedNomorId, setCopiedNomorId] = useState<string | null>(null);

  const handleCopyNomor = (reqId: string, nomor: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(nomor).catch(() => {});
    }
    setCopiedNomorId(reqId);
    window.setTimeout(() => {
      setCopiedNomorId((prev) => (prev === reqId ? null : prev));
    }, 2000);
  };

  const myOwnRequests = useMemo(
    () => (store.PERMOHONAN || []).filter((r) => isRequestOwnedByUser(r, currentUser, store)),
    [store, currentUser]
  );

  const allRoleRequests = useMemo(
    () => getVisibleLeaveRequests(store, currentUser),
    [store, currentUser]
  );

  const roleRequests = useMemo(() => {
    if (actorRole === 'PEGAWAI') {
      return myOwnRequests;
    }
    return dashboardScope === 'MINE' ? myOwnRequests : allRoleRequests;
  }, [actorRole, dashboardScope, myOwnRequests, allRoleRequests]);

  const countTtdComplete = (r: LeaveRequest) =>
    [
      hasValidSignature(r.ttdPemohonUrl),
      hasValidSignature(r.ttdAtasanUrl),
      hasValidSignature(r.ttdMudirUrl),
    ].filter(Boolean).length;

  const ttdCounts = useMemo(() => {
    let lengkap = 0;
    let menunggu = 0;
    let revisiTolak = 0;
    for (const r of roleRequests) {
      const done = countTtdComplete(r);
      if (r.statusPermohonan.includes('DITOLAK') || r.statusPermohonan.includes('REVISI')) {
        revisiTolak++;
      } else if (done === 3 || r.statusPermohonan === 'DISETUJUI' || r.statusPermohonan === 'DIARSIPKAN') {
        lengkap++;
      } else {
        menunggu++;
      }
    }
    return { total: roleRequests.length, lengkap, menunggu, revisiTolak };
  }, [roleRequests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleRequests.filter((r) => {
      if (q) {
        const hit =
          r.namaPegawai.toLowerCase().includes(q) ||
          r.nomorPermohonan.toLowerCase().includes(q) ||
          r.kategoriKeperluan.toLowerCase().includes(q) ||
          (r.bidang || '').toLowerCase().includes(q) ||
          (r.unit || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (ttdFilter === 'TTD_LENGKAP') {
        const done = countTtdComplete(r);
        if (!(done === 3 || r.statusPermohonan === 'DISETUJUI' || r.statusPermohonan === 'DIARSIPKAN')) {
          return false;
        }
      } else if (ttdFilter === 'MENUNGGU_TTD') {
        if (
          r.statusPermohonan === 'DISETUJUI' ||
          r.statusPermohonan === 'DIARSIPKAN' ||
          r.statusPermohonan.includes('DITOLAK') ||
          r.statusPermohonan.includes('REVISI')
        ) {
          return false;
        }
      } else if (ttdFilter === 'REVISI_TOLAK') {
        if (!r.statusPermohonan.includes('DITOLAK') && !r.statusPermohonan.includes('REVISI')) {
          return false;
        }
      }
      if (filterDate && r.tanggalMulai !== filterDate) return false;
      if (filterYear !== 'SEMUA' && !r.tanggalMulai.startsWith(filterYear)) return false;
      if (filterMonth !== 'SEMUA') {
        const m = r.tanggalMulai.slice(5, 7);
        if (m !== filterMonth) return false;
      }
      if (filterBidang !== 'SEMUA' && r.bidang !== filterBidang) return false;
      if (filterUnit !== 'SEMUA' && r.unit !== filterUnit) return false;
      if (filterJenis !== 'SEMUA' && r.jenisPermohonan !== filterJenis) return false;
      if (filterStatus !== 'SEMUA' && r.statusPermohonan !== filterStatus) return false;
      return true;
    });
  }, [
    roleRequests,
    searchQuery,
    ttdFilter,
    filterDate,
    filterMonth,
    filterYear,
    filterBidang,
    filterUnit,
    filterJenis,
    filterStatus,
  ]);

  const bidangOptions = Array.from(new Set(store.MASTER_PEGAWAI.map((e) => e.bidang))).filter(
    Boolean
  );
  const unitOptions = Array.from(new Set(store.MASTER_PEGAWAI.map((e) => e.unit))).filter(Boolean);
  const yearOptions = useMemo(() => {
    const currentYear = getCurrentWibYear();
    const set = new Set<string>([
      String(currentYear),
      String(currentYear - 1),
      String(currentYear - 2),
    ]);
    for (const r of roleRequests) {
      const y = String(r.tanggalMulai || '').slice(0, 4);
      if (/^\d{4}$/.test(y)) set.add(y);
    }
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [roleRequests]);

  const stats = useMemo(() => {
    const totalPengajuan = filteredRequests.length;
    const menungguAtasan = filteredRequests.filter(
      (r) => r.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
    ).length;
    const menungguMudir = filteredRequests.filter(
      (r) => r.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR'
    ).length;
    const disetujui = filteredRequests.filter(
      (r) => r.statusPermohonan === 'DISETUJUI' || r.statusPermohonan === 'DIARSIPKAN'
    ).length;
    const ditolak = filteredRequests.filter(
      (r) => r.statusPermohonan === 'DITOLAK ATASAN' || r.statusPermohonan === 'DITOLAK MUDIR'
    ).length;
    const perluRevisi = filteredRequests.filter(
      (r) =>
        r.statusPermohonan === 'PERLU REVISI ATASAN' || r.statusPermohonan === 'PERLU REVISI MUDIR'
    ).length;

    return {
      totalPegawai: store.MASTER_PEGAWAI.length,
      totalPengajuan,
      menungguAtasan,
      menungguMudir,
      menungguTotal: menungguAtasan + menungguMudir,
      disetujui,
      ditolak,
      perluRevisi,
    };
  }, [filteredRequests, store.MASTER_PEGAWAI.length]);

  const monthlyChartData = useMemo(() => {
    const months = [
      { code: '01', label: 'Jan' },
      { code: '02', label: 'Feb' },
      { code: '03', label: 'Mar' },
      { code: '04', label: 'Apr' },
      { code: '05', label: 'Mei' },
      { code: '06', label: 'Jun' },
      { code: '07', label: 'Jul' },
      { code: '08', label: 'Agu' },
      { code: '09', label: 'Sep' },
      { code: '10', label: 'Okt' },
      { code: '11', label: 'Nov' },
      { code: '12', label: 'Des' },
    ];
    return months.map((m) => ({
      ...m,
      count: filteredRequests.filter((r) => r.tanggalMulai.slice(5, 7) === m.code).length,
    }));
  }, [filteredRequests]);

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    ttdFilter !== 'SEMUA' ||
    Boolean(filterDate) ||
    filterMonth !== 'SEMUA' ||
    filterYear !== 'SEMUA' ||
    filterBidang !== 'SEMUA' ||
    filterUnit !== 'SEMUA' ||
    filterJenis !== 'SEMUA' ||
    filterStatus !== 'SEMUA';

  const resetFilters = () => {
    setSearchQuery('');
    setTtdFilter('SEMUA');
    setFilterDate('');
    setFilterMonth('SEMUA');
    setFilterYear('SEMUA');
    setFilterBidang('SEMUA');
    setFilterUnit('SEMUA');
    setFilterJenis('SEMUA');
    setFilterStatus('SEMUA');
  };

  const activeShareRequest = shareMessageRequestId
    ? store.PERMOHONAN.find((r) => r.idPermohonan === shareMessageRequestId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Header Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight">
              {currentUser.namaPengguna}
            </h1>
            <RoleTag role={actorRole} />
          </div>
          <p className="text-xs text-[#475569] mt-1">
            {currentUser.unit} · NIP{' '}
            <span className="font-mono tabular-nums text-slate-700">{currentUser.idPegawai}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdminSdm && (
            <button
              type="button"
              onClick={() => downloadFullDatabaseSpreadsheet(store)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#065F46] bg-emerald-50/70 border border-emerald-200 hover:bg-emerald-100/70 rounded-xl transition-colors whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#065F46]" />
              Ekspor Excel
            </button>
          )}
          <button
            type="button"
            onClick={onNavigateNewRequest}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl shadow-[0_1px_2px_rgba(6,95,70,0.2)] transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Ajukan Izin / Cuti
          </button>
        </div>
      </div>

      {/* Ringkasan Angka (4 Kartu Warna Pembeda Interaktif) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setTtdFilter('SEMUA')}
          className={`text-left p-4 sm:p-5 rounded-xl border transition-all shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
            ttdFilter === 'SEMUA'
              ? 'bg-gradient-to-br from-white to-sky-50/80 border-sky-300 ring-1 ring-sky-200'
              : 'bg-gradient-to-br from-white to-slate-50/80 border-[#E2E8F0] hover:border-sky-200'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#475569]">Total Surat</span>
            <span className="w-7 h-7 rounded-lg bg-sky-100/80 text-sky-700 flex items-center justify-center shrink-0">
              <Files className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-2xl font-semibold text-[#0F172A] font-mono tabular-nums mt-2">
            {stats.totalPengajuan}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTtdFilter('MENUNGGU_TTD')}
          className={`text-left p-4 sm:p-5 rounded-xl border transition-all shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
            ttdFilter === 'MENUNGGU_TTD'
              ? 'bg-gradient-to-br from-white to-amber-50 border-amber-300 ring-1 ring-amber-200'
              : 'bg-gradient-to-br from-white to-amber-50/50 border-amber-200/70 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-amber-900/80">
              {actorRole === 'ATASAN LANGSUNG'
                ? 'Menunggu Atasan'
                : actorRole === 'MUDIR UNIT'
                ? 'Menunggu Mudir'
                : 'Menunggu TTD'}
            </span>
            <span className="w-7 h-7 rounded-lg bg-amber-100 text-[#B45309] flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-2xl font-semibold text-[#D97706] font-mono tabular-nums mt-2">
            {actorRole === 'ATASAN LANGSUNG'
              ? stats.menungguAtasan
              : actorRole === 'MUDIR UNIT'
              ? stats.menungguMudir
              : stats.menungguTotal}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTtdFilter('TTD_LENGKAP')}
          className={`text-left p-4 sm:p-5 rounded-xl border transition-all shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
            ttdFilter === 'TTD_LENGKAP'
              ? 'bg-gradient-to-br from-white to-emerald-50 border-emerald-300 ring-1 ring-emerald-200'
              : 'bg-gradient-to-br from-white to-emerald-50/50 border-emerald-200/70 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-emerald-950/80">Disetujui</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-100 text-[#065F46] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-2xl font-semibold text-[#065F46] font-mono tabular-nums mt-2">
            {stats.disetujui}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setTtdFilter('REVISI_TOLAK')}
          className={`text-left p-4 sm:p-5 rounded-xl border transition-all shadow-[0_1px_3px_rgba(15,23,42,0.05)] ${
            ttdFilter === 'REVISI_TOLAK'
              ? 'bg-gradient-to-br from-white to-rose-50 border-rose-300 ring-1 ring-rose-200'
              : 'bg-gradient-to-br from-white to-rose-50/40 border-rose-200/70 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-rose-950/80">Revisi / Ditolak</span>
            <span className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
            </span>
          </div>
          <div className="text-2xl font-semibold text-rose-700 font-mono tabular-nums mt-2">
            {stats.perluRevisi + stats.ditolak}
          </div>
        </button>
      </div>

      {/* Filter & Grafik Khusus Admin SDM (Terlipat secara default) */}
      {isAdminSdm && (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)]">
          <button
            type="button"
            onClick={() => setShowAdminTools((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#475569]" />
              Filter Lanjutan &amp; Grafik Rekap SDM
              {hasActiveFilter && (
                <span className="text-[#065F46] font-medium">· Filter aktif</span>
              )}
            </span>
            {showAdminTools ? (
              <ChevronUp className="w-4 h-4 text-slate-400" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" />
            )}
          </button>

          {showAdminTools && (
            <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl font-mono bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Bulan</label>
                  <select
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    <option value="01">Januari</option>
                    <option value="02">Februari</option>
                    <option value="03">Maret</option>
                    <option value="04">April</option>
                    <option value="05">Mei</option>
                    <option value="06">Juni</option>
                    <option value="07">Juli</option>
                    <option value="08">Agustus</option>
                    <option value="09">September</option>
                    <option value="10">Oktober</option>
                    <option value="11">November</option>
                    <option value="12">Desember</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Tahun</label>
                  <select
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Bidang</label>
                  <select
                    value={filterBidang}
                    onChange={(e) => setFilterBidang(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    {bidangOptions.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Unit</label>
                  <select
                    value={filterUnit}
                    onChange={(e) => setFilterUnit(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    {unitOptions.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Jenis</label>
                  <select
                    value={filterJenis}
                    onChange={(e) => setFilterJenis(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Izin Kondisional/Khusus">Khusus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#475569] mb-1">Status</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#E2E8F0] rounded-xl bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    <option value="MENUNGGU PERSETUJUAN ATASAN">Menunggu Atasan</option>
                    <option value="MENUNGGU PERSETUJUAN MUDIR">Menunggu Mudir</option>
                    <option value="DISETUJUI">Disetujui</option>
                    <option value="DIARSIPKAN">Diarsipkan</option>
                    <option value="PERLU REVISI ATASAN">Revisi Atasan</option>
                    <option value="PERLU REVISI MUDIR">Revisi Mudir</option>
                    <option value="DITOLAK ATASAN">Ditolak Atasan</option>
                    <option value="DITOLAK MUDIR">Ditolak Mudir</option>
                  </select>
                </div>
              </div>

              {hasActiveFilter && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-semibold text-[#065F46] hover:underline"
                  >
                    Reset Filter
                  </button>
                </div>
              )}

              {/* Grafik Ringkas Bulanan */}
              <div className="pt-2 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Pengajuan per Bulan ({filterYear === 'SEMUA' ? 'Semua Tahun' : filterYear})
                </div>
                <div className="grid grid-cols-12 gap-1.5 items-end h-24 pt-2 border-b border-slate-100">
                  {monthlyChartData.map((m) => {
                    const maxVal = Math.max(1, ...monthlyChartData.map((x) => x.count));
                    const heightPct = Math.max(8, Math.round((m.count / maxVal) * 100));
                    return (
                      <div key={m.code} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] font-mono text-[#475569] tabular-nums">
                          {m.count > 0 ? m.count : ''}
                        </span>
                        <div
                          style={{ height: `${heightPct}%` }}
                          className={`w-full rounded-t ${
                            m.count > 0 ? 'bg-emerald-600' : 'bg-slate-100'
                          }`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="grid grid-cols-12 gap-1.5 pt-1 text-center">
                  {monthlyChartData.map((m) => (
                    <span key={m.code} className="text-[10px] text-[#475569]">
                      {m.label}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Daftar Seluruh Surat & Update TTD */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-sm font-semibold text-[#0F172A]">
            {actorRole === 'PEGAWAI' || dashboardScope === 'MINE'
              ? 'Pengajuan Saya'
              : 'Daftar Surat'}
            <span className="text-xs font-normal text-[#475569] ml-2 font-mono tabular-nums">
              {filteredRequests.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actorRole !== 'PEGAWAI' && (
              <div className="inline-flex rounded-xl bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDashboardScope('ALL')}
                  className={`px-3 py-1 rounded-xl font-medium transition-colors ${
                    dashboardScope === 'ALL'
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Semua ({allRoleRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDashboardScope('MINE')}
                  className={`px-3 py-1 rounded-xl font-medium transition-colors ${
                    dashboardScope === 'MINE'
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  Saya ({myOwnRequests.length})
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Pencarian & Tab Cepat TTD (Tampil jika ada surat) */}
        {roleRequests.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama pegawai / nomor surat..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] focus:outline-none focus:ring-2 focus:ring-[#065F46]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setTtdFilter('SEMUA')}
                className={`px-2.5 py-1 rounded-xl font-medium transition-colors ${
                  ttdFilter === 'SEMUA'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-slate-50'
                }`}
              >
                Semua ({ttdCounts.total})
              </button>
              <button
                type="button"
                onClick={() => setTtdFilter('TTD_LENGKAP')}
                className={`px-2.5 py-1 rounded-xl font-medium transition-colors ${
                  ttdFilter === 'TTD_LENGKAP'
                    ? 'bg-[#065F46] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-slate-50'
                }`}
              >
                TTD Lengkap ({ttdCounts.lengkap})
              </button>
              <button
                type="button"
                onClick={() => setTtdFilter('MENUNGGU_TTD')}
                className={`px-2.5 py-1 rounded-xl font-medium transition-colors ${
                  ttdFilter === 'MENUNGGU_TTD'
                    ? 'bg-[#D97706] text-white'
                    : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-slate-50'
                }`}
              >
                Proses TTD ({ttdCounts.menunggu})
              </button>
              {ttdCounts.revisiTolak > 0 && (
                <button
                  type="button"
                  onClick={() => setTtdFilter('REVISI_TOLAK')}
                  className={`px-2.5 py-1 rounded-xl font-medium transition-colors ${
                    ttdFilter === 'REVISI_TOLAK'
                      ? 'bg-red-600 text-white'
                      : 'bg-white border border-[#E2E8F0] text-[#475569] hover:bg-slate-50'
                  }`}
                >
                  Revisi/Ditolak ({ttdCounts.revisiTolak})
                </button>
              )}
            </div>
          </div>
        )}

        {filteredRequests.length === 0 ? (
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {hasActiveFilter
                ? 'Tidak ada hasil yang cocok'
                : 'Belum ada permohonan'}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl transition-colors"
              >
                Reset Filter
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateNewRequest}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl transition-colors"
              >
                <Plus className="w-4 h-4" />
                Ajukan Izin / Cuti
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] divide-y divide-slate-100">
            {filteredRequests.map((req) => {
              const isMine = isRequestOwnedByUser(req, currentUser, store);
              const isApproved =
                req.statusPermohonan === 'DISETUJUI' || req.statusPermohonan === 'DIARSIPKAN';
              const hasPemohonSig = hasValidSignature(req.ttdPemohonUrl);
              const hasAtasanSig = hasValidSignature(req.ttdAtasanUrl);
              const hasMudirSig = hasValidSignature(req.ttdMudirUrl);
              const isAllSignaturesComplete = hasPemohonSig && hasAtasanSig && hasMudirSig;
              const emp = store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai);

              const isWaitingAtasan = req.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN';
              const isWaitingMudir = req.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR';
              const isRejectedOrRev =
                req.statusPermohonan.includes('DITOLAK') || req.statusPermohonan.includes('REVISI');

              return (
                <div
                  key={req.idPermohonan}
                  className="p-5 sm:p-6 space-y-3.5 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-[#0F172A] text-sm">
                          {req.namaPegawai}
                        </span>
                        <StatusBadge status={req.statusPermohonan} />
                        <JenisTag jenis={req.jenisPermohonan} />
                      </div>

                      <div className="text-xs text-[#475569] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                            {req.nomorPermohonan}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyNomor(req.idPermohonan, req.nomorPermohonan)}
                            className="p-1 text-slate-400 hover:text-[#065F46] hover:bg-emerald-50 rounded-md transition-colors"
                            title="Salin nomor surat"
                            aria-label="Salin nomor surat"
                          >
                            {copiedNomorId === req.idPermohonan ? (
                              <Check className="w-3 h-3 text-[#065F46]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-800">
                          {req.kategoriKeperluan}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-slate-700 tabular-nums">
                          {formatRentangTanggal(req.tanggalMulai, req.tanggalSelesai)} ({req.jumlahHari})
                        </span>
                        <span className="text-slate-300">·</span>
                        <span className="text-[#475569]">
                          {req.bidang} / {req.unit}
                        </span>
                      </div>

                      <p className="text-xs text-[#475569] line-clamp-2">{req.alasan}</p>

                      {isRejectedOrRev &&
                        ((req.catatanMudir && req.catatanMudir !== '-') ||
                          (req.catatanAtasan && req.catatanAtasan !== '-')) && (
                          <div
                            className={`rounded-xl px-3 py-2 border text-xs flex items-start gap-2 ${
                              req.statusPermohonan.includes('DITOLAK')
                                ? 'bg-rose-50/75 border-rose-200 text-rose-900'
                                : 'bg-amber-50/75 border-amber-200 text-amber-950'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div className="min-w-0 leading-relaxed">
                              <span className="font-semibold">
                                {req.catatanMudir && req.catatanMudir !== '-'
                                  ? 'Catatan Mudir: '
                                  : 'Catatan Atasan: '}
                              </span>
                              <span>
                                {req.catatanMudir && req.catatanMudir !== '-'
                                  ? req.catatanMudir
                                  : req.catatanAtasan}
                              </span>
                            </div>
                          </div>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewOfficialPdf(req)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-600" />
                        Lihat Surat
                      </button>

                      {(isApproved || isAdminSdm) && (
                        <>
                          <button
                            type="button"
                            onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => generateOfficialLeaveWord(req, emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-700 bg-sky-50 border border-sky-200 hover:bg-sky-100 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Word
                          </button>
                        </>
                      )}

                      {req.statusPermohonan !== 'DRAFT' && (
                        <button
                          type="button"
                          onClick={() => setShareMessageRequestId(req.idPermohonan)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl transition-colors whitespace-nowrap"
                        >
                          <MessageSquareShare className="w-3.5 h-3.5" />
                          WA
                        </button>
                      )}

                      {isMine &&
                        (req.statusPermohonan === 'DRAFT' ||
                          req.statusPermohonan === 'PERLU REVISI ATASAN' ||
                          req.statusPermohonan === 'PERLU REVISI MUDIR') && (
                          <button
                            type="button"
                            onClick={() => onEditRevisionRequest(req)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-xl transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Revisi
                          </button>
                        )}

                      {isAdminSdm && onDeleteRequest && (
                        <button
                          type="button"
                          onClick={() => onDeleteRequest(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-xl transition-colors whitespace-nowrap"
                          title="Hapus pengajuan dari aplikasi, database & Spreadsheet"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Strip Update Tanda Tangan Live (Pemohon · Atasan · Mudir) */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-[11px]">
                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border ${
                        hasPemohonSig
                          ? 'bg-emerald-50/60 border-emerald-200/80'
                          : 'bg-amber-50/50 border-amber-200/80'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`flex items-center gap-1 font-semibold ${
                            hasPemohonSig ? 'text-[#065F46]' : 'text-[#B45309]'
                          }`}
                        >
                          {hasPemohonSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-[#D97706] shrink-0" />
                          )}
                          <span>TTD Pemohon</span>
                        </div>
                        <div className="text-[#475569] truncate mt-0.5">
                          {hasPemohonSig
                            ? req.waktuTtdPemohon || req.tanggalPengajuan
                            : 'Belum TTD'}
                        </div>
                      </div>
                      {hasPemohonSig && (
                        <img
                          src={req.ttdPemohonUrl}
                          alt="TTD Pemohon"
                          className="h-7 w-16 object-contain bg-white border border-emerald-200 rounded-lg px-1 shrink-0"
                        />
                      )}
                    </div>

                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border ${
                        hasAtasanSig
                          ? 'bg-emerald-50/60 border-emerald-200/80'
                          : isWaitingAtasan
                          ? 'bg-amber-50/70 border-amber-200/80'
                          : isRejectedOrRev && req.statusAtasan !== 'DISETUJUI'
                          ? 'bg-rose-50/60 border-rose-200/80'
                          : 'bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`flex items-center gap-1 font-semibold ${
                            hasAtasanSig
                              ? 'text-[#065F46]'
                              : isWaitingAtasan
                              ? 'text-[#B45309]'
                              : isRejectedOrRev && req.statusAtasan !== 'DISETUJUI'
                              ? 'text-rose-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {hasAtasanSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                          ) : (
                            <Clock
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isWaitingAtasan ? 'text-[#D97706]' : 'text-slate-400'
                              }`}
                            />
                          )}
                          <span className="truncate">
                            TTD Atasan{req.namaAtasan ? ` · ${req.namaAtasan}` : ''}
                          </span>
                        </div>
                        <div className="text-[#475569] truncate mt-0.5">
                          {hasAtasanSig
                            ? req.waktuTtdAtasan || 'Sudah TTD'
                            : req.statusAtasan}
                        </div>
                      </div>
                      {hasAtasanSig && (
                        <img
                          src={req.ttdAtasanUrl}
                          alt="TTD Atasan"
                          className="h-7 w-16 object-contain bg-white border border-emerald-200 rounded-lg px-1 shrink-0"
                        />
                      )}
                    </div>

                    <div
                      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border ${
                        hasMudirSig
                          ? 'bg-emerald-50/60 border-emerald-200/80'
                          : isWaitingMudir
                          ? 'bg-sky-50/80 border-sky-200/80'
                          : isRejectedOrRev && req.statusMudir !== 'DISETUJUI' && req.statusAtasan === 'DISETUJUI'
                          ? 'bg-rose-50/60 border-rose-200/80'
                          : 'bg-slate-50 border-slate-200/70'
                      }`}
                    >
                      <div className="min-w-0">
                        <div
                          className={`flex items-center gap-1 font-semibold ${
                            hasMudirSig
                              ? 'text-[#065F46]'
                              : isWaitingMudir
                              ? 'text-sky-800'
                              : isRejectedOrRev && req.statusMudir !== 'DISETUJUI' && req.statusAtasan === 'DISETUJUI'
                              ? 'text-rose-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {hasMudirSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                          ) : (
                            <Clock
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isWaitingMudir ? 'text-sky-600' : 'text-slate-400'
                              }`}
                            />
                          )}
                          <span className="truncate">
                            TTD Mudir{req.namaMudir ? ` · ${req.namaMudir}` : ''}
                          </span>
                        </div>
                        <div className="text-[#475569] truncate mt-0.5">
                          {hasMudirSig
                            ? req.waktuTtdMudir || req.tanggalDisetujui || 'Sudah TTD'
                            : req.statusMudir}
                        </div>
                      </div>
                      {hasMudirSig && (
                        <img
                          src={req.ttdMudirUrl}
                          alt="TTD Mudir"
                          className="h-7 w-16 object-contain bg-white border border-emerald-200 rounded-lg px-1 shrink-0"
                        />
                      )}
                    </div>
                  </div>

                  {isAllSignaturesComplete && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#065F46] font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Tanda tangan lengkap
                      </span>
                      <button
                        type="button"
                        onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#065F46] hover:text-[#065F46] whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Unduh PDF
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {activeShareRequest && (
        <ShareMessageModal
          request={activeShareRequest}
          employees={store.MASTER_PEGAWAI}
          onClose={() => setShareMessageRequestId(null)}
        />
      )}
    </div>
  );
};
