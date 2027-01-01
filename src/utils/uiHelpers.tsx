import React from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  FileEdit,
  RotateCcw,
  XCircle,
} from 'lucide-react';

const BULAN_ID_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export const getTodayWibIso = (): string => {
  try {
    const formatted = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback to local calendar date
  }
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const getCurrentWibYear = (): number => {
  return Number(getTodayWibIso().slice(0, 4)) || new Date().getFullYear();
};

export const formatTanggal = (iso?: string): string => {
  if (!iso || iso === '-') return '-';
  const trimmed = String(iso).trim();
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnlyMatch) {
    const yyyy = Number(dateOnlyMatch[1]);
    const mm = Number(dateOnlyMatch[2]);
    const dd = Number(dateOnlyMatch[3]);
    const monthLabel = BULAN_ID_SHORT[mm - 1];
    if (monthLabel && dd >= 1 && dd <= 31) {
      return `${dd} ${monthLabel} ${yyyy}`;
    }
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
};

export const formatRentangTanggal = (mulai?: string, selesai?: string): string => {
  if (!mulai || mulai === '-') return '-';
  if (!selesai || selesai === '-' || mulai === selesai) {
    return formatTanggal(mulai);
  }
  const m1 = mulai.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const m2 = selesai.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m1 && m2 && m1[1] === m2[1] && m1[2] === m2[2]) {
    const monthLabel = BULAN_ID_SHORT[Number(m1[2]) - 1];
    if (monthLabel) {
      return `${Number(m1[3])} – ${Number(m2[3])} ${monthLabel} ${m1[1]}`;
    }
  }
  if (m1 && m2 && m1[1] === m2[1]) {
    const b1 = BULAN_ID_SHORT[Number(m1[2]) - 1];
    const b2 = BULAN_ID_SHORT[Number(m2[2]) - 1];
    if (b1 && b2) {
      return `${Number(m1[3])} ${b1} – ${Number(m2[3])} ${b2} ${m1[1]}`;
    }
  }
  return `${formatTanggal(mulai)} – ${formatTanggal(selesai)}`;
};

const STATUS_LABEL_MAP: Record<string, string> = {
  DISETUJUI: 'Disetujui',
  DIARSIPKAN: 'Diarsipkan',
  'MENUNGGU PERSETUJUAN ATASAN': 'Menunggu Atasan',
  'MENUNGGU PERSETUJUAN MUDIR': 'Menunggu Mudir',
  'PERLU REVISI ATASAN': 'Revisi Atasan',
  'PERLU REVISI MUDIR': 'Revisi Mudir',
  'DITOLAK ATASAN': 'Ditolak Atasan',
  'DITOLAK MUDIR': 'Ditolak Mudir',
  DRAFT: 'Draft',
};

export const StatusBadge: React.FC<{ status?: string }> = ({ status }) => {
  const safe = String(status || 'DRAFT').trim().toUpperCase();
  const label =
    STATUS_LABEL_MAP[safe] ||
    (safe
      ? safe
          .replace('PERSETUJUAN ', '')
          .toLowerCase()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : 'Draft');

  if (safe === 'DISETUJUI') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#065F46] whitespace-nowrap">
        <CheckCircle2 className="w-3 h-3 text-[#065F46] shrink-0" />
        {label}
      </span>
    );
  }
  if (safe === 'DIARSIPKAN') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-semibold text-teal-800 whitespace-nowrap">
        <Archive className="w-3 h-3 text-teal-700 shrink-0" />
        {label}
      </span>
    );
  }
  if (safe === 'MENUNGGU PERSETUJUAN MUDIR') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-800 whitespace-nowrap">
        <Clock className="w-3 h-3 text-sky-700 shrink-0" />
        {label}
      </span>
    );
  }
  if (safe.includes('REVISI')) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2.5 py-0.5 text-[11px] font-semibold text-orange-800 whitespace-nowrap">
        <RotateCcw className="w-3 h-3 text-orange-700 shrink-0" />
        {label}
      </span>
    );
  }
  if (safe.includes('DITOLAK')) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 whitespace-nowrap">
        <XCircle className="w-3 h-3 text-rose-700 shrink-0" />
        {label}
      </span>
    );
  }
  if (safe === 'DRAFT') {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 whitespace-nowrap">
        <FileEdit className="w-3 h-3 text-slate-500 shrink-0" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#B45309] whitespace-nowrap">
      <Clock className="w-3 h-3 text-[#D97706] shrink-0" />
      {label}
    </span>
  );
};

export const JenisTag: React.FC<{ jenis?: string }> = ({ jenis }) => {
  const safe = String(jenis || '').trim();
  const upper = safe.toUpperCase();
  if (upper === 'CUTI') {
    return (
      <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 whitespace-nowrap">
        Cuti
      </span>
    );
  }
  if (upper.includes('KHUSUS') || upper.includes('KONDISIONAL')) {
    return (
      <span className="inline-flex items-center rounded-md border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-semibold text-violet-700 whitespace-nowrap">
        Izin Khusus
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-cyan-200 bg-cyan-50 px-2 py-0.5 text-[11px] font-semibold text-cyan-800 whitespace-nowrap">
      {safe || 'Izin'}
    </span>
  );
};

export const RoleTag: React.FC<{ role?: string }> = ({ role }) => {
  const upper = String(role || 'PEGAWAI').trim().toUpperCase();
  const style =
    upper === 'SUPER ADMIN'
      ? 'border-violet-200 bg-violet-50 text-violet-800'
      : upper === 'ADMIN SDM'
      ? 'border-emerald-200 bg-emerald-50 text-[#065F46]'
      : upper === 'MUDIR UNIT'
      ? 'border-sky-200 bg-sky-50 text-sky-800'
      : upper === 'ATASAN LANGSUNG'
      ? 'border-amber-200 bg-amber-50 text-[#B45309]'
      : 'border-slate-200 bg-slate-100 text-slate-700';

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-semibold tracking-tight whitespace-nowrap ${style}`}
    >
      {upper}
    </span>
  );
};
