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
} from 'lucide-react';
import {
  generateOfficialLeavePDF,
  generateOfficialLeaveWord,
} from '../utils/pdfGenerator';
import { ShareMessageModal } from './ShareMessageModal';
import { hasValidSignature } from './SignaturePad';
import { downloadFullDatabaseSpreadsheet } from '../utils/fullDatabaseBuilder';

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

  const getStatusTextClass = (status: string) => {
    if (status === 'DISETUJUI' || status === 'DIARSIPKAN') return 'text-emerald-700';
    if (status.includes('DITOLAK')) return 'text-red-600';
    if (status.includes('REVISI')) return 'text-amber-700';
    return 'text-slate-700';
  };

  const activeShareRequest = shareMessageRequestId
    ? store.PERMOHONAN.find((r) => r.idPermohonan === shareMessageRequestId) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Header Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            {currentUser.namaPengguna}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {actorRole} · {currentUser.unit} · NIP{' '}
            <span className="font-mono tabular-nums text-slate-700">{currentUser.idPegawai}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdminSdm && onRefreshData && (
            <button
              type="button"
              onClick={onRefreshData}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-700 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Menyinkron...' : 'Segarkan Surat'}
            </button>
          )}
          {isAdminSdm && (
            <>
              <button
                type="button"
                onClick={onNavigateMasterPegawai}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Users className="w-3.5 h-3.5 text-slate-500" />
                Pegawai ({store.MASTER_PEGAWAI.length})
              </button>
              <button
                type="button"
                onClick={() => downloadFullDatabaseSpreadsheet(store)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                Ekspor Excel
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onNavigateNewRequest}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Ajukan Izin / Cuti
          </button>
        </div>
      </div>

      {/* Ringkasan Angka (1 Strip Minimalis) */}
      <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100">
        <div className="p-4">
          <div className="text-xs text-slate-500">Total Surat</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {stats.totalPengajuan}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">
            {actorRole === 'ATASAN LANGSUNG'
              ? 'Menunggu Atasan'
              : actorRole === 'MUDIR UNIT'
              ? 'Menunggu Mudir'
              : 'Menunggu TTD'}
          </div>
          <div className="text-2xl font-bold text-amber-600 font-mono tabular-nums mt-1">
            {actorRole === 'ATASAN LANGSUNG'
              ? stats.menungguAtasan
              : actorRole === 'MUDIR UNIT'
              ? stats.menungguMudir
              : stats.menungguTotal}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Disetujui / TTD Lengkap</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
            {stats.disetujui}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Revisi / Ditolak</div>
          <div className="text-2xl font-bold text-slate-700 font-mono tabular-nums mt-1">
            {stats.perluRevisi + stats.ditolak}
          </div>
        </div>
      </div>

      {/* Filter & Grafik Khusus Admin SDM (Terlipat secara default) */}
      {isAdminSdm && (
        <div className="bg-white border border-slate-200 rounded-xl">
          <button
            type="button"
            onClick={() => setShowAdminTools((prev) => !prev)}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-semibold text-slate-700 hover:bg-slate-50 rounded-xl transition-colors"
          >
            <span className="inline-flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              Filter Lanjutan &amp; Grafik Rekap SDM
              {hasActiveFilter && (
                <span className="text-emerald-700 font-medium">· Filter aktif</span>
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
                  <label className="block text-[11px] text-slate-500 mb-1">Tanggal</label>
                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono bg-white text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Bulan</label>
                  <select
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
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
                  <label className="block text-[11px] text-slate-500 mb-1">Tahun</label>
                  <select
                    value={filterYear}
                    onChange={(e) => setFilterYear(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    <option value="2026">2026</option>
                    <option value="2025">2025</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Bidang</label>
                  <select
                    value={filterBidang}
                    onChange={(e) => setFilterBidang(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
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
                  <label className="block text-[11px] text-slate-500 mb-1">Unit</label>
                  <select
                    value={filterUnit}
                    onChange={(e) => setFilterUnit(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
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
                  <label className="block text-[11px] text-slate-500 mb-1">Jenis</label>
                  <select
                    value={filterJenis}
                    onChange={(e) => setFilterJenis(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
                  >
                    <option value="SEMUA">Semua</option>
                    <option value="Izin">Izin</option>
                    <option value="Cuti">Cuti</option>
                    <option value="Izin Kondisional/Khusus">Khusus</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Status</label>
                  <select
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white text-slate-800"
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
                    className="text-xs font-semibold text-emerald-700 hover:underline"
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
                        <span className="text-[10px] font-mono text-slate-500 tabular-nums">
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
                    <span key={m.code} className="text-[10px] text-slate-500">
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
          <div className="text-sm font-semibold text-slate-900">
            {actorRole === 'PEGAWAI' || dashboardScope === 'MINE'
              ? 'Riwayat Pengajuan Saya'
              : 'Semua Surat Izin & Cuti + Update TTD'}
            <span className="text-xs font-normal text-slate-500 ml-2 font-mono tabular-nums">
              ({filteredRequests.length})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actorRole !== 'PEGAWAI' && (
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setDashboardScope('ALL')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    dashboardScope === 'ALL'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua ({allRoleRequests.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDashboardScope('MINE')}
                  className={`px-3 py-1 rounded-md font-medium transition-colors ${
                    dashboardScope === 'MINE'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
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
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setTtdFilter('SEMUA')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  ttdFilter === 'SEMUA'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Semua ({ttdCounts.total})
              </button>
              <button
                type="button"
                onClick={() => setTtdFilter('TTD_LENGKAP')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  ttdFilter === 'TTD_LENGKAP'
                    ? 'bg-emerald-700 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                TTD Lengkap ({ttdCounts.lengkap})
              </button>
              <button
                type="button"
                onClick={() => setTtdFilter('MENUNGGU_TTD')}
                className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                  ttdFilter === 'MENUNGGU_TTD'
                    ? 'bg-amber-600 text-white'
                    : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                Proses TTD ({ttdCounts.menunggu})
              </button>
              {ttdCounts.revisiTolak > 0 && (
                <button
                  type="button"
                  onClick={() => setTtdFilter('REVISI_TOLAK')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    ttdFilter === 'REVISI_TOLAK'
                      ? 'bg-red-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Revisi/Ditolak ({ttdCounts.revisiTolak})
                </button>
              )}
            </div>
          </div>
        )}

        {filteredRequests.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {hasActiveFilter
                ? 'Tidak ada surat yang cocok dengan filter.'
                : 'Belum ada data permohonan izin atau cuti.'}
            </p>
            <p className="text-xs text-slate-500">
              {hasActiveFilter
                ? 'Ubah pencarian atau reset filter untuk melihat semua surat.'
                : 'Mulai ajukan permohonan baru melalui tombol di bawah ini.'}
            </p>
            {hasActiveFilter ? (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
              >
                Reset Filter
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateNewRequest}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                Ajukan Izin / Cuti
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {filteredRequests.map((req) => {
              const isMine = isRequestOwnedByUser(req, currentUser, store);
              const isApproved =
                req.statusPermohonan === 'DISETUJUI' || req.statusPermohonan === 'DIARSIPKAN';
              const hasPemohonSig = hasValidSignature(req.ttdPemohonUrl);
              const hasAtasanSig = hasValidSignature(req.ttdAtasanUrl);
              const hasMudirSig = hasValidSignature(req.ttdMudirUrl);
              const isAllSignaturesComplete = hasPemohonSig && hasAtasanSig && hasMudirSig;
              const emp = store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai);

              return (
                <div
                  key={req.idPermohonan}
                  className="p-4 space-y-3 hover:bg-slate-50/60 transition-colors"
                >
                  <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className="font-semibold text-slate-900 text-sm">
                          {req.namaPegawai}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-slate-500 tabular-nums">
                          {req.nomorPermohonan}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className={`font-semibold ${getStatusTextClass(req.statusPermohonan)}`}>
                          {req.statusPermohonan}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-medium text-slate-800">
                          {req.jenisPermohonan} — {req.kategoriKeperluan}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono tabular-nums">
                          {req.tanggalMulai} s/d {req.tanggalSelesai} ({req.jumlahHari})
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500">
                          {req.bidang} / {req.unit}
                        </span>
                      </div>

                      <p className="text-xs text-slate-500 line-clamp-2">{req.alasan}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPreviewOfficialPdf(req)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        Lihat Surat
                      </button>

                      {(isApproved || isAdminSdm) && (
                        <>
                          <button
                            type="button"
                            onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => generateOfficialLeaveWord(req, emp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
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
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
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
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Revisi
                          </button>
                        )}

                      {isAdminSdm && onDeleteRequest && (
                        <button
                          type="button"
                          onClick={() => onDeleteRequest(req)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg transition-colors whitespace-nowrap"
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
                    <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          {hasPemohonSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span>TTD Pemohon</span>
                        </div>
                        <div className="text-slate-500 truncate mt-0.5">
                          {hasPemohonSig
                            ? req.waktuTtdPemohon || req.tanggalPengajuan
                            : 'Belum TTD'}
                        </div>
                      </div>
                      {hasPemohonSig && (
                        <img
                          src={req.ttdPemohonUrl}
                          alt="TTD Pemohon"
                          className="h-7 w-16 object-contain bg-white border border-slate-200 rounded px-1 shrink-0"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          {hasAtasanSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          )}
                          <span className="truncate">
                            TTD Atasan{req.namaAtasan ? ` · ${req.namaAtasan}` : ''}
                          </span>
                        </div>
                        <div className="text-slate-500 truncate mt-0.5">
                          {hasAtasanSig
                            ? req.waktuTtdAtasan || 'Sudah TTD'
                            : req.statusAtasan}
                        </div>
                      </div>
                      {hasAtasanSig && (
                        <img
                          src={req.ttdAtasanUrl}
                          alt="TTD Atasan"
                          className="h-7 w-16 object-contain bg-white border border-slate-200 rounded px-1 shrink-0"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 font-semibold text-slate-700">
                          {hasMudirSig ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          ) : (
                            <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="truncate">
                            TTD Mudir{req.namaMudir ? ` · ${req.namaMudir}` : ''}
                          </span>
                        </div>
                        <div className="text-slate-500 truncate mt-0.5">
                          {hasMudirSig
                            ? req.waktuTtdMudir || req.tanggalDisetujui || 'Sudah TTD'
                            : req.statusMudir}
                        </div>
                      </div>
                      {hasMudirSig && (
                        <img
                          src={req.ttdMudirUrl}
                          alt="TTD Mudir"
                          className="h-7 w-16 object-contain bg-white border border-slate-200 rounded px-1 shrink-0"
                        />
                      )}
                    </div>
                  </div>

                  {isAllSignaturesComplete && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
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
                        onClick={() => generateOfficialLeavePDF(req, emp, 'download')}
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Download Surat Izin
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
