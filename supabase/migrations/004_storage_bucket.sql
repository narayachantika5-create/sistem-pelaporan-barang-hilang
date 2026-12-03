-- ============================================================================
-- Migrasi 004: Supabase Storage Bucket & Policies (Foto Barang)
-- Jalankan setelah 003_rls_policies.sql berhasil dieksekusi.
-- ============================================================================

-- 1. Buat bucket publik 'foto-barang' (batas 2 MB, hanya file gambar)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'foto-barang',
    'foto-barang',
    true,
    2097152,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Policy baca publik untuk menampilkan foto barang di beranda & detail
DROP POLICY IF EXISTS "Public read foto-barang" ON storage.objects;
CREATE POLICY "Public read foto-barang"
ON storage.objects FOR SELECT
USING (bucket_id = 'foto-barang');

-- 3. Policy upload untuk user login (wajib di dalam folder NIM miliknya sendiri)
DROP POLICY IF EXISTS "Authenticated upload foto-barang" ON storage.objects;
CREATE POLICY "Authenticated upload foto-barang"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
    bucket_id = 'foto-barang'
    AND (storage.foldername(name))[1] = public.current_user_nim()
);

-- 4. Policy hapus foto oleh pemilik folder atau admin
DROP POLICY IF EXISTS "Owner or admin delete foto-barang" ON storage.objects;
CREATE POLICY "Owner or admin delete foto-barang"
ON storage.objects FOR DELETE
TO authenticated
USING (
    bucket_id = 'foto-barang'
    AND (
        (storage.foldername(name))[1] = public.current_user_nim()
        OR public.is_admin()
    )
);
