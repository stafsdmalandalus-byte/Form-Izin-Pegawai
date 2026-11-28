import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import fs from 'fs';

const SHARED_STORE_FILE = '/tmp/alandalus_shared_store_v1.json';

const BOOTSTRAP_SEED_EMPLOYEE_IDS = new Set([
  '20261110001',
  '19950101002',
  '19850202003',
  '19800303004',
  '19750505005',
]);

let cachedClient: SupabaseClient | null = null;
let cachedConfigSig = '';

export function isSupabaseConfigured(): boolean {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return Boolean(
    url &&
      key &&
      url.startsWith('https://') &&
      !url.includes('YOUR_') &&
      !key.includes('YOUR_')
  );
}

function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const sig = `${url}|${key.slice(0, 8)}|${key.length}`;
  if (cachedClient && cachedConfigSig === sig) {
    return cachedClient;
  }
  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedConfigSig = sig;
  return cachedClient;
}

export function isBootstrapOnlyStore(store: any): boolean {
  if (!store || typeof store !== 'object') return true;
  const emps = Array.isArray(store.MASTER_PEGAWAI) ? store.MASTER_PEGAWAI : [];
  const reqs = Array.isArray(store.PERMOHONAN) ? store.PERMOHONAN : [];
  if (reqs.length > 0) return false;
  if (emps.length === 0) return true;
  if (emps.length > BOOTSTRAP_SEED_EMPLOYEE_IDS.size) return false;
  return emps.every((e: any) =>
    BOOTSTRAP_SEED_EMPLOYEE_IDS.has(String(e?.idPegawai || e?.nip || '').trim())
  );
}

function getStatusRank(status?: string): number {
  switch (status) {
    case 'DIARSIPKAN':
      return 60;
    case 'DISETUJUI':
    case 'DITOLAK MUDIR':
    case 'PERLU REVISI MUDIR':
      return 50;
    case 'MENUNGGU PERSETUJUAN MUDIR':
    case 'DITOLAK ATASAN':
    case 'PERLU REVISI ATASAN':
      return 40;
    case 'MENUNGGU PERSETUJUAN ATASAN':
      return 30;
    case 'DRAFT':
      return 10;
    default:
      return 0;
  }
}

function isValidSig(val: any): boolean {
  return (
    typeof val === 'string' &&
    val.trim().startsWith('data:image/') &&
    val.trim().length > 100
  );
}

function pickSig(primary: any, fallback: any): string {
  if (isValidSig(primary)) return primary.trim();
  if (isValidSig(fallback)) return fallback.trim();
  return '';
}

function pickText(primary: any, fallback: any): string {
  const p = String(primary || '').trim();
  if (p && p !== '-') return p;
  const f = String(fallback || '').trim();
  if (f && f !== '-') return f;
  return '';
}

export function mergeRequestRecords(existingList: any[], incomingList: any[]): any[] {
  const map = new Map<string, any>();
  for (const r of existingList || []) {
    if (r && r.idPermohonan) map.set(r.idPermohonan, r);
  }
  for (const inc of incomingList || []) {
    if (!inc || !inc.idPermohonan) continue;
    const prev = map.get(inc.idPermohonan);
    if (!prev) {
      map.set(inc.idPermohonan, inc);
      continue;
    }
    const prevRank = getStatusRank(prev.statusPermohonan);
    const incRank = getStatusRank(inc.statusPermohonan);
    const primary = incRank >= prevRank ? inc : prev;
    const secondary = incRank >= prevRank ? prev : inc;
    const merged = { ...secondary, ...primary };

    merged.ttdPemohonUrl = pickSig(primary.ttdPemohonUrl, secondary.ttdPemohonUrl);
    merged.waktuTtdPemohon =
      pickText(primary.waktuTtdPemohon, secondary.waktuTtdPemohon) || undefined;
    merged.ttdAtasanUrl = pickSig(primary.ttdAtasanUrl, secondary.ttdAtasanUrl);
    merged.namaAtasan = pickText(primary.namaAtasan, secondary.namaAtasan) || undefined;
    merged.waktuTtdAtasan =
      pickText(primary.waktuTtdAtasan, secondary.waktuTtdAtasan) || undefined;
    merged.ttdMudirUrl = pickSig(primary.ttdMudirUrl, secondary.ttdMudirUrl);
    merged.namaMudir = pickText(primary.namaMudir, secondary.namaMudir) || undefined;
    merged.waktuTtdMudir =
      pickText(primary.waktuTtdMudir, secondary.waktuTtdMudir) || undefined;

    merged.nip = pickText(primary.nip, secondary.nip);
    merged.idPegawaiPengganti =
      pickText(primary.idPegawaiPengganti, secondary.idPegawaiPengganti) || '-';
    merged.namaPegawaiPengganti =
      pickText(primary.namaPegawaiPengganti, secondary.namaPegawaiPengganti) || '-';
    merged.noWaPegawaiPengganti =
      pickText(primary.noWaPegawaiPengganti, secondary.noWaPegawaiPengganti) || '-';
    merged.catatanDelegasiTugas =
      pickText(primary.catatanDelegasiTugas, secondary.catatanDelegasiTugas) || '-';
    merged.urlPdf = pickText(primary.urlPdf, secondary.urlPdf) || '-';
    merged.catatanAtasan =
      pickText(primary.catatanAtasan, secondary.catatanAtasan) || '-';
    merged.catatanMudir =
      pickText(primary.catatanMudir, secondary.catatanMudir) || '-';
    merged.catatanSdm = pickText(primary.catatanSdm, secondary.catatanSdm) || '-';
    merged.tanggalDisetujui =
      pickText(primary.tanggalDisetujui, secondary.tanggalDisetujui) || '-';
    merged.tanggalDiarsipkan =
      pickText(primary.tanggalDiarsipkan, secondary.tanggalDiarsipkan) || '-';

    map.set(inc.idPermohonan, merged);
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.tanggalPengajuan || b.idPermohonan || '').localeCompare(
      String(a.tanggalPengajuan || a.idPermohonan || '')
    )
  );
}

function hydrateRequestsWithApprovalsServer(
  requests: any[],
  approvals: any[]
): any[] {
  if (!Array.isArray(requests) || requests.length === 0) return [];
  if (!Array.isArray(approvals) || approvals.length === 0) return requests;

  const byReqId = new Map<string, any[]>();
  for (const apr of approvals) {
    if (!apr || !apr.idPermohonan) continue;
    const list = byReqId.get(apr.idPermohonan) || [];
    list.push(apr);
    byReqId.set(apr.idPermohonan, list);
  }

  return requests.map((req) => {
    const related = byReqId.get(req.idPermohonan);
    if (!related || related.length === 0) return req;

    let ttdPemohonUrl = isValidSig(req.ttdPemohonUrl) ? req.ttdPemohonUrl : '';
    let waktuTtdPemohon = req.waktuTtdPemohon;
    let ttdAtasanUrl = isValidSig(req.ttdAtasanUrl) ? req.ttdAtasanUrl : '';
    let namaAtasan = req.namaAtasan;
    let waktuTtdAtasan = req.waktuTtdAtasan;
    let ttdMudirUrl = isValidSig(req.ttdMudirUrl) ? req.ttdMudirUrl : '';
    let namaMudir = req.namaMudir;
    let waktuTtdMudir = req.waktuTtdMudir;

    for (const apr of related) {
      const keputusan = String(apr.keputusan || '').toUpperCase().trim();
      const rolePenyetuju = String(apr.rolePenyetuju || '').toUpperCase().trim();
      const sig = isValidSig(apr.urlTandaTangan) ? apr.urlTandaTangan.trim() : '';

      if (keputusan === 'PENGAJUAN' || rolePenyetuju === 'PEMOHON') {
        if (!ttdPemohonUrl && sig) ttdPemohonUrl = sig;
        if (!waktuTtdPemohon && apr.waktuPersetujuan) waktuTtdPemohon = apr.waktuPersetujuan;
      } else if (
        rolePenyetuju === 'ATASAN LANGSUNG' ||
        rolePenyetuju.includes('ATASAN') ||
        rolePenyetuju.includes('KABID') ||
        rolePenyetuju.includes('KEPALA BIDANG')
      ) {
        if (keputusan === 'SETUJUI' && !ttdAtasanUrl && sig) ttdAtasanUrl = sig;
        if (!namaAtasan && apr.namaPenyetuju && apr.namaPenyetuju !== '-') {
          namaAtasan = apr.namaPenyetuju;
        }
        if (!waktuTtdAtasan && apr.waktuPersetujuan) waktuTtdAtasan = apr.waktuPersetujuan;
      } else if (rolePenyetuju === 'MUDIR UNIT' || rolePenyetuju.includes('MUDIR')) {
        if (keputusan === 'SETUJUI' && !ttdMudirUrl && sig) ttdMudirUrl = sig;
        if (!namaMudir && apr.namaPenyetuju && apr.namaPenyetuju !== '-') {
          namaMudir = apr.namaPenyetuju;
        }
        if (!waktuTtdMudir && apr.waktuPersetujuan) waktuTtdMudir = apr.waktuPersetujuan;
      }
    }

    return {
      ...req,
      ttdPemohonUrl: ttdPemohonUrl || req.ttdPemohonUrl,
      waktuTtdPemohon,
      ttdAtasanUrl: ttdAtasanUrl || req.ttdAtasanUrl,
      namaAtasan,
      waktuTtdAtasan,
      ttdMudirUrl: ttdMudirUrl || req.ttdMudirUrl,
      namaMudir,
      waktuTtdMudir,
    };
  });
}

function mergeByKey(
  existing: any[] = [],
  incoming: any[] = [],
  keyFn: (item: any) => string
): any[] {
  const map = new Map<string, any>();
  for (const item of existing || []) {
    if (!item) continue;
    const key = keyFn(item);
    if (key) map.set(key, item);
  }
  for (const item of incoming || []) {
    if (!item) continue;
    const key = keyFn(item);
    if (!key) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, item);
    } else if (item.urlTandaTangan || prev.urlTandaTangan) {
      map.set(key, {
        ...prev,
        ...item,
        urlTandaTangan:
          pickSig(item.urlTandaTangan, prev.urlTandaTangan) ||
          item.urlTandaTangan ||
          prev.urlTandaTangan,
      });
    } else {
      map.set(key, { ...prev, ...item });
    }
  }
  return Array.from(map.values());
}

function loadLocalTmpStore(): Record<string, any> | null {
  try {
    if (fs.existsSync(SHARED_STORE_FILE)) {
      return JSON.parse(fs.readFileSync(SHARED_STORE_FILE, 'utf-8'));
    }
  } catch {
    // ignore corrupted tmp file
  }
  return null;
}

function saveLocalTmpStore(store: Record<string, any>): void {
  try {
    fs.writeFileSync(SHARED_STORE_FILE, JSON.stringify(store), 'utf-8');
  } catch {
    // ignore tmp write failure
  }
}

async function upsertInChunks(
  supabase: SupabaseClient,
  table: string,
  rows: Record<string, any>[],
  onConflict: string,
  chunkSize = 200
): Promise<void> {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`Supabase upsert error on ${table}: ${error.message}`);
    }
  }
}

async function deleteRemovedIds(
  supabase: SupabaseClient,
  table: string,
  pkColumn: string,
  keepIds: Set<string>
): Promise<void> {
  const { data, error } = await supabase.from(table).select(pkColumn);
  if (error || !Array.isArray(data)) return;
  const toDelete = data
    .map((row: any) => String(row?.[pkColumn] || ''))
    .filter((id) => id && !keepIds.has(id));
  if (toDelete.length === 0) return;
  for (let i = 0; i < toDelete.length; i += 200) {
    const chunk = toDelete.slice(i, i + 200);
    await supabase.from(table).delete().in(pkColumn, chunk);
  }
}

export async function checkSupabaseHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  employeeCount?: number;
  requestCount?: number;
  message: string;
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      configured: false,
      connected: false,
      message:
        'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY belum diatur di Environment Variables server.',
    };
  }

  try {
    const [empRes, reqRes] = await Promise.all([
      supabase.from('master_pegawai').select('id_pegawai', { count: 'exact', head: true }),
      supabase.from('permohonan_izin').select('id_permohonan', { count: 'exact', head: true }),
    ]);

    if (empRes.error || reqRes.error) {
      console.error('Supabase health check error:', empRes.error || reqRes.error);
      return {
        configured: true,
        connected: false,
        message:
          'Koneksi Supabase terdeteksi, namun tabel belum dibuat. Jalankan skrip SQL di supabase/schema.sql pada Supabase SQL Editor.',
      };
    }

    return {
      configured: true,
      connected: true,
      employeeCount: empRes.count ?? 0,
      requestCount: reqRes.count ?? 0,
      message: `Terhubung ke Supabase PostgreSQL (${empRes.count ?? 0} pegawai, ${reqRes.count ?? 0} surat permohonan).`,
    };
  } catch (err) {
    console.error('Supabase health check exception:', err);
    return {
      configured: true,
      connected: false,
      message: 'Gagal menghubungi server Supabase. Periksa SUPABASE_URL dan Service Role Key.',
    };
  }
}

export async function loadStoreFromBackend(): Promise<{
  store: Record<string, any> | null;
  source: 'supabase' | 'local_tmp' | 'empty';
}> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    const local = loadLocalTmpStore();
    return {
      store: local,
      source: local ? 'local_tmp' : 'empty',
    };
  }

  try {
    const [empRes, usrRes, reqRes, aprRes, arcRes, ntfRes, kvRes] = await Promise.all([
      supabase.from('master_pegawai').select('data').order('nama_lengkap', { ascending: true }),
      supabase.from('users_akun').select('data').order('nama_pengguna', { ascending: true }),
      supabase
        .from('permohonan_izin')
        .select('data')
        .order('tanggal_pengajuan', { ascending: false }),
      supabase.from('persetujuan_ttd').select('data'),
      supabase.from('arsip_dokumen').select('data'),
      supabase.from('notifikasi').select('data'),
      supabase.from('app_kv_store').select('key, value'),
    ]);

    if (empRes.error) {
      throw new Error(empRes.error.message);
    }

    const employees = (empRes.data || []).map((r: any) => r.data).filter(Boolean);
    const users = (usrRes.data || []).map((r: any) => r.data).filter(Boolean);
    const rawRequests = (reqRes.data || []).map((r: any) => r.data).filter(Boolean);
    const approvals = (aprRes.data || []).map((r: any) => r.data).filter(Boolean);
    const archives = (arcRes.data || []).map((r: any) => r.data).filter(Boolean);
    const notifications = (ntfRes.data || []).map((r: any) => r.data).filter(Boolean);

    const kvMap = new Map<string, any>();
    for (const row of kvRes.data || []) {
      if (row?.key) kvMap.set(row.key, row.value);
    }

    // Jika tabel Supabase masih benar-benar kosong (belum pernah diisi), kembalikan null
    if (
      employees.length === 0 &&
      users.length === 0 &&
      rawRequests.length === 0 &&
      kvMap.size === 0
    ) {
      return { store: null, source: 'empty' };
    }

    const hydratedRequests = hydrateRequestsWithApprovalsServer(rawRequests, approvals);

    const store: Record<string, any> = {
      status: {
        ...(kvMap.get('status') || {}),
        isInitialized: true,
        connectionMode: 'SUPABASE_CLOUD',
      },
      MASTER_PEGAWAI: employees,
      USERS: users,
      PERMOHONAN: hydratedRequests,
      KETENTUAN_IZIN_CUTI: kvMap.get('KETENTUAN_IZIN_CUTI') || undefined,
      PERSETUJUAN: approvals,
      NOTIFIKASI: notifications,
      ARSIP_DOKUMEN: archives,
      LOG_AKTIVITAS: kvMap.get('LOG_AKTIVITAS') || [],
      PENGATURAN: kvMap.get('PENGATURAN') || undefined,
    };

    return { store, source: 'supabase' };
  } catch (err) {
    console.error('Failed loading store from Supabase:', err);
    const fallback = loadLocalTmpStore();
    return {
      store: fallback,
      source: fallback ? 'local_tmp' : 'empty',
    };
  }
}

export async function saveStoreToBackend(
  incoming: Record<string, any>,
  options?: { replaceAll?: boolean; replaceEmployees?: boolean }
): Promise<{
  store: Record<string, any>;
  source: 'supabase' | 'local_tmp';
  skippedBootstrapOverwrite?: boolean;
}> {
  const replaceAll = Boolean(options?.replaceAll);
  const replaceEmployees = Boolean(options?.replaceEmployees);

  const { store: existing } = await loadStoreFromBackend();

  // PERLINDUNGAN KRITIS:
  // Jangan pernah biarkan browser baru (yang hanya berisi 5 akun dummy bawaan & 0 surat)
  // menimpa data pegawai/surat asli yang sudah tersimpan di database!
  if (
    existing &&
    !replaceAll &&
    !replaceEmployees &&
    !isBootstrapOnlyStore(existing) &&
    isBootstrapOnlyStore(incoming)
  ) {
    return {
      store: existing,
      source: isSupabaseConfigured() ? 'supabase' : 'local_tmp',
      skippedBootstrapOverwrite: true,
    };
  }

  let nextStore: Record<string, any>;

  if (!existing || replaceAll) {
    nextStore = {
      ...incoming,
      PERMOHONAN: hydrateRequestsWithApprovalsServer(
        incoming.PERMOHONAN || [],
        incoming.PERSETUJUAN || []
      ),
    };
  } else {
    const mergedApprovals = mergeByKey(
      existing.PERSETUJUAN || [],
      incoming.PERSETUJUAN || [],
      (a) => String(a?.idPersetujuan || '').trim()
    );

    const mergedRequests = hydrateRequestsWithApprovalsServer(
      mergeRequestRecords(existing.PERMOHONAN || [], incoming.PERMOHONAN || []),
      mergedApprovals
    );

    const mergedArchives = mergeByKey(
      existing.ARSIP_DOKUMEN || [],
      incoming.ARSIP_DOKUMEN || [],
      (d) => String(d?.idPermohonan || d?.idDokumen || '').trim()
    );

    const mergedNotifications = mergeByKey(
      existing.NOTIFIKASI || [],
      incoming.NOTIFIKASI || [],
      (n) => String(n?.idNotifikasi || '').trim()
    );

    const mergedEmployees = replaceEmployees
      ? incoming.MASTER_PEGAWAI || []
      : mergeByKey(
          existing.MASTER_PEGAWAI || [],
          incoming.MASTER_PEGAWAI || [],
          (e) => String(e?.idPegawai || e?.nip || '').trim()
        );

    const mergedUsers = replaceEmployees
      ? incoming.USERS || []
      : mergeByKey(
          existing.USERS || [],
          incoming.USERS || [],
          (u) => String(u?.userId || u?.idPegawai || '').trim()
        );

    const mergedLogs = mergeByKey(
      existing.LOG_AKTIVITAS || [],
      incoming.LOG_AKTIVITAS || [],
      (l) => String(l?.idLog || '').trim()
    ).slice(0, 300);

    nextStore = {
      ...existing,
      ...incoming,
      status: {
        ...(existing.status || {}),
        ...(incoming.status || {}),
        gasWebAppUrl:
          incoming.status?.gasWebAppUrl || existing.status?.gasWebAppUrl || '',
      },
      MASTER_PEGAWAI: mergedEmployees,
      USERS: mergedUsers,
      PERMOHONAN: mergedRequests,
      PERSETUJUAN: mergedApprovals,
      ARSIP_DOKUMEN: mergedArchives,
      NOTIFIKASI: mergedNotifications,
      LOG_AKTIVITAS: mergedLogs,
      KETENTUAN_IZIN_CUTI:
        Array.isArray(incoming.KETENTUAN_IZIN_CUTI) &&
        incoming.KETENTUAN_IZIN_CUTI.length > 0
          ? incoming.KETENTUAN_IZIN_CUTI
          : existing.KETENTUAN_IZIN_CUTI || [],
      PENGATURAN:
        Array.isArray(incoming.PENGATURAN) && incoming.PENGATURAN.length > 0
          ? incoming.PENGATURAN
          : existing.PENGATURAN || [],
    };
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    saveLocalTmpStore(nextStore);
    return { store: nextStore, source: 'local_tmp' };
  }

  const nowIso = new Date().toISOString();

  const empRows = (nextStore.MASTER_PEGAWAI || [])
    .filter((e: any) => e && (e.idPegawai || e.nip))
    .map((e: any) => ({
      id_pegawai: String(e.idPegawai || e.nip).trim(),
      nip: String(e.nip || e.idPegawai || '').trim(),
      nama_lengkap: String(e.namaLengkap || '').trim() || 'Tanpa Nama',
      jabatan: String(e.jabatan || '').trim(),
      unit: String(e.unit || '').trim(),
      bidang: String(e.bidang || '').trim(),
      bagian: String(e.bagian || '').trim(),
      status_aktif: String(e.statusAktif || 'Aktif').trim(),
      data: e,
      updated_at: nowIso,
    }));

  const userRows = (nextStore.USERS || [])
    .filter((u: any) => u && u.userId)
    .map((u: any) => ({
      user_id: String(u.userId).trim(),
      id_pegawai: String(u.idPegawai || '').trim(),
      nama_pengguna: String(u.namaPengguna || '').trim() || 'Pengguna',
      email: String(u.email || '').trim(),
      role: String(u.role || 'PEGAWAI').trim(),
      status_akun: String(u.statusAkun || 'Aktif').trim(),
      data: u,
      updated_at: nowIso,
    }));

  const reqRows = (nextStore.PERMOHONAN || [])
    .filter((r: any) => r && r.idPermohonan)
    .map((r: any) => ({
      id_permohonan: String(r.idPermohonan).trim(),
      nomor_permohonan: String(r.nomorPermohonan || '').trim(),
      id_pegawai: String(r.idPegawai || '').trim(),
      nama_pegawai: String(r.namaPegawai || '').trim(),
      status_permohonan: String(r.statusPermohonan || '').trim(),
      tanggal_pengajuan: String(r.tanggalPengajuan || '').trim(),
      data: r,
      updated_at: nowIso,
    }));

  const aprRows = (nextStore.PERSETUJUAN || [])
    .filter((a: any) => a && a.idPersetujuan)
    .map((a: any) => ({
      id_persetujuan: String(a.idPersetujuan).trim(),
      id_permohonan: String(a.idPermohonan || '').trim(),
      role_penyetuju: String(a.rolePenyetuju || '').trim(),
      keputusan: String(a.keputusan || '').trim(),
      data: a,
      updated_at: nowIso,
    }));

  const arcRows = (nextStore.ARSIP_DOKUMEN || [])
    .filter((d: any) => d && (d.idDokumen || d.idPermohonan))
    .map((d: any) => ({
      id_dokumen: String(d.idDokumen || d.idPermohonan).trim(),
      id_permohonan: String(d.idPermohonan || '').trim(),
      data: d,
      updated_at: nowIso,
    }));

  const notifRows = (nextStore.NOTIFIKASI || [])
    .filter((n: any) => n && n.idNotifikasi)
    .slice(0, 500)
    .map((n: any) => ({
      id_notifikasi: String(n.idNotifikasi).trim(),
      user_id: String(n.userId || '').trim(),
      status_dibaca: String(n.statusDibaca || 'BELUM DIBACA').trim(),
      data: n,
      updated_at: nowIso,
    }));

  const kvRows: { key: string; value: any; updated_at: string }[] = [
    {
      key: 'status',
      value: { ...(nextStore.status || {}), connectionMode: 'SUPABASE_CLOUD' },
      updated_at: nowIso,
    },
    {
      key: 'LOG_AKTIVITAS',
      value: (nextStore.LOG_AKTIVITAS || []).slice(0, 300),
      updated_at: nowIso,
    },
  ];
  if (Array.isArray(nextStore.KETENTUAN_IZIN_CUTI) && nextStore.KETENTUAN_IZIN_CUTI.length > 0) {
    kvRows.push({
      key: 'KETENTUAN_IZIN_CUTI',
      value: nextStore.KETENTUAN_IZIN_CUTI,
      updated_at: nowIso,
    });
  }
  if (Array.isArray(nextStore.PENGATURAN) && nextStore.PENGATURAN.length > 0) {
    kvRows.push({
      key: 'PENGATURAN',
      value: nextStore.PENGATURAN,
      updated_at: nowIso,
    });
  }

  await Promise.all([
    upsertInChunks(supabase, 'master_pegawai', empRows, 'id_pegawai'),
    upsertInChunks(supabase, 'users_akun', userRows, 'user_id'),
    upsertInChunks(supabase, 'permohonan_izin', reqRows, 'id_permohonan'),
    upsertInChunks(supabase, 'persetujuan_ttd', aprRows, 'id_persetujuan'),
    upsertInChunks(supabase, 'arsip_dokumen', arcRows, 'id_dokumen'),
    upsertInChunks(supabase, 'notifikasi', notifRows, 'id_notifikasi'),
    upsertInChunks(supabase, 'app_kv_store', kvRows, 'key'),
  ]);

  if (replaceEmployees || replaceAll) {
    await Promise.all([
      deleteRemovedIds(
        supabase,
        'master_pegawai',
        'id_pegawai',
        new Set(empRows.map((r: any) => r.id_pegawai))
      ),
      deleteRemovedIds(
        supabase,
        'users_akun',
        'user_id',
        new Set(userRows.map((r: any) => r.user_id))
      ),
    ]);
  }

  nextStore.status = {
    ...(nextStore.status || {}),
    connectionMode: 'SUPABASE_CLOUD',
  };

  return { store: nextStore, source: 'supabase' };
}
