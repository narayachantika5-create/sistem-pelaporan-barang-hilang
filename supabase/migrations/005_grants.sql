-- ============================================================================
-- Migrasi 005: Table & Function Grants untuk Role Supabase (authenticated/anon)
-- Mengatasi error: "permission denied for table users" / barang / laporan / claim
-- Jalankan file ini di Supabase SQL Editor.
-- ============================================================================

-- 1. Akses ke schema public
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2. Hak akses tabel untuk user yang sudah login (tetap dibatasi oleh RLS)
GRANT SELECT ON public.users TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.barang TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.laporan TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.claim TO authenticated;

-- 3. Hak akses eksekusi fungsi helper & RPC admin
GRANT EXECUTE ON FUNCTION public.current_user_nim() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.proses_claim_admin(UUID, VARCHAR) TO authenticated;
