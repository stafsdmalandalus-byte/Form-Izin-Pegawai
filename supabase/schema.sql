-- ============================================================================
-- SCHEMA DATABASE SUPABASE (POSTGRESQL)
-- SISTEM INFORMASI PERMOHONAN IZIN & CUTI PEGAWAI
-- PESANTREN ISLAM INTERNASIONAL AL-ANDALUS
-- ============================================================================
-- Cara pakai:
-- 1. Buka Dashboard Supabase -> menu "SQL Editor" -> "New query"
-- 2. Tempel (Paste) seluruh isi file ini lalu klik "Run"
-- 3. Masukkan SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY di Environment Variables Vercel
-- ============================================================================

-- 1. Master Data Pegawai
CREATE TABLE IF NOT EXISTS public.master_pegawai (
  id_pegawai TEXT PRIMARY KEY,
  nip TEXT,
  nama_lengkap TEXT NOT NULL,
  jabatan TEXT,
  unit TEXT,
  bidang TEXT,
  bagian TEXT,
  status_aktif TEXT DEFAULT 'Aktif',
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_master_pegawai_nama
  ON public.master_pegawai (nama_lengkap);
CREATE INDEX IF NOT EXISTS idx_master_pegawai_status
  ON public.master_pegawai (status_aktif);

-- 2. Akun Pengguna (Users)
CREATE TABLE IF NOT EXISTS public.users_akun (
  user_id TEXT PRIMARY KEY,
  id_pegawai TEXT,
  nama_pengguna TEXT NOT NULL,
  email TEXT,
  role TEXT NOT NULL,
  status_akun TEXT DEFAULT 'Aktif',
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_akun_id_pegawai
  ON public.users_akun (id_pegawai);

-- 3. Permohonan Izin & Cuti (termasuk TTD Pemohon, Atasan, Mudir)
CREATE TABLE IF NOT EXISTS public.permohonan_izin (
  id_permohonan TEXT PRIMARY KEY,
  nomor_permohonan TEXT,
  id_pegawai TEXT,
  nama_pegawai TEXT,
  status_permohonan TEXT,
  tanggal_pengajuan TEXT,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_permohonan_status
  ON public.permohonan_izin (status_permohonan);
CREATE INDEX IF NOT EXISTS idx_permohonan_tanggal
  ON public.permohonan_izin (tanggal_pengajuan DESC);

-- 4. Riwayat Persetujuan & Tanda Tangan
CREATE TABLE IF NOT EXISTS public.persetujuan_ttd (
  id_persetujuan TEXT PRIMARY KEY,
  id_permohonan TEXT,
  role_penyetuju TEXT,
  keputusan TEXT,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_persetujuan_permohonan
  ON public.persetujuan_ttd (id_permohonan);

-- 5. Arsip Dokumen PDF & Google Drive
CREATE TABLE IF NOT EXISTS public.arsip_dokumen (
  id_dokumen TEXT PRIMARY KEY,
  id_permohonan TEXT,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Notifikasi Aplikasi
CREATE TABLE IF NOT EXISTS public.notifikasi (
  id_notifikasi TEXT PRIMARY KEY,
  user_id TEXT,
  status_dibaca TEXT,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifikasi_user
  ON public.notifikasi (user_id);

-- 7. Pengaturan Sistem, Ketentuan Izin/Cuti, & Log Aktivitas
CREATE TABLE IF NOT EXISTS public.app_kv_store (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- KEAMANAN: Aktifkan Row Level Security (RLS) pada semua tabel.
-- Akses baca/tulis hanya melalui Backend API (/api/store) memakai Service Role Key
-- sehingga database tidak dapat diakses langsung oleh publik dari browser.
-- ============================================================================
ALTER TABLE public.master_pegawai ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users_akun ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permohonan_izin ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.persetujuan_ttd ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arsip_dokumen ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifikasi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_kv_store ENABLE ROW LEVEL SECURITY;
