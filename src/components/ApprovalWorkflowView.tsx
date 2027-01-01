import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ApprovalRecord,
  DocumentArchive,
  LeaveRequest,
  UserAccount,
} from '../types';
import { type User } from 'firebase/auth';
import {
  ARSIP_IZIN_ISO_FOLDER_NAME,
  ARSIP_IZIN_ISO_FOLDER_URL,
  createNotification,
  FullDatabaseStore,
  generateUniqueApprovalId,
  getTimestamp,
  getVisibleLeaveRequests,
  isRequestOwnedByUser,
  normalizeAccountStatus,
  normalizeUserRole,
  recordActivity,
  saveDatabase,
  saveDatabaseAsync,
  uploadPdfToGasDriveFolder,
  validatePermission,
} from '../services/databaseService';
import {
  saveAdminArchiveToFirestore,
  saveMudirDecisionToFirestore,
  saveSupervisorDecisionToFirestore,
} from '../services/firestoreSyncService';
import {
  SignaturePad,
  hasValidSignature,
  MAX_SIGNATURE_DATA_URL_LENGTH,
} from './SignaturePad';
import { OfficialLetterPaper } from './OfficialFormModal';
import { formatOfficialPdfFilename, generateOfficialLeavePDF } from '../utils/pdfGenerator';
import {
  formatWhatsAppUrl,
  generateApprovalResultMessageToApplicant,
  generateFollowUpMessageText,
} from '../utils/messageShareHelper';
import { triggerWhatsAppAutomation } from '../services/whatsappNotificationService';
import {
  JenisTag,
  StatusBadge,
  formatRentangTanggal,
} from '../utils/uiHelpers';
import {
  CheckCircle2,
  RotateCcw,
  FileText,
  Archive,
  Eye,
  Download,
  MessageSquareShare,
  Lock,
  AlertTriangle,
  X,
  Loader2,
  Trash2,
} from 'lucide-react';
import { ShareMessageModal } from './ShareMessageModal';

interface ApprovalWorkflowViewProps {
  store: FullDatabaseStore;
  currentUser: UserAccount;
  firebaseUser?: User | null;
  isFirebaseAdmin?: boolean;
  onStoreUpdate: (next: FullDatabaseStore) => void;
  onPreviewOfficialPdf: (req: LeaveRequest) => void;
  onEditRevisionRequest?: (req: LeaveRequest) => void;
  onDeleteRequest?: (req: LeaveRequest) => void;
  initialFocusRequestId?: string | null;
  onClearFocusRequest?: () => void;
}

export const ApprovalWorkflowView: React.FC<ApprovalWorkflowViewProps> = ({
  store,
  currentUser,
  firebaseUser,
  isFirebaseAdmin,
  onStoreUpdate,
  onPreviewOfficialPdf,
  onEditRevisionRequest,
  onDeleteRequest,
  initialFocusRequestId,
  onClearFocusRequest,
}) => {
  const [selectedRequest, setSelectedRequest] = useState<LeaveRequest | null>(null);
  const [stickyFocusReqId, setStickyFocusReqId] = useState<string | null>(
    initialFocusRequestId || null
  );
  const [shareMessageRequest, setShareMessageRequest] = useState<LeaveRequest | null>(null);
  const [decisionType, setDecisionType] = useState<'SETUJUI' | 'TOLAK' | 'MINTA REVISI'>('SETUJUI');
  const [catatan, setCatatan] = useState('');
  const [approverSignature, setApproverSignature] = useState('');
  const [panelError, setPanelError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [listFilter, setListFilter] = useState<'PENDING' | 'ALL'>('ALL');
  const [showLetterPreview, setShowLetterPreview] = useState(true);
  const [isSavingDecision, setIsSavingDecision] = useState(false);
  const decisionPanelRef = useRef<HTMLDivElement | null>(null);

  const isApproverSigned =
    hasValidSignature(approverSignature) &&
    approverSignature.length <= MAX_SIGNATURE_DATA_URL_LENGTH;
  const isSelectedMissingPemohonSig = Boolean(
    selectedRequest &&
      selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN' &&
      !hasValidSignature(selectedRequest.ttdPemohonUrl)
  );
  const isApprovalSubmitLocked =
    isSavingDecision ||
    (decisionType === 'SETUJUI' && (!isApproverSigned || isSelectedMissingPemohonSig));

  useEffect(() => {
    if (initialFocusRequestId) {
      setStickyFocusReqId(initialFocusRequestId);
    }
  }, [initialFocusRequestId]);

  const visibleRequests = getVisibleLeaveRequests(
    store,
    currentUser,
    stickyFocusReqId || initialFocusRequestId
  );

  useEffect(() => {
    if (
      selectedRequest &&
      !store.PERMOHONAN.some((r) => r.idPermohonan === selectedRequest.idPermohonan)
    ) {
      setSelectedRequest(null);
    }
  }, [store.PERMOHONAN, selectedRequest]);

  const normalizedActorRole = normalizeUserRole(currentUser.role);
  const isAdminSdm = normalizedActorRole === 'ADMIN SDM' || normalizedActorRole === 'SUPER ADMIN';
  const isActorActive = normalizeAccountStatus(currentUser.statusAkun) === 'Aktif';

  const canActAsSupervisor = (req: LeaveRequest): boolean => {
    if (req.statusPermohonan !== 'MENUNGGU PERSETUJUAN ATASAN') return false;
    if (!isActorActive) return false;
    if (
      normalizedActorRole === 'ATASAN LANGSUNG' ||
      normalizedActorRole === 'MUDIR UNIT' ||
      normalizedActorRole === 'ADMIN SDM' ||
      normalizedActorRole === 'SUPER ADMIN'
    ) {
      return true;
    }
    return !isRequestOwnedByUser(req, currentUser, store);
  };

  const canActAsMudir = (req: LeaveRequest): boolean => {
    if (req.statusPermohonan !== 'MENUNGGU PERSETUJUAN MUDIR') return false;
    if (!isActorActive) return false;
    if (
      normalizedActorRole === 'MUDIR UNIT' ||
      normalizedActorRole === 'ADMIN SDM' ||
      normalizedActorRole === 'SUPER ADMIN'
    ) {
      return true;
    }
    return !isRequestOwnedByUser(req, currentUser, store);
  };

  const canActAsAdminSdmArchive = (req: LeaveRequest): boolean => {
    if (req.statusPermohonan !== 'DISETUJUI') return false;
    return normalizedActorRole === 'ADMIN SDM' || normalizedActorRole === 'SUPER ADMIN';
  };

  const pendingActionRequests = useMemo(
    () =>
      visibleRequests.filter(
        (r) => canActAsSupervisor(r) || canActAsMudir(r) || canActAsAdminSdmArchive(r)
      ),
    [visibleRequests, normalizedActorRole, isActorActive]
  );

  const displayedRequests = listFilter === 'PENDING' ? pendingActionRequests : visibleRequests;

  const handleOpenDecisionPanel = (
    req: LeaveRequest,
    defaultDecision: 'SETUJUI' | 'TOLAK' | 'MINTA REVISI'
  ) => {
    const missingPemohonSig =
      req.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN' &&
      !hasValidSignature(req.ttdPemohonUrl);
    setSelectedRequest(req);
    setDecisionType(missingPemohonSig ? 'MINTA REVISI' : defaultDecision);
    setCatatan(
      missingPemohonSig
        ? 'Mohon lengkapi tanda tangan digital Pemohon terlebih dahulu sebelum mengajukan ulang.'
        : ''
    );
    setApproverSignature('');
    setPanelError(null);
    setFeedback(null);
    setShowLetterPreview(true);
    setTimeout(() => {
      decisionPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // Otomatis buka panel tanda tangan jika dibuka dari tautan cepat WhatsApp (?req=...)
  useEffect(() => {
    if (!initialFocusRequestId) return;
    const targetReq = store.PERMOHONAN.find(
      (r) =>
        r.idPermohonan === initialFocusRequestId ||
        r.nomorPermohonan === initialFocusRequestId
    );
    if (targetReq) {
      if (
        targetReq.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN' ||
        targetReq.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR'
      ) {
        handleOpenDecisionPanel(targetReq, 'SETUJUI');
      } else {
        onPreviewOfficialPdf(targetReq);
      }
      if (onClearFocusRequest) onClearFocusRequest();
    }
  }, [initialFocusRequestId, currentUser.userId, store.PERMOHONAN]);

  const handleExecuteSupervisorDecision = async () => {
    if (!selectedRequest || isSavingDecision) return;
    const perm = validatePermission(currentUser, [
      'PEGAWAI',
      'ATASAN LANGSUNG',
      'MUDIR UNIT',
      'ADMIN SDM',
      'SUPER ADMIN',
    ]);
    if (!perm.valid) {
      const msg = perm.message || 'Akses ditolak';
      setPanelError(msg);
      setFeedback({ type: 'error', text: msg });
      return;
    }

    setPanelError(null);

    if (decisionType === 'SETUJUI' && !hasValidSignature(selectedRequest.ttdPemohonUrl)) {
      setPanelError(
        'Surat ini belum memiliki tanda tangan Pemohon yang sah. Pilih "Minta Revisi" agar Pemohon menandatangani surat terlebih dahulu.'
      );
      return;
    }

    const cleanSig = (approverSignature || '').trim();
    if (
      decisionType === 'SETUJUI' &&
      (!hasValidSignature(cleanSig) || cleanSig.length > MAX_SIGNATURE_DATA_URL_LENGTH)
    ) {
      const msg =
        'Atasan Langsung wajib membubuhkan tanda tangan digital sebelum menyetujui permohonan.';
      setPanelError(msg);
      return;
    }

    if ((decisionType === 'TOLAK' || decisionType === 'MINTA REVISI') && !catatan.trim()) {
      const msg = `Isi catatan alasan untuk keputusan ${decisionType}.`;
      setPanelError(msg);
      return;
    }

    setIsSavingDecision(true);
    try {
      const updatedStore: FullDatabaseStore = {
        ...store,
        PERMOHONAN: [...store.PERMOHONAN],
        PERSETUJUAN: [...store.PERSETUJUAN],
        NOTIFIKASI: [...store.NOTIFIKASI],
        LOG_AKTIVITAS: [...store.LOG_AKTIVITAS],
      };
      const ts = getTimestamp();

      const nextStatusPermohonan =
        decisionType === 'SETUJUI'
          ? 'MENUNGGU PERSETUJUAN MUDIR'
          : decisionType === 'TOLAK'
          ? 'DITOLAK ATASAN'
          : 'PERLU REVISI ATASAN';

      const nextStatusAtasan =
        decisionType === 'SETUJUI'
          ? 'DISETUJUI'
          : decisionType === 'TOLAK'
          ? 'DITOLAK'
          : 'REVISI';

      const nextStatusMudir = decisionType === 'SETUJUI' ? 'MENUNGGU' : 'BELUM DIPROSES';

      updatedStore.PERMOHONAN = updatedStore.PERMOHONAN.map((r) =>
        r.idPermohonan === selectedRequest.idPermohonan
          ? {
              ...r,
              statusPermohonan: nextStatusPermohonan,
              statusAtasan: nextStatusAtasan,
              statusMudir: nextStatusMudir,
              catatanAtasan: catatan.trim() || 'Disetujui oleh Atasan Langsung',
              ttdAtasanUrl: decisionType === 'SETUJUI' ? cleanSig : r.ttdAtasanUrl,
              namaAtasan: currentUser.namaPengguna,
              waktuTtdAtasan: ts,
            }
          : r
      );

      const approvalRecord: ApprovalRecord = {
        idPersetujuan: generateUniqueApprovalId(selectedRequest.idPermohonan, 'ATASAN'),
        idPermohonan: selectedRequest.idPermohonan,
        namaPenyetuju: currentUser.namaPengguna,
        emailPenyetuju: currentUser.email,
        rolePenyetuju: 'ATASAN LANGSUNG',
        keputusan: decisionType,
        catatan: catatan.trim() || 'Disetujui oleh Atasan Langsung',
        urlTandaTangan: decisionType === 'SETUJUI' ? cleanSig : '-',
        waktuPersetujuan: ts,
      };
      updatedStore.PERSETUJUAN = [approvalRecord, ...updatedStore.PERSETUJUAN];

      const applicantUser = updatedStore.USERS.find(
        (u) => u.idPegawai === selectedRequest.idPegawai
      );
      if (applicantUser) {
        createNotification(
          updatedStore,
          applicantUser.userId,
          applicantUser.email,
          `Keputusan Atasan Langsung: ${decisionType}`,
          `Permohonan ${selectedRequest.nomorPermohonan} diproses oleh ${currentUser.namaPengguna} (${nextStatusPermohonan}). Catatan: ${catatan || '-'}`,
          selectedRequest.idPermohonan
        );
      }

      if (decisionType === 'SETUJUI') {
        const mudirUser = updatedStore.USERS.find(
          (u) => normalizeUserRole(u.role) === 'MUDIR UNIT'
        );
        if (mudirUser) {
          createNotification(
            updatedStore,
            mudirUser.userId,
            mudirUser.email,
            'Menunggu Persetujuan Mudir Unit',
            `Permohonan ${selectedRequest.nomorPermohonan} (${selectedRequest.namaPegawai}) telah disetujui Atasan Langsung dan menunggu persetujuan Mudir Unit.`,
            selectedRequest.idPermohonan
          );
        }
      }

      recordActivity(
        updatedStore,
        currentUser,
        `KEPUTUSAN_ATASAN_${decisionType}`,
        'PERSETUJUAN',
        selectedRequest.nomorPermohonan,
        `Atasan Langsung memberikan keputusan ${decisionType} pada permohonan ${selectedRequest.nomorPermohonan}`
      );

      const updatedReqObj = updatedStore.PERMOHONAN.find(
        (r) => r.idPermohonan === selectedRequest.idPermohonan
      );

      let savedFastToFirestore = false;
      if (firebaseUser && updatedReqObj) {
        const fsRes = await saveSupervisorDecisionToFirestore(
          updatedReqObj,
          approvalRecord,
          updatedStore,
          firebaseUser,
          Boolean(isFirebaseAdmin)
        );
        if (fsRes.ok) {
          savedFastToFirestore = true;
          // Sinkronkan riwayat ke Google Spreadsheet di latar belakang
          saveDatabase(updatedStore);
        }
      }
      if (!savedFastToFirestore) {
        await saveDatabaseAsync(updatedStore);
      }

      onStoreUpdate(updatedStore);
      setSelectedRequest(null);

      if (updatedReqObj) {
        if (decisionType === 'SETUJUI') {
          const applicantEmp = updatedStore.MASTER_PEGAWAI.find(
            (e) => e.idPegawai === updatedReqObj.idPegawai
          );
        const mudirEmp =
          updatedStore.MASTER_PEGAWAI.find(
            (e) =>
              applicantEmp?.idMudirUnit &&
              applicantEmp.idMudirUnit !== '-' &&
              e.idPegawai === applicantEmp.idMudirUnit
          ) ||
          updatedStore.MASTER_PEGAWAI.find(
            (e) =>
              e.unit === updatedReqObj.unit &&
              e.jabatan.toLowerCase().includes('mudir')
          ) ||
          updatedStore.MASTER_PEGAWAI.find((e) =>
            e.jabatan.toLowerCase().includes('mudir')
          );

        const waMsgToMudir = generateFollowUpMessageText(
          updatedReqObj,
          'MUDIR UNIT',
          mudirEmp
        );
        const waUrlToMudir = formatWhatsAppUrl(
          mudirEmp?.nomorTelepon && mudirEmp.nomorTelepon !== '-'
            ? mudirEmp.nomorTelepon
            : '',
          waMsgToMudir
        );

        const a = document.createElement('a');
        a.href = waUrlToMudir;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);

        setShareMessageRequest(updatedReqObj);
      }

      triggerWhatsAppAutomation(
        updatedStore,
        updatedReqObj,
        'KEPUTUSAN_ATASAN',
        currentUser
      ).then(() => {
        onStoreUpdate({ ...updatedStore });
      });

      setFeedback({
        type: 'success',
        text:
          decisionType === 'SETUJUI'
            ? `Disetujui & ditandatangani. Permohonan ${updatedReqObj.nomorPermohonan} otomatis diteruskan ke WhatsApp Mudir Unit.`
            : `Keputusan Atasan (${decisionType}) untuk ${updatedReqObj.nomorPermohonan} berhasil disimpan.`,
      });
    }
    } finally {
      setIsSavingDecision(false);
    }
  };

  const handleExecuteMudirDecision = async () => {
    if (!selectedRequest || isSavingDecision) return;
    const perm = validatePermission(currentUser, [
      'PEGAWAI',
      'ATASAN LANGSUNG',
      'MUDIR UNIT',
      'ADMIN SDM',
      'SUPER ADMIN',
    ]);
    if (!perm.valid) {
      const msg = perm.message || 'Akses ditolak';
      setPanelError(msg);
      setFeedback({ type: 'error', text: msg });
      return;
    }

    setPanelError(null);

    const cleanSig = (approverSignature || '').trim();
    if (
      decisionType === 'SETUJUI' &&
      (!hasValidSignature(cleanSig) || cleanSig.length > MAX_SIGNATURE_DATA_URL_LENGTH)
    ) {
      const msg =
        'Mudir Unit wajib membubuhkan tanda tangan digital sebelum menyetujui dan menerbitkan PDF resmi.';
      setPanelError(msg);
      return;
    }

    if ((decisionType === 'TOLAK' || decisionType === 'MINTA REVISI') && !catatan.trim()) {
      const msg = `Isi catatan alasan untuk keputusan ${decisionType}.`;
      setPanelError(msg);
      return;
    }

    setIsSavingDecision(true);
    try {
      const updatedStore: FullDatabaseStore = {
        ...store,
        PERMOHONAN: [...store.PERMOHONAN],
        PERSETUJUAN: [...store.PERSETUJUAN],
        ARSIP_DOKUMEN: [...store.ARSIP_DOKUMEN],
        NOTIFIKASI: [...store.NOTIFIKASI],
        LOG_AKTIVITAS: [...store.LOG_AKTIVITAS],
      };
      const ts = getTimestamp();

      const nextStatusPermohonan =
        decisionType === 'SETUJUI'
          ? 'DISETUJUI'
          : decisionType === 'TOLAK'
          ? 'DITOLAK MUDIR'
          : 'PERLU REVISI MUDIR';

      const nextStatusMudir =
        decisionType === 'SETUJUI'
          ? 'DISETUJUI'
          : decisionType === 'TOLAK'
          ? 'DITOLAK'
          : 'REVISI';

      const pdfFilename = formatOfficialPdfFilename(selectedRequest);
      const generatedDrivePdfUrl =
        decisionType === 'SETUJUI' ? ARSIP_IZIN_ISO_FOLDER_URL : '-';

      updatedStore.PERMOHONAN = updatedStore.PERMOHONAN.map((r) =>
        r.idPermohonan === selectedRequest.idPermohonan
          ? {
              ...r,
              statusPermohonan: nextStatusPermohonan,
              statusMudir: nextStatusMudir,
              catatanMudir: catatan.trim() || 'Disetujui oleh Mudir Unit',
              ttdMudirUrl: decisionType === 'SETUJUI' ? cleanSig : r.ttdMudirUrl,
              namaMudir: currentUser.namaPengguna,
              waktuTtdMudir: ts,
              urlPdf: generatedDrivePdfUrl,
              tanggalDisetujui: decisionType === 'SETUJUI' ? ts : '-',
            }
          : r
      );

      const approvalRecord: ApprovalRecord = {
        idPersetujuan: generateUniqueApprovalId(selectedRequest.idPermohonan, 'MUDIR'),
        idPermohonan: selectedRequest.idPermohonan,
        namaPenyetuju: currentUser.namaPengguna,
        emailPenyetuju: currentUser.email,
        rolePenyetuju: 'MUDIR UNIT',
        keputusan: decisionType,
        catatan: catatan.trim() || 'Disetujui oleh Mudir Unit',
        urlTandaTangan: decisionType === 'SETUJUI' ? cleanSig : '-',
        waktuPersetujuan: ts,
      };
      updatedStore.PERSETUJUAN = [approvalRecord, ...updatedStore.PERSETUJUAN];

      if (decisionType === 'SETUJUI') {
        const archiveEntry: DocumentArchive = {
          idDokumen: `DOC-${Date.now()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
          idPermohonan: selectedRequest.idPermohonan,
          nomorPermohonan: selectedRequest.nomorPermohonan,
          namaPegawai: selectedRequest.namaPegawai,
          namaFile: pdfFilename,
          urlGoogleDrive: generatedDrivePdfUrl,
          jenisDokumen: 'FORMULIR_PDF',
          tanggalArsip: ts,
        };
        updatedStore.ARSIP_DOKUMEN = [archiveEntry, ...updatedStore.ARSIP_DOKUMEN];

        const sdmUsers = updatedStore.USERS.filter(
          (u) => normalizeUserRole(u.role) === 'ADMIN SDM'
        );
        sdmUsers.forEach((sdm) => {
          createNotification(
            updatedStore,
            sdm.userId,
            sdm.email,
            'Permohonan Disetujui Mudir — Siap Diarsipkan SDM',
            `Permohonan ${selectedRequest.nomorPermohonan} (${selectedRequest.namaPegawai}) telah disetujui Mudir Unit.`,
            selectedRequest.idPermohonan
          );
        });
      }

      const applicantUser = updatedStore.USERS.find(
        (u) => u.idPegawai === selectedRequest.idPegawai
      );
      if (applicantUser) {
        createNotification(
          updatedStore,
          applicantUser.userId,
          applicantUser.email,
          `Keputusan Mudir Unit: ${decisionType}`,
          decisionType === 'SETUJUI'
            ? `Permohonan ${selectedRequest.nomorPermohonan} telah DISETUJUI lengkap (3 tanda tangan). Silakan download surat izin & upload di ESSA.`
            : `Permohonan ${selectedRequest.nomorPermohonan} diproses oleh Mudir Unit (${nextStatusPermohonan}). Catatan: ${catatan}`,
          selectedRequest.idPermohonan
        );
      }

      recordActivity(
        updatedStore,
        currentUser,
        `KEPUTUSAN_MUDIR_${decisionType}`,
        'PERSETUJUAN',
        selectedRequest.nomorPermohonan,
        `Mudir Unit memberikan keputusan ${decisionType} pada permohonan ${selectedRequest.nomorPermohonan}`
      );

      const updatedReqObj = updatedStore.PERMOHONAN.find(
        (r) => r.idPermohonan === selectedRequest.idPermohonan
      );

      let savedFastToFirestore = false;
      if (firebaseUser && updatedReqObj) {
        const fsRes = await saveMudirDecisionToFirestore(
          updatedReqObj,
          approvalRecord,
          updatedStore,
          firebaseUser,
          Boolean(isFirebaseAdmin)
        );
        if (fsRes.ok) {
          savedFastToFirestore = true;
          // Sinkronkan riwayat ke Google Spreadsheet di latar belakang
          saveDatabase(updatedStore);
        }
      }
      if (!savedFastToFirestore) {
        await saveDatabaseAsync(updatedStore);
      }

      onStoreUpdate(updatedStore);
      setSelectedRequest(null);

      if (updatedReqObj) {
        if (decisionType === 'SETUJUI') {
          const applicantEmp = updatedStore.MASTER_PEGAWAI.find(
            (e) => e.idPegawai === updatedReqObj.idPegawai
          );

          const waMsgToApplicant = generateApprovalResultMessageToApplicant(
            updatedReqObj,
            'SETUJUI'
          );
          const waUrlToApplicant = formatWhatsAppUrl(
            applicantEmp?.nomorTelepon && applicantEmp.nomorTelepon !== '-'
              ? applicantEmp.nomorTelepon
              : '',
            waMsgToApplicant
          );
          const a = document.createElement('a');
          a.href = waUrlToApplicant;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);

          try {
            const pdfBase64 = generateOfficialLeavePDF(updatedReqObj, applicantEmp, 'base64');
            uploadPdfToGasDriveFolder(updatedStore, updatedReqObj, pdfBase64, pdfFilename).then(
              (driveRes) => {
                onStoreUpdate(driveRes.updatedStore);
              }
            );
          } catch {
            // fallback folder Arsip izin ISO
          }
        }

        triggerWhatsAppAutomation(
          updatedStore,
          updatedReqObj,
          'KEPUTUSAN_MUDIR',
          currentUser
        ).then(() => {
          onStoreUpdate({ ...updatedStore });
        });

        setFeedback({
          type: 'success',
          text:
            decisionType === 'SETUJUI'
              ? `Permohonan ${updatedReqObj.nomorPermohonan} disetujui lengkap (3 tanda tangan) & PDF resmi diterbitkan ke "${ARSIP_IZIN_ISO_FOLDER_NAME}". Silakan download surat izin & upload di ESSA.`
              : `Keputusan Mudir (${decisionType}) untuk ${updatedReqObj.nomorPermohonan} berhasil disimpan.`,
        });
      }
    } finally {
      setIsSavingDecision(false);
    }
  };

  const handleArchiveBySdm = (req: LeaveRequest) => {
    const perm = validatePermission(currentUser, ['ADMIN SDM', 'SUPER ADMIN']);
    if (!perm.valid) {
      setFeedback({ type: 'error', text: perm.message || 'Akses ditolak.' });
      return;
    }

    const updatedStore = { ...store };
    const ts = getTimestamp();

    updatedStore.PERMOHONAN = updatedStore.PERMOHONAN.map((r) =>
      r.idPermohonan === req.idPermohonan
        ? {
            ...r,
            statusPermohonan: 'DIARSIPKAN',
            catatanSdm: 'Dokumen PDF diverifikasi dan diarsipkan oleh Divisi SDM & Penjaminan Mutu.',
            tanggalDiarsipkan: ts,
          }
        : r
    );

    recordActivity(
      updatedStore,
      currentUser,
      'ARSIPKAN_PERMOHONAN',
      'ARSIP_DOKUMEN',
      req.nomorPermohonan,
      `Admin SDM mengarsipkan permohonan ${req.nomorPermohonan} (${req.namaPegawai})`
    );

    const updatedReqObj = updatedStore.PERMOHONAN.find((r) => r.idPermohonan === req.idPermohonan);
    if (firebaseUser && isFirebaseAdmin && updatedReqObj) {
      void saveAdminArchiveToFirestore(updatedReqObj, updatedStore, firebaseUser);
    }
    saveDatabase(updatedStore);
    onStoreUpdate(updatedStore);
    if (updatedReqObj) {
      triggerWhatsAppAutomation(
        updatedStore,
        updatedReqObj,
        'DIARSIPKAN_SDM',
        currentUser
      ).then(() => {
        onStoreUpdate({ ...updatedStore });
      });
    }
    setFeedback({
      type: 'success',
      text: `Permohonan ${req.nomorPermohonan} berhasil diarsipkan oleh Divisi SDM.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Header & Filter Ringkas */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight">
            Persetujuan
          </h1>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs self-start sm:self-auto gap-1">
          <button
            type="button"
            onClick={() => setListFilter('PENDING')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
              listFilter === 'PENDING'
                ? 'bg-[#D97706] text-white shadow-2xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Perlu Tindakan ({pendingActionRequests.length})
          </button>
          <button
            type="button"
            onClick={() => setListFilter('ALL')}
            className={`px-3 py-1.5 rounded-lg font-semibold transition-colors whitespace-nowrap ${
              listFilter === 'ALL'
                ? 'bg-[#065F46] text-white shadow-2xs'
                : 'text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            Semua ({visibleRequests.length})
          </button>
        </div>
      </div>

      {/* Notifikasi Hasil Aksi */}
      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-[#065F46]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[#475569] hover:text-slate-800 shrink-0"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* PANEL KEPUTUSAN & TANDA TANGAN (LANGSUNG DI ATAS SAAT AKTIF) */}
      {selectedRequest && (
        <div
          ref={decisionPanelRef}
          className="bg-white border border-[#065F46] rounded-xl p-5 sm:p-6 space-y-5 shadow-[0_2px_8px_rgba(6,95,70,0.08)]"
        >
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[#065F46]">
                {selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
                  ? 'Persetujuan Atasan Langsung'
                  : 'Persetujuan Mudir Unit'}
                {' · '}
                <span className="font-mono">{selectedRequest.nomorPermohonan}</span>
              </div>
              <h2 className="text-base font-semibold text-[#0F172A] mt-0.5">
                {selectedRequest.namaPegawai}
              </h2>
              <p className="text-xs text-[#475569] mt-0.5">
                {selectedRequest.jenisPermohonan} — {selectedRequest.kategoriKeperluan} ·{' '}
                <span className="font-mono tabular-nums">
                  {selectedRequest.tanggalMulai} s/d {selectedRequest.tanggalSelesai} ({selectedRequest.jumlahHari})
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedRequest(null)}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl shrink-0"
              aria-label="Tutup panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Toggle Pratinjau Surat A4 */}
          <div>
            <button
              type="button"
              onClick={() => setShowLetterPreview((prev) => !prev)}
              className="text-xs font-medium text-[#065F46] hover:underline inline-flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              {showLetterPreview ? 'Sembunyikan Pratinjau Surat A4' : 'Lihat Pratinjau Surat A4'}
            </button>

            {showLetterPreview && (
              <div className="mt-2 bg-slate-50 border border-[#E2E8F0] rounded-xl p-2 sm:p-3 max-h-[360px] overflow-y-auto">
                <OfficialLetterPaper
                  compact
                  employee={store.MASTER_PEGAWAI.find(
                    (e) => e.idPegawai === selectedRequest.idPegawai
                  )}
                  request={{
                    ...selectedRequest,
                    ttdAtasanUrl:
                      selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN' &&
                      decisionType === 'SETUJUI' &&
                      approverSignature
                        ? approverSignature
                        : selectedRequest.ttdAtasanUrl,
                    namaAtasan:
                      selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
                        ? currentUser.namaPengguna
                        : selectedRequest.namaAtasan,
                    ttdMudirUrl:
                      selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR' &&
                      decisionType === 'SETUJUI' &&
                      approverSignature
                        ? approverSignature
                        : selectedRequest.ttdMudirUrl,
                    namaMudir:
                      selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR'
                        ? currentUser.namaPengguna
                        : selectedRequest.namaMudir,
                  }}
                />
              </div>
            )}
          </div>

          {isSelectedMissingPemohonSig && (
            <div className="px-3.5 py-3 rounded-xl bg-red-50 border border-red-300 text-red-900 text-xs flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>
                <strong>Perhatian Audit TTD:</strong> Surat ini belum memiliki tanda tangan digital Pemohon. Persetujuan (<strong>Setujui</strong>) dikunci — gunakan <strong>Minta Revisi</strong> atau <strong>Tolak</strong> agar Pemohon melengkapi tanda tangan terlebih dahulu.
              </span>
            </div>
          )}

          {/* Pilihan Keputusan */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Keputusan</label>
            <div className="inline-flex flex-wrap gap-1.5">
              {(['SETUJUI', 'MINTA REVISI', 'TOLAK'] as const).map((opt) => {
                const blockedSetujui = opt === 'SETUJUI' && isSelectedMissingPemohonSig;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={blockedSetujui}
                    onClick={() => {
                      if (blockedSetujui) return;
                      setDecisionType(opt);
                      setPanelError(null);
                    }}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                      blockedSetujui
                        ? 'bg-slate-100 text-slate-400 border-[#E2E8F0] cursor-not-allowed'
                        : decisionType === opt
                        ? opt === 'SETUJUI'
                          ? 'bg-[#065F46] text-white border-emerald-700'
                          : opt === 'MINTA REVISI'
                          ? 'bg-[#D97706] text-white border-amber-600'
                          : 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-slate-700 border-[#E2E8F0] hover:bg-slate-50'
                    }`}
                  >
                    {opt === 'SETUJUI'
                      ? blockedSetujui
                        ? 'Setujui (Terkunci: Pemohon Belum TTD)'
                        : 'Setujui'
                      : opt === 'MINTA REVISI'
                      ? 'Minta Revisi'
                      : 'Tolak'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Catatan */}
          <div className="space-y-1">
            <label className="block text-xs font-medium text-slate-700">
              Catatan{' '}
              {(decisionType === 'TOLAK' || decisionType === 'MINTA REVISI') ? (
                <span className="text-red-600">(Wajib)</span>
              ) : (
                <span className="text-slate-400 font-normal">(Opsional)</span>
              )}
            </label>
            <input
              type="text"
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder={
                decisionType === 'SETUJUI'
                  ? 'Tambahkan catatan singkat jika perlu...'
                  : 'Tuliskan alasan penolakan atau poin revisi...'
              }
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#065F46]"
            />
          </div>

          {/* Tanda Tangan Digital */}
          {decisionType === 'SETUJUI' && (
            <SignaturePad
              label={`Tanda Tangan (${
                selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
                  ? 'Atasan Langsung'
                  : 'Mudir Unit'
              })`}
              signerName={currentUser.namaPengguna}
              signerRole={
                selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
                  ? 'ATASAN LANGSUNG'
                  : 'MUDIR UNIT'
              }
              storageKey={currentUser.idPegawai}
              value={approverSignature}
              required
              showError={Boolean(panelError) && !isApproverSigned}
              onChange={(val) => {
                setApproverSignature(val);
                if (hasValidSignature(val)) {
                  setPanelError(null);
                }
              }}
            />
          )}

          {panelError && (
            <div className="px-3 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{panelError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setSelectedRequest(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl"
            >
              Batal
            </button>
            {selectedRequest.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN' ? (
              <button
                type="button"
                disabled={isApprovalSubmitLocked}
                onClick={() => void handleExecuteSupervisorDecision()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
                  isApprovalSubmitLocked
                    ? 'text-slate-400 bg-slate-100 border border-[#E2E8F0] cursor-not-allowed'
                    : 'text-white bg-[#065F46] hover:bg-[#047857]'
                }`}
              >
                {isSavingDecision ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menyimpan...
                  </>
                ) : isApprovalSubmitLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    {isSelectedMissingPemohonSig ? 'Pemohon Belum TTD' : 'Tanda Tangan Dulu'}
                  </>
                ) : decisionType === 'SETUJUI' ? (
                  'Simpan TTD & Teruskan ke WA Mudir'
                ) : (
                  'Simpan Keputusan'
                )}
              </button>
            ) : (
              <button
                type="button"
                disabled={isApprovalSubmitLocked}
                onClick={() => void handleExecuteMudirDecision()}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-xl transition-colors ${
                  isApprovalSubmitLocked
                    ? 'text-slate-400 bg-slate-100 border border-[#E2E8F0] cursor-not-allowed'
                    : 'text-white bg-[#065F46] hover:bg-[#047857]'
                }`}
              >
                {isSavingDecision ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menyimpan...
                  </>
                ) : isApprovalSubmitLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    Tanda Tangan Dulu
                  </>
                ) : decisionType === 'SETUJUI' ? (
                  'Simpan TTD, Terbitkan PDF & WA Pegawai'
                ) : (
                  'Simpan Keputusan'
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* DAFTAR PERMOHONAN RINGKAS */}
      {displayedRequests.length === 0 ? (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-8 text-center space-y-1">
          <FileText className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">
            {listFilter === 'PENDING'
              ? 'Tidak ada permohonan yang menunggu tindakan Anda.'
              : 'Belum ada data permohonan.'}
          </p>
          <p className="text-xs text-[#475569]">
            Permohonan yang masuk sesuai kewenangan Anda akan tampil di sini.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] divide-y divide-slate-100">
          {displayedRequests.map((req) => {
            const isApproved =
              req.statusPermohonan === 'DISETUJUI' || req.statusPermohonan === 'DIARSIPKAN';
            const isAllSignaturesComplete =
              hasValidSignature(req.ttdPemohonUrl) &&
              hasValidSignature(req.ttdAtasanUrl) &&
              hasValidSignature(req.ttdMudirUrl);
            const isMine = isRequestOwnedByUser(req, currentUser, store);
            const canEditMine =
              isMine &&
              (req.statusPermohonan === 'DRAFT' ||
                req.statusPermohonan === 'PERLU REVISI ATASAN' ||
                req.statusPermohonan === 'PERLU REVISI MUDIR');

            return (
              <div
                key={req.idPermohonan}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-[#0F172A] text-sm">
                      {req.namaPegawai}
                    </span>
                    <StatusBadge status={req.statusPermohonan} />
                    <JenisTag jenis={req.jenisPermohonan} />
                  </div>

                  <div className="text-xs text-[#475569] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                      {req.nomorPermohonan}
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
                    <span>{req.unit}</span>
                  </div>

                  <div className="text-[11px] flex flex-wrap items-center gap-2">
                    <span
                      className={`font-medium ${
                        hasValidSignature(req.ttdPemohonUrl) ? 'text-[#065F46]' : 'text-rose-600'
                      }`}
                    >
                      TTD Pemohon {hasValidSignature(req.ttdPemohonUrl) ? '✓' : '✗'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`font-medium ${
                        hasValidSignature(req.ttdAtasanUrl)
                          ? 'text-[#065F46]'
                          : req.statusPermohonan === 'MENUNGGU PERSETUJUAN ATASAN'
                          ? 'text-[#D97706]'
                          : 'text-slate-500'
                      }`}
                    >
                      Atasan {hasValidSignature(req.ttdAtasanUrl) ? '✓' : '—'}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span
                      className={`font-medium ${
                        hasValidSignature(req.ttdMudirUrl)
                          ? 'text-[#065F46]'
                          : req.statusPermohonan === 'MENUNGGU PERSETUJUAN MUDIR'
                          ? 'text-sky-700'
                          : 'text-slate-500'
                      }`}
                    >
                      Mudir {hasValidSignature(req.ttdMudirUrl) ? '✓' : '—'}
                    </span>
                    {req.namaPegawaiPengganti && req.namaPegawaiPengganti !== '-' && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="font-medium text-indigo-700">
                          Badal: {req.namaPegawaiPengganti}
                        </span>
                      </>
                    )}
                  </div>

                  {isAllSignaturesComplete && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 mt-1 rounded-xl bg-emerald-50 border border-emerald-200 text-[#065F46] text-[11px] font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#065F46] shrink-0" />
                      <span>
                        Semua tanda tangan lengkap —{' '}
                        <strong className="font-semibold">
                          Silakan download surat izin &amp; upload di ESSA.
                        </strong>
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canActAsSupervisor(req) && (
                    <button
                      type="button"
                      onClick={() => handleOpenDecisionPanel(req, 'SETUJUI')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#D97706] hover:bg-amber-700 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Proses Atasan
                    </button>
                  )}

                  {canActAsMudir(req) && (
                    <button
                      type="button"
                      onClick={() => handleOpenDecisionPanel(req, 'SETUJUI')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Keputusan Mudir
                    </button>
                  )}

                  {canActAsAdminSdmArchive(req) && (
                    <button
                      type="button"
                      onClick={() => handleArchiveBySdm(req)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-200 hover:bg-teal-100 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Arsipkan
                    </button>
                  )}

                  {req.statusPermohonan !== 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => setShareMessageRequest(req)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#065F46] hover:bg-[#047857] rounded-xl transition-colors whitespace-nowrap"
                    >
                      <MessageSquareShare className="w-3.5 h-3.5" />
                      WA
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onPreviewOfficialPdf(req)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-100 rounded-xl transition-colors whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 text-slate-600" />
                    Surat
                  </button>

                  {isApproved && (
                    <button
                      type="button"
                      onClick={() =>
                        generateOfficialLeavePDF(
                          req,
                          store.MASTER_PEGAWAI.find((e) => e.idPegawai === req.idPegawai),
                          'download'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl transition-colors whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  )}

                  {canEditMine && onEditRevisionRequest && (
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
            );
          })}
        </div>
      )}

      {shareMessageRequest && (
        <ShareMessageModal
          request={shareMessageRequest}
          employees={store.MASTER_PEGAWAI}
          onClose={() => setShareMessageRequest(null)}
        />
      )}
    </div>
  );
};
