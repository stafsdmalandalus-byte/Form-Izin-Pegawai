import { type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
} from '../firebase';
import {
  AppNotification,
  ApprovalRecord,
  Employee,
  LeavePolicy,
  LeaveRequest,
  LeaveRequestStatus,
  ApprovalSubStatus,
  UserRole,
} from '../types';
import {
  FullDatabaseStore,
  deduplicateStoreRecords,
  hydrateRequestsWithApprovals,
  isValidBase64Signature,
  mergeLeaveRequests,
  normalizeAccountStatus,
  normalizeUserRole,
} from './databaseService';

// =============================================================================
// VALIDATION SYNCHRONICITY HELPERS (MATCHING firebase-blueprint.json & firestore.rules)
// =============================================================================
const ALLOWED_LEAVE_TYPES = new Set(['Izin', 'Cuti', 'Izin Kondisional/Khusus']);
const ALLOWED_STATUS_PERMOHONAN = new Set<LeaveRequestStatus>([
  'DRAFT',
  'MENUNGGU PERSETUJUAN ATASAN',
  'PERLU REVISI ATASAN',
  'DITOLAK ATASAN',
  'MENUNGGU PERSETUJUAN MUDIR',
  'PERLU REVISI MUDIR',
  'DITOLAK MUDIR',
  'DISETUJUI',
  'DIARSIPKAN',
]);
const ALLOWED_SUB_STATUS = new Set<ApprovalSubStatus>([
  'BELUM DIPROSES',
  'MENUNGGU',
  'DISETUJUI',
  'DITOLAK',
  'REVISI',
]);
const ALLOWED_ROLES = new Set<UserRole>([
  'PEGAWAI',
  'ATASAN LANGSUNG',
  'MUDIR UNIT',
  'ADMIN SDM',
  'SUPER ADMIN',
]);
const ALLOWED_DECISIONS = new Set(['PENGAJUAN', 'SETUJUI', 'TOLAK', 'MINTA REVISI']);

export function sanitizeDocId(raw: string, fallbackPrefix = 'DOC'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function clampStr(val: unknown, maxLen: number, fallback = ''): string {
  const s = String(val ?? fallback).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function clampNonEmptyStr(val: unknown, minLen: number, maxLen: number, fallback: string): string {
  const s = clampStr(val, maxLen);
  if (s.length >= minLen) return s;
  return fallback.slice(0, maxLen);
}

function normalizeEmail(email?: string | null): string {
  return clampStr(email, 200).toLowerCase();
}

function sanitizeOptionalSig(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s || s === '-') return '';
  if (isValidBase64Signature(s) && s.length <= 55000) return s;
  return '';
}

function normalizeJenisKelamin(val?: string): 'Laki-Laki' | 'Perempuan' {
  const s = String(val || '').trim().toLowerCase();
  return s.includes('perempuan') || s === 'p' ? 'Perempuan' : 'Laki-Laki';
}

export function resolveParticipantEmails(
  req: LeaveRequest,
  store: FullDatabaseStore
): { applicantEmail: string; supervisorEmail: string; mudirEmail: string } {
  const emp = store.MASTER_PEGAWAI.find(
    (e) =>
      e.idPegawai === req.idPegawai ||
      e.nip === req.idPegawai ||
      e.namaLengkap.trim().toLowerCase() === req.namaPegawai.trim().toLowerCase()
  );
  const applicantUser = store.USERS.find((u) => u.idPegawai === req.idPegawai);
  const applicantEmail = normalizeEmail(emp?.email || applicantUser?.email || '');

  const supervisorEmp =
    (emp?.idAtasanLangsung && emp.idAtasanLangsung !== '-'
      ? store.MASTER_PEGAWAI.find(
          (e) => e.idPegawai === emp.idAtasanLangsung || e.nip === emp.idAtasanLangsung
        )
      : undefined) ||
    store.MASTER_PEGAWAI.find(
      (e) =>
        e.unit === req.unit &&
        e.idPegawai !== req.idPegawai &&
        (e.jabatan.toLowerCase().includes('kepala') ||
          e.jabatan.toLowerCase().includes('kabid') ||
          e.jabatan.toLowerCase().includes('atasan'))
    );
  const supervisorUser = supervisorEmp
    ? store.USERS.find((u) => u.idPegawai === supervisorEmp.idPegawai)
    : undefined;
  const supervisorEmail = normalizeEmail(supervisorEmp?.email || supervisorUser?.email || '');

  const mudirEmp =
    (emp?.idMudirUnit && emp.idMudirUnit !== '-'
      ? store.MASTER_PEGAWAI.find(
          (e) => e.idPegawai === emp.idMudirUnit || e.nip === emp.idMudirUnit
        )
      : undefined) ||
    store.MASTER_PEGAWAI.find(
      (e) => e.unit === req.unit && e.jabatan.toLowerCase().includes('mudir')
    ) ||
    store.MASTER_PEGAWAI.find((e) => e.jabatan.toLowerCase().includes('mudir'));
  const mudirUser = mudirEmp
    ? store.USERS.find((u) => u.idPegawai === mudirEmp.idPegawai)
    : undefined;
  const mudirEmail = normalizeEmail(mudirEmp?.email || mudirUser?.email || '');

  return { applicantEmail, supervisorEmail, mudirEmail };
}

function buildFirestoreLeaveRequestPayload(
  req: LeaveRequest,
  store: FullDatabaseStore,
  ownerUid: string,
  overrideEmails?: Partial<{ applicantEmail: string; supervisorEmail: string; mudirEmail: string }>
) {
  const docId = sanitizeDocId(req.idPermohonan, 'REQ');
  const resolved = resolveParticipantEmails(req, store);
  const applicantEmail = normalizeEmail(overrideEmails?.applicantEmail ?? resolved.applicantEmail);
  const supervisorEmail = normalizeEmail(overrideEmails?.supervisorEmail ?? resolved.supervisorEmail);
  const mudirEmail = normalizeEmail(overrideEmails?.mudirEmail ?? resolved.mudirEmail);

  const jenisPermohonan = ALLOWED_LEAVE_TYPES.has(req.jenisPermohonan)
    ? req.jenisPermohonan
    : 'Izin';
  const statusPermohonan = ALLOWED_STATUS_PERMOHONAN.has(req.statusPermohonan)
    ? req.statusPermohonan
    : 'DRAFT';
  const statusAtasan = ALLOWED_SUB_STATUS.has(req.statusAtasan)
    ? req.statusAtasan
    : 'BELUM DIPROSES';
  const statusMudir = ALLOWED_SUB_STATUS.has(req.statusMudir)
    ? req.statusMudir
    : 'BELUM DIPROSES';

  return {
    idPermohonan: docId,
    nomorPermohonan: clampNonEmptyStr(req.nomorPermohonan, 3, 64, docId),
    ownerUid: clampStr(ownerUid, 128),
    applicantEmail,
    supervisorEmail,
    mudirEmail,
    idPegawai: clampStr(req.idPegawai, 64),
    namaPegawai: clampNonEmptyStr(req.namaPegawai, 2, 160, 'Pegawai'),
    nip: clampStr(req.nip || req.idPegawai, 64),
    bidang: clampStr(req.bidang, 120),
    bagian: clampStr(req.bagian, 120),
    jabatan: clampStr(req.jabatan, 160),
    unit: clampStr(req.unit, 120),
    jenisPermohonan,
    kategoriKeperluan: clampStr(req.kategoriKeperluan, 200),
    tanggalMulai: clampStr(req.tanggalMulai, 32),
    tanggalSelesai: clampStr(req.tanggalSelesai, 32),
    jumlahHari: clampStr(req.jumlahHari, 64),
    alasan: clampStr(req.alasan, 1000),
    keteranganTambahan: clampStr(req.keteranganTambahan, 600),
    lampiran: clampStr(req.lampiran, 300),
    tanggalPengajuan: clampStr(req.tanggalPengajuan, 40),
    statusPermohonan,
    statusAtasan,
    statusMudir,
    catatanAtasan: clampStr(req.catatanAtasan, 500),
    catatanMudir: clampStr(req.catatanMudir, 500),
    catatanSdm: clampStr(req.catatanSdm, 500),
    urlPdf: clampStr(req.urlPdf, 500),
    tanggalDisetujui: clampStr(req.tanggalDisetujui, 40),
    tanggalDiarsipkan: clampStr(req.tanggalDiarsipkan, 40),
    ttdPemohonUrl: sanitizeOptionalSig(req.ttdPemohonUrl),
    waktuTtdPemohon: clampStr(req.waktuTtdPemohon, 40),
    ttdAtasanUrl: sanitizeOptionalSig(req.ttdAtasanUrl),
    namaAtasan: clampStr(req.namaAtasan, 160),
    waktuTtdAtasan: clampStr(req.waktuTtdAtasan, 40),
    ttdMudirUrl: sanitizeOptionalSig(req.ttdMudirUrl),
    namaMudir: clampStr(req.namaMudir, 160),
    waktuTtdMudir: clampStr(req.waktuTtdMudir, 40),
    idPegawaiPengganti: clampStr(req.idPegawaiPengganti, 64),
    namaPegawaiPengganti: clampStr(req.namaPegawaiPengganti, 160),
    noWaPegawaiPengganti: clampStr(req.noWaPegawaiPengganti, 40),
    catatanDelegasiTugas: clampStr(req.catatanDelegasiTugas, 400),
  };
}

function buildFirestoreApprovalPayload(
  apr: ApprovalRecord,
  reqDocId: string,
  actorUid: string,
  actorEmail: string
) {
  const aprDocId = sanitizeDocId(apr.idPersetujuan, 'APR');
  const normRole = normalizeUserRole(apr.rolePenyetuju);
  const rolePenyetuju = ALLOWED_ROLES.has(normRole) ? normRole : 'PEGAWAI';
  const keputusan = ALLOWED_DECISIONS.has(apr.keputusan) ? apr.keputusan : 'PENGAJUAN';

  return {
    idPersetujuan: aprDocId,
    idPermohonan: reqDocId,
    actorUid: clampStr(actorUid, 128),
    namaPenyetuju: clampNonEmptyStr(apr.namaPenyetuju, 2, 160, 'Pegawai'),
    emailPenyetuju: normalizeEmail(actorEmail || apr.emailPenyetuju),
    rolePenyetuju,
    keputusan,
    catatan: clampStr(apr.catatan, 500),
    urlTandaTangan: sanitizeOptionalSig(apr.urlTandaTangan),
    waktuPersetujuan: clampStr(apr.waktuPersetujuan, 40),
    createdAt: serverTimestamp(),
  };
}

function mapFirestoreDocToLeaveRequest(data: Record<string, any>): LeaveRequest {
  return {
    idPermohonan: String(data.idPermohonan || ''),
    nomorPermohonan: String(data.nomorPermohonan || ''),
    idPegawai: String(data.idPegawai || ''),
    namaPegawai: String(data.namaPegawai || ''),
    nip: String(data.nip || ''),
    bidang: String(data.bidang || ''),
    bagian: String(data.bagian || ''),
    jabatan: String(data.jabatan || ''),
    unit: String(data.unit || ''),
    jenisPermohonan: (data.jenisPermohonan as LeaveRequest['jenisPermohonan']) || 'Izin',
    kategoriKeperluan: String(data.kategoriKeperluan || ''),
    tanggalMulai: String(data.tanggalMulai || ''),
    tanggalSelesai: String(data.tanggalSelesai || ''),
    jumlahHari: String(data.jumlahHari || ''),
    alasan: String(data.alasan || '-'),
    keteranganTambahan: String(data.keteranganTambahan || '-'),
    lampiran: String(data.lampiran || '-'),
    tanggalPengajuan: String(data.tanggalPengajuan || ''),
    statusPermohonan: (data.statusPermohonan as LeaveRequestStatus) || 'DRAFT',
    statusAtasan: (data.statusAtasan as ApprovalSubStatus) || 'BELUM DIPROSES',
    statusMudir: (data.statusMudir as ApprovalSubStatus) || 'BELUM DIPROSES',
    catatanAtasan: String(data.catatanAtasan || '-'),
    catatanMudir: String(data.catatanMudir || '-'),
    catatanSdm: String(data.catatanSdm || '-'),
    urlPdf: String(data.urlPdf || '-'),
    tanggalDisetujui: String(data.tanggalDisetujui || '-'),
    tanggalDiarsipkan: String(data.tanggalDiarsipkan || '-'),
    ttdPemohonUrl: String(data.ttdPemohonUrl || ''),
    waktuTtdPemohon: String(data.waktuTtdPemohon || '') || undefined,
    ttdAtasanUrl: String(data.ttdAtasanUrl || ''),
    namaAtasan: String(data.namaAtasan || '') || undefined,
    waktuTtdAtasan: String(data.waktuTtdAtasan || '') || undefined,
    ttdMudirUrl: String(data.ttdMudirUrl || ''),
    namaMudir: String(data.namaMudir || '') || undefined,
    waktuTtdMudir: String(data.waktuTtdMudir || '') || undefined,
    idPegawaiPengganti: String(data.idPegawaiPengganti || '-') || '-',
    namaPegawaiPengganti: String(data.namaPegawaiPengganti || '-') || '-',
    noWaPegawaiPengganti: String(data.noWaPegawaiPengganti || '-') || '-',
    catatanDelegasiTugas: String(data.catatanDelegasiTugas || '-') || '-',
  };
}

// =============================================================================
// ADMIN CHECK & INITIAL SNAPSHOT LOAD
// =============================================================================
export async function checkIsFirebaseAdmin(user: User): Promise<boolean> {
  if (!user.emailVerified) return false;
  if (isBootstrapAdminEmail(user.email)) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export interface FirestoreSyncStats {
  connected: boolean;
  directoryCount: number;
  policyCount: number;
  requestCount: number;
  notificationCount: number;
  needsMigration: boolean;
}

export async function loadFirestoreSnapshotForUser(
  user: User,
  isAdmin: boolean,
  currentStore: FullDatabaseStore
): Promise<{ store: FullDatabaseStore; stats: FirestoreSyncStats }> {
  const authEmail = normalizeEmail(user.email);

  // 1. Bounded Employee Directory Query (Rule-aligned)
  const dirQuery = isAdmin
    ? query(collection(db, 'employee_directory'), limit(350))
    : query(
        collection(db, 'employee_directory'),
        where('statusAktif', '==', 'Aktif'),
        limit(350)
      );

  // 2. Bounded Isolated PII Query (Admin: all, Non-Admin: own email only)
  const privQuery = isAdmin
    ? query(collection(db, 'employees_private'), limit(350))
    : query(collection(db, 'employees_private'), where('email', '==', authEmail), limit(5));

  // 3. Bounded Leave Policies Query
  const policyQuery = isAdmin
    ? query(collection(db, 'leave_policies'), limit(50))
    : query(collection(db, 'leave_policies'), where('statusAktif', '==', 'Aktif'), limit(50));

  // 4. Bounded Leave Requests Query(s) strictly aligned with allow list rules
  const reqQueries = isAdmin
    ? [query(collection(db, 'leave_requests'), limit(200))]
    : [
        query(collection(db, 'leave_requests'), where('applicantEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('supervisorEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('mudirEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('ownerUid', '==', user.uid), limit(60)),
      ];

  // 5. Bounded Notifications Query
  const notifQuery = isAdmin
    ? query(collection(db, 'notifications'), limit(80))
    : query(collection(db, 'notifications'), where('recipientEmail', '==', authEmail), limit(50));

  try {
    const [dirSnap, privSnap, policySnap, notifSnap, ...reqSnaps] = await Promise.all([
      getDocs(dirQuery).catch((err) => {
        console.warn('Firestore employee_directory load warning:', err?.message || err);
        return null;
      }),
      getDocs(privQuery).catch((err) => {
        console.warn('Firestore employees_private load warning:', err?.message || err);
        return null;
      }),
      getDocs(policyQuery).catch((err) => {
        console.warn('Firestore leave_policies load warning:', err?.message || err);
        return null;
      }),
      getDocs(notifQuery).catch((err) => {
        console.warn('Firestore notifications load warning:', err?.message || err);
        return null;
      }),
      ...reqSnapsPromise(reqQueries),
    ]);

    const privByEmpId = new Map<string, Record<string, any>>();
    privSnap?.forEach((d) => {
      const data = d.data();
      privByEmpId.set(String(data.idPegawai || d.id), data);
    });

    // Merge employees from Firestore directory + private profile if Firestore has data
    let nextEmployees = currentStore.MASTER_PEGAWAI;
    if (dirSnap && dirSnap.size > 0) {
      const existingById = new Map(
        currentStore.MASTER_PEGAWAI.map((e) => [sanitizeDocId(e.idPegawai, 'PEG'), e])
      );
      const fsEmployees: Employee[] = [];
      dirSnap.forEach((d) => {
        const dir = d.data();
        const empId = String(dir.idPegawai || d.id);
        const priv = privByEmpId.get(empId);
        const localPrev = existingById.get(empId);
        fsEmployees.push({
          idPegawai: localPrev?.idPegawai || empId,
          nip: String(priv?.nip || localPrev?.nip || empId),
          namaLengkap: String(dir.namaLengkap || localPrev?.namaLengkap || ''),
          tanggalLahir: localPrev?.tanggalLahir || '',
          jenisKelamin:
            String(priv?.jenisKelamin || '').toLowerCase().includes('perempuan')
              ? 'Perempuan'
              : localPrev?.jenisKelamin || 'Laki-laki',
          bidang: String(dir.bidang || localPrev?.bidang || '-'),
          bagian: String(dir.bagian || localPrev?.bagian || '-'),
          jabatan: String(dir.jabatan || localPrev?.jabatan || '-'),
          unit: String(dir.unit || localPrev?.unit || '-'),
          email: String(priv?.email || localPrev?.email || ''),
          nomorTelepon: String(priv?.nomorTelepon || localPrev?.nomorTelepon || '-'),
          idAtasanLangsung: String(dir.idAtasanLangsung || localPrev?.idAtasanLangsung || '-'),
          idMudirUnit: String(dir.idMudirUnit || localPrev?.idMudirUnit || '-'),
          statusKepegawaian: String(
            priv?.statusKepegawaian || localPrev?.statusKepegawaian || 'Pegawai Tetap'
          ),
          statusAktif: normalizeAccountStatus(dir.statusAktif),
          tanggalDibuat: localPrev?.tanggalDibuat || '',
          tanggalDiperbarui: localPrev?.tanggalDiperbarui || '',
        });
      });

      if (fsEmployees.length >= currentStore.MASTER_PEGAWAI.length || currentStore.MASTER_PEGAWAI.length <= 1) {
        nextEmployees = fsEmployees;
      }
    }

    // Merge policies from Firestore
    let nextPolicies = currentStore.KETENTUAN_IZIN_CUTI;
    if (policySnap && policySnap.size > 0) {
      const fsPolicies: LeavePolicy[] = [];
      policySnap.forEach((d) => {
        const p = d.data();
        fsPolicies.push({
          idKategori: String(p.idKategori || d.id),
          namaKeperluan: String(p.namaKeperluan || ''),
          durasi: String(p.durasi || '-'),
          minimalPengajuan: String(p.minimalPengajuan || '-'),
          keterangan: String(p.keterangan || '-'),
          statusAktif: normalizeAccountStatus(p.statusAktif),
          tanggalDiperbarui: '',
        });
      });
      if (fsPolicies.length > 0) {
        nextPolicies = fsPolicies.sort((a, b) => a.idKategori.localeCompare(b.idKategori));
      }
    }

    // Merge leave requests from Firestore (deduped across participant queries)
    const fsReqMap = new Map<string, LeaveRequest>();
    reqSnaps.forEach((snap) => {
      snap?.forEach((d) => {
        const mapped = mapFirestoreDocToLeaveRequest(d.data() as Record<string, any>);
        if (mapped.idPermohonan) {
          fsReqMap.set(mapped.idPermohonan, mapped);
        }
      });
    });
    const tombstoneSet = new Set(
      (currentStore.deletedRequestIds || [])
        .map((id) => String(id || '').trim())
        .filter(Boolean)
    );
    const fsRequests = Array.from(fsReqMap.values()).filter(
      (r) => !tombstoneSet.has(String(r.idPermohonan || '').trim())
    );
    const mergedRequests = hydrateRequestsWithApprovals(
      mergeLeaveRequests(currentStore.PERMOHONAN, fsRequests).filter(
        (r) => !tombstoneSet.has(String(r.idPermohonan || '').trim())
      ),
      currentStore.PERSETUJUAN
    );

    // Merge notifications from Firestore
    const notifMap = new Map<string, AppNotification>();
    currentStore.NOTIFIKASI.forEach((n) => {
      if (n.idNotifikasi && !tombstoneSet.has(String(n.idPermohonan || '').trim())) {
        notifMap.set(n.idNotifikasi, n);
      }
    });
    notifSnap?.forEach((d) => {
      const n = d.data();
      const id = String(n.idNotifikasi || d.id);
      const relatedId = String(n.idPermohonanTerkait || '').trim();
      if (relatedId && tombstoneSet.has(relatedId)) return;
      notifMap.set(id, {
        idNotifikasi: id,
        userId: String(n.userId || ''),
        emailPenerima: String(n.recipientEmail || ''),
        judul: String(n.judul || ''),
        pesan: String(n.pesan || ''),
        idPermohonan: relatedId,
        statusDibaca: n.statusDibaca === 'SUDAH DIBACA' ? 'SUDAH DIBACA' : 'BELUM DIBACA',
        waktuDibuat: String(n.waktuKirim || ''),
      });
    });

    const nextStore: FullDatabaseStore = deduplicateStoreRecords({
      ...currentStore,
      status: {
        ...currentStore.status,
        connectionMode: 'FIRESTORE_HYBRID',
      },
      MASTER_PEGAWAI: nextEmployees,
      KETENTUAN_IZIN_CUTI: nextPolicies,
      PERMOHONAN: mergedRequests,
      NOTIFIKASI: Array.from(notifMap.values()),
    });

    return {
      store: nextStore,
      stats: {
        connected: true,
        directoryCount: dirSnap?.size || 0,
        policyCount: policySnap?.size || 0,
        requestCount: fsRequests.length,
        notificationCount: notifSnap?.size || 0,
        needsMigration: isAdmin && (dirSnap?.size || 0) === 0 && currentStore.MASTER_PEGAWAI.length > 1,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leave_requests');
  }
}

function reqSnapsPromise(queries: ReturnType<typeof query>[]) {
  return queries.map((q) =>
    getDocs(q).catch((err) => {
      console.warn('Firestore scoped leave_requests query warning:', err?.message || err);
      return null;
    })
  );
}

// =============================================================================
// REAL-TIME BOUNDED SUBSCRIPTION FOR LIVE LEAVE REQUESTS (< 0.2s UPDATES)
// =============================================================================
export function subscribeToLiveLeaveRequests(
  user: User,
  isAdmin: boolean,
  onRequests: (requests: LeaveRequest[], removedIds?: string[]) => void
): Unsubscribe {
  const authEmail = normalizeEmail(user.email);
  const queries = isAdmin
    ? [query(collection(db, 'leave_requests'), limit(200))]
    : [
        query(collection(db, 'leave_requests'), where('applicantEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('supervisorEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('mudirEmail', '==', authEmail), limit(60)),
        query(collection(db, 'leave_requests'), where('ownerUid', '==', user.uid), limit(60)),
      ];

  const buckets = new Map<number, LeaveRequest[]>();
  const emitMerged = (removedIds?: string[]) => {
    const merged = new Map<string, LeaveRequest>();
    buckets.forEach((list) => {
      list.forEach((r) => {
        if (r.idPermohonan) merged.set(r.idPermohonan, r);
      });
    });
    onRequests(Array.from(merged.values()), removedIds);
  };

  const unsubs = queries.map((q, idx) =>
    onSnapshot(
      q,
      (snap) => {
        const items: LeaveRequest[] = [];
        snap.forEach((d) => {
          const mapped = mapFirestoreDocToLeaveRequest(d.data() as Record<string, any>);
          if (mapped.idPermohonan) items.push(mapped);
        });
        const removedIds = snap
          .docChanges()
          .filter((c) => c.type === 'removed')
          .map((c) => String(c.doc.data()?.idPermohonan || c.doc.id || '').trim())
          .filter(Boolean);
        buckets.set(idx, items);
        emitMerged(removedIds.length > 0 ? removedIds : undefined);
      },
      (error) => {
        console.error('Firestore live leave_requests listener error:', error.message);
      }
    )
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// =============================================================================
// FAST ATOMIC WRITES TO FIRESTORE (STRICTLY MATCHING firestore.rules)
// =============================================================================
export async function upsertLeaveRequestToFirestore(
  req: LeaveRequest,
  approvalEntry: ApprovalRecord | null,
  store: FullDatabaseStore,
  user: User,
  isAdmin: boolean
): Promise<{ ok: boolean; error?: string }> {
  const docId = sanitizeDocId(req.idPermohonan, 'REQ');
  const reqRef = doc(db, 'leave_requests', docId);
  const authEmail = normalizeEmail(user.email);

  try {
    const existingSnap = await getDoc(reqRef).catch(() => null);
    const batch = writeBatch(db);

    if (!existingSnap || !existingSnap.exists()) {
      const payload = buildFirestoreLeaveRequestPayload(req, store, user.uid, {
        applicantEmail: isAdmin ? undefined : authEmail,
      });
      // Non-admin create requires empty Atasan & Mudir signatures
      if (!isAdmin) {
        payload.ttdAtasanUrl = '';
        payload.ttdMudirUrl = '';
      }
      batch.set(reqRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (isAdmin) {
      const payload = buildFirestoreLeaveRequestPayload(req, store, String(existingSnap.data()?.ownerUid || user.uid));
      const { idPermohonan: _id, ...updatableFields } = payload;
      void _id;
      batch.update(reqRef, {
        ...updatableFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      // Action 1: Applicant edits draft/revision or submits to Atasan
      const payload = buildFirestoreLeaveRequestPayload(req, store, user.uid, {
        applicantEmail: authEmail,
      });
      batch.update(reqRef, {
        jenisPermohonan: payload.jenisPermohonan,
        kategoriKeperluan: payload.kategoriKeperluan,
        tanggalMulai: payload.tanggalMulai,
        tanggalSelesai: payload.tanggalSelesai,
        jumlahHari: payload.jumlahHari,
        alasan: payload.alasan,
        keteranganTambahan: payload.keteranganTambahan,
        lampiran: payload.lampiran,
        tanggalPengajuan: payload.tanggalPengajuan,
        statusPermohonan: payload.statusPermohonan,
        statusAtasan: payload.statusAtasan,
        statusMudir: payload.statusMudir,
        ttdPemohonUrl: payload.ttdPemohonUrl,
        waktuTtdPemohon: payload.waktuTtdPemohon,
        idPegawaiPengganti: payload.idPegawaiPengganti,
        namaPegawaiPengganti: payload.namaPegawaiPengganti,
        noWaPegawaiPengganti: payload.noWaPegawaiPengganti,
        catatanDelegasiTugas: payload.catatanDelegasiTugas,
        updatedAt: serverTimestamp(),
      });
    }

    if (approvalEntry) {
      const aprPayload = buildFirestoreApprovalPayload(approvalEntry, docId, user.uid, authEmail);
      const aprRef = doc(db, 'leave_requests', docId, 'approvals', aprPayload.idPersetujuan);
      batch.set(aprRef, aprPayload);
    }

    await batch.commit();
    return { ok: true };
  } catch (err: any) {
    console.error('Firestore upsertLeaveRequest failed:', err?.message || err);
    return { ok: false, error: err?.message || 'Gagal menyimpan ke Firestore.' };
  }
}

export async function saveSupervisorDecisionToFirestore(
  updatedReq: LeaveRequest,
  approvalEntry: ApprovalRecord,
  store: FullDatabaseStore,
  user: User,
  isAdmin: boolean
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const docId = sanitizeDocId(updatedReq.idPermohonan, 'REQ');
  const reqRef = doc(db, 'leave_requests', docId);
  const authEmail = normalizeEmail(user.email);

  try {
    const existingSnap = await getDoc(reqRef).catch(() => null);
    if (!existingSnap || !existingSnap.exists()) {
      if (!isAdmin) {
        return { ok: false, skipped: true };
      }
      return upsertLeaveRequestToFirestore(updatedReq, approvalEntry, store, user, true);
    }

    const batch = writeBatch(db);
    // Matches Action 2 exact affectedKeys allowlist in firestore.rules
    batch.update(reqRef, {
      statusPermohonan: updatedReq.statusPermohonan,
      statusAtasan: updatedReq.statusAtasan,
      statusMudir: updatedReq.statusMudir,
      catatanAtasan: clampStr(updatedReq.catatanAtasan, 500),
      ttdAtasanUrl: sanitizeOptionalSig(updatedReq.ttdAtasanUrl),
      namaAtasan: clampStr(updatedReq.namaAtasan, 160),
      waktuTtdAtasan: clampStr(updatedReq.waktuTtdAtasan, 40),
      updatedAt: serverTimestamp(),
    });

    const aprPayload = buildFirestoreApprovalPayload(approvalEntry, docId, user.uid, authEmail);
    batch.set(doc(db, 'leave_requests', docId, 'approvals', aprPayload.idPersetujuan), aprPayload);
    await batch.commit();
    return { ok: true };
  } catch (err: any) {
    console.error('Firestore supervisor decision failed:', err?.message || err);
    return { ok: false, error: err?.message || 'Gagal menyimpan keputusan Atasan ke Firestore.' };
  }
}

export async function saveMudirDecisionToFirestore(
  updatedReq: LeaveRequest,
  approvalEntry: ApprovalRecord,
  store: FullDatabaseStore,
  user: User,
  isAdmin: boolean
): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const docId = sanitizeDocId(updatedReq.idPermohonan, 'REQ');
  const reqRef = doc(db, 'leave_requests', docId);
  const authEmail = normalizeEmail(user.email);

  try {
    const existingSnap = await getDoc(reqRef).catch(() => null);
    if (!existingSnap || !existingSnap.exists()) {
      if (!isAdmin) {
        return { ok: false, skipped: true };
      }
      return upsertLeaveRequestToFirestore(updatedReq, approvalEntry, store, user, true);
    }

    const batch = writeBatch(db);
    // Matches Action 3 exact affectedKeys allowlist in firestore.rules
    batch.update(reqRef, {
      statusPermohonan: updatedReq.statusPermohonan,
      statusMudir: updatedReq.statusMudir,
      catatanMudir: clampStr(updatedReq.catatanMudir, 500),
      ttdMudirUrl: sanitizeOptionalSig(updatedReq.ttdMudirUrl),
      namaMudir: clampStr(updatedReq.namaMudir, 160),
      waktuTtdMudir: clampStr(updatedReq.waktuTtdMudir, 40),
      urlPdf: clampStr(updatedReq.urlPdf, 500),
      tanggalDisetujui: clampStr(updatedReq.tanggalDisetujui, 40),
      updatedAt: serverTimestamp(),
    });

    const aprPayload = buildFirestoreApprovalPayload(approvalEntry, docId, user.uid, authEmail);
    batch.set(doc(db, 'leave_requests', docId, 'approvals', aprPayload.idPersetujuan), aprPayload);
    await batch.commit();
    return { ok: true };
  } catch (err: any) {
    console.error('Firestore mudir decision failed:', err?.message || err);
    return { ok: false, error: err?.message || 'Gagal menyimpan keputusan Mudir ke Firestore.' };
  }
}

export async function saveAdminArchiveToFirestore(
  updatedReq: LeaveRequest,
  store: FullDatabaseStore,
  user: User
): Promise<{ ok: boolean; error?: string }> {
  const docId = sanitizeDocId(updatedReq.idPermohonan, 'REQ');
  const reqRef = doc(db, 'leave_requests', docId);
  try {
    const existingSnap = await getDoc(reqRef).catch(() => null);
    if (!existingSnap || !existingSnap.exists()) {
      return upsertLeaveRequestToFirestore(updatedReq, null, store, user, true);
    }
    const batch = writeBatch(db);
    batch.update(reqRef, {
      statusPermohonan: 'DIARSIPKAN',
      catatanSdm: clampStr(updatedReq.catatanSdm, 500),
      tanggalDiarsipkan: clampStr(updatedReq.tanggalDiarsipkan, 40),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  } catch (err: any) {
    console.error('Firestore archive failed:', err?.message || err);
    return { ok: false, error: err?.message };
  }
}

export async function deleteLeaveRequestFromFirestore(
  idPermohonan: string
): Promise<{ ok: boolean; error?: string }> {
  const docId = sanitizeDocId(idPermohonan, 'REQ');
  try {
    const [approvalsSnap, notifSnap] = await Promise.all([
      getDocs(query(collection(db, 'leave_requests', docId, 'approvals'), limit(50))).catch(
        () => null
      ),
      getDocs(
        query(collection(db, 'notifications'), where('idPermohonanTerkait', '==', docId), limit(50))
      ).catch(() => null),
    ]);

    const batch = writeBatch(db);
    approvalsSnap?.forEach((d) => batch.delete(d.ref));
    notifSnap?.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'leave_requests', docId));
    await batch.commit();
    return { ok: true };
  } catch (err: any) {
    console.error('Firestore deleteLeaveRequest failed:', err?.message || err);
    return { ok: false, error: err?.message || 'Gagal menghapus dokumen di Firestore.' };
  }
}

// =============================================================================
// ADMIN SDM 1-CLICK MIGRATION: GOOGLE SPREADSHEET -> FIRESTORE
// =============================================================================
export interface MigrationResult {
  ok: boolean;
  employees: number;
  policies: number;
  requests: number;
  approvals: number;
  message: string;
}

export async function migrateStoreToFirestore(
  store: FullDatabaseStore,
  user: User
): Promise<MigrationResult> {
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    const userByEmpId = new Map(store.USERS.map((u) => [u.idPegawai, u]));

    // 1. Employees -> /employee_directory/{empId} + /employees_private/{empId}
    let employeeCount = 0;
    for (const emp of store.MASTER_PEGAWAI || []) {
      const empId = sanitizeDocId(emp.idPegawai || emp.nip, 'PEG');
      const linkedUser = userByEmpId.get(emp.idPegawai) || userByEmpId.get(emp.nip);
      const normRole = normalizeUserRole(linkedUser?.role || emp.jabatan);

      const dirPayload = {
        idPegawai: empId,
        namaLengkap: clampNonEmptyStr(emp.namaLengkap, 2, 160, 'Pegawai'),
        bidang: clampStr(emp.bidang, 120),
        bagian: clampStr(emp.bagian, 120),
        jabatan: clampStr(emp.jabatan, 160),
        unit: clampStr(emp.unit, 120),
        idAtasanLangsung: clampStr(emp.idAtasanLangsung, 64),
        idMudirUnit: clampStr(emp.idMudirUnit, 64),
        statusAktif: normalizeAccountStatus(emp.statusAktif),
        updatedAt: serverTimestamp(),
      };

      const privPayload = {
        idPegawai: empId,
        nip: clampStr(emp.nip || empId, 64),
        email: normalizeEmail(emp.email || linkedUser?.email || ''),
        nomorTelepon: clampStr(emp.nomorTelepon, 40),
        jenisKelamin: normalizeJenisKelamin(emp.jenisKelamin),
        statusKepegawaian: clampStr(emp.statusKepegawaian || 'Pegawai Tetap', 60),
        role: ALLOWED_ROLES.has(normRole) ? normRole : 'PEGAWAI',
        statusAkun: normalizeAccountStatus(linkedUser?.statusAkun || emp.statusAktif),
        ownerUid: '',
        updatedAt: serverTimestamp(),
      };

      ops.push((batch) => {
        batch.set(doc(db, 'employee_directory', empId), dirPayload);
        batch.set(doc(db, 'employees_private', empId), privPayload);
      });
      employeeCount++;
    }

    // 2. Leave Policies -> /leave_policies/{policyId}
    let policyCount = 0;
    for (const pol of store.KETENTUAN_IZIN_CUTI || []) {
      const polId = sanitizeDocId(pol.idKategori, 'KAT');
      const polPayload = {
        idKategori: polId,
        namaKeperluan: clampNonEmptyStr(pol.namaKeperluan, 2, 200, 'Keperluan'),
        durasi: clampStr(pol.durasi, 100),
        minimalPengajuan: clampStr(pol.minimalPengajuan, 100),
        keterangan: clampStr(pol.keterangan, 500),
        statusAktif: normalizeAccountStatus(pol.statusAktif),
        updatedAt: serverTimestamp(),
      };
      ops.push((batch) => {
        batch.set(doc(db, 'leave_policies', polId), polPayload);
      });
      policyCount++;
    }

    // 3. Check existing leave_requests so we preserve createdAt on update and set it on create
    const existingReqSnaps = await getDocs(query(collection(db, 'leave_requests'), limit(300)));
    const existingReqIds = new Set<string>();
    existingReqSnaps.forEach((d) => existingReqIds.add(d.id));

    let requestCount = 0;
    const validReqDocIds = new Set<string>();
    for (const req of store.PERMOHONAN || []) {
      const docId = sanitizeDocId(req.idPermohonan, 'REQ');
      validReqDocIds.add(docId);
      const payload = buildFirestoreLeaveRequestPayload(req, store, user.uid);
      if (existingReqIds.has(docId)) {
        const { idPermohonan: _id, ...updatable } = payload;
        void _id;
        ops.push((batch) => {
          batch.update(doc(db, 'leave_requests', docId), {
            ...updatable,
            updatedAt: serverTimestamp(),
          });
        });
      } else {
        ops.push((batch) => {
          batch.set(doc(db, 'leave_requests', docId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      }
      requestCount++;
    }

    // Commit Employees + Policies + Leave Requests first so parent leave_requests exist for subcollection approvals
    const CHUNK_SIZE = 180; // each employee op writes 2 docs (360 docs max < 500 Firestore batch limit)
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const slice = ops.slice(i, i + CHUNK_SIZE);
      slice.forEach((fn) => fn(batch));
      await batch.commit();
    }

    // 4. Sync Approval subcollection records for valid requests (create-only for new approval IDs)
    let approvalCount = 0;
    const aprOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const apr of store.PERSETUJUAN || []) {
      const reqDocId = sanitizeDocId(apr.idPermohonan, 'REQ');
      if (!validReqDocIds.has(reqDocId)) continue;
      const aprPayload = buildFirestoreApprovalPayload(
        apr,
        reqDocId,
        user.uid,
        apr.emailPenyetuju || user.email || ''
      );
      aprOps.push((batch) => {
        batch.set(
          doc(db, 'leave_requests', reqDocId, 'approvals', aprPayload.idPersetujuan),
          aprPayload
        );
      });
      approvalCount++;
    }

    for (let i = 0; i < aprOps.length; i += 350) {
      const batch = writeBatch(db);
      aprOps.slice(i, i + 350).forEach((fn) => fn(batch));
      try {
        await batch.commit();
      } catch (aprErr: any) {
        // Ignore re-migration collision on existing approval docs
        console.warn('Approval subcollection batch notice:', aprErr?.message || aprErr);
      }
    }

    return {
      ok: true,
      employees: employeeCount,
      policies: policyCount,
      requests: requestCount,
      approvals: approvalCount,
      message: `Alhamdulillah, ${employeeCount} pegawai, ${policyCount} ketentuan, dan ${requestCount} permohonan berhasil disinkronkan ke Firebase Firestore.`,
    };
  } catch (err: any) {
    console.error('Migration to Firestore failed:', err);
    return {
      ok: false,
      employees: 0,
      policies: 0,
      requests: 0,
      approvals: 0,
      message: `Gagal migrasi ke Firestore: ${err?.message || 'Periksa login Google Admin SDM.'}`,
    };
  }
}
