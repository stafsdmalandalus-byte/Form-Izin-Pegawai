import React, { useState, useEffect, useMemo } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  LeaveRequest,
  UserAccount,
} from './types';
import {
  FullDatabaseStore,
  getNextUniqueUserId,
  getTimestamp,
  getVisibleLeaveRequests,
  hashPassword,
  hydrateRequestsWithApprovals,
  isRequestOwnedByUser,
  loadDatabase,
  mergeLeaveRequests,
  normalizeAccountStatus,
  normalizeUserRole,
  persistToLocalStorageFast,
  recordActivity,
  removeLeaveRequestFromStore,
  saveDatabase,
  saveDatabaseAsync,
  syncFromServerStore,
  syncPullFromGasSpreadsheet,
} from './services/databaseService';
import {
  auth,
  isBootstrapAdminEmail,
  signInWithGooglePopup,
  signOutFirebase,
} from './firebase';
import {
  checkIsFirebaseAdmin,
  deleteLeaveRequestFromFirestore,
  type FirestoreSyncStats,
  loadFirestoreSnapshotForUser,
  migrateStoreToFirestore,
  subscribeToLiveLeaveRequests,
} from './services/firestoreSyncService';
import { decodeLeaveRequestFromUrl } from './utils/messageShareHelper';
import { DashboardView } from './components/DashboardView';
import { LeaveRequestFormView } from './components/LeaveRequestFormView';
import { ApprovalWorkflowView } from './components/ApprovalWorkflowView';
import { MasterDataPegawaiView } from './components/MasterDataPegawaiView';
import { ArchiveReportsPoliciesView } from './components/ArchiveReportsPoliciesView';
import { SystemDatabaseBackendView } from './components/SystemDatabaseBackendView';
import { OfficialFormModal } from './components/OfficialFormModal';
import {
  FullscreenButton,
  OfflineIndicator,
  PWAInstallButton,
  PWAInstallPromptBanner,
} from './components/PWAInstallUI';
import { AL_ANDALUS_LOGO_PATH } from './utils/pdfGenerator';
import { RoleTag } from './utils/uiHelpers';
import {
  LayoutDashboard,
  FilePlus2,
  CheckSquare,
  Users,
  Archive,
  FileBarChart2,
  BookOpen,
  Bell,
  Database,
  LogOut,
  Menu,
  X,
  Lock,
  ShieldCheck,
  CheckCheck,
  Search,
  Clock,
  LogIn,
  Eye,
  EyeOff,
  CheckCircle2,
  Loader2,
  KeyRound,
  RefreshCw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';

type ActiveMenu =
  | 'dashboard'
  | 'permohonan_baru'
  | 'persetujuan'
  | 'master_pegawai'
  | 'ketentuan'
  | 'arsip'
  | 'laporan'
  | 'notifikasi'
  | 'database_backend';

function getInitials(name: string): string {
  const parts = name
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function formatWibClock(date: Date): string {
  try {
    const formatter = new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
    return `${formatter.format(date).replace(/:/g, '.')} WIB`;
  } catch {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    const s = String(date.getSeconds()).padStart(2, '0');
    return `${h}.${m}.${s} WIB`;
  }
}

const SESSION_STORAGE_KEY = 'SIM_SDM_ALANDALUS_SESSION_V1';

function loadSavedSession(users: UserAccount[]): { user: UserAccount; isAdminSdm: boolean } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { userId?: string; idPegawai?: string; isAdminSdm?: boolean };
    if (!parsed || (!parsed.userId && !parsed.idPegawai)) return null;
    const found = users.find(
      (u) =>
        normalizeAccountStatus(u.statusAkun) === 'Aktif' &&
        ((parsed.userId && u.userId === parsed.userId) ||
          (parsed.idPegawai && u.idPegawai === parsed.idPegawai))
    );
    if (!found) return null;
    const normalizedUser: UserAccount = {
      ...found,
      role: normalizeUserRole(found.role),
      statusAkun: normalizeAccountStatus(found.statusAkun),
    };
    return {
      user: normalizedUser,
      isAdminSdm:
        Boolean(parsed.isAdminSdm) ||
        normalizedUser.role === 'ADMIN SDM' ||
        normalizedUser.role === 'SUPER ADMIN',
    };
  } catch {
    return null;
  }
}

function saveUserSession(user: UserAccount | null, isAdminSdm: boolean) {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({
          userId: user.userId,
          idPegawai: user.idPegawai,
          isAdminSdm,
        })
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

export function App() {
  const [store, setStore] = useState<FullDatabaseStore>(() => {
    const initial = loadDatabase();
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const decodedFromUrl = decodeLeaveRequestFromUrl(params.get('d'));
      if (decodedFromUrl) {
        initial.PERMOHONAN = mergeLeaveRequests(initial.PERMOHONAN || [], [decodedFromUrl]);
        saveDatabase(initial, { skipCloudPush: true });
      }
    }
    return initial;
  });

  // Tautan Cepat Persetujuan 1-Klik dari WhatsApp (?req=REQ-...&d=...)
  const [deepLinkReqId, setDeepLinkReqId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const reqParam = params.get('req');
    if (reqParam) return reqParam;
    const decoded = decodeLeaveRequestFromUrl(params.get('d'));
    return decoded?.idPermohonan || null;
  });

  const initialSession = useMemo(() => loadSavedSession(store.USERS), []);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(
    () => initialSession?.user || null
  );
  const [isAdminSdmSession, setIsAdminSdmSession] = useState<boolean>(
    () => initialSession?.isAdminSdm || false
  );

  const [activeMenu, setActiveMenu] = useState<ActiveMenu>(() =>
    deepLinkReqId && initialSession?.user ? 'persetujuan' : 'dashboard'
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [previewPdfRequest, setPreviewPdfRequest] = useState<LeaveRequest | null>(null);
  const [editingRequest, setEditingRequest] = useState<LeaveRequest | null>(null);
  const [deleteTargetRequest, setDeleteTargetRequest] = useState<LeaveRequest | null>(null);
  const [isDeletingRequest, setIsDeletingRequest] = useState(false);
  const [deleteFeedback, setDeleteFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // State Modal Ubah Password Mandiri oleh Pegawai
  const [showChangePassModal, setShowChangePassModal] = useState(false);
  const [oldPassInput, setOldPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [changePassMsg, setChangePassMsg] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Jam WIB Live di Halaman Depan
  const [wibTime, setWibTime] = useState<string>(() => formatWibClock(new Date()));

  // Login Screen Form States (1. Ketik Nama Pegawai -> muncul Nama & Jabatan dari MASTER_PEGAWAI, 2. Password Tanggal Lahir ddmmyyyy)
  const [loginNameQuery, setLoginNameQuery] = useState('');
  const [selectedLoginEmployeeId, setSelectedLoginEmployeeId] = useState<string>('');
  const [showNameDropdown, setShowNameDropdown] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(0);
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setWibTime(formatWibClock(new Date()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const [isSyncingData, setIsSyncingData] = useState(false);
  const [isInitialSyncDone, setIsInitialSyncDone] = useState(false);

  // Firebase Auth Readiness Gate & Real-Time Firestore State
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isFirebaseAdmin, setIsFirebaseAdmin] = useState(false);
  const [firestoreStats, setFirestoreStats] = useState<FirestoreSyncStats | null>(null);
  const [isGoogleLoggingIn, setIsGoogleLoggingIn] = useState(false);
  const autoMigratedRef = React.useRef(false);
  const lastServerSyncAtRef = React.useRef<number>(0);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  // Simpan ringan ke localStorage (O(1) skip jika referensi state sama) tanpa memicu push berulang
  useEffect(() => {
    persistToLocalStorageFast(store);
  }, [store]);

  // Fungsi sinkronisasi terpusat cepat: menarik snapshot terbaru dari memory cache /api/store (<50ms, gzip)
  const refreshLatestData = React.useCallback(async (forceRefresh = false) => {
    const now = Date.now();
    if (!forceRefresh && lastServerSyncAtRef.current > 0 && now - lastServerSyncAtRef.current < 5000) {
      return;
    }
    lastServerSyncAtRef.current = now;
    setIsSyncingData(true);
    try {
      const serverMerged = await syncFromServerStore(forceRefresh);
      if (serverMerged) {
        setStore(serverMerged);
      }
      const latestLocal = serverMerged || loadDatabase();
      const gasUrl = latestLocal.status?.gasWebAppUrl;
      const onlyBootstrap = latestLocal.MASTER_PEGAWAI.length <= 1;
      if (
        gasUrl &&
        gasUrl.startsWith('https://script.google.com/') &&
        (!serverMerged || onlyBootstrap)
      ) {
        if (forceRefresh) {
          const res = await syncPullFromGasSpreadsheet(gasUrl);
          if (res.ok) {
            setStore(res.store);
          }
        } else {
          // Tarik di latar belakang agar tampilan tetap instan merespons
          syncPullFromGasSpreadsheet(gasUrl).then((res) => {
            if (res.ok) setStore(res.store);
          });
        }
      }
    } finally {
      setIsSyncingData(false);
      setIsInitialSyncDone(true);
    }
  }, []);

  // Jika sesi tersimpan sebelumnya belum ketemu saat boot awal (sebelum data USERS ditarik dari Supabase), pulihkan otomatis setelah USERS tiba
  useEffect(() => {
    if (!currentUser && store.USERS.length > 0) {
      const restored = loadSavedSession(store.USERS);
      if (restored) {
        setCurrentUser(restored.user);
        setIsAdminSdmSession(restored.isAdminSdm);
        if (deepLinkReqId) {
          setActiveMenu('persetujuan');
        }
      }
    }
  }, [store.USERS, currentUser, deepLinkReqId]);

  const syncFirestoreSnapshot = React.useCallback(
    async (user: User, adminFlag: boolean, baseStore?: FullDatabaseStore) => {
      try {
        const snapshotBase = baseStore || loadDatabase();
        const { store: mergedStore, stats } = await loadFirestoreSnapshotForUser(
          user,
          adminFlag,
          snapshotBase
        );
        setStore(mergedStore);
        setFirestoreStats(stats);

        // Jika Admin SDM login Google pertama kali & koleksi Firestore masih kosong, migrasi otomatis 1 kali
        if (adminFlag && stats.needsMigration && !autoMigratedRef.current) {
          autoMigratedRef.current = true;
          const migRes = await migrateStoreToFirestore(mergedStore, user);
          if (migRes.ok) {
            const refreshed = await loadFirestoreSnapshotForUser(user, adminFlag, mergedStore);
            setStore(refreshed.store);
            setFirestoreStats(refreshed.stats);
          }
        }
      } catch (err) {
        console.warn('Firestore snapshot load notice:', err);
      }
    },
    []
  );

  // Jalankan sinkronisasi & real-time listener Firestore HANYA setelah Auth Readiness Gate siap
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setIsFirebaseAdmin(false);
      setFirestoreStats(null);
      return;
    }

    let cancelled = false;
    let unsubLive: (() => void) | null = null;

    (async () => {
      const adminFlag = await checkIsFirebaseAdmin(firebaseUser);
      if (cancelled) return;
      setIsFirebaseAdmin(adminFlag);
      await syncFirestoreSnapshot(firebaseUser, adminFlag);
      if (cancelled) return;

      unsubLive = subscribeToLiveLeaveRequests(
        firebaseUser,
        adminFlag,
        (liveRequests, removedIds) => {
          if (cancelled) return;
          setStore((prev) => {
            const removedSet = new Set<string>([
              ...(prev.deletedRequestIds || []),
              ...(removedIds || []),
            ]);
            const basePermohonan = prev.PERMOHONAN.filter(
              (r) => !removedSet.has(r.idPermohonan)
            );
            const filteredLive = liveRequests.filter(
              (r) => !removedSet.has(r.idPermohonan)
            );
            const mergedReqs = hydrateRequestsWithApprovals(
              mergeLeaveRequests(basePermohonan, filteredLive),
              prev.PERSETUJUAN
            );
            const nextPersetujuan =
              removedSet.size > 0
                ? prev.PERSETUJUAN.filter((p) => !removedSet.has(p.idPermohonan))
                : prev.PERSETUJUAN;
            const nextArsip =
              removedSet.size > 0
                ? prev.ARSIP_DOKUMEN.filter((a) => !removedSet.has(a.idPermohonan))
                : prev.ARSIP_DOKUMEN;
            const nextNotif =
              removedSet.size > 0
                ? prev.NOTIFIKASI.filter((n) => !removedSet.has(n.idPermohonan))
                : prev.NOTIFIKASI;

            return {
              ...prev,
              deletedRequestIds: Array.from(removedSet).slice(-500),
              status: {
                ...prev.status,
                connectionMode: 'FIRESTORE_HYBRID',
              },
              PERMOHONAN: mergedReqs,
              PERSETUJUAN: nextPersetujuan,
              ARSIP_DOKUMEN: nextArsip,
              NOTIFIKASI: nextNotif,
            };
          });
        }
      );
    })();

    return () => {
      cancelled = true;
      if (unsubLive) unsubLive();
    };
  }, [authReady, firebaseUser, syncFirestoreSnapshot]);

  // Tarik otomatis saat aplikasi dibuka; jika Firestore live sudah aktif, tidak perlu polling 25 detik
  useEffect(() => {
    refreshLatestData();
    const handleFocus = () => {
      if (!firebaseUser) {
        refreshLatestData();
      }
    };
    window.addEventListener('focus', handleFocus);
    const pollInterval = setInterval(() => {
      if (document.visibilityState === 'visible' && !firebaseUser) {
        refreshLatestData();
      }
    }, 25000);
    return () => {
      window.removeEventListener('focus', handleFocus);
      clearInterval(pollInterval);
    };
  }, [refreshLatestData, firebaseUser]);

  // Pencarian langsung (live autocomplete) dari Daftar Pegawai (MASTER_PEGAWAI)
  const matchingEmployees = useMemo(() => {
    const q = loginNameQuery.trim().toLowerCase();
    const activeEmployees = store.MASTER_PEGAWAI.filter(
      (e) => normalizeAccountStatus(e.statusAktif) === 'Aktif'
    );
    if (!q) return [];
    return activeEmployees.filter(
      (e) =>
        String(e.namaLengkap || '').toLowerCase().includes(q) ||
        String(e.jabatan || '').toLowerCase().includes(q)
    );
  }, [store.MASTER_PEGAWAI, loginNameQuery]);

  // Pegawai yang sedang terpilih di form Login (dari klik dropdown, kecocokan persis, atau hasil tunggal pencarian)
  const selectedLoginEmployee = useMemo(() => {
    if (selectedLoginEmployeeId) {
      const byId = store.MASTER_PEGAWAI.find((e) => e.idPegawai === selectedLoginEmployeeId);
      if (byId) return byId;
    }
    const q = loginNameQuery.trim().toLowerCase();
    if (!q) return null;
    const exact = store.MASTER_PEGAWAI.find(
      (e) =>
        normalizeAccountStatus(e.statusAktif) === 'Aktif' &&
        String(e.namaLengkap || '').trim().toLowerCase() === q
    );
    if (exact) return exact;
    if (matchingEmployees.length === 1) {
      return matchingEmployees[0];
    }
    return null;
  }, [store.MASTER_PEGAWAI, selectedLoginEmployeeId, loginNameQuery, matchingEmployees]);

  const unreadNotifCount = useMemo(() => {
    if (!currentUser) return 0;
    return store.NOTIFIKASI.filter(
      (n) =>
        (n.userId === currentUser.userId ||
          n.emailPenerima.toLowerCase() === currentUser.email.toLowerCase()) &&
        n.statusDibaca === 'BELUM DIBACA'
    ).length;
  }, [store.NOTIFIKASI, currentUser]);

  const pendingApprovalCount = useMemo(() => {
    if (!currentUser) return 0;
    if (normalizeAccountStatus(currentUser.statusAkun) !== 'Aktif') return 0;
    const actorRole = normalizeUserRole(currentUser.role);
    const visible = getVisibleLeaveRequests(store, currentUser);
    return visible.filter((req) => {
      const isMine = isRequestOwnedByUser(req, currentUser, store);
      if (req.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN') {
        return (
          actorRole === 'ATASAN LANGSUNG' ||
          actorRole === 'MUDIR UNIT' ||
          actorRole === 'ADMIN SDM' ||
          actorRole === 'SUPER ADMIN' ||
          !isMine
        );
      }
      if (req.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR') {
        return (
          actorRole === 'MUDIR UNIT' ||
          actorRole === 'ADMIN SDM' ||
          actorRole === 'SUPER ADMIN' ||
          !isMine
        );
      }
      return false;
    }).length;
  }, [store, currentUser]);

  const myNotifications = useMemo(() => {
    if (!currentUser) return [];
    const role = normalizeUserRole(currentUser.role);
    return store.NOTIFIKASI.filter(
      (n) =>
        n.userId === currentUser.userId ||
        n.emailPenerima.toLowerCase() === currentUser.email.toLowerCase() ||
        role === 'ADMIN SDM' ||
        role === 'SUPER ADMIN'
    );
  }, [store.NOTIFIKASI, currentUser]);

  const verifyEmployeeCredentials = (
    activeStore: FullDatabaseStore,
    qName: string,
    empId: string,
    cleanPass: string
  ) => {
    // Cari pegawai berdasarkan ID yang dipilih, nama persis, atau kandidat pertama yang cocok
    let targetEmployee =
      activeStore.MASTER_PEGAWAI.find(
        (emp) =>
          (empId && emp.idPegawai === empId) ||
          emp.namaLengkap.trim().toLowerCase() === qName
      ) || null;

    if (!targetEmployee && qName.length >= 2) {
      const candidates = activeStore.MASTER_PEGAWAI.filter(
        (emp) =>
          emp.statusAktif === 'Aktif' &&
          emp.namaLengkap.toLowerCase().includes(qName)
      );
      if (candidates.length === 1) {
        targetEmployee = candidates[0];
      } else if (candidates.length > 1) {
        // Coba cek apakah salah satu kandidat cocok password-nya
        for (const cand of candidates) {
          const check = checkPasswordForEmployee(activeStore, cand, cleanPass);
          if (check.matched) {
            targetEmployee = cand;
            break;
          }
        }
        if (!targetEmployee) {
          targetEmployee = candidates[0];
        }
      }
    }

    if (!targetEmployee) {
      return {
        ok: false as const,
        reason: 'NOT_FOUND' as const,
        message:
          'Nama pegawai tidak ditemukan. Ketik nama Anda lalu pilih dari daftar saran yang muncul.',
      };
    }

    if (targetEmployee.statusAktif !== 'Aktif') {
      return {
        ok: false as const,
        reason: 'INACTIVE' as const,
        message: 'Status kepegawaian Anda Nonaktif. Silakan hubungi bagian SDM.',
      };
    }

    const passCheck = checkPasswordForEmployee(activeStore, targetEmployee, cleanPass);
    if (!passCheck.matched) {
      return {
        ok: false as const,
        reason: 'WRONG_PASSWORD' as const,
        targetEmployee,
        message: `Password untuk "${targetEmployee.namaLengkap}" tidak sesuai. Gunakan tanggal lahir (ddmmyyyy) atau password terbaru dari Admin SDM.`,
      };
    }

    return {
      ok: true as const,
      targetEmployee,
      matchedUser: passCheck.matchedUser,
      paddedInput: passCheck.paddedInput,
      paddedInputHash: passCheck.paddedInputHash,
    };
  };

  const checkPasswordForEmployee = (
    activeStore: FullDatabaseStore,
    targetEmployee: FullDatabaseStore['MASTER_PEGAWAI'][number],
    cleanPass: string
  ) => {
    const matchedUser = activeStore.USERS.find(
      (u) =>
        u.idPegawai === targetEmployee.idPegawai ||
        u.idPegawai === targetEmployee.nip ||
        u.namaPengguna.trim().toLowerCase() === targetEmployee.namaLengkap.trim().toLowerCase() ||
        (targetEmployee.email &&
          u.email.trim().toLowerCase() === targetEmployee.email.trim().toLowerCase())
    );

    const paddedInput = /^\d{7}$/.test(cleanPass) ? '0' + cleanPass : cleanPass;
    const inputHash = hashPassword(cleanPass);
    const paddedInputHash = hashPassword(paddedInput);

    const empBirthDate = (targetEmployee.tanggalLahir || '').replace(/^'+/, '').trim();
    const userPlainPass = (matchedUser?.passwordPlain || '').replace(/^'+/, '').trim();

    const isBirthMatch =
      empBirthDate !== '' && (cleanPass === empBirthDate || paddedInput === empBirthDate);
    const isPlainMatch =
      userPlainPass !== '' && (cleanPass === userPlainPass || paddedInput === userPlainPass);
    const isHashMatch = matchedUser?.passwordHash
      ? matchedUser.passwordHash === inputHash ||
        matchedUser.passwordHash === paddedInputHash ||
        matchedUser.passwordHash.replace(/^'+/, '') === cleanPass ||
        matchedUser.passwordHash.replace(/^'+/, '') === paddedInput
      : false;

    return {
      matched: isBirthMatch || isPlainMatch || isHashMatch,
      matchedUser,
      paddedInput,
      paddedInputHash,
    };
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    const qName = loginNameQuery.trim().toLowerCase();
    if (!qName && !selectedLoginEmployeeId) {
      setLoginError('Silakan ketik dan pilih Nama Pegawai terlebih dahulu.');
      return;
    }

    const cleanPass = loginPassword.trim();
    if (!cleanPass) {
      setLoginError('Silakan masukkan Password / Tanggal Lahir (ddmmyyyy) terlebih dahulu.');
      return;
    }

    setIsLoggingIn(true);

    try {
      let activeStore = store;
      // 1. Cek secara instan di data lokal terlebih dahulu agar respons login cepat (<50ms)
      let verification = verifyEmployeeCredentials(
        activeStore,
        qName,
        selectedLoginEmployeeId,
        cleanPass
      );

      // 2. Jika gagal di lokal (misal baru ganti password di Google Spreadsheet), tarik cepat dari Spreadsheet (batas waktu 2.5 detik)
      const gasUrl = store.status?.gasWebAppUrl;
      if (!verification.ok && gasUrl && gasUrl.startsWith('https://script.google.com/')) {
        const pullWithTimeout = Promise.race([
          syncPullFromGasSpreadsheet(gasUrl),
          new Promise<{ ok: false; store: FullDatabaseStore; message: string }>((resolve) =>
            setTimeout(
              () => resolve({ ok: false, store: activeStore, message: 'Timeout' }),
              2500
            )
          ),
        ]);
        const pulled = await pullWithTimeout;
        if (pulled.ok) {
          activeStore = pulled.store;
          setStore(pulled.store);
          verification = verifyEmployeeCredentials(
            activeStore,
            qName,
            selectedLoginEmployeeId,
            cleanPass
          );
        }
      } else {
        // Sinkronisasi cepat dari cache server di latar belakang tanpa memanggil GAS penuh saat login
        syncFromServerStore(false).then((srvStore) => {
          if (srvStore) setStore(srvStore);
        });
      }

      if (!verification.ok) {
        setLoginError(verification.message);
        setIsLoggingIn(false);
        return;
      }

      const { targetEmployee, matchedUser, paddedInput, paddedInputHash } = verification;
      const ts = getTimestamp();
      const updatedStore = { ...activeStore };

      let activeUserAccount: UserAccount;
      if (matchedUser) {
        activeUserAccount = {
          ...matchedUser,
          idPegawai: targetEmployee.idPegawai,
          namaPengguna: targetEmployee.namaLengkap,
          role: normalizeUserRole(matchedUser.role || targetEmployee.jabatan),
          statusAkun: normalizeAccountStatus(matchedUser.statusAkun),
          terakhirLogin: ts,
        };
        updatedStore.USERS = updatedStore.USERS.map((u) =>
          u.userId === matchedUser.userId ? activeUserAccount : u
        );
      } else {
        activeUserAccount = {
          userId: getNextUniqueUserId(updatedStore.USERS),
          idPegawai: targetEmployee.idPegawai,
          namaPengguna: targetEmployee.namaLengkap,
          email: targetEmployee.email || `${targetEmployee.nip}@alandalus.sch.id`,
          passwordPlain: paddedInput,
          passwordHash: paddedInputHash,
          role: normalizeUserRole(targetEmployee.jabatan),
          unit: targetEmployee.unit,
          idAtasan: targetEmployee.idAtasanLangsung || '-',
          idMudir: targetEmployee.idMudirUnit || '-',
          statusAkun: 'Aktif',
          tanggalDibuat: ts,
          terakhirLogin: ts,
        };
        updatedStore.USERS = [...updatedStore.USERS, activeUserAccount];
      }

      recordActivity(
        updatedStore,
        activeUserAccount,
        'LOGIN_BERHASIL',
        'AUTH',
        targetEmployee.nip,
        `Pegawai ${targetEmployee.namaLengkap} (${activeUserAccount.role}) berhasil login.`
      );

      saveDatabase(updatedStore, { skipCloudPush: true });
      setStore(updatedStore);
      const normRole = normalizeUserRole(activeUserAccount.role);
      const isAdmin = normRole === 'ADMIN SDM' || normRole === 'SUPER ADMIN';
      setCurrentUser({ ...activeUserAccount, role: normRole });
      setIsAdminSdmSession(isAdmin);
      saveUserSession(activeUserAccount, isAdmin);
      setLoginPassword('');
      setShowNameDropdown(false);
      // Jika login dari tautan cepat WhatsApp (?req=...), langsung buka menu Persetujuan & fokus suratnya
      if (deepLinkReqId) {
        setActiveMenu('persetujuan');
      } else {
        setActiveMenu('dashboard');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Login Cepat 1-Klik dengan Akun Google (mengaktifkan mode Real-Time Firebase Firestore)
  const handleGoogleSignIn = async (connectOnlyForCurrentSession = false) => {
    setLoginError(null);
    setIsGoogleLoggingIn(true);
    try {
      const gUser = await signInWithGooglePopup();
      const gEmail = String(gUser.email || '').trim().toLowerCase();
      if (!gEmail || !gUser.emailVerified) {
        await signOutFirebase().catch(() => {});
        setLoginError('Akun Google belum terverifikasi. Gunakan email Google aktif Anda.');
        return;
      }

      if (connectOnlyForCurrentSession && currentUser) {
        const adminFlag = await checkIsFirebaseAdmin(gUser);
        setIsFirebaseAdmin(adminFlag);
        await syncFirestoreSnapshot(gUser, adminFlag, store);
        return;
      }

      let activeStore = store;
      if (activeStore.MASTER_PEGAWAI.length <= 1) {
        const pulled = await syncFromServerStore(true);
        if (pulled) {
          activeStore = pulled;
          setStore(pulled);
        }
      }

      const matchedEmp = activeStore.MASTER_PEGAWAI.find(
        (e) => String(e.email || '').trim().toLowerCase() === gEmail
      );
      const matchedUser = activeStore.USERS.find(
        (u) =>
          String(u.email || '').trim().toLowerCase() === gEmail ||
          (matchedEmp && u.idPegawai === matchedEmp.idPegawai)
      );

      const isBootstrapAdmin = isBootstrapAdminEmail(gEmail);

      if (!matchedEmp && !matchedUser && !isBootstrapAdmin) {
        await signOutFirebase().catch(() => {});
        setLoginError(
          `Email Google "${gEmail}" belum terdaftar di Data Pegawai Pesantren Al-Andalus. Gunakan login Nama & Tanggal Lahir atau hubungi Admin SDM.`
        );
        return;
      }

      if (matchedEmp && normalizeAccountStatus(matchedEmp.statusAktif) !== 'Aktif') {
        await signOutFirebase().catch(() => {});
        setLoginError('Status kepegawaian Anda Nonaktif. Silakan hubungi bagian SDM.');
        return;
      }

      const ts = getTimestamp();
      const updatedStore = { ...activeStore };
      let activeUserAccount: UserAccount;

      if (matchedUser) {
        activeUserAccount = {
          ...matchedUser,
          email: gEmail,
          namaPengguna: matchedEmp?.namaLengkap || matchedUser.namaPengguna,
          role: isBootstrapAdmin
            ? 'ADMIN SDM'
            : normalizeUserRole(matchedUser.role || matchedEmp?.jabatan),
          statusAkun: 'Aktif',
          terakhirLogin: ts,
        };
        updatedStore.USERS = updatedStore.USERS.map((u) =>
          u.userId === matchedUser.userId ? activeUserAccount : u
        );
      } else {
        activeUserAccount = {
          userId: getNextUniqueUserId(updatedStore.USERS),
          idPegawai: matchedEmp?.idPegawai || '20261110001',
          namaPengguna: matchedEmp?.namaLengkap || gUser.displayName || 'Staf SDM & Penjaminan Mutu',
          email: gEmail,
          role: isBootstrapAdmin ? 'ADMIN SDM' : normalizeUserRole(matchedEmp?.jabatan),
          unit: matchedEmp?.unit || 'Kantor Pusat Al-Andalus',
          idAtasan: matchedEmp?.idAtasanLangsung || '-',
          idMudir: matchedEmp?.idMudirUnit || '-',
          statusAkun: 'Aktif',
          tanggalDibuat: ts,
          terakhirLogin: ts,
        };
        updatedStore.USERS = [...updatedStore.USERS, activeUserAccount];
      }

      recordActivity(
        updatedStore,
        activeUserAccount,
        'LOGIN_GOOGLE_FIRESTORE',
        'AUTH',
        activeUserAccount.idPegawai,
        `Pegawai ${activeUserAccount.namaPengguna} (${activeUserAccount.role}) masuk dengan Google (Real-Time Firestore).`
      );

      saveDatabase(updatedStore, { skipCloudPush: true });
      setStore(updatedStore);
      const normRole = normalizeUserRole(activeUserAccount.role);
      const isAdmin = normRole === 'ADMIN SDM' || normRole === 'SUPER ADMIN' || isBootstrapAdmin;
      setCurrentUser({ ...activeUserAccount, role: normRole });
      setIsAdminSdmSession(isAdmin);
      saveUserSession(activeUserAccount, isAdmin);

      if (deepLinkReqId) {
        setActiveMenu('persetujuan');
      } else {
        setActiveMenu('dashboard');
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setLoginError(
        'Gagal masuk dengan Google. Pastikan pop-up browser diizinkan atau gunakan login Nama & Tanggal Lahir.'
      );
    } finally {
      setIsGoogleLoggingIn(false);
    }
  };

  // Ubah Password Mandiri oleh Pegawai (Langsung tersinkron ke sheet USERS & MASTER_PEGAWAI di Google Spreadsheet)
  const handleSaveMyNewPassword = (e: React.FormEvent) => {
    e.preventDefault();
    setChangePassMsg(null);
    if (!currentUser) return;

    const cleanOld = oldPassInput.trim();
    const cleanNew = newPassInput.trim();
    const cleanConfirm = confirmPassInput.trim();

    if (!cleanOld || !cleanNew) {
      setChangePassMsg({
        type: 'error',
        text: 'Mohon isi password saat ini dan password baru.',
      });
      return;
    }

    if (cleanNew.length < 4) {
      setChangePassMsg({
        type: 'error',
        text: 'Password baru minimal terdiri dari 4 karakter/angka.',
      });
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setChangePassMsg({
        type: 'error',
        text: 'Konfirmasi password baru tidak cocok.',
      });
      return;
    }

    const linkedEmp = store.MASTER_PEGAWAI.find(
      (emp) =>
        emp.idPegawai === currentUser.idPegawai ||
        emp.nip === currentUser.idPegawai ||
        emp.namaLengkap.trim().toLowerCase() === currentUser.namaPengguna.trim().toLowerCase()
    );

    if (linkedEmp) {
      const check = checkPasswordForEmployee(store, linkedEmp, cleanOld);
      if (!check.matched) {
        setChangePassMsg({
          type: 'error',
          text: 'Password saat ini / Tanggal Lahir tidak sesuai.',
        });
        return;
      }
    }

    const newHash = hashPassword(cleanNew);
    const updatedStore: FullDatabaseStore = {
      ...store,
      USERS: store.USERS.map((u) =>
        u.userId === currentUser.userId
          ? { ...u, passwordPlain: cleanNew, passwordHash: newHash }
          : u
      ),
      MASTER_PEGAWAI: store.MASTER_PEGAWAI.map((emp) =>
        linkedEmp && emp.idPegawai === linkedEmp.idPegawai
          ? { ...emp, tanggalLahir: cleanNew }
          : emp
      ),
    };

    const updatedUser: UserAccount = {
      ...currentUser,
      passwordPlain: cleanNew,
      passwordHash: newHash,
    };

    recordActivity(
      updatedStore,
      updatedUser,
      'UBAH_PASSWORD_MANDIRI',
      'AUTH',
      updatedUser.userId,
      `Pegawai ${updatedUser.namaPengguna} memperbarui password akun secara mandiri (tersinkron ke Spreadsheet).`
    );

    saveDatabase(updatedStore);
    setStore(updatedStore);
    setCurrentUser(updatedUser);
    setOldPassInput('');
    setNewPassInput('');
    setConfirmPassInput('');
    setChangePassMsg({
      type: 'success',
      text: 'Alhamdulillah, password baru Anda berhasil disimpan dan disinkronkan ke Google Spreadsheet.',
    });
  };

  // Khusus Admin SDM: Pindah ke mode pegawai lain secara langsung tanpa perlu memasukkan Tanggal Lahir
  const handleRequestSwitchAccount = (userId: string) => {
    if (
      !currentUser ||
      (normalizeUserRole(currentUser.role) !== 'ADMIN SDM' &&
        normalizeUserRole(currentUser.role) !== 'SUPER ADMIN' &&
        !isAdminSdmSession)
    ) {
      return;
    }
    const target = store.USERS.find((u) => u.userId === userId);
    if (!target) return;
    if (target.userId === currentUser.userId) return;

    const ts = getTimestamp();
    const updatedStore = { ...store };
    updatedStore.USERS = updatedStore.USERS.map((u) =>
      u.userId === target.userId ? { ...u, terakhirLogin: ts } : u
    );

    const switchedUser: UserAccount = {
      ...target,
      role: normalizeUserRole(target.role),
      statusAkun: normalizeAccountStatus(target.statusAkun),
      terakhirLogin: ts,
    };

    recordActivity(
      updatedStore,
      switchedUser,
      'GANTI_SESI_LOGIN_ADMIN_SDM',
      'AUTH',
      switchedUser.userId,
      `Admin SDM beralih ke mode pegawai ${switchedUser.namaPengguna} (${switchedUser.role}) tanpa password.`
    );

    saveDatabase(updatedStore, { skipCloudPush: true });
    setStore(updatedStore);
    setCurrentUser(switchedUser);
    saveUserSession(switchedUser, true);
    setActiveMenu('dashboard');
  };

  const handleMarkNotificationRead = (idNotifikasi: string) => {
    const updatedStore = { ...store };
    updatedStore.NOTIFIKASI = updatedStore.NOTIFIKASI.map((n) =>
      n.idNotifikasi === idNotifikasi ? { ...n, statusDibaca: 'SUDAH DIBACA' } : n
    );
    saveDatabase(updatedStore, { skipCloudPush: true });
    setStore(updatedStore);
  };

  const handleMarkAllNotificationsRead = () => {
    if (!currentUser) return;
    const updatedStore = { ...store };
    updatedStore.NOTIFIKASI = updatedStore.NOTIFIKASI.map((n) =>
      n.userId === currentUser.userId ||
      n.emailPenerima.toLowerCase() === currentUser.email.toLowerCase()
        ? { ...n, statusDibaca: 'SUDAH DIBACA' }
        : n
    );
    saveDatabase(updatedStore, { skipCloudPush: true });
    setStore(updatedStore);
  };

  // Khusus Admin SDM: Hapus permanen pengajuan dari aplikasi, Firebase Firestore, server & Google Spreadsheet
  const handleConfirmDeleteRequest = async () => {
    if (!currentUser || !deleteTargetRequest || isDeletingRequest) return;
    const actorRole = normalizeUserRole(currentUser.role);
    if (actorRole !== 'ADMIN SDM' && actorRole !== 'SUPER ADMIN') {
      setDeleteFeedback({
        type: 'error',
        text: 'Hanya Admin SDM yang memiliki wewenang menghapus pengajuan.',
      });
      setDeleteTargetRequest(null);
      return;
    }

    const target = deleteTargetRequest;
    setIsDeletingRequest(true);
    setDeleteFeedback(null);

    try {
      const updatedStore = removeLeaveRequestFromStore(store, target, currentUser);

      // Update tampilan aplikasi segera dan bersihkan modal/editor jika sedang membuka surat yang dihapus
      setStore(updatedStore);
      if (previewPdfRequest?.idPermohonan === target.idPermohonan) {
        setPreviewPdfRequest(null);
      }
      if (editingRequest?.idPermohonan === target.idPermohonan) {
        setEditingRequest(null);
      }

      const firestorePromise =
        firebaseUser && isFirebaseAdmin
          ? deleteLeaveRequestFromFirestore(target.idPermohonan)
          : Promise.resolve({ ok: true, skipped: true } as { ok: boolean; error?: string; skipped?: boolean });

      const [fsRes, persistRes] = await Promise.all([
        firestorePromise,
        saveDatabaseAsync(updatedStore, {
          replaceAll: true,
          deletedRequestIds: [target.idPermohonan],
        }),
      ]);

      setDeleteTargetRequest(null);

      const syncedTargets: string[] = ['Aplikasi'];
      if (firebaseUser && isFirebaseAdmin && fsRes.ok) {
        syncedTargets.push('Database Firestore');
      }
      if (persistRes.serverOk) {
        syncedTargets.push('Server Database');
      }
      if (persistRes.gasOk) {
        syncedTargets.push('Google Spreadsheet');
      }

      if (!fsRes.ok && firebaseUser && isFirebaseAdmin) {
        setDeleteFeedback({
          type: 'error',
          text: `Pengajuan ${target.nomorPermohonan} (${target.namaPegawai}) dihapus dari ${syncedTargets.join(' & ')}, namun sinkronisasi Firestore terkendala: ${fsRes.error || 'izin ditolak'}.`,
        });
      } else if (
        updatedStore.status?.gasWebAppUrl &&
        updatedStore.status.gasWebAppUrl.startsWith('https://script.google.com/') &&
        !persistRes.gasOk
      ) {
        setDeleteFeedback({
          type: 'success',
          text: `Pengajuan ${target.nomorPermohonan} (${target.namaPegawai}) berhasil dihapus di ${syncedTargets.join(' & ')}. Riwayat Google Spreadsheet disinkronkan otomatis di latar belakang.`,
        });
      } else {
        setDeleteFeedback({
          type: 'success',
          text: `Pengajuan ${target.nomorPermohonan} (${target.namaPegawai}) berhasil dihapus permanen dari ${syncedTargets.join(', ')}.`,
        });
      }
    } catch (err: any) {
      setDeleteFeedback({
        type: 'error',
        text: `Gagal menghapus pengajuan ${target.nomorPermohonan}: ${err?.message || 'terjadi kesalahan jaringan.'}`,
      });
    } finally {
      setIsDeletingRequest(false);
    }
  };

  const deepLinkedRequestObj = useMemo(() => {
    if (!deepLinkReqId) return null;
    const fromStore =
      store.PERMOHONAN.find(
        (r) =>
          r.idPermohonan === deepLinkReqId || r.nomorPermohonan === deepLinkReqId
      ) || null;
    if (fromStore) return fromStore;
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      return decodeLeaveRequestFromUrl(params.get('d'));
    }
    return null;
  }, [store.PERMOHONAN, deepLinkReqId]);

  // Normalize deepLink helper (if invoked in future)
  void deepLinkedRequestObj;

  // ===========================================================================
  // TAMPILAN LOGIN MINIMALIS & RINGKAS (HP & LAPTOP)
  // ===========================================================================
  if (!currentUser) {
    const activeEmployeeCount = store.MASTER_PEGAWAI.filter(
      (e) => normalizeAccountStatus(e.statusAktif) === 'Aktif'
    ).length;
    return (
      <div className="min-h-[100dvh] bg-slate-50 flex flex-col justify-between px-4 py-8 overflow-x-hidden">
        <OfflineIndicator />
        <PWAInstallPromptBanner />
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-sm space-y-6">
            {/* Identitas Pesantren */}
            <div className="text-center space-y-2.5">
              <div className="w-14 h-14 bg-white border border-emerald-200/90 rounded-2xl mx-auto flex items-center justify-center p-2.5 shadow-[0_2px_10px_rgba(6,95,70,0.08)]">
                <img
                  src={AL_ANDALUS_LOGO_PATH}
                  alt="Logo Pesantren Islam Internasional Al-Andalus"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain select-none"
                />
              </div>
              <div>
                <h1 className="text-base sm:text-lg font-semibold text-[#0F172A] tracking-tight">
                  SIM Izin &amp; Cuti Pegawai
                </h1>
                <p className="text-xs text-[#475569] mt-0.5">
                  Pesantren Islam Internasional Al-Andalus
                </p>
              </div>
            </div>

            {/* Kartu Form Login */}
            <form
              onSubmit={handleLoginSubmit}
              className="bg-white border border-[#E2E8F0] rounded-2xl overflow-hidden shadow-[0_4px_16px_rgba(15,23,42,0.06)]"
            >
              <div className="h-1.5 bg-gradient-to-r from-[#065F46] via-emerald-600 to-[#D97706]" />
              <div className="p-6 sm:p-8 space-y-5">
              {loginError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start justify-between gap-2">
                  <span>{loginError}</span>
                  <button
                    type="button"
                    onClick={() => setLoginError(null)}
                    className="text-red-600 hover:text-red-900 shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Tombol Masuk Cepat 1-Klik dengan Google (Real-Time Firestore) */}
              <button
                type="button"
                disabled={isGoogleLoggingIn || isLoggingIn}
                onClick={() => void handleGoogleSignIn(false)}
                className="w-full min-h-[46px] py-2.5 px-4 text-sm font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-[#E2E8F0] disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
              >
                {isGoogleLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#065F46]" />
                    <span>Menghubungkan Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>Masuk Cepat dengan Google</span>
                  </>
                )}
              </button>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-[#E2E8F0]" />
                <span className="shrink mx-3 text-[11px] text-slate-400">atau</span>
                <div className="flex-grow border-t border-[#E2E8F0]" />
              </div>

              {/* Input Nama Pegawai */}
              <div className="relative">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="login-employee-name"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Nama Pegawai
                  </label>
                  {isSyncingData || !isInitialSyncDone ? (
                    <span className="inline-flex items-center gap-1 text-[11px] text-[#065F46]">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Memuat...
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => refreshLatestData(true)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#475569] hover:text-[#065F46] transition-colors"
                      title="Muat ulang daftar pegawai dari Google Spreadsheet"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>{activeEmployeeCount > 1 ? `${activeEmployeeCount} pegawai` : 'Muat ulang'}</span>
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-employee-name"
                    type="text"
                    autoComplete="off"
                    value={loginNameQuery}
                    onFocus={() => setShowNameDropdown(true)}
                    onKeyDown={(e) => {
                      if (!showNameDropdown || matchingEmployees.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setHighlightedIndex((prev) =>
                          prev + 1 < matchingEmployees.length ? prev + 1 : 0
                        );
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setHighlightedIndex((prev) =>
                          prev - 1 >= 0 ? prev - 1 : matchingEmployees.length - 1
                        );
                      } else if (e.key === 'Enter' && !selectedLoginEmployee) {
                        const chosen = matchingEmployees[highlightedIndex] || matchingEmployees[0];
                        if (chosen) {
                          e.preventDefault();
                          setLoginNameQuery(chosen.namaLengkap);
                          setSelectedLoginEmployeeId(chosen.idPegawai);
                          setShowNameDropdown(false);
                          setLoginError(null);
                        }
                      }
                    }}
                    onChange={(e) => {
                      setLoginNameQuery(e.target.value);
                      setSelectedLoginEmployeeId('');
                      setHighlightedIndex(0);
                      setShowNameDropdown(true);
                      setLoginError(null);
                    }}
                    placeholder="Ketik nama Anda..."
                    className="w-full min-h-[46px] pl-9 pr-9 py-2 text-base sm:text-sm bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#065F46] focus:border-[#065F46] transition-colors"
                  />
                  {loginNameQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setLoginNameQuery('');
                        setSelectedLoginEmployeeId('');
                        setShowNameDropdown(false);
                        setLoginError(null);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                      aria-label="Hapus nama"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Dropdown Autocomplete */}
                {showNameDropdown && loginNameQuery.trim().length > 0 && (
                  <div className="mt-1 w-full bg-white border border-[#E2E8F0] rounded-xl shadow-md max-h-56 overflow-y-auto z-30 divide-y divide-slate-100">
                    {matchingEmployees.length === 0 ? (
                      !isInitialSyncDone || isSyncingData ? (
                        <div className="p-3 text-xs text-[#475569] bg-slate-50 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#065F46] shrink-0" />
                          <span>Sedang memuat daftar pegawai dari Google Spreadsheet...</span>
                        </div>
                      ) : (
                        <div className="p-3 text-xs text-red-700 bg-red-50 flex flex-wrap items-center justify-between gap-2">
                          <span>Nama tidak ditemukan. Periksa ejaan atau muat ulang.</span>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              refreshLatestData(true);
                            }}
                            onClick={() => refreshLatestData(true)}
                            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-red-200 text-red-800 hover:bg-red-100 rounded-xl"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Muat Ulang
                          </button>
                        </div>
                      )
                    ) : (
                      matchingEmployees.map((emp, idx) => {
                        const isSelected =
                          selectedLoginEmployee?.idPegawai === emp.idPegawai ||
                          idx === highlightedIndex;
                        return (
                          <button
                            key={`${emp.idPegawai}-${idx}`}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setLoginNameQuery(emp.namaLengkap);
                              setSelectedLoginEmployeeId(emp.idPegawai);
                              setShowNameDropdown(false);
                              setLoginError(null);
                            }}
                            onClick={() => {
                              setLoginNameQuery(emp.namaLengkap);
                              setSelectedLoginEmployeeId(emp.idPegawai);
                              setShowNameDropdown(false);
                              setLoginError(null);
                            }}
                            className={`w-full text-left px-3 py-2.5 min-h-[44px] flex items-center justify-between gap-2 transition-colors ${
                              isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#0F172A] truncate">
                                {emp.namaLengkap}
                              </div>
                              <div className="text-[11px] text-[#475569] truncate">
                                {emp.jabatan}
                              </div>
                            </div>
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 ${
                                isSelected ? 'text-[#065F46]' : 'text-slate-300'
                              }`}
                            />
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {selectedLoginEmployee && !showNameDropdown && (
                  <div className="mt-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <span className="font-semibold text-emerald-950 block truncate">
                        {selectedLoginEmployee.namaLengkap}
                      </span>
                      <span className="text-[11px] text-[#065F46] block truncate">
                        {selectedLoginEmployee.jabatan}
                      </span>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-[#065F46] shrink-0" />
                  </div>
                )}
              </div>

              {/* Input Password */}
              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Password / Tanggal Lahir
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={loginPassword}
                    onFocus={() => setShowNameDropdown(false)}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      setLoginError(null);
                    }}
                    placeholder="ddmmyyyy"
                    className="w-full min-h-[46px] pl-9 pr-10 py-2 text-base sm:text-sm font-mono bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] text-[#0F172A] placeholder:text-slate-400 placeholder:font-sans focus:outline-none focus:ring-2 focus:ring-[#065F46] focus:border-[#065F46] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn}
                className="w-full min-h-[46px] py-2.5 px-4 text-sm font-semibold text-white bg-[#065F46] hover:bg-[#047857] disabled:opacity-60 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoggingIn ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Masuk</span>
                  </>
                )}
              </button>
              </div>
            </form>

            <div className="flex justify-center">
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </div>

        <footer className="text-center pt-4 text-[11px] text-slate-400">
          Pesantren Islam Internasional Al-Andalus
        </footer>
      </div>
    );
  }

  const normalizedCurrentRole = normalizeUserRole(currentUser.role);
  const isCurrentAdminSdm =
    normalizedCurrentRole === 'ADMIN SDM' || normalizedCurrentRole === 'SUPER ADMIN';
  const handleRequestDeleteLeave = isCurrentAdminSdm
    ? (req: LeaveRequest) => {
        setDeleteFeedback(null);
        setDeleteTargetRequest(req);
      }
    : undefined;

  const handleLogout = () => {
    saveUserSession(null, false);
    setIsAdminSdmSession(false);
    setCurrentUser(null);
    if (firebaseUser) {
      void signOutFirebase().catch(() => {});
    }
  };

  // Menu Navigasi dengan warna ikon pembeda per fungsi
  const navItems: {
    id: ActiveMenu;
    label: string;
    icon: React.ReactNode;
    iconTone: string;
    roles: string[];
    badge?: number;
    badgeTone?: 'amber' | 'rose';
  }[] = [
    {
      id: 'dashboard',
      label: 'Beranda',
      icon: <LayoutDashboard className="w-4 h-4" />,
      iconTone: 'text-emerald-700',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'permohonan_baru',
      label: 'Ajukan Izin / Cuti',
      icon: <FilePlus2 className="w-4 h-4" />,
      iconTone: 'text-teal-600',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'persetujuan',
      label: 'Persetujuan',
      icon: <CheckSquare className="w-4 h-4" />,
      iconTone: 'text-[#D97706]',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
      badge: pendingApprovalCount,
      badgeTone: 'amber',
    },
    {
      id: 'arsip',
      label: 'Arsip PDF',
      icon: <Archive className="w-4 h-4" />,
      iconTone: 'text-sky-600',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'ketentuan',
      label: 'Ketentuan',
      icon: <BookOpen className="w-4 h-4" />,
      iconTone: 'text-indigo-600',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'master_pegawai',
      label: 'Data Pegawai',
      icon: <Users className="w-4 h-4" />,
      iconTone: 'text-violet-600',
      roles: ['ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'laporan',
      label: 'Laporan SDM',
      icon: <FileBarChart2 className="w-4 h-4" />,
      iconTone: 'text-cyan-700',
      roles: ['ADMIN SDM', 'SUPER ADMIN'],
    },
    {
      id: 'notifikasi',
      label: 'Notifikasi',
      icon: <Bell className="w-4 h-4" />,
      iconTone: 'text-rose-600',
      roles: ['PEGAWAI', 'ATASAN LANGSUNG', 'MUDIR UNIT', 'ADMIN SDM', 'SUPER ADMIN'],
      badge: unreadNotifCount,
    },
    {
      id: 'database_backend',
      label: 'Database & Sheets',
      icon: <Database className="w-4 h-4" />,
      iconTone: 'text-slate-600',
      roles: ['ADMIN SDM', 'SUPER ADMIN'],
    },
  ];

  const allowedNavItems = navItems.filter((item) => item.roles.includes(normalizedCurrentRole));
  const currentMenuMeta =
    allowedNavItems.find((i) => i.id === activeMenu) || allowedNavItems[0];

  return (
    <div className="min-h-[100dvh] lg:h-screen lg:overflow-hidden bg-slate-50 flex flex-col lg:flex-row overflow-x-hidden">
      <OfflineIndicator />
      <PWAInstallPromptBanner />
      {/* Overlay Mobile Drawer */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
        />
      )}

      {/* SIDEBAR MINIMALIS */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-[#E2E8F0] flex flex-col justify-between transition-transform duration-200 lg:static lg:h-full lg:translate-x-0 shrink-0 ${
          mobileSidebarOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full'
        }`}
      >
        <div className="flex-1 flex flex-col min-h-0">
          {/* Brand Header */}
          <div className="h-14 px-4 border-b border-[#E2E8F0] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={AL_ANDALUS_LOGO_PATH}
                alt="Logo Al-Andalus"
                referrerPolicy="no-referrer"
                className="w-6 h-6 object-contain shrink-0"
              />
              <span className="text-sm font-bold text-[#0F172A] tracking-tight truncate">
                SIM Al-Andalus
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(false)}
              className="lg:hidden p-1.5 text-[#475569] hover:text-[#0F172A] rounded-xl"
              aria-label="Tutup menu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Menu Navigasi */}
          <nav className="flex-1 overflow-y-auto p-3 space-y-1">
            {allowedNavItems.map((item) => {
              const isActive = activeMenu === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id === 'permohonan_baru') {
                      setEditingRequest(null);
                    }
                    setActiveMenu(item.id);
                    setMobileSidebarOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 text-xs font-medium rounded-xl transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#065F46] text-white shadow-[0_1px_2px_rgba(6,95,70,0.25)]'
                      : 'text-[#475569] hover:bg-slate-100 hover:text-[#0F172A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className={isActive ? 'text-white' : item.iconTone}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`font-mono text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : item.badgeTone === 'amber'
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            <PWAInstallButton variant="menu" />
          </nav>
        </div>

        {/* Footer Sidebar: Profil, Switch Akun Admin SDM, Password & Keluar */}
        <div className="p-3 border-t border-[#E2E8F0] bg-slate-50/70 space-y-2.5 text-xs">
          <div className="px-1 space-y-1">
            <div className="font-semibold text-[#0F172A] truncate">
              {currentUser.namaPengguna}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <RoleTag role={normalizedCurrentRole} />
              <span className="text-[11px] text-[#475569] truncate">{currentUser.unit}</span>
            </div>
          </div>

          {(normalizedCurrentRole === 'ADMIN SDM' || isAdminSdmSession) && (
            <select
              value={currentUser.userId}
              onChange={(e) => handleRequestSwitchAccount(e.target.value)}
              aria-label="Pindah akun pegawai"
              className="w-full px-2.5 py-1.5 text-xs bg-slate-50 text-slate-800 border border-[#E2E8F0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#065F46]"
            >
              {store.USERS.map((u, idx) => (
                <option key={`${u.userId}-${idx}`} value={u.userId}>
                  {u.namaPengguna} ({normalizeUserRole(u.role)})
                </option>
              ))}
            </select>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setChangePassMsg(null);
                setShowChangePassModal(true);
                setMobileSidebarOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Password
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium text-red-700 bg-white border border-[#E2E8F0] hover:bg-red-50 rounded-xl transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Keluar
            </button>
          </div>
        </div>
      </aside>

      {/* KONTEN UTAMA */}
      <div className="flex-1 flex flex-col min-w-0 lg:h-full lg:overflow-y-auto pb-20 lg:pb-0 overflow-x-hidden">
        {/* Top Bar Ringkas */}
        <header className="h-14 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-20 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center -ml-1 text-[#475569] hover:text-[#0F172A] rounded-xl hover:bg-slate-100 shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-semibold text-[#0F172A] truncate">
              {currentMenuMeta?.label || 'Beranda'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <FullscreenButton />
            <button
              type="button"
              onClick={() => refreshLatestData(true)}
              disabled={isSyncingData}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl transition-colors whitespace-nowrap disabled:opacity-60"
              title="Segarkan data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingData ? 'animate-spin text-[#065F46]' : ''}`} />
              <span className="hidden sm:inline">{isSyncingData ? 'Memuat...' : 'Segarkan'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMenu('notifikasi')}
              className="relative p-2 text-[#475569] hover:text-[#0F172A] rounded-xl hover:bg-slate-100 transition-colors"
              aria-label="Notifikasi"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-emerald-600 rounded-full" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingRequest(null);
                setActiveMenu('permohonan_baru');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#065F46] hover:bg-[#047857] text-white rounded-xl transition-colors whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              Ajukan
            </button>
          </div>
        </header>

        {/* Viewport Konten */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-6xl w-full mx-auto min-w-0">
          {deleteFeedback && (
            <div
              className={`mb-4 px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
                deleteFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-[#065F46]'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <span>{deleteFeedback.text}</span>
              <button
                type="button"
                onClick={() => setDeleteFeedback(null)}
                className="text-[#475569] hover:text-slate-800 shrink-0"
                aria-label="Tutup pesan"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeMenu === 'dashboard' && (
            <DashboardView
              store={store}
              currentUser={currentUser}
              onNavigateNewRequest={() => {
                setEditingRequest(null);
                setActiveMenu('permohonan_baru');
              }}
              onNavigateMasterPegawai={() => setActiveMenu('master_pegawai')}
              onPreviewOfficialPdf={(req) => setPreviewPdfRequest(req)}
              onEditRevisionRequest={(req) => {
                setEditingRequest(req);
                setActiveMenu('permohonan_baru');
              }}
              onDeleteRequest={handleRequestDeleteLeave}
              onRefreshData={() => refreshLatestData(true)}
              isSyncing={isSyncingData}
            />
          )}

          {activeMenu === 'permohonan_baru' && (
            <LeaveRequestFormView
              key={editingRequest?.idPermohonan || 'new-request'}
              store={store}
              currentUser={currentUser}
              editingRequest={editingRequest}
              firebaseUser={firebaseUser}
              isFirebaseAdmin={isFirebaseAdmin}
              onStoreUpdate={setStore}
              onSuccessNavigate={() => {
                setEditingRequest(null);
                setActiveMenu('persetujuan');
              }}
            />
          )}

          {activeMenu === 'persetujuan' && (
            <ApprovalWorkflowView
              store={store}
              currentUser={currentUser}
              firebaseUser={firebaseUser}
              isFirebaseAdmin={isFirebaseAdmin}
              onStoreUpdate={setStore}
              onPreviewOfficialPdf={(req) => setPreviewPdfRequest(req)}
              onEditRevisionRequest={(req) => {
                setEditingRequest(req);
                setActiveMenu('permohonan_baru');
              }}
              onDeleteRequest={handleRequestDeleteLeave}
              initialFocusRequestId={deepLinkReqId}
              onClearFocusRequest={() => setDeepLinkReqId(null)}
            />
          )}

          {activeMenu === 'master_pegawai' && (
            <MasterDataPegawaiView
              store={store}
              currentUser={currentUser}
              onStoreUpdate={setStore}
            />
          )}

          {activeMenu === 'ketentuan' && (
            <ArchiveReportsPoliciesView
              mode="ketentuan"
              store={store}
              currentUser={currentUser}
              onStoreUpdate={setStore}
              onPreviewOfficialPdf={(req) => setPreviewPdfRequest(req)}
            />
          )}

          {activeMenu === 'arsip' && (
            <ArchiveReportsPoliciesView
              mode="arsip"
              store={store}
              currentUser={currentUser}
              onStoreUpdate={setStore}
              onPreviewOfficialPdf={(req) => setPreviewPdfRequest(req)}
              onDeleteRequest={handleRequestDeleteLeave}
            />
          )}

          {activeMenu === 'laporan' && (
            <ArchiveReportsPoliciesView
              mode="laporan"
              store={store}
              currentUser={currentUser}
              onStoreUpdate={setStore}
              onPreviewOfficialPdf={(req) => setPreviewPdfRequest(req)}
              onDeleteRequest={handleRequestDeleteLeave}
            />
          )}

          {activeMenu === 'notifikasi' && (
            <div className="space-y-4 max-w-3xl mx-auto">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h1 className="text-lg font-semibold text-[#0F172A]">Notifikasi</h1>
                  <p className="text-xs text-[#475569]">
                    {myNotifications.length} pemberitahuan tercatat
                  </p>
                </div>
                {unreadNotifCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllNotificationsRead}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Tandai Semua Dibaca
                  </button>
                )}
              </div>

              {myNotifications.length === 0 ? (
                <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-8 text-center text-xs text-[#475569]">
                  Belum ada notifikasi.
                </div>
              ) : (
                <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] divide-y divide-slate-100">
                  {myNotifications.map((n) => {
                    const isUnread = n.statusDibaca === 'BELUM DIBACA';
                    return (
                      <div
                        key={n.idNotifikasi}
                        className={`p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                          isUnread ? 'bg-emerald-50/40' : ''
                        }`}
                      >
                        <div className="space-y-1 text-xs min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#0F172A]">{n.judul}</span>
                            {isUnread && (
                              <span className="text-[11px] font-semibold text-[#065F46]">
                                · Baru
                              </span>
                            )}
                          </div>
                          <p className="text-[#475569] leading-relaxed">{n.pesan}</p>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                            {n.waktuDibuat} · Ref {n.idPermohonan}
                          </div>
                        </div>

                        {isUnread && (
                          <button
                            type="button"
                            onClick={() => handleMarkNotificationRead(n.idNotifikasi)}
                            className="self-start px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl shrink-0"
                          >
                            Dibaca
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeMenu === 'database_backend' && (
            <SystemDatabaseBackendView
              store={store}
              currentUser={currentUser}
              firebaseUser={firebaseUser}
              isFirebaseAdmin={isFirebaseAdmin}
              firestoreStats={firestoreStats}
              onConnectGoogle={() => handleGoogleSignIn(true)}
              onFirestoreMigrated={async () => {
                if (firebaseUser) {
                  await syncFirestoreSnapshot(firebaseUser, isFirebaseAdmin);
                }
              }}
              onStoreUpdate={setStore}
            />
          )}
        </main>

        {/* Footer Ringkas (tersembunyi saat mode aplikasi standalone) */}
        <footer className="hide-in-standalone hidden lg:flex px-6 py-2.5 border-t border-[#E2E8F0] bg-white items-center justify-between text-[11px] text-slate-400 shrink-0">
          <span>Pesantren Islam Internasional Al-Andalus</span>
          <span className="font-mono tabular-nums">{wibTime}</span>
        </footer>
      </div>

      {/* Navigasi Bawah Mobile Ringkas */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E2E8F0] grid grid-cols-5 min-h-[64px] pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={() => setActiveMenu('dashboard')}
          className={`min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeMenu === 'dashboard' ? 'text-[#065F46] font-semibold' : 'text-[#475569]'
          }`}
        >
          <span
            className={`px-3 py-1 rounded-xl transition-colors ${
              activeMenu === 'dashboard' ? 'bg-emerald-50 text-[#065F46]' : ''
            }`}
          >
            <LayoutDashboard className="w-4 h-4" />
          </span>
          <span className="whitespace-nowrap">Beranda</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setEditingRequest(null);
            setActiveMenu('permohonan_baru');
          }}
          className={`min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeMenu === 'permohonan_baru' ? 'text-[#065F46] font-semibold' : 'text-[#475569]'
          }`}
        >
          <span
            className={`px-3 py-1 rounded-xl transition-colors ${
              activeMenu === 'permohonan_baru' ? 'bg-emerald-50 text-[#065F46]' : ''
            }`}
          >
            <FilePlus2 className="w-4 h-4" />
          </span>
          <span className="whitespace-nowrap">Ajukan</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveMenu('persetujuan')}
          className={`relative min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeMenu === 'persetujuan' ? 'text-[#065F46] font-semibold' : 'text-[#475569]'
          }`}
        >
          <span
            className={`relative px-3 py-1 rounded-xl transition-colors ${
              activeMenu === 'persetujuan' ? 'bg-emerald-50 text-[#065F46]' : ''
            }`}
          >
            <CheckSquare className="w-4 h-4" />
            {pendingApprovalCount > 0 && (
              <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D97706] text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center">
                {pendingApprovalCount > 99 ? '99+' : pendingApprovalCount}
              </span>
            )}
          </span>
          <span className="whitespace-nowrap">Approval</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveMenu('arsip')}
          className={`min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
            activeMenu === 'arsip' ? 'text-[#065F46] font-semibold' : 'text-[#475569]'
          }`}
        >
          <span
            className={`px-3 py-1 rounded-xl transition-colors ${
              activeMenu === 'arsip' ? 'bg-emerald-50 text-[#065F46]' : ''
            }`}
          >
            <Archive className="w-4 h-4" />
          </span>
          <span className="whitespace-nowrap">Arsip</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileSidebarOpen(true)}
          className="relative min-h-[48px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-[#475569]"
        >
          <span className="relative px-3 py-1 rounded-xl">
            <Menu className="w-4 h-4" />
            {unreadNotifCount > 0 && (
              <span className="absolute -top-0.5 right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center">
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
          </span>
          <span className="whitespace-nowrap">Menu</span>
        </button>
      </nav>

      {/* Modal Ubah Password */}
      {showChangePassModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] max-w-sm w-full shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">Ubah Password</h3>
                <p className="text-[11px] text-[#475569]">{currentUser.namaPengguna}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePassModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMyNewPassword} className="p-5 space-y-3.5 text-xs">
              {changePassMsg && (
                <div
                  className={`p-3 rounded-xl border ${
                    changePassMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-[#065F46]'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {changePassMsg.text}
                </div>
              )}

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Password Saat Ini
                </label>
                <input
                  type="password"
                  required
                  value={oldPassInput}
                  onChange={(e) => setOldPassInput(e.target.value)}
                  placeholder="Password lama / ddmmyyyy"
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Password Baru
                </label>
                <input
                  type="text"
                  required
                  value={newPassInput}
                  onChange={(e) => setNewPassInput(e.target.value)}
                  placeholder="Minimal 4 karakter"
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Konfirmasi Password Baru
                </label>
                <input
                  type="text"
                  required
                  value={confirmPassInput}
                  onChange={(e) => setConfirmPassInput(e.target.value)}
                  placeholder="Ulangi password baru"
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowChangePassModal(false)}
                  className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS PENGAJUAN (KHUSUS ADMIN SDM) */}
      {deleteTargetRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] max-w-md w-full shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 bg-red-50/70">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#0F172A]">Hapus Pengajuan Permanen</h3>
                  <p className="text-[11px] text-red-700 font-medium">
                    Aksi ini otomatis menghapus data di Aplikasi, Database &amp; Spreadsheet
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isDeletingRequest}
                onClick={() => setDeleteTargetRequest(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-xl disabled:opacity-50"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 text-xs">
              <p className="text-[#475569] leading-relaxed">
                Anda yakin ingin menghapus pengajuan izin/cuti berikut? Data persetujuan, arsip, dan notifikasi terkait juga akan dihapus secara permanen.
              </p>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-[#E2E8F0] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Nomor Surat</span>
                  <span className="font-mono font-semibold text-[#0F172A]">
                    {deleteTargetRequest.nomorPermohonan}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Nama Pegawai</span>
                  <span className="font-semibold text-[#0F172A] text-right">
                    {deleteTargetRequest.namaPegawai}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Keperluan</span>
                  <span className="text-slate-800 text-right">
                    {deleteTargetRequest.jenisPermohonan} — {deleteTargetRequest.kategoriKeperluan}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Tanggal</span>
                  <span className="font-mono text-slate-800">
                    {deleteTargetRequest.tanggalMulai} s/d {deleteTargetRequest.tanggalSelesai}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Status</span>
                  <span className="font-semibold text-slate-800">
                    {deleteTargetRequest.statusPermohonan}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isDeletingRequest}
                  onClick={() => setDeleteTargetRequest(null)}
                  className="px-3.5 py-2 font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeletingRequest}
                  onClick={() => void handleConfirmDeleteRequest()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-red-600 hover:bg-red-700 rounded-xl disabled:opacity-60 transition-colors"
                >
                  {isDeletingRequest ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Menghapus...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus Permanen
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PRATINJAU & CETAK FORMULIR PDF RESMI (SELALU MENAMPILKAN DATA & TTD TERUPDATE) */}
      {previewPdfRequest && (() => {
        const latestReq =
          store.PERMOHONAN.find((r) => r.idPermohonan === previewPdfRequest.idPermohonan) ||
          previewPdfRequest;
        return (
          <OfficialFormModal
            request={latestReq}
            employee={store.MASTER_PEGAWAI.find((e) => e.idPegawai === latestReq.idPegawai)}
            onClose={() => setPreviewPdfRequest(null)}
          />
        );
      })()}
    </div>
  );
}

export default App;
