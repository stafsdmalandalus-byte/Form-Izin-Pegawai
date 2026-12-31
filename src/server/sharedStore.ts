import fs from 'fs';

const SHARED_STORE_FILE = '/tmp/alandalus_shared_store_v1.json';
const CACHE_TTL_MS = 120_000;
const GAS_FETCH_TIMEOUT_MS = 10_000;

export const DEFAULT_GAS_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbzL3bshuwagfk7r5NCEjgC4xXHQwW6bqCQjWl13VAcEVF8tPiqyuzx6N7ooz5ClJQvk7w/exec';

const LEGACY_DUMMY_IDS = new Set([
  '19950101002',
  '19850202003',
  '19800303004',
  '19750505005',
  'PEG-001',
  'ATASAN-01',
  'MUDIR-01',
]);

const BOOTSTRAP_ADMIN_ID = '20261110001';

let memoryStore: Record<string, any> | null = null;
let lastGasPullTimestamp = 0;
let inFlightGasPull: Promise<Record<string, any> | null> | null = null;

function getTombstoneSet(store?: Record<string, any> | null, extraIds?: string[]): Set<string> {
  const set = new Set<string>();
  const existingIds = Array.isArray(store?.deletedRequestIds) ? store!.deletedRequestIds : [];
  for (const id of [...existingIds, ...(extraIds || [])]) {
    const clean = String(id || '').trim();
    if (clean) set.add(clean);
  }
  return set;
}

function purgeDeletedRequestsFromStore(
  store: Record<string, any>,
  tombstones: Set<string>
): Record<string, any> {
  if (tombstones.size === 0) return store;
  return {
    ...store,
    deletedRequestIds: Array.from(tombstones).slice(-500),
    PERMOHONAN: Array.isArray(store.PERMOHONAN)
      ? store.PERMOHONAN.filter((r: any) => !tombstones.has(String(r?.idPermohonan || '').trim()))
      : store.PERMOHONAN,
    PERSETUJUAN: Array.isArray(store.PERSETUJUAN)
      ? store.PERSETUJUAN.filter((a: any) => !tombstones.has(String(a?.idPermohonan || '').trim()))
      : store.PERSETUJUAN,
    ARSIP_DOKUMEN: Array.isArray(store.ARSIP_DOKUMEN)
      ? store.ARSIP_DOKUMEN.filter((d: any) => !tombstones.has(String(d?.idPermohonan || '').trim()))
      : store.ARSIP_DOKUMEN,
    NOTIFIKASI: Array.isArray(store.NOTIFIKASI)
      ? store.NOTIFIKASI.filter((n: any) => !tombstones.has(String(n?.idPermohonan || '').trim()))
      : store.NOTIFIKASI,
  };
}

export function isSafeGasUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' && parsed.hostname === 'script.google.com';
  } catch {
    return false;
  }
}

export function getEnvGasWebAppUrl(): string {
  const candidate = (process.env.GAS_WEB_APP_URL || process.env.VITE_GAS_WEB_APP_URL || '').trim();
  if (isSafeGasUrl(candidate)) return candidate;
  return DEFAULT_GAS_WEB_APP_URL;
}

export function isCustomEnvGasConfigured(): boolean {
  const candidate = (process.env.GAS_WEB_APP_URL || process.env.VITE_GAS_WEB_APP_URL || '').trim();
  return isSafeGasUrl(candidate);
}

function isLegacyDummyName(name?: string): boolean {
  const clean = String(name || '').trim().toLowerCase();
  return (
    clean.startsWith('akun role pegawai') ||
    clean.startsWith('akun role atasan') ||
    clean.startsWith('akun role mudir') ||
    clean === 'super administrator sistem'
  );
}

export function stripLegacyDummyAccounts(store: Record<string, any>): Record<string, any> {
  if (!store || typeof store !== 'object') return store;

  const rawEmps = Array.isArray(store.MASTER_PEGAWAI) ? store.MASTER_PEGAWAI : [];
  const rawUsers = Array.isArray(store.USERS) ? store.USERS : [];

  const filteredEmps = rawEmps.filter((e: any) => {
    const id = String(e?.idPegawai || e?.nip || '').trim();
    if (LEGACY_DUMMY_IDS.has(id) || isLegacyDummyName(e?.namaLengkap)) return false;
    return true;
  });

  const hasNonBootstrapRealEmps = filteredEmps.some(
    (e: any) => String(e?.idPegawai || e?.nip || '').trim() !== BOOTSTRAP_ADMIN_ID
  );

  const finalEmps = hasNonBootstrapRealEmps
    ? filteredEmps.filter(
        (e: any) => String(e?.idPegawai || e?.nip || '').trim() !== BOOTSTRAP_ADMIN_ID
      )
    : filteredEmps;

  const filteredUsers = rawUsers.filter((u: any) => {
    const id = String(u?.idPegawai || '').trim();
    if (LEGACY_DUMMY_IDS.has(id) || isLegacyDummyName(u?.namaPengguna)) return false;
    return true;
  });

  const finalUsers = hasNonBootstrapRealEmps
    ? filteredUsers.filter((u: any) => String(u?.idPegawai || '').trim() !== BOOTSTRAP_ADMIN_ID)
    : filteredUsers;

  return {
    ...store,
    MASTER_PEGAWAI: finalEmps,
    USERS: finalUsers,
  };
}

export function isBootstrapOnlyStore(store: any): boolean {
  if (!store || typeof store !== 'object') return true;
  const emps = Array.isArray(store.MASTER_PEGAWAI) ? store.MASTER_PEGAWAI : [];
  const reqs = Array.isArray(store.PERMOHONAN) ? store.PERMOHONAN : [];
  if (reqs.length > 0) return false;
  if (emps.length === 0) return true;
  return emps.every((e: any) => {
    const id = String(e?.idPegawai || e?.nip || '').trim();
    return (
      id === BOOTSTRAP_ADMIN_ID ||
      LEGACY_DUMMY_IDS.has(id) ||
      isLegacyDummyName(e?.namaLengkap)
    );
  });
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
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  return trimmed.startsWith('data:image/') && trimmed.length >= 350 && trimmed.length <= 65000;
}

function getApprovalMergeKeyServer(a: any): string {
  if (!a) return '';
  const reqId = String(a.idPermohonan || '').trim();
  const kep = String(a.keputusan || '').toUpperCase().trim();
  const roleRaw = String(a.rolePenyetuju || '').toUpperCase().trim();
  const idFallback = String(a.idPersetujuan || '').trim();

  if (!reqId) return idFallback;

  let roleBucket = roleRaw || 'OTHER';
  if (kep === 'PENGAJUAN' || roleRaw === 'PEMOHON' || roleRaw === 'PEGAWAI') {
    roleBucket = 'PEMOHON';
  } else if (
    roleRaw === 'ATASAN LANGSUNG' ||
    roleRaw.includes('ATASAN') ||
    roleRaw.includes('KABID') ||
    roleRaw.includes('KEPALA BIDANG')
  ) {
    roleBucket = 'ATASAN';
  } else if (roleRaw === 'MUDIR UNIT' || roleRaw.includes('MUDIR')) {
    roleBucket = 'MUDIR';
  }

  return `${reqId}::${roleBucket}::${kep || 'LOG'}`;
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
  if (memoryStore) return memoryStore;
  try {
    if (fs.existsSync(SHARED_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SHARED_STORE_FILE, 'utf-8'));
      memoryStore = stripLegacyDummyAccounts(parsed);
      return memoryStore;
    }
  } catch {
    // ignore corrupted tmp file
  }
  return null;
}

let diskWriteInFlight = false;
let pendingDiskPayload: string | null = null;

function flushDiskWriteQueue(): void {
  if (diskWriteInFlight || pendingDiskPayload === null) return;
  const payload = pendingDiskPayload;
  pendingDiskPayload = null;
  diskWriteInFlight = true;
  fs.promises
    .writeFile(SHARED_STORE_FILE, payload, 'utf-8')
    .catch(() => {
      // ignore tmp write failure
    })
    .finally(() => {
      diskWriteInFlight = false;
      if (pendingDiskPayload !== null) {
        flushDiskWriteQueue();
      }
    });
}

function saveLocalTmpStore(store: Record<string, any>): void {
  const cleaned = stripLegacyDummyAccounts(store);
  memoryStore = cleaned;
  try {
    pendingDiskPayload = JSON.stringify(cleaned);
    flushDiskWriteQueue();
  } catch {
    // ignore serialization failure
  }
}

function normRelIdServer(val: unknown): string {
  const clean = String(val ?? '').trim();
  return clean && clean !== 'undefined' && clean !== 'null' ? clean : '-';
}

function syncUsersFromEmployeesServer(
  employeesRaw: any[],
  usersRaw: any[]
): any[] {
  const employees = Array.isArray(employeesRaw) ? employeesRaw : [];
  const users = Array.isArray(usersRaw) ? [...usersRaw] : [];
  if (employees.length === 0 || users.length === 0) return users;

  return users.map((u) => {
    if (!u || typeof u !== 'object') return u;
    const uEmpId = String(u.idPegawai || '').trim();
    const uNameLower = String(u.namaPengguna || '').trim().toLowerCase();
    const uEmailLower = String(u.email || '').trim().toLowerCase();

    const emp = employees.find((e) => {
      if (!e || typeof e !== 'object') return false;
      const eId = String(e.idPegawai || e.nip || '').trim();
      const eNip = String(e.nip || '').trim();
      const eNameLower = String(e.namaLengkap || '').trim().toLowerCase();
      const eEmailLower = String(e.email || '').trim().toLowerCase();
      return (
        (uEmpId && (uEmpId === eId || uEmpId === eNip)) ||
        (uNameLower && eNameLower && uNameLower === eNameLower) ||
        (uEmailLower && eEmailLower && uEmailLower === eEmailLower)
      );
    });
    if (!emp) return u;

    return {
      ...u,
      idPegawai: emp.idPegawai || u.idPegawai,
      namaPengguna: emp.namaLengkap || u.namaPengguna,
      email: String(emp.email || '').trim() || u.email,
      unit: String(emp.unit || '').trim() || u.unit || '-',
      idAtasan: normRelIdServer(emp.idAtasanLangsung),
      idMudir: normRelIdServer(emp.idMudirUnit),
      statusAkun: emp.statusAktif || u.statusAkun || 'Aktif',
    };
  });
}

/**
 * Menarik data terbaru langsung dari Google Apps Script (Google Spreadsheet) di sisi server
 * dengan deduplikasi promise agar permintaan bersamaan tidak membebani GAS.
 */
async function pullFreshFromGasOnServer(
  gasUrl: string,
  existing: Record<string, any> | null
): Promise<Record<string, any> | null> {
  if (!isSafeGasUrl(gasUrl)) return null;
  if (inFlightGasPull) {
    return inFlightGasPull;
  }

  inFlightGasPull = (async () => {
    try {
      const sep = gasUrl.includes('?') ? '&' : '?';
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), GAS_FETCH_TIMEOUT_MS);
      const res = await fetch(`${gasUrl}${sep}action=syncPull&_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      if (!res.ok) return null;
      const json: any = await res.json().catch(() => null);
      if (!json || json.success === false || !json.data) return null;

      const data = json.data;
      const mergedApprovals = mergeByKey(
        existing?.PERSETUJUAN || [],
        Array.isArray(data.PERSETUJUAN) ? data.PERSETUJUAN : [],
        getApprovalMergeKeyServer
      );
      const mergedRequests = hydrateRequestsWithApprovalsServer(
        mergeRequestRecords(
          existing?.PERMOHONAN || [],
          Array.isArray(data.PERMOHONAN) ? data.PERMOHONAN : []
        ),
        mergedApprovals
      );
      const mergedArchives = mergeByKey(
        existing?.ARSIP_DOKUMEN || [],
        Array.isArray(data.ARSIP_DOKUMEN) ? data.ARSIP_DOKUMEN : [],
        (d) => String(d?.idPermohonan || d?.idDokumen || '').trim()
      );
      const mergedNotifications = mergeByKey(
        existing?.NOTIFIKASI || [],
        Array.isArray(data.NOTIFIKASI) ? data.NOTIFIKASI : [],
        (n) => String(n?.idNotifikasi || '').trim()
      );

      const tombstones = getTombstoneSet(existing);
      const nextStore: Record<string, any> = purgeDeletedRequestsFromStore(
        stripLegacyDummyAccounts({
          ...(existing || {}),
          status: {
            ...(existing?.status || {}),
            isInitialized: true,
            gasWebAppUrl: gasUrl,
            connectionMode: 'GAS_CLOUD',
            spreadsheetId: data.spreadsheetId || existing?.status?.spreadsheetId || '',
            spreadsheetName:
              data.spreadsheetName ||
              existing?.status?.spreadsheetName ||
              'DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS',
          },
          MASTER_PEGAWAI: Array.isArray(data.MASTER_PEGAWAI)
            ? data.MASTER_PEGAWAI
            : existing?.MASTER_PEGAWAI || [],
          USERS: syncUsersFromEmployeesServer(
            Array.isArray(data.MASTER_PEGAWAI)
              ? data.MASTER_PEGAWAI
              : existing?.MASTER_PEGAWAI || [],
            Array.isArray(data.USERS) ? data.USERS : existing?.USERS || []
          ),
          PERMOHONAN: mergedRequests,
          PERSETUJUAN: mergedApprovals,
          ARSIP_DOKUMEN: mergedArchives,
          NOTIFIKASI: mergedNotifications,
          KETENTUAN_IZIN_CUTI:
            Array.isArray(data.KETENTUAN_IZIN_CUTI) && data.KETENTUAN_IZIN_CUTI.length > 0
              ? data.KETENTUAN_IZIN_CUTI
              : existing?.KETENTUAN_IZIN_CUTI,
          LOG_AKTIVITAS:
            Array.isArray(data.LOG_AKTIVITAS) && data.LOG_AKTIVITAS.length > 0
              ? data.LOG_AKTIVITAS
              : existing?.LOG_AKTIVITAS || [],
          PENGATURAN:
            Array.isArray(data.PENGATURAN) && data.PENGATURAN.length > 0
              ? data.PENGATURAN
              : existing?.PENGATURAN,
        }),
        tombstones
      );

      lastGasPullTimestamp = Date.now();
      saveLocalTmpStore(nextStore);
      return nextStore;
    } catch {
      return null;
    } finally {
      inFlightGasPull = null;
    }
  })();

  return inFlightGasPull;
}

export async function checkServerGasHealth(): Promise<{
  envConfigured: boolean;
  hasGasUrl: boolean;
  employeeCount: number;
  requestCount: number;
  message: string;
}> {
  const customEnv = isCustomEnvGasConfigured();
  const activeGas = getEnvGasWebAppUrl();
  const local = loadLocalTmpStore();
  const empCount = Array.isArray(local?.MASTER_PEGAWAI) ? local!.MASTER_PEGAWAI.length : 0;
  const reqCount = Array.isArray(local?.PERMOHONAN) ? local!.PERMOHONAN.length : 0;

  return {
    envConfigured: customEnv,
    hasGasUrl: Boolean(activeGas),
    employeeCount: empCount,
    requestCount: reqCount,
    message: `Terhubung otomatis ke Google Spreadsheet Pesantren Al-Andalus (${empCount} pegawai, ${reqCount} surat tersimpan di cache server).`,
  };
}

export async function loadStoreFromBackend(options?: { forceRefresh?: boolean }): Promise<{
  store: Record<string, any> | null;
  source: 'gas_server_bridge' | 'local_tmp' | 'empty';
  envGasConfigured: boolean;
}> {
  const activeGasUrl = getEnvGasWebAppUrl();
  const existing = loadLocalTmpStore();
  const resolvedGasUrl = isSafeGasUrl(existing?.status?.gasWebAppUrl)
    ? existing!.status.gasWebAppUrl
    : activeGasUrl;

  const hasWarmRealCache = Boolean(existing && !isBootstrapOnlyStore(existing));
  const isStale = Date.now() - lastGasPullTimestamp > CACHE_TTL_MS;

  // 1. Jika cache sudah punya data pegawai asli dan tidak dipaksa refresh -> respon INSTAN (<50ms) + segarkan di background jika > 60 detik
  if (hasWarmRealCache && !options?.forceRefresh) {
    if (isStale && resolvedGasUrl) {
      pullFreshFromGasOnServer(resolvedGasUrl, existing).catch(() => {});
    }
    const withGas = {
      ...existing!,
      status: {
        ...(existing!.status || {}),
        gasWebAppUrl: resolvedGasUrl,
        connectionMode: 'GAS_CLOUD',
      },
    };
    return {
      store: withGas,
      source: 'gas_server_bridge',
      envGasConfigured: true,
    };
  }

  // 2. Cold-start (Vercel / Cloud Run baru menyala) atau user klik Muat Ulang -> tarik langsung dari Google Spreadsheet
  if (resolvedGasUrl) {
    const fresh = await pullFreshFromGasOnServer(resolvedGasUrl, existing);
    if (fresh) {
      return {
        store: fresh,
        source: 'gas_server_bridge',
        envGasConfigured: true,
      };
    }
  }

  if (existing) {
    return {
      store: {
        ...existing,
        status: {
          ...(existing.status || {}),
          gasWebAppUrl: resolvedGasUrl,
          connectionMode: 'GAS_CLOUD',
        },
      },
      source: 'local_tmp',
      envGasConfigured: true,
    };
  }

  return {
    store: null,
    source: 'empty',
    envGasConfigured: true,
  };
}

export async function saveStoreToBackend(
  incomingRaw: Record<string, any>,
  options?: { replaceAll?: boolean; replaceEmployees?: boolean; deletedRequestIds?: string[] }
): Promise<{
  store: Record<string, any>;
  source: 'gas_server_bridge' | 'local_tmp';
  skippedBootstrapOverwrite?: boolean;
}> {
  const replaceAll = Boolean(options?.replaceAll);
  const replaceEmployees = Boolean(options?.replaceEmployees);
  const incoming = stripLegacyDummyAccounts(incomingRaw);
  const envGas = getEnvGasWebAppUrl();

  const existing = loadLocalTmpStore();
  const tombstones = getTombstoneSet(existing, [
    ...(Array.isArray(incomingRaw?.deletedRequestIds) ? incomingRaw.deletedRequestIds : []),
    ...(Array.isArray(options?.deletedRequestIds) ? options!.deletedRequestIds : []),
  ]);

  // PERLINDUNGAN KRITIS:
  // Jangan pernah biarkan browser baru (yang kosong / hanya akun cadangan Admin) menimpa data pegawai/surat asli!
  if (
    existing &&
    !replaceAll &&
    !replaceEmployees &&
    !isBootstrapOnlyStore(existing) &&
    isBootstrapOnlyStore(incoming)
  ) {
    return {
      store: existing,
      source: envGas ? 'gas_server_bridge' : 'local_tmp',
      skippedBootstrapOverwrite: true,
    };
  }

  const incomingHydratedRequests = hydrateRequestsWithApprovalsServer(
    Array.isArray(incoming.PERMOHONAN) ? incoming.PERMOHONAN : [],
    mergeByKey(
      existing?.PERSETUJUAN || [],
      Array.isArray(incoming.PERSETUJUAN) ? incoming.PERSETUJUAN : [],
      getApprovalMergeKeyServer
    )
  );

  // PENEGAKAN AUDIT TTD PEMOHON DI SISI SERVER:
  // Tolak setiap permohonan BARU atau hasil revisi/draft yang dikirim ke Atasan Langsung tanpa TTD Pemohon yang sah.
  const existingReqMap = new Map<string, any>();
  for (const er of existing?.PERMOHONAN || []) {
    if (er && er.idPermohonan) existingReqMap.set(er.idPermohonan, er);
  }
  for (const req of incomingHydratedRequests) {
    if (!req || req.statusPermohonan !== 'MENUNGGU PERSETUJUAN ATASAN') continue;
    const prevReq = existingReqMap.get(req.idPermohonan);
    const isNewlySubmittedToSupervisor =
      !prevReq ||
      prevReq.statusPermohonan === 'DRAFT' ||
      prevReq.statusPermohonan === 'PERLU REVISI ATASAN' ||
      prevReq.statusPermohonan === 'PERLU REVISI MUDIR';

    if (isNewlySubmittedToSupervisor && !isValidSig(req.ttdPemohonUrl)) {
      const err: any = new Error(
        `Permohonan ${req.nomorPermohonan || req.idPermohonan} ditolak server: Tanda tangan digital Pemohon wajib dibubuhkan sebelum dikirim ke Atasan Langsung.`
      );
      err.statusCode = 400;
      throw err;
    }
  }

  let nextStore: Record<string, any>;
  if (!existing || replaceAll) {
    nextStore = stripLegacyDummyAccounts({
      ...incoming,
      status: {
        ...(incoming.status || {}),
        gasWebAppUrl: incoming.status?.gasWebAppUrl || envGas || '',
      },
      PERMOHONAN: hydrateRequestsWithApprovalsServer(
        incoming.PERMOHONAN || [],
        incoming.PERSETUJUAN || []
      ),
    });
  } else {
    const mergedApprovals = mergeByKey(
      existing.PERSETUJUAN || [],
      incoming.PERSETUJUAN || [],
      getApprovalMergeKeyServer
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

    nextStore = stripLegacyDummyAccounts({
      ...existing,
      ...incoming,
      status: {
        ...(existing.status || {}),
        ...(incoming.status || {}),
        gasWebAppUrl:
          incoming.status?.gasWebAppUrl || existing.status?.gasWebAppUrl || envGas || '',
      },
      MASTER_PEGAWAI: mergedEmployees,
      USERS: syncUsersFromEmployeesServer(mergedEmployees, mergedUsers),
      PERMOHONAN: mergedRequests,
      PERSETUJUAN: mergedApprovals,
      ARSIP_DOKUMEN: mergedArchives,
      NOTIFIKASI: mergedNotifications,
    });
  }

  nextStore = purgeDeletedRequestsFromStore(nextStore, tombstones);
  saveLocalTmpStore(nextStore);
  return {
    store: nextStore,
    source: envGas ? 'gas_server_bridge' : 'local_tmp',
  };
}
