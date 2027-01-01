import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  ApprovalRecord,
  Employee,
  LeaveRequest,
  UserAccount,
} from '../types';
import { type User } from 'firebase/auth';
import {
  calculateEffectiveLeaveDays,
  createNotification,
  FullDatabaseStore,
  generateRequestNumber,
  generateUniqueApprovalId,
  getPesantrenHolidays,
  getTimestamp,
  normalizeUserRole,
  recordActivity,
  saveDatabase,
  saveDatabaseAsync,
} from '../services/databaseService';
import { upsertLeaveRequestToFirestore } from '../services/firestoreSyncService';
import {
  SignaturePad,
  hasValidSignature,
  MAX_SIGNATURE_DATA_URL_LENGTH,
} from './SignaturePad';
import { OfficialLetterPaper } from './OfficialFormModal';
import {
  formatWhatsAppUrl,
  generateFollowUpMessageText,
  generateSubstituteDelegationMessageText,
} from '../utils/messageShareHelper';
import { triggerWhatsAppAutomation } from '../services/whatsappNotificationService';
import { getCurrentWibYear, getTodayWibIso } from '../utils/uiHelpers';
import {
  AlertCircle,
  FileText,
  Save,
  Send,
  Smartphone,
  UserCheck,
  Lock,
  Eye,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  CalendarDays,
  Clock,
  Sparkles,
  CheckCircle2,
  Copy,
  Check,
  ExternalLink,
  X,
  Loader2,
} from 'lucide-react';

interface LeaveRequestFormViewProps {
  store: FullDatabaseStore;
  currentUser: UserAccount;
  editingRequest?: LeaveRequest | null;
  firebaseUser?: User | null;
  isFirebaseAdmin?: boolean;
  onStoreUpdate: (next: FullDatabaseStore) => void;
  onSuccessNavigate: () => void;
}

export const LeaveRequestFormView: React.FC<LeaveRequestFormViewProps> = ({
  store,
  currentUser,
  editingRequest,
  firebaseUser,
  isFirebaseAdmin,
  onStoreUpdate,
  onSuccessNavigate,
}) => {
  const linkedEmployee: Employee | undefined = useMemo(() => {
    return store.MASTER_PEGAWAI.find(
      (e) =>
        e.idPegawai === currentUser.idPegawai ||
        e.email.toLowerCase() === currentUser.email.toLowerCase()
    );
  }, [store.MASTER_PEGAWAI, currentUser]);

  const activePolicies = useMemo(
    () => store.KETENTUAN_IZIN_CUTI.filter((p) => p.statusAktif === 'Aktif'),
    [store.KETENTUAN_IZIN_CUTI]
  );

  const pesantrenHolidays = useMemo(() => getPesantrenHolidays(store), [store]);

  const [jenisPermohonan, setJenisPermohonan] = useState<
    'Izin' | 'Cuti' | 'Izin Kondisional/Khusus'
  >(editingRequest?.jenisPermohonan || 'Izin');

  const [kategoriKeperluan, setKategoriKeperluan] = useState<string>(
    editingRequest?.kategoriKeperluan || activePolicies[0]?.namaKeperluan || ''
  );

  const [tanggalMulai, setTanggalMulai] = useState<string>(
    editingRequest?.tanggalMulai || getTodayWibIso()
  );
  const [tanggalSelesai, setTanggalSelesai] = useState<string>(
    editingRequest?.tanggalSelesai || getTodayWibIso()
  );
  const [alasan, setAlasan] = useState<string>(editingRequest?.alasan || '');
  const [keteranganTambahan, setKeteranganTambahan] = useState<string>(
    editingRequest?.keteranganTambahan && editingRequest.keteranganTambahan !== '-'
      ? editingRequest.keteranganTambahan
      : ''
  );
  const [lampiranName, setLampiranName] = useState<string>(
    editingRequest?.lampiran && editingRequest.lampiran !== '-' ? editingRequest.lampiran : ''
  );
  const [applicantSignature, setApplicantSignature] = useState<string>(() =>
    hasValidSignature(editingRequest?.ttdPemohonUrl) ? editingRequest!.ttdPemohonUrl! : ''
  );

  const [idPegawaiPengganti, setIdPegawaiPengganti] = useState<string>(
    editingRequest?.idPegawaiPengganti && editingRequest.idPegawaiPengganti !== '-'
      ? editingRequest.idPegawaiPengganti
      : ''
  );
  const [noWaPegawaiPengganti, setNoWaPegawaiPengganti] = useState<string>(
    editingRequest?.noWaPegawaiPengganti && editingRequest.noWaPegawaiPengganti !== '-'
      ? editingRequest.noWaPegawaiPengganti
      : ''
  );
  const [catatanDelegasiTugas, setCatatanDelegasiTugas] = useState<string>(
    editingRequest?.catatanDelegasiTugas && editingRequest.catatanDelegasiTugas !== '-'
      ? editingRequest.catatanDelegasiTugas
      : ''
  );

  const [showOptionalFields, setShowOptionalFields] = useState<boolean>(
    Boolean(
      (editingRequest?.idPegawaiPengganti && editingRequest.idPegawaiPengganti !== '-') ||
        (editingRequest?.lampiran && editingRequest.lampiran !== '-')
    )
  );
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signatureHighlightError, setSignatureHighlightError] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    request: LeaveRequest;
    waMessage: string;
    recipientName: string;
  } | null>(null);
  const [copiedWaText, setCopiedWaText] = useState(false);
  const signatureSectionRef = useRef<HTMLDivElement | null>(null);
  const alasanInputRef = useRef<HTMLTextAreaElement | null>(null);

  const isApplicantSigned =
    hasValidSignature(applicantSignature) &&
    applicantSignature.length <= MAX_SIGNATURE_DATA_URL_LENGTH;

  const colleagueOptions = useMemo(() => {
    const activeList = store.MASTER_PEGAWAI.filter(
      (e) => e.statusAktif === 'Aktif' && e.idPegawai !== linkedEmployee?.idPegawai
    );
    return activeList.sort((a, b) => {
      const aSameUnit = a.unit === linkedEmployee?.unit ? 0 : 1;
      const bSameUnit = b.unit === linkedEmployee?.unit ? 0 : 1;
      if (aSameUnit !== bSameUnit) return aSameUnit - bSameUnit;
      return a.namaLengkap.localeCompare(b.namaLengkap);
    });
  }, [store.MASTER_PEGAWAI, linkedEmployee]);

  const selectedSubstituteEmployee = useMemo(
    () => colleagueOptions.find((e) => e.idPegawai === idPegawaiPengganti),
    [colleagueOptions, idPegawaiPengganti]
  );

  const supervisorEmployee: Employee | undefined = useMemo(() => {
    if (!linkedEmployee) return undefined;
    return (
      store.MASTER_PEGAWAI.find((e) => e.idPegawai === linkedEmployee.idAtasanLangsung) ||
      store.MASTER_PEGAWAI.find(
        (e) =>
          e.unit === linkedEmployee.unit &&
          e.idPegawai !== linkedEmployee.idPegawai &&
          (e.jabatan.toLowerCase().includes('kepala') ||
            e.jabatan.toLowerCase().includes('kabid') ||
            e.jabatan.toLowerCase().includes('atasan'))
      )
    );
  }, [store.MASTER_PEGAWAI, linkedEmployee]);

  const mudirEmployee: Employee | undefined = useMemo(() => {
    if (!linkedEmployee) return undefined;
    return (
      store.MASTER_PEGAWAI.find((e) => e.idPegawai === linkedEmployee.idMudirUnit) ||
      store.MASTER_PEGAWAI.find(
        (e) =>
          e.unit === linkedEmployee.unit &&
          e.idPegawai !== linkedEmployee.idPegawai &&
          e.jabatan.toLowerCase().includes('mudir')
      )
    );
  }, [store.MASTER_PEGAWAI, linkedEmployee]);

  const [supervisorWaPhone, setSupervisorWaPhone] = useState<string>(() =>
    supervisorEmployee?.nomorTelepon && supervisorEmployee.nomorTelepon !== '-'
      ? supervisorEmployee.nomorTelepon
      : ''
  );

  useEffect(() => {
    if (
      !supervisorWaPhone &&
      supervisorEmployee?.nomorTelepon &&
      supervisorEmployee.nomorTelepon !== '-'
    ) {
      setSupervisorWaPhone(supervisorEmployee.nomorTelepon);
    }
  }, [supervisorEmployee, supervisorWaPhone]);

  const selectedPolicy = useMemo(
    () => activePolicies.find((p) => p.namaKeperluan === kategoriKeperluan),
    [activePolicies, kategoriKeperluan]
  );

  const effectiveCalc = useMemo(
    () => calculateEffectiveLeaveDays(tanggalMulai, tanggalSelesai, pesantrenHolidays),
    [tanggalMulai, tanggalSelesai, pesantrenHolidays]
  );

  const calculatedJumlahHari = useMemo(() => {
    if (selectedPolicy?.durasi === 'Kebijaksanaan') {
      return 'Kebijaksanaan Pimpinan';
    }
    if (selectedPolicy?.durasi === 'Sesuai sakit umum') {
      return 'Sesuai Surat Medis';
    }
    if (!effectiveCalc.valid) return 'Tanggal tidak valid';
    if (effectiveCalc.skippedHolidays.length > 0) {
      return `${effectiveCalc.effectiveDays} Hari Efektif`;
    }
    return `${effectiveCalc.effectiveDays} Hari`;
  }, [effectiveCalc, selectedPolicy]);

  if (!linkedEmployee) {
    return (
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-8 max-w-xl mx-auto text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-[#D97706] mx-auto" />
        <h2 className="text-base font-semibold text-[#0F172A]">
          Profil Pegawai Belum Terhubung
        </h2>
        <p className="text-xs text-[#475569] leading-relaxed">
          Akun <strong>{currentUser.namaPengguna}</strong> ({currentUser.idPegawai}) belum terdaftar di Master Data Pegawai. Hubungi Admin SDM untuk melengkapi data.
        </p>
      </div>
    );
  }

  const handleAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLampiranName(`${file.name} (${Math.round(file.size / 1024)} KB)`);
    }
  };

  const buildCombinedKeterangan = (): string => {
    const parts: string[] = [];
    if (selectedSubstituteEmployee) {
      parts.push(
        `Badal/Pengganti: ${selectedSubstituteEmployee.namaLengkap}${
          catatanDelegasiTugas.trim() ? ` (${catatanDelegasiTugas.trim()})` : ''
        }`
      );
    } else if (catatanDelegasiTugas.trim()) {
      parts.push(`Delegasi: ${catatanDelegasiTugas.trim()}`);
    }
    if (keteranganTambahan.trim()) {
      parts.push(keteranganTambahan.trim());
    }
    return parts.join(' | ') || '-';
  };

  const handleSaveAsDraft = () => {
    setErrorMsg(null);
    const updatedStore = { ...store };
    const ts = getTimestamp();
    const nomor = editingRequest?.nomorPermohonan || generateRequestNumber(updatedStore);
    const idPermohonan = editingRequest?.idPermohonan || `REQ-${Date.now()}`;

    const draftReq: LeaveRequest = {
      idPermohonan,
      nomorPermohonan: nomor,
      idPegawai: linkedEmployee.idPegawai,
      namaPegawai: linkedEmployee.namaLengkap,
      nip: linkedEmployee.nip,
      bidang: linkedEmployee.bidang,
      bagian: linkedEmployee.bagian,
      jabatan: linkedEmployee.jabatan,
      unit: linkedEmployee.unit,
      jenisPermohonan,
      kategoriKeperluan,
      tanggalMulai,
      tanggalSelesai,
      jumlahHari: calculatedJumlahHari,
      alasan: alasan || '-',
      keteranganTambahan: buildCombinedKeterangan(),
      lampiran: lampiranName || '-',
      tanggalPengajuan: ts,
      statusPermohonan: 'DRAFT',
      statusAtasan: 'BELUM DIPROSES',
      statusMudir: 'BELUM DIPROSES',
      catatanAtasan: editingRequest?.catatanAtasan || '-',
      catatanMudir: editingRequest?.catatanMudir || '-',
      catatanSdm: editingRequest?.catatanSdm || '-',
      urlPdf: '-',
      tanggalDisetujui: '-',
      tanggalDiarsipkan: '-',
      ttdPemohonUrl: applicantSignature,
      waktuTtdPemohon: isApplicantSigned ? ts : undefined,
      ttdAtasanUrl: editingRequest?.ttdAtasanUrl,
      namaAtasan: editingRequest?.namaAtasan,
      waktuTtdAtasan: editingRequest?.waktuTtdAtasan,
      ttdMudirUrl: editingRequest?.ttdMudirUrl,
      namaMudir: editingRequest?.namaMudir,
      waktuTtdMudir: editingRequest?.waktuTtdMudir,
      idPegawaiPengganti: selectedSubstituteEmployee?.idPegawai || '-',
      namaPegawaiPengganti: selectedSubstituteEmployee?.namaLengkap || '-',
      noWaPegawaiPengganti:
        noWaPegawaiPengganti.trim() || selectedSubstituteEmployee?.nomorTelepon || '-',
      catatanDelegasiTugas: catatanDelegasiTugas.trim() || '-',
    };

    if (editingRequest) {
      updatedStore.PERMOHONAN = updatedStore.PERMOHONAN.map((r) =>
        r.idPermohonan === editingRequest.idPermohonan ? draftReq : r
      );
    } else {
      updatedStore.PERMOHONAN = [draftReq, ...updatedStore.PERMOHONAN];
    }

    recordActivity(
      updatedStore,
      currentUser,
      'SIMPAN_DRAFT',
      'PERMOHONAN',
      nomor,
      `Menyimpan draft permohonan ${jenisPermohonan} (${kategoriKeperluan})`
    );

    if (firebaseUser) {
      void upsertLeaveRequestToFirestore(
        draftReq,
        null,
        updatedStore,
        firebaseUser,
        Boolean(isFirebaseAdmin)
      );
    }
    saveDatabase(updatedStore);
    onStoreUpdate(updatedStore);
    onSuccessNavigate();
  };

  const validateBeforeSubmit = (): boolean => {
    setErrorMsg(null);
    setSignatureHighlightError(false);

    if (new Date(tanggalSelesai) < new Date(tanggalMulai)) {
      setErrorMsg('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return false;
    }
    if (!alasan.trim()) {
      setErrorMsg('Alasan permohonan izin/cuti wajib diisi terlebih dahulu.');
      alasanInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      alasanInputRef.current?.focus();
      return false;
    }
    if (!isApplicantSigned) {
      setSignatureHighlightError(true);
      setErrorMsg(
        'Bubuhkan tanda tangan digital Pemohon terlebih dahulu (bisa pakai tombol 1-klik TTD Tersimpan).'
      );
      signatureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return false;
    }
    return true;
  };

  const handleOpenPreview = () => {
    if (!validateBeforeSubmit()) return;
    setShowConfirmModal(true);
  };

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!validateBeforeSubmit()) return;
    void handleFinalSubmit();
  };

  const handleFinalSubmit = async () => {
    if (isSubmitting) return;
    const cleanSignature = (applicantSignature || '').trim();
    if (!hasValidSignature(cleanSignature) || cleanSignature.length > MAX_SIGNATURE_DATA_URL_LENGTH) {
      setShowConfirmModal(false);
      setSignatureHighlightError(true);
      setErrorMsg(
        'Tanda tangan digital Pemohon wajib dibubuhkan dengan sah sebelum permohonan dapat dikirim ke Atasan Langsung.'
      );
      signatureSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const updatedStore: FullDatabaseStore = {
        ...store,
        PERMOHONAN: [...store.PERMOHONAN],
        PERSETUJUAN: [...store.PERSETUJUAN],
        NOTIFIKASI: [...store.NOTIFIKASI],
        LOG_AKTIVITAS: [...store.LOG_AKTIVITAS],
      };
      const ts = getTimestamp();
      const nomor = editingRequest?.nomorPermohonan || generateRequestNumber(updatedStore);
      const idPermohonan = editingRequest?.idPermohonan || `REQ-${Date.now()}`;

      const submittedReq: LeaveRequest = {
        idPermohonan,
        nomorPermohonan: nomor,
        idPegawai: linkedEmployee.idPegawai,
        namaPegawai: linkedEmployee.namaLengkap,
        nip: linkedEmployee.nip,
        bidang: linkedEmployee.bidang,
        bagian: linkedEmployee.bagian,
        jabatan: linkedEmployee.jabatan,
        unit: linkedEmployee.unit,
        jenisPermohonan,
        kategoriKeperluan,
        tanggalMulai,
        tanggalSelesai,
        jumlahHari: calculatedJumlahHari,
        alasan: alasan.trim(),
        keteranganTambahan: buildCombinedKeterangan(),
        lampiran: lampiranName || '-',
        tanggalPengajuan: ts,
        statusPermohonan: 'MENUNGGU PERSETUJUAN ATASAN',
        statusAtasan: 'MENUNGGU',
        statusMudir: 'BELUM DIPROSES',
        catatanAtasan: editingRequest?.catatanAtasan || '-',
        catatanMudir: editingRequest?.catatanMudir || '-',
        catatanSdm: editingRequest?.catatanSdm || '-',
        urlPdf: '-',
        tanggalDisetujui: '-',
        tanggalDiarsipkan: '-',
        ttdPemohonUrl: cleanSignature,
        waktuTtdPemohon: ts,
        ttdAtasanUrl: editingRequest?.ttdAtasanUrl,
        namaAtasan: editingRequest?.namaAtasan,
        waktuTtdAtasan: editingRequest?.waktuTtdAtasan,
        ttdMudirUrl: editingRequest?.ttdMudirUrl,
        namaMudir: editingRequest?.namaMudir,
        waktuTtdMudir: editingRequest?.waktuTtdMudir,
        idPegawaiPengganti: selectedSubstituteEmployee?.idPegawai || '-',
        namaPegawaiPengganti: selectedSubstituteEmployee?.namaLengkap || '-',
        noWaPegawaiPengganti:
          noWaPegawaiPengganti.trim() || selectedSubstituteEmployee?.nomorTelepon || '-',
        catatanDelegasiTugas: catatanDelegasiTugas.trim() || '-',
      };

      if (editingRequest) {
        updatedStore.PERMOHONAN = updatedStore.PERMOHONAN.map((r) =>
          r.idPermohonan === editingRequest.idPermohonan ? submittedReq : r
        );
      } else {
        updatedStore.PERMOHONAN = [submittedReq, ...updatedStore.PERMOHONAN];
      }

      const approvalEntry: ApprovalRecord = {
        idPersetujuan: generateUniqueApprovalId(idPermohonan, 'PEMOHON'),
        idPermohonan,
        namaPenyetuju: linkedEmployee.namaLengkap,
        emailPenyetuju: linkedEmployee.email,
        rolePenyetuju: normalizeUserRole(currentUser.role),
        keputusan: 'PENGAJUAN',
        catatan: 'Pengajuan permohonan ditandatangani oleh pemohon.',
        urlTandaTangan: cleanSignature,
        waktuPersetujuan: ts,
      };
      updatedStore.PERSETUJUAN = [approvalEntry, ...updatedStore.PERSETUJUAN];

      createNotification(
        updatedStore,
        currentUser.userId,
        currentUser.email,
        'Permohonan Berhasil Dikirim',
        `Permohonan ${nomor} (${kategoriKeperluan}) telah dikirim dan menunggu persetujuan Atasan Langsung.`,
        idPermohonan
      );

      const supervisorUser = updatedStore.USERS.find(
        (u) =>
          u.idPegawai === linkedEmployee.idAtasanLangsung ||
          normalizeUserRole(u.role) === 'ATASAN LANGSUNG'
      );
      if (supervisorUser) {
        createNotification(
          updatedStore,
          supervisorUser.userId,
          supervisorUser.email,
          'Permohonan Baru Menunggu Persetujuan',
          `${linkedEmployee.namaLengkap} mengajukan ${jenisPermohonan} (${kategoriKeperluan}) nomor ${nomor}.`,
          idPermohonan
        );
      }

      recordActivity(
        updatedStore,
        currentUser,
        'KIRIM_PERMOHONAN',
        'PERMOHONAN',
        nomor,
        `Mengirim permohonan ${jenisPermohonan} - ${kategoriKeperluan} (${calculatedJumlahHari})`
      );

      // Jika login dengan Google (Firestore aktif): simpan instan ke Firestore (<0.2 dtk),
      // lalu sinkronkan riwayat otomatis ke Google Spreadsheet di latar belakang!
      let persistedFastToFirestore = false;
      if (firebaseUser) {
        const fsRes = await upsertLeaveRequestToFirestore(
          submittedReq,
          approvalEntry,
          updatedStore,
          firebaseUser,
          Boolean(isFirebaseAdmin)
        );
        if (fsRes.ok) {
          persistedFastToFirestore = true;
          // Push ke /api/store & Google Spreadsheet di latar belakang agar history Spreadsheet tetap lengkap
          saveDatabase(updatedStore);
        }
      }

      if (!persistedFastToFirestore) {
        // Fallback: tunggu penyimpanan ke Server & Google Spreadsheet selesai sebelum membuka WA di HP
        const saveRes = await saveDatabaseAsync(updatedStore);
        if (saveRes.error) {
          setShowConfirmModal(false);
          setSignatureHighlightError(true);
          setErrorMsg(saveRes.error);
          return;
        }
      }

      onStoreUpdate(updatedStore);
      setShowConfirmModal(false);

      triggerWhatsAppAutomation(
        updatedStore,
        submittedReq,
        'PERMOHONAN_BARU',
        currentUser,
        supervisorWaPhone || supervisorEmployee?.nomorTelepon
      ).then(() => {
        onStoreUpdate({ ...updatedStore });
      });

      const waMessage = generateFollowUpMessageText(
        submittedReq,
        'ATASAN LANGSUNG',
        supervisorEmployee
      );
      const waUrl = formatWhatsAppUrl(
        supervisorWaPhone || supervisorEmployee?.nomorTelepon,
        waMessage
      );

      // Tampilkan modal sukses + tombol langsung <a> WhatsApp (aman dari pemblokiran pop-up HP/PWA setelah await)
      setSubmittedResult({
        request: submittedReq,
        waMessage,
        recipientName:
          supervisorEmployee?.namaLengkap || `Atasan Langsung (${linkedEmployee.unit})`,
      });

      // Tetap coba buka otomatis untuk browser desktop/perangkat yang mengizinkan
      try {
        const a = document.createElement('a');
        a.href = waUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch {
        // Fallback ditangani oleh tombol langsung di modal submittedResult
      }
    } catch (err: any) {
      setShowConfirmModal(false);
      setErrorMsg(
        err?.message || 'Gagal menyimpan permohonan. Periksa koneksi internet lalu coba lagi.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div>
        <h1 className="text-lg sm:text-xl font-semibold text-[#0F172A] tracking-tight">
          {editingRequest
            ? `Revisi Permohonan (${editingRequest.nomorPermohonan})`
            : 'Ajukan Izin / Cuti'}
        </h1>
        <p className="text-xs text-[#475569] mt-0.5">
          {linkedEmployee.namaLengkap} · NIP{' '}
          <span className="font-mono tabular-nums">{linkedEmployee.nip}</span> ·{' '}
          {linkedEmployee.jabatan} · {linkedEmployee.unit}
        </p>
      </div>

      {/* Alur Persetujuan 3 Tahap */}
      <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] px-4 py-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 px-3 py-2">
            <span className="w-5 h-5 rounded-lg bg-[#065F46] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              1
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#065F46]">
                Pemohon
              </div>
              <div className="font-medium text-[#0F172A] truncate">
                {linkedEmployee.namaLengkap}
              </div>
            </div>
            <ChevronRight className="hidden sm:block w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </div>

          <div className="flex items-center gap-2.5 rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2">
            <span className="w-5 h-5 rounded-lg bg-[#D97706] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              2
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
                Atasan Langsung
              </div>
              <div className="font-medium text-[#0F172A] truncate">
                {supervisorEmployee?.namaLengkap || 'Atasan Unit'}
              </div>
            </div>
            <ChevronRight className="hidden sm:block w-3.5 h-3.5 text-amber-400 shrink-0" />
          </div>

          <div className="flex items-center gap-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80 px-3 py-2">
            <span className="w-5 h-5 rounded-lg bg-sky-700 text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
              3
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-800">
                Mudir Unit
              </div>
              <div className="font-medium text-[#0F172A] truncate">
                {mudirEmployee?.namaLengkap || 'Mudir / Pimpinan Unit'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleDirectSubmit} noValidate className="space-y-4">
        {/* Form Utama */}
        <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-5 sm:p-7 space-y-5">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Jenis Permohonan
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  {
                    value: 'Izin' as const,
                    title: 'Izin',
                    desc: 'Keperluan singkat / harian',
                    icon: <Clock className="w-4 h-4" />,
                    activeClass:
                      'bg-cyan-50/90 border-cyan-500 text-cyan-950 ring-1 ring-cyan-500/30',
                    iconActiveClass: 'bg-cyan-600 text-white',
                    iconIdleClass: 'bg-cyan-50 text-cyan-700',
                  },
                  {
                    value: 'Cuti' as const,
                    title: 'Cuti',
                    desc: 'Cuti tahunan / terencana',
                    icon: <CalendarDays className="w-4 h-4" />,
                    activeClass:
                      'bg-indigo-50/90 border-indigo-500 text-indigo-950 ring-1 ring-indigo-500/30',
                    iconActiveClass: 'bg-indigo-600 text-white',
                    iconIdleClass: 'bg-indigo-50 text-indigo-700',
                  },
                  {
                    value: 'Izin Kondisional/Khusus' as const,
                    title: 'Izin Khusus',
                    desc: 'Kondisional / darurat',
                    icon: <Sparkles className="w-4 h-4" />,
                    activeClass:
                      'bg-violet-50/90 border-violet-500 text-violet-950 ring-1 ring-violet-500/30',
                    iconActiveClass: 'bg-violet-600 text-white',
                    iconIdleClass: 'bg-violet-50 text-violet-700',
                  },
                ].map((opt) => {
                  const isSelected = jenisPermohonan === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setJenisPermohonan(opt.value)}
                      className={`min-h-[52px] w-full text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-center gap-3 cursor-pointer ${
                        isSelected
                          ? opt.activeClass
                          : 'bg-white border-[#E2E8F0] text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                          isSelected ? opt.iconActiveClass : opt.iconIdleClass
                        }`}
                      >
                        {opt.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{opt.title}</div>
                        <div className="text-[11px] text-[#475569] truncate">{opt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kategori Keperluan
              </label>
              <select
                value={kategoriKeperluan}
                onChange={(e) => setKategoriKeperluan(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm border border-[#E2E8F0] rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-[#065F46]"
              >
                {activePolicies.map((pol) => (
                  <option key={pol.idKategori} value={pol.namaKeperluan}>
                    {pol.namaKeperluan}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedPolicy && (
            <div className="text-xs text-[#475569] bg-slate-50 border border-[#E2E8F0] rounded-xl px-3.5 py-2.5 flex flex-wrap gap-x-3 gap-y-1">
              <span>
                Durasi: <strong className="text-[#0F172A]">{selectedPolicy.durasi}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Pengajuan: <strong className="text-[#0F172A]">{selectedPolicy.minimalPengajuan}</strong>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Mulai
              </label>
              <input
                type="date"
                required
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-xl font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#065F46]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Selesai
              </label>
              <input
                type="date"
                required
                value={tanggalSelesai}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-xl font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#065F46]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Durasi Efektif
              </label>
              <input
                type="text"
                readOnly
                value={calculatedJumlahHari}
                className="w-full px-3 py-2 text-sm border border-[#E2E8F0] bg-slate-50 text-[#0F172A] font-semibold rounded-xl font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Alasan Permohonan
            </label>
            <textarea
              ref={alasanInputRef}
              rows={3}
              required
              value={alasan}
              onChange={(e) => {
                setAlasan(e.target.value);
                if (errorMsg) setErrorMsg(null);
              }}
              placeholder="Tuliskan alasan izin atau cuti secara singkat dan jelas..."
              className="w-full px-3 py-2 text-sm border border-[#E2E8F0] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#065F46]"
            />
          </div>

          {/* Bagian Opsional (Badal / Lampiran) dalam toggle ringkas */}
          <div className="border-t border-slate-100 pt-3">
            <button
              type="button"
              onClick={() => setShowOptionalFields((prev) => !prev)}
              className="text-xs font-medium text-[#475569] hover:text-[#0F172A] inline-flex items-center gap-1.5"
            >
              {showOptionalFields ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              Pegawai Pengganti (Badal), Lampiran &amp; Catatan Tambahan (Opsional)
            </button>

            {showOptionalFields && (
              <div className="mt-3 space-y-3 pt-3 border-t border-slate-100">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Pegawai Pengganti (Badal)
                    </label>
                    <select
                      value={idPegawaiPengganti}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        setIdPegawaiPengganti(chosenId);
                        const emp = colleagueOptions.find((c) => c.idPegawai === chosenId);
                        if (emp && emp.nomorTelepon && emp.nomorTelepon !== '-') {
                          setNoWaPegawaiPengganti(emp.nomorTelepon);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-xl bg-white"
                    >
                      <option value="">-- Tidak Ada --</option>
                      {colleagueOptions.map((col) => (
                        <option key={col.idPegawai} value={col.idPegawai}>
                          {col.namaLengkap} ({col.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      No. WA Pengganti
                    </label>
                    <input
                      type="text"
                      value={noWaPegawaiPengganti}
                      onChange={(e) => setNoWaPegawaiPengganti(e.target.value)}
                      placeholder="08..."
                      className="w-full px-3 py-2 text-xs font-mono border border-[#E2E8F0] rounded-xl bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Tugas yang Didelegasikan
                    </label>
                    <input
                      type="text"
                      value={catatanDelegasiTugas}
                      onChange={(e) => setCatatanDelegasiTugas(e.target.value)}
                      placeholder="Misal: Mengajar kelas VIII-A"
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-xl bg-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Catatan Tambahan
                    </label>
                    <input
                      type="text"
                      value={keteranganTambahan}
                      onChange={(e) => setKeteranganTambahan(e.target.value)}
                      placeholder="Opsional..."
                      className="w-full px-3 py-2 text-xs border border-[#E2E8F0] rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Lampiran (Surat Dokter / Pendukung)
                    </label>
                    <div className="flex items-center gap-2">
                      <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-xl border border-[#E2E8F0] whitespace-nowrap shrink-0">
                        <FileText className="w-3.5 h-3.5" />
                        Pilih Berkas
                        <input type="file" onChange={handleAttachmentUpload} className="hidden" />
                      </label>
                      <span className="text-xs text-[#475569] truncate">
                        {lampiranName || 'Belum ada berkas'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Tanda Tangan Pemohon + Tujuan WA Atasan */}
        <div ref={signatureSectionRef} className="space-y-3">
          <SignaturePad
            label="Tanda Tangan Pemohon (Wajib)"
            signerName={linkedEmployee.namaLengkap}
            signerRole={`${linkedEmployee.jabatan} (${linkedEmployee.unit})`}
            storageKey={linkedEmployee.idPegawai}
            value={applicantSignature}
            required
            showError={signatureHighlightError && !isApplicantSigned}
            onChange={(val) => {
              setApplicantSignature(val);
              if (hasValidSignature(val)) {
                setSignatureHighlightError(false);
                setErrorMsg(null);
              }
            }}
          />

          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Atasan Langsung Penerima
              </label>
              <input
                type="text"
                readOnly
                value={
                  supervisorEmployee
                    ? `${supervisorEmployee.namaLengkap} (${supervisorEmployee.jabatan})`
                    : `Atasan Langsung (${linkedEmployee.unit})`
                }
                className="w-full px-3 py-2 bg-slate-50 border border-[#E2E8F0] rounded-xl text-slate-800 font-medium"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Nomor WhatsApp Atasan Langsung
              </label>
              <div className="relative">
                <Smartphone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={supervisorWaPhone}
                  onChange={(e) => setSupervisorWaPhone(e.target.value)}
                  placeholder="Kosongkan untuk pilih kontak di WA"
                  className="w-full pl-8 pr-3 py-2 bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                />
              </div>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Tombol Aksi */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleSaveAsDraft}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            Draft
          </button>
          <button
            type="button"
            disabled={!isApplicantSigned}
            onClick={handleOpenPreview}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-xl border transition-colors ${
              isApplicantSigned
                ? 'text-slate-700 bg-white border-[#E2E8F0] hover:bg-slate-50'
                : 'text-slate-400 bg-slate-50 border-[#E2E8F0] cursor-not-allowed'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Pratinjau A4
          </button>
          <button
            type="submit"
            disabled={!isApplicantSigned || isSubmitting}
            className={`inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-xl transition-colors ${
              isApplicantSigned && !isSubmitting
                ? 'text-white bg-[#065F46] hover:bg-[#047857]'
                : 'text-slate-400 bg-slate-100 border border-[#E2E8F0] cursor-not-allowed'
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Menyimpan TTD &amp; Mengirim...
              </>
            ) : isApplicantSigned ? (
              <>
                <Send className="w-3.5 h-3.5" />
                Kirim &amp; Buka WA Atasan
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5" />
                Tanda Tangan Dulu untuk Mengirim
              </>
            )}
          </button>
        </div>
      </form>

      {/* Modal Pratinjau A4 Opsional */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-xl shadow-[0_1px_3px_rgba(15,23,42,0.05)] max-w-3xl w-full max-h-[90vh] flex flex-col shadow-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-semibold text-[#0F172A]">
                  Pratinjau Surat Permohonan (AIS-FRM-SEK.02.11)
                </h3>
                <p className="text-xs text-[#475569]">
                  Periksa kembali surat sebelum dikirim ke WhatsApp Atasan Langsung.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {selectedSubstituteEmployee && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#065F46]">
                    Pegawai Pengganti: <strong>{selectedSubstituteEmployee.namaLengkap}</strong>
                  </span>
                  <a
                    href={formatWhatsAppUrl(
                      noWaPegawaiPengganti || selectedSubstituteEmployee.nomorTelepon,
                      generateSubstituteDelegationMessageText({
                        idPermohonan: editingRequest?.idPermohonan || 'PREVIEW',
                        nomorPermohonan: editingRequest?.nomorPermohonan || `AIS-IZC-${getCurrentWibYear()}-XXXX`,
                        idPegawai: linkedEmployee.idPegawai,
                        namaPegawai: linkedEmployee.namaLengkap,
                        nip: linkedEmployee.nip,
                        bidang: linkedEmployee.bidang,
                        bagian: linkedEmployee.bagian,
                        jabatan: linkedEmployee.jabatan,
                        unit: linkedEmployee.unit,
                        jenisPermohonan,
                        kategoriKeperluan,
                        tanggalMulai,
                        tanggalSelesai,
                        jumlahHari: calculatedJumlahHari,
                        alasan: alasan.trim(),
                        keteranganTambahan: buildCombinedKeterangan(),
                        lampiran: lampiranName || '-',
                        tanggalPengajuan: getTimestamp(),
                        statusPermohonan: 'MENUNGGU PERSETUJUAN ATASAN',
                        statusAtasan: 'MENUNGGU',
                        statusMudir: 'BELUM DIPROSES',
                        catatanAtasan: '-',
                        catatanMudir: '-',
                        catatanSdm: '-',
                        urlPdf: '-',
                        tanggalDisetujui: '-',
                        tanggalDiarsipkan: '-',
                        namaPegawaiPengganti: selectedSubstituteEmployee.namaLengkap,
                        catatanDelegasiTugas: catatanDelegasiTugas.trim(),
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-emerald-300 text-[#065F46] font-semibold hover:bg-emerald-100"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Hubungi WA Badal
                  </a>
                </div>
              )}

              <div className="bg-slate-50 border border-[#E2E8F0] rounded-xl p-3">
                <OfficialLetterPaper
                  compact
                  employee={linkedEmployee}
                  request={{
                    idPermohonan: editingRequest?.idPermohonan || 'PREVIEW',
                    nomorPermohonan: editingRequest?.nomorPermohonan || `AIS-IZC-${getCurrentWibYear()}-XXXX`,
                    idPegawai: linkedEmployee.idPegawai,
                    namaPegawai: linkedEmployee.namaLengkap,
                    nip: linkedEmployee.nip,
                    bidang: linkedEmployee.bidang,
                    bagian: linkedEmployee.bagian,
                    jabatan: linkedEmployee.jabatan,
                    unit: linkedEmployee.unit,
                    jenisPermohonan,
                    kategoriKeperluan,
                    tanggalMulai,
                    tanggalSelesai,
                    jumlahHari: calculatedJumlahHari,
                    alasan: alasan.trim(),
                    keteranganTambahan: buildCombinedKeterangan(),
                    lampiran: lampiranName || '-',
                    tanggalPengajuan: getTimestamp(),
                    statusPermohonan: 'MENUNGGU PERSETUJUAN ATASAN',
                    statusAtasan: 'MENUNGGU',
                    statusMudir: 'BELUM DIPROSES',
                    catatanAtasan: '-',
                    catatanMudir: '-',
                    catatanSdm: '-',
                    urlPdf: '-',
                    tanggalDisetujui: '-',
                    tanggalDiarsipkan: '-',
                    ttdPemohonUrl: applicantSignature,
                    ttdAtasanUrl: editingRequest?.ttdAtasanUrl,
                    namaAtasan: editingRequest?.namaAtasan,
                    ttdMudirUrl: editingRequest?.ttdMudirUrl,
                    namaMudir: editingRequest?.namaMudir,
                    namaPegawaiPengganti: selectedSubstituteEmployee?.namaLengkap,
                    catatanDelegasiTugas: catatanDelegasiTugas.trim(),
                  }}
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-[#E2E8F0] flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-100 rounded-xl"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={!isApplicantSigned || isSubmitting}
                onClick={() => void handleFinalSubmit()}
                className={`px-4 py-2 text-xs font-semibold rounded-xl flex items-center gap-1.5 ${
                  isApplicantSigned && !isSubmitting
                    ? 'text-white bg-[#065F46] hover:bg-[#047857]'
                    : 'text-slate-400 bg-slate-200 cursor-not-allowed'
                }`}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menyimpan TTD...
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    Kirim &amp; Buka WA Atasan
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Sukses + Tombol Buka WhatsApp Atasan Langsung */}
      {submittedResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 overflow-y-auto">
          <div className="bg-white border border-[#E2E8F0] rounded-2xl max-w-md w-full shadow-xl overflow-hidden">
            <div className="h-1.5 bg-gradient-to-r from-[#065F46] via-emerald-500 to-[#25D366]" />
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5 text-[#065F46]" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-semibold text-[#0F172A]">
                    Permohonan Berhasil Dikirim
                  </h3>
                  <p className="text-xs text-[#475569] mt-0.5">
                    No. Surat:{' '}
                    <span className="font-mono font-semibold text-[#0F172A]">
                      {submittedResult.request.nomorPermohonan}
                    </span>
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-[#E2E8F0] p-3.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#475569]">Atasan Langsung</span>
                  <span className="font-semibold text-[#0F172A] text-right truncate">
                    {submittedResult.recipientName}
                  </span>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">
                    Nomor WA Atasan (bisa diedit jika perlu)
                  </label>
                  <div className="relative">
                    <Smartphone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={supervisorWaPhone}
                      onChange={(e) => setSupervisorWaPhone(e.target.value)}
                      placeholder="Kosongkan untuk pilih kontak di WA"
                      className="w-full min-h-[40px] pl-8 pr-3 py-1.5 bg-white border border-[#E2E8F0] rounded-xl font-mono text-xs text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#065F46]"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                <a
                  href={formatWhatsAppUrl(
                    supervisorWaPhone || supervisorEmployee?.nomorTelepon,
                    submittedResult.waMessage
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#25D366] hover:bg-[#1da851] rounded-xl transition-colors flex items-center justify-center gap-2 shadow-xs"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" />
                  <span>Buka WhatsApp Atasan Sekarang</span>
                </a>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof navigator !== 'undefined' && navigator.clipboard) {
                        void navigator.clipboard.writeText(submittedResult.waMessage).catch(() => {});
                      }
                      setCopiedWaText(true);
                      window.setTimeout(() => setCopiedWaText(false), 2000);
                    }}
                    className="min-h-[42px] px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-[#E2E8F0] hover:bg-slate-50 rounded-xl transition-colors flex items-center justify-center gap-1.5"
                  >
                    {copiedWaText ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#065F46]" />
                        <span>Pesan Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Pesan</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedResult(null);
                      onSuccessNavigate();
                    }}
                    className="min-h-[42px] px-3 py-2 text-xs font-semibold text-[#065F46] bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-xl transition-colors flex items-center justify-center"
                  >
                    Ke Menu Approval
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
