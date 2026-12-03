# Panduan Migrasi Database Supabase

Jalankan file SQL di folder `migrations/` secara berurutan pada **Supabase Dashboard → SQL Editor**:

1. [001_create_tables.sql](migrations/001_create_tables.sql) — Membuat tabel `users`, `barang`, `laporan`, `claim`, beserta index.
2. [002_functions_and_triggers.sql](migrations/002_functions_and_triggers.sql) — Membuat trigger profil user baru (`on_auth_user_created`), helper `current_user_nim()` & `is_admin()`, serta fungsi RPC `proses_claim_admin`.
3. [003_rls_policies.sql](migrations/003_rls_policies.sql) — Mengaktifkan Row Level Security (RLS) dan menerapkan policy untuk seluruh tabel.
4. [004_storage_bucket.sql](migrations/004_storage_bucket.sql) — Membuat bucket publik `foto-barang` (maks. 2 MB, JPEG/PNG/WebP) dan policy akses upload/baca/hapus.
5. [005_grants.sql](migrations/005_grants.sql) — Memberikan hak akses PostgreSQL (`GRANT`) pada schema `public`, tabel, dan fungsi RPC untuk role `authenticated` agar tidak terjadi error `permission denied for table ...`.

## Pengaturan Tambahan di Supabase Dashboard

### 1. Nonaktifkan Konfirmasi Email (Untuk Login Berbasis Username)
Jika frontend menggunakan skema email internal `<username>@kelompokenam.com`:
1. Buka **Authentication → Providers → Email**.
2. Matikan toggle **Confirm email** lalu simpan.

### 2. Membuat Akun Admin Pertama
1. Daftarkan akun terlebih dahulu melalui halaman **Register** (otomatis mendapat `tipe_user = 'reguler'`).
2. Jalankan query berikut di **SQL Editor** (ganti `'username_admin'` sesuai username yang didaftarkan):
   ```sql
   UPDATE public.users
   SET tipe_user = 'admin'
   WHERE username = 'username_admin';
   ```
