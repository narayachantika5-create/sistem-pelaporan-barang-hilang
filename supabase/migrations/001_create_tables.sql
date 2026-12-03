-- ============================================================================
-- Migrasi 001: Tabel Utama & Index
-- Website Pelaporan Barang Hilang & Ditemukan (Lost & Found)
-- Jalankan file ini pertama kali di Supabase SQL Editor.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Tabel USERS (profil pengguna yang terhubung ke auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    nim VARCHAR(30) PRIMARY KEY,
    auth_id UUID UNIQUE NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nama VARCHAR(120) NOT NULL,
    username VARCHAR(60) UNIQUE NOT NULL,
    tipe_user VARCHAR(10) NOT NULL DEFAULT 'reguler'
        CHECK (tipe_user IN ('admin', 'reguler')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Tabel BARANG
CREATE TABLE IF NOT EXISTS public.barang (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nama_barang VARCHAR(150) NOT NULL,
    jenis VARCHAR(80) NOT NULL,
    lokasi VARCHAR(150) NOT NULL,
    deskripsi TEXT NOT NULL,
    foto TEXT,
    created_by VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Tabel LAPORAN
CREATE TABLE IF NOT EXISTS public.laporan (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jenis_laporan VARCHAR(20) NOT NULL
        CHECK (jenis_laporan IN ('menemukan', 'kehilangan')),
    id_barang UUID UNIQUE NOT NULL REFERENCES public.barang(id) ON DELETE CASCADE,
    id_pelapor VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    status VARCHAR(20) NOT NULL DEFAULT 'belum_diclaim'
        CHECK (status IN ('belum_diclaim', 'diclaim')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Tabel CLAIM
CREATE TABLE IF NOT EXISTS public.claim (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    id_laporan UUID NOT NULL REFERENCES public.laporan(id) ON DELETE CASCADE,
    id_claim VARCHAR(30) NOT NULL REFERENCES public.users(nim) ON DELETE CASCADE,
    jenis_claim VARCHAR(20) NOT NULL
        CHECK (jenis_claim IN ('menemukan', 'kehilangan')),
    status VARCHAR(20) NOT NULL DEFAULT 'menunggu_acc'
        CHECK (status IN ('menunggu_acc', 'acc_terima', 'acc_reject')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_claim_aktif UNIQUE (id_laporan, id_claim)
);

-- Index untuk mempercepat query beranda & riwayat
CREATE INDEX IF NOT EXISTS idx_users_auth_id ON public.users(auth_id);
CREATE INDEX IF NOT EXISTS idx_laporan_status ON public.laporan(status);
CREATE INDEX IF NOT EXISTS idx_laporan_pelapor ON public.laporan(id_pelapor);
CREATE INDEX IF NOT EXISTS idx_laporan_created_at ON public.laporan(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claim_laporan ON public.claim(id_laporan);
CREATE INDEX IF NOT EXISTS idx_claim_user ON public.claim(id_claim);
CREATE INDEX IF NOT EXISTS idx_claim_status ON public.claim(status);
