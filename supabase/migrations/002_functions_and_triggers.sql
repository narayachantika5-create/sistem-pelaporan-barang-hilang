-- ============================================================================
-- Migrasi 002: Functions, Triggers & RPC Verifikasi Admin
-- Jalankan setelah 001_create_tables.sql berhasil dieksekusi.
-- ============================================================================

-- 1. Trigger otomatis menyalin metadata profil saat user mendaftar via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_nim VARCHAR(30);
    v_nama VARCHAR(120);
    v_username VARCHAR(60);
BEGIN
    v_nim := NULLIF(TRIM(NEW.raw_user_meta_data->>'nim'), '');
    v_nama := NULLIF(TRIM(NEW.raw_user_meta_data->>'nama'), '');
    v_username := NULLIF(LOWER(TRIM(NEW.raw_user_meta_data->>'username')), '');

    IF v_nim IS NULL OR v_nama IS NULL OR v_username IS NULL THEN
        RAISE EXCEPTION 'Metadata nim, nama, dan username wajib diisi saat registrasi.';
    END IF;

    INSERT INTO public.users (nim, auth_id, nama, username, tipe_user)
    VALUES (
        v_nim,
        NEW.id,
        v_nama,
        v_username,
        'reguler' -- selalu paksa 'reguler' dari registrasi publik
    );

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user();

-- 2. Helper function: ambil NIM milik user yang sedang login
CREATE OR REPLACE FUNCTION public.current_user_nim()
RETURNS VARCHAR
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT nim FROM public.users WHERE auth_id = auth.uid() LIMIT 1;
$$;

-- 3. Helper function: cek apakah user yang login adalah admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.users
        WHERE auth_id = auth.uid()
          AND tipe_user = 'admin'
    );
$$;

-- 4. RPC Atomik untuk Admin: menyetujui (acc_terima) atau menolak (acc_reject) claim
CREATE OR REPLACE FUNCTION public.proses_claim_admin(
    p_claim_id UUID,
    p_keputusan VARCHAR
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_laporan_id UUID;
    v_laporan_status VARCHAR(20);
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: hanya admin yang dapat memverifikasi claim.';
    END IF;

    IF p_keputusan NOT IN ('acc_terima', 'acc_reject') THEN
        RAISE EXCEPTION 'Keputusan tidak valid. Gunakan acc_terima atau acc_reject.';
    END IF;

    SELECT id_laporan
    INTO v_laporan_id
    FROM public.claim
    WHERE id = p_claim_id
      AND status = 'menunggu_acc'
    FOR UPDATE;

    IF v_laporan_id IS NULL THEN
        RAISE EXCEPTION 'Claim tidak ditemukan atau sudah diproses sebelumnya.';
    END IF;

    IF p_keputusan = 'acc_terima' THEN
        SELECT status
        INTO v_laporan_status
        FROM public.laporan
        WHERE id = v_laporan_id
        FOR UPDATE;

        IF v_laporan_status <> 'belum_diclaim' THEN
            RAISE EXCEPTION 'Laporan ini sudah berstatus diclaim.';
        END IF;

        -- Tandai claim terpilih diterima
        UPDATE public.claim
        SET status = 'acc_terima'
        WHERE id = p_claim_id;

        -- Ubah status laporan menjadi diclaim
        UPDATE public.laporan
        SET status = 'diclaim'
        WHERE id = v_laporan_id;

        -- Tolak otomatis claim lain yang masih menunggu untuk laporan yang sama
        UPDATE public.claim
        SET status = 'acc_reject'
        WHERE id_laporan = v_laporan_id
          AND id <> p_claim_id
          AND status = 'menunggu_acc';
    ELSE
        -- Tandai claim terpilih ditolak
        UPDATE public.claim
        SET status = 'acc_reject'
        WHERE id = p_claim_id;
    END IF;
END;
$$;
