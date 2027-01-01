import {
  ActivityLog,
  AppNotification,
  ApprovalRecord,
  DatabaseStatus,
  DocumentArchive,
  Employee,
  LeavePolicy,
  LeaveRequest,
  PesantrenHoliday,
  SystemSetting,
  UserAccount,
  UserRole,
} from '../types';
import {
  ARSIP_IZIN_ISO_FOLDER_ID,
  ARSIP_IZIN_ISO_FOLDER_NAME,
  ARSIP_IZIN_ISO_FOLDER_URL,
  DEFAULT_GAS_WEB_APP_URL,
  INITIAL_LEAVE_POLICIES,
  INITIAL_SETTINGS,
  SHEET_NAMES,
} from '../data/initialPolicies';

export {
  ARSIP_IZIN_ISO_FOLDER_ID,
  ARSIP_IZIN_ISO_FOLDER_NAME,
  ARSIP_IZIN_ISO_FOLDER_URL,
};

export const resolveClearArchiveUrl = (rawUrl?: string): string => {
  const clean = String(rawUrl || '').trim();
  if (clean.startsWith('https://drive.google.com/')) {
    return clean;
  }
  return ARSIP_IZIN_ISO_FOLDER_URL;
};

const STORAGE_KEY = 'ALANDALUS_LEAVE_SYSTEM_DB_V1';

export interface FullDatabaseStore {
  status: DatabaseStatus;
  MASTER_PEGAWAI: Employee[];
  USERS: UserAccount[];
  PERMOHONAN: LeaveRequest[];
  KETENTUAN_IZIN_CUTI: LeavePolicy[];
  PERSETUJUAN: ApprovalRecord[];
  NOTIFIKASI: AppNotification[];
  ARSIP_DOKUMEN: DocumentArchive[];
  LOG_AKTIVITAS: ActivityLog[];
  PENGATURAN: SystemSetting[];
  deletedRequestIds?: string[];
}

const nowStr = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

// Normalisasi berbagai penamaan jabatan/role dari Google Spreadsheet / Excel (mis. "KEPALA BIDANG", "KABID", "KABAG", "MUDIR", "STAF SDM") ke 5 role standar sistem
export const normalizeUserRole = (rawRole?: string): UserRole => {
  const clean = String(rawRole || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

  if (!clean) return 'PEGAWAI';
  if (clean === 'SUPER ADMIN' || clean.includes('SUPER ADMIN') || clean === 'SUPERADMIN') {
    return 'SUPER ADMIN';
  }
  if (
    clean === 'ADMIN SDM' ||
    clean.includes('ADMIN SDM') ||
    clean.includes('STAF SDM') ||
    clean.includes('HRD') ||
    clean === 'ADMIN' ||
    clean === 'SDM'
  ) {
    return 'ADMIN SDM';
  }
  if (
    clean === 'MUDIR UNIT' ||
    clean.includes('MUDIR') ||
    clean.includes('DIREKTUR') ||
    clean.includes('PIMPINAN UNIT') ||
    clean.includes('PIMPINAN PESANTREN')
  ) {
    return 'MUDIR UNIT';
  }
  if (
    clean === 'ATASAN LANGSUNG' ||
    clean.includes('ATASAN') ||
    clean.includes('KEPALA BIDANG') ||
    clean.includes('KABID') ||
    clean.includes('KEPALA BAGIAN') ||
    clean.includes('KABAG') ||
    clean.includes('KEPALA UNIT') ||
    clean.includes('KEPALA SEKOLAH') ||
    clean.includes('KEPSEK') ||
    clean.includes('KASUBAG') ||
    clean.includes('KASIE') ||
    clean.includes('KOORDINATOR') ||
    clean.includes('MANAJER') ||
    clean.includes('MANAGER') ||
    clean.includes('SUPERVISOR') ||
    clean.includes('WAKA') ||
    clean.includes('KETUA')
  ) {
    return 'ATASAN LANGSUNG';
  }
  return 'PEGAWAI';
};

export const normalizeAccountStatus = (rawStatus?: string): 'Aktif' | 'Nonaktif' => {
  const clean = String(rawStatus || 'Aktif').trim().toLowerCase();
  if (clean === 'nonaktif' || clean === 'non aktif' || clean === 'inactive' || clean === 'tidak aktif') {
    return 'Nonaktif';
  }
  return 'Aktif';
};

// Simple deterministic hash for password verification
export const hashPassword = (raw: string): string => {
  let h1 = 0xdeadbeef ^ raw.length;
  let h2 = 0x41c6ce57 ^ raw.length;
  for (let i = 0, ch; i < raw.length; i++) {
    ch = raw.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'SHA256$' + (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).toUpperCase();
};

// Normalisasi password dari Google Spreadsheet (misal jika angka 0 di depan terpotong oleh Google Sheets: 1011995 -> 01011995)
export const normalizeSpreadsheetPassword = (raw: string): string => {
  const trimmed = String(raw || '').replace(/^'+/, '').trim();
  if (/^\d{7}$/.test(trimmed)) {
    const padded = '0' + trimmed;
    const dd = parseInt(padded.slice(0, 2), 10);
    const mm = parseInt(padded.slice(2, 4), 10);
    const yyyy = parseInt(padded.slice(4, 8), 10);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yyyy >= 1900 && yyyy <= 2100) {
      return padded;
    }
  }
  return trimmed;
};

// Validasi format password ddmmyyyy (tetap menerima password kustom yang diatur Admin di Google Spreadsheet)
export const isValidDdMmYyyyPassword = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (trimmed.length >= 4) return true;
  return false;
};

// Ekstrak otomatis ddmmyyyy jika NIP berformat 18 digit standar (YYYYMMDD...)
export const extractDdMmYyyyFromNip = (nip: string): string => {
  const digits = nip.replace(/\D/g, '');
  if (digits.length >= 8) {
    const yyyy = parseInt(digits.slice(0, 4), 10);
    const mm = parseInt(digits.slice(4, 6), 10);
    const dd = parseInt(digits.slice(6, 8), 10);
    if (yyyy >= 1940 && yyyy <= 2015 && mm >= 1 && mm <= 12 && dd >= 1 && dd <= 31) {
      return `${String(dd).padStart(2, '0')}${String(mm).padStart(2, '0')}${String(yyyy)}`;
    }
  }
  return '';
};

// Normalisasi input Tanggal Lahir / Password
export const normalizeBirthDateToDdMmYyyy = (raw?: string, nip?: string): string => {
  const clean = normalizeSpreadsheetPassword(String(raw || ''));
  if (clean) {
    // Format YYYY-MM-DD atau YYYY/MM/DD
    const ymdMatch = clean.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (ymdMatch) {
      return `${ymdMatch[3].padStart(2, '0')}${ymdMatch[2].padStart(2, '0')}${ymdMatch[1]}`;
    }
    // Format DD-MM-YYYY atau DD/MM/YYYY
    const dmyMatch = clean.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
    if (dmyMatch) {
      return `${dmyMatch[1].padStart(2, '0')}${dmyMatch[2].padStart(2, '0')}${dmyMatch[3]}`;
    }
    return clean;
  }
  if (nip) {
    const fromNip = extractDdMmYyyyFromNip(nip);
    if (fromNip) return fromNip;
  }
  return '';
};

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

const isLegacyDummyName = (name?: string): boolean => {
  const clean = String(name || '').trim().toLowerCase();
  return (
    clean.startsWith('akun role pegawai') ||
    clean.startsWith('akun role atasan') ||
    clean.startsWith('akun role mudir') ||
    clean === 'super administrator sistem'
  );
};

// Hanya 1 akun darurat Admin SDM jika perangkat benar-benar belum pernah tersambung ke server / Google Spreadsheet
const getDefaultFallbackAdminEmployees = (ts: string): Employee[] => [
  {
    idPegawai: BOOTSTRAP_ADMIN_ID,
    nip: BOOTSTRAP_ADMIN_ID,
    namaLengkap: 'Staf SDM & Penjaminan Mutu',
    tanggalLahir: '10112026',
    jenisKelamin: 'Laki-laki',
    bidang: 'SDM & Penjaminan Mutu',
    bagian: 'Kepegawaian',
    jabatan: 'Admin SDM',
    unit: 'Kantor Pusat Al-Andalus',
    email: 'stafsdm.alandalus@gmail.com',
    nomorTelepon: '081234567801',
    idAtasanLangsung: '-',
    idMudirUnit: '-',
    statusKepegawaian: 'Pegawai Tetap',
    statusAktif: 'Aktif',
    tanggalDibuat: ts,
    tanggalDiperbarui: ts,
  },
];

const getDefaultFallbackAdminUsers = (ts: string): UserAccount[] => [
  {
    userId: 'USR-001',
    idPegawai: BOOTSTRAP_ADMIN_ID,
    namaPengguna: 'Staf SDM & Penjaminan Mutu',
    email: 'stafsdm.alandalus@gmail.com',
    passwordPlain: '10112026',
    passwordHash: hashPassword('10112026'),
    role: 'ADMIN SDM',
    unit: 'Kantor Pusat Al-Andalus',
    idAtasan: '-',
    idMudir: '-',
    statusAkun: 'Aktif',
    tanggalDibuat: ts,
    terakhirLogin: ts,
  },
];

export const getNextUniqueUserId = (users: UserAccount[]): string => {
  const usedIds = new Set(users.map((u) => String(u.userId || '').trim().toUpperCase()));
  let maxNum = 0;
  users.forEach((u) => {
    const match = String(u.userId || '').match(/(\d+)/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  let candidateNum = maxNum + 1;
  let candidate = `USR-${String(candidateNum).padStart(3, '0')}`;
  while (usedIds.has(candidate)) {
    candidateNum++;
    candidate = `USR-${String(candidateNum).padStart(3, '0')}`;
  }
  return candidate;
};

export const deduplicateStoreRecords = (store: FullDatabaseStore): FullDatabaseStore => {
  // 1. Deduplikasi MASTER_PEGAWAI & bersihkan akun contoh lama yang sudah dihapus di Spreadsheet
  const seenEmpKeys = new Set<string>();
  const rawUniqueEmployees: Employee[] = [];
  (store.MASTER_PEGAWAI || []).forEach((emp) => {
    const rawId = String(emp.idPegawai || emp.nip || '').trim();
    if (LEGACY_DUMMY_IDS.has(rawId) || isLegacyDummyName(emp.namaLengkap)) {
      return;
    }
    const key = `${rawId.toLowerCase()}|${String(emp.namaLengkap || '').trim().toLowerCase()}`;
    if (!seenEmpKeys.has(key)) {
      seenEmpKeys.add(key);
      rawUniqueEmployees.push(emp);
    }
  });

  const hasRealEmployees = rawUniqueEmployees.some(
    (e) => String(e.idPegawai || e.nip || '').trim() !== BOOTSTRAP_ADMIN_ID
  );
  const uniqueEmployees = hasRealEmployees
    ? rawUniqueEmployees.filter(
        (e) => String(e.idPegawai || e.nip || '').trim() !== BOOTSTRAP_ADMIN_ID
      )
    : rawUniqueEmployees;

  // 2. Deduplikasi USERS & pastikan akun contoh lama ikut terhapus bersih
  const seenPersonKeys = new Set<string>();
  const seenUserIds = new Set<string>();
  const uniqueUsers: UserAccount[] = [];

  (store.USERS || []).forEach((u) => {
    const rawEmpId = String(u.idPegawai || '').trim();
    if (LEGACY_DUMMY_IDS.has(rawEmpId) || isLegacyDummyName(u.namaPengguna)) {
      return;
    }
    if (hasRealEmployees && rawEmpId === BOOTSTRAP_ADMIN_ID) {
      return;
    }

    const personKey =
      rawEmpId.toLowerCase() ||
      String(u.email || '').trim().toLowerCase() ||
      String(u.namaPengguna || '').trim().toLowerCase();

    if (personKey && seenPersonKeys.has(personKey)) {
      return;
    }
    if (personKey) seenPersonKeys.add(personKey);

    let finalUserId = String(u.userId || '').trim();
    if (!finalUserId || seenUserIds.has(finalUserId.toUpperCase())) {
      finalUserId = getNextUniqueUserId(uniqueUsers);
    }
    seenUserIds.add(finalUserId.toUpperCase());

    uniqueUsers.push({
      ...u,
      userId: finalUserId,
      role: normalizeUserRole(u.role),
      statusAkun: normalizeAccountStatus(u.statusAkun),
    });
  });

  store.MASTER_PEGAWAI = uniqueEmployees;
  store.USERS = uniqueUsers;

  // 3. Pastikan semua dokumen yang sudah DISETUJUI / DIARSIPKAN memiliki URL Google Drive yang jelas ke folder "Arsip izin ISO"
  if (Array.isArray(store.PERMOHONAN)) {
    store.PERMOHONAN = store.PERMOHONAN.map((req) => {
      const isApprovedOrArchived =
        req.statusPermohonan === 'DISETUJUI' || req.statusPermohonan === 'DIARSIPKAN';
      if (isApprovedOrArchived) {
        return {
          ...req,
          urlPdf: resolveClearArchiveUrl(req.urlPdf),
        };
      }
      return req;
    });
  }

  if (Array.isArray(store.ARSIP_DOKUMEN)) {
    const seenDocReqIds = new Set<string>();
    const normalizedArchives: DocumentArchive[] = [];
    store.ARSIP_DOKUMEN.forEach((doc) => {
      const key = String(doc.idPermohonan || doc.idDokumen || '').trim();
      if (key && seenDocReqIds.has(key)) return;
      if (key) seenDocReqIds.add(key);
      normalizedArchives.push({
        ...doc,
        urlGoogleDrive: resolveClearArchiveUrl(doc.urlGoogleDrive),
      });
    });

    // Pastikan setiap PERMOHONAN yang berstatus DISETUJUI / DIARSIPKAN tercatat di ARSIP_DOKUMEN (Folder Arsip izin ISO)
    (store.PERMOHONAN || []).forEach((req) => {
      if (
        (req.statusPermohonan === 'DISETUJUI' || req.statusPermohonan === 'DIARSIPKAN') &&
        !seenDocReqIds.has(req.idPermohonan)
      ) {
        seenDocReqIds.add(req.idPermohonan);
        const cleanName = (req.namaPegawai || 'Pegawai')
          .trim()
          .replace(/[^a-zA-Z0-9\s-]/g, '')
          .replace(/\s+/g, '-');
        normalizedArchives.unshift({
          idDokumen: `DOC-${String(normalizedArchives.length + 1).padStart(4, '0')}`,
          idPermohonan: req.idPermohonan,
          nomorPermohonan: req.nomorPermohonan,
          namaPegawai: req.namaPegawai,
          namaFile: `${req.nomorPermohonan}_${cleanName}.pdf`,
          urlGoogleDrive: resolveClearArchiveUrl(req.urlPdf),
          jenisDokumen: 'FORMULIR_PDF',
          tanggalArsip: req.tanggalDiarsipkan && req.tanggalDiarsipkan !== '-' ? req.tanggalDiarsipkan : req.tanggalDisetujui !== '-' ? req.tanggalDisetujui : req.tanggalPengajuan,
        });
      }
    });

    store.ARSIP_DOKUMEN = normalizedArchives;
  }

  return store;
};

const normalizeRelId = (val?: string | null): string => {
  const clean = String(val ?? '').trim();
  return clean && clean !== 'undefined' && clean !== 'null' ? clean : '-';
};

/**
 * Sinkronisasi antara MASTER_PEGAWAI dan USERS:
 * - Setiap perubahan di MASTER_PEGAWAI (terutama ID Atasan, ID Mudir, Unit, Email, Nama, ID Pegawai, Status)
 *   otomatis memperbarui akun yang cocok di USERS (role khusus seperti ADMIN SDM/SUPER ADMIN tetap dipertahankan).
 * - Menghormati perubahan password yang dilakukan di sheet USERS maupun MASTER_PEGAWAI.
 * - Jika dipanggil setelah Pull dari Spreadsheet (fromSpreadsheetPull = true),
 *   menghapus akun atau data yang sudah dihapus di Google Spreadsheet.
 */
export const ensureEmployeeUserSync = (
  store: FullDatabaseStore,
  options?: { fromSpreadsheetPull?: boolean }
): FullDatabaseStore => {
  const ts = nowStr();
  let users = [...(store.USERS || [])];
  const employees = [...(store.MASTER_PEGAWAI || [])];

  // Jika ditarik dari Google Spreadsheet dan ada pegawai yang dihapus di MASTER_PEGAWAI,
  // pastikan akun USERS yang terkait dengan pegawai yang dihapus ikut bersih apabila tidak ada lagi di MASTER_PEGAWAI
  if (options?.fromSpreadsheetPull) {
    const validEmpIds = new Set(employees.map((e) => String(e.idPegawai || '').trim().toLowerCase()));
    const validEmpNips = new Set(employees.map((e) => String(e.nip || '').trim().toLowerCase()));
    const validEmpNames = new Set(employees.map((e) => String(e.namaLengkap || '').trim().toLowerCase()));
    const validEmpEmails = new Set(
      employees.map((e) => String(e.email || '').trim().toLowerCase()).filter(Boolean)
    );
    users = users.filter((u) => {
      const uid = String(u.idPegawai || '').trim().toLowerCase();
      const uname = String(u.namaPengguna || '').trim().toLowerCase();
      const uemail = String(u.email || '').trim().toLowerCase();
      return (
        validEmpIds.has(uid) ||
        validEmpNips.has(uid) ||
        validEmpNames.has(uname) ||
        (uemail && validEmpEmails.has(uemail))
      );
    });
  }

  employees.forEach((emp) => {
    const empIdClean = String(emp.idPegawai || emp.nip || '').trim();
    const empNipClean = String(emp.nip || '').trim();
    const empNameLower = String(emp.namaLengkap || '').trim().toLowerCase();
    const empEmailLower = String(emp.email || '').trim().toLowerCase();

    const existingIdx = users.findIndex((u) => {
      const uEmpId = String(u.idPegawai || '').trim();
      const uNameLower = String(u.namaPengguna || '').trim().toLowerCase();
      const uEmailLower = String(u.email || '').trim().toLowerCase();
      return (
        (empIdClean && uEmpId === empIdClean) ||
        (empNipClean && uEmpId === empNipClean) ||
        (empNameLower && uNameLower === empNameLower) ||
        (empEmailLower && uEmailLower && uEmailLower === empEmailLower)
      );
    });

    const syncedIdAtasan = normalizeRelId(emp.idAtasanLangsung);
    const syncedIdMudir = normalizeRelId(emp.idMudirUnit);
    const syncedUnit = String(emp.unit || '').trim() || '-';
    const syncedStatusAkun = normalizeAccountStatus(emp.statusAktif);

    if (existingIdx >= 0) {
      const existingUser = users[existingIdx];
      const syncedEmail =
        String(emp.email || '').trim() ||
        String(existingUser.email || '').trim() ||
        `${emp.nip || emp.idPegawai}@alandalus.sch.id`;

      const sharedSyncedFields = {
        idPegawai: emp.idPegawai,
        namaPengguna: emp.namaLengkap,
        email: syncedEmail,
        unit: syncedUnit,
        idAtasan: syncedIdAtasan,
        idMudir: syncedIdMudir,
        statusAkun: syncedStatusAkun,
      };

      // Jika dari Spreadsheet Pull, prioritaskan password yang tertulis di sheet USERS (atau Tanggal Lahir di MASTER_PEGAWAI jika diisi)
      if (options?.fromSpreadsheetPull) {
        const userPlain = normalizeSpreadsheetPassword(existingUser.passwordPlain || '');
        const empPlain = normalizeSpreadsheetPassword(emp.tanggalLahir || '');
        const resolvedPlain =
          userPlain || empPlain || extractDdMmYyyyFromNip(emp.nip) || '10112026';

        emp.tanggalLahir = resolvedPlain;
        users[existingIdx] = {
          ...existingUser,
          ...sharedSyncedFields,
          passwordPlain: resolvedPlain,
          passwordHash: hashPassword(resolvedPlain),
        };
      } else {
        // Perubahan dari dalam Aplikasi (misal Edit Pegawai di Master Data Pegawai)
        const birthPass = normalizeBirthDateToDdMmYyyy(emp.tanggalLahir, emp.nip);
        if (birthPass) {
          emp.tanggalLahir = birthPass;
          users[existingIdx] = {
            ...existingUser,
            ...sharedSyncedFields,
            passwordPlain: birthPass,
            passwordHash: hashPassword(birthPass),
          };
        } else {
          users[existingIdx] = {
            ...existingUser,
            ...sharedSyncedFields,
          };
        }
      }
    } else {
      const birthPass = normalizeBirthDateToDdMmYyyy(emp.tanggalLahir, emp.nip) || '01011995';
      emp.tanggalLahir = birthPass;

      const jabLower = (emp.jabatan || '').toLowerCase();
      let autoRole: UserRole = 'PEGAWAI';
      if (jabLower.includes('mudir')) autoRole = 'MUDIR UNIT';
      else if (
        jabLower.includes('kepala') ||
        jabLower.includes('kabag') ||
        jabLower.includes('kabid') ||
        jabLower.includes('koordinator')
      )
        autoRole = 'ATASAN LANGSUNG';
      else if (jabLower.includes('sdm')) autoRole = 'ADMIN SDM';

      users.push({
        userId: getNextUniqueUserId(users),
        idPegawai: emp.idPegawai,
        namaPengguna: emp.namaLengkap,
        email: emp.email || `${emp.nip}@alandalus.sch.id`,
        passwordPlain: birthPass,
        passwordHash: hashPassword(birthPass),
        role: autoRole,
        unit: emp.unit,
        idAtasan: emp.idAtasanLangsung || '-',
        idMudir: emp.idMudirUnit || '-',
        statusAkun: emp.statusAktif,
        tanggalDibuat: ts,
        terakhirLogin: '-',
      });
    }
  });

  store.MASTER_PEGAWAI = employees;
  store.USERS = users;
  return deduplicateStoreRecords(store);
};

const createInitialStore = (): FullDatabaseStore => {
  const ts = nowStr();
  const bootstrapEmployees = getDefaultFallbackAdminEmployees(ts);
  const bootstrapUsers = getDefaultFallbackAdminUsers(ts);
  const envGasUrl =
    (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_GAS_WEB_APP_URL) ||
    DEFAULT_GAS_WEB_APP_URL;

  return {
    status: {
      isInitialized: true,
      spreadsheetName: 'DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS',
      spreadsheetId: 'BELUM_DIKONFIGURASI_PADA_SCRIPT_PROPERTIES',
      docFolderId: 'BELUM_DIKONFIGURASI_PADA_SCRIPT_PROPERTIES',
      signatureFolderId: 'BELUM_DIKONFIGURASI_PADA_SCRIPT_PROPERTIES',
      pdfArchiveFolderId: ARSIP_IZIN_ISO_FOLDER_ID,
      gasWebAppUrl: String(envGasUrl || DEFAULT_GAS_WEB_APP_URL).trim(),
      connectionMode: 'GAS_CLOUD',
      sheetsCreated: [...SHEET_NAMES],
      lastSetupTime: ts,
    },
    MASTER_PEGAWAI: bootstrapEmployees,
    USERS: bootstrapUsers,
    PERMOHONAN: [],
    KETENTUAN_IZIN_CUTI: [...INITIAL_LEAVE_POLICIES],
    PERSETUJUAN: [],
    NOTIFIKASI: [],
    ARSIP_DOKUMEN: [],
    LOG_AKTIVITAS: [
      {
        idLog: 'LOG-0001',
        userId: 'USR-001',
        namaPengguna: 'Staf SDM & Penjaminan Mutu',
        aktivitas: 'INISIALISASI_DATABASE',
        modul: 'DATABASE',
        idReferensi: 'SETUP-INIT',
        keterangan:
          'Inisialisasi 9 sheet database, sinkronisasi Google Spreadsheet 2 arah, dan 16 ketentuan resmi.',
        waktuAktivitas: ts,
      },
    ],
    PENGATURAN: [...INITIAL_SETTINGS],
  };
};

export const isValidBase64Signature = (val?: string | null): boolean => {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  return trimmed.startsWith('data:image/') && trimmed.length >= 350 && trimmed.length <= 65000;
};

/**
 * Menghasilkan ID persetujuan unik yang TIDAK akan pernah diubah Google Sheets
 * menjadi format tanggal (seperti "APR-0020" -> "Apr-2020") dan bebas tabrakan lintas perangkat.
 */
export const generateUniqueApprovalId = (
  idPermohonan: string,
  roleTag: 'PEMOHON' | 'ATASAN' | 'MUDIR'
): string => {
  const shortReq = String(idPermohonan || 'REQ')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(-6);
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TTD_${shortReq}_${roleTag}_${Date.now()}_${rand}`;
};

/**
 * Kunci penggabungan komposit untuk PERSETUJUAN:
 * Menggunakan kombinasi (idPermohonan + roleBucket + keputusan) sehingga ID lama yang
 * sempat berubah jadi "Apr-2020" / "Apr-2028" pada 2 surat berbeda TIDAK PERNAH saling menimpa TTD.
 */
export const getApprovalMergeKey = (apr?: Partial<ApprovalRecord> | null): string => {
  if (!apr) return '';
  const reqId = String(apr.idPermohonan || '').trim();
  const kep = String(apr.keputusan || '').toUpperCase().trim();
  const roleRaw = String(apr.rolePenyetuju || '').toUpperCase().trim();
  const idFallback = String(apr.idPersetujuan || '').trim();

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
};

export const pickBestSignature = (
  primary?: string | null,
  fallback?: string | null
): string => {
  if (isValidBase64Signature(primary)) return primary!.trim();
  if (isValidBase64Signature(fallback)) return fallback!.trim();
  return '';
};

const pickMeaningfulText = (primary?: string | null, fallback?: string | null): string => {
  const p = String(primary || '').trim();
  if (p && p !== '-') return p;
  const f = String(fallback || '').trim();
  if (f && f !== '-') return f;
  return '';
};

/**
 * Menghidrasi tanda tangan digital (TTD Pemohon, Atasan Langsung, Mudir Unit),
 * nama penandatangan, dan waktu TTD pada setiap surat di PERMOHONAN dari sheet PERSETUJUAN.
 * Ini memastikan bahwa meskipun Google Spreadsheet lama hanya menyimpan TTD di sheet PERSETUJUAN,
 * Admin SDM tetap melihat seluruh surat beserta TTD terupdate secara real-time.
 */
export const hydrateRequestsWithApprovals = (
  requests: LeaveRequest[],
  approvals: ApprovalRecord[]
): LeaveRequest[] => {
  if (!Array.isArray(requests) || requests.length === 0) return [];
  if (!Array.isArray(approvals) || approvals.length === 0) return requests;

  const byReqId = new Map<string, ApprovalRecord[]>();
  for (const apr of approvals) {
    if (!apr || !apr.idPermohonan) continue;
    const list = byReqId.get(apr.idPermohonan) || [];
    list.push(apr);
    byReqId.set(apr.idPermohonan, list);
  }

  return requests.map((req) => {
    const related = byReqId.get(req.idPermohonan);
    if (!related || related.length === 0) return req;

    let ttdPemohonUrl = isValidBase64Signature(req.ttdPemohonUrl) ? req.ttdPemohonUrl : '';
    let waktuTtdPemohon = req.waktuTtdPemohon;
    let ttdAtasanUrl = isValidBase64Signature(req.ttdAtasanUrl) ? req.ttdAtasanUrl : '';
    let namaAtasan = req.namaAtasan;
    let waktuTtdAtasan = req.waktuTtdAtasan;
    let ttdMudirUrl = isValidBase64Signature(req.ttdMudirUrl) ? req.ttdMudirUrl : '';
    let namaMudir = req.namaMudir;
    let waktuTtdMudir = req.waktuTtdMudir;

    for (const apr of related) {
      const keputusan = String(apr.keputusan || '').toUpperCase().trim();
      const rolePenyetuju = String(apr.rolePenyetuju || '').toUpperCase().trim();
      const sig = isValidBase64Signature(apr.urlTandaTangan) ? apr.urlTandaTangan.trim() : '';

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
};

let lastPersistedStoreRef: FullDatabaseStore | null = null;
let lastPersistedJsonSnapshot = '';

export const persistToLocalStorageFast = (store: FullDatabaseStore): void => {
  if (typeof localStorage === 'undefined') return;
  if (store === lastPersistedStoreRef) return;
  try {
    const serialized = JSON.stringify(store);
    lastPersistedStoreRef = store;
    if (serialized === lastPersistedJsonSnapshot) return;
    localStorage.setItem(STORAGE_KEY, serialized);
    lastPersistedJsonSnapshot = serialized;
  } catch {
    // Abaikan quota exceeded pada mode private / storage penuh
  }
};

export const loadDatabase = (): FullDatabaseStore => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialStore();
      persistToLocalStorageFast(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as FullDatabaseStore;
    let needsResave = false;
    if (!parsed.KETENTUAN_IZIN_CUTI) {
      parsed.KETENTUAN_IZIN_CUTI = [...INITIAL_LEAVE_POLICIES];
      needsResave = true;
    }
    if (!parsed.MASTER_PEGAWAI) {
      parsed.MASTER_PEGAWAI = [];
      needsResave = true;
    }
    if (!parsed.USERS) {
      parsed.USERS = [];
      needsResave = true;
    }
    if (!parsed.PERMOHONAN) {
      parsed.PERMOHONAN = [];
      needsResave = true;
    }
    if (!parsed.PERSETUJUAN) {
      parsed.PERSETUJUAN = [];
      needsResave = true;
    }
    if (!parsed.NOTIFIKASI) {
      parsed.NOTIFIKASI = [];
      needsResave = true;
    }
    if (!parsed.ARSIP_DOKUMEN) {
      parsed.ARSIP_DOKUMEN = [];
      needsResave = true;
    }
    if (!parsed.LOG_AKTIVITAS) {
      parsed.LOG_AKTIVITAS = [];
      needsResave = true;
    }
    if (!parsed.PENGATURAN) {
      parsed.PENGATURAN = [...INITIAL_SETTINGS];
      needsResave = true;
    }
    if (!parsed.status) {
      parsed.status = createInitialStore().status;
      needsResave = true;
    }
    if (!parsed.status.gasWebAppUrl || !parsed.status.gasWebAppUrl.startsWith('https://script.google.com/')) {
      parsed.status.gasWebAppUrl = DEFAULT_GAS_WEB_APP_URL;
      parsed.status.connectionMode = 'GAS_CLOUD';
      needsResave = true;
    }

    parsed.PERMOHONAN = hydrateRequestsWithApprovals(parsed.PERMOHONAN, parsed.PERSETUJUAN);
    deduplicateStoreRecords(parsed);
    if (needsResave) {
      persistToLocalStorageFast(parsed);
    } else {
      lastPersistedStoreRef = parsed;
      lastPersistedJsonSnapshot = raw;
    }
    return parsed;
  } catch {
    const initial = createInitialStore();
    return initial;
  }
};

const getLeaveStatusRank = (status?: string): number => {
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
};

export const mergeLeaveRequests = (
  localList: LeaveRequest[],
  remoteList: LeaveRequest[]
): LeaveRequest[] => {
  const map = new Map<string, LeaveRequest>();
  for (const r of localList || []) {
    if (r && r.idPermohonan) {
      map.set(r.idPermohonan, r);
    }
  }
  for (const rem of remoteList || []) {
    if (!rem || !rem.idPermohonan) continue;
    const loc = map.get(rem.idPermohonan);
    if (!loc) {
      map.set(rem.idPermohonan, rem);
      continue;
    }
    const locRank = getLeaveStatusRank(loc.statusPermohonan);
    const remRank = getLeaveStatusRank(rem.statusPermohonan);
    const preferRemote = remRank >= locRank;
    const primary = preferRemote ? rem : loc;
    const secondary = preferRemote ? loc : rem;
    const merged: LeaveRequest = { ...secondary, ...primary };

    // Pertahankan tanda tangan digital base64 yang valid (jangan pernah ditimpa string kosong atau "-")
    merged.ttdPemohonUrl = pickBestSignature(primary.ttdPemohonUrl, secondary.ttdPemohonUrl);
    merged.waktuTtdPemohon =
      pickMeaningfulText(primary.waktuTtdPemohon, secondary.waktuTtdPemohon) || undefined;
    merged.ttdAtasanUrl = pickBestSignature(primary.ttdAtasanUrl, secondary.ttdAtasanUrl);
    merged.namaAtasan =
      pickMeaningfulText(primary.namaAtasan, secondary.namaAtasan) || undefined;
    merged.waktuTtdAtasan =
      pickMeaningfulText(primary.waktuTtdAtasan, secondary.waktuTtdAtasan) || undefined;
    merged.ttdMudirUrl = pickBestSignature(primary.ttdMudirUrl, secondary.ttdMudirUrl);
    merged.namaMudir =
      pickMeaningfulText(primary.namaMudir, secondary.namaMudir) || undefined;
    merged.waktuTtdMudir =
      pickMeaningfulText(primary.waktuTtdMudir, secondary.waktuTtdMudir) || undefined;

    merged.nip = pickMeaningfulText(primary.nip, secondary.nip);
    merged.catatanAtasan =
      pickMeaningfulText(primary.catatanAtasan, secondary.catatanAtasan) || '-';
    merged.catatanMudir =
      pickMeaningfulText(primary.catatanMudir, secondary.catatanMudir) || '-';
    merged.catatanSdm =
      pickMeaningfulText(primary.catatanSdm, secondary.catatanSdm) || '-';
    merged.urlPdf = pickMeaningfulText(primary.urlPdf, secondary.urlPdf) || '-';
    merged.tanggalDisetujui =
      pickMeaningfulText(primary.tanggalDisetujui, secondary.tanggalDisetujui) || '-';
    merged.tanggalDiarsipkan =
      pickMeaningfulText(primary.tanggalDiarsipkan, secondary.tanggalDiarsipkan) || '-';
    merged.idPegawaiPengganti =
      pickMeaningfulText(primary.idPegawaiPengganti, secondary.idPegawaiPengganti) || '-';
    merged.namaPegawaiPengganti =
      pickMeaningfulText(primary.namaPegawaiPengganti, secondary.namaPegawaiPengganti) || '-';
    merged.noWaPegawaiPengganti =
      pickMeaningfulText(primary.noWaPegawaiPengganti, secondary.noWaPegawaiPengganti) || '-';
    merged.catatanDelegasiTugas =
      pickMeaningfulText(primary.catatanDelegasiTugas, secondary.catatanDelegasiTugas) || '-';

    map.set(rem.idPermohonan, merged);
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.tanggalPengajuan || b.idPermohonan || '').localeCompare(
      String(a.tanggalPengajuan || a.idPermohonan || '')
    )
  );
};

export const isBootstrapOnlyStore = (store?: FullDatabaseStore | null): boolean => {
  if (!store) return true;
  const emps = Array.isArray(store.MASTER_PEGAWAI) ? store.MASTER_PEGAWAI : [];
  const reqs = Array.isArray(store.PERMOHONAN) ? store.PERMOHONAN : [];
  if (reqs.length > 0) return false;
  if (emps.length === 0) return true;
  return emps.every((e) => {
    const id = String(e?.idPegawai || e?.nip || '').trim();
    return id === BOOTSTRAP_ADMIN_ID || LEGACY_DUMMY_IDS.has(id) || isLegacyDummyName(e?.namaLengkap);
  });
};

export interface ServerGasStatus {
  ok: boolean;
  envConfigured: boolean;
  hasGasUrl: boolean;
  employeeCount: number;
  requestCount: number;
  message: string;
}

export const checkServerGasStatus = async (): Promise<ServerGasStatus> => {
  try {
    const res = await fetch('/api/gas/status', { cache: 'no-store' });
    const json = await res.json();
    return {
      ok: Boolean(json?.ok),
      envConfigured: Boolean(json?.envConfigured),
      hasGasUrl: Boolean(json?.hasGasUrl),
      employeeCount: Number(json?.employeeCount || 0),
      requestCount: Number(json?.requestCount || 0),
      message: String(json?.message || 'Status koneksi server belum diketahui.'),
    };
  } catch {
    return {
      ok: false,
      envConfigured: false,
      hasGasUrl: false,
      employeeCount: 0,
      requestCount: 0,
      message: 'Tidak dapat menghubungi endpoint /api/gas/status.',
    };
  }
};

export const removeLeaveRequestFromStore = (
  store: FullDatabaseStore,
  targetReq: LeaveRequest,
  actor: UserAccount
): FullDatabaseStore => {
  const targetId = String(targetReq.idPermohonan || '').trim();
  const prevDeleted = Array.isArray(store.deletedRequestIds) ? store.deletedRequestIds : [];
  const nextDeleted = Array.from(new Set([...prevDeleted, targetId].filter(Boolean))).slice(-500);
  const ts = nowStr();

  const nextLog: ActivityLog = {
    idLog: `LOG-${String((store.LOG_AKTIVITAS || []).length + 1).padStart(4, '0')}-${Date.now().toString().slice(-3)}`,
    userId: actor.userId,
    namaPengguna: actor.namaPengguna,
    aktivitas: 'HAPUS_PERMOHONAN',
    modul: 'PERMOHONAN',
    idReferensi: targetReq.nomorPermohonan || targetId,
    keterangan: `Admin SDM menghapus permohonan ${targetReq.nomorPermohonan} milik ${targetReq.namaPegawai} (${targetReq.jenisPermohonan} - ${targetReq.kategoriKeperluan}) dari aplikasi, Firestore, dan Google Spreadsheet.`,
    waktuAktivitas: ts,
  };

  return {
    ...store,
    deletedRequestIds: nextDeleted,
    PERMOHONAN: (store.PERMOHONAN || []).filter((r) => r.idPermohonan !== targetId),
    PERSETUJUAN: (store.PERSETUJUAN || []).filter((a) => a.idPermohonan !== targetId),
    ARSIP_DOKUMEN: (store.ARSIP_DOKUMEN || []).filter((d) => d.idPermohonan !== targetId),
    NOTIFIKASI: (store.NOTIFIKASI || []).filter((n) => n.idPermohonan !== targetId),
    LOG_AKTIVITAS: [nextLog, ...(store.LOG_AKTIVITAS || [])],
  };
};

let gasPushTimer: ReturnType<typeof setTimeout> | null = null;
let gasPushInFlight = false;
let pendingGasPushStore: FullDatabaseStore | null = null;

const flushBackgroundGasPush = (): void => {
  if (gasPushInFlight || !pendingGasPushStore) return;
  const targetStore = pendingGasPushStore;
  pendingGasPushStore = null;

  const gasUrl = targetStore.status?.gasWebAppUrl;
  if (!gasUrl || !gasUrl.startsWith('https://script.google.com/')) {
    return;
  }

  gasPushInFlight = true;
  syncPushToGasSpreadsheet(targetStore)
    .catch(() => {
      // Tetap tersimpan aman di lokal & server jika koneksi GAS sedang sibuk
    })
    .finally(() => {
      gasPushInFlight = false;
      if (pendingGasPushStore) {
        flushBackgroundGasPush();
      }
    });
};

/**
 * Antrean sinkronisasi Google Spreadsheet non-blocking (debounced & single-flight):
 * menggabungkan beberapa mutasi berurutan menjadi 1 request latar belakang agar tidak membebani UI maupun GAS.
 */
export const scheduleBackgroundGasPush = (
  store: FullDatabaseStore,
  delayMs = 600
): boolean => {
  if (
    !store.status?.gasWebAppUrl ||
    !store.status.gasWebAppUrl.startsWith('https://script.google.com/')
  ) {
    return false;
  }
  pendingGasPushStore = store;
  if (gasPushTimer) {
    clearTimeout(gasPushTimer);
  }
  gasPushTimer = setTimeout(() => {
    gasPushTimer = null;
    flushBackgroundGasPush();
  }, Math.max(0, delayMs));
  return true;
};

export const saveDatabase = (
  store: FullDatabaseStore,
  options?: {
    skipCloudPush?: boolean;
    skipServerPush?: boolean;
    replaceAll?: boolean;
    replaceEmployees?: boolean;
    deletedRequestIds?: string[];
  }
): void => {
  persistToLocalStorageFast(store);

  const shouldSkipBootstrapPush =
    !options?.replaceAll && !options?.replaceEmployees && isBootstrapOnlyStore(store);

  if (!options?.skipServerPush && !shouldSkipBootstrapPush && typeof window !== 'undefined') {
    fetch('/api/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        store,
        replaceAll: Boolean(options?.replaceAll),
        replaceEmployees: Boolean(options?.replaceEmployees),
        deletedRequestIds: options?.deletedRequestIds || store.deletedRequestIds,
      }),
    }).catch(() => {});
  }

  if (!options?.skipCloudPush) {
    scheduleBackgroundGasPush(store, 650);
  }
};

/**
 * Menyimpan database dan MENUNGGU konfirmasi cepat dari Server (/api/store, ~15-60ms),
 * sementara sinkronisasi riwayat ke Google Spreadsheet dijalankan otomatis di latar belakang
 * sehingga aksi pengguna (ajukan/TTD/setujui/hapus) merespons instan tanpa menunggu 12 detik.
 */
export const saveDatabaseAsync = async (
  store: FullDatabaseStore,
  options?: {
    skipCloudPush?: boolean;
    skipServerPush?: boolean;
    replaceAll?: boolean;
    replaceEmployees?: boolean;
    deletedRequestIds?: string[];
    awaitGas?: boolean;
  }
): Promise<{
  ok: boolean;
  serverOk: boolean;
  gasOk: boolean;
  gasQueued?: boolean;
  error?: string;
}> => {
  persistToLocalStorageFast(store);

  const shouldSkipBootstrapPush =
    !options?.replaceAll && !options?.replaceEmployees && isBootstrapOnlyStore(store);

  let serverOk = true;
  let serverError: string | undefined;

  const serverPromise =
    !options?.skipServerPush && !shouldSkipBootstrapPush && typeof window !== 'undefined'
      ? (async () => {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 5000);
          try {
            const res = await fetch('/api/store', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              signal: controller.signal,
              body: JSON.stringify({
                store,
                replaceAll: Boolean(options?.replaceAll),
                replaceEmployees: Boolean(options?.replaceEmployees),
                deletedRequestIds: options?.deletedRequestIds || store.deletedRequestIds,
              }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.ok === false) {
              serverOk = false;
              serverError = json?.error || `Server menolak penyimpanan (HTTP ${res.status})`;
              return false;
            }
            return true;
          } catch {
            serverOk = false;
            return false;
          } finally {
            clearTimeout(timer);
          }
        })()
      : Promise.resolve(true);

  const hasGasUrl = Boolean(
    store.status?.gasWebAppUrl && store.status.gasWebAppUrl.startsWith('https://script.google.com/')
  );

  if (options?.awaitGas && !options?.skipCloudPush && hasGasUrl) {
    const gasPromise = Promise.race([
      syncPushToGasSpreadsheet(store).then((r) => r.ok),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 12000)),
    ]);
    const [srvRes, gasRes] = await Promise.all([serverPromise, gasPromise]);
    if (serverError) {
      return { ok: false, serverOk: false, gasOk: gasRes, error: serverError };
    }
    return { ok: srvRes || gasRes, serverOk: srvRes, gasOk: gasRes };
  }

  const srvRes = await serverPromise;

  // Jika server menolak tegas karena pelanggaran validasi (misal TTD Pemohon kosong)
  if (serverError) {
    return { ok: false, serverOk: false, gasOk: false, error: serverError };
  }

  let gasQueued = false;
  if (!options?.skipCloudPush && hasGasUrl) {
    gasQueued = scheduleBackgroundGasPush(store, 250);
  }

  return {
    ok: srvRes || gasQueued,
    serverOk: srvRes,
    gasOk: false,
    gasQueued,
  };
};

/**
 * Menarik & menggabungkan data terbaru dari Server (/api/store yang otomatis menarik dari Google Spreadsheet via GAS_WEB_APP_URL)
 * sehingga ketika pegawai membuka aplikasi dari HP baru, seluruh daftar pegawai asli & surat langsung tampil tanpa akun contoh.
 */
export const syncFromServerStore = async (
  forceRefresh = false
): Promise<FullDatabaseStore | null> => {
  try {
    const url = forceRefresh ? '/api/store?refresh=1' : '/api/store';
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    const remote = json?.store as FullDatabaseStore | null;
    const source = String(json?.source || '');
    const local = loadDatabase();

    if (!remote || typeof remote !== 'object') {
      if (!isBootstrapOnlyStore(local)) {
        fetch('/api/store', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ store: local, replaceEmployees: true }),
        }).catch(() => {});
      }
      return local;
    }

    const remoteIsReal =
      source === 'gas_server_bridge' ||
      (!isBootstrapOnlyStore(remote) &&
        Array.isArray(remote.MASTER_PEGAWAI) &&
        remote.MASTER_PEGAWAI.length > 0);

    const deletedSet = new Set<string>([
      ...(Array.isArray(local.deletedRequestIds) ? local.deletedRequestIds : []),
      ...(Array.isArray(remote.deletedRequestIds) ? remote.deletedRequestIds : []),
    ]);

    const seenPersetujuan = new Map<string, ApprovalRecord>();
    for (const a of [...(remote.PERSETUJUAN || []), ...(local.PERSETUJUAN || [])]) {
      const mergeKey = getApprovalMergeKey(a);
      if (!a || !mergeKey || deletedSet.has(String(a.idPermohonan || '').trim())) continue;
      const existing = seenPersetujuan.get(mergeKey);
      if (!existing) {
        seenPersetujuan.set(mergeKey, a);
      } else {
        seenPersetujuan.set(mergeKey, {
          ...existing,
          ...a,
          urlTandaTangan:
            pickBestSignature(a.urlTandaTangan, existing.urlTandaTangan) ||
            a.urlTandaTangan ||
            existing.urlTandaTangan,
        });
      }
    }
    const mergedPersetujuan = Array.from(seenPersetujuan.values());

    const mergedPermohonan = hydrateRequestsWithApprovals(
      mergeLeaveRequests(local.PERMOHONAN || [], remote.PERMOHONAN || []).filter(
        (r) => !deletedSet.has(String(r.idPermohonan || '').trim())
      ),
      mergedPersetujuan
    );

    const seenArsip = new Map<string, DocumentArchive>();
    for (const d of [...(remote.ARSIP_DOKUMEN || []), ...(local.ARSIP_DOKUMEN || [])]) {
      const k = d?.idPermohonan || d?.idDokumen;
      if (k && !deletedSet.has(String(d?.idPermohonan || '').trim()) && !seenArsip.has(k)) {
        seenArsip.set(k, d);
      }
    }

    const seenNotif = new Map<string, AppNotification>();
    for (const n of [...(remote.NOTIFIKASI || []), ...(local.NOTIFIKASI || [])]) {
      if (
        n &&
        n.idNotifikasi &&
        !deletedSet.has(String(n.idPermohonan || '').trim()) &&
        !seenNotif.has(n.idNotifikasi)
      ) {
        seenNotif.set(n.idNotifikasi, n);
      }
    }

    const nextEmployees =
      remoteIsReal && Array.isArray(remote.MASTER_PEGAWAI) && remote.MASTER_PEGAWAI.length > 0
        ? remote.MASTER_PEGAWAI
        : Array.isArray(remote.MASTER_PEGAWAI) &&
            remote.MASTER_PEGAWAI.length > (local.MASTER_PEGAWAI?.length || 0)
          ? remote.MASTER_PEGAWAI
          : local.MASTER_PEGAWAI;

    const nextUsers =
      remoteIsReal && Array.isArray(remote.USERS) && remote.USERS.length > 0
        ? remote.USERS
        : Array.isArray(remote.USERS) && remote.USERS.length > (local.USERS?.length || 0)
          ? remote.USERS
          : local.USERS;

    const resolvedGasUrl =
      remote.status?.gasWebAppUrl || local.status?.gasWebAppUrl || DEFAULT_GAS_WEB_APP_URL;

    const nextStore: FullDatabaseStore = {
      ...local,
      deletedRequestIds: Array.from(deletedSet).slice(-500),
      status: {
        ...local.status,
        ...(remote.status || {}),
        gasWebAppUrl: resolvedGasUrl,
        connectionMode:
          local.status.connectionMode === 'FIRESTORE_HYBRID'
            ? 'FIRESTORE_HYBRID'
            : resolvedGasUrl.startsWith('https://script.google.com/')
              ? 'GAS_CLOUD'
              : local.status.connectionMode,
      },
      MASTER_PEGAWAI: nextEmployees,
      USERS: nextUsers,
      PERMOHONAN: mergedPermohonan,
      PERSETUJUAN: mergedPersetujuan,
      ARSIP_DOKUMEN: Array.from(seenArsip.values()),
      NOTIFIKASI: Array.from(seenNotif.values()),
      KETENTUAN_IZIN_CUTI:
        Array.isArray(remote.KETENTUAN_IZIN_CUTI) && remote.KETENTUAN_IZIN_CUTI.length > 0
          ? remote.KETENTUAN_IZIN_CUTI
          : local.KETENTUAN_IZIN_CUTI,
      PENGATURAN:
        Array.isArray(remote.PENGATURAN) && remote.PENGATURAN.length > 0
          ? remote.PENGATURAN
          : local.PENGATURAN,
      LOG_AKTIVITAS:
        Array.isArray(remote.LOG_AKTIVITAS) && remote.LOG_AKTIVITAS.length > 0
          ? remote.LOG_AKTIVITAS
          : local.LOG_AKTIVITAS,
    };

    deduplicateStoreRecords(nextStore);
    saveDatabase(nextStore, { skipCloudPush: true, skipServerPush: true });
    return nextStore;
  } catch {
    return null;
  }
};

/**
 * Mengirim (Push) seluruh 9 sheet dari Aplikasi ke Google Spreadsheet melalui GAS Web App
 * Menyimpan password dalam bentuk teks terbaca (passwordPlain / tanggalLahir) di kolom Password (ddmmyyyy)
 * agar Admin dapat melihat dan mengganti password langsung dari Google Spreadsheet.
 */
export const syncPushToGasSpreadsheet = async (
  store: FullDatabaseStore,
  overrideGasUrl?: string
): Promise<{ ok: boolean; message: string }> => {
  const url = (overrideGasUrl ?? store.status.gasWebAppUrl ?? '').trim();
  if (!url || !url.startsWith('https://script.google.com/')) {
    return {
      ok: false,
      message: 'URL Web App Google Apps Script belum diisi atau tidak valid.',
    };
  }

  try {
    const usersWithReadablePass = store.USERS.map((u) => {
      const linkedEmp = store.MASTER_PEGAWAI.find(
        (e) =>
          e.idPegawai === u.idPegawai ||
          e.nip === u.idPegawai ||
          (e.email && u.email && e.email.toLowerCase() === u.email.toLowerCase())
      );
      const plain = normalizeSpreadsheetPassword(
        u.passwordPlain || linkedEmp?.tanggalLahir || ''
      );
      return {
        ...u,
        password: plain ? `'${plain}` : u.passwordHash || '',
        passwordPlain: plain,
        passwordHash: plain ? `'${plain}` : u.passwordHash || '',
      };
    });

    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'syncPush',
        payload: {
          MASTER_PEGAWAI: store.MASTER_PEGAWAI,
          USERS: usersWithReadablePass,
          PERMOHONAN: store.PERMOHONAN,
          KETENTUAN_IZIN_CUTI: store.KETENTUAN_IZIN_CUTI,
          PERSETUJUAN: store.PERSETUJUAN,
          NOTIFIKASI: store.NOTIFIKASI,
          ARSIP_DOKUMEN: store.ARSIP_DOKUMEN,
          LOG_AKTIVITAS: store.LOG_AKTIVITAS,
          PENGATURAN: store.PENGATURAN,
        },
      }),
    });

    const json = await response.json().catch(() => null);
    if (json && json.success === false) {
      return { ok: false, message: `GAS Error: ${json.error || 'Gagal menulis ke Spreadsheet'}` };
    }
    return {
      ok: true,
      message: 'Seluruh 9 Sheet berhasil disinkronkan (dikirim) ke Google Spreadsheet via GAS.',
    };
  } catch (err: any) {
    return {
      ok: false,
      message: `Gagal menghubungi URL Google Apps Script: ${err?.message || 'Periksa izin Deploy Web App (Anyone)'}`,
    };
  }
};

/**
 * Menarik (Pull) seluruh 9 sheet langsung dari Google Spreadsheet melalui GAS Web App.
 * - Jika ada baris yang dihapus di Google Spreadsheet (baik di MASTER_PEGAWAI, USERS, maupun PERMOHONAN),
 *   maka di aplikasi juga otomatis terhapus (100% mengikuti isi Spreadsheet).
 * - Jika password diubah di Google Spreadsheet (di sheet USERS maupun MASTER_PEGAWAI),
 *   maka password baru langsung berlaku di aplikasi.
 */
export const syncPullFromGasSpreadsheet = async (
  gasWebAppUrl: string
): Promise<{ ok: boolean; store: FullDatabaseStore; message: string }> => {
  const current = loadDatabase();
  const cleanUrl = gasWebAppUrl.trim();
  if (!cleanUrl || !cleanUrl.startsWith('https://script.google.com/')) {
    return {
      ok: false,
      store: current,
      message:
        'Masukkan URL Web App Google Apps Script yang valid (https://script.google.com/macros/s/.../exec).',
    };
  }

  try {
    const sep = cleanUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${cleanUrl}${sep}action=syncPull&_t=${Date.now()}`, {
      method: 'GET',
      cache: 'no-store',
    });
    const json = await res.json();
    if (!json || json.success === false) {
      return {
        ok: false,
        store: current,
        message: json?.error || 'Gagal mengambil data dari Google Spreadsheet.',
      };
    }

    const data = json.data || {};
    const ts = nowStr();

    // Deteksi jika ada baris yang sengaja dihapus di sheet USERS oleh Admin di Google Spreadsheet
    const pulledRawUsers: any[] = Array.isArray(data.USERS) ? data.USERS : current.USERS;
    const pulledUserIds = new Set(
      pulledRawUsers.map((u) => String(u.idPegawai || '').trim().toLowerCase()).filter(Boolean)
    );
    const pulledUserEmails = new Set(
      pulledRawUsers.map((u) => String(u.email || '').trim().toLowerCase()).filter(Boolean)
    );
    const pulledUserNames = new Set(
      pulledRawUsers.map((u) => String(u.namaPengguna || '').trim().toLowerCase()).filter(Boolean)
    );

    // Daftar pegawai yang sebelumnya sudah punya akun di USERS lokal, tetapi sekarang dihapus dari sheet USERS di Spreadsheet
    const deletedFromUsersSheet = new Set<string>();
    if (Array.isArray(data.USERS) && current.USERS.length > 0) {
      current.USERS.forEach((oldU) => {
        const oid = String(oldU.idPegawai || '').trim().toLowerCase();
        const oemail = String(oldU.email || '').trim().toLowerCase();
        const oname = String(oldU.namaPengguna || '').trim().toLowerCase();
        const stillInUsers =
          (oid && pulledUserIds.has(oid)) ||
          (oemail && pulledUserEmails.has(oemail)) ||
          (oname && pulledUserNames.has(oname));
        if (!stillInUsers) {
          if (oid) deletedFromUsersSheet.add(oid);
          if (oemail) deletedFromUsersSheet.add(oemail);
          if (oname) deletedFromUsersSheet.add(oname);
        }
      });
    }

    let hadLegacyHashInSpreadsheet = false;

    // Petakan USERS dari Spreadsheet dan dukung perubahan password langsung dari kolom Password di Spreadsheet
    const pulledUsers: UserAccount[] = pulledRawUsers.map((u: any) => {
      const rawCell = String(u.password ?? u.passwordPlain ?? u.passwordHash ?? '').trim();
      const isHash = rawCell.startsWith('SHA256$');
      if (isHash) hadLegacyHashInSpreadsheet = true;
      const normalizedPlain = isHash ? '' : normalizeSpreadsheetPassword(rawCell);

      const prevUser = current.USERS.find(
        (cu) =>
          cu.userId === u.userId ||
          cu.idPegawai === u.idPegawai ||
          (cu.email && u.email && cu.email.toLowerCase() === String(u.email).toLowerCase())
      );
      const prevEmp = current.MASTER_PEGAWAI.find(
        (ce) =>
          ce.idPegawai === u.idPegawai ||
          ce.nip === u.idPegawai ||
          (ce.email && u.email && ce.email.toLowerCase() === String(u.email).toLowerCase())
      );

      const finalPlain =
        normalizedPlain ||
        prevUser?.passwordPlain ||
        prevEmp?.tanggalLahir ||
        extractDdMmYyyyFromNip(String(u.idPegawai || '')) ||
        '10112026';

      const finalHash = hashPassword(finalPlain);

      return {
        ...u,
        role: normalizeUserRole(u.role),
        statusAkun: normalizeAccountStatus(u.statusAkun),
        passwordPlain: finalPlain,
        passwordHash: finalHash,
      } as UserAccount;
    });

    // Petakan MASTER_PEGAWAI persis seperti yang ada di Spreadsheet (dan hapus juga jika barisnya dihapus di USERS)
    const rawEmployeesList: any[] = Array.isArray(data.MASTER_PEGAWAI)
      ? data.MASTER_PEGAWAI
      : current.MASTER_PEGAWAI;

    const pulledEmployees: Employee[] = rawEmployeesList
      .filter((emp: any) => {
        const eid = String(emp.idPegawai || '').trim().toLowerCase();
        const enip = String(emp.nip || '').trim().toLowerCase();
        const eemail = String(emp.email || '').trim().toLowerCase();
        const ename = String(emp.namaLengkap || '').trim().toLowerCase();
        if (
          (eid && deletedFromUsersSheet.has(eid)) ||
          (enip && deletedFromUsersSheet.has(enip)) ||
          (eemail && deletedFromUsersSheet.has(eemail)) ||
          (ename && deletedFromUsersSheet.has(ename))
        ) {
          return false;
        }
        return true;
      })
      .map((emp: any) => {
        const matchingU = pulledUsers.find(
          (u) =>
            u.idPegawai === emp.idPegawai ||
            u.idPegawai === emp.nip ||
            u.namaPengguna?.trim().toLowerCase() === emp.namaLengkap?.trim().toLowerCase() ||
            (emp.email &&
              u.email &&
              u.email.trim().toLowerCase() === String(emp.email).trim().toLowerCase())
        );
        const rawEmpPass =
          emp.tanggalLahir ||
          emp['Tanggal Lahir (ddmmyyyy)'] ||
          emp['Tanggal Lahir'] ||
          emp['Password'] ||
          '';
        // Prioritaskan password dari sheet USERS (matchingU.passwordPlain) atau kolom Tanggal Lahir di MASTER_PEGAWAI
        const empBirth = normalizeSpreadsheetPassword(
          matchingU?.passwordPlain || rawEmpPass || ''
        );
        return {
          ...emp,
          tanggalLahir: empBirth || extractDdMmYyyyFromNip(emp.nip || '') || '01011995',
        } as Employee;
      });

    const seenPersetujuanFromSheet = new Map<string, ApprovalRecord>();
    for (const a of [
      ...(Array.isArray(data.PERSETUJUAN) ? data.PERSETUJUAN : []),
      ...(current.PERSETUJUAN || []),
    ]) {
      const mergeKey = getApprovalMergeKey(a);
      if (!a || !mergeKey) continue;
      const prev = seenPersetujuanFromSheet.get(mergeKey);
      if (!prev) {
        seenPersetujuanFromSheet.set(mergeKey, a);
      } else {
        seenPersetujuanFromSheet.set(mergeKey, {
          ...prev,
          ...a,
          urlTandaTangan:
            pickBestSignature(a.urlTandaTangan, prev.urlTandaTangan) ||
            a.urlTandaTangan ||
            prev.urlTandaTangan,
        });
      }
    }
    const mergedPersetujuanFromSheet = Array.from(seenPersetujuanFromSheet.values());

    const mergedPermohonanFromSheet = hydrateRequestsWithApprovals(
      Array.isArray(data.PERMOHONAN) && data.PERMOHONAN.length > 0
        ? mergeLeaveRequests(current.PERMOHONAN || [], data.PERMOHONAN)
        : current.PERMOHONAN || [],
      mergedPersetujuanFromSheet
    );

    const seenArsipFromSheet = new Map<string, DocumentArchive>();
    for (const d of [
      ...(Array.isArray(data.ARSIP_DOKUMEN) ? data.ARSIP_DOKUMEN : []),
      ...(current.ARSIP_DOKUMEN || []),
    ]) {
      const k = d?.idPermohonan || d?.idDokumen;
      if (k && !seenArsipFromSheet.has(k)) {
        seenArsipFromSheet.set(k, d);
      }
    }

    const seenNotifFromSheet = new Map<string, AppNotification>();
    for (const n of [
      ...(Array.isArray(data.NOTIFIKASI) ? data.NOTIFIKASI : []),
      ...(current.NOTIFIKASI || []),
    ]) {
      if (n && n.idNotifikasi && !seenNotifFromSheet.has(n.idNotifikasi)) {
        seenNotifFromSheet.set(n.idNotifikasi, n);
      }
    }

    const nextStore: FullDatabaseStore = {
      ...current,
      status: {
        ...current.status,
        isInitialized: true,
        gasWebAppUrl: cleanUrl,
        connectionMode: 'GAS_CLOUD',
        spreadsheetId: data.spreadsheetId || current.status.spreadsheetId,
        spreadsheetName: data.spreadsheetName || current.status.spreadsheetName,
        lastSetupTime: ts,
      },
      MASTER_PEGAWAI: pulledEmployees,
      USERS: pulledUsers,
      PERMOHONAN: mergedPermohonanFromSheet,
      KETENTUAN_IZIN_CUTI: Array.isArray(data.KETENTUAN_IZIN_CUTI)
        ? data.KETENTUAN_IZIN_CUTI
        : current.KETENTUAN_IZIN_CUTI,
      PERSETUJUAN: mergedPersetujuanFromSheet,
      NOTIFIKASI: Array.from(seenNotifFromSheet.values()),
      ARSIP_DOKUMEN: Array.from(seenArsipFromSheet.values()),
      LOG_AKTIVITAS:
        Array.isArray(data.LOG_AKTIVITAS) && data.LOG_AKTIVITAS.length > 0
          ? data.LOG_AKTIVITAS
          : current.LOG_AKTIVITAS,
      PENGATURAN:
        Array.isArray(data.PENGATURAN) && data.PENGATURAN.length > 0
          ? data.PENGATURAN
          : current.PENGATURAN,
    };

    const usersSnapshotBeforeSync = JSON.stringify(
      pulledUsers.map((u) => [
        u.idPegawai,
        u.namaPengguna,
        u.email,
        u.unit,
        normalizeRelId(u.idAtasan),
        normalizeRelId(u.idMudir),
        normalizeAccountStatus(u.statusAkun),
      ])
    );

    ensureEmployeeUserSync(nextStore, { fromSpreadsheetPull: true });

    const usersSnapshotAfterSync = JSON.stringify(
      nextStore.USERS.map((u) => [
        u.idPegawai,
        u.namaPengguna,
        u.email,
        u.unit,
        normalizeRelId(u.idAtasan),
        normalizeRelId(u.idMudir),
        normalizeAccountStatus(u.statusAkun),
      ])
    );
    const usersUpdatedFromEmployees = usersSnapshotBeforeSync !== usersSnapshotAfterSync;

    // Simpan ke localStorage & Server Store (authoritative employee sync).
    // Jika sheet USERS ikut berubah otomatis (mis. idAtasan/idMudir/unit mengikuti MASTER_PEGAWAI), kirim balik ke Spreadsheet.
    saveDatabase(nextStore, {
      skipCloudPush:
        !hadLegacyHashInSpreadsheet &&
        deletedFromUsersSheet.size === 0 &&
        !usersUpdatedFromEmployees,
      replaceEmployees: true,
    });

    return {
      ok: true,
      store: nextStore,
      message: usersUpdatedFromEmployees
        ? `Berhasil menarik data terbaru (${nextStore.MASTER_PEGAWAI.length} Pegawai, ${nextStore.USERS.length} Akun User, ${nextStore.PERMOHONAN.length} Permohonan). Kolom USERS (ID Atasan, ID Mudir, Unit, Email, Status) otomatis diselaraskan dengan MASTER_PEGAWAI dan dikirim balik ke Spreadsheet.`
        : `Berhasil menarik & menyinkronkan data terbaru dari Google Spreadsheet (${nextStore.MASTER_PEGAWAI.length} Pegawai, ${nextStore.USERS.length} Akun User, ${nextStore.PERMOHONAN.length} Permohonan). Data yang dihapus atau password yang diubah di Spreadsheet telah diterapkan.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      store: current,
      message: `Gagal menarik data dari Google Apps Script: ${err?.message || 'Pastikan Web App di-deploy dengan akses Anyone (Siapa saja).'}`,
    };
  }
};

export interface DataPegawaiSyncSummary {
  sourceSheetName: string;
  totalRows: number;
  addedEmployees: number;
  updatedEmployees: number;
  skippedRows: number;
  addedUsers: number;
  updatedUsers: number;
  updatedAt: string;
}

/**
 * Memicu fungsi Apps Script syncMasterPegawaiFromDataPegawai() untuk merapikan otomatis
 * sheet MASTER_PEGAWAI dari sumber DATA PEGAWAI (yang terus diupdate real-time),
 * sekaligus menyelaraskan tab USERS (ID Atasan, ID Mudir, Unit, Email, Status) tanpa menghapus Role/Password lama.
 */
export const syncMasterPegawaiFromSourceSheet = async (
  gasWebAppUrl: string,
  options?: { sourceSpreadsheetId?: string; sourceSheetName?: string }
): Promise<{
  ok: boolean;
  store: FullDatabaseStore;
  summary?: DataPegawaiSyncSummary;
  message: string;
}> => {
  const current = loadDatabase();
  const cleanUrl = (gasWebAppUrl || current.status?.gasWebAppUrl || '').trim();
  if (!cleanUrl || !cleanUrl.startsWith('https://script.google.com/')) {
    return {
      ok: false,
      store: current,
      message: 'URL Web App Google Apps Script belum terhubung. Periksa menu Database & Apps Script.',
    };
  }

  try {
    const params = new URLSearchParams();
    params.set('action', 'syncFromDataPegawai');
    if (options?.sourceSheetName?.trim()) {
      params.set('sheet', options.sourceSheetName.trim());
    }
    if (options?.sourceSpreadsheetId?.trim()) {
      params.set('sourceId', options.sourceSpreadsheetId.trim());
    }
    params.set('_t', String(Date.now()));

    const sep = cleanUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${cleanUrl}${sep}${params.toString()}`, {
      method: 'GET',
      cache: 'no-store',
    });

    const json = await res.json().catch(() => null);
    if (!json || json.success === false) {
      return {
        ok: false,
        store: current,
        message:
          json?.error ||
          'Fitur belum aktif di Apps Script Anda. Salin & deploy ulang kode AllInOne_Koneksi_Penuh.gs terbaru dari menu Database & Sheets.',
      };
    }

    if (!json.data || !Array.isArray(json.data.MASTER_PEGAWAI)) {
      return {
        ok: false,
        store: current,
        message:
          'Respon Apps Script lama terdeteksi (belum menyertakan fungsi syncFromDataPegawai). Silakan salin ulang kode AllInOne_Koneksi_Penuh.gs terbaru lalu Deploy ulang Web App.',
      };
    }

    const summary = json.summary as DataPegawaiSyncSummary | undefined;
    const data = json.data;
    const ts = nowStr();

    const pulledUsers: UserAccount[] = (Array.isArray(data.USERS) ? data.USERS : []).map((u: any) => {
      const rawCell = String(u.password ?? u.passwordPlain ?? u.passwordHash ?? '').trim();
      const isHash = rawCell.startsWith('SHA256$');
      const normalizedPlain = isHash ? '' : normalizeSpreadsheetPassword(rawCell);
      const prevUser = current.USERS.find(
        (cu) =>
          cu.userId === u.userId ||
          cu.idPegawai === u.idPegawai ||
          (cu.email && u.email && cu.email.toLowerCase() === String(u.email).toLowerCase())
      );
      const finalPlain =
        normalizedPlain ||
        prevUser?.passwordPlain ||
        extractDdMmYyyyFromNip(String(u.idPegawai || '')) ||
        '10112026';

      return {
        ...u,
        role: normalizeUserRole(u.role),
        statusAkun: normalizeAccountStatus(u.statusAkun),
        idAtasan: normalizeRelId(u.idAtasan),
        idMudir: normalizeRelId(u.idMudir),
        passwordPlain: finalPlain,
        passwordHash: hashPassword(finalPlain),
      } as UserAccount;
    });

    const pulledEmployees: Employee[] = data.MASTER_PEGAWAI.map((emp: any) => ({
      ...emp,
      idAtasanLangsung: normalizeRelId(emp.idAtasanLangsung),
      idMudirUnit: normalizeRelId(emp.idMudirUnit),
      statusAktif: normalizeAccountStatus(emp.statusAktif),
      tanggalLahir:
        normalizeSpreadsheetPassword(emp.tanggalLahir || '') ||
        extractDdMmYyyyFromNip(emp.nip || '') ||
        '01011995',
    }));

    const nextStore: FullDatabaseStore = {
      ...current,
      status: {
        ...current.status,
        isInitialized: true,
        gasWebAppUrl: cleanUrl,
        connectionMode: 'GAS_CLOUD',
        spreadsheetId: data.spreadsheetId || current.status.spreadsheetId,
        spreadsheetName: data.spreadsheetName || current.status.spreadsheetName,
        lastSetupTime: ts,
      },
      MASTER_PEGAWAI: pulledEmployees,
      USERS: pulledUsers,
    };

    ensureEmployeeUserSync(nextStore, { fromSpreadsheetPull: true });
    saveDatabase(nextStore, {
      skipCloudPush: true,
      replaceEmployees: true,
    });

    return {
      ok: true,
      store: nextStore,
      summary,
      message: summary
        ? `MASTER_PEGAWAI berhasil dirapikan dari "${summary.sourceSheetName}" (${summary.totalRows} pegawai: +${summary.addedEmployees} baru, ${summary.updatedEmployees} diperbarui) dan ${summary.addedUsers + summary.updatedUsers} akun USERS otomatis ikut diselaraskan.`
        : `MASTER_PEGAWAI (${nextStore.MASTER_PEGAWAI.length} pegawai) dan USERS (${nextStore.USERS.length} akun) berhasil dirapikan dari sumber DATA PEGAWAI.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      store: current,
      message: `Gagal menjalankan perapihan otomatis dari DATA PEGAWAI: ${err?.message || 'Periksa koneksi internet & Deploy Web App (Anyone).'}`,
    };
  }
};

// Server-side Role Permission Validator (Section R & S)
export const validatePermission = (
  actor: UserAccount | null,
  allowedRoles: UserRole[]
): { valid: boolean; message?: string } => {
  if (!actor) {
    return {
      valid: false,
      message: 'Akses ditolak: Sesi pengguna tidak ditemukan. Silakan login kembali.',
    };
  }
  if (normalizeAccountStatus(actor.statusAkun) !== 'Aktif') {
    return { valid: false, message: 'Akses ditolak: Akun pengguna berstatus Nonaktif.' };
  }
  const normalizedRole = normalizeUserRole(actor.role);
  if (normalizedRole === 'SUPER ADMIN') {
    return { valid: true };
  }
  if (!allowedRoles.includes(normalizedRole)) {
    return {
      valid: false,
      message: `Akses ditolak: Role Anda (${actor.role}) tidak memiliki wewenang untuk tindakan ini.`,
    };
  }
  return { valid: true };
};

// Record Activity Log
export const recordActivity = (
  store: FullDatabaseStore,
  actor: UserAccount,
  aktivitas: string,
  modul: string,
  idReferensi: string,
  keterangan: string
): void => {
  const nextNum = store.LOG_AKTIVITAS.length + 1;
  const log: ActivityLog = {
    idLog: `LOG-${String(nextNum).padStart(4, '0')}`,
    userId: actor.userId,
    namaPengguna: actor.namaPengguna,
    aktivitas,
    modul,
    idReferensi,
    keterangan,
    waktuAktivitas: nowStr(),
  };
  store.LOG_AKTIVITAS.unshift(log);
};

// Create In-App Notification
export const createNotification = (
  store: FullDatabaseStore,
  targetUserId: string,
  targetEmail: string,
  judul: string,
  pesan: string,
  idPermohonan: string
): void => {
  const nextNum = store.NOTIFIKASI.length + 1;
  const notif: AppNotification = {
    idNotifikasi: `NTF-${String(nextNum).padStart(4, '0')}`,
    userId: targetUserId,
    emailPenerima: targetEmail,
    judul,
    pesan,
    idPermohonan,
    statusDibaca: 'BELUM DIBACA',
    waktuDibuat: nowStr(),
  };
  store.NOTIFIKASI.unshift(notif);
};

// Generate Unique Request Number: AIS-IZC-YYYY-0001
export const generateRequestNumber = (store: FullDatabaseStore): string => {
  const wibDate = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const year = Number(wibDate.slice(0, 4)) || new Date().getFullYear();
  const existingNumbers = store.PERMOHONAN.map((p) => p.nomorPermohonan).filter((n) =>
    n.startsWith(`AIS-IZC-${year}-`)
  );
  let maxSeq = 0;
  existingNumbers.forEach((num) => {
    const parts = num.split('-');
    const seq = parseInt(parts[3], 10);
    if (!isNaN(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  });
  return `AIS-IZC-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
};

// Setup Database (Idempotent as required by Section D)
export const setupDatabaseEngine = (
  actor: UserAccount,
  customGasUrl?: string,
  customIds?: {
    spreadsheetId?: string;
    docFolderId?: string;
    signatureFolderId?: string;
    pdfArchiveFolderId?: string;
  }
): { store: FullDatabaseStore; message: string; alreadyExisted: boolean } => {
  const store = loadDatabase();
  const check = validatePermission(actor, ['ADMIN SDM', 'SUPER ADMIN']);
  if (!check.valid) {
    throw new Error(check.message);
  }

  const alreadyExisted = store.status.isInitialized;
  const ts = nowStr();

  store.status.isInitialized = true;
  store.status.spreadsheetName = 'DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS';
  store.status.sheetsCreated = [...SHEET_NAMES];
  store.status.lastSetupTime = ts;

  if (customGasUrl !== undefined) {
    store.status.gasWebAppUrl = customGasUrl.trim();
    store.status.connectionMode = customGasUrl.trim() ? 'GAS_CLOUD' : 'LOCAL_FALLBACK';
  }

  if (customIds) {
    if (customIds.spreadsheetId) store.status.spreadsheetId = customIds.spreadsheetId.trim();
    if (customIds.docFolderId) store.status.docFolderId = customIds.docFolderId.trim();
    if (customIds.signatureFolderId)
      store.status.signatureFolderId = customIds.signatureFolderId.trim();
    if (customIds.pdfArchiveFolderId)
      store.status.pdfArchiveFolderId = customIds.pdfArchiveFolderId.trim();
  }

  if (store.KETENTUAN_IZIN_CUTI.length === 0) {
    store.KETENTUAN_IZIN_CUTI = [...INITIAL_LEAVE_POLICIES];
  }
  if (store.PENGATURAN.length === 0) {
    store.PENGATURAN = [...INITIAL_SETTINGS];
  }

  recordActivity(
    store,
    actor,
    'SETUP_DATABASE',
    'DATABASE',
    store.status.spreadsheetName,
    alreadyExisted
      ? 'Verifikasi setupDatabase(): Database sudah tersedia, menggunakan database yang sudah ada tanpa membuat duplikat.'
      : 'Menjalankan setupDatabase() pertama kali: Membuat 9 sheet dan struktur folder Google Drive.'
  );

  saveDatabase(store, { skipCloudPush: true });
  return {
    store,
    alreadyExisted,
    message: alreadyExisted
      ? 'Konfigurasi koneksi Google Apps Script berhasil disimpan.'
      : 'Database "DATABASE SISTEM IZIN DAN CUTI PEGAWAI AL-ANDALUS" beserta 9 sheet berhasil diinisialisasi.',
  };
};

/**
 * Memeriksa secara akurat apakah suatu permohonan izin/cuti adalah milik pengguna yang sedang login
 * (mencocokkan ID Pegawai, NIP, maupun Nama Lengkap secara case-insensitive).
 */
export const isRequestOwnedByUser = (
  req: LeaveRequest,
  actor: UserAccount,
  store?: FullDatabaseStore
): boolean => {
  const actorEmpId = String(actor.idPegawai || '').trim().toLowerCase();
  const actorName = String(actor.namaPengguna || '').trim().toLowerCase();
  const reqEmpId = String(req.idPegawai || '').trim().toLowerCase();
  const reqNip = String(req.nip || '').trim().toLowerCase();
  const reqName = String(req.namaPegawai || '').trim().toLowerCase();

  if (actorEmpId && (reqEmpId === actorEmpId || reqNip === actorEmpId)) {
    return true;
  }
  if (actorName && reqName && actorName === reqName) {
    return true;
  }

  if (store && Array.isArray(store.MASTER_PEGAWAI)) {
    const linkedEmp = store.MASTER_PEGAWAI.find(
      (e) =>
        String(e.idPegawai || '').trim().toLowerCase() === actorEmpId ||
        String(e.nip || '').trim().toLowerCase() === actorEmpId ||
        String(e.namaLengkap || '').trim().toLowerCase() === actorName
    );
    if (linkedEmp) {
      const empId = String(linkedEmp.idPegawai || '').trim().toLowerCase();
      const empNip = String(linkedEmp.nip || '').trim().toLowerCase();
      if (
        (empId && (reqEmpId === empId || reqNip === empId)) ||
        (empNip && (reqEmpId === empNip || reqNip === empNip))
      ) {
        return true;
      }
    }
  }

  return false;
};

// Role-filtered Leave Requests:
// - Pegawai biasa (PEGAWAI) HANYA melihat riwayat pengajuan milik mereka sendiri (kecuali jika ditunjuk sebagai Atasan/Mudir dari pemohon atau membuka tautan persetujuan spesifik ?req=...).
// - Atasan Langsung, Mudir Unit, Admin SDM, dan Super Admin dapat melihat permohonan yang diajukan untuk diproses/disetujui.
export const getVisibleLeaveRequests = (
  store: FullDatabaseStore,
  actor: UserAccount,
  focusRequestId?: string | null
): LeaveRequest[] => {
  const allRequests = store.PERMOHONAN || [];
  const actorRole = normalizeUserRole(actor.role);
  if (actorRole === 'ADMIN SDM' || actorRole === 'SUPER ADMIN') {
    return allRequests;
  }

  if (actorRole === 'MUDIR UNIT' || actorRole === 'ATASAN LANGSUNG') {
    return allRequests.filter(
      (r) => isRequestOwnedByUser(r, actor, store) || r.statusPermohonan !== 'DRAFT'
    );
  }

  // Untuk PEGAWAI: tampilkan HANYA riwayat pengajuan miliknya sendiri
  // (ditambah jika pegawai tersebut secara spesifik tercatat sebagai idAtasanLangsung/idMudirUnit dari pemohon atau sedang membuka link WA ?req=...)
  const actorIdLower = String(actor.idPegawai || '').trim().toLowerCase();
  const focusClean = String(focusRequestId || '').trim();

  return allRequests.filter((r) => {
    if (isRequestOwnedByUser(r, actor, store)) {
      return true;
    }
    if (
      focusClean &&
      (r.idPermohonan === focusClean || r.nomorPermohonan === focusClean)
    ) {
      return true;
    }
    if (r.statusPermohonan !== 'DRAFT' && actorIdLower) {
      const applicant = (store.MASTER_PEGAWAI || []).find(
        (e) =>
          e.idPegawai === r.idPegawai ||
          (r.nip && e.nip === r.nip) ||
          e.namaLengkap.trim().toLowerCase() === r.namaPegawai.trim().toLowerCase()
      );
      if (applicant) {
        const supId = String(applicant.idAtasanLangsung || '').trim().toLowerCase();
        const mudId = String(applicant.idMudirUnit || '').trim().toLowerCase();
        if (
          (supId && supId !== '-' && supId === actorIdLower) ||
          (mudId && mudId !== '-' && mudId === actorIdLower)
        ) {
          return true;
        }
      }
    }
    return false;
  });
};

export const getTimestamp = nowStr;

// ============================================================================
// KALENDER HARI LIBUR RESMI PESANTREN (TIDAK MEMOTONG KUOTA CUTI 12 HARI)
// ============================================================================
export const DEFAULT_PESANTREN_HOLIDAYS: PesantrenHoliday[] = [
  { tanggal: '2026-03-20', keterangan: 'Cuti Bersama & Libur Idul Fitri 1447 H' },
  { tanggal: '2026-03-21', keterangan: 'Hari Raya Idul Fitri 1447 H (1 Syawal)' },
  { tanggal: '2026-03-22', keterangan: 'Libur Hari Raya Idul Fitri 1447 H (2 Syawal)' },
  { tanggal: '2026-05-27', keterangan: 'Hari Raya Idul Adha 1447 H (10 Dzulhijjah)' },
  { tanggal: '2026-05-28', keterangan: 'Hari Tasyrik Idul Adha 1447 H' },
  { tanggal: '2026-06-16', keterangan: 'Tahun Baru Islam 1448 Hijriah (1 Muharram)' },
  { tanggal: '2026-08-17', keterangan: 'Hari Kemerdekaan Republik Indonesia' },
];

export const getPesantrenHolidays = (store: FullDatabaseStore): PesantrenHoliday[] => {
  const setting = (store.PENGATURAN || []).find(
    (s) => s.namaPengaturan === 'DAFTAR_HARI_LIBUR_PESANTREN'
  );
  if (setting && setting.nilai) {
    try {
      const parsed = JSON.parse(setting.nilai);
      if (Array.isArray(parsed)) {
        return parsed.filter((h) => h && h.tanggal);
      }
    } catch {
      // fallback
    }
  }
  return DEFAULT_PESANTREN_HOLIDAYS;
};

export const savePesantrenHolidays = (
  store: FullDatabaseStore,
  holidays: PesantrenHoliday[],
  actor: UserAccount
): FullDatabaseStore => {
  const ts = nowStr();
  const sorted = [...holidays].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
  const jsonStr = JSON.stringify(sorted);
  const existingIdx = store.PENGATURAN.findIndex(
    (s) => s.namaPengaturan === 'DAFTAR_HARI_LIBUR_PESANTREN'
  );

  const nextSettings = [...store.PENGATURAN];
  if (existingIdx >= 0) {
    nextSettings[existingIdx] = {
      ...nextSettings[existingIdx],
      nilai: jsonStr,
      tanggalDiperbarui: ts,
    };
  } else {
    nextSettings.push({
      namaPengaturan: 'DAFTAR_HARI_LIBUR_PESANTREN',
      nilai: jsonStr,
      keterangan:
        'Daftar tanggal libur resmi / hari raya Pesantren yang tidak memotong kuota cuti tahunan 12 hari',
      tanggalDiperbarui: ts,
    });
  }

  const nextStore: FullDatabaseStore = {
    ...store,
    PENGATURAN: nextSettings,
  };

  recordActivity(
    nextStore,
    actor,
    'UPDATE_KALENDER_LIBUR_PESANTREN',
    'PENGATURAN',
    'DAFTAR_HARI_LIBUR_PESANTREN',
    `Memperbarui daftar hari libur resmi pesantren (${sorted.length} tanggal libur terdaftar).`
  );

  saveDatabase(nextStore);
  return nextStore;
};

/**
 * Menghitung hari efektif izin/cuti dengan mengecualikan tanggal merah / Hari Libur Resmi Pesantren
 * agar tidak memotong kuota cuti tahunan 12 hari.
 */
export const calculateEffectiveLeaveDays = (
  tanggalMulai: string,
  tanggalSelesai: string,
  holidays: PesantrenHoliday[]
): {
  valid: boolean;
  totalCalendarDays: number;
  effectiveDays: number;
  skippedHolidays: PesantrenHoliday[];
} => {
  if (!tanggalMulai || !tanggalSelesai) {
    return { valid: false, totalCalendarDays: 0, effectiveDays: 0, skippedHolidays: [] };
  }
  const start = new Date(`${tanggalMulai}T00:00:00`);
  const end = new Date(`${tanggalSelesai}T00:00:00`);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return { valid: false, totalCalendarDays: 0, effectiveDays: 0, skippedHolidays: [] };
  }

  const holidayMap = new Map<string, PesantrenHoliday>();
  holidays.forEach((h) => {
    if (h.tanggal) holidayMap.set(h.tanggal.trim(), h);
  });

  let totalCalendarDays = 0;
  const skippedHolidays: PesantrenHoliday[] = [];
  const cursor = new Date(start);

  while (cursor <= end && totalCalendarDays < 366) {
    totalCalendarDays++;
    const yyyy = cursor.getFullYear();
    const mm = String(cursor.getMonth() + 1).padStart(2, '0');
    const dd = String(cursor.getDate()).padStart(2, '0');
    const iso = `${yyyy}-${mm}-${dd}`;
    const matchedHoliday = holidayMap.get(iso);
    if (matchedHoliday) {
      skippedHolidays.push(matchedHoliday);
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  const effectiveDays = Math.max(0, totalCalendarDays - skippedHolidays.length);
  return {
    valid: true,
    totalCalendarDays,
    effectiveDays,
    skippedHolidays,
  };
};

// ============================================================================
// UPLOAD OTOMATIS FILE PDF KE FOLDER GOOGLE DRIVE "Arsip izin ISO" VIA GAS
// ============================================================================
export const uploadPdfToGasDriveFolder = async (
  store: FullDatabaseStore,
  request: LeaveRequest,
  pdfBase64: string,
  fileName: string
): Promise<{
  ok: boolean;
  fileUrl: string;
  folderUrl: string;
  message: string;
  updatedStore: FullDatabaseStore;
}> => {
  const gasUrl = (store.status?.gasWebAppUrl || '').trim();
  const folderUrl = ARSIP_IZIN_ISO_FOLDER_URL;

  if (!gasUrl || !gasUrl.startsWith('https://script.google.com/')) {
    return {
      ok: false,
      fileUrl: folderUrl,
      folderUrl,
      message:
        'Tautan folder Arsip izin ISO telah ditautkan. Untuk upload otomatis file PDF ke dalam Google Drive, pastikan URL Web App Google Apps Script telah terhubung di menu Google Sheets & Koneksi.',
      updatedStore: store,
    };
  }

  try {
    const res = await fetch(gasUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'uploadPdfArchive',
        folderId: ARSIP_IZIN_ISO_FOLDER_ID,
        idPermohonan: request.idPermohonan,
        nomorPermohonan: request.nomorPermohonan,
        namaPegawai: request.namaPegawai,
        fileName,
        pdfBase64,
      }),
    });

    const json = await res.json().catch(() => null);
    const directFileUrl =
      json && json.success && json.fileUrl && String(json.fileUrl).startsWith('https://drive.google.com/')
        ? String(json.fileUrl)
        : folderUrl;

    const updatedStore: FullDatabaseStore = {
      ...store,
      PERMOHONAN: store.PERMOHONAN.map((r) =>
        r.idPermohonan === request.idPermohonan ? { ...r, urlPdf: directFileUrl } : r
      ),
      ARSIP_DOKUMEN: store.ARSIP_DOKUMEN.map((d) =>
        d.idPermohonan === request.idPermohonan ? { ...d, urlGoogleDrive: directFileUrl } : d
      ),
    };

    saveDatabase(updatedStore);
    return {
      ok: Boolean(json && json.success),
      fileUrl: directFileUrl,
      folderUrl,
      message:
        json && json.success
          ? `File PDF (${fileName}) berhasil di-upload otomatis ke folder Google Drive "${ARSIP_IZIN_ISO_FOLDER_NAME}".`
          : `Tautan diarahkan ke folder Google Drive "${ARSIP_IZIN_ISO_FOLDER_NAME}".`,
      updatedStore,
    };
  } catch {
    return {
      ok: false,
      fileUrl: folderUrl,
      folderUrl,
      message: `Tautan diarahkan ke folder Google Drive "${ARSIP_IZIN_ISO_FOLDER_NAME}".`,
      updatedStore: store,
    };
  }
};

