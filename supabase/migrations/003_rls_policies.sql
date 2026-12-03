-- ============================================================================
-- Migrasi 003: Row Level Security (RLS) Policies
-- Jalankan setelah 002_functions_and_triggers.sql berhasil dieksekusi.
-- ============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.barang ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laporan ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claim ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Policies: USERS
-- ============================================================================
DROP POLICY IF EXISTS "Users select authenticated" ON public.users;
CREATE POLICY "Users select authenticated"
ON public.users FOR SELECT
TO authenticated
USING (true);

-- ============================================================================
-- Policies: BARANG
-- ============================================================================
DROP POLICY IF EXISTS "Barang select authenticated" ON public.barang;
CREATE POLICY "Barang select authenticated"
ON public.barang FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Barang insert own" ON public.barang;
CREATE POLICY "Barang insert own"
ON public.barang FOR INSERT
TO authenticated
WITH CHECK (created_by = public.current_user_nim());

DROP POLICY IF EXISTS "Barang delete own or admin" ON public.barang;
CREATE POLICY "Barang delete own or admin"
ON public.barang FOR DELETE
TO authenticated
USING (created_by = public.current_user_nim() OR public.is_admin());

-- ============================================================================
-- Policies: LAPORAN
-- ============================================================================
DROP POLICY IF EXISTS "Laporan select authenticated" ON public.laporan;
CREATE POLICY "Laporan select authenticated"
ON public.laporan FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "Laporan insert own" ON public.laporan;
CREATE POLICY "Laporan insert own"
ON public.laporan FOR INSERT
TO authenticated
WITH CHECK (id_pelapor = public.current_user_nim());

DROP POLICY IF EXISTS "Laporan update admin" ON public.laporan;
CREATE POLICY "Laporan update admin"
ON public.laporan FOR UPDATE
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Laporan delete own or admin" ON public.laporan;
CREATE POLICY "Laporan delete own or admin"
ON public.laporan FOR DELETE
TO authenticated
USING (id_pelapor = public.current_user_nim() OR public.is_admin());

-- ============================================================================
-- Policies: CLAIM
-- ============================================================================
DROP POLICY IF EXISTS "Claim select own or admin" ON public.claim;
CREATE POLICY "Claim select own or admin"
ON public.claim FOR SELECT
TO authenticated
USING (id_claim = public.current_user_nim() OR public.is_admin());

DROP POLICY IF EXISTS "Claim insert reguler" ON public.claim;
CREATE POLICY "Claim insert reguler"
ON public.claim FOR INSERT
TO authenticated
WITH CHECK (
    id_claim = public.current_user_nim()
    AND NOT public.is_admin()
    AND EXISTS (
        SELECT 1
        FROM public.laporan l
        WHERE l.id = id_laporan
          AND l.status = 'belum_diclaim'
          AND l.id_pelapor <> public.current_user_nim()
    )
);

DROP POLICY IF EXISTS "Claim delete own pending" ON public.claim;
CREATE POLICY "Claim delete own pending"
ON public.claim FOR DELETE
TO authenticated
USING (
    id_claim = public.current_user_nim()
    AND status = 'menunggu_acc'
);
